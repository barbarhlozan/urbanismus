// The story told on the map: what people say in a house is written on one
// sheet over it, a bubble that grows a line at a time, read down like a
// page, as in a play's script: each line the speaker's name in capitals,
// a colon and the words in quotes, those that wrap set in under the words, so the
// names stand out down the left; the newest in full ink at the bottom by
// the roof, the older ones faint, the tail under it while the talk goes on. A new line is just there, as
// written. The sheet never reaches past the top of the screen: before it
// would, its oldest lines go. When the talk ends the tail goes first, then
// the whole sheet at once, fading away.
// A crowd's lines (`crowd`) are sheets of their own, scattered round.
// The narrator's lines (`narrator` in the story file), narration and the
// choices are a caption at the bottom of the screen instead.
//
// The storyteller (src/story/storyteller.js) drives it:
//
//   await bubbles.say(speaker, text, { at })   at: the building, or null for
//                                              the caption; resolves when the
//                                              player goes on
//   …{ crowd: true }      a bubble that goes by itself after a while; resolves
//                         a moment later, so the next one comes over it
//   await bubbles.choose(['…', '…'])           resolves with the index picked
//   bubbles.close({ after })   the tail goes, `after` s later the sheet
//   bubbles.frame()       every frame: the bubbles follow their buildings
//   bubbles.onSpeak(speaker, text, { crowd }) / onHush()   a line begun by
//                         someone (narration has nobody) and gone on from:
//                         their voice murmurs it (main.js, audio/voice.js)
//
// Click a bubble or the caption (or Enter) to go on; a click while the line
// is still being written shows all of it first. Choices: click, 1–9, or
// ↑ ↓ and Enter. A building off screen: its bubbles wait at the edge of the
// screen on its side, their tails pointing out towards it, as if someone
// were talking from over there.

import { sketchLine, seedOf } from '../render/sketch.js';
import { smooth } from '../render/people.js';
import { mulberry32 } from '../core/random.js';
import { brushPathData } from '../render/brush.js';
import { toothMaskURL } from '../render/tooth.js';
import { language } from '../core/text.js';

// the quotes round what's said, as the language prints them
const QUOTES = { cs: ['„', '“'], en: ['“', '”'] };

const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const KEEP = 12;     // lines kept in a stack (a longer talk: its first go, so it doesn't climb off the screen)
const EDGE = 14;     // px kept clear round the screen
const FRAME = 11;    // px: the sprite's border slice, on screen

