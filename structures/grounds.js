// Fenced grounds: the town cemetery, 2×2 – a graveyard with a lime alley,
// rows of graves, a mourning chapel at the back; Space steps between a
// walled one, one open to the fields, and the old village one, its graves
// scattered as they came, under a few trees, maybe a little room for the
// last rites. People go there for walks
// (residential sim.leisure).

import { tree, bench, door, star, kindOf } from './kit.js';

// ----- cemetery -----

// Graves in rows between x0 and x1, from y0 to y1: a mound outline on the
// ground and, close up, a headstone at the head of each.
export function graves(g, x0, x1, y0, y1) {
  for (let y = y0; y < y1 - 0.06; y += 0.14) {
    for (let x = x0; x < x1 - 0.03; x += 0.08) {
      g.groundPoly([[x, y], [x + 0.04, y], [x + 0.04, y + 0.07], [x, y + 0.07]], { lod: 1 });
      // (each headstone at its own ground, not level with the church or
      // the mourning chapel: Painter.stand)
      const h = g.pick([0.03, 0.04, 0.05]), was = g.level;
      g.stand?.([[x, y + 0.07], [x + 0.04, y + 0.08]]);
      g.detailed(2, () => g.box(x + 0.005, y + 0.07, 0, 0.03, 0.01, h));
      g.level = was;
    }
  }
}

export const cemetery = {
  id: 'cemetery',
  name: 'Cemetery',
  blurb: 'A quiet walk',
  category: 'amenities',
  tags: ['cemetery'],
  code: 'C',
  numbered: false,
  access: 'any',
  footprint: [[0, 0], [1, 0], [0, 1], [1, 1]],
  sim: { destinations: [] },
  plot: { props: 'green', boundary: 0, density: 0.3 },
  stats: { jobs: 1 },
  agents: 0,
  yards: [], // in the grass, no paved way in: its own path among the graves
  //   walled  a low wall all round, a gateway in the middle of the front
  //   open    no wall: the graves end in the grass
  //   scattered  no wall, no rows: the graves where each was dug
  kinds: ['walled', 'open', 'scattered'],
  draw(g, s) {
    const [x0, y0, x1, y1] = [-0.38, -0.3, 1.38, 1.4];
    if (kindOf(g, s, this.kinds) === 'scattered') return scattered(g, x0, y0, x1, y1);
    if (kindOf(g, s, this.kinds) === 'walled') {
      g.box(x0, y0 - 0.03, 0, 0.8, 0.03, 0.08);
      g.box(0.58, y0 - 0.03, 0, x1 - 0.58, 0.03, 0.08);
      for (const x of [0.42, 0.55]) g.box(x - 0.02, y0 - 0.04, 0, 0.05, 0.05, 0.14);
      g.box(x0, y0, 0, 0.03, y1 - y0, 0.08);
      g.box(x1 - 0.03, y0, 0, 0.03, y1 - y0, 0.08);
      g.box(x0, y1 - 0.03, 0, x1 - x0, 0.03, 0.08);
    }
    // the main alley, lined with lindens or spruces, and a cross road
    const kind = g.pick(['spreading', 'spruce']);
    g.groundLine([[0.44, y0], [0.44, 1.05]], { lod: 1 });
    g.groundLine([[0.56, y0], [0.56, 1.05]], { lod: 1 });
    g.groundLine([[x0 + 0.05, 0.5], [x1 - 0.05, 0.5]], { dash: '2 2', lod: 1 });
    for (let y = -0.1; y < 1.0; y += 0.28) for (const x of [0.36, 0.64]) tree(g, x, y, 0.85, kind);
    graves(g, x0 + 0.08, 0.3, y0 + 0.08, 0.42);
    graves(g, 0.7, x1 - 0.06, y0 + 0.08, 0.42);
    graves(g, x0 + 0.08, 0.3, 0.6, 1.0);
    graves(g, 0.7, x1 - 0.06, 0.6, 1.0);
    // mourning chapel at the end of the alley
    g.roofed(0.3, 1.08, 0, 0.4, 0.26, 0.2, { h: 0.18, ridge: 'y', hip: [0, 0.1] });
    door(g, 0.5, 1.08, 0.07, 0.12);
    g.box(0.46, 1.02, 0.2, 0.08, 0.08, 0.1);
    g.lathe(0.5, 1.06, 0.3, [[0.06, 0], [0, 0.12]], 4, { phase: 0.5 });
    // a cross (or a star, for the war graves) in the middle
    if (g.chance(0.8)) {
      g.detailed(1, () => {
        g.solid(0.5, 0.5, 0.1);
        g.line([[0.5, 0.5, 0], [0.5, 0.5, 0.2]], { width: 2.2 });
        g.line([[0.46, 0.5, 0.15], [0.54, 0.5, 0.15]], { width: 2.2 });
      });
    } else {
      g.box(0.46, 0.46, 0, 0.08, 0.08, 0.12);
      star(g, 0.5, 0.5, 0.17, 0.035);
    }
    bench(g, 0.3, 0.5, true, -1);
    bench(g, 0.7, 0.5, true, 1);
  },
};

