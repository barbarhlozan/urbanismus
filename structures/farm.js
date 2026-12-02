// Farms: a 1×1 smallholding, and three kinds 3×2. The village side of the era: an old
// courtyard farm (statek), the collective farm (JZD) with its long
// cowsheds, silage towers and tractors, and the big state farm (státní
// statek) with steel silos, a grain drier and a machine station. Tagged 'farm' – homes send workers here, trucks come and go.
//
// Local area covers x from about -0.4 to 2.4 and y from -0.4 to 1.4 (three
// dots wide, two deep), front on -y.

import { door, stack, heap, tree, tractor, haystack, tank, transformer, hoops, kindOf, wooden, woodpile, fence, chimney, overgrow } from './kit.js';
import { fate, FENCE_DECAY } from '../src/render/decay.js';
import { LOOK } from '../src/render/painter.js';
import { steps, wallX, wallY, gate } from './courts.js';
import { farmstead as farmhouseOfHouse, longHouse as farmLongHouse, barn } from './residential.js';

const FRONT = [0, -1, 0];

// On uneven ground each range of a farm stands at the ground under it
// (Painter.stand: the highest there), so the farm steps down a slope: a
// rectangle's corners, or a point (a tree).
function on(g, x0, y0, x1 = x0, y1 = y0) {
  g.stand([[x0, y0], [x1, y1]]);
}

// A yard wall from (x0, y0) to (x1, y1), h high, stepping down a slope in
// pieces as the courts' walls do (structures/courts.js).
function wall(g, x0, y0, x1, y1, h) {
  const alongX = x1 - x0 >= y1 - y0;
  const [a, b] = alongX ? [x0, x1] : [y0, y1];
  const rect = (u0, u1) => (alongX ? [[u0, y0], [u1, y1]] : [[x0, u0], [x1, u1]]);
  for (const p of steps(g, a, b, rect)) {
    g.level = p.level;
    const [[px0, py0], [px1, py1]] = rect(p[0], p[1]);
    g.box(px0, py0, 0, px1 - px0, py1 - py0, h);
  }
}

// Long cowshed (kravín) along y, with a ventilation lantern on the ridge
// and a row of small windows.
function cowshed(g, x, y, w, d, h = 0.14) {
  const r = w * 0.3;
  g.gableY(x, y, 0, w, d, h, r);
  g.windows(x, y, w, d, 0, h, h, 0.1, { skip: ['front', 'back'], w: 0.5, h: 0.4 });
  g.gableY(x + w * 0.4, y + d * 0.1, h + r * 0.6, w * 0.2, d * 0.8, 0.03, 0.03);
  door(g, x + w / 2, y, w * 0.3, h * 0.8);
}

// Silage tower: a concrete cylinder hooped every few metres, a domed cap.
function silageTower(g, x, y, r, h) {
  g.lathe(x, y, 0, [[r, 0], [r, h], [r * 1.04, h + 0.01], [r * 0.75, h + r * 0.45], [0, h + r * 0.75]], 24, { smooth: true, rings: [1], hatch: [3] });
  hoops(g, x, y, r, [0.12, 0.24, 0.36, 0.48].filter((z) => z < h - 0.05));
}

// Steel silo (the 70s blue kind): tall and slim, ribbed, a cone on top.
function steelSilo(g, x, y, r, h) {
  g.lathe(x, y, 0, [[r, 0], [r, h], [r * 0.35, h + r * 0.6], [0, h + r * 0.7]], 24, { smooth: true, rings: [1] });
  hoops(g, x, y, r, [0.15, 0.3, 0.45, 0.6, 0.75].filter((z) => z < h - 0.05));
}

// Open hay barn: a roof on posts, hay under it.
function hayBarn(g, x, y, w, d, h) {
  on(g, x, y, x + w, y + d);
  g.detailed(1, () => {
    g.solid(x + w / 2, y + d / 2, h / 2);
    for (const [px, py] of [[x, y], [x + w, y], [x + w, y + d], [x, y + d]]) g.line([[px, py, 0], [px, py, h]]);
  });
  g.box(x + 0.03, y + 0.03, 0, w - 0.06, d - 0.06, h * 0.6);
  g.roofed(x - 0.02, y - 0.02, h, w + 0.04, d + 0.04, 0.005, { h: 0.07 });
}

// A field strip beside the farm: furrows along y from x0 to x1.
function field(g, x0, x1, y0, y1, step = 0.07) {
  g.groundPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { lod: 1 });
  for (let x = x0 + step; x < x1 - step / 2; x += step) g.groundLine([[x, y0 + 0.03], [x, y1 - 0.03]], { dash: '3 2', lod: 2 });
}

// A window on the front (-y) wall: an ink block (LOOK.ink) or an outline,
// (cx, z) its bottom middle.
function frontWindow(g, cx, y, z, w, h) {
  g.line([[cx - w / 2, y, z], [cx + w / 2, y, z], [cx + w / 2, y, z + h], [cx - w / 2, y, z + h], [cx - w / 2, y, z]],
    { facing: FRONT, cls: LOOK.ink ? 'ink' : undefined });
}

