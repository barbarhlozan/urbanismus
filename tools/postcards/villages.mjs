// Villages for the postcards, built the way a player would, each from a
// seed, so the same seed always gives the same village. Two sorts:
//   village()  a road winding across the map, a street or two off it,
//              cottages along them facing the road, a church, a pub,
//              farms at the edge and fields behind;
//   hamlet()   mostly houses, of every sort the game has, along a narrow
//              lane winding through, a few off it by footpaths or none,
//              trees in their gardens and fields round about.
//
//   node tools/postcards/villages.mjs 11 [hamlet]     what seed 11 builds, and what wouldn't go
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

// every sort of house the game has, as [type, kind]: hamlet() goes through
// them all before it builds any twice
const HOUSES = [
  ['house', 'street'], ['house', 'farmstead'], ['house', 'farm'],
  ['house-wide', 'twin'], ['house-wide', 'longhouse'], ['house-wide', 'barn'], ['house-wide', 'field'],
  ['vymenek', 'gable'], ['vymenek', 'eaves'], ['smallholding', null], ['farmstead', null],
  ['farmstead-deep', null], ['stodola', null], ['family-house', 'cube'],
];

// opts.church: the kind of church it has (none without); opts.size: how
// far out from its middle its houses go; opts.hilliness: the ground's
// (as New map's: flat 0.3 … mountains 2.5); opts.shrine: [type, kind] of
// a chapel or a wayside cross by the lane; opts.pond: a pond dug beside
// the lane, a house on its shore (world.postcard.pond: its middle, the house);
// opts.lake: the village by the biggest of the map's own lakes instead, a
// house on its shore the same; opts.valley: its middle where the ground is
// flattest (in the mountains the only place houses will stand)
// opts.askew: each house turned a little off true (by the lane a little,
// out on the grass as it pleases), as a village grown over the years stands
// opts.gentle: the lane winding in long easy bends, never a sharp one;
// opts.paths: footpaths off it, to every house off the lane and out across
// the fields, each with a bend of its own
export function hamlet(seed, { church = null, size = 8, hilliness = null, shrine = null, pond = false, lake = false, valley = false, askew = false, gentle = false, paths = false } = {}) {
  const rng = mulberry32(seed);
  const hills = 0.15 + rng() * 0.4;
  const world = new World({ ...CONFIG.grid, seed, name: townName(seed), hilliness: hilliness ?? hills, land: 'round' });
  // (no river: the lane couldn't cross it, there being no bridge for it)
  generateWorld(world, { ...CONFIG, terrain: { ...CONFIG.terrain, riverChance: 0, ...(lake ? { lakes: [2, 3], lakeSize: [25, 60] } : {}) } });
  const why = {};
  const no = (what) => { why[what] = (why[what] ?? 0) + 1; return null; };
  let [cx, cy] = [(world.grid.width - 1) / 2 + (rng() - 0.5) * 2, (world.grid.height - 1) / 2 + (rng() - 0.5) * 2];
  if (valley) [cx, cy] = flattest(world, [cx, cy]);
  // the lake: the biggest, the village's middle off its shore towards the map's
  let lakeAt = null, lakeR = 0;
  if (lake) {
    const big = biggestLake(world);
    if (big) {
      lakeAt = big.at; lakeR = Math.sqrt(big.size / Math.PI);
      const [ux, uy] = [cx - lakeAt[0], cy - lakeAt[1]].map((v, _, a) => v / (Math.hypot(...a) || 1));
      [cx, cy] = [lakeAt[0] + ux * (lakeR + 3.5), lakeAt[1] + uy * (lakeR + 3.5)];
    }
  }
  const ways = [];
  const lay = (kind, pts, opts = {}) => {
    const line = easeBends(pts, kind === 'path' ? (gentle ? 0.8 : 0.3) : gentle ? 3 : 1) ?? (gentle ? easeBends(pts, kind === 'path' ? 0.4 : 1.6) : null);
    if (!line) return no('way: too sharp');
    const r = world.layWay(kind, line, opts);
    if (!r.ok) return no(`way: ${r.reason}`);
    ways.push(pts);
    return true;
  };
  // the lane, winding through
  const a = rng() * Math.PI;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  const along = (t, off = 0) => [cx + dx * t - dy * off, cy + dy * t + dx * off];
  // the pond: dug off to one side of the middle, the trees on it gone
  let pondAt = lakeAt, pondR = lakeR + 0.4;
  if (pond && !lake) {
    pondR = 2.3;
    const side = rng() < 0.5 ? -1 : 1;
    pondAt = along((rng() - 0.5) * 3, side * 4.2);
    const [px, py, rx, ry] = [...pondAt, 2.3, 1.7];
    for (let i = 0; i < world.grid.size; i++) {
      const [x, y] = world.grid.xy(i);
      if (((x - px) / rx) ** 2 + ((y - py) / ry) ** 2 > 1) continue;
      world.terrain.water[i] = 1;
      world.clearFeaturesAt(i);
    }
  }
  // (round the ponds: each bend the first of a few that keeps it and the
  // stretch to it off the water)
  const wet = (x, y) => {
    for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = world.grid.nodeAt(Math.round(x + ox), Math.round(y + oy));
      if (n >= 0 && world.terrain.isWater(n)) return true;
    }
    return false;
  };
  const dry = (p, q) => Array.from({ length: 9 }, (_, k) => k / 8).every((u) => !wet(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u));
  const lane = [];
  const phase = rng() * 6.3, swing = 1 + rng() * 1.5;
  for (let t = -14; t <= 14; t += gentle ? 4.5 : 3.5) {
    const offs = gentle ? [0, 1, -1, 2, -2, 3, -3].map((o) => o + swing * Math.sin(t * 0.22 + phase)) : [0, 1.5, -1.5, 3, -3, 4.5, -4.5].map((o) => o + (rng() - 0.5) * 2);
    for (const off of offs) {
      const p = along(t, off);
      if (world.land.depth(...p) > 0.6 && !wet(...p) && (!lane.length || dry(lane.at(-1), p))) { lane.push(p); break; }
    }
  }
  if (lane.length > 1 && !lay('road', lane, { lane: true })) lay('road', [lane[0], lane.at(-1)], { lane: true });
  // a path bending its own way from p to q
  const footpath = (p, q) => {
    const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const bow = (rng() - 0.5) * l * 0.35;
    const m = [mx - ((q[1] - p[1]) / l) * bow, my + ((q[0] - p[0]) / l) * bow];
    return dry(p, m) && dry(m, q) && world.land.depth(...q) > 0.8 && lay('path', [p, m, q]);
  };
  // out across the fields, from the lane a little off the middle
  if (paths && lane.length > 1) {
    for (let k = 0; k < 3; k++) {
      const t = (rng() - 0.5) * size, side = rng() < 0.5 ? -1 : 1;
      const from = nearestOn(lane, along(t));
      footpath(from, along(t + (rng() - 0.5) * 6, side * (7 + rng() * 4)));
    }
  }

  let next = Math.floor(rng() * HOUSES.length);
  const house = (x, y, opts = {}) => {
    const [type, kind] = HOUSES[next % HOUSES.length];
    const tilt = askew ? (rng() - 0.5) * (opts.turn != null ? 1.4 : 0.5) : 0;
    const made = build(world, type, x, y, { seed: Math.floor(rng() * 2 ** 31), kind, twist: tilt, ...opts });
    if (made.id == null) return no(`${type}: ${made.reason}`);
    next++;
    return made;
  };
  // the church by the lane near the middle
  if (church) {
    for (let k = 0; k < 12; k++) {
      const [x, y] = along((rng() - 0.5) * 4, (rng() < 0.5 ? -1 : 1) * 1.8);
      if (build(world, 'church', x, y, { seed: 11 + k, kind: church }).id != null) break;
    }
  }
  // the chapel or the cross by the lane, a little off the middle
  if (shrine) {
    for (let k = 0; k < 12; k++) {
      const [x, y] = along(2 + (rng() - 0.5) * 5, (rng() < 0.5 ? -1 : 1) * 1.2);
      if (build(world, shrine[0], x, y, { seed: 21 + k, kind: shrine[1] }).id != null) break;
    }
  }
  // the house by the pond, on the shore nearest the lane
  let pondHouse = null;
  if (pondAt) {
    const [ux, uy] = [cx - pondAt[0], cy - pondAt[1]].map((v, _, a) => v / Math.hypot(...a));
    for (let k = 0; k < 10 && !pondHouse; k++) {
      const r = pondR + 0.3 + k * 0.25, turn = (k % 3) - 1;
      const [x, y] = [pondAt[0] + ux * r - uy * turn, pondAt[1] + uy * r + ux * turn];
      const made = house(x, y);
      if (made) pondHouse = made.id;
    }
  }
  // houses along the lane, a little apart, thinning out from the middle
  walk(lane, 1.05, rng, ([x, y], [nx, ny]) => {
    const far = Math.hypot(x - cx, y - cy);
    if (far > size + rng() * 2 || rng() < (far / size) ** 2 * 0.5) return;
    for (const side of [-1, 1]) if (rng() > 0.2) house(x + nx * side * 1.3, y + ny * side * 1.3);
  });
  // a few off the lane, up a footpath or across the grass, turned as they please
  for (let c = 0; c < 3; c++) {
    const t = (rng() - 0.5) * size * 1.4, side = rng() < 0.5 ? -1 : 1;
    const [x, y] = along(t, side * (3.6 + rng() * 1.5));
    if (lane.length > 1 && (paths || rng() < 0.6)) (paths ? footpath : (p, q) => lay('path', [p, q]))(nearestOn(lane, [x, y]), [x, y]);
    for (let k = 0; k < 2; k++) house(x + (rng() - 0.5) * 2, y + (rng() - 0.5) * 2, { turn: Math.floor(rng() * 4) });
  }
  // trees in the gardens
  const homes = [...world.structures.values()];
  for (let k = 0; k < homes.length * 1.5; k++) {
    const [hx, hy] = world.centerOf(homes[Math.floor(rng() * homes.length)]);
    const ang = rng() * Math.PI * 2, r = 1 + rng() * 0.8;
    const node = world.grid.nodeAt(Math.round(hx + Math.cos(ang) * r), Math.round(hy + Math.sin(ang) * r));
    if (node < 0 || world.terrain.isWater(node) || world.featureAt(node) || world.structureAt(node) != null) continue;
    if (world.wayNear?.(...world.grid.xy(node), 0.6)) continue;
    world.addFeature('tree', node, { ox: (rng() - 0.5) * 0.5, oy: (rng() - 0.5) * 0.5, variant: rng() < 0.6 ? 0 : 1, scale: 0.7 + rng() * 0.4 });
  }
  // fields round about, in strips along the lane's way
  for (let f = 0; f < 5 + rng() * 4; f++) {
    const ang = rng() * Math.PI * 2, r = size + 1.5 + rng() * 3;
    const [fx, fy] = [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    const len = 1.5 + rng() * 2.5;
    world.paintCrops([[fx - dx * len, fy - dy * len], [fx + dx * len, fy + dy * len]], 0.8 + rng() * 0.8, ['grain', 'potatoes', 'grain', 'meadow'][Math.floor(rng() * 4)]);
  }
  const back = World.fromJSON(JSON.parse(JSON.stringify(world.toJSON())));
  back.postcard = { center: [cx, cy], ways, why, pond: pondAt && { at: pondAt, r: pondR, house: pondHouse } };
  return back;
}

