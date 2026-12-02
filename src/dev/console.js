// The game's own console, for making the game: the key above Tab opens it
// (` on an English keyboard, ; on a Czech one – by place, so any layout),
// Esc or the same key puts it away. Without ?dev the key has to be held
// for HOLD, so a player doesn't come upon it by chance. Whatever
// window.cmd can do is typed here without the `cmd.`:
//
//   story.goto('Vecer')     place('house', 20, 20)     weather('rain')
//   story.times             (a bare name of something to do does it)
//   weather.rain            (one word after a dot: what it's done with)
//   place house 20 20       (words after a space: what it's done with –
//                           numbers as numbers, the rest as words)
//   help / help story       the list of everything, or what has that word
//   clear                   the lines above wiped
//
// While typing, what fits is offered under the line, each with its line of
// the help (dev/commands.js helpLines): Tab takes the one marked, ↑ ↓ go
// through them, and once a ( is open the help of what's being called stays
// there. ↑ ↓ with nothing offered go back through what was typed before,
// kept in this browser. Lists of records come out as tables, errors in
// the detail colour.
//
// A panel as every other (styles.css "Panels", the pen frame, motion.js),
// at the bottom left; while it's open the game's keys wait.
//
//   new DevConsole(root, cmd, { hold })   toggle(show) / open / key(e)
//     hold()   must the key be held to open it?

import { reveal, isShown } from '../ui/motion.js';
import { sketchFrame } from '../ui/sketchFrame.js';
import { t } from '../core/text.js';

const HISTORY_KEY = 'urbanismus.console';
const HOLD = 3000;     // ms the key is held to open it without ?dev
const KEEP = 100;      // lines typed kept
const OFFER = 10;      // things offered at most
const LONG = 4000;     // characters of a result shown at most

const esc = (v) => String(v).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const NAME = /^[A-Za-z_$][\w$]*$/;
const PATH = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/;