// The farmhouse of the statek, its gable to the street as at Holašovice
// (the small farmstead in structures/residential.js, a size up): a steep
// roof, a trim along the gable's edge, windows in the gable, quoins on the
// corners, a plinth; its door opens into the yard.
function farmhouse(g, x, y, w, d, h, r) {
  const x1 = x + w, cx = x + w / 2, line = (pts) => g.line(pts, { facing: FRONT });
  on(g, x, y, x1, y + d);
  g.gableY(x, y, 0, w, d, h, r);
  g.windows(x, y, w, d, 0, h, h, 0.1, { h: 0.42, skip: ['front', 'right'] });
  for (const k of [-1, 0, 1]) frontWindow(g, cx + k * w * 0.27, y, h * 0.3, 0.045, 0.07);
  line([[x, y, 0.025], [x1, y, 0.025]]);
  for (let z = 0.04; z < h - 0.01; z += 0.03) {
    line([[x, y, z], [x + 0.025, y, z]]);
    line([[x1 - 0.025, y, z], [x1, y, z]]);
  }
  line([[x + 0.025, y, h + 0.014], [cx, y, h + r - 0.04], [x1 - 0.025, y, h + 0.014]]);
  for (const k of [-1, 1]) frontWindow(g, cx + k * w * 0.2, y, h + 0.04, 0.035, 0.05);
  frontWindow(g, cx, y, h + r * 0.5, 0.03, 0.045);
  // the door from the yard, near the front
  const yd = y + 0.16;
  g.line([[x1, yd - 0.03, 0], [x1, yd - 0.03, 0.12], [x1, yd + 0.03, 0.12], [x1, yd + 0.03, 0]], { facing: [1, 0, 0], round: LOOK.round.windows });
}

// The farmhouse of a four-sided statek (Central Bohemia, the Haná): long,
// its eaves to the street and half-hipped, a row of windows to the street,
// quoins and a plinth; its door is in the yard.
function longFarmhouse(g, x, y, w, d, h, r) {
  const x1 = x + w, line = (pts) => g.line(pts, { facing: FRONT });
  on(g, x, y, x1, y + d);
  g.roofed(x, y, 0, w, d, h, { h: r, hip: [0.07, 0] });
  g.windows(x, y, w, d, 0, h, h, 0.11, { h: 0.42, skip: ['front', 'right', 'back'] });
  for (let k = 0; k < 5; k++) frontWindow(g, x + w * (k + 0.5) / 5, y, h * 0.3, 0.045, 0.07);
  line([[x, y, 0.025], [x1, y, 0.025]]);
  for (let z = 0.04; z < h - 0.01; z += 0.03) line([[x, y, z], [x + 0.025, y, z]]);
}

// The gateway (brána) between the house and the side range: a wall raised
// over a wide arch with the gates in it, and the small door (branka) beside.
function gateway(g, x0, x1, y, h) {
  const line = (pts) => g.line(pts, { facing: FRONT });
  on(g, x0, y, x1, y + 0.06);
  g.cellars = false; // (no cellar under an arch)
  g.box(x0, y, 0, x1 - x0, 0.06, h);
  const gw = (x1 - x0) * 0.55, gm = x0 + gw / 2 + 0.03, spring = h * 0.55, arch = [];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (1 - i / 8);
    arch.push([gm + Math.cos(a) * gw / 2, y, spring + Math.sin(a) * gw * 0.4]);
  }
  line([[gm - gw / 2, y, 0], ...arch, [gm + gw / 2, y, 0]]);
  line([[gm, y, 0], [gm, y, spring + gw * 0.4]]);
  const bx = (gm + gw / 2 + x1) / 2;
  line([[bx - 0.025, y, 0], [bx - 0.025, y, 0.09], [bx + 0.025, y, 0.09], [bx + 0.025, y, 0]]);
  line([[x0, y, h - 0.02], [x1, y, h - 0.02]]); // the coping
  g.cellars = true;
}

function barnDoor(g, x, y, w, h) {
  g.line([[x, y, 0], [x, y, h], [x + w, y, h], [x + w, y, 0]], { facing: FRONT });
  g.detailed(2, () => g.line([[x, y, 0], [x + w, y, h]], { facing: FRONT }));
}

// ----- The statek and the stodola (drawn as the reviewed houses are) -----

// A boundary of the statek's yard along x (on the line y, from xa to xb) or
// along y (at x, from ya to yb): a stone wall as the courts' (courts.js), or
// a plank fence (plaňkový plot), boards close side by side on two rails.
function boundaryX(g, planks, xa, xb, y) {
  if (xb - xa < 0.005) return;
  if (!planks) return wallX(g, xa, xb, y);
  for (const p of steps(g, xa, xb, (u0, u1) => [[u0, y], [u1, y + 0.012]])) {
    g.level = p.level;
    for (const [u0, u1, h] of plankRuns(g, p[0], p[1], y)) {
      g.box(u0, y, 0, u1 - u0, 0.012, h);
      g.detailed(1, () => {
        for (let x = u0 + 0.02; x < u1 - 0.005; x += 0.02) g.line([[x, y, 0.006], [x, y, h - 0.005]], { facing: FRONT });
      });
    }
  }
}

function boundaryY(g, planks, x, ya, yb) {
  if (yb - ya < 0.005) return;
  if (!planks) return wallY(g, x, ya, yb, 1);
  for (const p of steps(g, ya, yb, (u0, u1) => [[x - 0.012, u0], [x, u1]])) {
    g.level = p.level;
    for (const [u0, u1, h] of plankRuns(g, p[0], p[1], x)) {
      g.box(x - 0.012, u0, 0, 0.012, u1 - u0, h);
      g.detailed(1, () => {
        for (let y = u0 + 0.02; y < u1 - 0.005; y += 0.02) g.line([[x, y, 0.006], [x, y, h - 0.005]], { facing: [1, 0, 0] });
      });
    }
  }
}

// A plank fence from u0 to u1 along its line (at `w` across it) as the
// stretches standing, [u0, u1, height]…: the whole of it, or on a farm let
// go (render/decay.js) with stretches gone and some broken off low.
const PLANK_H = 0.075, STRETCH = 0.06;
function plankRuns(g, u0, u1, w) {
  if (!g.decay) return [[u0, u1, PLANK_H]];
  const out = [], n = Math.max(1, Math.round((u1 - u0) / STRETCH)), d = (u1 - u0) / n;
  for (let i = 0; i < n; i++) {
    const a = u0 + i * d, f = fate(g.seed, a, w, 0, 36);
    if (f < FENCE_DECAY.planks[g.decay]) continue;
    const h = fate(g.seed, a, w, 0, 37) < FENCE_DECAY.low[g.decay] ? PLANK_H * (0.35 + 0.35 * f) : PLANK_H;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - a) < 1e-9 && last[2] === h) last[1] = a + d;
    else out.push([a, a + d, h]);
  }
  return out;
}

