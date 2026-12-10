// The small things of a village's yards and its náves, each set down by
// itself where the player wants it (def.small, as the bench and the well):
// the shed and the outhouse at the bottom of a garden, the washing line
// behind the houses, the phone box, the noticeboard and the street lamp by
// the road, round bales of hay out on a meadow, the včelín. In metres, as the lamp and
// the poles are; seen from further off than the yards' own (kit.js draws
// those for close up only). Their front is local -y, towards the road.

import { wooden, lampPost } from './kit.js';

const AL = 0.041, UP = 0.046; // a metre along the ground and up, in grid units (kit.js)
const m = (u, w, v = 0) => [u * AL, w * AL, v * UP];

// The kůlna: a boarded shed under a gable roof, its door in front braced
// with a Z, the boards' joints showing close up.
function shed(g) {
  const W = 3.2, D = 2.4, H = 2.1, R = 1;
  wooden(g, () => {
    // (the roof as a house's, its eaves just over the walls: a shed is
    // too small for the houses' overhang)
    g.detailed(1, () => g.roofed(-W / 2 * AL, -D / 2 * AL, 0, W * AL, D * AL, H * UP, { h: R * UP, ridge: 'x', eave: 0.15 * AL }));
    const f = -D / 2, front = { facing: [0, -1, 0] };
    g.line([m(-0.45, f, 0), m(-0.45, f, 1.9), m(0.45, f, 1.9), m(0.45, f, 0)], { ...front, cls: 'door-line', lod: 1 });
    g.line([m(-0.4, f, 0.3), m(0.4, f, 0.3), m(-0.4, f, 1.6), m(0.4, f, 1.6)], { ...front, lod: 2 });
    for (const u of [-1.2, -0.8, 0.8, 1.2]) g.line([m(u, f, 0), m(u, f, H)], { ...front, lod: 2 });
  });
}

