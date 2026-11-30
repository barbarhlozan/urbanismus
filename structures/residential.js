// A structure definition. Everything the game knows about a building type
// lives here. Housing: House, Family house, Apartments and Block, each one
// dot or two (the Wide ones) – separate things to build, nothing grows into
// another.
//
//   id          unique key (saved in save files, don't rename casually)
//   name        shown in the UI
//   footprint   grid offsets it occupies, relative to its anchor dot
//               ([[0,0]] = one dot, [[0,0],[1,0],[0,1],[1,1]] = 2×2)
//   sim         agent behaviour: which activity weights its dots use
//               (activities, config.activities), where they work
//               (destinations) and relax (leisure)
//   stats       free-form numbers read by the HUD / future economy
//   agents      how many moving dots it spawns
//   yards       surroundings styles it may get (structures/yards.js)
//   join        { group, chance }: may share walls with its neighbours
//               (see joinSides in structures/index.js and g.join)
//   tilt        true: may stand a little askew when on its own
//               (see tiltOf in structures/index.js and LOOK.tilt)
//   plot        sides and back of the building (structures/plots.js)
//   draw(g,s)   drawing, using the painter API documented in src/render/painter.js.
//               Local units: (0,0,0) is the anchor dot, 1 = one grid step, z is up.
//               The front (door, shop window) goes on the -y side: single-dot
//               buildings are turned so that side faces their road.
//               Use g.pick / g.range / g.chance for variety – they are seeded
//               per building, so each one keeps its look.
//               Keep within about ±0.4 of the footprint dots, and keep separate
//               solids side by side rather than overlapping.

import { door, panel, chimney, aerials, frontage, shared, hips, kindOf, tree, woodpile, wooden } from './kit.js';
import { LOOK } from '../src/render/painter.js';
import { courtSide } from './courts.js';

const FRONT = [0, -1, 0];

// What every home shares.
const HOME = {
  category: 'housing',
  tags: ['residential'],
  code: 'R',
  access: 'any', // a footpath will do: people walk or cycle
  sim: { activities: 'resident', destinations: ['business', 'industrial', 'farm'], leisure: ['park', 'square', 'heritage', 'cemetery'] },
};

// A few windows high up in a street-facing gable (ridge along y).
function gableWindow(g, x, y, z, s = 0.035) {
  panel(g, x - s / 2, x + s / 2, y, z, z + s * 1.3);
}

// One window on the front (-y) wall at depth y, like g.windows() draws
// them: an ink block (LOOK.ink) or an outline. (cx, z): bottom middle.
function frontWindow(g, cx, y, z, w, h) {
  g.line([[cx - w / 2, y, z], [cx + w / 2, y, z], [cx + w / 2, y, z + h], [cx - w / 2, y, z + h], [cx - w / 2, y, z]],
    { facing: FRONT, cls: LOOK.ink ? 'ink' : undefined });
}

// South Bohemian farmstead (Holašovice): a one-storey house with a steep
// gable to the street and its door on the side; a trim along the gable's
// edge, windows in the gable and quoins on the corners. The street front
// one wall up to the roof (no cornice across it at the eaves), its windows
// kept off the corners as on every wall (LOOK.clear). The statek
// (structures/farm.js) has the same house at its street corner: (cx, front)
// its front's middle, `toward` the side its door is on, into the yard.
export function farmstead(g, cx = 0, front = null, toward = null) {
  const picked = g.pick([-1, 1]), side = toward ?? courtSide(g.court) ?? picked; // the side the door is on: local -x or +x, the court's
  const w = g.range(0.26, 0.3), d = g.range(0.42, 0.48), h = g.range(0.15, 0.17), r = g.range(0.26, 0.31);
  const x0 = cx - w / 2, x1 = cx + w / 2, y = front ?? -d / 2;
  g.body = { x0, y0: y, x1, y1: y + d };
  const line = (pts) => g.line(pts, { facing: FRONT });

  // the house: windows to the street (two or three, as they fit), a plinth
  g.roofed(x0, y, 0, w, d, h, { h: r, ridge: 'y' });
  g.windows(x0, y, w, d, 0, h, h, 0.085, { h: 0.42, skip: ['front'] });
  g.windows(x0, y, w, d, 0, h, h, 0.075, { h: 0.38, skip: ['right', 'back', 'left'] });
  line([[x0, y, 0.025], [x1, y, 0.025]]);
  // quoins: short courses up both corners
  for (let z = 0.04; z < h - 0.01; z += 0.03) {
    line([[x0, y, z], [x0 + 0.022, y, z]]);
    line([[x1 - 0.022, y, z], [x1, y, z]]);
  }
  // trim along the gable's edge, windows in the gable
  line([[x0 + 0.02, y, h + 0.012], [cx, y, h + r - 0.035], [x1 - 0.02, y, h + 0.012]]);
  for (const k of [-1, 1]) frontWindow(g, cx + k * w * 0.2, y, h + 0.035, 0.03, 0.045);
  frontWindow(g, cx, y, h + r * 0.5, 0.026, 0.04);
  chimney(g, cx + g.range(-0.02, 0.02), y + d / 2 + g.range(0.02, 0.12), h + r * 0.4, r * 0.75);

  // the door on the side, near the front
  const xd = side > 0 ? x1 : x0, yd = y + d * 0.3;
  g.line([[xd, yd - 0.025, 0], [xd, yd - 0.025, 0.1], [xd, yd + 0.025, 0.1], [xd, yd + 0.025, 0]], { facing: [side, 0, 0], round: LOOK.round.windows });
}