// One grave: its mound on the ground and, close up, the headstone at its
// head (on its own ground: Painter.stand).
function grave(g, x, y) {
  g.groundPoly([[x, y], [x + 0.04, y], [x + 0.04, y + 0.07], [x, y + 0.07]], { lod: 1 });
  const h = g.pick([0.025, 0.035, 0.045, 0.055]), was = g.level;
  g.stand?.([[x, y + 0.07], [x + 0.04, y + 0.08]]);
  g.detailed(2, () => {
    if (g.chance(0.3)) { // a cross, not a stone
      g.solid(x + 0.02, y + 0.075, h / 2);
      g.line([[x + 0.02, y + 0.075, 0], [x + 0.02, y + 0.075, h + 0.01]], { width: 0.8 });
      g.line([[x + 0.008, y + 0.075, h - 0.006], [x + 0.032, y + 0.075, h - 0.006]], { width: 0.8 });
    } else g.box(x + 0.005, y + 0.07, 0, 0.03, 0.01, h);
  });
  g.level = was;
}

// The old village cemetery: graves where each was dug, gaps between them,
// a trodden path from the front in among them, a few old trees, a bench;
// on some a little room for the last rites at the back, else only a cross.
function scattered(g, x0, y0, x1, y1) {
  const path = [[0.5, y0], [0.46, 0.15], [0.55, 0.6], [0.5, 1.0]];
  g.groundLine(path, { dash: '2 2', lod: 1 });
  const nearPath = (x, y) => Math.abs(x + 0.02 - (y < 0.15 ? 0.48 : y < 0.6 ? 0.46 + (y - 0.15) * 0.2 : 0.55 - (y - 0.6) * 0.12)) < 0.09;
  const trees = [];
  for (let k = 0; k < g.int(3, 5); k++) {
    const tx = g.range(x0 + 0.15, x1 - 0.15), ty = g.range(y0 + 0.15, y1 - 0.35);
    if (nearPath(tx, ty)) continue;
    trees.push([tx, ty]);
    tree(g, tx, ty, g.range(0.8, 1.05), g.pick(['spreading', 'spreading', 'spruce']));
  }
  const room = g.chance(0.6);
  for (let y = y0 + 0.06; y < y1 - 0.12; y += 0.15) {
    for (let x = x0 + 0.05; x < x1 - 0.06; x += 0.1) {
      if (g.chance(0.35)) continue;
      const gx = x + g.range(-0.03, 0.03), gy = y + g.range(-0.04, 0.04);
      if (nearPath(gx, gy) || trees.some(([tx, ty]) => Math.hypot(tx - gx - 0.02, ty - gy - 0.04) < 0.11)) continue;
      if (room && gx > 0.25 && gx < 0.8 && gy > 0.95) continue;
      grave(g, gx, gy);
    }
  }
  if (room) {
    // the little room: a low hut, its door to the path, a cross on its ridge
    g.roofed(0.38, 1.08, 0, 0.26, 0.2, 0.13, { h: 0.11, ridge: 'y' });
    door(g, 0.51, 1.08, 0.06, 0.1);
    g.detailed(1, () => {
      g.solid(0.51, 1.12, 0.27);
      g.line([[0.51, 1.12, 0.24], [0.51, 1.12, 0.31]], { width: 1.4 });
      g.line([[0.49, 1.12, 0.29], [0.53, 1.12, 0.29]], { width: 1.4 });
    });
  } else {
    g.detailed(1, () => {
      g.solid(0.5, 1.05, 0.1);
      g.line([[0.5, 1.05, 0], [0.5, 1.05, 0.2]], { width: 2.2 });
      g.line([[0.46, 1.05, 0.15], [0.54, 1.05, 0.15]], { width: 2.2 });
    });
  }
  bench(g, 0.66, 0.3, true, 1);
}
