// Road data is a strict grid graph; this file turns it into organic curves.
// All output is 2D world coordinates – projection happens in the renderer.
//
// Rule: every node where exactly two road segments meet gets a quadratic
// fillet that eats `radius` of each adjoining segment. Junctions and dead ends
// stay sharp. Change the look of roads here without touching the data.

import { SegmentIndex } from '../core/geom2d.js';
import { wayOutlines } from './wayOutline.js';

function direction(from, to) {
  const vx = to[0] - from[0];
  const vy = to[1] - from[1];
  const l = Math.hypot(vx, vy);
  return l ? [vx / l, vy / l, l] : [0, 0, 0];
}

// Curve from the entry point on (prev→node) to the exit point on (node→next).
export function fillet(prev, node, next, radius, samples) {
  const [ax, ay, la] = direction(node, prev);
  const [bx, by, lb] = direction(node, next);
  const t = radius * Math.min(la, lb);
  const p0 = [node[0] + ax * t, node[1] + ay * t];
  const p2 = [node[0] + bx * t, node[1] + by * t];
  const out = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const a = (1 - u) * (1 - u);
    const b = 2 * (1 - u) * u;
    const c = u * u;
    out.push([
      a * p0[0] + b * node[0] + c * p2[0],
      a * p0[1] + b * node[1] + c * p2[1],
    ]);
  }
  return out;
}

// Smooth an arbitrary polyline with the same fillet rule (used for previews
// and agent movement so they match the drawn roads).
// `radius` may be a function (index of the corner point) -> radius.
export function smoothPolyline(points, radius, samples) {
  if (points.length < 3) return points.slice();
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const r = typeof radius === 'function' ? radius(i) : radius;
    out.push(...fillet(points[i - 1], points[i], points[i + 1], r, samples));
  }
  out.push(points[points.length - 1]);
  return out.filter((p, i) => i === 0 || p[0] !== out[i - 1][0] || p[1] !== out[i - 1][1]);
}

// Curves for a whole network layer (roads, footpaths…).
export function networkPolylines(layer, { cornerRadius, curveSamples }) {
  const { graph } = layer;
  const pos = (n) => layer.pos(n);
  const trim = new Map();
  const lines = [];

  for (const n of graph.nodes()) {
    if (graph.degree(n) !== 2) continue;
    const [a, b] = graph.neighbors(n);
    // (inside a drawn curve: its own line, no corner to round)
    if (stepLine(layer, n, a) && stepLine(layer, n, b)) continue;
    trim.set(n, cornerRadius * Math.min(layer.distance(n, a), layer.distance(n, b)));
    lines.push(fillet(pos(a), pos(n), pos(b), cornerRadius, curveSamples));
  }

  for (const [a, b] of graph.edges()) {
    const own = stepLine(layer, a, b);
    if (own) { lines.push(own); continue; }
    const pa = pos(a);
    const pb = pos(b);
    const [ux, uy, l] = direction(pa, pb);
    const ta = trim.get(a) ?? 0;
    const tb = trim.get(b) ?? 0;
    if (l - ta - tb <= 1e-6) continue;
    lines.push([
      [pa[0] + ux * ta, pa[1] + uy * ta],
      [pb[0] - ux * tb, pb[1] - uy * tb],
    ]);
  }
  return lines;
}

// Shift a polyline sideways by d (to the right of the travel direction), so
// traffic in opposite directions doesn't overlap. `d` may be a function
// (point) -> offset, to keep a different distance in different places.
export function offsetPolyline(points, d) {
  if (!d || points.length < 2) return points;
  const at = typeof d === 'function' ? d : () => d;
  return points.map((p, i) => {
    const k = at(p);
    const a = points[Math.max(i - 1, 0)];
    const b = points[Math.min(i + 1, points.length - 1)];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    return [p[0] - (ty / l) * k, p[1] + (tx / l) * k];
  });
}

