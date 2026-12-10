// Shops, pubs and offices of a Central European town from the 50s to the
// 80s – none of it private: the Jednota co-op shop, the hospoda, the
// department store, the národní výbor (the town's administration), the
// post office and the hotel. Each is its own thing to build, with a
// wide (two-plot) size where there is one. All are tagged 'business': where
// people work and shop (src/sim/agents.js).
// Front (shop window, entrance) is the -y side.

import { LOOK } from '../src/render/painter.js';
import { door, panel, chimney, frontage, shared, hips, aerials, flagpole, star, crates, barrels, bikeRack, bench, streetClock, tree, kindOf } from './kit.js';

const FRONT = [0, -1, 0];

// Sign box standing on thin posts on a flat roof at height z.
function roofSign(g, cx, y, z, w = 0.3) {
  g.box(cx - w / 2, y, z + 0.04, w, 0.025, 0.07);
  g.detailed(2, () => {
    g.solid(cx, y, z + 0.02);
    for (const k of [-0.35, 0.35]) g.line([[cx + w * k, y + 0.012, z], [cx + w * k, y + 0.012, z + 0.04]]);
  });
}

// Columns in front of the facade (portico), from x0 to x1 at depth y.
function columns(g, x0, x1, y, h, n) {
  g.detailed(2, () => {
    g.solid((x0 + x1) / 2, y, h / 2);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      g.line([[x, y, 0], [x, y, h]]);
    }
  });
}

// One window on the front (-y) wall at depth y, bottom middle (cx, z).
function frontWindow(g, cx, y, z, w, h) {
  g.line([[cx - w / 2, y, z], [cx + w / 2, y, z], [cx + w / 2, y, z + h], [cx - w / 2, y, z + h], [cx - w / 2, y, z]], { facing: FRONT });
}

// A plank top at height h, len along x and w across, on a folding trestle
// at each end: two legs splayed out from under its middle. In a finer pen
// than the buildings', or the planks run together.
const FINE = { width: 0.6 };
function trestle(g, x, y, len, w, h) {
  const t = 0.006, splay = w * 0.8;
  g.box(x - len / 2, y - w / 2, h - t, len, w, t, FINE);
  for (const u of [-len / 2 + 0.014, len / 2 - 0.014]) {
    for (const k of [-1, 1]) g.line([[x + u, y, h - t], [x + u, y + k * splay / 2, 0]], FINE);
  }
}

// A beer set in the zahrádka: the long table with a bench either side, all
// on folding legs, along x.
function beerSet(g, x, y) {
  if (!g.isFree(x, y, 0.09)) return;
  const len = 0.15, tw = 0.034, bw = 0.014, gap = 0.022;
  g.detailed(2, () => {
    g.solid(x, y, 0.03);
    trestle(g, x, y, len, tw, 0.06);
    for (const k of [-1, 1]) trestle(g, x, y + k * (tw / 2 + gap + bw / 2), len, bw, 0.036);
  });
}

// The bench by the pub's door, against its wall, along x.
function doorBench(g, x, y) {
  if (!g.isFree(x, y, 0.07)) return;
  g.detailed(2, () => {
    g.solid(x, y, 0.014);
    trestle(g, x, y, 0.12, 0.016, 0.036);
  });
}

// A name board over a door, w wide from x0, bottom at z, h tall, on the
// front wall at depth y: a long board in the fine pen, its name in
// capitals as strokes, one a letter, a gap between the words. words: the
// letters in each (the pub's HOSTINEC U LÍPY: [8, 1, 4]).
function nameBoard(g, x0, y, z, w, h, words = [8, 1, 4]) {
  g.box(x0, y - 0.01, z, w, 0.01, h, FINE);
  const slots = words.reduce((a, n) => a + n + 1, -1), step = (w - 0.05) / (slots - 1);
  g.detailed(2, () => {
    let x = x0 + 0.025;
    for (const n of words) {
      for (let i = 0; i < n; i++, x += step) g.line([[x, y - 0.011, z + h * 0.28], [x, y - 0.011, z + h * 0.72]], { ...FINE, facing: FRONT });
      x += step;
    }
  });
}

// What every one of them shares.
const COMMON = {
  category: 'amenities',
  access: 'any', // a footpath will do: people walk or cycle
  sim: { destinations: ['residential'] },
  plot: { props: 'service', boundary: 0.2, kinds: ['hedge'], density: 0.3 },
};

// ----- 1×1 -----

