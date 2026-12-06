// The shadows drawn with WebGL2 (gl/hatching.js) from their shapes: the
// shadows' mask in the map's SVG – the hills' shadows and the objects'. One
// canvas in the map's wrapper, drawn for the camera as it is
// (Renderer.glView, as gl/lines.js), at once: no worker, nothing copied to
// the GPU but the shapes when they change. The hills' shadows for a new sun
// fade in over the old (fadeHills).
//
// The objects' shadows can be held (not read again while the view turns),
// faded (`shown`, as they are hatched in again once the view rests) or
// hidden; the hills' are read again whenever their shapes change – every
// frame of a turn.
//
//   const s = GLShadows.make(canvas, veil)     (null without WebGL2)
//   s.draw({ view, hatch, tier, px, stroke, hold, shown })   each frame
//   s.current                                   drawn as last asked

import { rgb } from './common.js';
import { THEME } from '../../theme.js';
import { Hatching, Pieces, meshOf, STRIDE, EDGE } from './hatching.js';
import { SUN } from '../shadows.js';
import { canvasDpr } from '../dpr.js';

// ms the hills' new shadows take to fade in over the old.
const HILLS_IN = 1200;
// Where each part's shapes are in the mask.
const PARTS = { hills: ['hill-shapes'], objects: ['shade-shapes'] };
const ID = [1, 0, 0, 1, 0, 0];

export class GLShadows {
  static make(canvas, veil) {
    const h = Hatching.make(canvas);
    return h ? new GLShadows(h, veil) : null;
  }

  constructor(h, veil) {
    this.h = h;
    this.canvas = h.canvas;
    this.veil = veil;
    this.dirty = { hills: true, objects: true };
    this.hills = h.buffer();
    this.hillsWas = h.buffer(); // (as they were, while the new fade in)
    this.objects = h.buffer();
    this.fadedAt = null;
    this.drawnKey = null;
    this.kept = new WeakMap(); // an object's shadow group -> its pieces, kept until it changes
    this.changed = new Set();
    for (const part of Object.keys(PARTS)) {
      const mine = PARTS[part];
      const touches = (r) => {
        for (let n = r.target; n && n !== veil; n = n.parentNode) {
          if (n.classList && mine.some((c) => n.classList.contains(c))) return true;
          if (n.tagName === 'mask') return false;
        }
        return true;
      };
      new MutationObserver((records) => {
        if (!this.dirty[part] && records.some(touches)) this.dirty[part] = true;
        if (part === 'objects') for (const r of records) this.changedGroup(r.target);
      }).observe(veil, { subtree: true, childList: true, attributes: true });
    }
  }

  get current() {
    return !this.dirty.hills && !this.dirty.objects && this.drawnKey != null;
  }

  // The hills' shadows are about to be another sun's: these stay under them
  // until they are in.
  fadeHills() {
    [this.hills, this.hillsWas] = [this.hillsWas, this.hills];
    this.hills.ds = null; // (read anew)
    this.fadedAt = performance.now();
    this.dirty.hills = true;
  }

  // The shapes of `classes` in a mask, into the buffer `buf`.
  // Shapes all moved alike (a turn's sheet) are laid in their own px and
  // the matrix given with them – the same shapes again only move it.
  read(mask, classes, group, buf) {
    const mine = [];
    for (const cls of classes) for (const el of mask.getElementsByClassName(cls)) collect(el, new DOMMatrix(), 1, mine);
    const m0 = mine[0]?.[2];
    const alike = m0 && mine.every((s) => s[2].every((v, i) => v === m0[i]));
    const sig = mine.map((s) => `${s[0]}|${s[3]}|${s[4]}`);
    if (alike && buf.sig && buf.ds && buf.sig.length === mine.length && mine.every((s, i) => s[1] === buf.ds[i] && sig[i] === buf.sig[i])) {
      buf.pre = m0;
      return;
    }
    const p = new Pieces();
    let ground = false;
    for (const [kind, d, m, alpha, evenodd] of mine) {
      // (the hills' shade on the ground, as its rings with their heights:
      // laid flat and raised on the GPU – only alike, a turn's sheet)
      if (kind === 'ground' && alike) {
        p.ground(d.rings, alpha, group);
        ground = true;
      } else p.shape(meshOf(kind === 'ground' ? 'shape' : kind, kind === 'ground' ? d.d : d, evenodd), alike ? ID : m, alpha, group);
    }
    this.h.load(buf, p);
    buf.pre = alike ? m0 : null;
    buf.rise = ground ? [0, -1] : null;
    buf.sig = alike ? sig : null;
    buf.ds = alike ? mine.map((s) => s[1]) : null;
  }

  // An object's shadow group changed (or, above them, all of them).
  changedGroup(n) {
    for (let c = n; c; c = c.parentNode) {
      const up = c.parentNode;
      if (c.classList?.contains('shade-shapes')) return; // (groups come or go: their pieces hold)
      if (up?.classList?.contains('shade-shapes')) {
        this.changed.add(c);
        return;
      }
      if (c.tagName === 'mask') return; // (another part of the mask: not theirs)
    }
    this.kept = new WeakMap();
  }