// A polyline with its corners at `corners` (indices) rounded off by a curve
// from `radius` before each to `radius` after it, measured along the line
// (not by its segments, which on a drawn curve are short: a turn there would
// be all but a point) – less where corners come close or an end is near.
export function roundCorners(points, corners, radius, samples) {
  const cum = measurePolyline(points).cum, poly = { points, cum, total: cum.at(-1) };
  const at = [...new Set(corners)].filter((i) => i > 0 && i < points.length - 1).sort((a, b) => a - b);
  if (!at.length || !(radius > 0)) return points.slice();
  const out = [points[0]];
  let done = 0, next = 1;
  at.forEach((j, k) => {
    const before = k ? cum[at[k - 1]] : 0, after = k < at.length - 1 ? cum[at[k + 1]] : poly.total;
    const r = Math.min(radius, (cum[j] - before) / 2, (after - cum[j]) / 2);
    const s0 = Math.max(cum[j] - r, done), s1 = cum[j] + r;
    for (; next < points.length - 1 && cum[next] < s0; next++) if (cum[next] > done) out.push(points[next]);
    const p0 = pointAt(poly, s0), p2 = pointAt(poly, s1), q = points[j];
    for (let i = 0; i <= samples; i++) {
      const u = i / samples, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
      out.push([a * p0[0] + b * q[0] + c * p2[0], a * p0[1] + b * q[1] + c * p2[1]]);
    }
    done = s1;
    while (next < points.length - 1 && cum[next] <= s1) next++;
  });
  for (; next < points.length; next++) out.push(points[next]);
  return out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 1e-9);
}

// An offset line (offsetPolyline of `base`) without the loops it makes on
// the inside of a bend tighter than the offset: a point that would take it
// backwards against the line it follows is left out.
export function untangle(offset, base) {
  if (offset.length < 3) return offset;
  const out = [offset[0]];
  let from = 0;
  for (let i = 1; i < offset.length; i++) {
    const [px, py] = out.at(-1), [bx, by] = [base[i][0] - base[from][0], base[i][1] - base[from][1]];
    const forward = (offset[i][0] - px) * bx + (offset[i][1] - py) * by;
    if (forward > 0 || i === offset.length - 1) {
      out.push(offset[i]);
      from = i;
    }
  }
  return out;
}

// Arc-length parametrised polyline for moving things along.
export function measurePolyline(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  return { points, cum, total: cum[cum.length - 1] };
}

export function pointAt(poly, s) {
  const { points, cum, total } = poly;
  if (s <= 0) return points[0];
  if (s >= total) return points[points.length - 1];
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid; else hi = mid;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const t = (s - cum[lo]) / seg;
  const a = points[lo];
  const b = points[hi];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// The part of a measured polyline (measurePolyline) between arc lengths s0
// and s1.
export function subPolyline(poly, s0, s1) {
  const out = [pointAt(poly, s0)];
  for (let i = 1; i < poly.points.length - 1; i++) if (poly.cum[i] > s0 && poly.cum[i] < s1) out.push(poly.points[i]);
  out.push(pointAt(poly, s1));
  return out;
}

// The drawn centre line of one segment a -> b of a network (the same curves
// as networkPolylines: half of the corner fillet at each end that bends).
// The piece of a drawn curve (World.refreshNetwork, layer.stepLines)
// between dots a and b, from a to b; null where the step isn't on one.
export function stepLine(layer, a, b) {
  const own = layer.stepLines?.get(a < b ? `${a}-${b}` : `${b}-${a}`);
  if (!own) return null;
  return own.from === a ? own.pts : [...own.pts].reverse();
}

export function edgeCurve(layer, { cornerRadius, curveSamples }, a, b) {
  const own = stepLine(layer, a, b);
  if (own) return own;
  const { graph } = layer;
  const pos = (n) => layer.pos(n);
  const half = curveSamples / 2;
  const out = [];
  if (graph.degree(a) === 2) {
    const [x] = [...graph.neighbors(a)].filter((n) => n !== b);
    out.push(...fillet(pos(x), pos(a), pos(b), cornerRadius, curveSamples).slice(Math.floor(half)));
  } else {
    out.push(pos(a));
  }
  if (graph.degree(b) === 2) {
    const [c] = [...graph.neighbors(b)].filter((n) => n !== a);
    out.push(...fillet(pos(a), pos(b), pos(c), cornerRadius, curveSamples).slice(0, Math.ceil(half) + 1));
  } else {
    out.push(pos(b));
  }
  return out;
}

// Footpaths carrying on from a road's dead end (drawn from its last dot):
// the road stays open there and its edges narrow into the footpath's.
// Map road dot -> { fine, to, line: [[left], [right]] }: the footpath's
// dot there and its next one (the most straight-on, if it branches), and
// the two joining lines, from the road's edges to the footpath's `reach`
// along it (the footpath is drawn from there on).
export const JOIN_REACH = 0.16;
export function pathJoins(world, curve, lane, pathCurve) {
  const roads = world.networks.road, paths = world.networks.path;
  const out = new Map();
  for (const n of roads.graph.nodes()) {
    if (roads.graph.degree(n) !== 1) continue;
    const f = world.coarseToFine(n);
    if (!world.paths.hasNode(f)) continue;
    const [m] = roads.graph.neighbors(n);
    const [x, y] = roads.pos(n), [mx, my] = roads.pos(m);
    const l = Math.hypot(x - mx, y - my) || 1;
    const u = [(x - mx) / l, (y - my) / l];
    // the footpath going on ahead (not back along the road)
    let best = null;
    for (const g of world.paths.neighbors(f)) {
      const [gx, gy] = paths.pos(g);
      const k = Math.hypot(gx - x, gy - y) || 1;
      const v = [(gx - x) / k, (gy - y) / k];
      const ahead = u[0] * v[0] + u[1] * v[1];
      if (ahead > 0.3 && (!best || ahead > best.ahead)) best = { g, v, ahead };
    }
    if (!best) continue;
    const w = world.isLane(n, m) ? lane.edge : curve.edge, pw = pathCurve.edge, { v } = best;
    const ahead = [x + v[0] * JOIN_REACH, y + v[1] * JOIN_REACH];
    // side +1 / -1 (as offsetPolyline +w / -w, of the way along)
    const line = [1, -1].map((s) => {
      const e = [x - u[1] * w * s, y + u[0] * w * s];
      const p = [ahead[0] - v[1] * pw * s, ahead[1] + v[0] * pw * s];
      // bend where the road's edge, carried on, meets the footpath's (when
      // it turns), else halfway
      let c = [e[0] + u[0] * JOIN_REACH * 0.5, e[1] + u[1] * JOIN_REACH * 0.5];
      const det = u[0] * v[1] - u[1] * v[0];
      if (Math.abs(det) > 0.2) {
        const k = ((p[0] - e[0]) * v[1] - (p[1] - e[1]) * v[0]) / det;
        if (k > 0 && k < JOIN_REACH) c = [e[0] + u[0] * k, e[1] + u[1] * k];
        else if (k <= 0) c = e;
      }
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
        pts.push([a * e[0] + b * c[0] + d * p[0], a * e[1] + b * c[1] + d * p[1]]);
      }
      return pts;
    });
    out.set(n, { fine: f, to: best.g, line });
  }
  return out;
}