// Jednota, the consumer co-op that ran the village shops, stepped with
// Space: the village's smíšené zboží (mixed goods) in an old house with its
// gable to the street – its name over a shop window either side of the
// door, a little tin roof over the door, a chimney on the ridge, a bench by
// the door, the empty crates stacked at the side and the bikes of the ones
// inside; or the 70s standard Jednota shop, one storey under a flat roof, a
// deep fascia with the co-op's name, shop windows, a canopy on two posts
// over the way in, the store room beside it, crates at the side, a bench
// and a bike rack by the door.
export const jednota = {
  ...COMMON,
  id: 'jednota',
  name: 'Jednota',
  blurb: 'The co-op shop',
  tags: ['business', 'shop'],
  code: 'J',
  footprint: [[0, 0]],
  stats: { jobs: 3 },
  agents: 1,
  yards: [], // in the grass as the houses are: no front yard, no path to the road
  kinds: ['village', 'jednota'],
  draw(g, s) {
    if (kindOf(g, s, this.kinds) === 'jednota') {
      const w = g.range(0.42, 0.48), d = 0.34, x = -0.3, y = -0.18, h = 0.16, f = 0.045;
      g.box(x, y, 0, w, d, h + f);                                     // the shop under its fascia
      g.windows(x, y, w, d, 0, h, h, 0.1, { ribbon: true, h: 0.55, skip: ['back', 'left'] });
      nameBoard(g, x + w * 0.2, y, h + 0.008, w * 0.6, 0.03, [7]);     // JEDNOTA
      door(g, x + w * 0.78, y, 0.06, 0.11);
      g.detailed(1, () => {                                            // the canopy over the way in
        const a = x + w * 0.62, b = x + w * 0.94, cy = y - 0.08;
        g.box(a, cy, h - 0.012, b - a, 0.08, 0.01, FINE);
        g.solid((a + b) / 2, cy, h / 2);
        for (const px of [a + 0.01, b - 0.01]) g.line([[px, cy + 0.006, 0], [px, cy + 0.006, h - 0.012]]);
      });
      g.box(x + w, y + 0.06, 0, 0.16, d - 0.06, 0.12);                 // store room
      g.windows(x + w, y + 0.06, 0.16, d - 0.06, 0, 0.12, 0.12, 0.1, { skip: ['left'], h: 0.4 });
      crates(g, 0.34, 0.26);
      doorBench(g, x + w * 0.35, y - 0.03);
      bikeRack(g, 0.2, 0.32, -0.3);
      return;
    }
    const w = g.range(0.32, 0.38), d = g.range(0.4, 0.46), h = 0.19, y = -d / 2, r = g.range(0.18, 0.22);
    g.roofed(-w / 2, y, 0, w, d, h, { h: r, ridge: 'y' });
    g.windows(-w / 2, y, w, d, 0, h, h, 0.1, { h: 0.4, skip: ['front'] });
    door(g, 0, y, 0.06, 0.11);
    for (const k of [-1, 1]) frontWindow(g, k * w * 0.27, y, 0.035, w * 0.26, 0.075);
    nameBoard(g, -w / 2 + 0.03, y, 0.125, w - 0.06, 0.03, [7, 5]); // SMÍŠENÉ ZBOŽÍ
    g.detailed(1, () => g.box(-0.05, y - 0.035, 0.112, 0.1, 0.035, 0.008, FINE)); // the tin roof over the door
    chimney(g, 0, y + d * 0.7, h + r * 0.85, r * 0.45);
    doorBench(g, -w * 0.27, y - 0.03);
    crates(g, w / 2 + 0.07, y + d - 0.08);
    bikeRack(g, w * 0.12, w * 0.12 + 0.1, y - 0.07);
  },
};

// Hospoda: the village pub on the náves – one storey with its eaves to the
// street, the door in the middle under the brewery's sign board, a bench
// outside and barrels by the side wall; or the same pub with its summer
// zahrádka in front, tables and benches under a linden. (The restaurace in
// a town house on the square is the old hotel's.)
export const hospoda = {
  ...COMMON,
  id: 'hospoda',
  name: 'Hospoda',
  blurb: 'The pub',
  tags: ['business', 'pub'],
  code: 'P',
  footprint: [[0, 0]],
  stats: { jobs: 2 },
  agents: 1,
  yards: [], // in the grass as the houses are: no front yard, no path to the road
  kinds: ['village', 'garden'],
  draw(g, s) {
    const garden = kindOf(g, s, this.kinds) === 'garden';
    const w = g.range(0.5, 0.56), d = g.range(0.3, 0.34), h = 0.16, r = g.range(0.15, 0.19);
    const x = -w / 2, y = garden ? -0.06 : -d / 2;
    g.roofed(x, y, 0, w, d, h, { h: r, hip: g.range(0.06, 0.1) });
    g.windows(x, y, w, d, 0, h, h, 0.1, { h: 0.45 });
    door(g, 0, y, 0.07, 0.12);
    nameBoard(g, -0.16, y, 0.124, 0.32, 0.034);
    chimney(g, x + w * 0.25, y + d / 2, h + r * 0.4, r * 0.7);
    barrels(g, x + w + 0.04, y + d - 0.06);
    if (garden) {
      // the beer garden in front: tables and benches beside a linden
      tree(g, -0.24, -0.3, 0.9, 'spreading');
      for (const bx of [0.03, 0.21]) beerSet(g, bx, -0.32);
    } else {
      doorBench(g, -0.16, y - 0.03);
    }
  },
};

// A table in a guesthouse garden under its sun umbrella, a chair either
// side: the umbrella a low cone on its pole, the table and chairs in the
// fine pen.
function umbrellaTable(g, x, y) {
  if (!g.isFree(x, y, 0.07)) return;
  g.detailed(2, () => {
    g.solid(x, y, 0.06);
    trestle(g, x, y, 0.05, 0.04, 0.05);
    for (const k of [-1, 1]) trestle(g, x + k * 0.045, y, 0.018, 0.018, 0.026);
    g.line([[x, y, 0.05], [x, y, 0.13]], FINE);
    g.lathe(x, y, 0.115, [[0.06, 0], [0.004, 0.024]], 8, FINE);
  });
}

// A window on the front (-y) wall drawn as the panes are (an ink block or
// an outline) – these count as windows (the night lights them, a fire
// starts in them).
function pane(g, cx, y, z, w, h) {
  g.line([[cx - w / 2, y, z], [cx + w / 2, y, z], [cx + w / 2, y, z + h], [cx - w / 2, y, z + h], [cx - w / 2, y, z]],
    { facing: FRONT, cls: LOOK.ink ? 'ink' : undefined });
}

