// The sheet's cards one by one: for each, the village it is of, anything
// built for it, where the photo is taken from and when. Each a PNG into
// press/postcards/shots/ (shots-a6/ for $CARD=a6), named by the card's id,
// and shots.json: which village it is of.
//
//   node tools/postcards/motifs.mjs [id …]      only those cards, or all
//   (the numbered candidates: 01 … 36; DRY=1 only says what each village has)
//
// Here (Linux, as root) Chrome wants a wrapper with --no-sandbox: $CHROME.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../perf/chrome.mjs';
import { World } from '../../src/core/world.js';
import { village, hamlet, lone, build } from './villages.mjs';
import { open, photo, top, standOnRoad, standAround, W, H, DPR } from './camera.mjs';
import { SHOTS } from './card.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'press/postcards', SHOTS);

// the cottages: the one with the most homes round it, from its road (`opts`: how far, standOnRoad's)
const cottages = (opts) => (world) => {
  const homes = [...world.structures.values()].filter((s) => s.type !== 'church');
  const near = (s) => homes.filter((o) => Math.hypot(...world.centerOf(o).map((v, k) => v - world.centerOf(s)[k])) < 2.5).length;
  const s = homes.reduce((a, b) => (near(b) > near(a) ? b : a));
  return standOnRoad(world, world.centerOf(s), opts);
};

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

// the church from out in the fields, `d` steps off, the village before it
// (from in front of it: a building's front looks along (sin a, -cos a),
// World.freePlacement)
const churchAfar = (d) => (world) => {
  const s = [...world.structures.values()].find((o) => o.type === 'church');
  return standAround(world, world.centerOf(s), { d, toward: Math.atan2(-Math.cos(s.angle), Math.sin(s.angle)) });
};

// the houses from out in the fields, `d` steps off, the middle of the
// biggest cluster in the middle of the picture
const cottagesAfar = (d) => (world) => standAround(world, cluster(world), { d });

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
                // nothing standing in the way: the trees between cut down
        for (const f of [...world.features.values()]) {
          const [px, py] = world.grid.xy(f.node), [vx, vy] = [fx - sx, fy - sy];
          const u = ((px - sx) * vx + (py - sy) * vy) / (vx * vx + vy * vy);
          if (u > 0 && u < 1.15 && Math.abs((px - sx) * vy - (py - sy) * vx) / Math.hypot(vx, vy) < 2.2) world.removeFeature(f.id);
        }
        return { x: sx, y: sy, yaw: Math.atan2(fy - sy, fx - sx), at: [fx, fy], eye: 0.25 };
      }
    }
    return null;
  };
}

// nothing standing between (x0, y0) and (x1, y1): the trees within
// `width` of the line cut down
function clearView(world, [x0, y0], [x1, y1], width = 1.6) {
  const [vx, vy] = [x1 - x0, y1 - y0], l2 = vx * vx + vy * vy;
  for (const f of [...world.features.values()]) {
    const [px, py] = world.grid.xy(f.node);
    const u = ((px - x0) * vx + (py - y0) * vy) / l2;
    if (u > 0 && u < 1.1 && Math.abs((px - x0) * vy - (py - y0) * vx) / Math.sqrt(l2) < width) world.removeFeature(f.id);
  }
}

// the middle of the biggest cluster of houses
function cluster(world) {
  const homes = [...world.structures.values()].filter((s) => s.type !== 'church').map((s) => world.centerOf(s));
  const near = ([x, y]) => homes.filter(([u, v]) => Math.hypot(u - x, v - y) < 3).length;
  const [hx, hy] = homes.reduce((a, b) => (near(b) > near(a) ? b : a));
  const round = homes.filter(([u, v]) => Math.hypot(u - hx, v - hy) < 3);
  return [round.reduce((a, p) => a + p[0], 0) / round.length, round.reduce((a, p) => a + p[1], 0) / round.length];
}

// a building of `type` from in front of it, `d` steps off
const front = (type, d) => (world) => {
  const s = [...world.structures.values()].find((o) => o.type === type);
  if (!s) return null;
  const [cx, cy] = world.centerOf(s);
  const shot = standAround(world, [cx, cy], { d, toward: Math.atan2(-Math.cos(s.angle), Math.sin(s.angle)), spread: 0.7 });
  if (shot) clearView(world, [shot.x, shot.y], [cx, cy], 1.2);
  return shot && { ...shot, at: [cx, cy] };
};

