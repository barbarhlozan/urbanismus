// The closing sheet: what the story's `end` brings up (story/README.md) –
// the town's name, the story's last line, and where the game can be found,
// on a panel in the middle of the screen, the town blurred behind it. In
// the showcase (story/showcase.js) its one button starts the game again
// for the next visitor, and so does the sheet left a while (`after`);
// played from the main menu it goes back there, elsewhere to the town.
//
// Built of the shared pieces (styles.css "Panels", motion.js reveal, the
// pen frame from main.js sketchFrames), so it moves and looks like every
// other box.
//
//   new EndSheet(root, { again, menu })   again: the stand's start-over, or null;
//                                menu: the way back to the main menu, or null
//   show(town, line, { after })     after: seconds before `again` by itself
//   shown

import { reveal, isShown } from './motion.js';
import { t } from '../core/text.js';

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class EndSheet {
  constructor(root, { again = null, menu = null } = {}) {
    this.again = again;
    this.menu = menu;
    this.scrim = document.createElement('div');
    this.scrim.className = 'end-scrim hidden';
    root.appendChild(this.scrim);
    this.el = document.createElement('div');
    this.el.className = 'panel end-panel hidden';
    this.el.setAttribute('role', 'dialog');
    root.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      if (!e.target.closest('button')) return;
      if (this.again) this.again();
      else if (this.menu) this.menu();
      else this.hide();
    });
  }

  get shown() {
    return isShown(this.el);
  }

  show(town, line, { after = 0 } = {}) {
    this.el.setAttribute('aria-label', town);
    this.el.innerHTML = `
      <div class="panel-head"><span>${esc(town)}</span></div>
      <div class="panel-body">
        ${line ? `<p class="end-line">${esc(line)}</p>` : ''}
        <p class="end-find">${t('end.find')}</p>
      </div>
      <div class="panel-foot"><button class="main">${this.again ? t('end.again') : this.menu ? t('control.mainMenu') : t('end.continue')}</button></div>`;
    reveal(this.scrim, true, { fade: true });
    reveal(this.el, true, { rows: '.panel-body > p' });
    this.el.querySelector('button')?.focus({ preventScroll: true });
    clearTimeout(this.timer);
    if (this.again && after > 0) this.timer = setTimeout(this.again, after * 1000);
  }

  hide() {
    clearTimeout(this.timer);
    reveal(this.scrim, false, { fade: true });
    reveal(this.el, false);
  }
}
