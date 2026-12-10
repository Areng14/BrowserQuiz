// Quiz files dropped anywhere on the Quizzes tab go up as if picked with Upload quiz. While files are dragged
// over the page it's covered with a drop target; anything else being dragged (text, a link) is left alone.
import { h } from './core.js';

let target = null; // { section, upload }: the Quizzes tab on screen now, if it is
let cover = null;
const hasFiles = (e) => [...(e.dataTransfer ? e.dataTransfer.types : [])].includes('Files');
const live = () => target && target.section.isConnected;
const hide = () => { if (cover) cover.hidden = true; };

function setUp() {
  cover = h('div', { class: 't-drop', hidden: true }, h('p', { class: 't-drop-words', text: 'Drop quizzes to upload' }));
  document.body.append(cover);
  window.addEventListener('dragenter', (e) => { if (hasFiles(e) && live()) cover.hidden = false; });
  // a file let go anywhere else on this tab isn't opened by the browser in place of the dashboard
  window.addEventListener('dragover', (e) => { if (hasFiles(e) && live()) e.preventDefault(); });
  window.addEventListener('drop', (e) => { if (hasFiles(e) && live()) e.preventDefault(); hide(); });
  cover.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  cover.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !cover.contains(e.relatedTarget)) hide(); });
  cover.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    hide();
    if (live()) target.upload([...e.dataTransfer.files]);
  });
}

function quizDrop(section, upload) {
  if (!cover) setUp();
  target = { section, upload };
}

export { quizDrop };