// The včelín: a long low hut on a dry-stone footing, its roof one slope
// falling to the back, the front all hives – a wall of painted boxes, two
// rows of them, each with its česno (the slit the bees go in and out by) and
// the board they land on, a strip of little windows over them and a post in
// the middle. Or (Space) the hives out in the open, as a beekeeper sets them
// now: boxes on a plank across two legs, some one storey, some two or three.
function beeHouse(g) {
  const W = 5.4, D = 1.6, B = 0.55, H = 2.5, back = 2.0, E = 0.3;
  const f = -D / 2, front = { facing: [0, -1, 0] };
  // (a face wound to look out of the hut, whichever way it was listed)
  const out = (pts, c) => {
    const [a, b, d] = pts;
    const n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
    const mid = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
    return n[0] * (mid[0] - c[0]) + n[1] * (mid[1] - c[1]) + n[2] * (mid[2] - c[2]) >= 0 ? pts : [...pts].reverse();
  };
  // the footing, its stones laid in rows
  g.detailed(1, () => g.box(-W / 2 * AL, -D / 2 * AL, 0, W * AL, D * AL, B * UP, { round: 0.5 }));
  g.detailed(2, () => {
    for (const [v, o] of [[0.18, 0], [0.37, 0.2]]) {
      for (let u = -W / 2 + 0.1 + o; u < W / 2 - 0.3; u += g.range(0.32, 0.5)) g.line([m(u, f, v), m(u + g.range(0.2, 0.32), f, v + g.range(-0.02, 0.02))], { ...front, stroke: 'detail', width: 0.6 });
    }
  });
  wooden(g, () => {
    g.detailed(1, () => {
      const c = m(0, 0, B + H / 2), x0 = -W / 2, x1 = W / 2, y0 = f, y1 = D / 2;
      g.solid(...c);
      const hi = B + H, lo = B + back;
      for (const wall of [
        [m(x0, y0, B), m(x1, y0, B), m(x1, y0, hi), m(x0, y0, hi)],
        [m(x1, y0, B), m(x1, y1, B), m(x1, y1, lo), m(x1, y0, hi)],
        [m(x1, y1, B), m(x0, y1, B), m(x0, y1, lo), m(x1, y1, lo)],
        [m(x0, y1, B), m(x0, y0, B), m(x0, y0, hi), m(x0, y1, lo)],
      ]) g.face(out(wall, c));
      // the roof, over the walls all round, falling to the back
      const s = (lo - hi) / D;
      g.face(out([m(x0 - E, y0 - E, hi - s * E + 0.05), m(x1 + E, y0 - E, hi - s * E + 0.05), m(x1 + E, y1 + E, lo + s * E + 0.05), m(x0 - E, y1 + E, lo + s * E + 0.05)], c));
    });
    // the strip of windows under the eaves, and the post in the middle
    const top = B + H - 0.15, sill = B + H - 0.6;
    g.line([m(-W / 2 + 0.3, f, sill), m(W / 2 - 0.3, f, sill), m(W / 2 - 0.3, f, top), m(-W / 2 + 0.3, f, top), m(-W / 2 + 0.3, f, sill)], { ...front, lod: 1 });
    g.detailed(2, () => { for (const k of [1, 2, 3]) { const u = -W / 2 + 0.3 + (W - 0.6) * k / 4; g.line([m(u, f, sill), m(u, f, top)], { ...front, width: 0.7 }); } });
    g.line([m(0, f, B), m(0, f, top)], { ...front, width: 1.4, lod: 1 });
    // the hives: two rows of boxes, each half of the front its own run of
    // them, no two quite the same width, every other one painted darker
    const rows = [[B + 0.08, B + 0.95], [B + 0.95, sill - 0.08]];
    for (const [r, [v0, v1]] of rows.entries()) {
      for (const [a, b] of [[-W / 2 + 0.25, -0.1], [0.1, W / 2 - 0.25]]) {
        let u = a, k = 0;
        while (u < b - 0.3) {
          const e = Math.min(b, u + g.range(0.55, 0.8));
          const w0 = u + 0.03, w1 = e - 0.03, mid = (w0 + w1) / 2;
          if ((k + r) % 2) g.face([m(w0, f - 0.01, v0), m(w1, f - 0.01, v0), m(w1, f - 0.01, v1), m(w0, f - 0.01, v1)], { stroke: 'detail', width: 0.6, shadow: false, shade: false, round: 0.2 });
          else g.line([m(w0, f, v0), m(w1, f, v0), m(w1, f, v1), m(w0, f, v1), m(w0, f, v0)], { ...front, stroke: 'detail', width: 0.6, lod: 1 });
          g.line([m(mid - 0.12, f - 0.02, v0 + 0.12), m(mid + 0.12, f - 0.02, v0 + 0.12)], { ...front, stroke: 'main', width: 1.6, lod: 1 }); // the česno
          g.line([m(mid - 0.17, f - 0.05, v0 + 0.05), m(mid + 0.17, f - 0.05, v0 + 0.05)], { ...front, lod: 2 }); // its board
          g.detailed(2, () => { if (r === 1) g.line([m(mid - 0.1, f - 0.02, v1 - 0.3), m(mid + 0.1, f - 0.02, v1 - 0.3)], { ...front, width: 0.6 }); }); // a box's handle
          u = e; k++;
        }
      }
    }
  });
}

// The hives on their own, out in the open: on a plank across two legs, a
// row of boxes, one storey or two or three each, a lid on top, the česno
// at the foot of each.
function hivesOnBench(g) {
  const L = 4.2, S = 0.5, P = 0.4;
  // (the boxes painted, not left to weather: no wood wash, it would turn
  // anything so small to a blot)
  {
    wooden(g, () => g.detailed(1, () => {
      for (const u of [-L / 2 + 0.4, L / 2 - 0.4]) g.box((u - 0.1) * AL, -0.2 * AL, 0, 0.2 * AL, 0.4 * AL, P * UP);
      g.box(-L / 2 * AL, -0.35 * AL, P * UP, L * AL, 0.7 * AL, 0.06 * UP);
    }));
    const n = 5, gap = (L - 0.2 - n * S) / (n - 1);
    for (let k = 0; k < n; k++) {
      const u = -L / 2 + 0.1 + k * (S + gap), storeys = 1 + Math.floor(g.range(0, 3));
      const z = P + 0.06, h = storeys * 0.32;
      g.detailed(1, () => {
        g.box(u * AL, -S / 2 * AL, z * UP, S * AL, S * AL, h * UP);
        g.box((u - 0.04) * AL, (-S / 2 - 0.04) * AL, (z + h) * UP, (S + 0.08) * AL, (S + 0.08) * AL, 0.07 * UP).onTop();
      });
      const front = { facing: [0, -1, 0] }, y = -S / 2;
      g.detailed(2, () => { for (let st = 1; st < storeys; st++) g.line([m(u, y, z + st * 0.32), m(u + S, y, z + st * 0.32)], { ...front, width: 0.6 }); });
      g.line([m(u + 0.15, y - 0.01, z + 0.05), m(u + S - 0.15, y - 0.01, z + 0.05)], { ...front, stroke: 'main', width: 1.4, lod: 1 });
    }
  }
}

