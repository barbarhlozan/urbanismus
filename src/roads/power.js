// The power line (the 'power' way): where its wooden poles stand and which
// of them the wires run between, in world coordinates – the renderer draws
// each pole and each span as an object of its own (depth sorted with the
// houses, as the street lamps are), kit.js powerPole / powerSpan.
//
// A pole stands at every end and junction, at every bend the player
// clicked (the line runs straight between them), and between those evenly,
// no further apart than `spacing` – a pole that would land on a road steps
// along the line off it, one that would stand in water steps out of it or,
// over a wide river, isn't put up: the wires span the water bank to bank. At an end, and where the line turns sharply, the
// pole gets a strut leant against it on the side the wires pull to. An end
// at the land's edge has none: the wires run on off the map from it, to a
// pole somewhere out in the distance (as a road runs on at its exits).

import { measurePolyline, pointAt } from './geometry.js';
import { simplify } from '../core/geom2d.js';
import { EXIT_REACH } from '../core/world/access.js';

export const POWER = {
  spacing: 1.5, // grid steps between poles at most (about 35 m, as a village line has them)
  wobble: 0.08, // a point of the line this near the line through its neighbours is no corner
  bend: 0.12,   // radians: a turn in the line sharper than this is a bend with its own pole…
  close: 0.4,   // …unless it is as near as this to the last one
  strut: 0.45,  // radians: a bend sharper than this gets a strut
  road: 0.22,   // a pole keeps this far from a road's centre line…
  shift: [0.12, -0.12, 0.24, -0.24, 0.36, -0.36], // …stepping along its span by these to get there
  bank: 0.04,   // a pole stands no nearer the water than this
};

const keyOf = (x, y) => `${Math.round(x * 200)}_${Math.round(y * 200)}`;
const unit = (dx, dy) => {
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
};

// The power line as runs from end or junction to end or junction: the
// ways' edges strung together where just two of them meet (a line is laid
// as many short edges, cut wherever it crosses something).
function powerRuns(ways) {
  const at = new Map(); // node -> its power edges
  const edges = [...ways.edges.values()].filter((e) => e.kind === 'power');
  for (const e of edges) {
    for (const n of [e.a, e.b]) {
      if (!at.has(n)) at.set(n, []);
      at.get(n).push(e);
    }
  }
  const done = new Set(), runs = [];
  const through = (n) => at.get(n).length === 2;
  for (const e of edges) {
    if (done.has(e.id)) continue;
    done.add(e.id);
    let pts = [...e.pts];
    // on from each end while the line just passes through
    for (const forward of [true, false]) {
      let n = forward ? e.b : e.a;
      while (through(n)) {
        const next = at.get(n).find((o) => !done.has(o.id));
        if (!next) break;
        done.add(next.id);
        const line = next.a === n ? next.pts : [...next.pts].reverse();
        pts = forward ? [...pts, ...line.slice(1)] : [...[...line].reverse(), ...pts.slice(1)];
        n = next.a === n ? next.b : next.a;
      }
    }
    runs.push(pts);
  }
  return runs;
}

// The line's poles and spans, worked out again when the ways change:
//   poles: key -> { x, y, arm: [ux, uy] (the cross-arm's way), strut: [ux, uy] | null }
//   spans: key -> { a, b } (the poles' keys), or { a, out: [ux, uy] } for
//          the wires running off the map from an end at its edge
export function powerLayout(world) {
  const ways = world.ways;
  if (world._power?.version === ways.version) return world._power;
  const near = new Map(); // pole key -> the unit ways to the poles its spans go to
  const at = new Map();   // pole key -> [x, y]
  const spans = new Map();
  const onRoad = (x, y) => !!ways.edgeNear(x, y, POWER.road, (e) => e.kind === 'road');
  const wet = (x, y) => (world.waterDepth?.(x, y) ?? -Infinity) > -POWER.bank;
  const wrong = (x, y) => onRoad(x, y) || wet(x, y);
  const pole = (x, y) => {
    const k = keyOf(x, y);
    if (!at.has(k)) {
      at.set(k, [x, y]);
      near.set(k, []);
    }
    return k;
  };
  const span = (ka, kb) => {
    if (ka === kb) return;
    const [ax, ay] = at.get(ka), [bx, by] = at.get(kb);
    near.get(ka).push(unit(bx - ax, by - ay));
    near.get(kb).push(unit(ax - bx, ay - by));
    spans.set(ka < kb ? `${ka}x${kb}` : `${kb}x${ka}`, { a: ka, b: kb });
  };
  for (const run of powerRuns(ways)) {
    // the line's corners: its own points, the gentle wobbles left out
    // (the little arc a click's bend is eased into counts as one corner)
    const pts = simplify(run, POWER.wobble);
    const corners = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const [p, q, r] = [corners.at(-1), pts[i], pts[i + 1]];
      const a1 = Math.atan2(q[1] - p[1], q[0] - p[0]), a2 = Math.atan2(r[1] - q[1], r[0] - q[0]);
      const turn = Math.abs(((a2 - a1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      if (turn > POWER.bend && Math.hypot(q[0] - p[0], q[1] - p[1]) > POWER.close) corners.push(q);
    }
    const end = pts.at(-1);
    if (corners.length > 1 && Math.hypot(end[0] - corners.at(-1)[0], end[1] - corners.at(-1)[1]) < POWER.close) corners.pop();
    corners.push(end);
    let last = pole(...corners[0]);
    for (let i = 1; i < corners.length; i++) {
      const line = measurePolyline([corners[i - 1], corners[i]]);
      const n = Math.max(1, Math.ceil(line.total / POWER.spacing - 1e-6));
      for (let k = 1; k < n; k++) {
        const s = (line.total * k) / n, gap = line.total / n;
        let [x, y] = pointAt(line, s);
        for (const d of POWER.shift) {
          if (!wrong(x, y)) break;
          [x, y] = pointAt(line, s + d * gap);
        }
        if (wet(x, y)) continue;
        const next = pole(x, y);
        span(last, next);
        last = next;
      }
      const end = pole(...corners[i]);
      span(last, end);
      last = end;
    }
  }
  const poles = new Map();
  for (const [k, [x, y]] of at) {
    const ways = near.get(k);
    if (!ways.length) continue;
    // an end at the edge: the line runs on off the map, straight on from
    // its last span where that heads out, else straight off the edge
    const out = ways.length === 1 && world.land && world.land.depth(x, y) <= EXIT_REACH ? offMap(world.land, x, y, ways[0]) : null;
    if (out) {
      ways.push(out);
      spans.set(`${k}xout`, { a: k, out });
    }
    // the line's way through it: the two spans' ways averaged (one turned
    // round), along the one span at an end
    const [u, v] = [ways[0], ways[1] ?? [-ways[0][0], -ways[0][1]]];
    const along = unit(u[0] - v[0], u[1] - v[1]);
    const arm = [-along[1], along[0]];
    // where the wires pull it: towards an end's one span, into a bend
    const pull = ways.length === 1 ? ways[0] : ways.length === 2 ? unit(u[0] + v[0], u[1] + v[1]) : null;
    const turn = ways.length === 2 ? Math.PI - Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) : 0;
    const strut = ways.length === 1 || (pull && turn > POWER.strut) ? pull : null;
    poles.set(k, { x, y, arm, strut });
  }
  world._power = { version: ways.version, poles, spans };
  return world._power;
}

// The way off the land from (x, y) for a line coming in along -back.
function offMap(land, x, y, back) {
  const on = [-back[0], -back[1]], edge = land.outward(x, y);
  return on[0] * edge[0] + on[1] * edge[1] < 0.35 ? edge : on;
}
