// The sheet's cards one by one: for each, the village it is of, anything
// built for it, where the photo is taken from and when. Each a PNG into
// press/postcards/shots/ (shots-a6/ for $CARD=a6), named by the card's id,
// and shots.json: which village it is of.
//
//   node tools/postcards/motifs.mjs [id …]      only those cards, or all
//
// Here (Linux, as root) Chrome wants a wrapper with --no-sandbox: $CHROME.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../perf/chrome.mjs';
import { World } from '../../src/core/world.js';
import { village, build } from './villages.mjs';
import { open, photo, standOnRoad, W, H, DPR } from './camera.mjs';
import { SHOTS } from './card.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'press/postcards', SHOTS);

// the cottages: the one with the most homes round it, from its road
function cottages(world) {
  const homes = [...world.structures.values()].filter((s) => ['house', 'house-wide', 'vymenek', 'smallholding', 'family-house'].includes(s.type));
  const near = (s) => homes.filter((o) => Math.hypot(...world.centerOf(o).map((v, k) => v - world.centerOf(s)[k])) < 2.5).length;
  const s = homes.reduce((a, b) => (near(b) > near(a) ? b : a));
  return standOnRoad(world, world.centerOf(s), { d: 3, dmax: 5 });
}

// the church, from its road; `houses` more of them put up just behind it
// to either side as seen from there (farther out they'd be out of the frame)
const church = (opts, houses = 0) => (world) => {
  const s = [...world.structures.values()].find((o) => o.type === 'church');
  const [cx, cy] = world.centerOf(s);
  const shot = standOnRoad(world, [cx, cy], opts);
  if (!shot) return null;
  const [fx, fy] = [Math.cos(shot.yaw), Math.sin(shot.yaw)];
  const spots = [];
  for (const side of [1, -1]) for (const [across, ahead] of [[1.6, -1.6], [2.4, -2.6], [1.2, -3.2], [2.8, -1]]) spots.push([cx - fy * side * across - fx * ahead, cy + fx * side * across - fy * ahead]);
  for (let k = 0, made = 0; k < spots.length && made < houses; k++) {
    if (build(world, k % 3 ? 'house' : 'vymenek', ...spots[k], { seed: 50 + k }).id != null) made++;
  }
  return shot;
};

// A farm out at the end of the village, by the main road, and a field
// across the road from it: the photo from the far side of the field.
function farm(kind) {
  return (world) => {
    const [cx, cy] = world.postcard.center;
    const main = world.postcard.ways[0];
    // down the road, the farther end first, from 7 steps out of the middle
    const ends = [main.at(-1), main[0]].sort((a, b) => Math.hypot(b[0] - cx, b[1] - cy) - Math.hypot(a[0] - cx, a[1] - cy));
    for (const end of ends) {
      const [ux, uy] = [end[0] - cx, end[1] - cy].map((v, _, a) => v / Math.hypot(...a));
      for (let t = 7; t < 12; t += 0.5) for (const side of [1, -1]) {
        const [rx, ry] = [cx + ux * t, cy + uy * t];
        const [nx, ny] = [-uy * side, ux * side];
        const made = build(world, 'statek', rx + nx * 2.2, ry + ny * 2.2, { seed: 7, kind });
        if (made.id == null) continue;
        const [fx, fy] = world.centerOf(made);
        // across the road from it, out in the field
        const [sx, sy] = [rx - nx * 4.5, ry - ny * 4.5];
        if (world.land.depth(sx, sy) < 0.5) { world.removeStructure(made.id); continue; }
        world.paintCrops([[rx - nx * 1.6 - ux * 2.5, ry - ny * 1.6 - uy * 2.5], [rx - nx * 1.6 + ux * 2.5, ry - ny * 1.6 + uy * 2.5]], 1.4, 'grain');
                return { x: sx, y: sy, yaw: Math.atan2(fy - sy, fx - sx), at: [fx, fy], eye: 0.25 };
      }
    }
    return null;
  };
}

export const CARDS = [
  { id: 'chalupy', seed: 93, shot: cottages, hour: 16 },
  { id: 'kostelik', seed: 23, kinds: { church: 'gothic' }, shot: church({ d: 3.5, dmax: 5 }, 3), fov: 48, hour: 10 },
  { id: 'statek', seed: 85, shot: farm('four-sided'), hour: 15 },
];

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const index = existsSync(join(OUT, 'shots.json')) ? JSON.parse(readFileSync(join(OUT, 'shots.json'), 'utf8')) : {};
const b = await launch({ port: 9354, width: W, height: H, dpr: DPR });
try {
  for (const card of CARDS.filter((c) => !only.length || only.includes(c.id))) {
    let world = village(card.seed, { kinds: card.kinds });
    const shot = card.shot(world);
    if (!shot) { console.log(card.id, 'no place to take it from'); continue; }
    // (what the shot built, as the game will read it back)
    const { postcard } = world;
    world = World.fromJSON(JSON.parse(JSON.stringify(world.toJSON())));
    world.postcard = postcard;
    await open(b, world);
    // (with its own lens, `fov`: framed as it is, not round what's aimed at)
    const png = await photo(b, card.fov ? { ...shot, at: undefined, fov: card.fov } : shot, { hour: card.hour, weather: card.weather });
    writeFileSync(join(OUT, `${card.id}.png`), Buffer.from(png, 'base64'));
    index[card.id] = { seed: card.seed, name: world.name, kind: 'photo' };
    writeFileSync(join(OUT, 'shots.json'), JSON.stringify(index, null, 2));
    console.log(card.id, world.name);
  }
} finally {
  b.close();
  process.exit(0);
}
