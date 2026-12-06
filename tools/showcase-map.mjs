// The showcase's map (story/showcase/map.json), made rather than rolled, so
// the village has something to grow round: a pond a little off the middle
// for a landmark, a narrow road past it out to the world, woods on one
// side and a wild meadow on the other, and open ground between them for the
// cottages. The story's spots find all of these (`water`, `meadow`).
//
//   node tools/showcase-map.mjs     writes story/showcase/map.json
//
// Change the layout below and run it again. Positions are grid dots
// (0–29 each way; the map's middle at 14.5, 14.5).

import { writeFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import { World } from '../src/core/world.js';
import { generateWorld } from '../src/terrain/generate.js';
import { easeBends } from '../src/roads/curves.js';
import { mulberry32, valueNoise2D } from '../src/core/random.js';
import { SHOWCASE } from '../src/story/showcase.js';

const LAYOUT = {
  hilliness: 0.45,  // gentle ground: the cottages go anywhere
  rockiness: 0,
  // the pond: the lowest ground within `reach` of `near`, filled up to `size` dots
  pond: { near: [13.5, 15.5], reach: 2, size: 16 },
  // the narrow road, through these points (the ends out past the edge)
  road: [[28.6, 12], [22, 12.5], [17, 12.6], [11.5, 13], [8.8, 16.5], [4.2, 24]],
  // the woods: thick inside these circles [x, y, r], thinning out at the rim
  woods: [[7, 7, 6.5], [14, 2.5, 5], [3, 14, 4], [22, 5, 4.5]],
  // a few trees on their own, by the pond and along the road
  trees: [[10, 10], [15.5, 11], [9.5, 14], [21, 15.4], [25, 20], [16, 20]],
  // the wild meadow: brush strokes [points, radius]
  meadow: [
    [[[20, 22], [23.5, 23.5], [25.5, 21]], 1.7],
    [[[15, 24.5], [18.5, 25.5], [21.5, 25]], 1.5],
    [[[24, 17.5], [25.5, 19]], 1.1],
  ],
};

const world = new World({ ...CONFIG.grid, seed: SHOWCASE.seed, name: SHOWCASE.name, hilliness: LAYOUT.hilliness, rockiness: LAYOUT.rockiness, land: 'round' });
// what the generator does without its water, woods and meadows: the land
// and its relief
generateWorld(world, { ...CONFIG, terrain: { ...CONFIG.terrain, riverChance: 0, lakes: [0, 0], treeDensity: 0, meadows: [0, 0] } });
const { grid, terrain } = world;
const elev = world.elevation;

// the pond, filled from its lowest dot outwards as water would rise
{
  const { near: [cx, cy], reach, size } = LAYOUT.pond;
  let start = -1;
  for (let i = 0; i < grid.size; i++) {
    const [x, y] = grid.xy(i);
    if (Math.hypot(x - cx, y - cy) <= reach && (start < 0 || elev(x, y) < elev(...grid.xy(start)))) start = i;
  }
  const water = new Set([start]);
  while (water.size < size) {
    let best = -1;
    for (const n of water) for (const m of grid.neighbors(n, false)) {
      if (water.has(m)) continue;
      const [x, y] = grid.xy(m);
      // lowest first, and a little rounder than the ground alone would have it
      const score = elev(x, y) + 4 * Math.hypot(x - cx, y - cy);
      if (best < 0 || score < best.score) best = { m, score };
    }
    water.add(best.m);
  }
  for (const n of water) terrain.water[n] = 1;
}

// the road, its ends drawn in to just inside the land's edge
{
  const pts = LAYOUT.road.map((p) => [...p]);
  for (const [end, next] of [[0, 1], [pts.length - 1, pts.length - 2]]) {
    const p = pts[end], q = pts[next];
    while (world.land.depth(...p) < 0.3) for (const k of [0, 1]) p[k] += (q[k] - p[k]) * 0.02;
  }
  const line = easeBends(pts, 0.7);
  const r = world.layWay('road', line, { lane: true });
  if (!r.ok) throw new Error(`The road won't go: ${r.reason}`);
}

// the woods
{
  const rng = mulberry32(SHOWCASE.seed);
  const noise = valueNoise2D(SHOWCASE.seed + 23, 4);
  const plant = (x, y) => {
    const ox = (rng() - 0.5) * 0.5, oy = (rng() - 0.5) * 0.5;
    const node = grid.nodeAt(x, y);
    if (node < 0 || terrain.isWater(node) || world.featureAt(node)) return;
    if (grid.neighbors(node).some((m) => terrain.isWater(m))) return; // (off the shore)
    if (world.land.depth(x + ox, y + oy) < 0.3 + world.land.fray(x * 2.3, y * 2.3)) return;
    if (world.wayNear?.(x, y, 0.8)) return;
    world.addFeature('tree', node, { ox, oy, variant: rng() < 0.6 ? 0 : 1, scale: 0.8 + rng() * 0.45 });
  };
  for (let i = 0; i < grid.size; i++) {
    const [x, y] = grid.xy(i);
    let thick = 0;
    for (const [wx, wy, r] of LAYOUT.woods) thick = Math.max(thick, 1 - Math.hypot(x - wx, y - wy) / r);
    if (thick > 0 && rng() < Math.min(1, thick * 2.2) * (0.55 + 0.6 * noise(x, y))) plant(x, y);
  }
  for (const [x, y] of LAYOUT.trees) plant(x, y);
}

// the meadow
for (const [pts, r] of LAYOUT.meadow) world.paintCrops(pts, r, 'meadow');

writeFileSync(new URL('../story/showcase/map.json', import.meta.url), JSON.stringify(world.toJSON()));
const wet = terrain.water.reduce((a, v) => a + (v ? 1 : 0), 0);
console.log(`story/showcase/map.json: pond ${wet} dots, ${world.features.size} trees`);