// the house by the pond from across the water, its reflection under it
const pondHouse = (world) => {
  const { pond } = world.postcard;
  const s = pond?.house != null && world.structures.get(pond.house);
  if (!s) return null;
  const [hx, hy] = world.centerOf(s), [px, py] = pond.at;
  const [ux, uy] = [px - hx, py - hy].map((v, _, a) => v / Math.hypot(...a));
  for (const r of [0.9, 1.5, 2.1, 2.7].map((k) => (pond.r ?? 2.3) + k)) {
    const [x, y] = [px + ux * r, py + uy * r];
    const n = world.grid.nodeAt(Math.round(x), Math.round(y));
    if (n < 0 || world.terrain.isWater(n) || world.land.depth(x, y) < 0.6) continue;
    clearView(world, [x, y], [hx, hy], 1.4);
    return { x, y, yaw: Math.atan2(hy - y, hx - x), at: [hx, hy] };
  }
  return null;
};

// the village from up the slope across from it, `d` steps off
const fromAbove = (d) => (world) => standAround(world, cluster(world), { d, high: 1 });

// houses over a meadow: from `d` steps off, the meadow sown between
const meadow = (d) => (world) => {
  const mid = cluster(world);
  const shot = standAround(world, mid, { d });
  if (!shot) return null;
  const [ux, uy] = [Math.cos(shot.yaw), Math.sin(shot.yaw)];
  world.paintCrops([[shot.x + ux * 0.6, shot.y + uy * 0.6], [shot.x + ux * (d - 2.2), shot.y + uy * (d - 2.2)]], 2.2, 'meadow');
  clearView(world, [shot.x, shot.y], mid, 2);
  return shot;
};

// the map from above, over the houses (or what `of` names)
const above = (of = null) => (world) => {
  const s = of && [...world.structures.values()].find((o) => o.type === of);
  return { center: s ? world.centerOf(s) : cluster(world) };
};

// each: its id, the village (`hamlet` or `village`, its seed and
// options), where it's taken from (shot), and when; `fov` a lens of its
// own (degrees), `eye` how high the eye is (grid units; a person's 0.12)
export const CARDS = [
  { id: 'chalupy', make: hamlet, seed: 51, shot: cottagesAfar(7), fov: 38, eye: 0.3, hour: 16 },
  { id: 'kostel', make: hamlet, seed: 33, opts: { church: 'onion' }, shot: churchAfar(8), fov: 36, eye: 0.35, hour: 10 },
  { id: 'statek', make: hamlet, seed: 85, shot: farm('four-sided'), hour: 15 },
];

// The candidates to pick the sheet's 12 from, numbered: churches from in
// front (at Třebenice's distance, then farther, more of the village),
// chapels and crosses, houses by a pond, over a meadow, behind a field,
// the houses as they stand, and the map from above as in the game.
const H_ = [0.3, 0.6, 1, 1.45]; // flat … steep
// (seeds moved on, by card: the first gave a village too small)
const SKIP = { 15: 2, 24: 2 };
const BATCH = [
  ...['onion', 'bulb', 'stone', 'gothic', 'twin'].map((k, i) => ({ what: `kostel ${k} zepředu`, opts: { church: k, hilliness: H_[i % 4] }, shot: front('church', 6.5), fov: 34, eye: 0.3, hour: 10 + i })),
  ...['onion', 'stone', 'bulb'].map((k, i) => ({ what: `kostel ${k} z dálky`, opts: { church: k, size: 9, hilliness: H_[(i + 2) % 4] }, shot: front('church', 11), fov: 30, eye: 0.5, hour: 15 - i })),
  ...['green', 'niche', 'belfry', 'gable'].map((k, i) => ({ what: `kaplička ${k}`, opts: { shrine: ['chapel', k], hilliness: H_[(i + 1) % 4] }, shot: front('chapel', 3.6), fov: 40, eye: 0.15, hour: 9 + i * 2 })),
  ...[0, 1].map((i) => ({ what: 'křížek u cesty', opts: { shrine: ['wayside-cross', null], hilliness: H_[i * 2] }, shot: front('wayside-cross', 2.6), fov: 40, eye: 0.12, hour: 17 - i * 6 })),
  ...[0, 1, 2, 3].map((i) => ({ what: 'dům u rybníka', opts: { pond: true, hilliness: H_[i] }, shot: pondHouse, eye: 0.15, hour: 10 + i * 2 })),
  ...[0, 1, 2, 3].map((i) => ({ what: 'louka a domy', opts: { hilliness: H_[(i + 3) % 4] }, shot: meadow(6 + i), fov: 38, eye: 0.25, hour: 11 + i })),
  ...['four-sided', 'three-sided', 'walled'].map((k, i) => ({ what: `statek ${k} za polem`, opts: { hilliness: H_[i] }, shot: farm(k), hour: 14 + i })),
  ...[0, 1, 2].map((i) => ({ what: 'chalupy', opts: { hilliness: H_[i + 1] }, shot: cottagesAfar(6), fov: 38, eye: 0.3, hour: 9 + i * 3 })),
  ...[0, 1].map((i) => ({ what: 'vesnice z dálky', opts: { size: 10, church: i ? 'stone' : null, hilliness: H_[i * 3] }, shot: cottagesAfar(11), fov: 32, eye: 0.6, hour: 12 + i * 4 })),
  ...[
    { what: 'shora zblízka, ptáci', zoom: 2.8, birds: true },
    { what: 'shora, lidé a ptáci', zoom: 2, birds: true },
    { what: 'shora, kostel', zoom: 2.4, of: 'church', opts: { church: 'onion' } },
    { what: 'shora, kopce', zoom: 1.7, opts: { hilliness: 1.45 } },
    { what: 'shora, rybník', zoom: 2.2, opts: { pond: true } },
    { what: 'shora, kaplička', zoom: 2.6, of: 'chapel', opts: { shrine: ['chapel', 'belfry'] } },
  ].map((t) => ({ what: t.what, opts: t.opts ?? {}, top: { zoom: t.zoom, birds: t.birds }, shot: above(t.of), hour: 10 })),
].map((c, i) => ({ id: String(i + 1).padStart(2, '0'), make: hamlet, seed: 300 + i * 7 + (SKIP[i + 1] ?? 0), ...c }));
CARDS.push(...BATCH);