// One cottage alone out in a meadow, a tree or two by it and a footpath
// off across the grass; opts.lake: on the shore of the map's biggest lake
// (world.postcard.pond as hamlet's); opts.house: its [type, kind]
export function lone(seed, { hilliness = 0.5, lake = false, house = null } = {}) {
  const rng = mulberry32(seed);
  const world = new World({ ...CONFIG.grid, seed, name: townName(seed), hilliness, land: 'round' });
  generateWorld(world, { ...CONFIG, terrain: { ...CONFIG.terrain, riverChance: 0, ...(lake ? { lakes: [2, 3], lakeSize: [25, 60] } : {}) } });
  let [cx, cy] = flattest(world, [(world.grid.width - 1) / 2, (world.grid.height - 1) / 2]);
  let pond = null;
  const [type, kind] = house ?? HOUSES[Math.floor(rng() * HOUSES.length)];
  let made = null;
  if (lake) {
    const big = biggestLake(world);
    if (!big) return null;
    const r = Math.sqrt(big.size / Math.PI);
    const [ux, uy] = [cx - big.at[0], cy - big.at[1]].map((v, _, a) => v / (Math.hypot(...a) || 1));
    for (let k = 0; k < 12 && !made?.id; k++) {
      const t = (k % 3 - 1) * 0.5, rr = r + 0.8 + Math.floor(k / 3) * 0.3;
      const [vx, vy] = [ux * Math.cos(t) - uy * Math.sin(t), uy * Math.cos(t) + ux * Math.sin(t)];
      made = build(world, type, big.at[0] + vx * rr, big.at[1] + vy * rr, { seed, kind });
    }
    pond = { at: big.at, r: r + 0.4, house: made?.id };
  } else {
    for (let k = 0; k < 9 && !made?.id; k++) made = build(world, type, cx + (k % 3 - 1), cy + (Math.floor(k / 3) - 1), { seed, kind, turn: Math.floor(rng() * 4) });
  }
  if (made?.id == null) return null;
  [cx, cy] = world.centerOf(made);
  // the meadow round it, the wood off it, a tree or two in the garden
  for (const f of [...world.features.values()]) {
    const [x, y] = world.grid.xy(f.node);
    if (Math.hypot(x - cx, y - cy) < 7) world.removeFeature(f.id);
  }
  for (let k = 0; k < 2 + rng() * 2; k++) {
    const a = rng() * Math.PI * 2, r = 1.1 + rng() * 0.6;
    const node = world.grid.nodeAt(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r));
    if (node < 0 || world.terrain.isWater(node) || world.featureAt(node) || world.structureAt(node) != null) continue;
    world.addFeature('tree', node, { ox: (rng() - 0.5) * 0.4, oy: (rng() - 0.5) * 0.4, variant: rng() < 0.6 ? 0 : 1, scale: 0.8 + rng() * 0.3 });
  }
  const a = rng() * Math.PI * 2;
  world.paintCrops([[cx + Math.cos(a) * 1.5, cy + Math.sin(a) * 1.5], [cx + Math.cos(a) * 6, cy + Math.sin(a) * 6]], 3, 'meadow');
  const back = World.fromJSON(JSON.parse(JSON.stringify(world.toJSON())));
  back.postcard = { center: [cx, cy], ways: [], why: {}, pond };
  return back;
}