// A row of `count` windows along a wall from a to b ([x, y]) with outward
// normal n, their sills at z, each in the middle of its bay – every wall
// of a house on the same two lines, the upper windows over the lower ones;
// `skip(t)` leaves out the bay t of the way along (behind a veranda).
function wallPanes(g, a, b, n, z, count, skip = () => false, ww = 0.04, wh = 0.065) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const at = (t, du, zz) => [a[0] + ux * (t + du), a[1] + uy * (t + du), zz];
  for (let i = 0; i < count; i++) {
    const t = (len * (i + 0.5)) / count;
    if (skip(t)) continue;
    g.line([at(t, -ww / 2, z), at(t, ww / 2, z), at(t, ww / 2, z + wh), at(t, -ww / 2, z + wh), at(t, -ww / 2, z)],
      { facing: n, cls: LOOK.ink ? 'ink' : undefined });
  }
}

// The four walls of a box as wallPanes takes them, front first:
// [a, b, normal, how many windows on it at `bay` apart].
function walls(x0, y0, x1, y1, bay) {
  const n = (len) => Math.max(1, Math.round(len / bay));
  return [[[x0, y0], [x1, y0], [0, -1, 0], n(x1 - x0)], [[x1, y0], [x1, y1], [1, 0, 0], n(y1 - y0)],
    [[x1, y1], [x0, y1], [0, 1, 0], n(x1 - x0)], [[x0, y1], [x0, y0], [-1, 0, 0], n(y1 - y0)]];
}

// Penzion: the guesthouse an engineer from Povodí stays in, a little bigger
// than the houses around it, stepped with Space:
//   vila   a villa from the spa country round Mariánské Lázně and Karlovy
//          Vary, two storeys under a saddle roof with its gables to the
//          sides, the eaves boards cut out as on the spa villas, a glazed
//          wooden veranda before the door under a little roof of its own,
//          PENZION over its door; an umbrella table in the garden in front.
//   chata  a guesthouse of the 60s as they built them in the hills, its
//          steep gable to the street: the ground floor plastered, the upper
//          one and the gable in boards, a wooden balcony across the gable
//          with PENZION on it;
//          a table beside it under a spruce.
// Both have four windows to a floor along the street and their windows on
// the sides in line with them, two floors.
function villaPenzion(g) {
  const w = g.range(0.54, 0.58), d = g.range(0.34, 0.36), fh = 0.135, h = fh * 2 + 0.05, r = g.range(0.17, 0.2);
  const x0 = -w / 2, x1 = w / 2, y0 = -0.07, y1 = y0 + d, ym = (y0 + y1) / 2;
  g.body = { x0, y0, x1, y1 };
  g.roofed(x0, y0, 0, w, d, h, { h: r });
  // the veranda before the door, over two of the four bays to the street,
  // its little roof well under the upper windows
  const vw = g.range(0.2, 0.23), vx = g.pick([-1, 1]) * w / 4, vd = 0.09, vh = 0.115;
  const vx0 = vx - vw / 2, vy = y0 - vd;
  for (const [i, [a, b, n, count]] of walls(x0, y0, x1, y1, 0.13).entries()) {
    const front = i === 0, k = front ? 4 : count;
    wallPanes(g, a, b, n, fh + 0.06, k);
    wallPanes(g, a, b, n, 0.045, k, front ? (t) => Math.abs(x0 + t - vx) < vw / 2 + 0.02 : undefined);
  }
  // the eaves boards on the gables, cut to a point under the ridge
  for (const [x, n] of [[x0, [-1, 0, 0]], [x1, [1, 0, 0]]]) {
    g.line([[x, y0 + 0.02, h + 0.01], [x, ym, h + r - 0.03], [x, y1 - 0.02, h + 0.01]], { facing: n });
    g.detailed(2, () => g.line([[x, ym, h + r - 0.03], [x, ym, h + r - 0.075]], { facing: n }));
  }
  // (the veranda and its name board come after everything on the house's
  // walls: drawn after them, a line would go with them, in front)
  g.roofed(vx0, vy, 0, vw, vd, vh, { h: 0.04, hip: 0.04 });
  g.windows(vx0, vy, vw, vd, 0, vh, vh, 0.03, { ribbon: true, h: 0.5, skip: ['back', 'front'] });
  door(g, vx, vy, 0.045, 0.09);
  for (const k of [-1, 1]) pane(g, vx + k * vw * 0.3, vy, 0.035, 0.05, 0.055);
  nameBoard(g, vx - vw / 2 + 0.015, vy, 0.094, vw - 0.03, 0.018, [7]);   // PENZION
  chimney(g, x0 + w * g.range(0.25, 0.4), ym + 0.04, h, r + 0.05);
  // the garden in front: a table on the other side of the veranda, a linden
  umbrellaTable(g, vx > 0 ? -0.22 : 0.22, -0.28);
  tree(g, vx > 0 ? -0.33 : 0.33, 0.3, 0.8, 'spreading');
}