export class DevConsole {
  constructor(root, cmd, { hold = () => false } = {}) {
    this.cmd = cmd;
    this.hold = hold;
    this.scope = Object.fromEntries(Object.entries(cmd).filter(([k]) => NAME.test(k)));
    this.scope.cmd = cmd;
    this.helps = helpsOf(cmd.help.lines?.() ?? []);
    try { this.history = JSON.parse(localStorage.getItem(HISTORY_KEY)) ?? []; } catch { this.history = []; }
    this.back = this.history.length; // where ↑ ↓ are in it
    this.offered = [];
    this.marked = 0;

    this.el = document.createElement('div');
    this.el.className = 'panel dev-console hidden';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', t('console'));
    this.el.innerHTML = `
      <div class="dc-out" aria-live="polite"></div>
      <div class="dc-offer"></div>
      <label class="dc-line"><span aria-hidden="true">›</span><input spellcheck="false" autocomplete="off"></label>`;
    root.appendChild(this.el);
    sketchFrame(this.el);
    this.out = this.el.querySelector('.dc-out');
    this.offerEl = this.el.querySelector('.dc-offer');
    this.input = this.el.querySelector('input');
    this.input.addEventListener('input', () => this.suggest());
    this.input.addEventListener('click', () => this.suggest());
    // the game's keys wait while it's open (main.js listens on the window)
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      this.onKey(e);
    });
    const letGo = () => clearTimeout(this.holding);
    addEventListener('keyup', (e) => { if (e.code === 'Backquote') letGo(); });
    addEventListener('blur', letGo); // (the window's: the key's keyup would go elsewhere)
    this.offerEl.addEventListener('mousedown', (e) => {
      const row = e.target.closest('[data-i]');
      if (!row) return;
      e.preventDefault();
      this.marked = Number(row.dataset.i);
      this.take();
    });
  }

  get open() {
    return isShown(this.el);
  }

  // The key above Tab, from the game (main.js): open or put away.
  key(e) {
    if (e.code !== 'Backquote' || e.metaKey || e.ctrlKey || e.altKey) return false;
    e.preventDefault();
    if (e.repeat) return true;
    clearTimeout(this.holding);
    if (!this.open && this.hold()) this.holding = setTimeout(() => this.toggle(true), HOLD);
    else this.toggle();
    return true;
  }

  toggle(show = !this.open) {
    reveal(this.el, show, { from: [0, 12] });
    if (show) {
      requestAnimationFrame(() => this.input.focus({ preventScroll: true }));
    } else {
      this.input.blur();
    }
  }

  onKey(e) {
    if (e.code === 'Backquote' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (e.repeat) return; // (still held from opening it)
      return this.toggle(false);
    }
    const offering = this.offered.length > 0;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (offering) this.hideOffer();
      else this.toggle(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const src = this.input.value;
      this.input.value = '';
      this.hideOffer();
      this.run(src);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      if (offering) this.take();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const step = e.key === 'ArrowUp' ? -1 : 1;
      if (offering) {
        this.marked = (this.marked + step + this.offered.length) % this.offered.length;
        this.showOffer();
      } else {
        this.back = Math.max(0, Math.min(this.history.length, this.back + step));
        this.input.value = this.history[this.back] ?? '';
        this.hideOffer();
      }
    }
  }

  // ----- running -----

  async run(src) {
    src = src.trim();
    if (!src) return;
    this.remember(src);
    this.print(`› ${src}`, 'dc-typed');
    const words = src.split(/\s+/);
    if (words[0] === 'clear' && words.length === 1) {
      this.out.innerHTML = '';
      return;
    }
    if (words[0] === 'help' && !src.includes('(')) {
      const about = words.slice(1).join(' ').toLowerCase();
      const lines = (this.cmd.help.lines?.() ?? []).map((l) => l.replaceAll('cmd.', ''));
      const shown = about ? lines.filter((l) => l.toLowerCase().includes(about)) : lines;
      this.print(shown.length ? shown.join('\n') : t('console.none'), 'dc-help');
      return;
    }
    try {
      let value;
      // a bare name of something to do: done
      const named = PATH.test(src) ? this.resolve(src) : undefined;
      const plain = named === undefined && this.plainCall(src);
      if (typeof named === 'function') value = named.call(this.parent(src));
      else if (plain) value = plain.fn.apply(this.parent(plain.path), plain.args);
      else value = this.evaluate(src);
      if (value && typeof value.then === 'function') value = await value;
      this.result(value);
    } catch (err) {
      this.print(err?.message ?? String(err), 'dc-error');
    }
  }

  // as an expression, or else as statements, with cmd's names in reach
  evaluate(src) {
    const names = Object.keys(this.scope), values = Object.values(this.scope);
    let fn;
    try {
      fn = new Function(...names, `"use strict"; return (${src}\n);`);
    } catch (asExpression) {
      // (neither: the expression's mistake is the one that says most)
      try { fn = new Function(...names, `"use strict"; ${src}`); } catch { throw asExpression; }
    }
    return fn(...values);
  }

  // Without the brackets: `weather.fair` (a word after a dot that is no name
  // on it) or `place house 20 20` (words after a space), else null.
  plainCall(src) {
    const dotted = /^(.+)\.([\w$-]+)$/.exec(src);
    if (dotted && PATH.test(dotted[1])) {
      const fn = this.resolve(dotted[1]);
      if (typeof fn === 'function' && !(dotted[2] in fn)) return { fn, path: dotted[1], args: [dotted[2]] };
    }
    const spaced = /^([A-Za-z_$][\w$.]*)\s+(.+)$/.exec(src);
    if (!spaced || !PATH.test(spaced[1])) return null;
    const fn = this.resolve(spaced[1]);
    if (typeof fn !== 'function') return null;
    const args = [...spaced[2].matchAll(/'([^']*)'|"([^"]*)"|([^\s,]+)/g)].map(([, a, b, w]) => {
      if (w === undefined) return a ?? b;
      if (w === 'true' || w === 'false') return w === 'true';
      return w !== '' && !Number.isNaN(Number(w)) ? Number(w) : w;
    });
    return { fn, path: spaced[1], args };
  }

  resolve(path) {
    let at = this.scope;
    for (const part of path.split('.')) {
      if (at == null) return undefined;
      at = at[part];
    }
    return at;
  }

  parent(path) {
    const parts = path.split('.');
    return parts.length > 1 ? this.resolve(parts.slice(0, -1).join('.')) : this.cmd;
  }

  remember(src) {
    if (this.history.at(-1) !== src) this.history.push(src);
    this.history = this.history.slice(-KEEP);
    this.back = this.history.length;
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(this.history)); } catch { /* storage unavailable */ }
  }

  // ----- what comes out -----

  result(v) {
    if (v === undefined) return this.print('✓', 'dc-note');
    if (Array.isArray(v) && v.length && v.every((r) => r && typeof r === 'object' && !Array.isArray(r))) return this.table(v);
    if (typeof v === 'string') return this.print(v);
    this.print(show(v));
  }

  table(rows) {
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const cell = (x) => esc(typeof x === 'object' && x !== null ? show(x, 200) : x ?? '');
    const el = document.createElement('table');
    el.className = 'dc-table';
    el.innerHTML = `<tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>`
      + rows.slice(0, 200).map((r) => `<tr>${cols.map((c) => `<td>${cell(r[c])}</td>`).join('')}</tr>`).join('');
    this.add(el);
  }

  print(text, cls = '') {
    const el = document.createElement('pre');
    el.className = `dc-text ${cls}`;
    el.textContent = text;
    this.add(el);
  }

  add(el) {
    this.out.appendChild(el);
    this.out.scrollTop = this.out.scrollHeight;
  }

  // ----- what's offered while typing -----

  suggest() {
    const before = this.input.value.slice(0, this.input.selectionStart ?? this.input.value.length);
    // the help of what's being called, once its ( is open
    const call = /([A-Za-z_$][\w$.]*)\(([^()]*)$/.exec(before);
    const word = /([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\.?)$/.exec(before)?.[1] ?? '';
    if (call && !word) return this.showOffer([], this.helps.get(call[1]));
    if (!word) return this.hideOffer();
    const dot = word.lastIndexOf('.');
    const base = dot < 0 ? null : word.slice(0, dot), part = word.slice(dot + 1).toLowerCase();
    const from = base ? this.resolve(base) : { ...this.scope, help: 1, clear: 1 };
    if (from == null || (typeof from !== 'object' && typeof from !== 'function')) return this.hideOffer();
    // after a command and a dot: the words its help line names ('fair' | 'rain'…)
    if (typeof from === 'function') {
      const help = this.helps.get(base);
      const words = [...new Set([...(help?.split(/\)/)[0] ?? '').matchAll(/'([\w-]+)'/g)].map((m) => m[1]))];
      this.word = word;
      this.offered = words.filter((k) => k.toLowerCase().startsWith(part) && k !== part).slice(0, OFFER).map((k) => ({ name: k, path: `${base}.${k}`, kind: 'word', help }));
      this.marked = 0;
      return this.offered.length ? this.showOffer() : this.hideOffer();
    }
    const names = keysOf(from).filter((k) => k.toLowerCase().startsWith(part) && !(k === part && !base));
    const full = (k) => (base ? `${base}.${k}` : k);
    this.word = word;
    this.offered = names.slice(0, OFFER).map((k) => ({ name: k, path: full(k), kind: typeof from[k], help: this.helps.get(full(k)) }));
    this.marked = 0;
    if (!this.offered.length) return call ? this.showOffer([], this.helps.get(call[1])) : this.hideOffer();
    this.showOffer();
  }

  showOffer(list = this.offered, help = null) {
    this.offered = list;
    const rows = list.map((o, i) => `<div class="dc-offer-row${i === this.marked ? ' on' : ''}" data-i="${i}">`
      + `<span class="dc-name">${esc(o.name)}${o.kind === 'function' ? '(' : o.kind === 'object' ? '.' : ''}</span>`
      + `${o.help ? `<span class="dc-help-line">${esc(o.help)}</span>` : ''}</div>`).join('');
    this.offerEl.innerHTML = rows || (help ? `<div class="dc-offer-row"><span class="dc-help-line">${esc(help)}</span></div>` : '');
    this.offerEl.classList.toggle('shown', !!this.offerEl.innerHTML);
  }

  hideOffer() {
    this.offered = [];
    this.offerEl.innerHTML = '';
    this.offerEl.classList.remove('shown');
  }

  // the marked one put in place of what was being typed
  take() {
    const o = this.offered[this.marked];
    if (!o) return;
    const at = this.input.selectionStart ?? this.input.value.length;
    const before = this.input.value.slice(0, at), after = this.input.value.slice(at);
    const put = o.path + (o.kind === 'function' ? '(' : o.kind === 'object' ? '.' : '');
    const head = before.slice(0, before.length - this.word.length) + put;
    this.input.value = head + after;
    this.input.setSelectionRange(head.length, head.length);
    this.suggest();
  }
}