// A chalupa: a low cottage with its gable to the street, the gable boarded
// (svislé bednění, as in the north and east Bohemian villages) over a
// plastered ground floor with two windows; the door from the yard, on the
// long side, and sometimes a lean-to shed behind.
function chalupa(g) {
  const w = g.range(0.26, 0.3), d = g.range(0.4, 0.46), h = g.range(0.14, 0.16), r = g.range(0.22, 0.27);
  const x0 = -w / 2, x1 = w / 2, y = -d / 2;
  const line = (pts) => g.line(pts, { facing: FRONT });
  g.roofed(x0, y, 0, w, d, h, { h: r, ridge: 'y' });
  g.windows(x0, y, w, d, 0, h, h, 0.1, { h: 0.42, skip: ['front'] });
  for (const k of [-1, 1]) frontWindow(g, k * w * 0.22, y, h * 0.32, 0.045, 0.06);
  // the boarded gable: a board along its foot, boards up to the verges
  line([[x0, y, h], [x1, y, h]]);
  g.detailed(1, () => {
    for (let x = x0 + 0.03; x < x1 - 0.02; x += 0.028) {
      const top = h + r * (1 - Math.abs(x) / (w / 2)) - 0.012;
      if (top - h > 0.025) line([[x, y, h + 0.008], [x, y, top]]);
    }
  });
  frontWindow(g, 0, y, h + r * 0.35, 0.026, 0.035); // the loft hatch
  g.body = { x0, y0: y, x1, y1: d / 2 };
  const picked = g.pick([-1, 1]), side = courtSide(g.court) ?? picked, xd = side * w / 2, yd = y + d * g.range(0.55, 0.7);
  g.line([[xd, yd - 0.025, 0], [xd, yd - 0.025, 0.1], [xd, yd + 0.025, 0.1], [xd, yd + 0.025, 0]], { facing: [side, 0, 0], round: LOOK.round.windows });
  chimney(g, 0.02, g.range(-0.05, 0.1), h + r * 0.5, r * 0.6);
  if (g.chance(0.5) && !(side > 0 ? g.court.left : g.court.right)) g.gable(-side * w / 2 - (side > 0 ? 0.14 : 0), d / 2 - 0.2, 0, 0.14, 0.18, 0.11, 0.06); // lean-to shed
}

// A long house with its eaves to the street (okapem do ulice), as in the
// Haná and the Moravian lowlands: half-hipped, one storey, a row of windows
// and the entrance in a gabled porch (žudro) on the street front. The big
// statek (structures/farm.js) has a longer one at its street front: (cx,
// front) its front's middle, `wide` its length, three windows each side.
export function longHouse(g, cx = 0, front = null, wide = null) {
  const w = wide ?? g.range(0.5, 0.58), d = g.range(0.28, 0.32), h = 0.17, r = g.range(0.18, 0.22);
  const x0 = cx - w / 2, x1 = cx + w / 2, y = front ?? -d / 2;
  g.body = { x0, y0: y, x1, y1: y + d };
  g.roofed(x0, y, 0, w, d, h, { h: r, hip: 0.06 }); // half-hipped
  g.windows(x0, y, w, d, 0, h, h, 0.11, { h: 0.4, skip: ['front'] });
  // the porch, off the middle, and windows each side of it
  const xp = cx + g.pick([-1, 1]) * g.range(0.04, 0.08), pw = 0.1, pd = 0.07, ph = 0.13;
  g.roofed(xp - pw / 2, y - pd, 0, pw, pd, ph, { h: 0.06, ridge: 'y' });
  const arch = [];
  for (let i = 0; i <= 6; i++) {
    const t = Math.PI * (1 - i / 6);
    arch.push([xp + Math.cos(t) * 0.03, y - pd, 0.075 + Math.sin(t) * 0.022]);
  }
  g.line([[xp - 0.03, y - pd, 0], ...arch, [xp + 0.03, y - pd, 0]], { facing: FRONT });
  const fs = wide ? [0.25, 0.55, 0.85] : [0.35, 0.75];
  for (const k of [-1, 1]) for (const f of fs) {
    const off = xp - cx, wx = xp + k * (pw / 2 + (w / 2 - pw / 2) * f) * (k * off > 0 ? 0.85 : 1);
    if (wx > x0 + 0.05 && wx < x1 - 0.05) frontWindow(g, wx, y, h * 0.35, 0.04, 0.065);
  }
  chimney(g, cx + g.range(-0.1, 0.1), y + d / 2 + 0.02, h + r * 0.5, r * 0.65);
  if (wide) chimney(g, cx + g.pick([-1, 1]) * w * 0.32, y + d / 2 + 0.02, h + r * 0.5, r * 0.65);
}

