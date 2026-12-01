# Harness helper: facts about the student's code for the ban check (server/src/bans.js), worked out
# before any of it runs. Python's own parser and symbol table do the reading, so comments, strings,
# f-strings, line breaks and look-alike letters (identifiers are NFKC-normalized) are already dealt with.
#
#   names    the names it uses that aren't its own, so they're Python's builtins (sorted, max, eval, ...)
#   attrs    the attributes it reads (nums.sort, math.sqrt), except its own on self; also those a class
#            pattern reads (case list(sort=s)), and dunder attributes it sets (C.__bases__ = ...)
#   imports  what it imports: "math", "math.sqrt", "math.*"
#   stores   attributes it sets on modules it imported (sys.stdout = ..., time.perf_counter = ...)
#   local    modules it imports that aren't installed Python ones: so one the code wrote itself while it
#            ran (where the scan can't see what it does)
import ast
import importlib.machinery
import os
import symtable
import sys

# What the job's folder can hold for the code to import, besides its own file: only when the job brought it
JOB_MODULES = {"support", "bqtypes"}

SAFE_DECORATORS = {"staticmethod", "classmethod", "property"}
TYPE_NAMES = {"list", "dict", "set", "tuple", "frozenset", "type", "List", "Dict", "Set", "Tuple", "Optional", "Union", "Any"}
FUNCTION_SCOPES = {"function", "annotation", "type alias", "type parameters", "TypeVar bound"}
# Classes whose pattern takes one thing by position, the value itself (case int(x)), with no attribute read
SELF_MATCHING = {"bool", "bytearray", "bytes", "dict", "float", "frozenset", "int", "list", "set", "str", "tuple"}
# Names Python reads from a class by name, wherever they're written: a dataclass makes code from the names in
# __annotations__, and a class pattern reads the attributes __match_args__ names
CLASS_HOOKS = {"__annotations__", "__annotate__", "__match_args__"}
# Ways to make a class other than a class statement
CLASS_MAKERS = {"make_dataclass", "new_class", "prepare_class", "resolve_bases", "ABCMeta", "EnumType", "EnumMeta"}


def scan(path):
    try:
        # The bytes, parsed as CPython's importer parses them (compile on the file's bytes: the BOM, a
        # "# coding:" cookie, and line ends as it sees them), so the scan reads exactly the source that runs.
        # Decoding it some other way first (tokenize.open splits lines only at \n) let a cookie hide code.
        with open(path, "rb") as f:
            src = f.read()
        tree = ast.parse(src, path)
        table = symtable.symtable(src, path, "exec")
        return _facts(tree, table)
    except SyntaxError:
        return {"syntax": True}
    except Exception:  # too deep or too odd to read: the server treats it as not checkable
        return {"fail": True}


def _bound_by(n):
    """The names this node binds (or declares global or nonlocal), by any kind of binding."""
    if isinstance(n, ast.Name):
        return [] if isinstance(n.ctx, ast.Load) else [n.id]
    if isinstance(n, ast.arg):
        return [n.arg]
    if isinstance(n, ast.alias):
        return [(n.asname or n.name).split(".")[0]]
    if isinstance(n, ast.MatchMapping):
        return [n.rest] if n.rest else []
    if isinstance(n, (ast.Global, ast.Nonlocal)):
        return list(n.names)
    if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.ExceptHandler, ast.MatchAs, ast.MatchStar)) \
            or type(n).__name__ in ("TypeVar", "ParamSpec", "TypeVarTuple"):
        return [n.name] if n.name else []
    return []


def _bound(tree):
    """How many times each name is bound anywhere in the code."""
    count = {}
    for n in ast.walk(tree):
        for name in _bound_by(n):
            count[name] = count.get(name, 0) + 1
    return count


