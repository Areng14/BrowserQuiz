// The roster maker: a class from a pasted list or a CSV.

import { dash } from './state.js';
import { ICONS, actionsHead, api, ask, h, icon, iconButton, labeled, mount, plural, post, sortableTable, tip } from './core.js';
import { moreMenu } from './cells.js';
import { guard, setHash, shell, showHome } from './home.js';

// One slip per student, to cut out and hand out: BrowserQuiz, their class, name and PIN. Printed on its own,
// then gone. No web address: a school's can be too long for a slip, and the teacher says where to go.
function printSlips(className, students, ids) {
  // A ticket: a blue stub with the logo, a tear line, then the slip
  const slips = h('div', { class: 'pin-slips' }, students.map((st) => h('div', { class: 'pin-slip' },
    h('div', { class: 'ps-stub' }, h('img', { src: '/icon.svg', alt: '', width: 24, height: 24 })),
    h('div', { class: 'ps-main' },
      h('div', { class: 'ps-who' },
        h('div', { class: 'ps-top' }, h('b', { text: 'BrowserQuiz' }), h('span', { text: className })),
        h('div', { class: 'ps-name', text: st.name })),
      h('div', { class: 'ps-code' }, h('div', { class: 'ps-label', text: 'Your PIN' }), h('div', { class: 'ps-pin' + (String(ids[st.id] || '').length > 8 ? ' is-long' : ''), text: ids[st.id] == null ? '—' : ids[st.id] }))))));
  document.body.append(slips);
  document.body.classList.add('print-slips');
  const done = () => { slips.remove(); document.body.classList.remove('print-slips'); };
  window.addEventListener('afterprint', done, { once: true });
  window.print();
}

// Saves a class. Two students with one name: asks first (null: they went back to fix it).
async function saveClass(path, body) {
  try { return await post(path, body); } catch (e) {
    if (e.code !== 'same_names') throw e;
    if (!(await ask.confirm({ title: 'Save two students with the same name?', text: e.message, ok: 'Save anyway', no: 'Go back' }))) return null;
    return post(path, Object.assign({ anyway: true }, body));
  }
}