  // The objects' shadows: each object's group read alone and kept until it
  // changes, all of them laid end to end.
  readObjects(mask, b) {
    const root = mask.getElementsByClassName('shade-shapes')[0];
    if (!root || root.hasAttribute('transform')) return this.read(mask, PARTS.objects, 1, b);
    const p = new Pieces();
    for (const c of root.children) {
      const t = c.getAttribute('transform') ?? '', shown = c.style.display !== 'none';
      let k = this.kept.get(c);
      if (!k || this.changed.has(c) || k.t !== t || k.shown !== shown) {
        const q = new Pieces();
        if ('cast' in c) {
          // (an object's shadow as it is cast: drawn for the sun as it is, castPieces)
          if (c.cast && shown) {
            const m = c.transform?.baseVal?.numberOfItems ? c.transform.baseVal.consolidate().matrix : null;
            castPieces(q, c.cast, m ? [m.a, m.b, m.c, m.d, m.e, m.f] : ID, parseFloat(c.style.opacity || 1));
          }
        } else {
          const shapes = [];
          collect(c, new DOMMatrix(), 1, shapes);
          for (const [kind, d, m, alpha, evenodd] of shapes) q.shape(meshOf(kind, d, evenodd), m, alpha, 1);
        }
        k = { t, shown, data: q.data.slice(0, q.n * STRIDE), n: q.n };
        this.kept.set(c, k);
      }
      p.room(k.n);
      p.data.set(k.data, p.n * STRIDE);
      p.n += k.n;
    }
    this.changed.clear();
    this.h.load(b, p);
    b.sig = b.ds = null;
  }

  // An object's shadow group given what it casts (Renderer: entry.shade),
  // or null for none.
  castInto(g, shade) {
    if (g.firstChild) g.textContent = '';
    g.cast = shade ?? null;
    this.changed.add(g);
    this.dirty.objects = true;
  }