// A statek (2×2): a courtyard farm as in the South Bohemian villages. At
// the street corner the farmhouse with its gable to the street (the same
// house as the village house's farmstead, residential.js), the stables
// behind it in one line, lower; the barn, its doors to the yard; the front
// closed by a wall or a plank fence with the vrata and the branka in it.
// One farm, its copies a little different (seeded):
//   the barn  across the whole back, meeting the stables; across the back
//             but apart from them, a way through to the garden behind; or
//             down the far side, the back closed by a wall
//   the yard  a stone wall round it or a plank fence; a kůlna against the
//             side, or against the back; a big tree, two fruit trees, or a
//             tree and a bed dug in rows
//   the roofs their paint, a half-hip on the barn or not, the stables a
//             step lower, and the gate further along
// Local x and y from about -0.4 to 1.4, front -y.
function statekYard(g) {
  const paint = g.paint, F = -0.32, B = 1.28, xr = 1.3; // the street front, the back, the far side
  const layout = g.pick(['back', 'back', 'apart', 'side']), planks = g.chance(0.35);
  // the farmhouse, its door to the yard (+x)
  on(g, -0.28, F, 0.04, F + 0.48);
  farmhouseOfHouse(g, -0.12, F, 1);
  const house = g.body;
  // the stables behind it, a step lower, small windows to the yard
  g.paint = g.chance(0.6) ? paint : g.int(0, 11);
  const sx0 = house.x0 + 0.01, sx1 = house.x1 - 0.01, sy0 = house.y1;
  const sy1 = layout === 'back' ? 0.86 : layout === 'apart' ? g.range(0.8, 1.0) : B;
  const sh = g.range(0.11, 0.13);
  on(g, sx0, sy0, sx1, sy1);
  g.roofed(sx0, sy0, 0, sx1 - sx0, sy1 - sy0, sh, { h: g.range(0.14, 0.17), ridge: 'y' });
  g.windows(sx0, sy0, sx1 - sx0, sy1 - sy0, 0, sh, sh, 0.11, { skip: ['front', 'back', 'left'], w: 0.3, h: 0.32 });
  const yd = sy0 + Math.min(0.4, (sy1 - sy0) * g.range(0.3, 0.45));
  g.line([[sx1, yd - 0.022, 0], [sx1, yd - 0.022, 0.085], [sx1, yd + 0.022, 0.085], [sx1, yd + 0.022, 0]], { facing: [1, 0, 0], round: LOOK.round.windows });
  // the barn, its doors to the yard
  g.paint = g.int(0, 11);
  const bh = g.range(0.15, 0.17), br = g.range(0.19, 0.22), hip = g.chance(0.4) ? { hip: 0.07 } : {};
  let side = F; // where the side wall ends at the back
  if (layout === 'side') {
    // down the far side, its ridge along y, the doors on its yard side
    const bw = 0.38, x0 = xr - bw, y0 = g.range(0.0, 0.2), dy = g.range(y0 + 0.3, B - 0.3), dw = 0.18, dh = 0.14;
    on(g, x0, y0, xr, B);
    g.roofed(x0, y0, 0, bw, B - y0, bh, { h: br, ridge: 'y', ...hip });
    const line = (pts) => g.line(pts, { facing: [-1, 0, 0] });
    line([[x0, dy - dw / 2, 0], [x0, dy - dw / 2, dh], [x0, dy + dw / 2, dh], [x0, dy + dw / 2, 0]]);
    line([[x0, dy, 0], [x0, dy, dh]]);
    g.detailed(1, () => {
      for (let y = y0 + 0.04; y < B - 0.02; y += 0.04) if (Math.abs(y - dy) > dw / 2 + 0.01) line([[x0, y, 0.01], [x0, y, bh - 0.01]]);
    });
    g.paint = paint;
    boundaryY(g, planks, xr, F, y0);
    boundaryX(g, planks, sx1, x0, B - 0.012); // the back, between the stables and the barn
    on(g, 0.35, B - 0.12, 0.75, B - 0.01);
    wooden(g, () => g.roofed(0.35, B - 0.13, 0, 0.4, 0.11, 0.08, { h: 0.04 }));
  } else {
    // across the back: from the stables' corner, or apart from them
    const bx0 = layout === 'back' ? house.x0 - 0.02 : sx1 + g.range(0.12, 0.2), by = 0.9, bd = B - 0.9;
    on(g, bx0, by, xr, B);
    barn(g, bx0, xr, by, bd, bh, br, [(bx0 + xr) / 2 + g.range(-0.12, 0.12)], hip);
    g.paint = paint;
    side = by;
    boundaryY(g, planks, xr, F, by);
    if (g.chance(0.6)) {
      on(g, xr - 0.14, 0.25, xr - 0.03, 0.67);
      wooden(g, () => g.roofed(xr - 0.14, 0.25, 0, 0.11, 0.42, 0.08, { h: 0.04, ridge: 'y' }));
    }
  }
  // the front with the vrata and the branka
  const reach = layout === 'side' ? xr - 0.38 : xr;
  const ga = g.range(0.3, Math.min(0.55, reach - 0.6)), gw = 0.22, ba = ga + gw + g.range(0.12, 0.25);
  const front = (xa, xb) => (planks ? boundaryX(g, true, xa, xb, F) : wallX(g, xa, xb, F));
  front(house.x1, ga);
  gate(g, ga, ga + gw, F, 0.11);
  front(ga + gw, ba);
  gate(g, ba, ba + 0.06, F, 0.1);
  front(ba + 0.06, xr);
  // the yard: a big tree, two fruit trees, or a tree and a bed in rows
  const yx = (sx1 + reach) / 2, yy = (F + (layout === 'side' ? B : side)) / 2;
  const yard = g.pick(['tree', 'fruit', 'bed']);
  if (yard === 'fruit') {
    for (const [x, y] of [[yx - 0.18, yy - 0.05], [yx + 0.12, yy + 0.12]]) {
      on(g, x, y);
      tree(g, x, y, 0.8, 'spreading');
    }
  } else {
    const tx = yx + g.range(-0.1, 0.1), ty = yy + g.range(-0.1, 0.05);
    on(g, tx, ty);
    tree(g, tx, ty, yard === 'tree' ? 1.1 : 0.9, 'spreading');
    if (yard === 'bed') {
      const x0 = sx1 + 0.08, x1 = x0 + 0.26, y1 = (layout === 'side' ? B : side) - 0.08, y0 = y1 - 0.3;
      g.groundPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { lod: 1 });
      for (let x = x0 + 0.05; x < x1 - 0.025; x += 0.05) g.groundLine([[x, y0 + 0.025], [x, y1 - 0.025]], { dash: '3 2', lod: 2 });
    }
  }
  if (yard !== 'bed') {
    on(g, sx1 + 0.05, sy0 + 0.45);
    woodpile(g, sx1 + 0.05, sy0 + 0.45, false);
  }
  // let go (render/decay.js): weeds up all over the yard, the way in from
  // the gate trodden clear
  if (g.decay) {
    const back = (layout === 'side' ? B : side) - 0.04;
    overgrow(g, [sx1 + 0.04, F + 0.05, reach - 0.04, back], (x, y) => Math.abs(x - (ga + gw / 2)) > gw / 2 || y > F + 0.35);
  }
}

