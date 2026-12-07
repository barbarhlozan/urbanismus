// The edge of a dream (sim/dreams.js), on a canvas of its own (#dream)
// over the map and the weather, under the game's own boxes: while the
// village is dreamt, the screen is framed as a paper cut-out
// (vystřihovánka) – from the edges in, a border of paper hatched over in
// the pen as a woodcut is, its inner edge cut in little round scallops,
// a row of holes punched along it, and in each corner a heart. It closes
// in from the edges as the dream begins; waking, it draws back and the
// whole picture goes pale a moment, as eyes opening on a bright room.
//
// And under the border, what a dream leaves on the ground: the prints of
// a herd's hooves (cloven, two little drops side by side), in a broad
// trodden band where it ran.
//
//   DreamFrame.frame(open, dt, view)   open: dreaming or not; `view` the
//                            camera and a world -> scene px projection, for
//                            the prints; draws only while something moves

import { THEME } from '../theme.js';
import { canvasDpr } from './dpr.js';
import { hash } from './particles.js';

export const DREAM_FRAME = {
  inset: 0.075, // the border's width, against the window's shorter side
  scallop: 11,  // px: a scallop's radius
  gap: 6,       // px between hatching strokes
  close: 2.6,   // s it takes to close in
  open: 1.1,    // s it takes to draw back, waking
  pale: 1.6,    // s the picture stays pale after waking, fading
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
    this.prints = []; // [x, y, angle] on the map
  }

  // A hoof's print at (x, y), the animal going along `angle`.
  print(x, y, angle) {
    if (this.prints.length < 8000) this.prints.push([x, y, angle]);
    this.printsNew = true;
  }

  // One frame: `open` whether a dream is on, `dt` real seconds.
  frame(open, dt, view = null) {
    if (!this.ctx) return;
    const was = this.k;
    const F = DREAM_FRAME;
    this.k = Math.max(0, Math.min(1, this.k + (open ? dt / F.close : -dt / F.open)));
    if (was > 0 && !open && this.k < was && this.wasOpen) this.pale = 1;
    this.wasOpen = open;
    if (!open && this.pale > 0) this.pale = Math.max(0, this.pale - dt / F.pale);
    if (!open && this.k === 0) this.prints = [];
    // (the prints are fixed to the map: drawn again as the view moves)
    const cam = view?.camera, at = cam ? `${cam.panX}|${cam.panY}|${cam.zoom}|${cam.angle}` : '';
    const moved = this.prints.length && (at !== this.viewAt || this.printsNew);
    this.viewAt = at;
    this.printsNew = false;
    const dpr = canvasDpr(), W = innerWidth, H = innerHeight, size = `${W}x${H}x${dpr}`;
    if (size === this.size && Math.abs(this.k - this.drawnK) < 1e-4 && !this.pale && !this.paleDrawn && !moved && !(this.printsDrawn && !this.prints.length)) return;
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
    this.printsDrawn = this.prints.length > 0;
    if (this.prints.length && view) this.hooves(ctx, view, dpr, pal);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.paleDrawn = this.pale > 0;
    if (this.pale > 0) {
      ctx.globalAlpha = 0.9 * ease(this.pale);
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (this.k > 0) this.border(ctx, W, H, ease(this.k), pal);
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