// The bubble, drawn once per scheme: a rounded box in one pencil line
// whose ends overlap where it closes – brushed (brush.js) and grained by
// the paper's tooth as the UI's other lines are, in the UI's frame pen
// (1.3 × --stroke) – paper inside. 120×72, sliced 26 in.
const TOOTH_PX = 96; // (the tooth's tile, as ui/sketchFrame.js lays it)
let sprite = null;
export function chatSprite() {
  const css = getComputedStyle(document.documentElement);
  const ink = css.getPropertyValue('--main').trim() || '#3a2c24', paper = css.getPropertyValue('--bg').trim() || '#f3eee2';
  const pen = 1.3 * (parseFloat(getComputedStyle(document.getElementById('ui') ?? document.documentElement).getPropertyValue('--stroke')) || 1);
  if (sprite?.ink === ink && sprite.paper === paper && sprite.pen === pen) return sprite.url;
  const shape = (open) => {
    const rnd = mulberry32(11), N = 34, a0 = Math.PI * 0.62, e = 3.6, pts = [];
    for (let i = 0; i <= (open ? N + 3 : N - 1); i++) {
      const a = a0 + (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const j = 1 + (rnd() - 0.5) * 0.025 - (i > N ? 0.012 * (i - N) : 0);
      pts.push([60 + Math.sign(c) * Math.abs(c) ** (2 / e) * 57 * j, 36 + Math.sign(s) * Math.abs(s) ** (2 / e) * 33 * j]);
    }
    return smooth(pts, !open);
  };
  const line = shape(true), ribbon = brushPathData(line, pen);
  const tooth = `<defs><pattern id="t" patternUnits="userSpaceOnUse" width="${TOOTH_PX}" height="${TOOTH_PX}"><image href="${toothMaskURL()}" width="${TOOTH_PX}" height="${TOOTH_PX}"/></pattern>`
    + `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="72" style="mask-type:alpha"><rect width="120" height="72" fill="url(#t)"/></mask></defs>`;
  const svg = `<svg xmlns="${NS}" width="120" height="72" viewBox="0 0 120 72">${tooth}<path d="${shape(false)}" fill="${paper}"/>`
    + (ribbon ? `<path d="${ribbon}" fill="${ink}" mask="url(#m)"/>` : `<path d="${line}" fill="none" stroke="${ink}" stroke-width="${pen}" stroke-linecap="round" mask="url(#m)"/>`) + '</svg>';
  sprite = { ink, paper, pen, url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")` };
  return sprite.url;
}

export class Bubbles {
  // roofOf(structure): where its roof is, in client px (main.js, from the
  // renderer and the camera)
  // avoid: what the caption keeps above (the Build menu, at the bottom)
  constructor(root, { roofOf, typing = 55, avoid = null } = {}) {
    this.roofOf = roofOf;
    this.avoid = avoid;
    this.speed = typing;
    this.layer = document.createElement('div');
    this.layer.className = 'story-bubbles';
    this.cap = document.createElement('div');
    this.cap.className = 'story-cap hidden';
    this.cap.setAttribute('aria-live', 'polite');
    this.cap.innerHTML = '<div class="cap-name"></div><div class="cap-text"></div><div class="cap-choices"></div>';
    root.append(this.layer, this.cap);
    this.capName = this.cap.querySelector('.cap-name');
    this.capText = this.cap.querySelector('.cap-text');
    this.capChoices = this.cap.querySelector('.cap-choices');
    this.list = [];         // the lines shown, oldest first: { who, place, sheet, el (its row), dropAt? }
    this.sheets = [];       // the bubbles they're written on, oldest first
    this.count = 0;
    this.last = null;       // (when the last frame was, for easing)
    this.pending = null;    // { kind: 'say' | 'choose', resolve }
    this.line = null;       // what's being written: { start, text, el?, cap? }
    this.onSpeak = null;
    this.onHush = null;
    this.voiced = null;     // the line a voice is saying: 'line' or 'crowd'

    this.layer.addEventListener('click', (e) => {
      if (e.target.closest('.bb')) this.next();
    });
    this.cap.addEventListener('click', (e) => {
      const pick = e.target.closest('[data-pick]');
      if (pick) return this.pick(Number(pick.dataset.pick));
      if (this.pending?.kind === 'say') this.next();
    });
  }

  get open() {
    return !!this.pending || this.list.some((b) => b.dropAt == null) || !this.cap.classList.contains('hidden');
  }

  now() {
    return performance.now() / 1000;
  }

  // `title`: a heading for a caption nobody says; `instant`: all at once.
  say(speaker, text, { at = null, crowd = false, title = null, instant = false } = {}) {
    this.finish();
    this.flush();
    if (speaker) {
      this.voiced = crowd && at ? 'crowd' : 'line';
      this.onSpeak?.(speaker, text, { crowd: crowd && !!at });
    }
    if (!at) return this.caption(speaker ?? title, text, { narration: !speaker, instant });
    this.hideCaption();
    for (const b of this.list) b.dim = false;
    const b = this.bubble(speaker, text, at, crowd);
    if (crowd) {
      // it goes by itself, and the next comes over it in a moment
      return new Promise((resolve) => {
        const t = setTimeout(() => { this.pending = null; resolve(); }, 900 + Math.random() * 500);
        this.pending = { kind: 'say', crowd: true, resolve: () => { clearTimeout(t); resolve(); } };
      });
    }
    // (a bubble comes whole, like a text message; only the caption is written out)
    this.line = { start: -1e9, text, bubble: b };
    return new Promise((resolve) => { this.pending = { kind: 'say', resolve }; });
  }

  choose(options) {
    this.finish();
    this.flush();
    for (const b of this.list) b.dim = true; // (the scene stays, faded)
    this.showCaption();
    this.cap.classList.add('choosing');
    this.capName.hidden = true;
    this.capText.textContent = '';
    this.focus = 0;
    this.capChoices.innerHTML = options.map((o, i) => `<button data-pick="${i}"><span class="cap-n">${i + 1}</span>${esc(o)}</button>`).join('');
    this.chosenAt = performance.now() + 450; // (an Enter still held from the last line doesn't pick)
    this.markFocus();
    return new Promise((resolve) => { this.pending = { kind: 'choose', resolve }; });
  }

  // after: the talk left hanging a while (its tail gone at once) before
  // the sheet goes, whole
  close({ after = 0 } = {}) {
    this.finish();
    this.line = null;
    const now = this.now();
    for (const b of this.list) if (b.dropAt == null) b.dropAt = now + after;
    this.hideCaption();
  }

  // The talk left unanswered and closed at once (a branch broken off,
  // storyteller.js goto): what was waited for is never given.
  abandon() {
    this.pending = null;
    this.capChoices.innerHTML = '';
    this.close();
  }

  // Keys while it's open: Enter goes on (or picks), ↑ ↓ and 1–9 the
  // choices. True if the key was used.
  key(e) {
    if (!this.pending) return false;
    if (this.pending.kind === 'choose') {
      const n = this.capChoices.children.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        this.focus = (this.focus + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        this.markFocus();
        return true;
      }
      if (/^[1-9]$/.test(e.key) && +e.key <= n) {
        this.pick(+e.key - 1);
        return true;
      }
      if (e.key === 'Enter') {
        if (performance.now() > this.chosenAt) this.pick(this.focus);
        return true;
      }
      return false;
    }
    if (e.key === 'Enter') {
      this.next();
      return true;
    }
    return false;
  }

  // ---------- the caption ----------

  caption(name, text, { narration, instant }) {
    for (const b of this.list) b.dim = true;
    this.showCaption();
    this.cap.classList.remove('choosing');
    this.cap.classList.toggle('narration', narration);
    this.capName.textContent = name ?? '';
    this.capName.hidden = !name;
    this.capChoices.innerHTML = '';
    this.line = { start: instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? -1e9 : this.now(), text, el: this.capText };
    this.write(this.line);
    return new Promise((resolve) => { this.pending = { kind: 'say', resolve }; });
  }

  showCaption() {
    this.cap.classList.remove('hidden');
    this.placeCaption();
  }

  // Up above the Build menu where they'd overlap (it changes size as it
  // opens and folds: looked at every frame while the caption shows).
  placeCaption() {
    const other = this.avoid && document.querySelector(this.avoid);
    this.cap.style.bottom = '';
    if (!other) return;
    const a = this.cap.getBoundingClientRect(), b = other.getBoundingClientRect();
    const overlap = b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    if (overlap) this.cap.style.bottom = `${innerHeight - b.top + 10}px`;
  }

  hideCaption() {
    this.cap.classList.add('hidden');
    this.capChoices.innerHTML = '';
  }

  markFocus() {
    [...this.capChoices.children].forEach((b, i) => b.classList.toggle('focus', i === this.focus));
  }

  pick(i) {
    if (this.pending?.kind !== 'choose') return;
    const { resolve } = this.pending;
    this.pending = null;
    this.cap.classList.remove('choosing');
    this.capChoices.innerHTML = '';
    this.hideCaption();
    resolve(i);
  }

  // ---------- going on ----------

  // A building clicked: the talk written over it goes on, as a click on
  // its sheet would. True if there was one.
  click(at) {
    if (!this.talkingAt(at)) return false;
    this.next();
    return true;
  }

  // Is there a bubble over this building (a talk, not yet gone)?
  over(at) {
    return this.sheets.some((s) => !s.crowd && s.place === at.id && s.dropAt == null);
  }

  // Is a line waiting for the player to go on (not a choice, which wants
  // picking, nor a crowd's, which goes by itself)?
  waits() {
    return this.pending?.kind === 'say' && !this.pending.crowd;
  }

  // Is a talk going on over this building, waiting for the player?
  talkingAt(at) {
    return !!this.pending && this.list.some((b) => !b.crowd && b.dropAt == null && b.place === at.id);
  }

  next() {
    if (this.writing()) return this.finishWriting(); // first: the whole line
    this.finish();
  }

  finish() {
    const p = this.pending;
    this.pending = null;
    // (a crowd's lines talk over each other: theirs runs on)
    if (this.voiced === 'line') this.onHush?.();
    this.voiced = null;
    if (p?.kind === 'say') p.resolve();
    if (p?.kind === 'choose') p.resolve(0);
  }

  writing() {
    const l = this.line;
    return !!l && !!this.speed && (this.now() - l.start) * this.speed < l.text.length;
  }

  finishWriting() {
    if (this.line) this.line.start = -1e9;
  }

  // The last line written out in full before another takes its place.
  flush() {
    if (!this.line) return;
    this.line.start = -1e9;
    this.write(this.line);
    this.line = null;
  }

  // The line laid out whole (the bubble doesn't grow as it's written), the
  // part not written yet there, unseen.
  write(l) {
    const n = !this.speed ? l.text.length : Math.max(0, Math.min(l.text.length, Math.floor((this.now() - l.start) * this.speed) + 1));
    if (n === l.shown) return;
    l.shown = n;
    const el = l.el ?? l.bubble.el.querySelector('.bb-text');
    el.innerHTML = n >= l.text.length ? esc(l.text) : `${esc(l.text.slice(0, n))}<span class="un">${esc(l.text.slice(n))}</span>`;
  }

  // ---------- bubbles ----------

  // A line said at a house: a row on its sheet (a new sheet if the talk
  // there has ended, or for a crowd's line). Said by someone standing out
  // on the map (`at.group`: the story's spot), on the one sheet over them
  // all, its tail to whoever said the last line.
  bubble(who, text, at, crowd) {
    const over = at.group ?? at, place = over.id;
    let sheet = crowd ? null : this.sheets.find((o) => !o.crowd && o.place === place && this.list.some((l) => l.sheet === o && l.dropAt == null));
    if (!sheet) sheet = this.sheet(over, crowd);
    const row = document.createElement('div');
    row.className = 'bb-line';
    const [open, close] = QUOTES[language()] ?? QUOTES.en;
    row.innerHTML = `<span class="bb-name">${esc(who)}:</span> ${open}<span class="bb-text"><span class="un">${esc(text)}</span></span>${close}`;
    sheet.rows.appendChild(row);
    const b = { who, at, place, crowd, sheet, el: row };
    if (crowd) b.line = { start: -1e9, text, bubble: b };
    // no more than KEEP lines kept at a house
    const kept = this.list.filter((o) => o.sheet === sheet && o.dropAt == null);
    for (const o of kept.slice(0, Math.max(0, kept.length - KEEP + 1))) this.drop(o);
    this.list.push(b);
    return b;
  }

  sheet(at, crowd) {
    this.layer.style.setProperty('--chat-sprite', chatSprite());
    const el = document.createElement('div');
    el.className = 'bb pop'; // (it pops up from its tail as it comes: styles.css)
    el.innerHTML = '<div class="bb-lines"></div>';
    // its tail in an <svg> of its own, behind its letters
    const ink = document.createElementNS(NS, 'svg');
    ink.setAttribute('class', 'ink');
    const g = document.createElementNS(NS, 'g');
    ink.appendChild(g);
    el.prepend(ink);
    this.layer.appendChild(el);
    const n = ++this.count, rnd = mulberry32(seedOf(n, 9));
    const s = { at, place: at.id, crowd, el, g, rows: el.lastChild, n, seed: seedOf(n, 31), born: this.now(),
      jitter: crowd ? [(rnd() - 0.5) * 260, 20 - rnd() * 110] : [0, 0], rel: null, fresh: true, dropAt: null };
    this.sheets.push(s);
    return s;
  }

  drop(b) {
    b.dropAt ??= this.now();
  }

  // Every frame: write, lay out, follow the buildings.
  frame() {
    const now = this.now();
    // (how far things ease this frame: most of the way in about half a second)
    this.ease = this.last == null ? 1 : 1 - Math.exp(-Math.min(0.1, now - this.last) / 0.16);
    this.last = now;
    if (this.line) this.write(this.line);
    if (!this.cap.classList.contains('hidden')) this.placeCaption();
    for (const b of this.list) {
      if (b.line) this.write(b.line);
      if (b.crowd && now - b.sheet.born > 3.8) this.drop(b);
    }
    // a sheet goes with the last of its lines; those going before it fade
    // off it, the rest of it closing up
    for (const s of this.sheets) {
      const lines = this.list.filter((b) => b.sheet === s);
      s.dropAt = lines.length && lines.every((b) => b.dropAt != null) ? Math.max(...lines.map((b) => b.dropAt)) : null;
    }
    const early = (b) => b.dropAt != null && (b.sheet.dropAt == null || b.dropAt < b.sheet.dropAt);
    this.list = this.list.filter((b) => {
      if (b.sheet.dropAt != null && now - b.sheet.dropAt >= 0.4) return false;
      if (early(b) && now >= b.dropAt) {
        if (now - b.dropAt >= 0.4) { b.el.remove(); return false; }
        b.el.classList.add('going');
      }
      return true;
    });
    this.sheets = this.sheets.filter((s) => {
      if (s.dropAt == null || now - s.dropAt < 0.4) return true;
      s.el.remove();
      return false;
    });
    if (!this.sheets.length) return;
    const W = innerWidth, H = innerHeight;

    // a stack a building (a crowd's lines each their own), newest first
    const stacks = new Map();
    for (const s of [...this.sheets].reverse()) {
      const key = s.crowd ? `c${s.n}` : s.place;
      if (!stacks.has(key)) stacks.set(key, []);
      stacks.get(key).push(s);
    }
    for (const stack of stacks.values()) this.layStack(stack, W, H);
  }

  // One building's sheets (more than one only while an old talk goes as a
  // new one starts): over its roof, the newest lowest, growing upwards. Off
  // screen, the stack is moved in, whole, to the edge on the building's side.
  layStack(stack, W, H) {
    const now = this.now();
    const anchor = this.roofOf(stack[0].at);
    if (!anchor) {
      for (const s of stack) s.el.style.opacity = 0;
      return;
    }
    const [ax, ay] = anchor;
    let up = 0;
    const laid = [];
    stack.forEach((s, r) => {
      // the newest line in full ink, those before it faint
      const said = this.list.filter((b) => b.sheet === s && !b.el.classList.contains('going'));
      said.forEach((b, i) => b.el.classList.toggle('old', i < said.length - 1));
      const bottom = -18 - up + s.jitter[1];
      // no taller than the screen has room for above the roof (or, off
      // screen, between its edges): the oldest lines left out, as many as
      // must be (looked at again every frame: the view gliding there, the
      // room grows as the house comes down the screen)
      const room = (ay < EDGE || ay > H - EDGE ? H - 2 * (EDGE + 16) : ay + bottom - EDGE);
      const lines = this.list.filter((b) => b.sheet === s && !b.el.classList.contains('going'));
      for (const b of lines) b.el.hidden = false;
      for (let i = 0; i < lines.length - 1 && s.el.offsetHeight > room; i++) {
        lines[i].el.hidden = true;
      }
      const w = s.el.offsetWidth, h = s.el.offsetHeight;
      const tail = s.crowd || (r === 0 && s.dropAt == null);
      // (it stands where it is at once as it grows: a new line doesn't slide in)
      s.rel = [-w / 2 + s.jitter[0], bottom];
      up += h + 12;
      laid.push({ s, r, w, h, tail, dim: this.list.some((b) => b.sheet === s && b.dim) });
    });

    // off screen: the stack moved in, whole, to the edge on that side
    const off = ax < EDGE || ax > W - EDGE || ay < EDGE || ay > H - EDGE;
    let dx = 0, dy = 0;
    if (off) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const { s, w, h } of laid) {
        x0 = Math.min(x0, ax + s.rel[0]); x1 = Math.max(x1, ax + s.rel[0] + w);
        y0 = Math.min(y0, ay + s.rel[1] - h); y1 = Math.max(y1, ay + s.rel[1]);
      }
      const pad = EDGE + 16; // (room for the tail)
      dx = x0 < pad ? pad - x0 : x1 > W - pad ? W - pad - x1 : 0;
      dy = y0 < pad ? pad - y0 : y1 > H - pad ? H - pad - y1 : 0;
    }

    for (const { s, r, w, h, tail, dim } of laid) {
      let x = ax + s.rel[0] + dx, y = ay + s.rel[1] - h + dy;
      let fade = dim ? 0.35 : 1; // (faded back behind a caption or a choice)
      if (!off) {
        x = Math.max(8, Math.min(W - w - 8, x));
        if (y < 4 && r > 0) fade = 0; // an older talk pushed off the top goes
      }
      const going = s.dropAt != null && now >= s.dropAt;
      s.el.style.opacity = going ? 0 : fade;
      // (placed with `translate`, so its pop – a `transform` – grows round its own tail corner)
      s.el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      // the ink svg sits in the padding box, inside the border
      s.g.setAttribute('transform', `translate(${(-x - FRAME).toFixed(1)} ${(-y - FRAME).toFixed(1)})`);
      // (out on the map, to the head of the one who spoke last)
      const by = this.list.findLast((b) => b.sheet === s)?.at;
      const [tx, ty] = !off && by?.group ? this.roofOf(by) ?? anchor : anchor;
      this.setInk(s, tail ? this.tail(s, x, y, w, h, tx, ty, off) : []);
    }
  }

  // The tail: from under the bubble, at the point of it nearest the house
  // and leaning towards it (eased there as the bubble moves to its lane);
  // or, off screen, out of the side facing the building, pointing to it.
  tail(b, x, y, w, h, ax, ay, off) {
    let root, dir;
    if (!off) {
      // down from under it, clear of its rounded corners, as near the
      // house as it gets; leaning more the further the house is to the side
      const k = this.ease ?? 1;
      const along = w < 52 ? w / 2 : Math.max(24, Math.min(w - 24, ax - x));
      b.along = b.along == null ? along : b.along + (along - b.along) * k;
      const tx = x + b.along;
      const lean = Math.max(-1, Math.min(1, (ax - tx) / 90));
      b.lean = b.lean == null ? lean : b.lean + (lean - b.lean) * k;
      root = [tx, y + h - 3]; // (the sprite's line)
      const l = Math.hypot(b.lean * 0.4, 1);
      dir = [(b.lean * 0.4) / l, 1 / l];
    } else {
      // out of the side facing the building (on the sprite's line, 3 in;
      // not round its rounded corners)
      const cx = x + w / 2, cy = y + h / 2, ddx = ax - cx, ddy = ay - cy, l = Math.hypot(ddx, ddy) || 1;
      dir = [ddx / l, ddy / l];
      const hw = w / 2, hh = h / 2;
      if (Math.abs(dir[0]) * hh > Math.abs(dir[1]) * hw) {
        root = [dir[0] < 0 ? x + 3 : x + w - 3, Math.max(y + 16, Math.min(y + h - 16, cy + dir[1] * (hw / Math.abs(dir[0]))))];
      } else {
        root = [Math.max(x + 22, Math.min(x + w - 22, cx + dir[0] * (hh / Math.abs(dir[1])))), dir[1] < 0 ? y + 3 : y + h - 3];
      }
    }
    const side = [-dir[1], dir[0]];
    const tip = [root[0] + dir[0] * 14, root[1] + dir[1] * 14];
    const a = [root[0] + side[0] * 6, root[1] + side[1] * 6], c = [root[0] - side[0] * 6, root[1] - side[1] * 6];
    const ia = [a[0] - dir[0] * 4, a[1] - dir[1] * 4], ic = [c[0] - dir[0] * 4, c[1] - dir[1] * 4];
    return [
      ['paper', `M${ia[0]} ${ia[1]}L${tip[0]} ${tip[1]}L${ic[0]} ${ic[1]}Z`],
      ['pen', sketchLine(a, tip, b.seed + 3, { bow: 0.8 }) + sketchLine(tip, c, b.seed + 4, { bow: 0.8 })],
    ];
  }

  // Kept as elements, their `d` changed, so the drawing-on plays once.
  setInk(b, parts) {
    while (b.g.children.length > parts.length) b.g.lastChild.remove();
    parts.forEach(([cls, d], i) => {
      let p = b.g.children[i];
      if (!p) {
        p = document.createElementNS(NS, 'path');
        p.setAttribute('pathLength', '1');
        b.g.appendChild(p);
        if (cls === 'pen' && b.fresh) p.classList.add('fresh');
      }
      p.setAttribute('class', cls === 'pen' ? `pen${p.classList.contains('fresh') ? ' fresh' : ''}` : 'paper');
      p.setAttribute('d', d);
    });
    if (parts.length) b.fresh = false;
  }
}