function chataPenzion(g) {
  const w = g.range(0.4, 0.43), d = g.range(0.46, 0.5), fh = 0.135, h = fh * 2 + 0.02, r = g.range(0.26, 0.3);
  const x0 = -w / 2, x1 = w / 2, y0 = -0.17, y1 = y0 + d;
  g.body = { x0, y0, x1, y1 };
  g.roofed(x0, y0, 0, w, d, h, { h: r, ridge: 'y' });
  // the sides and back: the same two lines as the front's windows
  for (const [a, b, n, count] of walls(x0, y0, x1, y1, 0.12).slice(1)) {
    for (const z of [0.04, fh + 0.05]) wallPanes(g, a, b, n, z, count, undefined, 0.04, 0.06);
  }
  // the ground floor: the door off the middle, windows
  const dx = g.pick([-1, 1]) * w * 0.18;
  door(g, dx, y0, 0.055, 0.1);
  pane(g, -dx * 1.1, y0, 0.04, 0.045, 0.06);
  pane(g, dx + (dx > 0 ? 0.11 : -0.11) * 0.95, y0, 0.04, 0.03, 0.05);
  // the upper floor and the gable in upright boards, two windows and the
  // balcony door between them
  const line = (pts) => g.line(pts, { ...FINE, facing: FRONT });
  line([[x0, y0, fh + 0.01], [x1, y0, fh + 0.01]]);
  g.detailed(2, () => {
    for (let x = x0 + 0.025; x < x1 - 0.01; x += 0.025) {
      const top = h + r * (1 - Math.abs(x) / (w / 2)) - 0.012;
      line([[x, y0, fh + 0.01], [x, y0, top]]);
    }
  });
  for (const k of [-1, 1]) pane(g, k * w * 0.3, y0, fh + 0.05, 0.045, 0.065);
  pane(g, 0, y0, fh + 0.02, 0.05, 0.1);
  pane(g, 0, y0, h + r * 0.35, 0.035, 0.045);                            // the window in the gable
  // the balcony across the gable: a planked parapet on two struts
  const bz = fh + 0.02, bd = 0.07;
  g.box(x0 + 0.03, y0 - bd, bz, w - 0.06, bd, 0.045);
  for (const x of [x0 + 0.06, x1 - 0.06]) g.line([[x, y0, bz - 0.06], [x, y0 - bd + 0.01, bz]], { facing: [x < 0 ? -1 : 1, -1, 0] });
  // PENZION painted on a board across its middle, the planks either side
  // (lines on the balcony, not a board of its own: one in front of the wall
  // under it would be drawn over the balcony)
  const lw = 0.17, by = y0 - bd, bl = (pts) => g.line(pts, { ...FINE, facing: FRONT });
  bl([[-lw / 2, by, bz + 0.01], [lw / 2, by, bz + 0.01], [lw / 2, by, bz + 0.036], [-lw / 2, by, bz + 0.036], [-lw / 2, by, bz + 0.01]]);
  g.detailed(2, () => {
    for (let i = 0; i < 7; i++) {
      const x = -lw / 2 + 0.025 + ((lw - 0.05) * i) / 6;
      bl([[x, by, bz + 0.016], [x, by, bz + 0.03]]);
    }
    for (let x = x0 + 0.05; x < x1 - 0.04; x += 0.022) {
      if (Math.abs(x) > lw / 2 + 0.006) line([[x, by, bz + 0.004], [x, by, bz + 0.041]]);
    }
  });
  chimney(g, x0 + w * 0.3, y0 + d * 0.62, h, r * 0.7);
  // a table beside it under a spruce
  const side = dx > 0 ? -1 : 1;
  umbrellaTable(g, side * 0.31, -0.24);
  tree(g, side * 0.32, 0.28, 0.9, 'spruce');
}

export const penzion = {
  ...COMMON,
  id: 'penzion',
  name: 'Penzion',
  blurb: 'The guesthouse',
  tags: ['business', 'guesthouse'],
  code: 'PZ',
  footprint: [[0, 0]],
  stats: { jobs: 2 },
  agents: 1,
  yards: [], // in the grass as the houses are: no front yard, no path to the road
  kinds: ['vila', 'chata'],
  draw(g, s) {
    if (kindOf(g, s, this.kinds) === 'chata') chataPenzion(g);
    else villaPenzion(g);
  },
};

// Obchodní dům, the department store: a big block of blank panels over a
// glass ground floor, the sign on the roof.
export const store = {
  ...COMMON,
  id: 'store',
  name: 'Obchodní dům',
  blurb: 'The department store',
  tags: ['business', 'shop'],
  code: 'OD',
  footprint: [[0, 0]],
  stats: { jobs: 24 },
  agents: 3,
  yards: ['plaza', 'trees'],
  draw(g) {
    const fh = 0.11;
    const w = 0.66, d = 0.6, x = -w / 2, y = -d / 2, h = fh * 5;
    g.box(x, y, 0, w, d, h);
    g.windows(x, y, w, d, 0, fh, fh, 0.1, { ribbon: true, h: 0.6 });
    g.floors(x, y, w, d, fh, h, fh * 1.35, { inset: 0 });
    g.mullions(x, y, w, d, fh, h, fh * 1.35, 0);
    g.box(x + 0.12, y + 0.14, h, w - 0.24, d - 0.28, 0.08); // plant room
    roofSign(g, 0, y + 0.04, h, 0.36);
  },
};