// Village houses (stavení): a chalupa with its gable to the street, a
// South Bohemian farmstead with its gable to the street, a long house with
// its eaves to the street.
export const house = {
  id: 'house',
  name: 'House',
  blurb: 'A village house',
  ...HOME,
  tags: [...HOME.tags, 'houses'],
  footprint: [[0, 0]],
  plot: { props: 'house', boundary: 0, density: 0.3 }, // a tree, a shed – fences are the player's
  stats: { residents: 4 },
  agents: 1,
  yards: [], // no front garden or path to the road: the house stands in the grass
  tilt: true,
  // a walled court beside it: between two neighbours, or its own (courts.js)
  join: { group: 'village', chance: 0.6 },
  court: { own: 0.4 },
  kinds: ['street', 'street', 'farmstead', 'farmstead', 'farm'],
  draw(g, s) {
    const kind = kindOf(g, s, this.kinds);
    if (kind === 'farmstead') {
      farmstead(g);
    } else if (kind === 'street') {
      chalupa(g);
    } else {
      longHouse(g);
    }
  },
};

// Windows along one wall, from a to b ([x, y]) with outward normal n:
// `count` windows from z, and with `hood` each under a cornice of its own
// (the šambrána of the upper floor), clear of the window by a pen's width.
function dressedWindows(g, a, b, n, z, count, hood = true, ww = 0.036, wh = 0.066) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  const at = (t, du, zz) => [a[0] + ux * (t + du), a[1] + uy * (t + du), zz];
  for (let i = 0; i < count; i++) {
    const t = len * (i + 0.5) / count;
    g.line([at(t, -ww / 2, z), at(t, ww / 2, z), at(t, ww / 2, z + wh), at(t, -ww / 2, z + wh), at(t, -ww / 2, z)],
      { facing: n, cls: LOOK.ink ? 'ink' : undefined });
    if (hood) g.line([at(t, -ww / 2 - 0.01, z + wh + 0.022), at(t, ww / 2 + 0.01, z + wh + 0.022)], { facing: n });
  }
}

// A line round the walls of a box at height z (a cornice, a belt course,
// the top of the plinth), each wall only where it's seen; `gap` [xa, xb]
// leaves the front open there (a door).
function band(g, x0, y0, x1, y1, z, gap = null) {
  const front = gap ? [[[x0, y0], [gap[0], y0]], [[gap[1], y0], [x1, y0]]] : [[[x0, y0], [x1, y0]]];
  const sides = [...front.map(([p, q]) => [p, q, [0, -1, 0]]), [[x1, y0], [x1, y1], [1, 0, 0]], [[x1, y1], [x0, y1], [0, 1, 0]], [[x0, y1], [x0, y0], [-1, 0, 0]]];
  for (const [p, q, n] of sides) g.line([[...p, z], [...q, z]], { facing: n });
}

// The shed against one side of the house (dir -1: local -x, 1: +x), set
// back behind the front: a kůlna for wood and tools under its own small
// gable to the street, a plank door and a hatch in its front.
function shed(g, dir, edge, y0, y1) {
  const sw = 0.13, sd = (y1 - y0) * 0.6, sh = 0.08, y = y1 - sd;
  const a = dir > 0 ? edge : edge - sw;
  g.roofed(a, y, 0, sw, sd, sh, { h: 0.06, ridge: 'y' });
  const cx = a + sw / 2, line = (pts) => g.line(pts, { facing: FRONT });
  line([[cx - 0.03, y, 0], [cx - 0.03, y, 0.065], [cx + 0.03, y, 0.065], [cx + 0.03, y, 0]]);
  g.detailed(2, () => line([[cx, y, 0.005], [cx, y, 0.06]]));
  frontWindow(g, cx, y, sh + 0.012, 0.02, 0.022);
}

// The family house itself (see familyHouse below), on the dot at the
// origin: square under a pyramid roof (`cube`) or wider under a hip, with
// its shed against one side unless `withShed` is false.
function dressedHouse(g, cube, withShed = true) {
  const w = cube ? g.range(0.36, 0.4) : g.range(0.44, 0.48), d = cube ? w : g.range(0.34, 0.38);
  const fh = 0.135, h = fh * 2 + 0.055, r = cube ? g.range(0.12, 0.15) : g.range(0.13, 0.16);
  const x0 = -w / 2, x1 = w / 2, y0 = -d / 2, y1 = d / 2;
  g.body = { x0, y0, x1, y1 };
  g.roofed(x0, y0, 0, w, d, h, { h: r, hip: cube ? w / 2 : g.range(0.12, 0.15) });
  const front = cube ? 3 : 4, side = cube ? 3 : g.int(3, 4);
  const dx = x0 + w * (cube ? 0.5 : g.pick([0.375, 0.625])); // the door, in a ground-floor bay
  band(g, x0, y0, x1, y1, 0.035, [dx - 0.035, dx + 0.035]); // the stone plinth
  band(g, x0, y0, x1, y1, 0.03 + fh);      // the belt course
  const dir = withShed ? g.pick([-1, 1]) : 0; // the side the shed stands against
  const walls = [[[x0, y0], [x1, y0], [0, -1, 0], front], [[x1, y0], [x1, y1], [1, 0, 0], side],
    [[x1, y1], [x0, y1], [0, 1, 0], front], [[x0, y1], [x0, y0], [-1, 0, 0], side]];
  for (const [i, [p, q, n, count]] of walls.entries()) {
    dressedWindows(g, p, q, n, 0.03 + fh + 0.02, count);
    if (i > 0) { if (!withShed || n[0] !== dir) dressedWindows(g, p, q, n, 0.06, count, false); } // (none behind the shed)
    else {
      // the ground floor to the street: the door in place of a window
      door(g, dx, y0, 0.05, 0.1);
      for (let k = 0; k < count; k++) {
        const cx = x0 + w * (k + 0.5) / count;
        if (Math.abs(cx - dx) > 0.05) dressedWindows(g, [cx - 0.03, y0], [cx + 0.03, y0], n, 0.06, 1, false);
      }
    }
  }
  chimney(g, x0 + w * g.range(0.3, 0.7), 0.04, h, r + 0.05);
  if (withShed) shed(g, dir, dir > 0 ? x1 : x0, y0, y1);
}