// The kadibudka: a boarded box under a little gable roof, a heart cut in
// its door.
function outhouse(g) {
  const S = 1.25, H = 2.2, R = 0.6;
  wooden(g, () => {
    g.detailed(1, () => g.gable(-S / 2 * AL, -S / 2 * AL, 0, S * AL, S * AL, H * UP, R * UP));
    const f = -S / 2, front = { facing: [0, -1, 0] };
    g.line([m(-0.4, f, 0), m(-0.4, f, 1.85), m(0.4, f, 1.85), m(0.4, f, 0)], { ...front, cls: 'door-line', lod: 1 });
    g.line([m(-0.12, f, 1.58), m(0, f, 1.4), m(0.12, f, 1.58)], { ...front, cls: 'heart', lod: 2 });
  });
}

// The sušák: two T posts with three lines between them – and, as one of
// its looks, the washing hung out on them, sheets and shirts, white.
function washingLine(g, washing) {
  const half = 2, H = 1.8, T = 0.35;
  const pen = { stroke: 'main', width: 1, shadow: false };
  g.detailed(1, () => {
    g.solid(0, 0, (H * UP) / 2);
    for (const k of [-1, 1]) {
      g.line([m(k * half, 0), m(k * half, 0, H)], pen);
      g.line([m(k * half, -T, H), m(k * half, T, H)], pen);
    }
    for (const w of [-T, 0, T]) g.line([m(-half, w, H), m(half, w, H - 0.03)], { ...pen, width: 0.6 });
  });
  if (!washing) return;
  // each piece hung over a line: [from, to along it, which line, how long down]
  const pieces = [[-1.7, -0.8, -T, 0.75], [-0.6, -0.2, -T, 0.45], [0.1, 1.2, -T, 0.8], [-1.3, -0.9, T, 0.4], [-0.7, 0.4, T, 0.7], [0.8, 1.2, T, 0.35]];
  g.detailed(1, () => {
    for (const [a, b, w, d] of pieces) {
      const sheet = [m(a, w, H - 0.05), m(b, w, H - 0.05), m(b, w, H - 0.05 - d), m(a, w, H - 0.05 - d)];
      g.solid(((a + b) / 2) * AL, w * AL, (H - d / 2) * UP);
      // (seen from either side; white, in the thin pen: cloth, not a wall)
      const cloth = { fill: 'bg', stroke: 'detail', width: 0.5, shadow: false, shade: false, round: 0.2 };
      g.face(sheet, cloth);
      g.face([...sheet].reverse(), cloth);
    }
  });
}

// The telefonní budka: a tall box of steel and glass, a lit sign under its
// cap, its door in front.
function phoneBox(g) {
  const S = 1.05, H = 2.4;
  const s = (S / 2) * AL;
  g.detailed(1, () => {
    g.box(-s, -s, 0, 2 * s, 2 * s, H * UP);
    g.box(-s * 1.08, -s * 1.08, H * UP, 2 * s * 1.08, 2 * s * 1.08, 0.12 * UP).onTop();
  });
  // the glazing: on each side its frame and a bar across, the sign over it
  const sides = [[[0, -1, 0], (u, v) => m(u, -S / 2, v)], [[1, 0, 0], (u, v) => m(S / 2, u, v)], [[0, 1, 0], (u, v) => m(-u, S / 2, v)], [[-1, 0, 0], (u, v) => m(-S / 2, -u, v)]];
  g.detailed(2, () => {
    for (const [n, P] of sides) {
      const e = S / 2 - 0.1;
      g.line([P(-e, 0.35), P(e, 0.35), P(e, 2.05), P(-e, 2.05), P(-e, 0.35)], { facing: n });
      g.line([P(-e, 1.1), P(e, 1.1)], { facing: n });
      g.line([P(-e, 2.17), P(e, 2.17)], { facing: n, width: 1.6 });
    }
  });
}