// The second lot, all a little from above (the eye up, the horizon
// higher in the picture): houses by the map's own lakes over the water,
// hamlets in the hills and mountains from the slope across, churches as
// 02 and 07 were, and lake and mountains from above. (Seeds whose lake is
// the bigger, whose valley holds the more houses.)
const UP = { eye: 0.5, horizon: 0.52 };
const BATCH2 = [
  ...[[506, 0.5], [519, 0.8], [525, 1.1], [517, 0.6], [531, 0.7], [535, 0.9]].map(([seed, h], i) => ({ what: 'dům u jezera', seed, opts: { lake: true, hilliness: h }, shot: pondHouse, fov: 38, ...UP, eye: 0.35 + (i % 3) * 0.15, hour: 9 + i * 1.5 })),
  ...[[630, 2.2], [625, 2.2], [612, 2.2], [626, 2.2], [605, 1.8], [607, 1.8], [636, 1.8], [609, 1.8]].map(([seed, h], i) => ({ what: `osada v ${h > 2 ? 'horách' : 'kopcích'}`, seed, opts: { valley: true, hilliness: h, size: 6 }, shot: fromAbove(7 + (i % 3)), fov: 40, eye: 0.6 + (i % 2) * 0.3, horizon: 0.45, hour: 10 + (i % 4) * 1.5 })),
  ...[['stone', 1.45], ['onion', 1.2], ['bulb', 1.6], ['gothic', 1]].map(([k, h], i) => ({ what: `kostel ${k} v kopcích z dálky`, seed: 700 + i + (i === 2 ? 10 : 0), opts: { church: k, size: 9, hilliness: h, valley: h > 1.4 }, shot: front('church', 10 + i % 2), fov: 32, eye: 0.8, horizon: 0.5, hour: 10 + i * 2 })),
  ...[['bulb', 0.6], ['onion', 1]].map(([k, h], i) => ({ what: `kostel ${k} zepředu, výš`, seed: 720 + i, opts: { church: k, hilliness: h }, shot: front('church', 7), fov: 34, ...UP, hour: 11 + i * 3 })),
  { what: 'shora, jezero', seed: 522, opts: { lake: true }, top: { zoom: 2.2 }, shot: (w) => ({ center: w.postcard.pond.at.map((v, k) => (v + w.postcard.center[k]) / 2) }), hour: 11 },
  { what: 'shora, hory', seed: 630, opts: { valley: true, hilliness: 2.2, size: 6 }, top: { zoom: 1.8, birds: true }, shot: above(), hour: 11 },
].map((c, i) => ({ id: String(37 + i), make: hamlet, ...c }));
CARDS.push(...BATCH2);