// Family houses on the village street, as they stood from the turn of the
// century into the 80s: two storeys, plastered, under a hipped roof, the
// upper windows with cornices over them, a belt course between the
// storeys and a stone plinth (Jestřebice near Bernartice). The cube is
// square under a pyramid roof; the villa is wider, four windows to the
// street under a hipped roof with a ridge. A shed stands against one side,
// set back.
export const familyHouse = {
  id: 'family-house',
  name: 'Family house',
  blurb: 'A family house',
  ...HOME,
  tags: [...HOME.tags, 'houses'],
  footprint: [[0, 0]],
  plot: { props: 'house', boundary: 0, density: 0.3 }, // a tree, a shed – fences are the player's
  stats: { residents: 4 },
  agents: 1,
  yards: [], // no front garden or path to the road: the house stands in the grass
  tilt: true,
  kinds: ['cube', 'cube', 'villa'],
  join: { group: 'village', chance: 0.6 },
  court: { own: 0.4 },
  draw(g, s) {
    // (with a court beside it, its kůlna stands in for the shed)
    dressedHouse(g, kindOf(g, s, this.kinds) === 'cube', !courtSide(g.court));
  },
};

// A výměnek: the little cottage a farmer built at the edge of his yard to
// retire to when the farm passed to his son – one room and a kitchen
// (světnice a kuchyně), a small entrance hall between them, under one low
// roof. Smaller and lower than the houses: two windows where a house has
// three, a door straight off the yard, firewood against the wall. Its own
// little yard: a vegetable bed dug in rows, a fruit tree. (No bench by the
// door: at the map's size its legs read as stilts under the house.)
//   gable  its gable to the street, the gable boarded, the door on the
//          long side, the woodpile behind
//   eaves  its eaves to the street, a window each side of the door, a
//          lean-to woodshed at one end
function vymenekCottage(g, kind) {
  const line = (pts) => g.line(pts, { facing: FRONT });
  if (kind === 'gable') {
    const w = g.range(0.2, 0.22), d = g.range(0.28, 0.31), h = 0.11, r = g.range(0.15, 0.17);
    const x0 = 0, x1 = x0 + w, y0 = -0.16, y1 = y0 + d, cx = (x0 + x1) / 2;
    g.body = { x0, y0, x1, y1 };
    g.roofed(x0, y0, 0, w, d, h, { h: r, ridge: 'y' });
    g.windows(x0, y0, w, d, 0, h, h, 0.1, { h: 0.4, skip: ['front', 'left'] });
    for (const k of [-1, 1]) frontWindow(g, cx + k * w * 0.22, y0, h * 0.32, 0.04, 0.055);
    line([[x0, y0, h], [x1, y0, h]]);
    g.detailed(1, () => {
      for (let x = x0 + 0.03; x < x1 - 0.02; x += 0.028) {
        const top = h + r * (1 - Math.abs(x - cx) / (w / 2)) - 0.012;
        if (top - h > 0.025) line([[x, y0, h + 0.008], [x, y0, top]]);
      }
    });
    // to the yard (local -x): a window and the door
    const side = [-1, 0, 0], yw = y0 + d * 0.22, yd = y0 + d * 0.62;
    g.line([[x0, yw - 0.02, 0.035], [x0, yw + 0.02, 0.035], [x0, yw + 0.02, 0.09], [x0, yw - 0.02, 0.09], [x0, yw - 0.02, 0.035]],
      { facing: side, cls: LOOK.ink ? 'ink' : undefined });
    g.line([[x0, yd - 0.024, 0], [x0, yd - 0.024, 0.095], [x0, yd + 0.024, 0.095], [x0, yd + 0.024, 0]], { facing: side, round: LOOK.round.windows });
    chimney(g, cx + 0.01, y0 + d * 0.55, h + r * 0.45, r * 0.55, 0.04);
    woodpile(g, cx, y1 + 0.035, true);
    return;
  }
  const w = g.range(0.32, 0.35), d = g.range(0.21, 0.23), h = 0.11, r = g.range(0.12, 0.14);
  const x0 = -0.3, x1 = x0 + w, y0 = 0.02, y1 = y0 + d;
  g.body = { x0, y0, x1, y1 };
  g.roofed(x0, y0, 0, w, d, h, { h: r, hip: 0.05 }); // half-hipped
  g.windows(x0, y0, w, d, 0, h, h, 0.1, { h: 0.4, skip: ['front'] });
  const dx = x0 + w * g.pick([0.38, 0.62]);
  door(g, dx, y0, 0.048, 0.095);
  for (const k of [-1, 1]) frontWindow(g, dx + k * w * 0.27, y0, h * 0.32, 0.04, 0.055);
  chimney(g, dx + 0.02, y0 + d / 2, h + r * 0.4, r * 0.65, 0.04);
  // the lean-to woodshed against the right end, open to the front, logs in it
  const sx = x1, sw = 0.1, sh = 0.075;
  g.box(sx, y0 + 0.03, 0, sw, d - 0.03, 0.006);
  wooden(g, () => g.roofed(sx, y0 + 0.03, 0, sw, d - 0.03, sh, { h: 0.025, ridge: 'y' }));
  g.detailed(2, () => {
    for (let z = 0.012; z < sh - 0.01; z += 0.014) line([[sx + 0.012, y0 + 0.03, z], [sx + sw - 0.012, y0 + 0.03, z]]);
  });
}