// ---------- roster maker ----------
// rename: a class just made from a CSV, named after the file: its name starts selected, to keep or type over
async function showRoster(id, { rename = false } = {}) {
  setHash('#class/' + (id ? encodeURIComponent(id) : 'new'));
  const seq = ++dash.navSeq;
  let roster = { name: '', students: [] };
  if (id) {
    try { roster = await api(`/api/t/rosters/${encodeURIComponent(id)}`); } catch (e) {
      // deleted, or an old link: say so in Classes instead of a blank page
      const gone = e.code === 'not_found';
      if (e.message !== 'login' && seq === dash.navSeq) mount(shell('classes', h('section', { class: 't-section' },
        h('h1', { text: gone ? 'Class not found' : "Couldn't open the class" }), h('p', { class: gone ? 't-muted' : 't-error', text: gone ? 'It may have been deleted.' : e.message }))));
      return;
    }
  }
  const removing = new Set();
  const timeChanges = {}; // roster student id -> 1 | 1.25 | 1.5 | 2: extra time on every timed quiz
  const name = h('input', { class: 'input', id: 'class-name', value: roster.name, placeholder: 'Period 3' });
  const add = h('textarea', { class: 'input t-textarea', id: 'class-add', rows: 8, spellcheck: 'false', placeholder: 'Ava Martinez, 204511\nDiego Ramos' });
  const msg = h('p', { class: 't-error', role: 'alert' });
  const save = h('button', { class: 'btn primary', type: 'button', text: 'Save' });
  const idCells = new Map(); // roster student id -> the cell its ID goes in, once the teacher shows IDs
  const list = roster.students.length ? h('div', { class: 't-table-wrap' }, sortableTable(h('table', { class: 't-table t-class-table' },
    h('thead', {}, h('tr', {}, h('th', { text: 'Student' }), h('th', { text: 'PIN' }), h('th', { text: 'Time' }), actionsHead())),
    h('tbody', {}, roster.students.map((st) => {
      const row = h('tr', {});
      const idCell = h('td', { 'data-label': 'PIN' });
      idCells.set(st.id, idCell);
      // A trash can, and once pressed an undo arrow (plain, not red) until Save
      const btn = iconButton(h('button', { class: 'btn small outline-danger', type: 'button', 'aria-label': `Remove ${st.name}` }), 'trash', 'Remove');
      btn.addEventListener('click', () => {
        const gone = !removing.has(st.id);
        if (gone) removing.add(st.id); else removing.delete(st.id);
        row.classList.toggle('t-removed', gone);
        btn.classList.toggle('outline-danger', !gone);
        btn.firstChild.replaceWith(icon(ICONS[gone ? 'undo' : 'trash'], 18));
        btn.setAttribute('aria-label', gone ? `Undo removing ${st.name}` : `Remove ${st.name}`);
        tip.text(btn, gone ? 'Undo' : 'Remove');
      });
      const time = h('select', { class: 'input t-time-x', 'aria-label': `Time for ${st.name}` },
        [[1, 'Standard time'], [1.25, '1.25× time'], [1.5, '1.5× time'], [2, '2× time']].map(([v, t]) => h('option', { value: String(v), text: t, selected: Number(st.timeX || 1) === v })));
      const timeCell = h('td', { 'data-sort': String(Number(st.timeX || 1)) }, time);
      time.addEventListener('change', () => { timeChanges[st.id] = Number(time.value); timeCell.dataset.sort = time.value; });
      row.append(h('td', { text: st.name }), idCell, timeCell, h('td', { class: 't-actions' }, btn));
      return row;
    }))), [], { by: 'Student', dir: 1 })) : null;
  // PINs are fetched only when the teacher asks, one student's (a forgotten PIN) or everyone's, and hidden
  // again with one click (a projector).
  let ids = null; // everyone's, once fetched
  const pinOf = {}; // roster student id -> PIN (null: not kept), for the ones fetched so far
  const shown = new Set();
  const pinParts = new Map(); // roster student id -> { val, btn }
  const drawPin = (sid) => {
    const { val, btn } = pinParts.get(sid);
    const on = shown.has(sid);
    const v = pinOf[sid];
    idCells.get(sid).dataset.sort = on && v != null ? v : '';
    if (!on) val.replaceChildren(h('span', { class: 't-pin-dots', text: '••••••', 'aria-hidden': 'true' }));
    else if (v != null) val.replaceChildren(h('span', { class: 't-pin', text: v }));
    else {
      const none = h('span', { class: 't-muted', text: '—', tabindex: '0' });
      tip(none, none, "This PIN wasn't kept (it was added before PINs were), so it can't be shown.");
      val.replaceChildren(none);
    }
    btn.setAttribute('aria-label', `${on ? 'Hide' : 'Show'} PIN for ${btn.dataset.who}`);
    btn.firstChild.replaceWith(icon(ICONS[on ? 'eye-off' : 'eye'], 18));
    tip.text(btn, on ? 'Hide PIN' : 'Show PIN');
  };
  const allShown = () => shown.size === idCells.size;
  const showPins = (show) => {
    shown.clear();
    if (show) for (const sid of idCells.keys()) shown.add(sid);
    for (const sid of idCells.keys()) drawPin(sid);
    labeled(showIds, 'eye', show ? 'Hide PINs' : 'Show PINs');
  };
  const fillIds = () => { Object.assign(pinOf, ids); };
  const loadIds = async (btn) => {
    if (ids) return true;
    btn.disabled = true;
    try { ({ ids } = await api(`/api/t/rosters/${encodeURIComponent(id)}/ids`)); } catch (e) { if (e.message !== 'login') msg.textContent = e.message; return false; } finally { btn.disabled = false; }
    fillIds();
    return true;
  };
  for (const st of roster.students) {
    const cell = idCells.get(st.id);
    const val = h('span', { class: 't-pin-val' });
    const btn = iconButton(h('button', { class: 'btn small ghost', type: 'button', 'data-who': st.name, 'aria-label': `Show PIN for ${st.name}` }), 'eye', 'Show PIN');
    btn.addEventListener('click', async () => {
      if (!shown.has(st.id) && !(st.id in pinOf)) {
        btn.disabled = true;
        try { ({ pin: pinOf[st.id] } = await api(`/api/t/rosters/${encodeURIComponent(id)}/ids/${encodeURIComponent(st.id)}`)); } catch (e) { if (e.message !== 'login') msg.textContent = e.message; return; } finally { btn.disabled = false; }
      }
      if (shown.has(st.id)) shown.delete(st.id); else shown.add(st.id);
      drawPin(st.id);
      labeled(showIds, 'eye', allShown() ? 'Hide PINs' : 'Show PINs');
    });
    pinParts.set(st.id, { val, btn });
    cell.replaceChildren(h('span', { class: 't-pin-cell' }, val, btn));
    drawPin(st.id);
  }
  const showIds = labeled(h('button', { class: 'btn small', type: 'button' }), 'eye', 'Show PINs');
  showIds.addEventListener('click', async () => {
    const show = !allShown();
    const had = document.activeElement === showIds;
    if (show && !(await loadIds(showIds))) return;
    showPins(show);
    if (had && document.activeElement === document.body) showIds.focus({ preventScroll: true }); // off while they loaded, which drops the focus
  });
  const printIds = labeled(h('button', { class: 'btn small', type: 'button' }), 'printer', 'Print PINs');
  printIds.addEventListener('click', async () => {
    if (!(await loadIds(printIds))) return;
    printSlips(roster.name, [...roster.students].sort((a, b) => a.name.localeCompare(b.name)), ids);
  });
  // Every student gets a new random PIN: for a class whose IDs got around, or that was made with school IDs
  const newPins = async () => {
    const ok = await ask.confirm({ title: 'New PINs for everyone?', text: 'Their old PINs stop working. A quiz already started goes on.', ok: 'Make new PINs', danger: true });
    if (!ok) return;
    msg.textContent = '';
    try { ({ ids } = await post(`/api/t/rosters/${encodeURIComponent(id)}/new-pins`)); } catch (e) { if (e.message !== 'login') msg.textContent = e.message; return; }
    fillIds();
    showPins(true);
  };
  save.addEventListener('click', async () => {
    save.disabled = true;
    msg.textContent = '';
    try {
      const r = id ? await saveClass(`/api/t/rosters/${encodeURIComponent(id)}/edit`, { name: name.value, add: add.value, remove: [...removing], time: timeChanges })
        : await saveClass('/api/t/rosters', { name: name.value, text: add.value });
      if (!r) { save.disabled = false; add.focus(); return; }
      // PINs were made for names given without one: back to the class, where they can be shown and printed
      if (r && r.made) { add.value = ''; removing.clear(); showRoster(id || r.id); } else showHome('classes');
    } catch (e) { if (e.message !== 'login') msg.textContent = e.message; save.disabled = false; if (e.code === 'bad_roster') add.focus(); }
  });
  // Pasted students, a new name or extra time aren't dropped without asking: Cancel, the sidebar, Back, reload
  const changed = () => name.value !== roster.name || !!add.value.trim() || removing.size > 0
    || roster.students.some((st) => st.id in timeChanges && timeChanges[st.id] !== Number(st.timeX || 1));
  const leaveOk = () => !changed() || ask.confirm({ title: 'Leave without saving?', text: "Changes you haven't saved are lost.", ok: 'Leave', danger: true });
  if (seq !== dash.navSeq) return;
  // The tip is on the word PIN, not the box: it would cover Save for as long as they type
  const pin = h('span', { class: 't-term', tabindex: '0', text: 'PIN' });
  tip(pin, pin, 'Students pick their name and type their PIN to sign in: their school ID, or one you make up. A name on its own gets a random PIN.');
  add.setAttribute('aria-describedby', pin.getAttribute('aria-describedby'));
  const page = h('section', { class: 't-section' },
    h('h1', { text: id ? 'Edit class' : 'New class' }),
    h('label', { class: 'field', for: 'class-name' }, h('span', { class: 'field-label', text: 'Class name' }), name),
    id ? h('div', { class: 't-head t-head-wrap' }, h('h2', { text: plural(roster.students.length, 'student') }),
      list ? showIds : null, list ? printIds : null,
      list ? moreMenu(`More for ${roster.name}`, `class:${id}`, [{ text: 'New PINs for everyone', danger: true, onclick: newPins }]) : null) : null,
    list,
    h('label', { class: 'field', for: 'class-add' }, h('span', { class: 'field-label' }, id ? 'Add students: name, ' : 'Students: name, ', pin, ' (one per line)'), add),
    msg,
    h('div', { class: 't-row' }, save, h('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: async () => { if (await leaveOk()) showHome('classes'); } })));
  mount(shell('classes', page));
  guard(leaveOk);
  const onUnload = (e) => {
    if (!page.isConnected) { window.removeEventListener('beforeunload', onUnload); return; }
    if (changed()) { e.preventDefault(); e.returnValue = ''; }
  };
  window.addEventListener('beforeunload', onUnload);
  if (!id || rename) name.focus(); // a new class starts with its name; an open one stays at the top
  if (rename) name.select();
}

export { saveClass, showRoster };
