// The register: who lives where, written under the town's name as a
// chronicler keeps it – a line for each home the story names (`home` in
// story.txt, storyteller.js), its house number in front once it's built:
//
//   č. 1   Jiřina
//   č. 2   Václav
//    ‥     Milada      (faint: still to be built)
//
// A line is written in as its house goes up (wiped in left to right, as
// the pen goes), and a built one, clicked, takes the view to the house.
// Nothing shows while the story names no homes (the free game).
//
//   new Register(root, { world, story, onPick })   onPick(structure)

import { reveal } from './motion.js';
import { t } from '../core/text.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export class Register {
  constructor(root, { world, story, onPick }) {
    this.world = world;
    this.story = story;
    this.el = document.createElement('ol');
    this.el.className = 'register hidden';
    this.el.setAttribute('aria-label', t('register'));
    root.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const no = e.target.closest('[data-no]')?.dataset.no;
      const s = no && world.structureByNo(Number(no));
      if (s) onPick?.(s);
    });
    world.events.on('story:homes', (home) => this.refresh(home));
    world.events.on('story:changed', () => this.refresh());
    this.refresh();
  }

  // `written`: the home just built, its line wiped in
  refresh(written = null) {
    const homes = this.story.homes();
    const key = homes.map((h) => `${h.name}:${h.no ?? ''}`).join('|');
    if (key !== this.key) {
      this.key = key;
      this.el.innerHTML = homes.map((h) => (h.no != null
        ? `<li data-home="${esc(h.name)}"><button data-no="${h.no}" title="${esc(h.label)}"><span class="no">${esc(t('register.no'))} ${h.no}</span><span class="who">${esc(h.who)}</span></button></li>`
        : `<li data-home="${esc(h.name)}" class="waiting"><span class="no">‥</span><span class="who">${esc(h.who)}</span></li>`)).join('');
      if (written?.name) this.el.querySelector(`[data-home="${CSS.escape(written.name)}"]`)?.classList.add('written');
    }
    reveal(this.el, homes.length > 0, { fade: true });
  }
}