export const vymenek = {
  id: 'vymenek',
  name: 'Výměnek',
  blurb: 'A retirement cottage',
  ...HOME,
  footprint: [[0, 0]],
  plot: { props: 'garden', boundary: 0.8, kinds: ['fence'], density: 0.2 },
  stats: { residents: 1 },
  agents: 1,
  yards: [],
  tilt: true,
  kinds: ['gable', 'eaves'],
  draw(g, s) {
    const kind = kindOf(g, s, this.kinds);
    vymenekCottage(g, kind);
    // the vegetable bed, dug in rows, in front or beside the cottage
    const [bx0, bx1, by0, by1] = kind === 'gable' ? [-0.32, -0.1, -0.32, -0.08] : [0.06, 0.3, -0.32, -0.12];
    g.groundPoly([[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]], { lod: 1 });
    for (let x = bx0 + 0.04; x < bx1 - 0.02; x += 0.04) g.groundLine([[x, by0 + 0.02], [x, by1 - 0.02]], { dash: '3 2', lod: 2 });
    tree(g, kind === 'gable' ? -0.26 : 0.3, 0.26, 0.8, 'spreading');
  },
};

// Town blocks: pre-war tenements (mansard or hipped), 50s blocks,
// narrow gabled burgher houses. Neighbours often share walls and
// form a street front.
export const apartments = {
  id: 'apartments',
  name: 'Apartments',
  blurb: 'Tenements and town blocks',
  ...HOME,
  footprint: [[0, 0]],
  plot: { props: 'green', boundary: 0.3, kinds: ['hedge'], density: 0.4 },
  stats: { residents: 12 },
  agents: 2,
  yards: ['garden', 'trees', 'plaza'],
  join: { group: 'street', chance: 0.75 },
  draw(g) {
    const joined = g.join.left || g.join.right;
    const kind = g.pick(joined ? ['tenement', 'tenement', 'sorela', 'burgher'] : ['tenement', 'sorela', 'burgher', 'block']);
    const skip = shared(g);
    if (kind === 'burgher') {
      // two narrow houses, gables to the street, different heights
      const [x0, x1] = frontage(g, 0.62);
      const d = 0.44, y = -d / 2, fh = 0.13;
      const mid = (x0 + x1) / 2 + g.range(-0.04, 0.04);
      for (const [a, b] of [[x0, mid], [mid, x1]]) {
        const h = fh * g.int(3, 4), r = g.range(0.16, 0.22);
        g.roofed(a, y, 0, b - a, d, h, { h: r, ridge: 'y' });
        g.windows(a, y, b - a, d, 0, h, fh, 0.08, { skip: ['left', 'right'] });
        gableWindow(g, (a + b) / 2, y, h + r * 0.3);
      }
      panel(g, x0 + 0.04, mid - 0.04, y, 0.02, fh * 0.8); // shop front below
      return;
    }
    if (kind === 'block') {
      // free-standing town villa block
      const s = g.range(0.5, 0.56), h = 0.13 * 3;
      g.roofed(-s / 2, -s / 2, 0, s, s, h, { h: 0.12, hip: s / 2 });
      g.windows(-s / 2, -s / 2, s, s, 0, h, 0.13, 0.09);
      chimney(g, 0.1, 0.05, h, 0.16);
      door(g, 0, -s / 2);
      return;
    }
    const [x0, x1] = frontage(g, g.range(0.56, 0.64));
    const w = x1 - x0, d = g.range(0.4, 0.46), y = -d / 2;
    if (kind === 'tenement') {
      const fh = 0.13, h = fh * g.int(4, 5);
      if (g.chance(0.5)) g.roofed(x0, y, 0, w, d, h, { h: 0.05, hip: hips(g, 0.1), mansard: { h: 0.1, inset: 0.05 } });
      else g.roofed(x0, y, 0, w, d, h, { h: g.range(0.13, 0.17), hip: hips(g, 0.14) });
      g.windows(x0, y, w, d, 0, h, fh, 0.085, { skip });
      door(g, g.range(x0 + 0.1, x1 - 0.1), y, 0.07, fh * 0.8);
      chimney(g, x0 + w * g.range(0.2, 0.8), y + d * 0.7, h, 0.17);
    } else {
      // 50s block: hipped roof, taller storeys, a framed entrance
      const fh = 0.14, h = fh * 4;
      g.roofed(x0, y, 0, w, d, h, { h: 0.12, hip: hips(g, 0.12) });
      g.windows(x0, y, w, d, 0, h, fh, 0.1, { skip, from: 1 });
      g.floors(x0, y, w, d, 0, fh * 1.05, fh, { skip });
      const cx = (x0 + x1) / 2;
      panel(g, cx - 0.06, cx + 0.06, y, 0, fh * 1.4);
      door(g, cx, y, 0.06, fh * 0.8);
    }
  },
};

