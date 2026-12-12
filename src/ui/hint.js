// What a drawing does, said in a small bubble the way people's talk is
// (ui/bubbles.js: the same pencil sheet, its tail pointing at the control)
// instead of the browser's own tooltip, which doesn't belong on the paper.
//
// A control asks for one with `data-hint="Otočit"`, and its key, if it has
// one, with `data-hint-key="Tab"`: the key is written small after the name,
// so the controls themselves stay just their drawings. A part of the control
// marked `data-hint-anchor` is what the tail points at (a slider's knob).
//
// The bubble comes when the pointer rests on the control a moment (at once
// when it moves along to the next one), when the keyboard brings it into
// focus, or when a finger is held on it; it goes as soon as the pointer
// leaves, the control is pressed or a key is pressed.
//
// pointOut(control, text, side) puts a bubble of its own at a control, there
// until pointOut(null): the game pointing at something the player should
// try now (ui/tips.js: the Build menu's options, the camera at the story's end;
// `side`: left of it, as the controls' own hints, or above).

import { chatSprite } from './bubbles.js';
import { sketchLine, seedOf } from '../render/sketch.js';

const NS = 'http://www.w3.org/2000/svg';
const WAIT = 380;      // ms the pointer rests on a control before its bubble comes
const ALONG = 400;     // ms after one goes that the next comes at once
const HOLD = 450;      // ms a finger rests on a control before its bubble comes
const TOLD = 1600;     // ms it then stays
const GAP = 16;        // px between the control and the bubble (the tail's room)
const EDGE = 8;        // px kept clear round the screen
const FRAME = 11;      // px: the sheet's border (styles.css .hint)

let el = null, textEl = null, tailEl = null;
let target = null, timer = 0, goneAt = -Infinity, held = null;

// a bubble's sheet, its words and its tail
function sheet() {
  const box = document.createElement('div');
  box.className = 'hint hidden';
  box.setAttribute('aria-hidden', 'true'); // (the controls carry their aria-label)
  box.innerHTML = `<span class="hint-text"></span><svg class="hint-tail"></svg>`;
  document.body.appendChild(box);
  return { el: box, textEl: box.firstChild, tailEl: box.lastChild };
}

export function startHints() {
  if (el) return;
  ({ el, textEl, tailEl } = sheet());

  const of = (e) => e.target.closest?.('[data-hint]');
  addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const t = of(e);
    if (t === target) return;
    if (!t) return hide();
    hide();
    target = t;
    timer = setTimeout(() => show(t), performance.now() - goneAt < ALONG ? 0 : WAIT);
  }, true);
  addEventListener('pointerout', (e) => {
    if (target && !target.contains(e.relatedTarget)) hide();
  }, true);
  addEventListener('pointerdown', (e) => {
    hide();
    goneAt = -Infinity; // (the next one waits again)
    const t = e.pointerType === 'touch' && of(e);
    if (!t) return;
    held = null;
    timer = setTimeout(() => {
      held = t;
      show(t);
      timer = setTimeout(hide, TOLD);
    }, HOLD);
  }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => {
    if (e.pointerType === 'touch' && !held) clearTimeout(timer);
  }, true);
  // a finger lifted after its bubble came doesn't press the control too
  addEventListener('click', (e) => {
    if (held && held.contains(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); }
    held = null;
  }, true);
  addEventListener('contextmenu', (e) => { if (of(e)) e.preventDefault(); }, true); // (a long press on Android)
  addEventListener('focusin', (e) => {
    const t = of(e);
    if (t && t.matches(':focus-visible')) { hide(); target = t; show(t); }
  });
  addEventListener('focusout', () => hide());
  addEventListener('keydown', (e) => { if (e.key !== 'Tab' || !target?.matches(':focus-visible')) hide(); }, true);
  addEventListener('wheel', () => hide(), { passive: true, capture: true });
  addEventListener('blur', () => hide());
}