export const statek = {
  id: 'statek',
  name: 'Statek',
  blurb: 'A courtyard farm',
  category: 'farming',
  tags: ['farm'],
  code: 'F',
  access: 'any', // a footpath will do
  footprint: [[0, 0], [1, 0], [0, 1], [1, 1]],
  plot: { props: 'house', boundary: 0, density: 0.3 }, // fences are the player's
  sim: { destinations: ['residential'] },
  stats: { jobs: 4 },
  agents: 1,
  yards: [],
  draw(g) {
    statekYard(g);
  },
};

// A velký statek (3×2): a four-sided courtyard farm, as the big farms of
// Central Bohemia and the Haná stood. At the street the long farmhouse
// with its eaves to it, half-hipped, its porch (žudro), and beside it the
// gateway (brána) – a wall raised over the arch of the vrata, the branka
// beside them; at the far corner, on some, the two-storey granary
// (sýpka) with its gable to the street. The stables down the one side,
// the side range down the other, the long barn across the whole back with
// two pairs of doors; a big tree in the yard. Its copies differ a little,
// as the statek's do: the roofs' paint, the barn half-hipped, the
// granary or a wall in its place, the gateway further along.
// Local x from about -0.4 to 2.4, y -0.4 to 1.4, front -y.
function bigStatekYard(g) {
  const paint = g.paint, F = -0.25, W = -0.27, xr = 2.32, by = 0.9, B = 1.3;
  // the farmhouse, its eaves to the street
  const hw = g.range(0.95, 1.05), hcx = -0.29 + hw / 2;
  on(g, -0.29, F - 0.07, -0.29 + hw, F + 0.32);
  farmLongHouse(g, hcx, F, hw);
  const house = g.body;
  // the stables down the left, from the house to the barn
  g.paint = g.chance(0.6) ? paint : g.int(0, 11);
  const sx0 = house.x0 + 0.01, sx1 = sx0 + 0.28, sh = g.range(0.12, 0.14);
  on(g, sx0, house.y1, sx1, by - 0.03);
  g.roofed(sx0, house.y1, 0, sx1 - sx0, by - 0.03 - house.y1, sh, { h: g.range(0.14, 0.17), ridge: 'y' });
  g.windows(sx0, house.y1, sx1 - sx0, by - 0.03 - house.y1, 0, sh, sh, 0.11, { skip: ['front', 'back', 'left'], w: 0.3, h: 0.32 });
  // the granary at the far corner, or the side range runs to the street
  const granary = g.chance(0.6), rx0 = xr - 0.3;
  let ry0 = W;
  if (granary) {
    g.paint = g.int(0, 11);
    const gy1 = W + 0.4, gh = 0.27;
    on(g, rx0 - 0.04, W, xr, gy1);
    g.roofed(rx0 - 0.04, W, 0, xr - rx0 + 0.04, gy1 - W, gh, { h: g.range(0.2, 0.24), ridge: 'y' });
    g.windows(rx0 - 0.04, W, xr - rx0 + 0.04, gy1 - W, 0, gh, gh / 2, 0.1, { w: 0.28, h: 0.3 });
    door(g, (rx0 - 0.04 + xr) / 2, W, 0.05, 0.1);
    ry0 = gy1;
  }
  // the side range down the right, small windows to the yard
  g.paint = g.chance(0.5) ? paint : g.int(0, 11);
  const rh = g.range(0.12, 0.14);
  on(g, rx0, ry0, xr, by - 0.03);
  g.roofed(rx0, ry0, 0, xr - rx0, by - 0.03 - ry0, rh, { h: g.range(0.13, 0.16), ridge: 'y' });
  g.windows(rx0, ry0, xr - rx0, by - 0.03 - ry0, 0, rh, rh, 0.11, { skip: ['front', 'back', 'right'], w: 0.3, h: 0.32 });
  // the barn across the whole back, two pairs of doors to the yard
  g.paint = g.int(0, 11);
  on(g, house.x0 - 0.02, by, xr, B);
  barn(g, house.x0 - 0.02, xr, by, B - by, g.range(0.16, 0.18), g.range(0.21, 0.24),
    [g.range(0.5, 0.7), g.range(1.4, 1.6)], g.chance(0.4) ? { hip: 0.08 } : {});
  g.paint = paint;
  // the gateway beside the house, the wall on to the far side
  const ga = house.x1 + g.range(0, 0.2), gb = ga + 0.5, end = granary ? rx0 - 0.04 : rx0;
  if (ga - house.x1 > 0.01) wallX(g, house.x1, ga, W + 0.02);
  gateway(g, ga, gb, W, 0.21);
  wallX(g, gb, end, W + 0.02);
  // the yard's tree, a woodpile by the stables
  const tx = (sx1 + rx0) / 2 + g.range(-0.15, 0.15), ty = (house.y1 + by) / 2 + g.range(-0.05, 0.05);
  on(g, tx, ty);
  tree(g, tx, ty, 1.2, 'spreading');
  on(g, sx1 + 0.05, by - 0.2);
  woodpile(g, sx1 + 0.05, by - 0.2, false);
}