// Kerb lines: along every side of a road segment with a sidewalk (both
// sides of a street, the sides of a lane that have one, world.hasKerb),
// `curve.kerb` / `lane.kerb` from the centre line. They are the road's
// edges pushed out to the kerb (wayOutline.js), so where two sidewalks meet
// at a junction they round the corner like the road does. Next to a road side without one they stop
// short, clear of the other road. At a street's dead end they stop with
// the road; where it runs off the map they run on past the edge with it.
// Returns [{ key, kind, line, a, b }] (keys as wayOutlines', for the pen;
// kind 'exit' the stroke fading out past a map exit).
export function streetKerbs(world, curve, lane) {
  const layer = world.networks.road;
  const exits = new Map(world.roadExits().map((e) => [e.way, e.dir]));
  // (from the ways' own curves: wayOutline.js; a lane's `walks` bit 1 is
  // its side 0, offset + from a to b)
  const width = (e) => (e.street ? curve.kerb : !e.lane ? curve.edge : e.walks ? lane.kerb : lane.edge);
  const sides = (e) => (e.street ? [true, true] : e.lane ? [!!(e.walks & 1), !!(e.walks & 2)] : [false, false]);
  const dot = (n) => { const p = world.ways.nodes.get(n); return layer.nodeAt(p.x, p.y); };
  const out = [];
  for (const { key, kind, line, a, b, on } of wayOutlines(world.ways, {
    keep: (e) => e.kind === 'road', width, sides, dot,
    exitDir: (n) => exits.get(n) ?? null,
  })) {
    if (on) out.push({ key, kind, line, a, b });
  }
  return out;
}

// Where footpaths give way to roads: a test (x, y) -> true for points on
// the roadway, between a plain road's edges or between a street's kerbs
// (a street's sidewalk belongs to the street). Footpaths are drawn up to
// there and no further, so one joining a road ends at its edge, one
// joining a street at its kerb.
// The test says which: 'street', 'road' or 'lane' (a single-track lane,
// between its narrower edges), or false.
export function roadway(world, curve, lane) {
  const streets = [], plain = [], lanes = [];
  const walked = []; // lanes with a sidewalk (either side: up to its kerb)
  for (const e of world.ways.edges.values()) {
    if (e.kind !== 'road') continue;
    (e.street ? streets : !e.lane ? plain : e.walks ? walked : lanes).push(e.pts);
  }
  const s = new SegmentIndex(streets), p = new SegmentIndex(plain), l = new SegmentIndex(lanes), w = new SegmentIndex(walked);
  return (q) => {
    if (s.distance(q, curve.kerb) !== Infinity) return 'street';
    if (p.distance(q, curve.edge) !== Infinity) return 'road';
    return l.distance(q, lane.edge) !== Infinity || w.distance(q, lane.kerb) !== Infinity ? 'lane' : false;
  };
}

