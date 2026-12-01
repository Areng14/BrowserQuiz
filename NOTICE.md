# Third-party notices

BrowserQuiz is MIT licensed ([LICENSE](LICENSE)). It includes or bundles:

- **Icons:** [Lucide](https://lucide.dev), ISC License. Some Lucide icons come from
  [Feather](https://feathericons.com), MIT License. The full text of both is in
  [licenses/lucide.txt](licenses/lucide.txt). The icons the app uses are in `public/student/icons.js`.
- **Math typesetting:** [KaTeX](https://katex.org), MIT License.
- **Math input:** [MathLive](https://cortexjs.io/mathlive/), MIT License.
- **Calculator math:** [math.js](https://mathjs.org), Apache License 2.0.
- **Code editor:** [Monaco Editor](https://microsoft.github.io/monaco-editor/), MIT License.
- **Code formatting:** [Prettier](https://prettier.io) (JavaScript and TypeScript in the quiz maker), MIT
  License. Its license and the notices of what it bundles are copied next to it in `public/vendor/prettier/`.

The last five come from their npm packages (`package.json`) and are built into `public/vendor/` when the app
is built.
