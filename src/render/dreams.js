// The edge of a dream (sim/dreams.js), on a canvas of its own (#dream)
// over the map and the weather, under the game's own boxes. It closes in
// from the screen's edges as the dream begins; waking, it draws back and
// the whole picture goes pale a moment, as eyes opening on a bright room.
// How it looks (`style`, any of these together):
//
//   blur      the edges go out of focus and darker, as eyes do when
//             something is wrong – a heavy blur at the rim and a lighter
//             one reaching further in, both beating with the dark like a
//             pulse, its edge swimming – blurred patches coming and going,
//             drifting round the rim – and grain over it, as an old film's
//             (two boxes over the map, .dream-blur, their middles let
//             through by masks set anew a few times a second)
//   scribble  from the edges in, a crowd of pen scribbles, tangled and
//             thick at the rim and thinner further in, never still: they
//             boil (a few drawings a second, each a little off the last)
//             and creep in and back as if breathing
//   cutout    a paper cut-out (vystřihovánka): a border of paper hatched
//             over as a woodcut is, its inner edge cut in scallops, a row of
//             holes punched along it and a heart in each corner
//
// And under the edge, what a dream leaves on the ground: the prints of
// a herd's hooves (cloven, two little drops side by side), in a broad
// trodden band where it ran. And waking, a car's tyre tracks in the mud
// (the story's `tracks`), kept till the story takes them away.
//
//   DreamFrame.frame(open, dt, view)   open: how far in the edge is to
//                            come, 0 (gone) to 1 (a dream's whole); `view`
//                            the camera and a world -> scene px projection,
//                            for the prints; draws only while something moves
//   DreamFrame.waken()       the picture goes pale as the edge draws back
//   DreamFrame.flash()       pale a moment, edge or not

import { THEME } from '../theme.js';
import { canvasDpr } from './dpr.js';
import { hash } from './particles.js';

