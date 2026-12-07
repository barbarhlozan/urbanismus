// When a way can't be laid quite as it was drawn (tools/network.js), the
// nearest one that can, rather than nothing:
//
//   followBends(line, radius)  the line as a cart would drive along it:
//       it steers after the drawn line a little ahead, and turns no
//       tighter than `radius` – a zigzag too tight for the kind comes out a
//       gentler wave through its middle, a U-turn too narrow swings out
//       wider and comes back. From the first point to the last (or as near
//       it as the turn lets it come); null if the line is too short.
//   departures(drawn, laid, tol)  where the laid line leaves the drawn one
//       by more than `tol`: the point of each stretch furthest off (on the
//       laid line), the furthest first – to mark there why.
//   clearStretch(line, bad, { margin, least })  the part of `line` to lay
//       when the places `bad` (points on or near it) can't be built on:
//       the stretch from the start up to the first of them, or, if that's
//       too short, the longest clear one. { from, to } as distances along
//       it, or null.

import { measurePolyline, pointAt } from './geometry.js';
import { resample } from './curves.js';

const STEP = 0.04; // how far the cart goes in one step
const EASE = 1.04; // the radius driven a little wider than the kind needs, so the laid line keeps it

export function followBends(line, radius) {
  const there = drive(line, radius);
  if (!there) return null;
  const end = line.at(-1), r = radius * EASE;
  const { pts, heads, nearest } = there;
  if (Math.hypot(pts.at(-1)[0] - end[0], pts.at(-1)[1] - end[1]) < 1e-6) return finish(pts);
  // to meet the end: from the last point it can be reached from – a turn
  // towards it, then straight on – going back as far as it takes; else it
  // ends where it came nearest
  for (let k = pts.length - 1; k > 0; k--) {
    const on = turnThenStraight(pts[k], heads[k], end, r);
    if (on) return finish([...pts.slice(0, k + 1), ...on]);
  }
  return finish(pts.slice(0, nearest + 1));
}

// The drawn line driven from its first point: { pts, heads (the heading
// at each), nearest (the point nearest the end) }. It ends on the last
// point in one gentle arc if it can; else it stops before it would circle.
function drive(line, radius) {
  const poly = measurePolyline(line);
  const total = poly.total, end = line.at(-1);
  if (total < 1e-6) return null;
  const r = radius * EASE, turn = STEP / r;
  // how far ahead it looks: about its turn, so it cuts no more than a turn would
  const ahead = Math.min(Math.max(radius * 0.9, 0.25), Math.max(total / 3, 0.1));
  let pos = [...line[0]], s = 0;
  const first = pointAt(poly, Math.min(ahead, total));
  let heading = Math.atan2(first[1] - pos[1], first[0] - pos[0]);
  const pts = [[...pos]], heads = [heading];
  // where along the drawn line it's got to: the nearest point a little
  // ahead of where it was (never across a U-turn to the other leg)
  const progress = () => {
    let best = Infinity, at = s;
    for (let d = s; d <= Math.min(total, s + 2 * ahead + STEP); d += STEP / 2) {
      const [x, y] = pointAt(poly, d), dd = Math.hypot(x - pos[0], y - pos[1]);
      if (dd < best) [best, at] = [dd, d];
    }
    s = Math.max(s, at);
  };
  const budget = Math.ceil((total * 2.5 + 4 * Math.PI * r) / STEP);
  let nearestD = Infinity, nearest = 0;
  for (let k = 0; k < budget; k++) {
    progress();
    const toEnd = Math.hypot(end[0] - pos[0], end[1] - pos[1]);
    if (total - s < ahead || (toEnd < ahead && total - s < 3 * ahead)) {
      // nearly there: on to the end in one gentle arc, if one no tighter
      // than the turn reaches it
      const off = wrap(Math.atan2(end[1] - pos[1], end[0] - pos[0]) - heading);
      if (toEnd < STEP || (Math.abs(off) < Math.PI / 4 && (Math.abs(off) < 1e-6 || toEnd / (2 * Math.sin(Math.abs(off))) >= r))) {
        if (toEnd >= STEP) for (const p of arcTo(pos, heading, end)) { pts.push(p); heads.push(heading + 2 * off); }
        pts[pts.length - 1] = [...end];
        return { pts, heads, nearest: pts.length - 1 };
      }
      if (toEnd < nearestD) [nearestD, nearest] = [toEnd, pts.length - 1];
      // (going away from it, or it lies inside the turn: it would only
      // circle round it)
      const side = Math.sign(off), c = [pos[0] - Math.sin(heading) * r * side, pos[1] + Math.cos(heading) * r * side];
      if (toEnd > nearestD + STEP * 3 || Math.hypot(end[0] - c[0], end[1] - c[1]) < r) break;
    }
    const target = total - s < ahead ? end : pointAt(poly, s + ahead);
    const want = wrap(Math.atan2(target[1] - pos[1], target[0] - pos[0]) - heading);
    heading += Math.max(-turn, Math.min(turn, want));
    pos = [pos[0] + Math.cos(heading) * STEP, pos[1] + Math.sin(heading) * STEP];
    pts.push([...pos]);
    heads.push(heading);
  }
  return { pts, heads, nearest };
}

