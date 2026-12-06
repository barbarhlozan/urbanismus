// The register: who lives where, kept as a chronicler would keep it. A
// drawing beside the town's name (a ledger) opens a short entry under it,
// a line for each home the story names (`home` in story.txt,
// storyteller.js), the house number first, as a numbering clerk writes it:
//
//   Soupis obyvatel
//   Č. p. 1, u rybníka – Jiřina.
//   Č. p. 2, na kraji lesa – Václav.
//   Na svůj dům dosud čeká Milada.      (only the next of those waiting)
//
// Each time a home is built a dot of ink beats on the drawing until the
// entry is read (kept with the town: world.story.registerRead); the lines
// written since are wiped in as the pen goes when it opens. A house
// number, clicked, takes the view to the house. Nothing shows while the
// story names no homes (the free game).
//
//   new Register(root, { world, story, onPick })   onPick(structure)

import { reveal, isShown } from './motion.js';
import { iconSvg } from './uiIcons.js';
import { t } from '../core/text.js';
import { STRUCTURE_TYPES } from '../../structures/index.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// stand-in for icons/ui/register.svg: a ledger, open, lines on its pages
const LEDGER = '<path d="M8 4.2 C6.3 3.2 4.1 3 2.2 3.4 L2.3 12.6 C4.2 12.2 6.4 12.4 8 13.4 C9.6 12.4 11.8 12.2 13.7 12.6 L13.8 3.4 C11.9 3 9.7 3.2 8 4.2 Z M8 4.2 L8 13.3"/><path d="M3.8 6 L6.4 6.4 M3.8 8 L6.4 8.4 M3.8 10 L5.6 10.3 M9.6 6.4 L12.2 6 M9.6 8.4 L12.2 8"/>';

// Where a home stands, in a word or two, by what's round it (within REACH
// dots): a building the village knows, the water, the woods.
const REACH = 2.5;
const BY = [['church', 'church'], ['hospoda', 'pub'], ['statek', 'farm']];

export class Register {
  constructor(root, { world, story, onPick }) {
    this.world = world;
    this.story = story;
    this.onPick = onPick;

    root.querySelector('.hud .name-label').insertAdjacentHTML('afterend',
      `<button class="close register-open hidden" title="${t('register')}" aria-label="${t('register')}" aria-expanded="false">${iconSvg('register', 'class="icon stat-icon" aria-hidden="true"', LEDGER)}</button>`);
    this.button = root.querySelector('.hud .register-open');
    this.el = document.createElement('div');
    this.el.className = 'panel register hidden';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', t('register'));
    root.appendChild(this.el);

    this.button.addEventListener('click', () => this.toggle());
    this.el.addEventListener('click', (e) => {
      if (e.target.closest('.close')) return this.toggle(false);
      const no = e.target.closest('[data-no]')?.dataset.no;
      const s = no && world.structureByNo(Number(no));
      if (s) onPick?.(s);
    });
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      this.toggle(false);
    });
    // a click elsewhere puts it away (a house number clicked keeps it)
    document.addEventListener('pointerdown', (e) => {
      if (this.open && !this.el.contains(e.target) && !this.button.contains(e.target)) this.toggle(false);
    }, true);
    world.events.on('story:homes', () => this.refresh());
    world.events.on('story:changed', () => this.refresh());
    this.refresh();
  }

  get open() {
    return isShown(this.el);
  }

  get written() {
    return this.story.homes().filter((h) => h.no != null).length;
  }

  toggle(show = !this.open) {
    if (show === this.open) return;
    if (show) this.write();
    reveal(this.el, show, { rows: 'p' });
    this.button.classList.toggle('on', show);
    this.button.setAttribute('aria-expanded', String(show));
    if (show) {
      this.world.story.registerRead = this.written;
      this.world.events.emit('story:changed'); // (saved)
    }
  }

  // The entry: the lines written since it was last read wiped in.
  write() {
    const homes = this.story.homes();
    const read = this.world.story.registerRead ?? 0;
    let k = 0;
    // (of those still waiting, only the next: the rest come in their turn)
    const next = homes.find((h) => h.no == null);
    const lines = homes.filter((h) => h.no != null || h === next).map((h) => {
      if (h.no == null) return `<p class="waiting">${esc(t('register.waiting', { who: h.who }))}</p>`;
      const s = this.world.structureByNo(h.no);
      const where = s ? this.placeOf(s) : '';
      const no = `<button data-no="${h.no}" title="${esc(h.label)}">${esc(t('register.no', { no: h.no }))}</button>`;
      return `<p${k++ >= read ? ' class="written"' : ''}>${no}${where ? esc(`, ${where}`) : ''} – ${esc(h.who)}.</p>`;
    });
    this.el.innerHTML = `
      <div class="panel-head"><span>${t('register')}</span><button class="close" aria-label="${t('close')}">×</button></div>
      <div class="panel-body">${lines.join('')}</div>`;
  }

  refresh() {
    const homes = this.story.homes();
    this.button.classList.toggle('hidden', !homes.length);
    this.button.classList.toggle('is-new', this.written > (this.world.story.registerRead ?? 0));
    if (!homes.length && this.open) this.toggle(false);
    else if (this.open) {
      this.write();
      this.world.story.registerRead = this.written;
    }
  }

  placeOf(s) {
    const w = this.world, [cx, cy] = w.centerOf(s);
    for (const o of w.structures.values()) {
      if (o === s) continue;
      const def = STRUCTURE_TYPES[o.type], [ox, oy] = w.centerOf(o);
      if (Math.hypot(ox - cx, oy - cy) > REACH + 0.5) continue;
      const by = BY.find(([id]) => def.id === id || def.tags?.includes(id));
      if (by) return t(`register.by.${by[1]}`);
    }
    let water = false, trees = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const n = w.grid.nodeAt(Math.round(cx + dx), Math.round(cy + dy));
      if (n < 0) continue;
      if (Math.hypot(dx, dy) <= REACH && w.terrain.isWater(n)) water = true;
      if (w.featureAt(n)) trees++;
    }
    if (water) return t('register.by.water');
    if (trees >= 6) return t('register.by.woods');
    return '';
  }
}
