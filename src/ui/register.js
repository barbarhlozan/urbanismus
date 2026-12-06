// The register: who lives where, kept as a chronicler would keep it. A
// drawing beside the town's name (a ledger) opens a short entry under it,
// a line for each house and who lives there, a question mark for what
// isn't known yet:
//
//   Lidé
//   č. p. 1 – Jiřina        (a home the story named, built)
//   č. p. 4 – ?             (built, nobody named for it yet)
//   ? – Milada              (named, the house still to be built)
//   ? – ?                   (a home the story will name later)
//
// The homes are the story's (`home` in story.txt, storyteller.js); the
// houses are every building of a kind one of them is for. Each time a
// line is written in, a dot of ink beats on the drawing until the entry is
// read (kept with the town: world.story.registerRead, the lines read); the
// lines new since are wiped in as the pen goes when it opens. A house
// number, clicked, takes the view to the house. Nothing shows while the
// story names no homes (the free game).
//
//   new Register(root, { world, story, onPick })   onPick(structure)

import { reveal, isShown } from './motion.js';
import { iconSvg } from './uiIcons.js';
import { t } from '../core/text.js';
import { STRUCTURE_TYPES } from '../../structures/index.js';
import { waitingHome } from '../story/storyteller.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// stand-in for icons/ui/register.svg: a ledger, open, lines on its pages
const LEDGER = '<path d="M8 4.2 C6.3 3.2 4.1 3 2.2 3.4 L2.3 12.6 C4.2 12.2 6.4 12.4 8 13.4 C9.6 12.4 11.8 12.2 13.7 12.6 L13.8 3.4 C11.9 3 9.7 3.2 8 4.2 Z M8 4.2 L8 13.3"/><path d="M3.8 6 L6.4 6.4 M3.8 8 L6.4 8.4 M3.8 10 L5.6 10.3 M9.6 6.4 L12.2 6 M9.6 8.4 L12.2 8"/>';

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

  // The entry's lines, by house number, then those still to come:
  // [{ no, who, text }] – `no` null where the house isn't built yet, `who`
  // null where nobody's named for it yet.
  lines() {
    const homes = this.story.homes();
    const kinds = new Set([...homes.map((h) => h.what), ...this.toCome().map((h) => h.what)]);
    const named = new Map(homes.filter((h) => h.no != null).map((h) => [h.no, h]));
    // every building of a kind a home is for: its home's name, or nobody yet
    const built = [...this.world.structures.values()]
      .filter((s) => s.no != null && !s.ruin && (named.has(s.no) || waitingHome({ homes: [...kinds].map((what) => ({ what })) }, STRUCTURE_TYPES[s.type])))
      .sort((a, b) => a.no - b.no)
      .map((s) => ({ no: s.no, who: named.get(s.no)?.who ?? null, label: named.get(s.no)?.label }));
    const waiting = homes.filter((h) => h.no == null).map((h) => ({ no: null, who: h.who }));
    const unknown = this.toCome().map(() => ({ no: null, who: null }));
    return [...built, ...waiting, ...unknown].map((l) => ({ ...l, text: `${l.no != null ? t('register.no', { no: l.no }) : '?'} – ${l.who ?? '?'}` }));
  }

  // The homes the story will name later (its `home` lines not yet told).
  toCome() {
    const known = new Set(this.story.homes().map((h) => h.name)), out = new Map();
    for (const b of this.story.script?.branches.values() ?? []) {
      for (const step of b.steps) if (step.kind === 'home' && !known.has(step.name)) out.set(step.name, step);
    }
    return [...out.values()];
  }

  // lines not seen when it was last opened (world.story.registerRead)
  unread() {
    const read = new Set([].concat(this.world.story.registerRead ?? []));
    return this.lines().filter((l) => l.no != null && !read.has(l.text));
  }

  markRead() {
    this.world.story.registerRead = this.lines().map((l) => l.text);
  }

  toggle(show = !this.open) {
    if (show === this.open) return;
    if (show) {
      this.write();
      this.fit();
    }
    reveal(this.el, show, { rows: 'p' });
    this.button.classList.toggle('on', show);
    this.button.setAttribute('aria-expanded', String(show));
    if (show) {
      this.markRead();
      this.world.events.emit('story:changed'); // (saved)
    }
  }

  // As wide as the bar it hangs from (the town's name and its buttons),
  // under its left edge: one box under the other.
  fit() {
    const bar = this.button.closest('.title')?.getBoundingClientRect();
    if (!bar?.width) return;
    this.el.style.width = `${Math.round(bar.width)}px`;
    this.el.style.left = `${Math.round(bar.left)}px`;
  }

  // The entry: the lines written since it was last read wiped in.
  write() {
    const fresh = new Set(this.unread().map((l) => l.text));
    const lines = this.lines().map((l) => {
      const no = l.no != null ? `<button data-no="${l.no}"${l.label ? ` title="${esc(l.label)}"` : ''}>${esc(t('register.no', { no: l.no }))}</button>` : '?';
      const cls = [l.no == null && 'waiting', fresh.has(l.text) && 'written'].filter(Boolean).join(' ');
      return `<p${cls ? ` class="${cls}"` : ''}>${no} – ${esc(l.who ?? '?')}</p>`;
    });
    this.el.innerHTML = `
      <div class="panel-head"><span>${t('register')}</span><button class="close" aria-label="${t('close')}">×</button></div>
      <div class="panel-body">${lines.join('')}</div>`;
  }

  refresh() {
    const homes = this.story.homes();
    this.button.classList.toggle('hidden', !homes.length);
    this.button.classList.toggle('is-new', this.unread().length > 0);
    if (!homes.length && this.open) this.toggle(false);
    else if (this.open) {
      this.write();
      this.fit();
      this.markRead();
    }
  }
}
