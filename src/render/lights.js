// Lights in the night: the night is rubbed in with the side of a pencil
// (gl/night.js), and where a lamp, a window or a headlight shines it is
// left out, the light ending in strokes and grain. Each light is triangles,
// each point [x, y, how bright].
//
//   softLamp(x, y, project, px)  -> [the pool on the ground, the glow at the head]
//   softSpill(pts), softPane(pts, by)  a window's light on the ground, its pane
//   headBeam(x, y, dx, dy, train, seed) -> a vehicle's beam, world points

import { hash } from './hatch.js';

//   high    the lamp's head above the ground (structures/kit.js lamp)
//   beam    a vehicle's headlights: how far ahead they reach, how wide
//           they are at the lamps and at the far end (grid units); a
//           train's reach `train` times as far
export const LIGHTS = {
  beam: { reach: 1.0, near: 0.04, far: 0.3, train: 1.5 },
  high: 0.31,
};

// The night and its lights:
//   wash    how dark the dead of night is, 0 … 1 (cmd.night)
//   pool    the radius of a lamp's light on the ground (grid units)
//   spill   a window's light on the ground, times as far as it is drawn (Painter SPILL)
//   beam    the headlights, times as far
//   glow    how far a lit window glows round its pane (grid units)
//   head    the glow round a lamp's head (grid units)
//   bright  how much of the night a light on the ground takes away
export const NIGHT = { wash: 0.6, pool: 0.6, spill: 1.7, beam: 1.35, glow: 0.12, head: 0.16, bright: 0.9 };

// A soft light as triangles, each point [x, y, how bright]: from bright at
// `mid` to nothing at the ring of points, the ring `grow` times as far out.
export function softFan(mid, pts, grow = 1) {
  const out = pts.map(([x, y]) => [mid[0] + (x - mid[0]) * grow, mid[1] + (y - mid[1]) * grow, 0]);
  return out.flatMap((p, i) => [[...mid, 1], p, out[(i + 1) % out.length]]);
}

// A window's light on the ground (Painter's `spill`: the window's foot, then
// the far edge), soft: a round of it about the foot – the house hides the
// half behind its wall – as far out and as wide as the spill.
export function softSpill(pts) {
  const [a, b] = pts, far = pts.slice(2), end = far[far.length - 1], tip = far[far.length >> 1];
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = NIGHT.spill;
  const out = [(tip[0] - mid[0]) * k, (tip[1] - mid[1]) * k], side = [((end[0] - far[0][0]) / 2) * k * 1.2, ((end[1] - far[0][1]) / 2) * k * 1.2];
  return softFan(mid, Array.from({ length: 24 }, (_, i) => {
    const t = (i / 24) * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t);
    return [mid[0] + out[0] * c + side[0] * s, mid[1] + out[1] * c + side[1] * s];
  }));
}

// A pane bright all over, its glow going out `by` past it.
export function softPane(pts, by) {
  const n = pts.length;
  const mid = [0, 1].map((k) => pts.reduce((t, p) => t + p[k], 0) / n);
  const tris = [];
  for (let i = 0; i < n; i++) tris.push([...mid, 1], [...pts[i], 1], [...pts[(i + 1) % n], 1]);
  // (the glow round it: a ring of steps out from the pane's edge, rounded)
  const N = 16, inner = [], outer = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 2 * Math.PI, d = [Math.cos(a), Math.sin(a)];
    const p = edgeAt(mid, pts, d);
    inner.push([...p, 1]);
    outer.push([p[0] + d[0] * by, p[1] + d[1] * by, 0]);
  }
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    tris.push(inner[i], outer[i], outer[j], inner[i], outer[j], inner[j]);
  }
  return tris;
}

// Where a ray from `mid` going `d` leaves the polygon.
function edgeAt([mx, my], pts, [dx, dy]) {
  let best = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const ex = bx - ax, ey = by - ay, det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = ((ax - mx) * ey - (ay - my) * ex) / det, s = ((ax - mx) * dy - (ay - my) * dx) / det;
    if (t > best && s >= -1e-6 && s <= 1 + 1e-6) best = t;
  }
  return [mx + dx * best, my + dy * best];
}

// A street lamp's light, soft: [its pool on the ground, the glow at its head].
export function softLamp(x, y, project, px, high = LIGHTS.high) {
  const round = (c, f) => softFan(c, Array.from({ length: 32 }, (_, i) => f((i / 32) * 2 * Math.PI)));
  const r = NIGHT.pool, h = project(x, y, high), hr = NIGHT.head * px;
  return [
    round(project(x, y, 0), (a) => project(x + Math.cos(a) * r, y + Math.sin(a) * r, 0)),
    round(h, (a) => [h[0] + Math.cos(a) * hr, h[1] + Math.sin(a) * hr]),
  ];
}

// A vehicle's headlights at world (x, y), going (dx, dy) (unit): a beam on
// the ground widening ahead, its far end rounded and a little uneven,
// seeded by the vehicle (`seed`), so it keeps its shape as it goes; a
// train's reaching further. World points, for the caller to project.
export function headBeam(x, y, dx, dy, train = false, seed = 0, opts = LIGHTS.beam) {
  const reach = opts.reach * (train ? opts.train : 1), [nx, ny] = [-dy, dx];
  const out = [[x + nx * opts.near, y + ny * opts.near]];
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n, side = opts.far * (1 - 2 * t);
    const r = reach * (1 + 0.12 * Math.sin(Math.PI * t) + 0.08 * (hash(seed, i + 0.5) - 0.5));
    out.push([x + dx * r * (1 - 0.25 * Math.abs(1 - 2 * t) ** 2) + nx * side, y + dy * r * (1 - 0.25 * Math.abs(1 - 2 * t) ** 2) + ny * side]);
  }
  out.push([x - nx * opts.near, y - ny * opts.near]);
  return out;
}