// The parts of a polyline where keep(point) holds, as polylines: the
// original points, plus where it goes in or out (found within `step`).
export function keepRuns(pts, keep, step = 0.01) {
  const runs = [];
  let run = keep(pts[0]) ? [pts[0]] : null;
  let last = pts[0]; // the last point looked at
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) {
      const q = k === n ? pts[i] : [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n];
      if (keep(q)) {
        if (!run) run = [q];                // in: starts here
        else if (k === n) run.push(q);      // an original point
      } else if (run) {
        if (run[run.length - 1] !== last) run.push(last); // out: ends at the last point in
        if (run.length > 1) runs.push(run);
        run = null;
      }
      last = q;
    }
  }
  if (run && run.length > 1) runs.push(run);
  return runs;
}

// Every segment of a network as [a, b], run by run (networkChains), each
// pointing on along its run – so drawn one after another they join up.
export function chainEdges(graph) {
  const out = [];
  for (const chain of networkChains(graph)) for (let i = 1; i < chain.length; i++) out.push([chain[i - 1], chain[i]]);
  return out;
}

// A network split into runs between junctions and dead ends: node lists
// through dots where exactly two segments meet, so each run can be drawn
// as one continuous line (dash patterns don't restart at every dot). Loops
// with no junction come out as one run starting and ending on the same dot.
// `breakAt(node)`: also end runs at these dots.
function networkChains(graph, breakAt = () => false) {
  const seen = new Set();
  const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const walk = (a, b) => {
    const chain = [a, b];
    seen.add(key(a, b));
    let prev = a, cur = b;
    while (graph.degree(cur) === 2 && !breakAt(cur)) {
      const next = [...graph.neighbors(cur)].find((m) => m !== prev);
      if (next === undefined || seen.has(key(cur, next))) break;
      seen.add(key(cur, next));
      chain.push(next);
      prev = cur;
      cur = next;
    }
    return chain;
  };
  const chains = [];
  for (const n of graph.nodes()) {
    if (graph.degree(n) === 2 && !breakAt(n)) continue;
    for (const m of graph.neighbors(n)) if (!seen.has(key(n, m))) chains.push(walk(n, m));
  }
  for (const [a, b] of graph.edges()) if (!seen.has(key(a, b))) chains.push(walk(a, b));
  return chains;
}

// Railway linework, in the map symbol style (a solid line with light dashes
// inside, see styles.css), piece by piece. All world-space polylines:
//   edges    [{ a, b, line }] every segment, run by run (chainEdges), with
//            the same curves as the other networks
//   exits    [{ node, line, fade }] the track carried on 0.8 past a map
//            exit, then on as far again, a stroke the pen lets fade out
//   buffers  [{ node, line }] a stop across each dead end that isn't a map exit
export function railParts(layer, curve, exits) {
  const { graph } = layer;
  const beyond = (n, [dx, dy], d) => {
    const [x, y] = layer.pos(n);
    return [x + dx * d, y + dy * d];
  };
  const edges = chainEdges(graph).map(([a, b]) => ({ a, b, line: edgeCurve(layer, curve, a, b) }));
  const exitParts = exits.map(({ node, dir }) => ({
    node,
    line: [layer.pos(node), beyond(node, dir, 0.8)],
    // (in short steps, so the pen's width and the fade follow along it)
    fade: Array.from({ length: 7 }, (_, i) => beyond(node, dir, 0.8 + (1.1 * i) / 6)),
  }));
  const exitAt = new Set(exits.map((e) => e.node));
  const buffers = [];
  for (const n of graph.nodes()) {
    if (graph.degree(n) !== 1 || exitAt.has(n)) continue;
    const [m] = graph.neighbors(n);
    const [px, py] = layer.pos(n), [qx, qy] = layer.pos(m);
    const l = Math.hypot(px - qx, py - qy) || 1;
    const nx = (-(py - qy) / l) * 0.12, ny = ((px - qx) / l) * 0.12;
    buffers.push({ node: n, line: [[px + nx, py + ny], [px - nx, py - ny]] });
  }
  return { edges, exits: exitParts, buffers };
}