// Národní výbor, the town's administration (MNV, ONV): a 60s office block
// with ribbon windows, one lifted on posts, a 50s one under a hipped roof
// with a columned entrance.
export const office = {
  ...COMMON,
  id: 'office',
  name: 'Národní výbor',
  blurb: 'Offices of the administration',
  tags: ['business', 'office'],
  code: 'NV',
  footprint: [[0, 0]],
  stats: { jobs: 8 },
  agents: 2,
  yards: ['plaza', 'parking'],
  join: { group: 'street', chance: 0.5 },
  draw(g) {
    const joined = g.join.left || g.join.right;
    const kind = joined ? g.pick(['ribbon', 'classic']) : g.pick(['ribbon', 'pilotis', 'classic', 'ribbon']);
    const skip = shared(g);
    if (kind === 'ribbon') {
      // 60s office block: ribbon windows, thin overhanging roof, glazed stairs
      const [x0, x1] = frontage(g, g.range(0.5, 0.58));
      const w = x1 - x0, d = g.range(0.34, 0.4), y = -d / 2, fh = 0.12, h = fh * g.int(4, 6);
      g.box(x0, y, 0, w, d, h);
      g.windows(x0, y, w, d, 0, h, fh, 0.1, { ribbon: true, skip });
      const ox0 = g.join.left ? 0 : 0.02, ox1 = g.join.right ? 0 : 0.02;
      g.box(x0 - ox0, y - 0.02, h, w + ox0 + ox1, d + 0.04, 0.02);
      if (!g.join.right) {
        g.box(x1, y + 0.06, 0, 0.08, 0.12, h + 0.06); // stair tower
        g.mullions(x1, y + 0.06, 0.08, 0.12, 0, h + 0.06, 0.04);
      }
    } else if (kind === 'pilotis') {
      // lifted on posts over a glazed, recessed ground floor
      const w = g.range(0.54, 0.62), d = 0.34, x = -w / 2, y = -d / 2, fh = 0.12;
      const h = fh * g.int(4, 5), lift = 0.12;
      g.box(x + 0.08, y + 0.06, 0, w - 0.16, d - 0.12, lift);
      g.mullions(x + 0.08, y + 0.06, w - 0.16, d - 0.12, 0, lift, 0.05);
      g.detailed(1, () => {
        g.solid(0, y + 0.02, lift / 2);
        for (let i = 0; i <= 4; i++) g.line([[x + 0.03 + ((w - 0.06) * i) / 4, y + 0.03, 0], [x + 0.03 + ((w - 0.06) * i) / 4, y + 0.03, lift]]);
      });
      g.box(x, y, lift, w, d, h);
      g.windows(x, y, w, d, lift, lift + h, fh, 0.1, { ribbon: true });
    } else {
      // 50s administration: hipped roof, tall windows, columned entrance
      const [x0, x1] = frontage(g, g.range(0.56, 0.62));
      const w = x1 - x0, d = 0.42, y = -d / 2, fh = 0.15, h = fh * 4;
      g.roofed(x0, y, 0, w, d, h, { h: 0.11, hip: hips(g, 0.11) });
      g.windows(x0, y, w, d, 0, h, fh, 0.075, { skip, h: 0.55, w: 0.4 });
      const cx = (x0 + x1) / 2;
      columns(g, cx - 0.12, cx + 0.12, y - 0.05, fh * 1.6, 4);
      g.box(cx - 0.14, y - 0.07, fh * 1.6, 0.28, 0.07, 0.03);
    }
  },
};

// The regional seat (KNV) as a tower: socialist-realist, stepped, with a
// spire and a star; or brutalist on a podium, with a wider crown on top.
export const officeTower = {
  ...COMMON,
  id: 'office-tower',
  name: 'Národní výbor',
  blurb: 'Offices of the administration',
  size: 'Tower',
  tags: ['business', 'office'],
  code: 'NV',
  footprint: [[0, 0]],
  stats: { jobs: 24 },
  agents: 3,
  yards: ['plaza', 'trees'],
  kinds: ['spire', 'crown'],
  draw(g, s) {
    const kind = kindOf(g, s, this.kinds);
    const fh = 0.11;
    if (kind === 'spire') {
      // socialist-realist tower: stepped, with a spire and a star
      const b = 0.32, m = 0.21, t = 0.12;
      const hb = fh * 3, hm = hb + fh * g.int(5, 6), ht = hm + fh * 2;
      g.roofed(-b, -b, 0, 2 * b, 2 * b, hb, { h: 0.04, hip: 0.1 });
      g.windows(-b, -b, 2 * b, 2 * b, 0, hb, fh, 0.08);
      g.box(-m, -m, hb, 2 * m, 2 * m, hm - hb);
      g.windows(-m, -m, 2 * m, 2 * m, hb, hm, fh, 0.07);
      g.box(-t, -t, hm, 2 * t, 2 * t, ht - hm);
      g.windows(-t, -t, 2 * t, 2 * t, hm, ht, fh, 0.06);
      g.lathe(0, 0, ht, [[t * 0.9, 0], [0.03, 0.12], [0.012, 0.3], [0, 0.34]], 4, { phase: 0.5 });
      star(g, 0, 0, ht + 0.37);
    } else {
      // brutalist tower on a podium, with a wider crown on top
      const p = 0.32, sw = 0.2, sd = g.range(0.17, 0.2), hp = fh * 2;
      const h = hp + fh * g.int(8, 9), hc = fh * 1.2;
      g.box(-p, -p, 0, 2 * p, 2 * p, hp);
      g.windows(-p, -p, 2 * p, 2 * p, 0, hp, fh, 0.1, { ribbon: true });
      g.box(-sw, -sd, hp, 2 * sw, 2 * sd, h - hp);
      g.mullions(-sw, -sd, 2 * sw, 2 * sd, hp, h, 0.04);
      g.box(-sw - 0.04, -sd - 0.04, h, 2 * sw + 0.08, 2 * sd + 0.08, hc);
      g.windows(-sw - 0.04, -sd - 0.04, 2 * sw + 0.08, 2 * sd + 0.08, h, h + hc, hc, 0.1, { ribbon: true, h: 0.3 });
      g.line([[0.1, 0.05, h + hc], [0.1, 0.05, h + hc + 0.22]]);
    }
  },
};