// where the ground is flattest round about, within 9 of `near`: for a
// village in the mountains
function flattest(world, [nx, ny]) {
  const e = world.elevation;
  const rough = (x, y) => {
    let s = 0;
    for (let a = 0; a < 8; a++) for (const r of [1.5, 3, 4.5]) s += Math.abs(e(x + Math.cos(a * 0.785) * r, y + Math.sin(a * 0.785) * r) - e(x, y)) / r;
    return s;
  };
  let best = [nx, ny], low = Infinity;
  for (let x = nx - 9; x <= nx + 9; x += 1) for (let y = ny - 9; y <= ny + 9; y += 1) {
    if (world.land.depth(x, y) < 7) continue;
    const r = rough(x, y);
    if (r < low) { low = r; best = [x, y]; }
  }
  return best;
}

// the map's biggest lake: { at (its middle), size (dots) }, or null
function biggestLake(world) {
  const { grid, terrain } = world;
  const seen = new Uint8Array(grid.size);
  let best = null;
  for (let i = 0; i < grid.size; i++) {
    if (seen[i] || terrain.water[i] !== 1) continue;
    const patch = [i]; seen[i] = 1;
    for (let k = 0; k < patch.length; k++) {
      const [x, y] = grid.xy(patch[k]);
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = grid.nodeAt(x + ox, y + oy);
        if (n >= 0 && !seen[n] && terrain.water[n] === 1) { seen[n] = 1; patch.push(n); }
      }
    }
    if (!best || patch.length > best.length) best = patch;
  }
  if (!best) return null;
  const pts = best.map((n) => grid.xy(n));
  return { at: [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length], size: best.length };
}

// A building put where the pointer at (x, y) would put it (by a road:
// facing it), as the player builds; or { reason } why not. Only where the
// game will find it again on reading the save back: World.fromJSON checks
// the dots under its middle, and drops what wouldn't pass there.
export function build(world, type, x, y, { seed = 1, kind = null, turn = 0, twist = 0 } = {}) {
  const p = world.freePlacement(type, x, y, { seed, turn, twist });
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
  const w = (process.argv[3] === 'hamlet' ? hamlet : village)(Number(process.argv[2] ?? 1));
  const n = {};
  for (const s of w.structures.values()) n[s.type] = (n[s.type] ?? 0) + 1;
  console.log(w.name, n, w.postcard.ways.length, 'ways', w.postcard.why);
}
