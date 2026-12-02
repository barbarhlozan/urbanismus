// A building let go (s.data.decay, World.setDecay): 0 kept, 1 neglected,
// 2 derelict, 3 falling down. Only how it looks: who lives there lives
// there still.
//
// Each thing that can go wrong with it – a window, later a stretch of roof
// or of fence – has its own number in [0, 1), fixed by the building's seed
// and where the thing is; it's gone wrong when that number is under the
// share for the level. So a higher level only adds to what's already
// broken, and a house let go step by step (or mended) keeps its own
// broken windows. These numbers are drawn apart from the drawing's own
// randomness (Painter.random), so a kept house looks just as it did.

export const DECAY = {
  levels: 3, // (World.setDecay keeps to these)
  // windows broken (and boarded up: Painter._brokenWindow), by level; of
  // those, `bare` have no glass left, and from level 3 none has
  windows: [0, 0.25, 0.55, 0.85],
  bare: 0.4,
};

// chimneys broken off short, by level (kit.chimney)
export const CHIMNEY_BROKEN = [0, 0, 0.5, 0.9];

// Fences and gardens let go (structures/kit.js): by level, the share of a
// picket fence's pickets gone and of those left leaning; of a plank
// fence's stretches gone and broken off low; the gates hanging open, and
// from level 3 off altogether; a hedge grown this much higher, its top
// ragged; and what grows up in a garden nobody keeps, a grid step² of it:
// clumps of tall weeds, burdock and nettles, and self-sown saplings.
export const FENCE_DECAY = {
  pickets: [0, 0.12, 0.3, 0.5],
  lean: [0, 0.15, 0.25, 0.35],
  planks: [0, 0.08, 0.2, 0.35],
  low: [0, 0.15, 0.3, 0.4],
  gates: [0, 0, 0.6, 0.9],
  hedge: [0, 0.3, 0.6, 1],
};
export const OVERGROWN = {
  weeds: [0, 30, 60, 100],
  shrubs: [0, 4, 10, 18],
  saplings: [0, 0, 1.5, 3],
};

// A number in [0, 1) for one thing on one building: its seed, where the
// thing is (local coordinates, so it stays put as the map turns) and a
// salt for which question is asked of it.
export function fate(seed, x, y, z, salt = 0) {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt + 1, 0x7feb352d);
  for (const v of [x, y, z]) {
    h = Math.imul(h ^ Math.round(v * 1000), 0x85ebca6b);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0xc2b2ae35);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// What became of a window (its outline's opposite corners `a` and `c`, in
// the drawing's local coordinates) on a building `level` gone: null (whole),
// 'broken' (shards of glass left in the frame) or 'gone' (no glass left).
export function windowFate(seed, level, a, c) {
  if (!level) return null;
  const x = (a[0] + c[0]) / 2, y = (a[1] + c[1]) / 2, z = (a[2] + c[2]) / 2;
  if (fate(seed, x, y, z, 1) >= DECAY.windows[level]) return null;
  return fate(seed, x, y, z, 2) < DECAY.bare || level >= DECAY.levels ? 'gone' : 'broken';
}

// The roof of a building let go, drawn over each pitched roof face of its
// drawing turned to the viewer (Painter.roofs), once the building is drawn
// (Painter.letGo): tiles gone here and there, from level 2 a hole with the
// rafters and a lath showing in it, from level 3 a bigger one and a second.
// Shares and sizes as parts of the face.
export const ROOF_DECAY = {
  tiles: [0, 3, 6, 10],   // tiles gone a face (of 10 places for them)
  tile: [0.03, 0.045],    // a gone tile's width along the eave, height up the slope
  holes: [0, 0, 1, 2],    // holes a face
  hole: [0, 0, 0.13, 0.19], // a hole's half-width (and half-height) as a part of the face
  small: 0.012,           // faces smaller than this (area, grid units²) are left be
};