// Hotel: the one a town of this size had, on the square, often with the
// restaurant (restaurace) downstairs. Either the old hotel, three storeys
// under a mansard roof (the Slavie, the Grand, the Zlatá hvězda), tall
// restaurant windows either side of the door, a balcony over it and the
// name board under the eaves; or the 30s functionalist one (the Bat'a
// hotels, Avion in Brno): flat roof, white, bands of windows, a glazed
// ground floor under a canopy and a blade sign down the corner. Both join
// the houses either side on a street front.
export const hotel = {
  ...COMMON,
  id: 'hotel',
  name: 'Hotel',
  blurb: 'The hotel on the square',
  tags: ['business', 'hotel'],
  code: 'H',
  footprint: [[0, 0]],
  stats: { jobs: 8 },
  agents: 2,
  yards: ['plaza', 'trees'],
  join: { group: 'street', chance: 0.6 },
  kinds: ['old', 'old', 'functionalist'],
  draw(g, s) {
    const kind = kindOf(g, s, this.kinds);
    if (kind === 'old') {
      const [x0, x1] = frontage(g, g.range(0.6, 0.66));
      const w = x1 - x0, d = 0.44, y = -d / 2, fh = 0.15, h = fh * 3, cx = (x0 + x1) / 2;
      g.roofed(x0, y, 0, w, d, h, { h: 0.05, hip: hips(g, 0.1), mansard: { h: 0.11, inset: 0.05 } });
      g.windows(x0, y, w, d, 0, h, fh, 0.09, { skip: shared(g), from: 1 });
      for (const k of [-1, 1]) frontWindow(g, cx + k * w * 0.3, y, fh * 0.2, w * 0.22, fh * 0.65);
      door(g, cx, y, 0.08, fh * 0.8);
      g.box(cx - 0.08, y - 0.06, fh, 0.16, 0.06, 0.012);                  // balcony
      g.box(cx - w * 0.28, y - 0.012, h - 0.04, w * 0.56, 0.012, 0.03);    // name board
      if (!g.join.left && !g.join.right) flagpole(g, x0 + 0.04, y - 0.08, 0.36);
      return;
    }
    const [x0, x1] = frontage(g, g.range(0.58, 0.64));
    const w = x1 - x0, d = 0.42, y = -d / 2, fh = 0.14, h = fh * 4, cx = (x0 + x1) / 2;
    g.box(x0, y, 0, w, d, h);
    g.windows(x0, y, w, d, 0, fh, fh, 0.1, { ribbon: true, h: 0.7, skip: ['back', ...shared(g)] });
    g.windows(x0, y, w, d, fh, h, fh, 0.09, { ribbon: true, h: 0.45, skip: shared(g) });
    g.box(cx - 0.13, y - 0.07, fh * 0.85, 0.26, 0.07, 0.012);              // canopy
    door(g, cx, y, 0.08, fh * 0.75);
    g.box(x0 + 0.06, y + 0.12, h, w * 0.4, d - 0.2, 0.07);                 // roof room
    if (!g.join.right) g.box(x1 - 0.01, y - 0.06, fh * 1.2, 0.01, 0.05, fh * 2.4); // blade sign
  },
};

// ----- 2×1 -----
// Two dots side by side along the road: local x from about -0.4 to 1.4,
// y from -0.4 to 0.4, front on -y. The way in may come to either dot, so
// there is an entrance near both (x = 0, 1).

// A 70s shopping centre (nákupní středisko): two flat-roofed pavilions
// under one canopy; or two townhouses with shop fronts.
export const jednotaWide = {
  ...COMMON,
  id: 'jednota-wide',
  name: 'Jednota',
  blurb: 'The co-op shop',
  size: 'Wide',
  tags: ['business', 'shop'],
  code: 'J',
  footprint: [[0, 0], [1, 0]],
  stats: { jobs: 6 },
  agents: 2,
  yards: ['parking', 'plaza', 'trees'],
  kinds: ['centre', 'centre', 'townhouses'],
  draw(g, s) {
    const kind = kindOf(g, s, this.kinds);
    if (kind === 'centre') {
      const d = g.range(0.36, 0.4), y = -d / 2, h = 0.17, split = g.range(0.4, 0.6);
      for (const [a, b] of [[-0.32, split - 0.04], [split + 0.04, 1.32]]) {
        g.box(a, y, 0, b - a, d, h);
        g.windows(a, y, b - a, d, 0, h, h, 0.1, { ribbon: true, h: 0.6, skip: ['back'] });
        roofSign(g, (a + b) / 2, y + 0.03, h + 0.03, (b - a) * 0.55);
      }
      g.box(-0.34, y - 0.1, h - 0.03, 1.68, 0.1, 0.02);          // one canopy along both fronts
      g.detailed(1, () => {
        g.solid(0.5, y - 0.08, h / 2);
        for (const x of [-0.3, 0.2, 0.8, 1.3]) g.line([[x, y - 0.08, 0], [x, y - 0.08, h - 0.03]]);
      });
      for (const x of [0.02, 0.98]) door(g, x, y, 0.08, 0.12);
      bench(g, split, y - 0.14, true, -1);
      bikeRack(g, 1.05, 1.28, y - 0.14);
    } else {
      const d = 0.38, y = -d / 2, fh = 0.15, xm = 0.5 + g.range(-0.06, 0.06);
      for (const [a, b, hip] of [[-0.3, xm, [0.12, 0]], [xm, 1.3, [0, 0.12]]]) {
        const h = fh * g.int(2, 3);
        g.roofed(a, y, 0, b - a, d, h, { h: g.range(0.12, 0.15), hip });
        g.windows(a, y, b - a, d, 0, h, fh, 0.09, { from: 1, skip: [hip[0] ? 'right' : 'left'] });
        panel(g, a + 0.05, b - 0.05, y, 0.02, fh * 0.75);
        g.box(a + 0.04, y - 0.05, fh * 0.8, b - a - 0.08, 0.05, 0.015); // awning
      }
    }
  },
};