// Prefab panel housing: long slabs built in sections (joined
// neighbours make one long block, sections slightly offset) and
// point towers.
export const block = {
  id: 'block',
  name: 'Block',
  blurb: 'Prefab panel housing',
  ...HOME,
  footprint: [[0, 0]],
  plot: { props: 'estate', boundary: 0.2, kinds: ['hedge'], density: 0.4 },
  stats: { residents: 32 },
  agents: 3,
  yards: ['plaza', 'trees', 'parking', 'garages'],
  join: { group: 'slab', chance: 0.85 },
  draw(g) {
    const joined = g.join.left || g.join.right;
    const kind = joined ? 'slab' : g.pick(['slab', 'slab', 'point']);
    const fh = 0.1, skip = shared(g);
    const machineRoom = (x, y, z) => g.box(x - 0.07, y - 0.05, z, 0.14, 0.1, 0.07);
    if (kind === 'slab') {
      const [x0, x1] = frontage(g, 0.92);
      const w = x1 - x0, d = 0.46, y = -d / 2 + (joined ? g.pick([-0.04, 0, 0.04]) : 0);
      const h = fh * (joined ? g.pick([8, 8, 12]) : g.int(8, 12));
      g.box(x0, y, 0, w, d, h);
      g.windows(x0, y, w, d, 0, h, fh, 0.105, { skip, w: 0.5, from: 1 });
      g.floors(x0, y, w, d, 0, h, fh, { skip, inset: 0 });
      // loggia strip up the front
      for (const lx of [(x0 + x1) / 2 - 0.06, (x0 + x1) / 2 + 0.06]) g.line([[lx, y, fh], [lx, y, h]], { facing: [0, -1, 0] });
      machineRoom((x0 + x1) / 2, y + d / 2, h);
      aerials(g, x0 + 0.08, x1 - 0.08, y + d * 0.6, h, 3);
      g.box((x0 + x1) / 2 - 0.08, y - 0.06, 0.08, 0.16, 0.06, 0.015); // entrance canopy
    } else {
      const sx = g.range(0.4, 0.44), sy = g.range(0.24, 0.28), h = fh * g.int(12, 14);
      g.box(-sx, -sy, 0, 2 * sx, 2 * sy, h);
      g.windows(-sx, -sy, 2 * sx, 2 * sy, 0, h, fh, 0.1, { w: 0.5, from: 1 });
      g.floors(-sx, -sy, 2 * sx, 2 * sy, 0, h, fh, { inset: 0 });
      machineRoom(0, 0, h);
      aerials(g, -sx + 0.05, sx - 0.05, sy * 0.5, h, 2);
      g.box(-0.08, -sy - 0.06, 0.08, 0.16, 0.06, 0.015);
    }
  },
};

// ----- 2×1 -----
// Two dots side by side along the road: local x from about -0.4 to 1.4,
// y from -0.4 to 0.4, front on -y. The player turns it to face the road.
// The way in may come to either dot, so there is a door near both (x = 0, 1).

// Balconies on the front (-y) wall at depth y: one at each x, every storey
// `fh` from z0 up to z1.
function balconies(g, xs, y, z0, z1, fh) {
  g.detailed(2, () => {
    for (let z = z0; z < z1 - 1e-6; z += fh) {
      for (const x of xs) g.box(x - 0.05, y - 0.035, z, 0.1, 0.035, 0.03);
    }
  });
}

// A barn (stodola): boarded, a tall roof along x, from x0 to x1 with its
// front on y, d deep; double doors (vrata) to the yard at each of `doors`
// (their middles). The farmstead's on the next plot, the statek's across
// its yard and the stodola standing on its own (structures/farm.js);
// `roof` as g.roofed's (a half-hip: { hip }); `through`: doors at the back too.
export function barn(g, x0, x1, y, d, h, r, doors, roof = {}, through = false) {
  const line = (pts) => g.line(pts, { facing: FRONT }), dw = 0.18, dh = Math.min(0.15, h - 0.02);
  g.roofed(x0, y, 0, x1 - x0, d, h, { h: r, ...roof });
  for (const dx of doors) {
    line([[dx - dw / 2, y, 0], [dx - dw / 2, y, dh], [dx + dw / 2, y, dh], [dx + dw / 2, y, 0]]);
    line([[dx, y, 0], [dx, y, dh]]);
    // (through the barn: the same doors at the back)
    if (through) g.line([[dx - dw / 2, y + d, 0], [dx - dw / 2, y + d, dh], [dx + dw / 2, y + d, dh], [dx + dw / 2, y + d, 0]], { facing: [0, 1, 0] });
  }
  g.detailed(1, () => {
    for (let x = x0 + 0.04; x < x1 - 0.02; x += 0.04) {
      if (doors.every((dx) => Math.abs(x - dx) > dw / 2 + 0.01)) line([[x, y, 0.01], [x, y, h - 0.01]]);
    }
  });
}