// The vývěska: a glazed board on two posts under a little roof, the
// notices pinned up behind its glass.
function noticeboard(g) {
  const half = 0.85, B = [0.9, 1.9], H = 2.05;
  const pen = { stroke: 'main', width: 1, shadow: false };
  g.detailed(1, () => {
    g.solid(0, 0, (H * UP) / 2);
    for (const k of [-1, 1]) g.line([m(k * half, 0), m(k * half, 0, B[1])], pen);
  });
  wooden(g, () => g.detailed(1, () => {
    g.box(-half * AL, -0.05 * AL, B[0] * UP, 2 * half * AL, 0.1 * AL, (B[1] - B[0]) * UP).onTop();
    g.gable(-(half + 0.15) * AL, -0.3 * AL, B[1] * UP, 2 * (half + 0.15) * AL, 0.6 * AL, 0.02 * UP, 0.25 * UP).onTop();
  }));
  // the notices on its face
  g.detailed(2, () => {
    const f = -0.05, front = { facing: [0, -1, 0] };
    for (const [u0, u1, v0, v1] of [[-0.7, -0.15, 1.25, 1.75], [0, 0.6, 1.4, 1.8], [-0.05, 0.4, 1.0, 1.3]]) {
      g.line([m(u0, f, v0), m(u1, f, v0), m(u1, f, v1), m(u0, f, v1), m(u0, f, v0)], front);
    }
  });
}

// Round bales of hay, left out on the meadow after the mowing: rolls a
// metre and three quarters across, lying on their sides, each turned its own
// way; one at a time, so the player sets as many as they like close
// together, a row or a heap of them. Each a cylinder: its ends
// outlined, the round side filled and outlined only where it turns away,
// the hay rolled up in a spiral on the end that shows.
const BALE = { r: 0.85, length: 1.66, sides: 16 };

function hayBales(g) {
  bale(g, 0, 0, g.range(0, Math.PI));
}