export const statekLarge = {
  ...statek,
  id: 'statek-large',
  size: 'Large',
  footprint: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
  stats: { jobs: 8 },
  agents: 2,
  draw(g) {
    bigStatekYard(g);
  },
};

// A stodola (2×1) standing on its own at the edge of the village, as the
// barns stood behind the farms along the field track: boarded, a tall
// roof along it, the doors through it (průjezdná, a wagon in at one side
// and out at the other). Its copies differ a little: longer or shorter,
// a half-hip or not, the doors off the middle.
export const stodola = {
  id: 'stodola',
  name: 'Stodola',
  blurb: 'A barn',
  category: 'farming',
  tags: ['farm'],
  code: 'F',
  access: 'any',
  footprint: [[0, 0], [1, 0]],
  plot: { props: 'house', boundary: 0, density: 0.3 },
  sim: { destinations: ['residential'] },
  stats: { jobs: 1 },
  agents: 0,
  yards: [],
  draw(g) {
    const len = g.range(1.1, 1.3), x0 = 0.5 - len / 2, x1 = 0.5 + len / 2, d = g.range(0.4, 0.44), y = -d / 2;
    const dx = 0.5 + g.pick([-1, 1]) * g.range(0, 0.16);
    on(g, x0, y, x1, y + d);
    barn(g, x0, x1, y, d, g.range(0.18, 0.2), g.range(0.24, 0.28), [dx], g.chance(0.5) ? { hip: 0.08 } : {}, true);
  },
};

// ----- 1×1 -----

// A smallholding (hospodářství): a cottage with its gable to the street, a
// byre behind it with a barn door, a haystack, the dung heap in the yard
// and a fruit tree. The few cows that stay out of the JZD.
export const smallholding = {
  id: 'smallholding',
  name: 'Hospodářství',
  blurb: 'A cottage with a byre',
  category: 'farming',
  tags: ['farm'],
  code: 'F',
  footprint: [[0, 0]],
  access: 'any', // a footpath will do
  plot: { props: 'garden', boundary: 0.3, kinds: ['fence'], density: 0.35 },
  sim: { destinations: ['residential'] },
  stats: { jobs: 1 },
  agents: 1,
  yards: ['garden', 'trees'],
  draw(g) {
    // (the cottage and the byre side by side, not overlapping, so each
    // sorts in depth on its own)
    const w = g.range(0.26, 0.3), h = 0.13;
    g.gableY(-0.36, -0.32, 0, w, 0.4, h, g.range(0.13, 0.16));
    g.windows(-0.36, -0.32, w, 0.4, 0, h, h, 0.1, { h: 0.5 });
    door(g, -0.36 + w * 0.5, -0.32, 0.05, 0.09);
    const bw = g.range(0.44, 0.52);
    g.gable(-0.36, 0.12, 0, bw, 0.24, 0.11, 0.1);
    barnDoor(g, -0.36 + bw * 0.62, 0.12, 0.13, 0.1);
    haystack(g, 0.27, -0.2, 0.07);
    heap(g, 0.06, -0.06, 0.05);
    tree(g, 0.28, 0.26, 0.75, 'spreading');
  },
};

// ----- 3×2 -----