// Semi-detached houses (dvojdomek) under one roof, a village house with
// its eaves to the street and the barn under the same ridge, a farmstead
// with its barn (stodola) beside it on the second plot, and a chalupa with
// a little field (záhumenek) for potatoes and vegetables.
export const houseWide = {
  id: 'house-wide',
  name: 'House',
  blurb: 'Houses, two plots',
  size: 'Wide',
  ...HOME,
  tags: [...HOME.tags, 'houses'],
  footprint: [[0, 0], [1, 0]],
  plot: { props: 'house', boundary: 0, density: 0.3 }, // a tree, a shed – fences are the player's
  stats: { residents: 8 },
  agents: 2,
  yards: [], // no front garden or path to the road: the house stands in the grass
  kinds: ['twin', 'longhouse', 'barn', 'field'],
  fields: { field: [[0.68, 1.1, -0.08, 0.28, 0.05]] }, // the patch behind the chalupa, where they hoe (sim/agents.js, fieldsOf)
  draw(g, s) {
    const kind = kindOf(g, s, this.kinds);
    const line = (pts) => g.line(pts, { facing: FRONT });
    if (kind === 'barn') {
      // the farmstead, and its barn across the back of the next plot:
      // boarded, a tall roof along the street, double doors to the yard
      farmstead(g);
      barn(g, 0.6, 1.4, -0.02, 0.4, 0.17, 0.2, [0.5 + g.range(0.42, 0.58)]);
      tree(g, g.range(0.75, 1.25), -0.3, 0.9, 'spreading');
    } else if (kind === 'field') {
      // the chalupa, and behind it on the next plot a small patch dug in
      // rows, a fruit tree at its corner
      chalupa(g);
      const [x0, x1, y0, y1] = this.fields.field[0];
      g.groundPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { lod: 1 });
      for (let x = x0 + 0.05; x < x1 - 0.025; x += 0.05) g.groundLine([[x, y0 + 0.025], [x, y1 - 0.025]], { dash: '3 2', lod: 2 });
      tree(g, g.pick([x0 - 0.06, x1 + 0.08]), g.range(-0.3, -0.2), 0.8, 'spreading');
    } else if (kind === 'twin') {
      const w = g.range(0.96, 1.04), d = g.range(0.36, 0.4), h = 0.28, r = g.range(0.1, 0.13);
      const x0 = 0.5 - w / 2, y = -d / 2;
      g.roofed(x0, y, 0, w, d, h, { h: r, hip: g.range(0.14, 0.2) });
      g.windows(x0, y, w, d, 0, h, h / 2, 0.11, { h: 0.4 });
      g.line([[0.5, y, 0], [0.5, y, h]], { facing: FRONT });              // party wall
      for (const x of [x0 + 0.07, x0 + w - 0.07]) door(g, x, y, 0.06, 0.11);
      for (const x of [0.3, 0.7]) chimney(g, x, 0.04, h, r + 0.05);
      if (g.chance(0.5)) g.box(x0 + w, y + 0.12, 0, 0.16, d - 0.12, 0.11); // garage
    } else {
      // house on the left, barn on the right, one long ridge
      const d = g.range(0.32, 0.36), y = -d / 2, h = 0.17, r = g.range(0.18, 0.22);
      const x0 = -0.32, xm = x0 + g.range(0.7, 0.8), x1 = 1.3;
      g.roofed(x0, y, 0, xm - x0, d, h, { h: r, hip: [0.07, 0] });
      g.windows(x0, y, xm - x0, d, 0, h, h, 0.11, { h: 0.4, skip: ['right'] });
      door(g, x0 + 0.1, y, 0.06, 0.11);
      chimney(g, (x0 + xm) / 2, 0.02, h + r * 0.5, r * 0.65);
      g.roofed(xm, y, 0, x1 - xm, d, h + 0.02, { h: r, hip: [0, 0.07] });
      g.line([[x1 - 0.32, y, 0], [x1 - 0.32, y, 0.15], [x1 - 0.1, y, 0.15], [x1 - 0.1, y, 0]], { facing: FRONT });
      g.detailed(2, () => g.line([[x1 - 0.32, y, 0], [x1 - 0.1, y, 0.15]], { facing: FRONT }));
      door(g, xm + 0.1, y, 0.06, 0.11);
    }
  },
};