function bale(g, u, w, turn) {
  const { r, length, sides } = BALE;
  const ax = [Math.cos(turn), Math.sin(turn)], across = [-ax[1], ax[0]];
  // a point on the round: angle t, `s` along the axis (-1 … 1 end to end)
  // (resting a hair above the ground, no corner of it right at the bottom:
  // a point on the ground is taken for a wall's foot and drawn out to it)
  const at = (t, s) => m(u + ax[0] * s * length / 2 + across[0] * Math.cos(t) * r, w + ax[1] * s * length / 2 + across[1] * Math.cos(t) * r, r + 0.03 + Math.sin(t) * r);
  const ts = Array.from({ length: sides }, (_, j) => ((j + 0.5) / sides) * Math.PI * 2);
  const c = m(u, w, r);
  g.solid(c[0], c[1], c[2]);
  g.detailed(0, () => {
    const seen = [];
    for (let j = 0; j < sides; j++) {
      const t0 = ts[j], t1 = ts[(j + 1) % sides];
      const face = [at(t0, -1), at(t1, -1), at(t1, 1), at(t0, 1)];
      const n = normal(face);
      seen.push(g.facing(n));
      g.face(n[0] * (Math.cos((t0 + t1) / 2) * across[0]) + n[1] * (Math.cos((t0 + t1) / 2) * across[1]) + n[2] * Math.sin((t0 + t1) / 2) >= 0 ? face : [...face].reverse(), { stroke: 'none', shade: false, shadow: false });
    }
    for (const s of [-1, 1]) {
      const end = ts.map((t) => at(t, s));
      g.face(normal(end)[0] * ax[0] * s + normal(end)[1] * ax[1] * s >= 0 ? end : [...end].reverse(), { width: 0.8, round: 0.6, shadow: false });
    }
    const pen = { stroke: 'main', width: 0.8, shadow: false };
    // the round's outline where it turns away…
    for (let j = 0; j < sides; j++) {
      if (seen[j] !== seen[(j + sides - 1) % sides]) g.line([at(ts[j], -1), at(ts[j], 1)], pen);
    }
    // …the far end's rim, the half of it in front of the round, and the net
    // wrapped round it (seen side on, with no end showing, still a roll)
    const round = (at_s, opts) => {
      let rim = [];
      for (let k = 0; k <= sides; k++) {
        const j = k % sides;
        if (seen[j]) {
          if (!rim.length) rim.push(at(ts[j], at_s));
          rim.push(at(ts[(j + 1) % sides], at_s));
        } else if (rim.length) { g.line(rim, opts); rim = []; }
      }
      if (rim.length > 1) g.line(rim, opts);
    };
    round(g.facing([ax[0], ax[1], 0]) ? -1 : 1, pen);
    for (const s of [-0.4, 0.4]) round(s, { stroke: 'detail', width: 0.5, shadow: false, lod: 1 });
  });
  // the hay rolled up, on the end turned to the eye
  g.detailed(2, () => {
    for (const s of [-1, 1]) {
      if (!g.facing([ax[0] * s, ax[1] * s, 0])) continue;
      const spiral = [];
      for (let i = 0; i <= 40; i++) {
        const t = (i / 40) * Math.PI * 5, k = 0.15 + 0.7 * (i / 40);
        spiral.push(m(u + ax[0] * s * (length / 2 + 0.01) + across[0] * Math.cos(t) * r * k, w + ax[1] * s * (length / 2 + 0.01) + across[1] * Math.cos(t) * r * k, r + 0.03 + Math.sin(t) * r * k));
      }
      g.line(spiral, { stroke: 'detail', width: 0.5, shadow: false });
    }
  });
}

const normal = (pts) => {
  const n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0, z0] = pts[i], [x1, y1, z1] = pts[(i + 1) % pts.length];
    n[0] += (y0 - y1) * (z0 + z1);
    n[1] += (z0 - z1) * (x0 + x1);
    n[2] += (x0 - x1) * (y0 + y1);
  }
  return n;
};

// (`body`: given for the ones drawn only in lines, which have no solids
// to be measured by – tools/bodies.mjs)
const thing = (id, name, blurb, category, draw, kinds = null, body = null) => ({
  id, name, blurb, category,
  ...(body ? { body } : {}),
  access: 'any',
  small: true,
  numbered: false,
  footprint: [[0, 0]],
  stats: {},
  agents: 0,
  sim: { destinations: [] },
  yards: [],
  ...(kinds ? { kinds } : {}),
  draw(g, s) {
    const kind = kinds ? (kinds.includes(s?.data?.kind) ? s.data.kind : g.pick(kinds)) : null;
    draw(g, kind);
  },
});

export const shedThing = thing('shed', 'Shed', 'Boards and a gable roof, for the tools', 'housing', shed);
export const outhouseThing = thing('outhouse', 'Outhouse', 'At the bottom of the garden', 'housing', outhouse);
export const washingLineThing = thing('washing-line', 'Washing line', 'Two posts and the lines', 'housing', (g, kind) => washingLine(g, kind === 'washing'), ['washing', 'empty'], [-0.1, -0.03, 0.1, 0.03]);
export const phoneBoxThing = thing('phone-box', 'Phone box', 'Steel and glass, by the road', 'spaces', phoneBox);
export const noticeboardThing = thing('noticeboard', 'Noticeboard', 'What the village should know', 'spaces', noticeboard);
export const beeHouseThing = thing('bee-house', 'Bee house', 'A wall of hives under one roof, or hives on a bench', 'farming', (g, kind) => (kind === 'bench' ? hivesOnBench(g) : beeHouse(g)), ['house', 'bench']);
export const hayBalesThing = thing('hay-bales', 'Hay bales', 'Round, out on the meadow after the mowing', 'farming', hayBales, null, [-0.044, -0.044, 0.044, 0.044]);
export const streetLampThing = thing('street-lamp', 'Street lamp', 'For a path or the náves', 'spaces', (g) => lampPost(g));