// What can be reached on a thing: its own names and its class's methods
// (not the language's own).
function keysOf(o) {
  const out = new Set(Object.keys(o));
  for (let p = Object.getPrototypeOf(o); p && p !== Object.prototype && p !== Function.prototype; p = Object.getPrototypeOf(p)) {
    for (const k of Object.getOwnPropertyNames(p)) if (k !== 'constructor' && !k.startsWith('_')) out.add(k);
  }
  return [...out].filter((k) => NAME.test(k)).sort();
}

// Each help line under every name it shows: `cmd.story.goto(` →
// story.goto, and the `/ .reset()` after it → story.reset.
function helpsOf(lines) {
  const map = new Map();
  for (const raw of lines) {
    const line = raw.replaceAll('cmd.', '');
    let base = null;
    for (const m of raw.matchAll(/cmd\.([\w.]+)\(|\/\s*\.(\w+)\(/g)) {
      const path = m[1] ?? (base ? `${base}.${m[2]}` : null);
      if (!path) continue;
      if (m[1]) base = m[1].includes('.') ? m[1].slice(0, m[1].lastIndexOf('.')) : null;
      if (!map.has(path)) map.set(path, line);
    }
  }
  return map;
}

// A value as text, a long one cut short; what loops back to itself, and
// the game's big objects (the world, a renderer), by their kind's name.
function show(v, limit = LONG) {
  if (typeof v === 'function') return `${v.name || 'function'}()`;
  if (v === null || typeof v !== 'object') return String(v);
  const seen = new WeakSet();
  let text;
  try {
    text = JSON.stringify(v, (k, x) => {
      if (x && typeof x === 'object') {
        if (seen.has(x)) return '…';
        seen.add(x);
        if (x instanceof Map) return Object.fromEntries(x);
        if (x instanceof Set) return [...x];
        const kind = x.constructor?.name;
        if (k && kind && !['Object', 'Array'].includes(kind)) return `[${kind}]`;
      }
      return typeof x === 'function' ? `${x.name || 'function'}()` : x;
    }, 2);
  } catch {
    text = String(v);
  }
  if (text === undefined) text = String(v);
  return text.length > limit ? `${text.slice(0, limit)}\n…` : text;
}