// A farm whose yard is open on one side or more, the shapes of the
// farmsteads built up on fewer sides (named as the ethnographers do), between x0 and x1, from the street at y0 back to y1:
//   one-sided  (jednostranný) the farmhouse, stables and barn in one line
//              down the left, end to end under stepping roofs; the yard
//              open beside them, a hay barn and a tree in it
//   two-sided  (dvoustranný) an L: the farmhouse and stables down the
//              left, the barn across the back; open to the street side
//   scattered  (hromadný) the farmhouse at the street, the stables and the
//              barn standing apart round an open yard, a hay barn between
function openFarm(g, kind, x0, x1, y1) {
  const y0 = -0.3, paint = g.paint, ranges = g.int(0, 11), barnPaint = g.int(0, 11);
  const hw = g.range(0.36, 0.42), hy1 = y0 + g.range(0.6, 0.8);
  farmhouse(g, x0, y0, hw, hy1 - y0, 0.18, g.range(0.24, 0.28));
  g.paint = ranges;
  if (kind === 'one-sided') {
    // stables, then the barn, taller, at the end of the line
    const yb = hy1 + (y1 - hy1) * g.range(0.4, 0.55), sw = hw - 0.02;
    on(g, x0 + 0.01, hy1, x0 + 0.01 + sw, yb);
    g.gableY(x0 + 0.01, hy1, 0, sw, yb - hy1, 0.15, sw * 0.45);
    g.windows(x0 + 0.01, hy1, sw, yb - hy1, 0, 0.15, 0.15, 0.12, { skip: ['front', 'back', 'left'], w: 0.35, h: 0.35 });
    g.paint = barnPaint;
    const bw = hw + 0.06;
    on(g, x0 - 0.02, yb, x0 - 0.02 + bw, y1);
    g.gableY(x0 - 0.02, yb, 0, bw, y1 - yb, 0.2, bw * 0.5);
    const dy = yb + (y1 - yb) * g.range(0.3, 0.5), xb = x0 - 0.02 + bw;
    g.line([[xb, dy, 0], [xb, dy, 0.17], [xb, dy + 0.22, 0.17], [xb, dy + 0.22, 0]], { facing: [1, 0, 0] });
    g.paint = ranges;
    hayBarn(g, x0 + hw + g.range(0.25, 0.45), (hy1 + y1) / 2 - 0.2, 0.24, 0.36, 0.15);
    const tx = x0 + hw + g.range(0.5, 0.8);
    on(g, tx, y0 + 0.35);
    tree(g, tx, y0 + 0.35, 1.1, 'spreading');
  } else if (kind === 'two-sided') {
    const sw = g.range(0.3, 0.36), bd = g.range(0.4, 0.5), yb = y1 - bd, sx = x0 + 0.02;
    on(g, sx, hy1, sx + sw, yb);
    g.gableY(sx, hy1, 0, sw, yb - hy1, 0.15, sw * 0.4);
    g.windows(sx, hy1, sw, yb - hy1, 0, 0.15, 0.15, 0.12, { skip: ['front', 'back', 'left'], w: 0.35, h: 0.35 });
    g.paint = barnPaint;
    const bx = sx + sw, be = x1 - g.range(0, 0.3);
    on(g, bx, yb, be, y1);
    g.gable(bx, yb, 0, be - bx, bd, 0.2, g.range(0.2, 0.24));
    barnDoor(g, bx + (be - bx) * g.range(0.3, 0.55), yb, 0.22, 0.17);
    g.paint = ranges;
    on(g, (bx + be) / 2, (hy1 + yb) / 2);
    tree(g, (bx + be) / 2, (hy1 + yb) / 2, 1.1, 'spreading');
  } else {
    // the stables apart down the right, the barn apart at the back
    const rw = g.range(0.3, 0.36), ry0 = y0 + g.range(0.15, 0.4), ry1 = y1 - g.range(0.5, 0.7);
    on(g, x1 - rw - 0.04, ry0, x1 - 0.04, ry1);
    g.gableY(x1 - rw - 0.04, ry0, 0, rw, ry1 - ry0, 0.15, rw * 0.4);
    g.windows(x1 - rw - 0.04, ry0, rw, ry1 - ry0, 0, 0.15, 0.15, 0.12, { skip: ['front', 'back', 'right'], w: 0.35, h: 0.35 });
    g.paint = barnPaint;
    const bd = g.range(0.38, 0.46), bx0 = x0 + g.range(0.02, 0.15), bx1 = x1 - rw - g.range(0.12, 0.25);
    on(g, bx0, y1 - bd, bx1, y1);
    g.gable(bx0, y1 - bd, 0, bx1 - bx0, bd, 0.2, g.range(0.2, 0.24));
    barnDoor(g, bx0 + (bx1 - bx0) * g.range(0.3, 0.55), y1 - bd, 0.22, 0.17);
    g.paint = ranges;
    hayBarn(g, x0 + hw + g.range(0.1, 0.25), hy1 - 0.2, 0.22, 0.32, 0.15);
    on(g, (x0 + x1) / 2, (hy1 + y1 - bd) / 2 + 0.05);
    tree(g, (x0 + x1) / 2, (hy1 + y1 - bd) / 2 + 0.05, 1.1, 'spreading');
  }
  g.paint = paint;
}