// The village inn: gable to the street, the brewery's sign board over its
// door, the dance hall (sál) behind a row of tall windows.
export const hospodaWide = {
  ...COMMON,
  id: 'hospoda-wide',
  name: 'Hospoda',
  blurb: 'The pub',
  size: 'Wide',
  tags: ['business', 'pub'],
  code: 'P',
  footprint: [[0, 0], [1, 0]],
  stats: { jobs: 6 },
  agents: 2,
  yards: [], // in the grass as the houses are: no front yard, no path to the road
  draw(g) {
    const d = 0.4, y = -d / 2, w = 0.36, h = 0.19;
    g.roofed(-0.32, y, 0, w, d, h, { h: g.range(0.2, 0.24), ridge: 'y' });
    g.windows(-0.32, y, w, d, 0, h, h, 0.1, { h: 0.4, skip: ['right'] });
    door(g, -0.14, y, 0.07, 0.12);
    nameBoard(g, -0.29, y, 0.13, 0.3, 0.045);
    chimney(g, -0.2, 0.05, h + 0.1, 0.14);
    const hx = 0.04, hw = 1.26, hh = 0.24;
    g.roofed(hx, y + 0.02, 0, hw, d - 0.04, hh, { h: 0.13, hip: [0, 0.1] });
    g.windows(hx, y + 0.02, hw, d - 0.04, 0.03, hh - 0.02, hh - 0.05, 0.16, { w: 0.35, h: 0.85, skip: ['left'] });
    door(g, 1.0, y + 0.02, 0.07, 0.12);
    barrels(g, 1.3, 0.32);
    doorBench(g, -0.25, y - 0.03);
  },
};

// The department store (Prior) of blank panels over a glazed ground floor.
export const storeWide = {
  ...COMMON,
  id: 'store-wide',
  name: 'Obchodní dům',
  blurb: 'The department store',
  size: 'Wide',
  tags: ['business', 'shop'],
  code: 'OD',
  footprint: [[0, 0], [1, 0]],
  stats: { jobs: 48 },
  agents: 5,
  yards: ['plaza', 'trees'],
  draw(g) {
    const fh = 0.11;
    const x0 = -0.34, x1 = 1.34, d = 0.64, y = -0.32, h = fh * g.int(5, 6);
    g.box(x0, y, 0, x1 - x0, d, h);
    g.windows(x0, y, x1 - x0, d, 0, fh, fh, 0.1, { ribbon: true, h: 0.6 });
    g.floors(x0, y, x1 - x0, d, fh, h, fh * 1.35, { inset: 0 });
    g.mullions(x0, y, x1 - x0, d, fh, h, fh * 1.35, 0);
    g.box(x0 - 0.02, y - 0.08, fh, x1 - x0 + 0.04, 0.08, 0.015); // canopy
    g.box(0.1, y + 0.16, h, 0.8, d - 0.32, 0.09);                 // plant room
    roofSign(g, 0.5, y + 0.04, h, 0.5);
  },
};

// A 60s office block with ribbon windows, or the 50s district office (ONV)
// with a columned entrance.
export const officeWide = {
  ...COMMON,
  id: 'office-wide',
  name: 'Národní výbor',
  blurb: 'Offices of the administration',
  size: 'Wide',
  tags: ['business', 'office'],
  code: 'NV',
  footprint: [[0, 0], [1, 0]],
  stats: { jobs: 16 },
  agents: 3,
  yards: ['plaza', 'parking'],
  kinds: ['ribbon', 'district'],
  draw(g, s) {
    const kind = kindOf(g, s, this.kinds);
    if (kind === 'ribbon') {
      const x0 = -0.3, x1 = 1.2, d = g.range(0.34, 0.38), y = -d / 2, fh = 0.12, h = fh * g.int(4, 5);
      g.box(x0, y, 0, x1 - x0, d, h);
      g.windows(x0, y, x1 - x0, d, 0, h, fh, 0.1, { ribbon: true });
      g.box(x0 - 0.02, y - 0.02, h, x1 - x0 + 0.04, d + 0.04, 0.02);
      g.box(x1, y + 0.08, 0, 0.1, 0.14, h + 0.06);                // stair tower
      g.mullions(x1, y + 0.08, 0.1, 0.14, 0, h + 0.06, 0.04);
      for (const x of [0.02, 0.98]) door(g, x, y, 0.07, 0.1);
      aerials(g, x0 + 0.1, x1 - 0.1, y + d * 0.5, h + 0.02, 2);
    } else {
      const x0 = -0.32, x1 = 1.32, d = 0.42, y = -d / 2, fh = 0.15, h = fh * 4;
      g.roofed(x0, y, 0, x1 - x0, d, h, { h: 0.12, hip: 0.14 });
      g.windows(x0, y, x1 - x0, d, 0, h, fh, 0.075, { h: 0.55, w: 0.4 });
      columns(g, 0.3, 0.7, y - 0.05, fh * 1.6, 5);
      g.box(0.28, y - 0.07, fh * 1.6, 0.44, 0.07, 0.03);
      flagpole(g, 0.5, y - 0.07, 0.25 + fh * 1.6);
      for (const x of [0.02, 0.98]) door(g, x, y, 0.06, 0.1);
    }
  },
};