// The third lot, after what was liked (02 07 19 22 23 37 38 41 43 56,
// cards.json): one cottage alone in a meadow from far off, one on a
// lake's shore, more houses by a lake, more hamlets in the mountains, more
// churches from in front a little from above.
const alone = (d) => (world) => standAround(world, world.postcard.center, { d });
const BATCH3 = [
  ...[[801, 0.4, 7], [802, 0.9, 8], [803, 1.3, 6.5], [804, 0.6, 9], [805, 1.7, 7.5], [806, 0.3, 6]].map(([seed, h, d], i) => ({ what: 'chaloupka na louce', make: lone, seed, opts: { hilliness: h, house: [['house', 'farmstead'], ['vymenek', 'gable'], ['house', 'street'], ['house-wide', 'longhouse'], ['smallholding', null], ['house', 'farm']][i] }, shot: alone(d), fov: 30, eye: 0.35 + (i % 3) * 0.1, horizon: 0.55, hour: 9 + i * 1.5 })),
  ...[[519, 0.8], [535, 0.6], [506, 1.1]].map(([seed, h], i) => ({ what: 'chaloupka u jezera', make: lone, seed, opts: { lake: true, hilliness: h }, shot: pondHouse, fov: 32, eye: 0.4, horizon: 0.52, hour: 10 + i * 2 })),
  ...[[522, 0.7], [523, 1], [528, 0.5], [533, 0.9]].map(([seed, h], i) => ({ what: 'domy u jezera', seed, opts: { lake: true, hilliness: h }, shot: pondHouse, fov: 38, ...UP, eye: 0.35 + (i % 2) * 0.15, hour: 9 + i * 2 })),
  ...[621, 609, 636].map((seed, i) => ({ what: 'osada v horách', seed, opts: { valley: true, hilliness: 2.2, size: 6 }, shot: fromAbove(7 + i * 0.5), fov: 40, eye: 0.6, horizon: 0.45, hour: 10 + i * 2 })),
  ...[['onion', 1.2], ['twin', 0.8], ['bulb', 1.4]].map(([k, h], i) => ({ what: `kostel ${k} zepředu, výš`, seed: 730 + i, opts: { church: k, hilliness: h }, shot: front('church', 7), fov: 34, ...UP, hour: 10 + i * 2 })),
].map((c, i) => ({ id: String(59 + i), make: hamlet, ...c }));
CARDS.push(...BATCH3);

// The fourth lot: the houses each turned a little off true (askew), the
// map from above most of all, where in rows they looked laid out by rule.
const BATCH4 = [
  ...[
    { what: 'shora zblízka, ptáci', zoom: 2.8, birds: true },
    { what: 'shora, lidé a ptáci', zoom: 2.2, birds: true, opts: { size: 9 } },
    { what: 'shora, kostel', zoom: 2.4, of: 'church', opts: { church: 'onion' } },
    { what: 'shora, kostel a ptáci', zoom: 2.6, of: 'church', birds: true, opts: { church: 'bulb' } },
    { what: 'shora, kaplička', zoom: 2.6, of: 'chapel', opts: { shrine: ['chapel', 'belfry'] } },
    { what: 'shora, jezero', zoom: 2.2, lake: true, seed: 519, opts: { lake: true } },
    { what: 'shora, kopce', zoom: 2, opts: { hilliness: 1.2 } },
    { what: 'shora, hory', zoom: 2, seed: 625, opts: { valley: true, hilliness: 2.2, size: 6 } },
  ].map((t, i) => ({ what: t.what, seed: t.seed ?? 900 + i, opts: { ...t.opts, askew: true }, top: { zoom: t.zoom, birds: t.birds }, shot: t.lake ? (w) => ({ center: w.postcard.pond.at.map((v, k) => (v + w.postcard.center[k]) / 2) }) : above(t.of), hour: 10 + (i % 3) })),
  ...[0.4, 1].map((h, i) => ({ what: 'louka a domy, nakřivo', seed: 920 + i, opts: { hilliness: h, askew: true }, shot: meadow(7 + i), fov: 38, eye: 0.4, horizon: 0.55, hour: 11 + i * 3 })),
  { what: 'osada v horách, nakřivo', seed: 630, opts: { valley: true, hilliness: 2.2, size: 6, askew: true }, shot: fromAbove(7), fov: 40, eye: 0.6, horizon: 0.45, hour: 13 },
  { what: 'u jezera, nakřivo', seed: 506, opts: { lake: true, hilliness: 0.5, askew: true }, shot: pondHouse, fov: 38, ...UP, eye: 0.35, hour: 10 },
].map((c, i) => ({ id: String(78 + i), make: hamlet, ...c }));
CARDS.push(...BATCH4);

