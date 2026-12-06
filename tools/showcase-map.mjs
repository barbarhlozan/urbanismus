// The showcase's map (story/showcase/map.json), made rather than rolled, so
// the village has something to grow round: a pond off to one side for a
// landmark, a narrow road winding in to it from the map's edge, woods to
// the north and wild meadows, and open ground between them for the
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
  hilliness: 0.3,   // gentle ground: the cottages go anywhere
  rockiness: 0,
  // the pond: the dots within an oval [x, y, rx, ry] round its middle
  pond: [8.5, 17, 2.4, 2.1],
  // the narrow road in from the map's edge, winding, through these points
  // to its end by the pond (the first out past the edge)
  road: [[27, 23], [23.5, 21.2], [21, 21.8], [18.2, 20.2], [15.8, 20.6], [13.4, 19.1], [11.6, 19.4]],
  // the woods: thick inside these circles [x, y, r], thinning out at the rim
  woods: [[7, 7, 6.5], [14, 2.5, 5], [3, 14, 4], [22, 5, 4.5]],
  // a few trees on their own, by the pond and along the road
  trees: [[11.5, 15], [5.5, 19.5], [7, 14], [20, 18.5], [24.5, 19], [16, 23]],
  // the wild meadow: brush strokes [points, radius]
  meadow: [
    [[[19, 11], [22.5, 12.5], [25, 11.5]], 1.7],
    [[[21, 15], [24.5, 15.5]], 1.3],
    [[[13, 25], [16, 26]], 1.2],
  ],
};

const world = new World({ ...CONFIG.grid, seed: SHOWCASE.seed, name: SHOWCASE.name, hilliness: LAYOUT.hilliness, rockiness: LAYOUT.rockiness, land: 'round' });
// what the generator does without its water, woods and meadows: the land
// and its relief
generateWorld(world, { ...CONFIG, terrain: { ...CONFIG.terrain, riverChance: 0, lakes: [0, 0], treeDensity: 0, meadows: [0, 0] } });
const { grid, terrain } = world;

// the pond
{
  const [cx, cy, rx, ry] = LAYOUT.pond;
  for (let i = 0; i < grid.size; i++) {
    const [x, y] = grid.xy(i);
    if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) terrain.water[i] = 1;
  }
}

// the road, its first end drawn in to just inside the land's edge
{
  const pts = LAYOUT.road.map((p) => [...p]);
  while (world.land.depth(...pts[0]) < 0.3) for (const k of [0, 1]) pts[0][k] += (pts[1][k] - pts[0][k]) * 0.02;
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