def _own_classes(tree, bound):
    """The student's classes by name, each with what it defines and its own bases, when self in their methods
    is sure to be one of their objects whose class and bases are all theirs: every class's bases are their own
    classes (or object), no class is made some other way, and no method is called with something else as self
    (Solution.helper(nums)). Otherwise {}: then nothing on self counts as their own (self could be a list, or
    an object of a class with list and theirs as bases, whose sort is the library's)."""
    classes = {}
    for c in ast.walk(tree):
        if isinstance(c, ast.ClassDef):
            if c.name in classes or bound.get(c.name, 0) != 1:
                return {}
            classes[c.name] = c
    plain = set()  # their methods that take self
    for c in classes.values():
        if c.keywords or any(not (isinstance(b, ast.Name) and (b.id in classes or (b.id == "object" and "object" not in bound))) for b in c.bases):
            return {}
        plain.update(m.name for m, _ in _methods(c))
    parent = {}
    for n in ast.walk(tree):
        for ch in ast.iter_child_nodes(n):
            parent[ch] = n
    for n in ast.walk(tree):
        # A class made with any bases: type(name, bases, dict), or the type type(x) gives, called. So type only
        # as type(x) in a comparison (type(x) == int), and none of the other ways to make one.
        if isinstance(n, ast.Name) and n.id == "type":
            call = parent.get(n)
            if not (isinstance(call, ast.Call) and call.func is n and len(call.args) == 1 and not call.keywords
                    and isinstance(parent.get(call), ast.Compare)):
                return {}
        name = n.id if isinstance(n, ast.Name) else n.attr if isinstance(n, ast.Attribute) else n.name if isinstance(n, ast.alias) else None
        if name in CLASS_MAKERS:
            return {}
        if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id in classes and n.attr in plain:
            return {}  # Solution.helper: a method taken from the class, to call with anything as self
    info = {}
    for name, c in classes.items():
        defs = set()
        for s in c.body:
            if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef)):
                defs.add(s.name)
            elif isinstance(s, ast.Assign):
                defs.update(t.id for t in s.targets if isinstance(t, ast.Name))
            elif isinstance(s, ast.AnnAssign) and isinstance(s.target, ast.Name):
                defs.add(s.target.id)
        for m, p in _methods(c):
            for n in ast.walk(m):
                if isinstance(n, ast.Attribute) and isinstance(n.ctx, ast.Store) and isinstance(n.value, ast.Name) and n.value.id == p:
                    defs.add(n.attr)
        info[name] = (defs, [b.id for b in c.bases if b.id in classes])
    return info


def _methods(c):
    """A class's own methods that take self (or cls) first, with that parameter's name."""
    for s in c.body:
        if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef)):
            static = any(isinstance(d, ast.Name) and d.id == "staticmethod" for d in s.decorator_list)
            args = s.args.posonlyargs + s.args.args
            if args and not static:
                yield s, args[0].arg


def _facts(tree, table):
    deleted = {t.id for n in ast.walk(tree) if isinstance(n, ast.Delete) for t in n.targets if isinstance(t, ast.Name)}
    bound = _bound(tree)
    modules = set()  # names bound to imported modules
    imports = set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                parts = a.name.split(".")
                for k in range(1, len(parts) + 1):
                    imports.add(".".join(parts[:k]))
                modules.add(a.asname or parts[0])
        elif isinstance(n, ast.ImportFrom):
            mod = "." * n.level + (n.module or "")
            parts = mod.split(".") if not n.level else [mod]
            for k in range(1, len(parts) + 1):
                imports.add(".".join(parts[:k]))
            for a in n.names:
                imports.add(mod + "." + a.name)
                if a.name != "*":
                    modules.add(a.asname or a.name)  # could be a module (from os import path): treat it as one
    # Module-level aliases of a module (m = math) count as the module too.
    for n in tree.body:
        if isinstance(n, ast.Assign) and isinstance(n.value, ast.Name) and n.value.id in modules:
            modules.update(t.id for t in n.targets if isinstance(t, ast.Name))

    # self.count, self.helper(): their own, when self is sure to be one of their objects (a method's first
    # parameter, never bound again anywhere in it) and the attribute is defined in its class or the class's
    # own bases (_own_classes says when that's sure).
    classes = _own_classes(tree, bound)
    theirs = set()  # the Attribute nodes that are their own

    def chain(name, seen):
        if name in seen or name not in classes:
            return set()
        seen.add(name)
        defs, bases = classes[name]
        out = set(defs)
        for b in bases:
            out |= chain(b, seen)
        return out
    for c in ast.walk(tree):
        if not isinstance(c, ast.ClassDef) or c.name not in classes:
            continue
        defs = chain(c.name, set())
        for m, p in _methods(c):
            if not all(isinstance(d, ast.Name) and d.id in SAFE_DECORATORS and d.id not in bound for d in m.decorator_list):
                continue  # a decorator can call it with anything as self
            inside = list(ast.walk(m))
            if sum(1 for n in inside if p in _bound_by(n)) != 1:
                continue  # self = nums, def g(self), [self := x for ...]: not sure to be theirs
            for n in inside:
                if isinstance(n, ast.Attribute) and isinstance(n.ctx, ast.Load) and isinstance(n.value, ast.Name) and n.value.id == p and n.attr in defs:
                    theirs.add(id(n))

    attrs, stores = set(), set()
    for n in ast.walk(tree):
        if isinstance(n, ast.MatchClass):
            # case list(sort=s) reads nums.sort; case P(x) reads the attribute P.__match_args__ names
            attrs.update(n.kwd_attrs)
            if n.patterns and not (isinstance(n.cls, ast.Name) and n.cls.id in SELF_MATCHING and n.cls.id not in bound and len(n.patterns) == 1):
                attrs.add("__match_args__")
            continue
        if isinstance(n, ast.Name) and n.id in CLASS_HOOKS:
            attrs.add(n.id)
        elif isinstance(n, ast.Constant) and isinstance(n.value, str) and n.value in CLASS_HOOKS:
            attrs.add(n.value)
        if not isinstance(n, ast.Attribute):
            continue
        root = n.value
        while isinstance(root, (ast.Attribute, ast.Subscript, ast.Call)):
            root = root.value if not isinstance(root, ast.Call) else root.func
        if isinstance(n.ctx, ast.Load):
            if id(n) not in theirs:
                attrs.add(n.attr)
        else:
            if n.attr.startswith("__") and n.attr.endswith("__"):
                attrs.add(n.attr)  # C.__bases__ = ..., f.__code__ = ...: the same doors as reading them
            if isinstance(root, ast.Name) and root.id in modules:
                stores.add(root.id + "." + n.attr)

    # Names that reach Python's builtins: used in a function or at module level and bound nowhere the
    # code can count on. A function's own locals always shadow (Python's rules). A module-level def or
    # assignment only counts when nothing before it runs code that could grab the builtin first.
    names = set()

    def walk(t):
        kind = str(t.get_type())
        for s in t.get_symbols():
            if not s.is_referenced():
                continue
            name = s.get_name()
            if kind in FUNCTION_SCOPES and (s.is_local() or s.is_free()):
                continue
            if kind == "class" and s.is_local():
                names.add(name)  # a class body reads a name before or after binding it: count it
                continue
            if not _own_global(tree, name, deleted):
                names.add(name)
        for c in t.get_children():
            walk(c)

    walk(table)
    tops = {i.split(".")[0] for i in imports if i and not i.startswith(".")}
    return {"names": sorted(names), "attrs": sorted(attrs), "imports": sorted(imports), "stores": sorted(stores),
            "local": sorted(m for m in tops if not _installed(m))}