function hide() {
  clearTimeout(timer);
  if (target && !el.classList.contains('hidden')) goneAt = performance.now();
  target = null;
  el?.classList.add('hidden');
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function show(t) {
  if (!t.isConnected || !t.dataset.hint) return;
  if (!(t.querySelector('[data-hint-anchor]') ?? t).getBoundingClientRect().width) return;
  target = t;
  put({ el, textEl, tailEl }, t, t.dataset.hint, t.dataset.hintKey);
}

let told = null, toldAt = null, toldText = '';
export function pointOut(t, text = '', side = 'left') {
  if (!t || !t.isConnected) {
    told?.el.classList.add('hidden');
    toldAt = null;
    return;
  }
  // (each frame is fine: drawn again only when the control or the words move)
  const r = t.getBoundingClientRect();
  if (!r.width) return pointOut(null);
  const key = `${Math.round(r.left)},${Math.round(r.top)},${side}`;
  told ??= sheet();
  if (toldAt === key && toldText === text && !told.el.classList.contains('hidden')) return;
  toldAt = key;
  toldText = text;
  put(told, t, text, null, side);
}

function put({ el, textEl, tailEl }, t, text, key = null, side = getComputedStyle(t).getPropertyValue('--hint-side').trim()) {
  // pointed at a part of it where it says so (a slider: its knob)
  const r = (t.querySelector('[data-hint-anchor]') ?? t).getBoundingClientRect();
  textEl.innerHTML = esc(text) + (key ? ` <span class="hint-key">${esc(key)}</span>` : '');
  el.style.setProperty('--chat-sprite', chatSprite());
  el.classList.remove('hidden', 'pop');
  const w = el.offsetWidth, h = el.offsetHeight;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  // over the control, or under it where there's no room above; beside it,
  // to the left, where the controls stand in a column (--hint-side: left,
  // styles.css), so it doesn't cover the next one down
  const at = side === 'left' && r.left - GAP - w > EDGE ? 'left' : r.top - GAP - h < EDGE ? 'below' : 'above';
  let x, y;
  if (at === 'left') {
    x = r.left - GAP - w;
    y = Math.max(EDGE, Math.min(innerHeight - h - EDGE, cy - h / 2));
  } else {
    x = Math.max(EDGE, Math.min(innerWidth - w - EDGE, cx - w / 2));
    y = at === 'below' ? r.bottom + GAP : r.top - GAP - h;
  }
  el.style.translate = `${x.toFixed(0)}px ${y.toFixed(0)}px`;
  el.dataset.at = at;
  // the tail: from the sheet's line (3 px in from its edge) to the control,
  // kept off the rounded corners, in the padding box's px (styles.css)
  let root, tip;
  if (at === 'left') {
    root = [x + w - 3, Math.max(y + 14, Math.min(y + h - 14, cy))];
    tip = [r.left - 1, cy];
  } else {
    const along = x + Math.max(16, Math.min(w - 16, cx - x));
    root = at === 'below' ? [along, y + 3] : [along, y + h - 3];
    tip = [along + Math.max(-5, Math.min(5, (cx - along) / 2)), at === 'below' ? r.bottom + 1 : r.top - 1];
  }
  const l = Math.hypot(tip[0] - root[0], tip[1] - root[1]) || 1;
  const dir = [(tip[0] - root[0]) / l, (tip[1] - root[1]) / l], across = [-dir[1], dir[0]];
  const o = [x + FRAME, y + FRAME];
  const p = ([px, py], k = 0, back = 0) => [px + across[0] * k - dir[0] * back - o[0], py + across[1] * k - dir[1] * back - o[1]];
  const a = p(root, 6), c = p(root, -6), ia = p(root, 6, 4), ic = p(root, -6, 4), tp = p(tip);
  const s = seedOf(Math.round(cx), Math.round(r.top), 7);
  tailEl.innerHTML = `<path class="paper" d="M${ia}L${tp}L${ic}Z"/>`
    + `<path class="pen" d="${sketchLine(a, tp, s, { bow: 0.8 })}${sketchLine(tp, c, s + 1, { bow: 0.8 })}"/>`;
  el.style.transformOrigin = `${(root[0] - x).toFixed(0)}px ${(root[1] - y).toFixed(0)}px`;
  void el.offsetWidth;
  el.classList.add('pop');
}