// Town blocks two plots long: a 50s block with two entrances, a pair
// of tenements of different heights, an early-60s block with
// balconies under a low roof.
export const apartmentsWide = {
  id: 'apartments-wide',
  name: 'Apartments',
  blurb: 'Town blocks, two plots',
  size: 'Wide',
  ...HOME,
  footprint: [[0, 0], [1, 0]],
  plot: { props: 'green', boundary: 0.3, kinds: ['hedge'], density: 0.4 },
  stats: { residents: 24 },
  agents: 3,
  yards: ['garden', 'trees', 'plaza'],
  kinds: ['sorela', 'tenements', 'balconies'],
  draw(g, s) {
    const kind = kindOf(g, s, this.kinds);
    const x0 = -0.32, x1 = 1.32, w = x1 - x0;
    if (kind === 'sorela') {
      const fh = 0.14, h = fh * 4, d = g.range(0.4, 0.44), y = -d / 2;
      g.roofed(x0, y, 0, w, d, h, { h: 0.13, hip: 0.14 });
      g.windows(x0, y, w, d, 0, h, fh, 0.1, { from: 1 });
      g.floors(x0, y, w, d, 0, fh * 1.05, fh);
      g.line([[x0 - 0.01, y, h - 0.02], [x1 + 0.01, y, h - 0.02]], { facing: FRONT }); // cornice
      for (const cx of [0.05, 0.95]) {
        panel(g, cx - 0.06, cx + 0.06, y, 0, fh * 1.4);
        door(g, cx, y, 0.06, fh * 0.8);
      }
      for (const cx of [0.25, 0.75]) chimney(g, cx, y + d * 0.7, h, 0.16);
    } else if (kind === 'tenements') {
      const d = g.range(0.4, 0.46), y = -d / 2, fh = 0.13, xm = 0.5 + g.range(-0.08, 0.08);
      const mansard = g.chance(0.5);
      for (const [a, b, hip, skip, dx] of [[x0, xm, [0.12, 0], ['right'], 0.05], [xm, x1, [0, 0.12], ['left'], 0.95]]) {
        const h = fh * g.int(4, 5);
        if (mansard) g.roofed(a, y, 0, b - a, d, h, { h: 0.05, hip, mansard: { h: 0.1, inset: 0.05 } });
        else g.roofed(a, y, 0, b - a, d, h, { h: g.range(0.13, 0.17), hip });
        g.windows(a, y, b - a, d, 0, h, fh, 0.085, { skip });
        door(g, dx, y, 0.07, fh * 0.8);
        chimney(g, (a + b) / 2, y + d * 0.7, h, 0.17);
      }
    } else {
      const fh = 0.12, h = fh * 4, d = 0.36, y = -d / 2;
      g.roofed(x0, y, 0, w, d, h, { h: 0.06 });
      g.windows(x0, y, w, d, 0, h, fh, 0.1, { w: 0.5 });
      g.floors(x0, y, w, d, 0, h, fh, { inset: 0 });
      balconies(g, [-0.12, 0.3, 0.7, 1.12], y, fh, h, fh);
      for (const cx of [0.05, 0.95]) {
        door(g, cx, y, 0.06, fh * 0.8);
        g.box(cx - 0.06, y - 0.05, 0.1, 0.12, 0.05, 0.012); // canopy
      }
      aerials(g, x0 + 0.1, x1 - 0.1, 0, h + 0.03, 3);
    }
  },
};

// A prefab panel slab in two sections, the second a step back and
// sometimes taller, with an entrance and a lift room to each.
export const blockWide = {
  id: 'block-wide',
  name: 'Block',
  blurb: 'Panel slab, two plots',
  size: 'Wide',
  ...HOME,
  footprint: [[0, 0], [1, 0]],
  plot: { props: 'estate', boundary: 0.2, kinds: ['hedge'], density: 0.4 },
  stats: { residents: 64 },
  agents: 5,
  yards: ['plaza', 'trees', 'parking', 'garages'],
  draw(g) {
    const fh = 0.1, d = 0.46;
    const floors = g.pick([[8, 8], [8, 8], [12, 12], [8, 12], [12, 8]]);
    const step = g.pick([0, 0.04, -0.04]);
    [[-0.46, 0.5, 0], [0.5, 1.46, step]].forEach(([a, b, dy], i) => {
      const w = b - a, y = -d / 2 + dy, h = fh * floors[i];
      const skip = [i === 1 && !dy && floors[0] >= floors[1] ? 'left' : null, i === 0 && !step && floors[1] >= floors[0] ? 'right' : null].filter(Boolean);
      g.box(a, y, 0, w, d, h);
      g.windows(a, y, w, d, 0, h, fh, 0.105, { skip, w: 0.5, from: 1 });
      g.floors(a, y, w, d, 0, h, fh, { skip, inset: 0 });
      const cx = (a + b) / 2;
      for (const lx of [cx - 0.06, cx + 0.06]) g.line([[lx, y, fh], [lx, y, h]], { facing: FRONT });
      g.box(cx - 0.07, y + d / 2 - 0.05, h, 0.14, 0.1, 0.07); // lift room
      aerials(g, a + 0.08, b - 0.08, y + d * 0.6, h, 2);
      g.box(cx - 0.08, y - 0.06, 0.08, 0.16, 0.06, 0.015);   // entrance canopy
    });
  },
};