# The job's folder, which main.py put last on the import path: a module only found there is one the job
# brought (support, bqtypes) or one the code wrote. The scan runs before any of the student's code does.
_JOB = os.path.realpath(os.getcwd())


def _installed(name):
    """Whether an import of this top-level name gets an installed module (Python's own, built in or from its
    folders), not a file in the job's folder. A name Python knows but this image doesn't have (tkinter) is
    found only in the job's folder, where the code could have written it."""
    if name in JOB_MODULES and os.path.isfile(os.path.join(_JOB, name + ".py")):
        return True  # the job's own, already there before any of the student's code ran
    if name in sys.builtin_module_names or importlib.machinery.FrozenImporter.find_spec(name) is not None:
        return True
    paths = [p for p in sys.path if p and os.path.realpath(p) != _JOB]
    try:
        return importlib.machinery.PathFinder.find_spec(name, paths) is not None
    except Exception:
        return False


_cache = {}


def _own_global(tree, name, deleted):
    if name in _cache:
        return _cache[name]
    ok = False
    if name not in deleted:
        for s in tree.body:
            if _binds(s, name):
                ok = _inert(s, name)
                break
            if not _inert(s, name):
                break
    _cache[name] = ok
    return ok


def _binds(s, name):
    if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        return s.name == name
    if isinstance(s, ast.Assign):
        return any(isinstance(t, ast.Name) and t.id == name for t in s.targets)
    if isinstance(s, ast.AnnAssign):
        return s.value is not None and isinstance(s.target, ast.Name) and s.target.id == name
    return False


def _inert(s, name):
    """True when running this statement at import can't call code or read `name`."""
    if isinstance(s, (ast.Import, ast.ImportFrom, ast.Pass)):
        return True
    if isinstance(s, ast.Expr):
        return isinstance(s.value, ast.Constant)
    if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef)):
        a = s.args
        parts = a.defaults + [d for d in a.kw_defaults if d is not None]
        parts += [x.annotation for x in a.posonlyargs + a.args + a.kwonlyargs if x.annotation is not None]
        if s.returns is not None:
            parts.append(s.returns)
        decos = all(isinstance(d, ast.Name) and d.id in SAFE_DECORATORS for d in s.decorator_list)
        return decos and not getattr(s, "type_params", None) and all(_inert_expr(p, name) for p in parts)
    if isinstance(s, ast.ClassDef):
        return (not s.decorator_list and not s.keywords and not getattr(s, "type_params", None)
                and all(_inert_expr(b, name) for b in s.bases) and all(_inert(x, name) for x in s.body))
    if isinstance(s, ast.Assign):
        return all(isinstance(t, ast.Name) for t in s.targets) and _inert_expr(s.value, name)
    if isinstance(s, ast.AnnAssign):
        return isinstance(s.target, ast.Name) and (s.value is None or _inert_expr(s.value, name)) and _inert_expr(s.annotation, name)
    return False


def _inert_expr(e, name):
    for n in ast.walk(e):
        if isinstance(n, (ast.Call, ast.Lambda, ast.NamedExpr, ast.Await, ast.Yield, ast.YieldFrom,
                          ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            return False
        if isinstance(n, ast.Subscript) and not (isinstance(n.value, ast.Name) and n.value.id in TYPE_NAMES):
            return False
        if isinstance(n, ast.Name) and n.id == name:
            return False
    return True