// A courtyard farm (statek) between x0 and x1, from its street front at
// y0 back to y1: the farmhouse at the street, stables behind it down the
// left in two parts, the barn across the back, a side range (or, walled,
// a wall) down the right, and the front wall with its gateway between.
// Each farm is measured out a little differently (seeded): the house
// longer or shorter, the stables stepping down, the side range set back
// from the street, the gateway off the middle, the barn deeper or not.
// The ranges meet side by side, not in an L, so each sorts in depth on its
// own (likewise the wall's pieces). Roofs of their own (g.paint, ROOF_OF in
// painter.js): the farmhouse the farm's, the stables and side range one,
// the barn another, as each was re-roofed in its time.
//   three-sided  the farmhouse gable-end to the street
//   walled       the same with a wall down the right instead of the side
//                range, an open hay barn in the one big yard
//   four-sided   the farmhouse long, its eaves to the street, the gateway
//                beside it
function courtyardFarm(g, kind, x0, x1, y1) {
  if (['one-sided', 'two-sided', 'scattered'].includes(kind)) return openFarm(g, kind, x0, x1, y1);
  const y0 = -0.3, paint = g.paint, ranges = g.int(0, 11), barnPaint = g.int(0, 11);
  const sw = g.range(0.3, 0.36);                      // the stables' depth
  const rw = g.range(0.28, 0.36), back = kind === 'four-sided' ? 0 : g.range(0, 0.25); // side range, set back
  const xs = kind === 'walled' ? x1 - 0.05 : x1 - rw;  // the right side's inner face
  const bd = g.range(0.38, 0.5), yb = y1 - bd;        // the barn's front
  let hx1, hy1;                                        // the farmhouse's far corner
  if (kind === 'four-sided') {
    const gw = g.range(0.46, 0.56);
    hx1 = xs - gw; hy1 = y0 + 0.34;
    longFarmhouse(g, x0, y0, hx1 - x0, 0.34, 0.17, g.range(0.18, 0.22));
    g.paint = ranges;
    gateway(g, hx1, xs, y0 - 0.01, 0.21);
  } else {
    const hw = g.range(0.36, 0.42);
    hx1 = x0 + hw; hy1 = y0 + g.range(0.6, 0.8);
    farmhouse(g, x0, y0, hw, hy1 - y0, 0.18, g.range(0.24, 0.28));
    g.paint = ranges;
    // the front wall, its gateway somewhere along it
    const gw = 0.48, ga = hx1 + g.range(0.04, Math.max(0.05, xs - hx1 - gw - 0.04));
    if (ga - hx1 > 0.01) wall(g, hx1, y0, ga, y0 + 0.05, 0.12);
    gateway(g, ga, ga + gw, y0 - 0.01, 0.21);
    if (xs - ga - gw > 0.01) wall(g, ga + gw, y0, xs, y0 + 0.05, 0.12);
  }
  // the stables behind the house, in two parts stepping down
  const sx = x0 + 0.02, mid = hy1 + (yb - hy1) * g.range(0.4, 0.6);
  for (const [a, b, h] of [[hy1, mid, 0.15], [mid, yb, g.range(0.11, 0.14)]]) {
    on(g, sx, a, sx + sw, b);
    g.gableY(sx, a, 0, sw, b - a, h, sw * 0.4);
    g.windows(sx, a, sw, b - a, 0, h, h, 0.12, { skip: ['front', 'back', 'left'], w: 0.35, h: 0.35 });
  }
  // the barn across the back
  g.paint = barnPaint;
  const bx = sx + sw;
  on(g, bx, yb, xs, y1);
  g.gable(bx, yb, 0, xs - bx, bd, 0.2, g.range(0.2, 0.24));
  barnDoor(g, bx + (xs - bx) * g.range(0.3, 0.55), yb, 0.22, 0.17);
  g.paint = ranges;
  if (kind === 'walled') {
    wall(g, xs, y0, xs + 0.05, y1, 0.12);
    hayBarn(g, xs - 0.32, (hy1 + yb) / 2 - 0.2, 0.24, 0.4, 0.16);
    on(g, (bx + xs) / 2 - 0.15, y0 + 0.5);
    tree(g, (bx + xs) / 2 - 0.15, y0 + 0.5, 1.1, 'spreading');
  } else {
    on(g, xs, y0 + back, xs + rw, y1);
    g.gableY(xs, y0 + back, 0, rw, y1 - y0 - back, 0.15, 0.13);
    g.windows(xs, y0 + back, rw, y1 - y0 - back, 0, 0.15, 0.15, 0.12, { skip: ['front', 'back', 'right'], w: 0.35, h: 0.35 });
    if (back > 0.03) wall(g, xs, y0, xs + 0.05, y0 + back, 0.12);
    on(g, (bx + xs) / 2, (hy1 + yb) / 2);
    tree(g, (bx + xs) / 2, (hy1 + yb) / 2, 1.1, 'spreading');
  }
  g.paint = paint;
}

// The farmstead's field strip (field()): x0, x1, y0, y1, the furrows' step.
const FARM_FIELD = [1.75, 2.36, -0.32, 0.7, 0.07];

export const farmstead = {
  id: 'farmstead',
  name: 'Farmstead',
  blurb: 'An old courtyard farm',
  category: 'farming',
  tags: ['farm'],
  code: 'F',
  footprint: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
  fields: { '*': [FARM_FIELD] }, // where its people hoe (sim/agents.js, fieldsOf)
  plot: { props: 'garden', boundary: 0.6, kinds: ['fence'], density: 0.35 },
  sim: { destinations: ['residential'] },
  stats: { jobs: 4 },
  agents: 1,
  yards: ['garden', 'trees'],
  // the layouts round the yard, from open to closed (saves from before
  // version 7 are three-sided)
  kinds: ['one-sided', 'two-sided', 'scattered', 'three-sided', 'walled', 'four-sided'],
  draw(g, s) {
    // the courtyard, a field and an orchard beside it
    courtyardFarm(g, kindOf(g, s, this.kinds), -0.32, 1.59, 1.36);
    field(g, ...FARM_FIELD);
    for (const [x, y] of [[1.85, 1.0], [2.1, 0.95], [2.3, 1.2], [1.95, 1.28]]) {
      on(g, x, y);
      tree(g, x, y, 0.8, 'spreading');
    }
  },
};

// A deep statek, two dots to the street and three back, as the farms of
// Holašovice and the South Bohemian villages stand on their narrow, deep
// plots: a long yard between the stables and the side range, the barn
// at the far end, the orchard behind it.
export const farmsteadDeep = {
  ...farmstead,
  id: 'farmstead-deep',
  blurb: 'A courtyard farm on a deep plot',
  size: 'Deep',
  footprint: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]],
  draw(g, s) {
    courtyardFarm(g, kindOf(g, s, this.kinds), -0.32, 1.32, 2.0);
    for (const [x, y] of [[-0.1, 2.25], [0.35, 2.2], [0.8, 2.3], [1.15, 2.22]]) {
      on(g, x, y);
      tree(g, x, y, 0.8, 'spreading');
    }
  },
};

// The JZD (3×2) as it stood at the edge of a village in the 60s and 70s:
// one long kravín across the back, low and plastered, a row of small
// windows down its sides and a ventilation lantern along its ridge; the
// concrete silage towers beside it; an open machine shed (kolna);
// at the front by the way in the little office (kancelář), and a wire
// fence on concrete posts along the road. Its copies differ a little: the
// kravín half-hipped or not, its lantern, two silos or three, where the
// office stands. Local x from about -0.4 to 2.4, y -0.4 to 1.4, front -y.
function kravin(g, x0, x1, y0, d, h, r, hip) {
  on(g, x0, y0, x1, y0 + d);
  g.roofed(x0, y0, 0, x1 - x0, d, h, { h: r, ...(hip ? { hip: 0.08 } : {}) });
  g.windows(x0, y0, x1 - x0, d, 0, h, h, 0.09, { skip: ['left', 'right'], w: 0.35, h: 0.3 });
  // the doors in the gable ends, for the cows and the muck cart
  const yc = y0 + d / 2;
  for (const [x, n] of [[x0, -1], [x1, 1]]) {
    g.line([[x, yc - 0.035, 0], [x, yc - 0.035, 0.1], [x, yc + 0.035, 0.1], [x, yc + 0.035, 0]], { facing: [n, 0, 0] });
  }
}