  // Each frame: `view` the camera's view and the wrapper ({ zoom, panX,
  // panY, ox, oy, W, H }), the paper's strokes (`hatch`, `tier`, `px`,
  // `stroke`), the objects' held (`hold`), faded (`shown` 0 … 1, 0 hidden),
  // the `sun` they are cast by ({ cast, iso }, castPieces); `strength` of
  // them all, `hills` of the hills'.
  draw({ view, hatch, tier, px, stroke, hold = false, shown = 1, sun = null, strength = 1, hills = 1 }) {
    const { h } = this;
    const dpr = canvasDpr();
    const w = Math.round((view.W + 2 * view.ox) * dpr), hgt = Math.round((view.H + 2 * view.oy) * dpr);
    let changed = false;
    if (this.dirty.hills || (this.dirty.objects && !hold)) {
      const readObjects = this.dirty.objects && !hold;
      const mask = this.veil.querySelector('mask');
      if (this.dirty.hills) this.read(mask, PARTS.hills, 0, this.hills);
      if (readObjects) this.readObjects(mask, this.objects);
      this.dirty.hills = false;
      if (readObjects) this.dirty.objects = false;
      changed = true;
    }
    const pen = (this.pen ??= parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pen-2')) || 0.7);
    const q = 2 ** (Math.round(Math.log2(dpr * (view.tileZoom ?? view.zoom)) * 4) / 4);
    // (the tone schemes: a wash of their shade, see Hatching.pieces)
    const { palette } = THEME;
    const wash = palette.tone;
    const colour = palette.tone ? palette.shade : palette.detail;
    // the hills' old shadows stay whole until the new are, then go (the
    // strokes both lie on never thin out between them)
    if (hold) this.fadedAt = null; // (a turn: the new at once)
    const t = this.fadedAt == null ? 1 : Math.min(1, (performance.now() - this.fadedAt) / HILLS_IN);
    if (t >= 1) this.fadedAt = null;
    const key = `${t}|${Math.round(strength * 256)}|${hills}|${view.zoom}|${view.panX}|${view.panY}|${view.ox}|${view.oy}|${w}|${hgt}|${tier}|${JSON.stringify(hatch)}|${px}|${stroke}|${q}|${colour}|${shown}|${sun?.cast}|${sun?.iso}|${h.version}`;
    if (!changed && key === this.drawnKey) return;
    this.drawnKey = key;
    h.size(w, hgt);
    h.clear();
    if (!hatch) return;
    const tile = h.tile(tier, hatch, px, pen * stroke, q);
    const base = [dpr * view.zoom, dpr * (view.panX + view.ox), dpr * (view.panY + view.oy)];
    const look = { base, tile, colour: rgb(colour), wash };
    const draw = (b, k, more) => k > 0 && h.pieces(b, { ...look, alphas: [k, k, k, k], ...more });
    const k = strength * hills;
    draw(this.hills, k * Math.min(1, 2 * t));
    if (t < 1) draw(this.hillsWas, k * Math.min(1, 2 - 2 * t));
    // (the objects' cast for the sun as it is)
    if (sun) draw(this.objects, strength * shown, { sun });
  }
}

// An element's shapes as they are drawn – each element's transform and
// opacity, those not displayed left out: [kind ('shape', 'line'),
// path data, matrix, alpha, evenodd].
function collect(el, m, alpha, out) {
  if (el.style?.display === 'none') return;
  const t = el.transform?.baseVal;
  if (t?.numberOfItems) {
    const { a, b, c, d, e, f } = t.consolidate().matrix;
    m = m.multiply(new DOMMatrix([a, b, c, d, e, f]));
  }
  if (el.style?.opacity) alpha *= parseFloat(el.style.opacity);
  if (alpha <= 0) return;
  if (el.tagName !== 'path') {
    for (const child of el.children) collect(child, m, alpha, out);
    return;
  }
  const d = el.getAttribute('d');
  if (!d) return;
  // (laid on the ground with its heights: Renderer.renderHillshade)
  if (el.ground) return out.push(['ground', { rings: el.ground, d }, [m.a, m.b, m.c, m.d, m.e, m.f], alpha, el.getAttribute('fill-rule') === 'evenodd']);
  out.push([el.classList.contains('shade-line') ? 'line' : 'shape', d, [m.a, m.b, m.c, m.d, m.e, m.f], alpha, el.getAttribute('fill-rule') === 'evenodd']);
}

// What an object casts (Painter: its walls' feet and the shapes it leaves,
// shadows.js castStrips, castShapes), as pieces cast by the sun the
// shader is given: each point where it stands on the ground (`project`,
// then `m`) and its height, shifted along the sun on the GPU – so the sun
// moving draws nothing anew. Each shape's edge dashed (EDGE), as the
// masks' were. A trunk casts nothing here: its shadow, a narrow band of
// the strokes or a line, met the trunk in a hard corner at the tree's foot,
// and the crown's shadow says enough.
const HW = EDGE.width / 2, CROWN = 12, CONE = 10;
export function castPieces(p, { feet = [], casts = [], project }, m, alpha) {
  const [a, b, c, d, e, f] = m;
  const P = (x, y) => {
    const [px, py] = project(x, y);
    return [a * px + c * py + e, b * px + d * py + f];
  };
  let phase = 0;
  const next = () => (phase = (phase + 7.3) % 24.5);
  const put = (vals) => {
    p.room(1);
    p.data.set(vals, p.n++ * STRIDE);
  };
  // a filled triangle, each point with its height; `how` 1 cast, 2 a wall's (its normal n)
  const tri = (A, za, B, zb, C, zc, how = 1, n = [0, 0]) =>
    put([A[0], A[1], B[0], B[1], C[0], C[1], 0, 0, 0, 0, 0, 0, alpha, 1, 1, 0, za, zb, zc, 0, n[0], n[1], how, -1]);
  // a dashed edge
  const seg = (A, za, B, zb, how = 1, n = [0, 0]) =>
    put([A[0], A[1], B[0], B[1], A[0], A[1], B[0], B[1], 1, HW, 2, 2, alpha, 1, 1, 0, za, zb, za, zb, n[0], n[1], how, next()]);
  for (const ft of feet) {
    if (ft.h < SUN.low) continue;
    const z = ft.level ?? ft.h, A = P(...ft.a), B = P(...ft.b);
    tri(A, 0, B, 0, B, z, 2, ft.n);
    tri(A, 0, B, z, A, z, 2, ft.n);
    seg(A, 0, B, 0, 2, ft.n);
    seg(B, 0, B, z, 2, ft.n);
    seg(B, z, A, z, 2, ft.n);
    seg(A, z, A, 0, 2, ft.n);
  }
  for (const s of casts) {
    if (s.kind === 'crown') {
      const M = P(...s.at);
      for (let i = 0; i < CROWN; i++) {
        put([M[0], M[1], s.r, s.rz, i, 0, 0, 0, 0, 0, 0, 0, alpha, 1, 1, 0, s.z, 0, 0, 0, 0, 0, 3, -1]);
        put([M[0], M[1], s.r, s.rz, i, 0, 0, 0, 1, HW, 0, 0, alpha, 1, 1, 0, s.z, 0, 0, 0, 0, 0, 4, next()]);
      }
    } else if (s.kind === 'cone') {
      const M = P(...s.at);
      const ring = Array.from({ length: CONE }, (_, i) => P(s.at[0] + Math.cos((i / CONE) * 2 * Math.PI) * s.r, s.at[1] + Math.sin((i / CONE) * 2 * Math.PI) * s.r));
      ring.forEach((R, i) => {
        const S = ring[(i + 1) % CONE];
        tri(M, s.z0, R, s.z0, S, s.z0);
        tri(M, s.z1, R, s.z0, S, s.z0);
        seg(R, s.z0, S, s.z0);
        seg(M, s.z1, R, s.z0);
      });
    } else if (s.kind === 'face') {
      const pts = s.pts.map(([x, y, z]) => [P(x, y), z]);
      for (let i = 1; i + 1 < pts.length; i++) tri(pts[0][0], pts[0][1], pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      pts.forEach(([A, za], i) => seg(A, za, ...pts[(i + 1) % pts.length]));
    }
  }
}