export function letGo(g) {
  const level = g.decay;
  if (!level) return;
  const keep = g.current;
  for (const r of g.roofs) {
    if (!r.solid) continue;
    const len = Math.hypot(...r.n);
    const n = r.n.map((v) => v / len);
    if (n[2] > 0.985) continue; // (a flat top)
    if (!g._facing(r.n, r.pts[0])) continue;
    // the face's own plane: s along the eave, t up the slope
    const h = Math.hypot(n[0], n[1]);
    const e1 = [-n[1] / h, n[0] / h, 0];
    const e2 = [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]];
    const o = r.pts[0];
    const flat = r.pts.map((p) => {
      const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
      return [d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]];
    });
    const ss = flat.map((p) => p[0]), ts = flat.map((p) => p[1]);
    const s0 = Math.min(...ss), s1 = Math.max(...ss), t0 = Math.min(...ts), t1 = Math.max(...ts);
    const W = s1 - s0, H = t1 - t0;
    if (W * H < ROOF_DECAY.small) continue;
    const at = (s, t) => [o[0] + s * e1[0] + t * e2[0], o[1] + s * e1[1] + t * e2[1], o[2] + s * e1[2] + t * e2[2]];
    const inside = (s, t) => {
      let ok = false;
      for (let i = 0, j = flat.length - 1; i < flat.length; j = i++) {
        const [si, ti] = flat[i], [sj, tj] = flat[j];
        if ((ti > t) !== (tj > t) && s < ((sj - si) * (t - ti)) / (tj - ti) + si) ok = !ok;
      }
      return ok;
    };
    // where on the face: the same question asked of the same face gets the
    // same answer (its middle, and a salt)
    const cx = r.pts.reduce((a, p) => a + p[0], 0) / r.pts.length;
    const cy = r.pts.reduce((a, p) => a + p[1], 0) / r.pts.length;
    const cz = r.pts.reduce((a, p) => a + p[2], 0) / r.pts.length;
    const ask = (salt) => fate(g.seed, cx, cy, cz, salt);
    const put = (pts, cls, lod, wobble) => g.current.parts.push(g._outline([...pts, pts[0]], false, { cls, wobble }, lod));
    g.current = r.solid;

    // tiles gone: little dark gaps, each where it fits whole on the face
    for (let i = 0; i < ROOF_DECAY.tiles[level]; i++) {
      const [w, d] = [ROOF_DECAY.tile[0] * Math.min(1, W), ROOF_DECAY.tile[1] * Math.min(1, H)];
      const s = s0 + W * (0.08 + 0.84 * ask(20 + i)), t = t0 + H * (0.1 + 0.75 * ask(40 + i));
      // (a little askew, its corners uneven: a tile slipped, not cut out)
      const j = (n) => (ask(140 + i * 4 + n) - 0.5) * 0.4;
      const q = [[s + w * j(0), t + d * j(1)], [s + w, t + d * j(2)], [s + w * (1 + j(3)), t + d], [s, t + d * (1 - Math.abs(j(1)))]];
      if (q.every(([a, b]) => inside(a, b))) put(q.map(([a, b]) => at(a, b)), 'ink', 1, 0.3);
    }

    // holes: a ragged dark gap with the rafters (up the slope) and a lath
    // (along it) across it
    const R = ROOF_DECAY.hole[level];
    const holes = []; // (each its own, apart: [s, t, size])
    for (let k = 0; k < ROOF_DECAY.holes[level]; k++) {
      // (sized by the face's shorter side: on a long barn roof not a long rip)
      const m = Math.min(W, H * 1.4), rs = R * m * (k ? 0.7 : 1), rt = R * m * (k ? 0.7 : 1);
      const ring = Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * 2 * Math.PI, m = 0.6 + 0.5 * ask(60 + k * 10 + i);
        return [Math.cos(a) * rs * m, Math.sin(a) * rt * m];
      });
      let c = null;
      for (let tries = 0; tries < 8 && !c; tries++) {
        const s = s0 + W * (0.2 + 0.6 * ask(90 + k * 8 + tries)), t = t0 + H * (0.25 + 0.5 * ask(110 + k * 8 + tries));
        const apart = holes.every(([hs, ht, hr]) => Math.hypot((s - hs) / W, (t - ht) / H) > hr + R * 0.8);
        if (apart && ring.every(([a, b]) => inside(s + a * 1.25, t + b * 1.25))) c = [s, t];
      }
      if (!c) continue;
      holes.push([...c, R * (k ? 0.7 : 1)]);
      put(ring.map(([a, b]) => at(c[0] + a, c[1] + b)), 'ink', 0, 0.6);
      const strip = (a0, b0, a1, b1, wide) => {
        // a timber from (a0, b0) to (a1, b1), `wide` across
        const l = Math.hypot(a1 - a0, b1 - b0), [ua, ub] = [(-(b1 - b0) / l) * wide / 2, ((a1 - a0) / l) * wide / 2];
        put([[a0 - ua, b0 - ub], [a1 - ua, b1 - ub], [a1 + ua, b1 + ub], [a0 + ua, b0 + ub]].map(([a, b]) => at(c[0] + a, c[1] + b)), 'pane', 1, 0.3);
      };
      const wide = Math.min(rs, rt) * 0.2;
      for (const f of [-0.45, 0.4]) {
        const half = rt * 0.85 * Math.sqrt(1 - f * f);
        strip(f * rs, -half, f * rs + rs * 0.06, half, wide);
      }
      if (level >= 3) strip(-rs * 0.8, rt * 0.25, rs * 0.75, rt * 0.2, wide * 0.8);
    }
  }
  g.current = keep;
}