function lantern(g, x0, x1, yc, z) {
  g.roofed(x0, yc - 0.035, z, x1 - x0, 0.07, 0.03, { h: 0.025 });
  g.onTop();
}

function machineShed(g, x0, x1, y0, d, h) {
  on(g, x0, y0, x1, y0 + d);
  // the back wall boarded, the front open on posts
  wooden(g, () => g.box(x0, y0 + d - 0.012, 0, x1 - x0, 0.012, h));
  g.detailed(1, () => {
    g.solid((x0 + x1) / 2, y0 + 0.01, h / 2);
    for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / 4) g.line([[x, y0, 0], [x, y0, h]]);
  });
  wooden(g, () => g.roofed(x0 - 0.01, y0 - 0.02, h, x1 - x0 + 0.02, d + 0.02, 0.005, { h: 0.07 }));
}

export const jzd = {
  id: 'jzd',
  name: 'JZD',
  blurb: 'The collective farm',
  category: 'farming',
  tags: ['farm'],
  code: 'F',
  footprint: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
  plot: { props: 'house', boundary: 0, density: 0.2 }, // its own fence along the road
  sim: { destinations: ['residential'] },
  stats: { jobs: 12 },
  agents: 1,
  yards: [],
  draw(g) {
    const paint = g.paint, F = -0.34;
    // the kravín across the back
    const kx0 = -0.3, kx1 = g.range(1.55, 1.7), ky = 0.86, kd = 0.42, kh = 0.13, kr = g.range(0.14, 0.16);
    kravin(g, kx0, kx1, ky, kd, kh, kr, g.chance(0.4));
    if (g.chance(0.7)) lantern(g, kx0 + 0.2, kx1 - 0.2, ky + kd / 2, kh + kr - 0.012);
    // the silage towers beside it
    const n = g.pick([2, 3]);
    for (let i = 0; i < n; i++) {
      const x = kx1 + 0.2 + i * 0.22;
      if (x > 2.32) break;
      on(g, x, 1.1);
      silageTower(g, x, 1.1, 0.085, g.range(0.46, 0.54));
    }
    // the machine shed
    g.paint = g.int(0, 11);
    const mx0 = g.range(1.25, 1.4), mx1 = 2.3, my = g.range(0.05, 0.15), md = 0.34;
    machineShed(g, mx0, mx1, my, md, 0.11);
    g.paint = paint;
    // the office by the way in, hipped, a door to the road
    g.paint = g.int(0, 11);
    const ox0 = g.pick([-0.3, 0.0]), ow = 0.42, od = 0.28, oh = 0.14;
    on(g, ox0, F, ox0 + ow, F + od);
    g.roofed(ox0, F, 0, ow, od, oh, { h: 0.1, hip: 0.1 });
    g.windows(ox0, F, ow, od, 0, oh, oh, 0.1, { h: 0.42 });
    door(g, ox0 + ow * g.pick([0.3, 0.7]), F, 0.05, 0.1);
    chimney(g, ox0 + ow / 2, F + od / 2, oh + 0.05, 0.08);
    g.paint = paint;
    // the fence along the road, the way in left open
    const gx = ox0 + ow + g.range(0.15, 0.3);
    fence(g, [ox0 + ow + 0.02, F + 0.02], [gx, F + 0.02]);
    fence(g, [gx + 0.3, F + 0.02], [2.35, F + 0.02]);
    fence(g, [2.35, F + 0.02], [2.35, 0.0]);
  },
};

export const stateFarm = {
  id: 'state-farm',
  name: 'Státní statek',
  blurb: 'Silos, a grain drier, machines',
  category: 'farming',
  tags: ['farm'],
  code: 'F',
  trucks: 2,
  footprint: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
  plot: { props: 'garden', boundary: 0.6, kinds: ['fence'], density: 0.35 },
  sim: { destinations: ['residential'] },
  stats: { jobs: 25 },
  agents: 2,
  yards: ['depot', 'parking'],
  draw(g) {
    // agricultural cooperative: three big cowsheds, a row of steel
    // silos, the grain drier tower, a vaulted machine station, an
    // office block and the fuel tank
    for (const x of [-0.32, 0.2, 0.72]) cowshed(g, x, 0.3, 0.42, 1.05, 0.16);
    for (let i = 0; i < 4; i++) steelSilo(g, 1.35 + i * 0.2, 1.2, 0.085, g.range(0.8, 0.95));
    g.box(2.1, 0.5, 0, 0.16, 0.16, 0.95);                      // grain drier
    g.box(2.06, 0.46, 0.95, 0.24, 0.24, 0.1);
    g.windows(2.06, 0.46, 0.24, 0.24, 0.95, 1.05, 0.1, 0.08, { ribbon: true });
    g.box(1.92, 0.55, 0, 0.18, 0.12, 0.18);
    g.vault(1.3, -0.2, 0, 0.75, 0.55, 0.16, 0.12, 6);           // machine station
    g.line([[1.45, -0.2, 0], [1.45, -0.2, 0.13], [1.65, -0.2, 0.13], [1.65, -0.2, 0]], { facing: FRONT });
    g.box(-0.32, -0.36, 0, 0.62, 0.22, 0.24);                   // office
    g.windows(-0.32, -0.36, 0.62, 0.22, 0, 0.24, 0.12, 0.1, { ribbon: true });
    door(g, 0.2, -0.36, 0.06, 0.1);
    tank(g, 0.6, -0.2, 0.06, 0.12);
    tank(g, 2.25, -0.2, 0.06, 0.12);
    tractor(g, 0.9, 0.05, true);
    tractor(g, 1.15, -0.1, false);
    transformer(g, 2.3, 0.2);
    stack(g, 1.2, 1.25, 0.55, 0.04);
  },
};