export const DREAM_FRAME = {
  style: 'blur', // (see above)
  close: 2.6,   // s it takes to close in
  open: 1.1,    // s it takes to draw back, waking
  pale: 1.6,    // s the picture stays pale after waking, fading
  // blur: how much, px; how far in it reaches (share of the way to the
  // middle where it starts); the dark, at its edge and how much it beats
  // (the outer box's blur and the inner's, px; where each starts, a share
  // of the way out from the middle)
  blur: 36, blurIn: 6, clear: 0.35, rim: 0.5, dark: 0.2, beat: 0.5, pulse: 1.4,
  // the shade over it: from how far out it starts, and 'dark' (the pen's
  // colour) or 'light' (the paper's: washed out, as a faded dream)
  shade: 0.4, tone: 'dark',
  // …its edge swimming: masks a second, how big the drifting blots are
  // (against the window's shorter side), how fast they drift; and the
  // grain over it, specks a drawing
  swim: 12, swimBy: 0.35, drift: 0.6, grain: 3000,
  // scribble: how many; how far in at most (share of the shorter side);
  // drawings a second
  scribbles: 260, reach: 0.17, boil: 8,
  // cutout: the border's width (share of the shorter side), a scallop's
  // radius and the gap between its hatching (px)
  inset: 0.075, scallop: 11, gap: 6,
};

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class DreamFrame {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas?.getContext('2d') ?? null;
    this.k = 0;          // how far in it is, 0 – 1
    this.pale = 0;       // how pale the picture is, waking
    this.size = '';
    this.drawnK = -1;
    this.time = 0;
    this.prints = []; // [x, y, angle] on the map
    this.ruts = []; // the same, a tyre track's
    this.doors = []; // [x, y, angle] a car's left with its door open
    // the blur: two boxes under the canvas, their middles let through
    if (canvas) {
      this.hazes = [0, 1].map(() => {
        const h = document.createElement('div');
        h.className = 'dream-blur';
        canvas.before(h);
        return h;
      });
    }
  }

  // A hoof's print at (x, y), the animal going along `angle`.
  print(x, y, angle) {
    if (this.prints.length < 8000) this.prints.push([x, y, angle]);
    this.printsNew = true;
  }

  // A car's tracks along `pts` ([x, y, angle] on the map); [] none.
  setRuts(pts) {
    this.ruts = pts;
    this.printsNew = true;
  }

  // Waking: as the edge draws back, the picture goes pale a moment.
  waken() {
    if (this.k > 0) this.pale = 1;
  }

  // Pale a moment, edge or not (the story's `days 3`: a page turned).
  flash() {
    this.pale = 1;
  }

  // One frame: `open` how far in the edge is to come (0 – 1; true 1), `dt`
  // real seconds. It goes there at the same pace whatever the way, so a
  // little more of it comes in a little time.
  frame(open, dt, view = null) {
    if (!this.ctx) return;
    const F = DREAM_FRAME;
    const style = new Set(String(F.style).split(/\s+/));
    this.time += dt;
    const to = Math.max(0, Math.min(1, +open));
    open = to > 0;
    this.k = this.k < to ? Math.min(to, this.k + dt / F.close) : Math.max(to, this.k - dt / F.open);
    if (!open && this.pale > 0) this.pale = Math.max(0, this.pale - dt / F.pale);
    if (!open && this.k === 0) this.prints = [];
    this.blurFrame(style.has('blur') ? ease(this.k) : 0);
    // (the prints are fixed to the map: drawn again as the view moves)
    const cam = view?.camera, at = cam ? `${cam.panX}|${cam.panY}|${cam.zoom}|${cam.angle}` : '';
    const marks = this.prints.length + this.ruts.length + this.doors.length;
    const moved = (marks || this.printsNew) && (at !== this.viewAt || this.printsNew);
    this.viewAt = at;
    this.printsNew = false;
    // (what moves by itself – the scribbles, the pulse – drawn a few times a second)
    const tick = this.k > 0 && (style.has('scribble') || style.has('blur')) ? Math.floor(this.time * F.boil) : 0;
    const dpr = canvasDpr(), W = innerWidth, H = innerHeight, size = `${W}x${H}x${dpr}|${F.style}`;
    if (size === this.size && Math.abs(this.k - this.drawnK) < 1e-4 && tick === this.tick && !this.pale && !this.paleDrawn && !moved && !(this.printsDrawn && !marks)) return;
    this.tick = tick;
    const { canvas, ctx } = this;
    if (size !== this.size) {
      this.size = size;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
    }
    this.drawnK = this.k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pal = THEME.palette;
    this.printsDrawn = marks > 0;
    if (this.prints.length && view) this.hooves(ctx, view, dpr, pal);
    if (this.ruts.length && view) this.tyres(ctx, view, dpr, pal);
    if (this.doors.length && view) this.openDoors(ctx, view, dpr, pal);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.paleDrawn = this.pale > 0;
    if (this.pale > 0) {
      ctx.globalAlpha = 0.9 * ease(this.pale);
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (this.k <= 0) return;
    const k = ease(this.k);
    if (style.has('blur')) this.vignette(ctx, W, H, k, pal);
    if (style.has('scribble')) this.scribbles(ctx, W, H, k, pal, tick);
    if (style.has('cutout')) this.border(ctx, W, H, k, pal);
  }

  // The blur boxes: how far in they reach with `k`, and how strong – the
  // inner a light blur from near the middle, the outer a heavy one at the
  // rim – both swelling with the pulse, their edges swimming (swimMask).
  blurFrame(k) {
    if (!this.hazes) return;
    const F = DREAM_FRAME, beat = 1 + F.beat * this.pulse();
    const layers = [[F.blurIn, F.clear, 0.75], [F.blur, F.rim, 0.95]];
    this.hazes.forEach((h, i) => {
      if (k <= 0) {
        if (h.style.display !== 'none') h.style.display = 'none';
        return;
      }
      const [px, clear, full] = layers[i];
      const from = 100 - (100 - clear * 100) * k, to = Math.max(from + 5, full * 100);
      h.style.display = 'block'; // (not '': the stylesheet hides it)
      h.style.backdropFilter = h.style.webkitBackdropFilter = `blur(${(px * k * beat).toFixed(2)}px)`;
      // (the mask a few times a second: gradients only, which need no
      // loading – a picture made anew each time would show as nothing
      // until it was read)
      const tick = Math.floor(this.time * F.swim);
      if (h.tick !== tick || Math.abs((h.maskK ?? -1) - k) > 0.02) {
        h.tick = tick;
        h.maskK = k;
        const mask = this.swimMask(from, to, i, k);
        h.style.maskImage = h.style.webkitMaskImage = mask;
      }
    });
  }

  // A blur box's mask, swimming: clear in the middle, the blur from
  // `from` to `to` % of the way out (an ellipse the window's shape), and
  // over it soft blots drifting round the rim and in and out, swelling
  // and shrinking – so the blurred places come and go, reaching in now
  // here, now there, like something swimming in the eyes.
  swimMask(from, to, layer, k) {
    const F = DREAM_FRAME, t = this.time * F.drift, n = 7;
    const size = Math.min(innerWidth, innerHeight) * F.swimBy * k;
    const masks = [`radial-gradient(ellipse at center, transparent ${from.toFixed(1)}%, black ${to.toFixed(1)}%)`];
    if (size > 1) {
      for (let j = 0; j < n; j++) {
        const seed = j * 7.3 + layer * 3.1;
        const a = (j / n) * Math.PI * 2 + 0.7 * Math.sin(t * 0.21 + seed) + 0.3 * Math.sin(t * 0.47 + seed * 2);
        const d = 0.86 + 0.14 * Math.sin(t * 0.33 + seed * 1.7);
        const x = 50 + 50 * d * Math.cos(a), y = 50 + 50 * d * Math.sin(a);
        const r = size * (0.55 + 0.45 * Math.sin(t * 0.4 + seed * 2.3));
        masks.push(`radial-gradient(circle ${Math.max(1, r).toFixed(0)}px at ${x.toFixed(1)}% ${y.toFixed(1)}%, black 20%, transparent 100%)`);
      }
    }
    return masks.join(', ');
  }

  // The pulse, 0 … 1: two beats close together, then a rest.
  pulse() {
    const t = (this.time / DREAM_FRAME.pulse) % 1;
    return Math.exp(-((t - 0.1) ** 2) / 0.004) + 0.6 * Math.exp(-((t - 0.3) ** 2) / 0.004);
  }

  // Dark at the edges, fading towards the middle, beating as a pulse does:
  // two beats close together, then a rest.
  vignette(ctx, W, H, k, pal) {
    const F = DREAM_FRAME;
    const dark = F.dark * k * (1 + F.beat * this.pulse());
    const r = Math.hypot(W, H) / 2;
    // (dark: the pen's colour; light: the paper's, the edges washed out)
    const ink = F.tone === 'light' ? pal.bg : pal.main;
    const g = ctx.createRadialGradient(W / 2, H / 2, r * (1 - (1 - F.shade) * k), W / 2, H / 2, r);
    g.addColorStop(0, rgba(ink, 0));
    g.addColorStop(0.6, rgba(ink, dark * 0.45));
    g.addColorStop(1, rgba(ink, Math.min(0.95, dark)));
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(1, H / W); // (an ellipse, as the window)
    ctx.translate(-W / 2, -H / 2);
    ctx.fillStyle = g;
    ctx.fillRect(-W, -W, W * 3, W * 3);
    ctx.restore();
    // and grain over it, thicker towards the rim, never the same twice
    const tick = Math.floor(this.time * F.boil), n = Math.round(F.grain * k);
    ctx.fillStyle = pal.main;
    for (let i = 0; i < n; i++) {
      const x = hash(i, tick) * W, y = hash(tick, i + 7) * H;
      const e = Math.hypot((x / W) * 2 - 1, (y / H) * 2 - 1) / Math.SQRT2;
      if (hash(i + 3, tick + 1) > e * e * 1.6) continue;
      ctx.globalAlpha = 0.15 + 0.35 * hash(i, tick + 2);
      const sz = 0.6 + hash(i + 5, tick) * 1.4;
      ctx.fillRect(x, y, sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  // The scribbles: each from a place on the rim, a tangle wandering in no
  // further than its reach (most of them short, so it is thickest at the
  // rim), kept from one drawing to the next but each a little off – and
  // all of them creeping in and back.
  scribbles(ctx, W, H, k, pal, tick) {
    const F = DREAM_FRAME, most = Math.min(W, H) * F.reach * k;
    const per = 2 * (W + H);
    const breathe = 1 + 0.12 * Math.sin(this.time * 1.7) + 0.05 * Math.sin(this.time * 4.3);
    ctx.save();
    ctx.strokeStyle = pal.main;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < F.scribbles; i++) {
      // where on the rim, and which way is in
      let p = hash(i, 1) * per, x, y, nx, ny;
      if (p < W) [x, y, nx, ny] = [p, 0, 0, 1];
      else if ((p -= W) < H) [x, y, nx, ny] = [W, p, -1, 0];
      else if ((p -= H) < W) [x, y, nx, ny] = [W - p, H, 0, -1];
      else [x, y, nx, ny] = [0, (p -= W), 1, 0];
      const reach = most * breathe * (0.15 + 0.85 * hash(i, 2) ** 2.2);
      if (reach < 2) continue;
      const n = 10 + Math.floor(hash(i, 3) * 26), step = 5 + hash(i, 4) * 9;
      const jitter = 1.6;
      ctx.beginPath();
      let a = Math.atan2(ny, nx) + (hash(i, 5) - 0.5) * 2, d = 0;
      ctx.moveTo(x, y);
      for (let j = 0; j < n; j++) {
        // turning hard, as a hand scribbling; turned back at its reach
        a += (hash(i * 31 + j, 6) - 0.5) * 2.6;
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        d = (x - (nx ? (nx > 0 ? 0 : W) : x)) * nx + (y - (ny ? (ny > 0 ? 0 : H) : y)) * ny;
        if (d > reach) { a = Math.atan2(-ny, -nx) + (hash(i, j) - 0.5) * 1.5; }
        if (d < -4) { a = Math.atan2(ny, nx) + (hash(j, i) - 0.5) * 1.5; }
        const jx = (hash(i * 97 + j, tick) - 0.5) * jitter * 2, jy = (hash(j * 89 + i, tick + 7) - 0.5) * jitter * 2;
        ctx.lineTo(x + jx, y + jy);
      }
      ctx.globalAlpha = (0.35 + 0.5 * hash(i, 8)) * Math.min(1, k * 1.5);
      ctx.lineWidth = 0.7 + hash(i, 9) * 1.1;
      ctx.stroke();
    }
    ctx.restore();
  }

  // The prints, in the map's own scene px (as the fire's canvas).
  hooves(ctx, { camera, project }, dpr, pal) {
    const z = camera.zoom, T = camera.tile;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * camera.panX, dpr * camera.panY);
    const r = T * 0.011, gap = T * 0.01;
    ctx.fillStyle = pal.main;
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    for (const [x, y, a] of this.prints) {
      const [sx, sy] = project(x, y);
      const [fx, fy] = project(x + Math.cos(a) * 0.1, y + Math.sin(a) * 0.1);
      const l = Math.hypot(fx - sx, fy - sy) || 1, ux = (fx - sx) / l, uy = (fy - sy) / l;
      // two halves of the hoof, side by side, pointing the way it went
      for (const side of [-1, 1]) {
        const cx = sx - uy * gap * side, cy = sy + ux * gap * side * 0.5;
        ctx.moveTo(cx + ux * r * 1.6, cy + uy * r * 1.6 * 0.5);
        ctx.ellipse(cx, cy, r * 1.6, r, Math.atan2(uy * 0.5, ux), 0, Math.PI * 2);
      }
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // A tyre track: two ruts a car's width apart, each a row of short
  // strokes across it – the tread pressed in the mud – never quite even.
  tyres(ctx, { camera, project }, dpr, pal) {
    const z = camera.zoom;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * camera.panX, dpr * camera.panY);
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = camera.tile * 0.009;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    const half = 0.055, tread = 0.018;
    this.ruts.forEach(([x, y, a], i) => {
      const ox = -Math.sin(a), oy = Math.cos(a);
      for (const side of [-1, 1]) {
        const j = (hash(i, side + 5) - 0.5) * 0.012;
        const cx = x + ox * (half + j) * side, cy = y + oy * (half + j) * side;
        const [x0, y0] = project(cx - ox * tread, cy - oy * tread);
        const [x1, y1] = project(cx + ox * tread, cy + oy * tread);
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
      }
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // A car's door left open: swung out from its left side, a little
  // parallelogram of a door standing off the body.
  openDoors(ctx, { camera, project }, dpr, pal) {
    const z = camera.zoom;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * camera.panX, dpr * camera.panY);
    ctx.strokeStyle = pal.main;
    ctx.fillStyle = pal.bg;
    ctx.lineWidth = camera.tile * 0.006;
    ctx.lineJoin = 'round';
    for (const [x, y, a] of this.doors) {
      // the hinge a third of the way back from the nose, on the side facing
      // the view; the door a metre long, swung out some 65° from it
      const fx = Math.cos(a), fy = Math.sin(a);
      const sides = [[-fy, fx], [fy, -fx]].map(([sx, sy]) => [sx, sy, project(x + sx * 0.1, y + sy * 0.1)[1]]);
      const [sx, sy] = sides[0][2] > sides[1][2] ? sides[0] : sides[1];
      const hx = x + fx * 0.03 + sx * 0.036, hy = y + fy * 0.03 + sy * 0.036;
      const t = 1.13, dx = -fx * Math.cos(t) + sx * Math.sin(t), dy = -fy * Math.cos(t) + sy * Math.sin(t);
      const ex = hx + dx * 0.045, ey = hy + dy * 0.045;
      const pts = [project(hx, hy, 0.012), project(ex, ey, 0.014), project(ex, ey, 0.05), project(hx, hy, 0.056)];
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // The paper cut-out's border.
  border(ctx, W, H, k, pal) {
    const F = DREAM_FRAME, m = Math.min(W, H) * F.inset * k, r = F.scallop;
    if (m < 1) return;
    // the inner edge: scallops along each side, bulging in
    const edge = [];
    const side = (x0, y0, x1, y1, nx, ny) => {
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(len / (2 * r)));
      const ux = (x1 - x0) / len, uy = (y1 - y0) / len, step = len / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j <= 8; j++) {
          const a = (j / 8) * Math.PI, s = i * step + step / 2 - Math.cos(a) * step / 2, b = Math.sin(a) * r * 0.75;
          edge.push([x0 + ux * s + nx * b, y0 + uy * s + ny * b]);
        }
      }
    };
    side(m, m, W - m, m, 0, 1);
    side(W - m, m, W - m, H - m, -1, 0);
    side(W - m, H - m, m, H - m, 0, -1);
    side(m, H - m, m, m, 1, 0);
    const cut = new Path2D();
    cut.rect(0, 0, W, H);
    edge.forEach(([x, y], i) => cut[i ? 'lineTo' : 'moveTo'](x, y));
    cut.closePath();
    // the paper of the border, hatched over
    ctx.save();
    ctx.fillStyle = pal.bg;
    ctx.fill(cut, 'evenodd');
    ctx.clip(cut, 'evenodd');
    ctx.strokeStyle = pal.main;
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.9;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    for (let c = -H, i = 0; c < W; c += F.gap, i++) {
      // strokes broken where the pen lifted, a little crooked
      for (let s = 0; s < H;) {
        const l = 30 + hash(i, s) * 60, w = (hash(s, i) - 0.5) * 1.5;
        ctx.moveTo(c + s + w, s);
        ctx.lineTo(c + s + l + w, s + l);
        s += l + 3 + hash(i + 1, s) * 6;
      }
    }
    ctx.stroke();
    ctx.restore();
    // the cut edge, in the pen
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    edge.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y));
    ctx.closePath();
    ctx.stroke();
    // a row of holes punched along it, and a heart in each corner
    const hole = Math.min(r * 0.42, m * 0.18), at = m * 0.5;
    ctx.fillStyle = pal.bg;
    ctx.lineWidth = 1.1;
    const punch = (x, y) => {
      ctx.beginPath();
      ctx.ellipse(x, y, hole, hole * 0.9, hash(x | 0, y | 0), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    const row = (x0, y0, x1, y1) => {
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(len / (4 * r)));
      for (let i = 1; i < n; i++) punch(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
    };
    const c = m * 1.6;
    row(c, at, W - c, at);
    row(c, H - at, W - c, H - at);
    row(at, c, at, H - c);
    row(W - at, c, W - at, H - c);
    for (const [x, y] of [[at, at], [W - at, at], [W - at, H - at], [at, H - at]]) heart(ctx, x, y, m * 0.42, pal);
  }
}

// A heart cut out of the paper, as on a painted chest.
function heart(ctx, x, y, s, pal) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.55);
  ctx.bezierCurveTo(x - s * 0.9, y - s * 0.05, x - s * 0.55, y - s * 0.75, x, y - s * 0.3);
  ctx.bezierCurveTo(x + s * 0.55, y - s * 0.75, x + s * 0.9, y - s * 0.05, x, y + s * 0.55);
  ctx.fillStyle = pal.bg;
  ctx.fill();
  ctx.stroke();
  // and a little one inside, as the pattern repeats
  ctx.beginPath();
  ctx.arc(x, y - s * 0.05, s * 0.12, 0, Math.PI * 2);
  ctx.stroke();
}

// A colour (#rrggbb) at opacity `a`.
function rgba(hex, a) {
  const c = parseInt(hex.slice(1), 16);
  return `rgba(${c >> 16}, ${(c >> 8) & 255}, ${c & 255}, ${a})`;
}