// From p heading h to q: the turn of radius r towards it until it points
// at it, then straight – or null if q lies inside that turn.
function turnThenStraight(p, h, q, r) {
  const off = wrap(Math.atan2(q[1] - p[1], q[0] - p[0]) - h);
  if (Math.abs(off) < 1e-6) return [[...q]];
  const side = Math.sign(off);
  const c = [p[0] - Math.sin(h) * r * side, p[1] + Math.cos(h) * r * side];
  const dc = Math.hypot(q[0] - c[0], q[1] - c[1]);
  if (dc <= r * 1.001) return null;
  // the point on the turn where the line to q leaves it as a tangent
  const toQ = Math.atan2(q[1] - c[1], q[0] - c[0]), spread = Math.acos(r / dc);
  const a0 = Math.atan2(p[1] - c[1], p[0] - c[0]), a1 = toQ - side * spread;
  let sweep = a1 - a0;
  while (side > 0 && sweep < 0) sweep += 2 * Math.PI;
  while (side < 0 && sweep > 0) sweep -= 2 * Math.PI;
  if (Math.abs(sweep) > Math.PI) return null; // (round more than a half turn: not the way to go)
  const n = Math.max(1, Math.ceil((Math.abs(sweep) * r) / STEP)), out = [];
  for (let k = 1; k <= n; k++) out.push([c[0] + r * Math.cos(a0 + (sweep * k) / n), c[1] + r * Math.sin(a0 + (sweep * k) / n)]);
  out.push([...q]);
  return out;
}

// The circular arc from p, heading `h`, to q (tangent to h at p).
function arcTo(p, h, q) {
  const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy);
  const off = wrap(Math.atan2(dy, dx) - h);
  if (Math.abs(off) < 1e-6) return [[...q]];
  const R = d / (2 * Math.sin(Math.abs(off))), side = Math.sign(off);
  const c = [p[0] - Math.sin(h) * R * side, p[1] + Math.cos(h) * R * side];
  const a0 = Math.atan2(p[1] - c[1], p[0] - c[0]), sweep = 2 * off;
  const n = Math.max(2, Math.ceil((Math.abs(sweep) * R) / STEP));
  const out = [];
  for (let k = 1; k <= n; k++) out.push([c[0] + R * Math.cos(a0 + (sweep * k) / n), c[1] + R * Math.sin(a0 + (sweep * k) / n)]);
  out[out.length - 1] = [...q];
  return out;
}

function finish(pts) {
  return pts.length < 2 ? null : resample(pts, 0.1);
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function departures(drawn, laid, tol) {
  const out = [];
  let run = null;
  for (const p of drawn) {
    let best = Infinity, at = null;
    for (const q of laid) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < best) [best, at] = [d, q];
    }
    if (best > tol) {
      if (!run || best > run.off) run = { off: best, at };
    } else if (run) {
      out.push(run);
      run = null;
    }
  }
  if (run) out.push(run);
  return out.sort((a, b) => b.off - a.off).map((r) => r.at);
}

export function clearStretch(line, bad, { margin = 0.5, least = 0.6 } = {}) {
  const poly = measurePolyline(line);
  const total = poly.total;
  // each bad place as a distance along the line (its nearest point)
  const along = bad.map(([x, y]) => {
    let best = Infinity, at = 0;
    for (let i = 0; i < line.length; i++) {
      const d = Math.hypot(line[i][0] - x, line[i][1] - y);
      if (d < best) [best, at] = [d, poly.cum[i]];
    }
    return at;
  }).sort((a, b) => a - b);
  const gaps = [];
  let from = 0;
  for (const s of along) {
    gaps.push({ from, to: s - margin });
    from = Math.max(from, s + margin);
  }
  gaps.push({ from, to: total });
  const ok = gaps.filter((g) => g.to - g.from >= least);
  if (!ok.length) return null;
  // the stretch it was drawn from, if there's enough of it; else the longest
  if (ok[0].from === 0) return ok[0];
  return ok.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
}
