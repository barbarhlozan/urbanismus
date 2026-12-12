// Measures what each structure type's drawing stands on and writes
// structures/bodies.js: its body, the room a building placed freely keeps
// others and ways off (World.bodyBox, World.bodyParts). Run after changing
// a draw function:  node tools/bodies.mjs
//
// Each type is drawn (unjoined, on flat ground, no court) for many seeds
// and every kind it has. What it stands on is the footprint of each part
// that starts on the ground (Painter.grounds: walls, a tower, a lamp's
// post – not a roof's eaves, a chimney or paving), all drawings' together,
// taken from the footprint's middle and kept inside its plot. That ground
// is laid out in a few rectangles (PARTS; a small thing's in one), MARGIN
// all round, so a church's empty corner beside its tower, a farm's yard
// between its wings or the ground under a lamp's head can be built up to;
// BODIES is all of them in one box. Sites (parks, squares) draw on the ground they're given and have
// no body: their whole plot is kept.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Camera } from '../src/render/camera.js';
import { Painter } from '../src/render/painter.js';
import { STRUCTURE_TYPES, footprintCenter } from '../structures/index.js';

const MARGIN = 0.01;
const SEEDS = 120;
// the ground is looked at in cells this size (world units); a body has at
// most MAX_PARTS rectangles, and what's left over once they hold all but
// LEFT of it goes uncovered (slivers thinner than the margin)
const CELL = 0.02;
const MAX_PARTS = 6;
const LEFT = 0.03;
const up = (v) => Math.ceil(v * 100 - 1e-6) / 100;

const inside = (pts, px, py) => {
  let ok = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
};

// The largest rectangle of cells all set (`on`): [i0, j0, i1, j1] inclusive,
// or null – row by row, the heights of the set cells above as a skyline.
function largest(on, nx, ny) {
  const hgt = new Array(nx).fill(0);
  let best = null, area = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) hgt[i] = on[j * nx + i] ? hgt[i] + 1 : 0;
    const stack = [];
    for (let i = 0; i <= nx; i++) {
      const h = i < nx ? hgt[i] : 0;
      let start = i;
      while (stack.length && stack.at(-1)[1] >= h) {
        const [s, sh] = stack.pop();
        if (sh * (i - s) > area) { area = sh * (i - s); best = [s, j - sh + 1, i - 1, j]; }
        start = s;
      }
      stack.push([start, h]);
    }
  }
  return best;
}