// The last lot: mostly from above, as 78 and 81 (liked), the lane now in
// long easy bends and footpaths off it, the houses askew; a few photos of
// the same from a little above.
const SOFT = { askew: true, gentle: true, paths: true };
const BATCH5 = [
  ...[
    { what: 'shora zblízka, pěšiny', zoom: 2.8, birds: true },
    { what: 'shora zblízka, pěšiny', zoom: 2.7 },
    { what: 'shora, pěšiny a ptáci', zoom: 2.4, birds: true },
    { what: 'shora, pěšiny', zoom: 2.4, opts: { hilliness: 1 } },
    { what: 'shora, kostel', zoom: 2.6, of: 'church', birds: true, opts: { church: 'onion' } },
    { what: 'shora, kostel', zoom: 2.6, of: 'church', opts: { church: 'twin' } },
    { what: 'shora, kostel', zoom: 2.5, of: 'church', opts: { church: 'stone', hilliness: 0.9 } },
    { what: 'shora, kaplička', zoom: 2.8, of: 'chapel', opts: { shrine: ['chapel', 'green'] } },
    { what: 'shora, kaplička', zoom: 2.8, of: 'chapel', birds: true, opts: { shrine: ['chapel', 'belfry'] } },
    { what: 'shora, křížek', zoom: 2.8, of: 'wayside-cross', opts: { shrine: ['wayside-cross', null] } },
    { what: 'shora, kopce', zoom: 2.3, opts: { hilliness: 1.4 } },
    { what: 'shora, hory', zoom: 2.3, seed: 630, opts: { valley: true, hilliness: 2.2, size: 6 } },
  ].map((t, i) => ({ what: t.what, seed: t.seed ?? 940 + i, opts: { ...t.opts, ...SOFT }, top: { zoom: t.zoom, birds: t.birds }, shot: above(t.of), hour: 9.5 + (i % 4) })),
  ...[0.5, 1, 0.3].map((h, i) => ({ what: 'louka, pěšiny, výš', seed: 960 + i, opts: { hilliness: h, ...SOFT }, shot: meadow(7 + i), fov: 38, eye: 0.6, horizon: 0.5, hour: 10 + i * 2 })),
  { what: 'kostel zepředu, pěšiny', seed: 965, opts: { church: 'onion', hilliness: 1, ...SOFT }, shot: front('church', 7), fov: 34, ...UP, hour: 15 },
].map((c, i) => ({ id: String(90 + i), make: hamlet, ...c }));
CARDS.push(...BATCH5);

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const index = existsSync(join(OUT, 'shots.json')) ? JSON.parse(readFileSync(join(OUT, 'shots.json'), 'utf8')) : {};
const b = await launch({ port: 9354, width: W, height: H, dpr: DPR });
try {
  for (const card of CARDS.filter((c) => !only.length || only.includes(c.id))) {
    let world = (card.make ?? village)(card.seed, card.opts);
    if (!world) { console.log(card.id, 'no village'); continue; }
    if (process.env.DRY) { console.log(card.id, card.what ?? '', world.name, world.structures.size); continue; }
    const shot = card.shot(world);
    if (!shot) { console.log(card.id, 'no place to take it from'); continue; }
    // (what the shot built, as the game will read it back)
    const { postcard } = world;
    world = World.fromJSON(JSON.parse(JSON.stringify(world.toJSON())));
    world.postcard = postcard;
    await open(b, world);
    let png;
    if (card.top) {
      // the town going about its day a while first, its people out; birds over it
      await b.evaluate(`(() => { cmd.day(${card.hour}); cmd.time(1); return true; })()`);
      await new Promise((r) => setTimeout(r, 6000));
      if (card.top.birds) await b.evaluate(`(() => { cmd.spawn('birds', 3); return true; })()`);
      await new Promise((r) => setTimeout(r, 2500));
      png = await top(b, { center: shot.center, zoom: card.top.zoom, hour: card.hour });
    } else {
      // (with its own lens, `fov`: framed as it is, not round what's aimed at)
      png = await photo(b, { ...shot, ...(card.fov ? { at: undefined, fov: card.fov } : {}), ...(card.eye ? { eye: card.eye } : {}) }, { hour: card.hour, weather: card.weather, ...(card.horizon ? { horizon: card.horizon } : {}) });
    }
    writeFileSync(join(OUT, `${card.id}.png`), Buffer.from(png, 'base64'));
    index[card.id] = { seed: card.seed, name: world.name, kind: card.top ? 'top' : 'photo', what: card.what };
    writeFileSync(join(OUT, 'shots.json'), JSON.stringify(index, null, 2));
    console.log(card.id, world.name);
  }
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  b.close();
  process.exit();
}
