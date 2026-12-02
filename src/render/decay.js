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
  letGoRoofs(g, level);
  letGoWalls(g, level);
}

function letGoRoofs(g, level) {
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

// The walls of a building let go (not of wood): patches where the plaster
// has fallen off, the bricks showing in them, and from level 2 cracks
// running up from the windows' top corners. Patches a grid step² of wall,
// by level; their size; a crack's share of the windows' corners.
export const WALL_DECAY = {
  patches: [0, 14, 28, 45],
  patch: [0.07, 0.04],    // the smallest: width along the wall, height
  grow: [0.08, 0.035],    // …and up to this much bigger
  brick: [0.022, 0.011],  // a brick's length and a course's height
  cracks: [0, 0, 0.3, 0.55],
  small: 0.006,           // walls smaller than this (area) are left be
};

function letGoWalls(g, level) {
  const keep = g.current;
  for (const w of g.walls) {
    if (w.wood || !w.solid || !g._facing(w.n, w.pts[0])) continue;
    const h = Math.hypot(w.n[0], w.n[1]), n = [w.n[0] / h, w.n[1] / h];
    const e1 = [-n[1], n[0]], o = w.pts[0];
    // the wall's own plane: s along it, t up
    const flat = w.pts.map((p) => [(p[0] - o[0]) * e1[0] + (p[1] - o[1]) * e1[1], p[2] - o[2]]);
    const ss = flat.map((p) => p[0]), ts = flat.map((p) => p[1]);
    const s0 = Math.min(...ss), s1 = Math.max(...ss), t0 = Math.min(...ts), t1 = Math.max(...ts);
    const W = s1 - s0, H = t1 - t0;
    if (W * H < WALL_DECAY.small) continue;
    const at = (s, t) => [o[0] + s * e1[0], o[1] + s * e1[1], o[2] + t];
    const inside = (s, t) => {
      let ok = false;
      for (let i = 0, j = flat.length - 1; i < flat.length; j = i++) {
        const [si, ti] = flat[i], [sj, tj] = flat[j];
        if ((ti > t) !== (tj > t) && s < ((sj - si) * (t - ti)) / (tj - ti) + si) ok = !ok;
      }
      return ok;
    };
    // its windows: those lying in it, as [s0, t0, s1, t1]
    const open = [];
    for (const q of g.openings) {
      const off = q.map((p) => Math.abs((p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1]));
      if (Math.max(...off) > 0.012) continue;
      const qs = q.map((p) => (p[0] - o[0]) * e1[0] + (p[1] - o[1]) * e1[1]), qt = q.map((p) => p[2] - o[2]);
      open.push([Math.min(...qs), Math.min(...qt), Math.max(...qs), Math.max(...qt)]);
    }
    const cx = w.pts.reduce((a, p) => a + p[0], 0) / w.pts.length, cy = w.pts.reduce((a, p) => a + p[1], 0) / w.pts.length;
    const ask = (salt, k = 0) => fate(g.seed, cx, cy, k, salt);
    const line = (pts, lod) => g.current.parts.push(g._outline(pts.map(([s, t]) => at(s, t)), false, {}, lod));
    g.current = w.solid;

    // patches of plaster gone: a ragged outline, the courses of bricks in it
    const taken = open.map(([a, b, c, d]) => [a - 0.012, b - 0.012, c + 0.012, d + 0.012]);
    const count = Math.round(WALL_DECAY.patches[level] * W * H);
    for (let i = 0; i < count; i++) {
      // a few places tried for it, between the windows (its own, for good)
      let s, t, rw, rh, box = null;
      for (let k = 0; k < 8 && !box; k++) {
        const j = i * 8 + k, f = 1 - k * 0.08; // (each try a little smaller)
        rw = (f * Math.min(W * 0.45, WALL_DECAY.patch[0] + WALL_DECAY.grow[0] * ask(200, j))) / 2;
        rh = (f * Math.min(H * 0.5, WALL_DECAY.patch[1] + WALL_DECAY.grow[1] * ask(201, j))) / 2;
        s = s0 + rw + (W - 2 * rw) * ask(202, j);
        t = t0 + rh + 0.004 + Math.max(0, H - 2 * rh - 0.004) * ask(203, j);
        const b = [s - rw, t - rh, s + rw, t + rh];
        if (taken.some(([a, c, d, e]) => b[0] < d && b[2] > a && b[1] < e && b[3] > c)) continue;
        if ([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].every(([a, c]) => inside(a, c))) box = b;
      }
      if (!box) continue;
      taken.push(box);
      const ring = Array.from({ length: 9 }, (_, k) => {
        const a = (k / 9) * 2 * Math.PI, m = 0.7 + 0.35 * ask(210 + k, i);
        return [s + Math.cos(a) * rw * m, t + Math.sin(a) * rh * m];
      });
      line([...ring, ring[0]], 1);
      // the courses: across the patch, each a little short of its edge, the
      // joints between bricks staggered course to course
      const [bl, bh] = WALL_DECAY.brick;
      for (let r = 0, tt = t - rh * 0.7; tt <= t + rh * 0.7; r++, tt += bh) {
        const half = rw * 0.8 * Math.sqrt(Math.max(0, 1 - ((tt - t) / rh) ** 2));
        if (half < bl * 0.5) continue;
        line([[s - half, tt], [s + half, tt]], 2);
        for (let j = s - half + (r % 2 ? bl / 2 : bl); j < s + half - 0.004; j += bl) line([[j, tt], [j, tt + bh]], 2);
      }
    }

    // cracks: up and away from a window's top corner, zigzagging
    for (const [a, b, c, d] of open) {
      for (const [k, sx, dir] of [[0, a, -1], [1, c, 1]]) {
        if (fate(g.seed, cx + sx, cy + d, k, 230) >= WALL_DECAY.cracks[level]) continue;
        // (short steps, now steep, now across, each its own length)
        const pts = [[sx, d]];
        for (let i = 0; i < 5; i++) {
          const [ps, pt] = pts[pts.length - 1], z = fate(g.seed, sx, d, i, 231 + k);
          const next = i % 2 ? [ps + dir * (0.004 + 0.005 * z), pt + 0.002 + 0.002 * z] : [ps + dir * 0.0015 * z, pt + 0.005 + 0.004 * z];
          if (!inside(...next)) break;
          pts.push(next);
        }
        if (pts.length > 2) line(pts, 2);
      }
    }
  }
  g.current = keep;
}
