// Villages for the postcards, built the way a player would: a road winding
// across the map, a street or two off it, cottages along them facing the
// road, a church, a pub, farms at the edge and fields behind. Each from a
// seed, so the same seed always gives the same village.
//
//   node tools/postcards/villages.mjs 11     what seed 11 builds, and what wouldn't go
import { CONFIG } from '../../src/config.js';
import { World } from '../../src/core/world.js';
import { generateWorld } from '../../src/terrain/generate.js';
import { easeBends } from '../../src/roads/curves.js';
import { mulberry32 } from '../../src/core/random.js';
import { townName } from '../../src/core/townName.js';

const HOMES = ['house', 'house', 'house', 'house', 'house-wide', 'family-house', 'vymenek', 'smallholding'];
const FARMS = ['farmstead', 'farmstead-deep', 'statek', 'stodola'];
const MIDDLE = [['church', 1.5], ['hospoda', -1.5], ['jednota', -3.5], ['well', 0], ['wayside-cross', 5]];

// opts.kinds: what kind each type is to be (data.kind), e.g. { church: 'gothic' }
export function village(seed, { kinds = {} } = {}) {
  const rng = mulberry32(seed);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const world = new World({ ...CONFIG.grid, seed, name: townName(seed), hilliness: 0.15 + rng() * 0.45, land: 'round' });
  generateWorld(world, CONFIG);
  const why = {};
  const no = (what) => { why[what] = (why[what] ?? 0) + 1; return false; };
  const [W, H] = [world.grid.width, world.grid.height];
  const [cx, cy] = [(W - 1) / 2 + (rng() - 0.5) * 2, (H - 1) / 2 + (rng() - 0.5) * 2];

  // the main road: in from one side, through the middle, out the other,
  // winding a little
  const a = rng() * Math.PI;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  const along = (t, off = 0) => [cx + dx * t - dy * off, cy + dy * t + dx * off];
  const ways = [];
  const lay = (pts, opts = {}) => {
    const line = easeBends(pts, 1);
    if (!line) return no('way: too sharp');
    const r = world.layWay('road', line, opts);
    if (!r.ok) return no(`way: ${r.reason}`);
    ways.push(pts);
    return true;
  };
  const main = [];
  // (as far as the land goes: the map is an island of paper)
  for (let t = -18; t <= 18; t += 4) {
    const p = along(t, (rng() - 0.5) * 2);
    if (world.land.depth(...p) > 0.6) main.push(p);
  }
  if (!lay(main)) lay([main[0], main.at(-1)]);
  // a street or two off it, about the middle, each from a point on the road
  const streets = 1 + Math.floor(rng() * 2.5);
  for (let s = 0; s < streets; s++) {
    const t = (s - (streets - 1) / 2) * 5 + (rng() - 0.5) * 2;
    const side = rng() < 0.5 ? -1 : 1;
    const len = 5 + rng() * 3;
    const start = nearestOn(main, along(t));
    const pts = [start];
    for (let k = 1; k <= 2; k++) {
      const [x, y] = along(t + (rng() - 0.5) * 2.5, side * (len * k) / 2);
      pts.push([x, y]);
    }
    for (let tries = 0; tries < 3 && !lay(pts, { street: rng() < 0.5 }); tries++) pts[2] = along(t, side * len * (0.8 - tries * 0.15));
  }

  const place = (type, x, y) => {
    const made = build(world, type, x, y, { seed: Math.floor(rng() * 2 ** 31), kind: kinds[type] });
    return made.id != null ? made : no(`${type}: ${made.reason}`);
  };
  // the church, the pub, the shop and the well first, by the main road near the middle
  for (const [type, t] of MIDDLE) {
    for (let k = 0; k < 10; k++) {
      const p = along(t + (rng() - 0.5) * 4, (rng() < 0.5 ? -1 : 1) * 1.8);
      if (place(type, ...nearestOn(main, p, 1.6, p))) break;
    }
  }
  // along each way a house every step or so on either side: close together
  // in the middle, thinning out, farms at the ends
  const reach = 7 + rng() * 3;
  for (const pts of ways) {
    walk(pts, 0.75, rng, ([x, y], [nx, ny]) => {
      const far = Math.hypot(x - cx, y - cy);
      if (far > reach + rng() * 2 || rng() < (far / reach) ** 2 * 0.6) return;
      for (const side of [-1, 1]) {
        if (rng() < 0.15) continue;
        place(far > reach * 0.7 && rng() < 0.35 ? pick(FARMS) : pick(HOMES), x + nx * side * 1.2, y + ny * side * 1.2);
      }
    });
  }
  // fields out past the houses, in strips along the road's way
  for (let f = 0; f < 4 + rng() * 4; f++) {
    const ang = rng() * Math.PI * 2, r = reach + 1 + rng() * 3;
    const [fx, fy] = [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    const len = 1.5 + rng() * 2.5;
    world.paintCrops([[fx - dx * len, fy - dy * len], [fx + dx * len, fy + dy * len]], 0.8 + rng() * 0.8, pick(['grain', 'potatoes', 'grain', 'meadow']));
  }
  // the village as the game will read it back (a few may still drop out there)
  const back = World.fromJSON(JSON.parse(JSON.stringify(world.toJSON())));
  back.postcard = { center: [cx, cy], ways, why };
  return back;
}

// A building put where the pointer at (x, y) would put it (by a road:
// facing it), as the player builds; or { reason } why not. Only where the
// game will find it again on reading the save back: World.fromJSON checks
// the dots under its middle, and drops what wouldn't pass there.
export function build(world, type, x, y, { seed = 1, kind = null, turn = 0 } = {}) {
  const p = world.freePlacement(type, x, y, { seed, turn });
  if (!p.check.ok) return { reason: p.check.reason };
  const made = world.placeStructureAt(type, p.x, p.y, p.angle, { seed, data: kind ? { kind } : {} });
  const fits = made && world.fitsStructure(type, made.node, made.rotation, made.id);
  if (made && !fits.ok) {
    world.removeStructure(made.id);
    return { reason: `on reading back, ${fits.reason}` };
  }
  return made ?? { reason: 'not made' };
}

// along a polyline every `step` or so: f(point, normal)
function walk(pts, step, rng, f) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const seg = Math.hypot(x1 - x0, y1 - y0);
    for (let u = 0; u < seg; u += step * (0.8 + rng() * 0.4)) {
      f([x0 + ((x1 - x0) * u) / seg, y0 + ((y1 - y0) * u) / seg], [-(y1 - y0) / seg, (x1 - x0) / seg]);
    }
  }
}

// the point of a polyline nearest p; with `off`, that far off it towards `toward`
function nearestOn(pts, p, off = 0, toward = null) {
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const [vx, vy] = [x1 - x0, y1 - y0];
    const t = Math.max(0, Math.min(1, ((p[0] - x0) * vx + (p[1] - y0) * vy) / (vx * vx + vy * vy)));
    const q = [x0 + vx * t, y0 + vy * t];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!best || d < best.d) best = { q, d };
  }
  if (!off || !toward) return best.q;
  const [ux, uy] = [toward[0] - best.q[0], toward[1] - best.q[1]];
  const l = Math.hypot(ux, uy) || 1;
  return [best.q[0] + (ux / l) * off, best.q[1] + (uy / l) * off];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const w = village(Number(process.argv[2] ?? 1));
  const n = {};
  for (const s of w.structures.values()) n[s.type] = (n[s.type] ?? 0) + 1;
  console.log(w.name, n, w.postcard.ways.length, 'ways', w.postcard.why);
}