// A brutalist office slab raised on pilotis under a heavy crown, a star on
// its front.
export const officeTowerWide = {
  ...COMMON,
  id: 'office-tower-wide',
  name: 'Národní výbor',
  blurb: 'Offices of the administration',
  size: 'Wide tower',
  tags: ['business', 'office'],
  code: 'NV',
  footprint: [[0, 0], [1, 0]],
  stats: { jobs: 48 },
  agents: 5,
  yards: ['plaza', 'trees'],
  draw(g) {
    const fh = 0.11;
    const lift = 0.12, hc = fh * 1.2, h = lift + fh * g.int(8, 10);
    const x0 = -0.3, x1 = 1.3, d = 0.34, y = -d / 2;
    g.box(0.1, y + 0.07, 0, 0.8, d - 0.14, lift);
    g.mullions(0.1, y + 0.07, 0.8, d - 0.14, 0, lift, 0.05);
    g.detailed(1, () => {
      g.solid(0.5, y + 0.02, lift / 2);
      for (let i = 0; i <= 6; i++) g.line([[x0 + 0.04 + ((x1 - x0 - 0.08) * i) / 6, y + 0.03, 0], [x0 + 0.04 + ((x1 - x0 - 0.08) * i) / 6, y + 0.03, lift]]);
    });
    g.box(x0, y, lift, x1 - x0, d, h - lift);
    g.windows(x0, y, x1 - x0, d, lift, h, fh, 0.1, { ribbon: true });
    g.box(x0 - 0.04, y - 0.04, h, x1 - x0 + 0.08, d + 0.08, hc);
    g.windows(x0 - 0.04, y - 0.04, x1 - x0 + 0.08, d + 0.08, h, h + hc, hc, 0.1, { ribbon: true, h: 0.3 });
    star(g, 0.5, y - 0.045, h + hc / 2);
  },
};

// Pošta a spořitelna, 70s: the post office and the savings bank, glass
// below, panels above, a clock at the corner.
export const postOffice = {
  ...COMMON,
  id: 'post-office',
  name: 'Pošta',
  blurb: 'Post office and savings bank',
  tags: ['business', 'office'],
  code: 'PO',
  footprint: [[0, 0], [1, 0]],
  stats: { jobs: 16 },
  agents: 3,
  yards: ['plaza', 'parking'],
  draw(g) {
    const x0 = -0.3, x1 = 1.3, d = 0.4, y = -d / 2, h0 = 0.16, h = h0 + 0.24;
    g.box(x0, y, 0, x1 - x0, d, h);
    g.windows(x0, y, x1 - x0, d, 0, h0, h0, 0.1, { ribbon: true, h: 0.7, skip: ['back'] });
    g.mullions(x0, y, x1 - x0, d, h0, h, 0.06, { skip: ['back'] });
    g.windows(x0, y, x1 - x0, d, h0, h, 0.12, 0.12, { ribbon: true, h: 0.3, skip: ['back'] });
    g.box(x0 - 0.02, y - 0.08, h0, x1 - x0 + 0.04, 0.08, 0.015); // canopy
    g.box(x1 - 0.01, y - 0.06, h0 + 0.02, 0.01, 0.05, 0.2);      // blade sign
    for (const x of [0.02, 0.98]) door(g, x, y, 0.08, 0.12);
    streetClock(g, 1.37, y + 0.06);
  },
};

// An Interhotel slab on its podium.
export const hotelWide = {
  ...COMMON,
  id: 'hotel-wide',
  name: 'Hotel',
  blurb: 'Rooms for visitors',
  size: 'Wide',
  tags: ['business', 'hotel'],
  code: 'H',
  footprint: [[0, 0], [1, 0]],
  stats: { jobs: 48 },
  agents: 5,
  yards: ['plaza', 'trees'],
  draw(g) {
    const fh = 0.11;
    const hp = fh * 1.3, h = hp + fh * g.int(9, 11), d = 0.24;
    g.box(-0.34, -0.32, 0, 1.68, 0.64, hp);
    g.windows(-0.34, -0.32, 1.68, 0.64, 0, hp, hp, 0.1, { ribbon: true, h: 0.55 });
    g.box(-0.2, -d / 2 + 0.06, hp, 1.4, d, h - hp);
    g.mullions(-0.2, -d / 2 + 0.06, 1.4, d, hp, h, 0.045);
    g.floors(-0.2, -d / 2 + 0.06, 1.4, d, hp, h, fh, { inset: 0 });
    g.box(0.3, -0.02, h, 0.4, 0.16, 0.1);                       // lift room
    for (const x of [-0.2, -0.05, 0.1]) flagpole(g, x, -0.4, 0.4);
    aerials(g, -0.1, 1.1, 0.08, h, 3);
  },
};