const bodies = [], parts = [];
for (const [id, def] of Object.entries(STRUCTURE_TYPES)) {
  if (def.site || def.body) continue; // (a body of its own: drawn on the ground, a pond)
  const kinds = def.kinds?.length ? [...new Set(def.kinds)] : [undefined];
  const grounds = [];
  let bounds = null;
  for (let k = 0; k < SEEDS; k++) {
    const seed = 1 + k * 7919;
    for (const kind of kinds) {
      const g = new Painter(new Camera({ width: 30, height: 30 }), { x: 10, y: 10, z: 0 }, 0, seed);
      g.grounds = [];
      try {
        def.draw(g, { seed, type: id, rotation: 0, data: kind ? { kind } : {} });
      } catch {
        continue;
      }
      grounds.push(...g.grounds);
      if (g.bounds) bounds = bounds ? [Math.min(bounds[0], g.bounds[0]), Math.min(bounds[1], g.bounds[1]), Math.max(bounds[2], g.bounds[2]), Math.max(bounds[3], g.bounds[3])] : [...g.bounds];
    }
  }
  if (!bounds) continue;
  const [cx, cy] = footprintCenter(def, 0);
  const offs = def.footprint ?? [[0, 0]];
  const half = (k) => (Math.max(...offs.map((o) => o[k])) - Math.min(...offs.map((o) => o[k])) + 1) / 2;
  const [hw, hh] = [half(0), half(1)];
  // in the plot, with the margin; nothing on the ground drawn: all it covers
  const box = ([x0, y0, x1, y1]) => [
    -Math.min(hw, up(-x0 + MARGIN)),
    -Math.min(hh, up(-y0 + MARGIN)),
    Math.min(hw, up(x1 + MARGIN)),
    Math.min(hh, up(y1 + MARGIN)),
  ];
  let rects = [];
  if (grounds.length) {
    // the ground stood on, in cells round the footprint's middle
    const local = grounds.map((pts) => pts.map(([x, y]) => [x - cx, y - cy]));
    let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
    for (const pts of local) for (const [x, y] of pts) { gx0 = Math.min(gx0, x); gy0 = Math.min(gy0, y); gx1 = Math.max(gx1, x); gy1 = Math.max(gy1, y); }
    const nx = Math.ceil((gx1 - gx0) / CELL), ny = Math.ceil((gy1 - gy0) / CELL);
    const on = new Uint8Array(nx * ny);
    for (const pts of local) {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const i0 = Math.max(0, Math.floor((Math.min(...xs) - gx0) / CELL)), i1 = Math.min(nx - 1, Math.ceil((Math.max(...xs) - gx0) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(...ys) - gy0) / CELL)), j1 = Math.min(ny - 1, Math.ceil((Math.max(...ys) - gy0) / CELL));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) if (!on[j * nx + i] && inside(pts, gx0 + (i + 0.5) * CELL, gy0 + (j + 0.5) * CELL)) on[j * nx + i] = 1;
      }
    }
    const total = on.reduce((s, v) => s + v, 0);
    let left = total;
    while (left > total * LEFT && rects.length < MAX_PARTS) {
      const r = largest(on, nx, ny);
      if (!r) break;
      const [i0, j0, i1, j1] = r;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) on[j * nx + i] = 0;
      left -= (i1 - i0 + 1) * (j1 - j0 + 1);
      rects.push(box([gx0 + i0 * CELL, gy0 + j0 * CELL, gx0 + (i1 + 1) * CELL, gy0 + (j1 + 1) * CELL]));
    }
  }
  // nothing found standing: all it covers
  if (!rects.length) rects = [box([bounds[0] - cx, bounds[1] - cy, bounds[2] - cx, bounds[3] - cy])];
  // a small thing in one piece, round what it stands on: nothing goes in
  // between a bus stop's posts or a well's
  if (def.small) rects = [[Math.min(...rects.map((r) => r[0])), Math.min(...rects.map((r) => r[1])), Math.max(...rects.map((r) => r[2])), Math.max(...rects.map((r) => r[3]))]];
  const whole = [Math.min(...rects.map((r) => r[0])), Math.min(...rects.map((r) => r[1])), Math.max(...rects.map((r) => r[2])), Math.max(...rects.map((r) => r[3]))];
  bodies.push(`  '${id}': [${whole.join(', ')}],`);
  if (rects.length > 1) parts.push(`  '${id}': [${rects.map((r) => `[${r.join(', ')}]`).join(', ')}],`);
}

const out = `// Generated by tools/bodies.mjs – don't edit by hand, run it again.
//
// Each structure type's body, local to its footprint's middle (front
// towards -y, unturned): what its drawing stands on, its walls and posts,
// plus a margin. A building placed freely keeps other buildings and ways
// off its body (World.bodyParts, fitsOutline); its plot – the whole
// footprint – is still what it stands back from the road by and draws its
// garden in. A type left out (parks, squares) keeps its whole plot.
//
// BODIES: the body in one box [x0, y0, x1, y1]. PARTS: where that box
// isn't all stood on, the rectangles that are.

export const BODIES = {
${bodies.join('\n')}
};

export const PARTS = {
${parts.join('\n')}
};
`;
writeFileSync(fileURLToPath(new URL('../structures/bodies.js', import.meta.url)), out);
console.log(`${bodies.length} bodies, ${parts.length} in parts`);
