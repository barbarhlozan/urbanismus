// The drawing API that structure and feature files use (the `g` argument of
// their draw(g, instance) function).
//
// Coordinates are LOCAL world units: (0, 0, 0) is the object's grid dot on
// the ground, one grid step = 1, z is up. The painter projects to isometric
// SVG, hides back faces and depth-sorts solids, so drawings are written once
// and look right from every camera rotation.
//
// Primitives
//   g.box(x, y, z, w, d, h, opts)            axis-aligned block
//   g.prism(base[[x,y]…], z0, z1, opts)      any convex CCW footprint, extruded
//                                            (opts.gables: { side: { peak } | { top: [[t, z]…] } } –
//                                            walls rising past z1 as one face, see _walls; a box's
//                                            sides are 0 front (-y), 1 right, 2 back, 3 left)
//   g.gable(x, y, z, w, d, h, roofH, opts)   block with a pitched roof (ridge along x)
//   g.gableY(x, y, z, w, d, h, roofH, opts)  same, ridge along y
//   g.roofed(x, y, z, w, d, h, roof, opts)   block with a hip / gable / pyramid /
//                                            mansard / flat roof (see the method)
//   g.lathe(x, y, z, [[r, h]…], sides, opts) solid of revolution (domes, spires, towers;
//                                            opts.smooth: outline only, no facet edges)
//   g.vault(x, y, z, w, d, h, rise, segs, opts) block with a barrel-vault roof (opts.alongY)
//   g.face([[x,y,z]…], opts)                 single polygon, CCW seen from outside
//                                            (opts.shade = false: not hatched when turned from
//                                            the sun, as a wall is – washing on a line)
//   g.line([[x,y,z]…], opts)                 polyline; opts.facing = normal to hide it with its wall,
//                                            opts.wobble scales the hand-drawn wobble (1 = normal)
//   g.disc(x, y, z, r, opts)                 screen-facing circle (e.g. tree crowns)
//   g.shape(x, y, z, [[u,v]…], opts)         screen-facing polygon, u right / v up, in grid units
//                                            (opts.smooth: a rounded outline through the points' midpoints)
//   g.strokes(x, y, z, [[[u,v]…]…], opts)    screen-facing polylines (one <path>), e.g. tree glyphs
//   g.strokeGroups([{x, y, z, lines}…], opts) the same for several anchors, still one <path>
//   g.solid(x, y, z)                         start a new depth-sorted group manually
//   g.onTop()                                the solid just drawn rests on the ones before it
//   g.stand([[x,y]…])                        what follows stands at the highest ground under
//                                            these points (on uneven ground, see `relief`)
//   g.cylinder(x, y, z, r, h, sides, opts)   upright polygonal cylinder (chimneys, silos)
//
// Shadows – a wall turned away from the sun gets hatched, and from where
// it stands on the ground it casts a hatched shadow (render/shadows.js;
// opts.shadow = false: neither for this face).
//
// Ground drawing – flat linework at z = 0 (lawns, paving, parking lines,
// paths). It goes to a separate layer under roads and buildings, so it never
// covers anything standing up:
//   g.groundLine([[x,y]…], opts)             polyline
//   g.groundPoly([[x,y]…], opts)             closed outline (opts.fill for hatching, e.g. 'url(#hatch-water)')
//   g.groundCircle(x, y, r, opts)            circle on the ground
//   g.groundCurve([x,y], [cx,cy], [x,y], opts)  quadratic curve (winding paths)
//
// Facade helpers – call right after the box they decorate:
//   g.floors(x, y, w, d, z0, z1, step)       horizontal lines around the box every `step`
//   g.mullions(x, y, w, d, z0, z1, step)     vertical lines on every side, about `step` apart
//   g.windows(x, y, w, d, z0, z1, step, spacing, opts)  a window per bay and storey
//   All three take opts.skip: sides to leave blank (walls shared when joined).
//
// Site – for structures with `site: true` (parks, squares), g.site is the
// ground they may fill, in local coordinates: { x0, y0, x1, y1 } (bounding
// box) and `outline` (polygon). It reaches the road – following its curves –
// where there is a road, and merges with neighbouring sites.
//
// Detail levels (LOD) – everything drawn gets a detail level, and the
// renderer hides levels above what the current zoom needs:
//   0 always shown · 1 hidden when far · 2 shown only close up
// g.lod sets the default for what follows; opts.lod overrides it. Lines on
// walls (opts.facing), floors and mullions are level 2 automatically.
//
// Facing – g.facing([nx, ny, nz]) is true when a surface with that local
// normal is turned towards the viewer.
//
// Free space – g.free(x, y, r) is false where a footpath or road is within r
// (footpaths have priority over lots). Props in kit.js check it themselves.
//
// Joins – g.join = { left, right }: true where this building shares a wall
// with its neighbour on the local -x (left) / +x (right) side. Draw up to
// x = ∓0.5 there (structures opt in with `join`, see structures/index.js).
//
// Courts – g.court = { left, right }: 'shared', 'own' or null where a
// village house has a walled yard beside it (structures/courts.js), drawn
// by the renderer; the house sets g.body to its walls for the court to meet.
//
// Spots – g.spot(x, y, dir) marks a parking stall (painter.spots, world
// [x, y, angle]): the cars that drive in park there (src/sim/cars.js).
//
// Variation – seeded per building, so the same building always looks the same:
//   g.random()          0..1
//   g.range(min, max)   number in [min, max)
//   g.int(min, max)     integer in [min, max]
//   g.pick([a, b, c])   one element
//   g.chance(p)         true with probability p
//
// opts: { fill, stroke, width, dash } – colors are palette names from theme.js
// ('fg', 'bg', …) or literal CSS colors. Defaults come from styles.css.

import { rotateQuarter } from './camera.js';
import { color } from '../theme.js';
import { mulberry32 } from '../core/random.js';
import { convexHull } from '../core/geom2d.js';
import { MinHeap } from '../core/heap.js';
import { siteWalks } from '../roads/siteWalks.js';
import { windowFate, letGo } from './decay.js';
import { SUN, sunFor, tierOf, tierClass, penClass, awayFrom, strokeShare, wallStrokes, hash } from './shadows.js';
import { SUN_FREE, wallDir, strokeLevel } from './sunFree.js';

const r2 = (n) => Math.round(n * 100) / 100;
// A tone scheme or the coloured sketch (theme.js, `tone` / `tint`) is on:
// faces get classes for their paint (Painter._wash).
const washOn = () => typeof document !== 'undefined' && /\b(tone|tint)\b/.test(document.documentElement.className);
// A scheme drawn clean (theme.js `clean`): the hand's wobble, overshoots
// and tilt cut to these shares.
const cleanOn = () => typeof document !== 'undefined' && document.documentElement.classList.contains('clean');
// (house-lab.html sets these live)
export const CLEAN = { wobble: 0.15, tilt: 0.15, overshoot: 0 };
// …and a Painted one (`painted`): windows as small dark arches (Painter.line)
const paintedOn = () => typeof document !== 'undefined' && document.documentElement.classList.contains('painted');
// Photos (a perspective camera): roof hatching at most this many px apart
// on the picture; windows are drawn open, as frames (Painter._window), with
// their glazing bars from this many px wide and a sill from `PHOTO_SILL`;
// a shaded wall's strokes (Painter._shade) this many px apart where it is
// turned right away from the sun, further apart the less it is
const PHOTO_HATCH = 5;
const PHOTO_PANE = 3.5;
const PHOTO_SILL = 5;
const PHOTO_WALL = 3;
// A photo's hand, looser than the map's (set with the user for buildings,
// LOOK): its lines `wobble` times as unsteady
export const PHOTO_HAND = { wobble: 1.7 };
// Chimneys standing on the roof's own slope (Painter.onRoof): in photos
// always, on the map with `map`
export const ROOF_STACKS = { map: true, rise: 2.2 };
// …and how they are drawn there: 'even' all of them, evenly; 'loose' by
// hand, as the roofs are – each its own length, a little askew; 'none' not
// at all (the photo is drawn without shade on the walls)
export const PHOTO_SHADE = { walls: 'none', askew: 0.12, ragged: 0.35 };
// The light a lit window low on its wall throws on the ground in front of
// it at night (Painter._window, Renderer.renderLights): from windows whose
// sill is at most `below` up the wall (grid units), `reach` out from the
// wall, widening by `widen` of the window's width to each side.
const SPILL = { below: 0.2, reach: 0.22, widen: 0.6 };
// A drawing's roof paint (r0–3, styles.css) by its paint number (0–11),
// so some roofs are commoner than others: in Countryside, as in a Czech
// village of the 60s–80s, clay tiles (r0) on 5 in 12, grey eternit (r2)
// on 4, weathered tiles (r1) on 2, tar paper (r3, a wooden building) on 1
export const ROOF_OF = [0, 2, 0, 1, 2, 0, 3, 0, 2, 1, 0, 2];

// how near the ground (local z) a wall's foot is taken to stand on it
const ON_GROUND = 0.03;

// A cellar storey showing where the ground falls away under a building
// (Painter._cellar): only in walls at least `wall` high and `len` long;
// windows `window` [w, h] every `bay`, their tops `under` the floor; a door
// `door` [w, h], `corner` in from the end where the wall is deepest.
const CELLAR = { wall: 0.13, len: 0.15, window: [0.03, 0.026], bay: 0.13, under: 0.018, door: [0.055, 0.09], corner: 0.07 };

// Global look knobs (gallery.html toggles them to compare):
//   eave    how far pitched roofs overhang the walls (0 = flush)
//   fascia  depth of the eave board under the roof edge
//   sill    window sills
//   tall    windows proportioned upright (about 2:3) instead of square
//   sketch  hand-drawn wobble, in scene px at tile 32 (0 = ruler straight)
//   overshoot  with sketch: edges run on past corners by about this much (scene px at tile 32)
//   ink     windows as solid blocks of ink instead of outlines
//   open    with ink, the map draws windows open too, as in photos: a
//           frame, and close up its glazing bars (Painter._window)
//   thin    with ink: this many times fewer windows along a wall (1 = every bay)
//   pane    with open: glazing bars in windows from this many scene px wide
//           (at zoom 1; they show only close up, see Painter._window)
//   hatch   pencil strokes down pitched roofs, this far apart (0 = none)
//   ground  a stroke along the foot of each building, running past its corners by about this much
//   floors  draw g.floors() lines (storey bands); off for the sparer sketch look
//   roads   how far roads, paths and what moves on them stray from the ruler
//           line, in grid units (0 = straight; see wobble())
//   tilt    houses stand askew by up to this many degrees either way (types
//           with `tilt: true`, see tiltOf in structures/index.js; 0 = square)
//   clear   windows stand at least this far from a wall's corners (grid
//           units; Painter.windows)
//   round   corners rounded off by up to this much (scene px at tile 32, at
//           most a third of an edge), for walls, roofs (and other faces) and
//           windows' frames apart (0 = sharp, as a ruler draws them)
// (see docs/pen-sketch.md)
export const LOOK = {
  eave: 0.03, fascia: 0.006, sill: false, tall: false, sketch: 2.5,
  overshoot: 0, ink: true, thin: 1.2, hatch: 0.0225, ground: 0, floors: false, roads: 0.035,
  tilt: 8, open: true, pane: 0.6,
  round: { walls: 1, roofs: 1, windows: 0.4 }, clear: 0.08,
};

// The hand-drawn sway of roads: a smooth shift [dx, dy] of the map at
// (x, y), made of a few long slow waves. Everything on the road network
// (roads, kerbs, footpaths, driveways, people and cars) is shifted by it,
// so junctions still meet and traffic stays on its line.
export function wobble(x, y) {
  const a = LOOK.roads;
  if (!a) return [0, 0];
  return [
    a * (0.6 * Math.sin(1.9 * x + 0.7 * y + 1.3) + 0.4 * Math.sin(0.6 * x - 2.3 * y + 4.1)),
    a * (0.6 * Math.sin(1.7 * y - 0.9 * x + 2.7) + 0.4 * Math.sin(0.5 * y + 2.1 * x + 0.4)),
  ];
}

// Deterministic noise in [-1, 1] from a point (and a salt), so a vertex or
// an edge shared by two faces wobbles the same way in both.
function hash2(x, y, k = 0) {
  let h = Math.imul(Math.round(x * 4) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(y * 4) | 0, 0x165667b1) ^ Math.imul(k, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}

function newellNormal(points) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1, z1] = points[i];
    const [x2, y2, z2] = points[(i + 1) % points.length];
    nx += (y1 - y2) * (z1 + z2);
    ny += (z1 - z2) * (x1 + x2);
    nz += (x1 - x2) * (y1 + y2);
  }
  return [nx, ny, nz];
}

// Back-to-front order of solids. Mostly by depth (the centre), but where two
// solids stand clear of each other along a view axis – one entirely on the
// far side of the other – and overlap on screen, the far one goes first. The
// centre alone gets that wrong beside long solids: a shed by the end of a
// long barn can have its centre nearer than the barn's and be drawn over it.
// Everything else keeps its depth order: each step draws the farthest solid
// whose solids behind are all drawn (so a roof stays after its walls, a
// chimney after its roof). Pairs are found like isoSort in renderer.js, by a
// sweep over the screen extents. The boxes are in the axes of the view's
// nearest quarter turn; `across` is how far each axis runs across the
// screen (Camera.quarterView: [1, -1] at no skew).
function orderSolids(solids, [sa, sb] = [1, -1]) {
  const items = solids.map((s) => {
    const [x0, y0, x1, y1] = s.box ?? [0, 0, 0, 0];
    return { s, x0, y0, x1, y1, left: sa * x0 + sb * y1, right: sa * x1 + sb * y0, behind: [], ahead: [], wait: 0 };
  }).sort((a, b) => a.s.depth - b.s.depth);
  items.forEach((it, i) => { it.i = i; });
  // a is entirely on the far side of b along x or y (a single point that
  // coincides with the other is not "clear" of it)
  const clear = (a, b) => (a.x1 <= b.x0 && a.x0 < b.x1) || (a.y1 <= b.y0 && a.y0 < b.y1);
  const byLeft = items.slice().sort((a, b) => a.left - b.left);
  for (let i = 0; i < byLeft.length; i++) {
    const a = byLeft[i];
    for (let j = i + 1; j < byLeft.length && byLeft[j].left < a.right; j++) {
      const b = byLeft[j];
      if (clear(a, b)) { a.ahead.push(b); b.wait++; }
      else if (clear(b, a)) { b.ahead.push(a); a.wait++; }
    }
  }
  const out = [], ready = new MinHeap();
  for (const it of items) if (!it.wait) ready.push(it, it.i);
  let next = 0; // for breaking a cycle: the farthest solid not yet drawn
  while (out.length < items.length) {
    let it;
    if (ready.size) it = ready.pop();
    else {
      while (items[next].done) next++;
      it = items[next];
    }
    if (it.done) continue;
    it.done = true;
    out.push(it.s);
    for (const b of it.ahead) if (--b.wait === 0 && !b.done) ready.push(b, b.i);
  }
  return out;
}

function attrs(opts, lod = 0, base = '') {
  let style = '';
  if (opts.fill) style += `fill:${color(opts.fill)};`;
  if (opts.stroke) style += `stroke:${color(opts.stroke)};`;
  // (widths and dashes times the map's --stroke, as in styles.css)
  if (opts.width) style += `stroke-width:calc(${opts.width}px * var(--stroke, 1));`;
  if (opts.dash) style += `stroke-dasharray:${String(opts.dash).split(/[\s,]+/).map((n) => `calc(${n}px * var(--stroke, 1))`).join(' ')};`;
  const cls = [base, opts.cls, lod > 0 ? `d${lod}` : ''].filter(Boolean).join(' ');
  return (style ? ` style="${style}"` : '') + (cls ? ` class="${cls}"` : '');
}

// The four walls of a box as { n: outward normal, a, b: ends along the wall }.
// skip: side names to leave out ('front', 'right', 'back', 'left').
function boxSides(x, y, w, d, inset, skip = []) {
  return [
    { side: 'front', n: [0, -1, 0], a: [x + inset, y], b: [x + w - inset, y] },
    { side: 'right', n: [1, 0, 0], a: [x + w, y + inset], b: [x + w, y + d - inset] },
    { side: 'back', n: [0, 1, 0], a: [x + w - inset, y + d], b: [x + inset, y + d] },
    { side: 'left', n: [-1, 0, 0], a: [x, y + d - inset], b: [x, y + inset] },
  ].filter((s) => !skip.includes(s.side));
}

// What counts as standing on the ground (Painter.grounds, tools/bodies.mjs):
// a part starting no higher than z and at least h tall, or anything
// starting no higher than `low` (a shed's roof on its posts and back wall)
const GROUNDED = { z: 0.03, h: 0.03, low: 0.3 };

export class Painter {
  constructor(camera, origin, rotation = 0, seed = 1) {
    this.camera = camera;
    this.random = mulberry32(seed);
    this.seed = seed;
    this.decay = 0;       // how far the building is let go, 0–3 (set by the renderer, see render/decay.js)
    // the coloured schemes' colours for this drawing (wash()): which roof
    // and which wall paint, seeded apart from the drawing's own randomness
    this.paint = Math.floor(mulberry32(seed ^ 0x51ed27)() * 12);
    // drawn to hold for any sun (sunFree.js): the map's, not a photo's
    this.sunFree = SUN_FREE.on && !camera.perspective;
    this.ox = origin.x;
    this.oy = origin.y;
    this.oz = origin.z ?? 0;
    this.rotation = rotation;
    this.solids = [];
    this.ground = [];
    this.groundAt = [];   // world [x, y] of each ground entry, for photo.js (its nearest point to a perspective camera)
    this.site = null;
    this.spots = [];
    this.vents = [];      // chimney mouths: { x, y } scene, `at` world, kind, k, seed (see vent())
    this.roofs = [];      // the faces drawn turned up: { pts (local), n, solid }, for onRoof()
    this.walls = [];      // the walls drawn: { pts (local), n, solid, wood }, for letGo() (render/decay.js)
    this.openings = [];   // the windows drawn: their outline's four corners (local), the same
    this.lod = 0;
    // the detail worth drawing at all: levels up to `keep`, hatching tiers
    // up to `keepTier` (Renderer.paintStructure: what the band it is drawn
    // with leaves out anyway, Renderer.atDetail)
    this.keep = 2;
    this.keepTier = 3;
    this.free = null;     // set by the renderer: (x, y, r) -> bool, local coords
    this.bounds = null;   // local [x0, y0, x1, y1] of all solids drawn
    this.grounds = null;  // tools/bodies.mjs sets []: the footprints of the parts standing on the ground
    this.join = { left: false, right: false }; // set by the renderer, see structures/index.js
    this.court = { left: null, right: null }; // the same, see structures/courts.js
    this.body = null; // a house's walls as it leaves them for its court (courts.js)
    this.current = null;
    this.near = true;     // drawn close up: windows with their glazing bars (set by the renderer, see _window)
    this.rigid = null;    // world [x, y]: move as one piece, see _project()
    this.follow = false;  // with rigid: still rise and fall with the ground, see _liftAt()
    this.sways = false;   // trees drawn in it lean in the wind on their own (swayFrom, toSVG)
    this.trees = null;    // where those trees stand on the map ([x, y]…), when asked for (swayFrom)
    this._onGround = false;
    this.top = 0;         // highest z drawn at (local), for the renderer's screen box
    this.detail = 0;      // how plain to draw, for drawings that care (0 = full; trees, see features/trees.js)
    this.tilt = 0;        // extra turn in radians on top of `rotation`, see setTilt()
    this._tc = 1;
    this._ts = 0;
    this.feet = [];       // walls' feet on the ground: { a, b, h, n } world, see render/shadows.js
    this.panes = [];      // its windows drawn: { pts: 4 scene points, n: 0–99, spill }, for the night (Renderer.renderLights)
    this.casts = [];      // other shapes that cast a shadow (trees), world, see Painter.cast
    this.casting = true;  // false: draw no shadows (icons)
    this.wood = false;    // coloured: what is drawn now is of wood (boards, a shingle roof; _wash)
    this.stone = false;   // …or whitewashed masonry under slate, whatever its building (_wash)
    // Uneven ground (set by the renderer for buildings): world (x, y) ->
    // the ground's lift there above that at `rigid`. The building's floor
    // stands `level` above it (stand()), and walls standing on the floor run
    // on down to the ground, showing a cellar storey where it falls away
    // (_settle). Null: the ground taken as flat (icons, the gallery).
    this.relief = null;
    this.level = 0;
    this._cellarDoor = false; // (one door into the cellar a drawing)
    this.cellars = true;      // false: no cellar openings in what follows (a gateway)
  }

  // A coloured scheme is on (drawings that paint differently in it)
  get wash() {
    return washOn();
  }

  // Turn the whole drawing by a small angle (radians, counter-clockwise
  // seen from above) on top of its quarter-turn rotation – houses standing a
  // little askew (tiltOf in structures/index.js). Call before drawing.
  // exact: the turn is where the thing stands (a building placed freely),
  // not a look – kept as it is in the clean scheme too
  setTilt(angle, exact = false) {
    if (cleanOn() && !exact) angle *= CLEAN.tilt;
    this.tilt = angle;
    this._tc = Math.cos(angle);
    this._ts = Math.sin(angle);
    return this;
  }

  // ----- internals -----

  // Project a world point; with `rigid` set, relief and warp are taken at
  // that one point, so the whole drawing moves without bending (see
  // Camera.project).
  _project(x, y, z) {
    return this.camera.project(x, y, z, this.rigid, this._liftAt());
  }

  // Where the relief is taken for what is being drawn (null: at each point).
  // Normally at `rigid`. With `follow` (yards, plots) only the warp stays
  // rigid: ground drawing and bending solids (fences, hedges – solid(…,
  // { bend: true })) follow the ground point by point, other solids stand
  // upright where they start.
  _liftAt() {
    if (!this.follow) return this.rigid;
    if (this._onGround || !this.current || this.current.bend) return null;
    return this.current.at;
  }

  // A local direction or offset turned into world axes (tilt, then rotation).
  _turn(x, y) {
    if (this.tilt) [x, y] = [x * this._tc - y * this._ts, x * this._ts + y * this._tc];
    return rotateQuarter(x, y, this.rotation);
  }

  _world(x, y, z) {
    if (!this._onGround) z += this.level;
    if (z > this.top) this.top = z;
    const [lx, ly] = this._turn(x, y);
    return [this.ox + lx, this.oy + ly, this.oz + z];
  }

  _proj(p) {
    const [sx, sy] = this._project(...this._world(p[0], p[1], p[2]));
    return `${r2(sx)},${r2(sy)}`;
  }

  // Outline through 3D points: a straight <polygon> / <polyline>, or with
  // LOOK.sketch a <path> whose corners are nudged and whose edges bow a
  // little, like a line drawn by hand. Closed outlines big enough also get
  // LOOK.overshoot: their edges run on a little past the corners.
  _outline(points, closed, opts, lod, base = closed ? 'sk filled' : 'sk ln') {
    if (closed) this._cover(this._screenRuns(points, closed).flat());
    if (!LOOK.sketch) {
      return this._screenRuns(points, closed)
        .map((run) => `<${closed ? 'polygon' : 'polyline'} points="${run.map(([x, y]) => `${r2(x)},${r2(y)}`).join(' ')}"${attrs(opts, lod, base.replace('sk ', ''))}/>`)
        .join('');
    }
    const { d, pts, size } = this._sketch(points, closed, opts.wobble ?? 1, opts.round ?? 0);
    if (!d) return '';
    // the overshoots go in the same path: open strokes have no area, so the
    // fill ignores them, and it saves an element per face
    let ticks = '';
    const os = LOOK.overshoot * (cleanOn() ? CLEAN.overshoot : 1) * this.camera.tile / 32;
    if (closed && os && size > os * 5) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < os * 2) continue;
        const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
        const k = Math.min(os, len * 0.1);
        const kb = k * (0.2 + 0.8 * Math.abs(hash2(b[2], b[3], 4))), ka = k * (0.2 + 0.8 * Math.abs(hash2(a[2], a[3], 5)));
        ticks += `M${r2(b[0])} ${r2(b[1])}l${r2(ux * kb)} ${r2(uy * kb)}M${r2(a[0])} ${r2(a[1])}l${r2(-ux * ka)} ${r2(-uy * ka)}`;
      }
    }
    return `<path d="${d}${ticks}"${attrs(opts, lod, base)}/>`;
  }

  // Sketchy path data through 3D points: { d, pts (jittered screen points,
  // each [x, y, kx, ky]: and what its wobble was seeded by), size (longest
  // edge on screen) }.
  // With a perspective camera an open line may come apart into several
  // runs where it passes behind the eye; `pts` then holds the last one.
  _sketch(points, closed, wobble = 1, round = 0) {
    const runs = this._screenRuns(points, closed);
    if (runs.length > 1) {
      const parts = runs.map((run) => this._sketchScreen(run, false, wobble, round));
      return { d: parts.map((p) => p.d).join(''), pts: parts[parts.length - 1].pts, size: Math.max(...parts.map((p) => p.size)) };
    }
    if (!runs.length) return { d: '', pts: [], size: 0 };
    // (each point's wobble keyed by where it is on the thing drawn, not on
    // the screen: a building in hand moved or turned keeps its lines – it
    // isn't drawn anew at every step. A photo's camera may cut a line
    // where it passes behind the eye: there, by the screen)
    const keys = this.camera.clip ? null : points.map(([x, y, z]) => [x * 128 + z * 91.3, y * 128 - z * 57.1]);
    return this._sketchScreen(runs[0], closed, wobble, round, keys);
  }

  // World points -> lists of screen points: one list, or with a perspective
  // camera the parts in front of the eye (none when all is behind it).
  _screenRuns(points, closed) {
    const w = points.map((p) => this._world(p[0], p[1], p[2]));
    if (!this.camera.clip) return [w.map((p) => this._project(...p))];
    const c = this.camera.clip(w, closed);
    const runs = closed ? (c ? [c] : []) : c;
    return runs.map((run) => run.map((p) => this._project(...p)));
  }

  // `keys`: what each point's wobble is seeded by ([x, y] each), else its
  // place on the screen.
  _sketchScreen(scr, closed, wobble, round = 0, keys = null) {
    const amp = LOOK.sketch * this.camera.tile / 32 * wobble * (cleanOn() ? CLEAN.wobble : 1) * (this.camera.perspective ? PHOTO_HAND.wobble : 1);
    // rounded corners (LOOK.round): a line back where it started (a
    // window's frame) taken as closed, so all its corners are
    const r = (round * this.camera.tile) / 32;
    if (r > 0 && !closed && scr.length > 3 && Math.hypot(scr[0][0] - scr[scr.length - 1][0], scr[0][1] - scr[scr.length - 1][1]) < 1e-6) {
      scr = scr.slice(0, -1);
      closed = true;
    }
    // small shapes (windows) wobble less than walls and roofs
    let size = 0;
    for (let i = 1; i < scr.length; i++) size = Math.max(size, Math.hypot(scr[i][0] - scr[i - 1][0], scr[i][1] - scr[i - 1][1]));
    const jit = Math.min(amp * 0.4, size * 0.05);
    // each corner strays at most a fraction of its shorter edge: a finely
    // sampled line (a lot's edge following a road, a curve) would otherwise
    // have every point thrown about by the same amount – a zigzag
    const n = scr.length;
    const gap = (i, j) => (j < 0 || j >= n ? Infinity : Math.hypot(scr[j][0] - scr[i][0], scr[j][1] - scr[i][1]));
    const near = (i) => Math.min(gap(i, closed ? (i - 1 + n) % n : i - 1), gap(i, closed ? (i + 1) % n : i + 1));
    const pts = scr.map(([x, y], i) => {
      const k = Math.min(jit, near(i) * 0.15);
      const [kx, ky] = keys?.[i] ?? [x, y];
      return [x + hash2(kx, ky, 1) * k, y + hash2(kx, ky, 2) * k, kx, ky];
    });
    // an edge from point a to b (each [x, y, x0, y0]), bowed a little,
    // from `from` to `to` on it (where its corners are rounded off)
    const edge = (a, b, from = a, to = b) => {
      // key the bow on the edge regardless of direction
      const [p, q] = a[2] < b[2] || (a[2] === b[2] && a[3] < b[3]) ? [a, b] : [b, a];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const bow = hash2(p[2] + q[2], p[3] + q[3], 3) * Math.min(amp, len * 0.04);
      const cx = (from[0] + to[0]) / 2 - ((q[1] - p[1]) / len) * bow;
      const cy = (from[1] + to[1]) / 2 + ((q[0] - p[0]) / len) * bow;
      return `Q${r2(cx)} ${r2(cy)} ${r2(to[0])} ${r2(to[1])}`;
    };
    if (r > 0 && pts.length > 2) {
      // each corner cut back by up to r along both its edges (at most a
      // third of the shorter) and turned in a curve through it – less where
      // the shape is thin (a sign, a board: a rounded oblong, not a pill)
      const m = pts.length, at = (i) => pts[(i + m) % m];
      const len = (i, j) => Math.hypot(at(j)[0] - at(i)[0], at(j)[1] - at(i)[1]);
      const cutOf = (i) => {
        const la = len(i, i - 1), lb = len(i, i + 1), lo = Math.min(la, lb), hi = Math.max(la, lb);
        return hi > 1e-9 ? Math.min(r, lo / 3) * Math.min(1, Math.max(0.35, (2 * lo) / hi)) : 0;
      };
      const cut = (i, j, c) => {
        const p = at(i), q = at(j), l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const k = l > 1e-9 ? c / l : 0;
        return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
      };
      const rounded = (i) => closed || (i > 0 && i < m - 1);
      const cuts = pts.map((p, i) => (rounded(i) ? cutOf(i) : 0));
      const ins = pts.map((p, i) => (rounded(i) ? cut(i, i - 1, cuts[i]) : p));
      const outs = pts.map((p, i) => (rounded(i) ? cut(i, i + 1, cuts[i]) : p));
      let d = `M${r2(outs[0][0])} ${r2(outs[0][1])}`;
      for (let i = 1; i < m; i++) {
        d += edge(pts[i - 1], pts[i], outs[i - 1], ins[i]);
        if (rounded(i)) d += `Q${r2(pts[i][0])} ${r2(pts[i][1])} ${r2(outs[i][0])} ${r2(outs[i][1])}`;
      }
      if (closed) d += `${edge(pts[m - 1], pts[0], outs[m - 1], ins[0])}Q${r2(pts[0][0])} ${r2(pts[0][1])} ${r2(outs[0][0])} ${r2(outs[0][1])}Z`;
      if (closed) pts.push(pts[0]);
      return { d, pts, size };
    }
    if (closed) pts.push(pts[0]);
    let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`;
    for (let i = 1; i < pts.length; i++) d += edge(pts[i - 1], pts[i]);
    return { d: closed ? d + 'Z' : d, pts, size };
  }

  // Pencil hatching on a roof plane (a convex polygon whose first edge is
  // the eave): parallel strokes straight down the slope, LOOK.hatch apart,
  // all in one <path>. Each stroke stops a little short of the edges, by a
  // seeded amount.
  _hatch(pts, normal) {
    if (!LOOK.hatch || Math.max(1, this.lod) > this.keep || !this._facing(normal, pts[0])) return;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    // plane axes: e along the eave, s up the slope (both in the plane)
    const o = pts[0], e = unit(sub(pts[1], o));
    const far = pts.reduce((best, p) => (dot(sub(p, o), sub(p, o)) - dot(sub(p, o), e) ** 2 > dot(sub(best, o), sub(best, o)) - dot(sub(best, o), e) ** 2 ? p : best), pts[1]);
    const rel = sub(far, o), along = dot(rel, e);
    const sv = unit([rel[0] - e[0] * along, rel[1] - e[1] * along, rel[2] - e[2] * along]);
    const flat = pts.map((p) => [dot(sub(p, o), e), dot(sub(p, o), sv)]);
    const back = (u, w) => [o[0] + e[0] * u + sv[0] * w, o[1] + e[1] * u + sv[1] * w, o[2] + e[2] * u + sv[2] * w];
    const us = flat.map((f) => f[0]);
    const [u0, u1] = [Math.min(...us), Math.max(...us)];
    // through a perspective camera (photos) no further apart than
    // PHOTO_HATCH px on the picture: a near roof gets more strokes, not gaps
    const persp = this.camera.perspective;
    const gapAt = (u) => {
      if (!persp) return LOOK.hatch;
      const w = this._world(...back(u, 0));
      return Math.min(LOOK.hatch, PHOTO_HATCH / this.camera.scaleAt(w[0], w[1]));
    };
    // the strokes go by density tier (tierOf: every 8th in tier 0, …), so
    // the map can leave out the denser tiers further out (Renderer.atDetail)
    const d = ['', '', '', ''];
    for (let u = u0 + gapAt(u0) / 2, k = 0; u < u1; u += gapAt(u), k++) {
      if (tierOf(k) > this.keepTier) continue;
      // where the line at u crosses the outline
      const ws = [];
      for (let i = 0; i < flat.length; i++) {
        const [a, b] = [flat[i], flat[(i + 1) % flat.length]];
        if ((a[0] - u) * (b[0] - u) > 0 || a[0] === b[0]) continue;
        ws.push(a[1] + ((u - a[0]) / (b[0] - a[0])) * (b[1] - a[1]));
      }
      if (ws.length < 2) continue;
      const [w0, w1] = [Math.min(...ws), Math.max(...ws)];
      const len = w1 - w0;
      if (len < (persp ? gapAt(u) : LOOK.hatch) * 0.8) continue;
      const lo = w0 + len * (0.03 + 0.06 * Math.abs(hash2(u * 97, o[0] + o[1], 6)));
      const hi = w1 - len * (0.05 + 0.12 * Math.abs(hash2(u * 97, o[2], 7)));
      const line = [back(u, hi), back(u, lo)];
      d[tierOf(k)] += LOOK.sketch ? this._sketch(line, false).d : `M${this._proj(line[0]).replace(',', ' ')}L${this._proj(line[1]).replace(',', ' ')}`;
    }
    d.forEach((path, n) => {
      if (path) this.current.parts.push(`<path d="${path}"${attrs({}, Math.max(1, this.lod), `ln roof-hatch${tierClass(n, 'rh')}${this._roofPaint()}`)}/>`);
    });
  }

  // A stroke along the foot of each wall of a footprint standing on the
  // ground, running on past the corners (LOOK.ground) – not into a
  // neighbour it shares a wall with.
  _foot(base, z0, h) {
    if (!LOOK.ground || z0 !== 0 || h <= 0.1) return;
    const joined = ([px]) => (this.join.left && px <= -0.5 + 1e-6) || (this.join.right && px >= 0.5 - 1e-6);
    for (let i = 0; i < base.length; i++) {
      const a = base[i], b = base[(i + 1) % base.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6 || (joined(a) && joined(b))) continue;
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      const ka = joined(a) ? 0 : LOOK.ground * (0.3 + 0.7 * Math.abs(hash2(a[0] * 50, a[1] * 50, 8)));
      const kb = joined(b) ? 0 : LOOK.ground * (0.3 + 0.7 * Math.abs(hash2(b[0] * 50, b[1] * 50, 9)));
      this.line([[a[0] - ux * ka, a[1] - uy * ka, 0], [b[0] + ux * kb, b[1] + uy * kb, 0]], { facing: [uy, -ux, 0], cls: 'foot', lod: Math.max(1, this.lod) });
    }
  }

  // How squarely a local normal faces the viewer (the camera's linear
  // facing test, before its sign is taken).
  _view([nx, ny, nz]) {
    const [wx, wy] = this._turn(nx, ny);
    if (this.camera.perspective && this.current?.at) {
      const [vx, vy, vz] = this.camera.toEye(...this.current.at, this._liftAt());
      return (wx * vx + wy * vy + nz * vz) / (Math.hypot(vx, vy, vz) || 1);
    }
    const [rx, ry] = this.camera.toView(wx, wy);
    return rx + ry + nz / this.camera.zScale;
  }

  // `p` (local, optional): a point on the surface. A perspective camera
  // needs it – what faces the eye depends on where the surface is – and
  // falls back to the middle of the current solid.
  _facing([nx, ny, nz], p = null) {
    const [rx, ry] = this._turn(nx, ny);
    if (this.camera.perspective) {
      const at = p ? this._world(p[0], p[1], p[2]) : this.current?.at;
      if (at) return this.camera.facingAt([rx, ry, nz], at, this._liftAt());
    }
    return this.camera.facing([rx, ry, nz]);
  }

  // Screen position and pixels per world unit at a local point, for
  // screen-facing shapes; null when it is behind a perspective camera.
  _anchor(x, y, z) {
    const w = this._world(x, y, z);
    const cam = this.camera;
    if (cam.perspective && !cam.isAhead(w[0], w[1])) return null;
    const [sx, sy] = this._project(...w);
    // (a photo's camera may draw what is drawn facing it – trees, mostly –
    // smaller than its distance makes it: PerspectiveCamera.shapes)
    return [sx, sy, cam.scaleAt ? cam.scaleAt(w[0], w[1]) * (cam.shapes ?? 1) : cam.tile];
  }

  _lod(opts) {
    return opts.lod ?? this.lod;
  }

  // Every primitive calls this with its footprint just before starting its
  // solid, which takes it as its ground area for sorting (see solid()).
  // `z`, `h`: where the part starts and how tall it is – kept in grounds
  // (when asked for) if it stands on the ground and isn't flat on it (a
  // wall, a post, not paving), or is a low roof over such (an open shed's:
  // nothing goes in under it), not a chimney up on a house
  _grow(points, z = null, h = 0) {
    this._footprint = points;
    if (this.grounds && z != null && (z <= GROUNDED.z ? h >= GROUNDED.h : z <= GROUNDED.low)) {
      const pts = points.length === 2 ? [points[0], [points[1][0], points[0][1]], points[1], [points[0][0], points[1][1]]] : points;
      this.grounds.push(pts.map(([x, y]) => [x, y]));
    }
    for (const [x, y] of points) {
      if (!this.bounds) this.bounds = [x, y, x, y];
      const b = this.bounds;
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y);
      b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
    }
  }

  _ensure(x, y, z) {
    if (!this.current) this.solid(x, y, z);
  }

  // What a solid hides on screen: the points of the shapes it fills (scene
  // px), gathered as it draws them; covers() makes them outlines.
  _cover(pts) {
    if (!this.current || !pts.length) return;
    (this.current.cover ??= []).push(...pts);
  }

  // The outline on screen of each solid drawn (the convex hull of what it
  // fills), for what stands behind it: a window lit at night is not seen
  // through it (Renderer.renderWindows).
  covers() {
    const out = [];
    for (const s of this.solids) {
      if (!(s.cover?.length >= 3)) continue;
      const h = convexHull(s.cover);
      if (s.aside) h.aside = true; // (its yard's, not the building's: render/fire.js)
      out.push(h);
    }
    return out;
  }

  // `gables`: { side index: { peak, ea, eb } } – those walls run on up to
  // a peak over their middle, one face from the ground to the roof (no line
  // across at the eaves); the roof overhanging the walls beside by ea at
  // corner a, eb at b, their top corners go up to where its verges pass
  // over them, so the wall meets the roof (no gap under it). Along the top
  // its outline is left to the verges, but on a side whose roof plane is
  // turned away (not drawn). Or { top: [[t, z]…] }: the wall's top from
  // corner a (t = 0) to b (t = 1), whatever is drawn on it (a sawtooth
  // roof's teeth) meeting it at those very points.
  _walls(base, z0, z1, opts, gables = null) {
    for (let i = 0; i < base.length; i++) {
      const [ax, ay] = base[i];
      const [bx, by] = base[(i + 1) % base.length];
      const { peak: zr, ea = 0, eb = 0, top } = gables?.[i] ?? {};
      if (top) {
        const at = ([t, z]) => [ax + (bx - ax) * t, ay + (by - ay) * t, z];
        this.face([[ax, ay, z0], [bx, by, z0], ...[...top].reverse().map(at)], opts);
        continue;
      }
      if (zr > z1) {
        const mx = (ax + bx) / 2, my = (ay + by) / 2, half = Math.hypot(bx - ax, by - ay) / 2;
        const za = z1 + ((zr - z1) * ea) / (half + ea), zb = z1 + ((zr - z1) * eb) / (half + eb);
        // the roof plane down from the peak to the eave at corner (cx, cy):
        // through its top and along the ridge (across this wall)
        const away = (cx, cy, zc) => {
          const r = [by - ay, ax - bx, 0], v = [mx - cx, my - cy, zr - zc];
          let n = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]];
          if (n[2] < 0) n = n.map((k) => -k);
          return !this._facing(n, [cx, cy, zc]);
        };
        let open = [4, 0, 1, 2];
        const awayB = away(bx, by, zb), awayA = away(ax, ay, za);
        if (awayB) open = [...open, 3];
        if (awayA) open = awayB ? [...open, 4] : [3, ...open];
        this.face([[ax, ay, z0], [bx, by, z0], [bx, by, zb], [mx, my, zr], [ax, ay, za]], { ...opts, open });
      } else this.face([[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]], opts);
    }
  }

  // Set g.site from a world outline polygon.
  setSite(worldOutline) {
    const outline = worldOutline.map(([x, y]) => rotateQuarter(x - this.ox, y - this.oy, -this.rotation));
    const xs = outline.map((p) => p[0]);
    const ys = outline.map((p) => p[1]);
    this.site = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), outline };
    return this;
  }

  // Site paths (world.sitePaths) and the walkways they make
  // (roads/siteWalks.js) in local coordinates:
  // g.site.paths = { hub: [x, y], exits: [{ pos: [x, y], dir: [dx, dy], road, site, edge }],
  //                  lines: [[[x, y]…]…], plaza, loop, centre: [x, y] }
  // road / site: the exit leads onto a street / into a neighbouring site;
  // edge: where it meets that street (render/lots.js siteEdges), if given.
  setSitePaths(paths) {
    const { hubPos, exits } = paths;
    const local = ([x, y]) => rotateQuarter(x - this.ox, y - this.oy, -this.rotation);
    const walks = siteWalks({ half: 0.5, ...paths });
    this.site.paths = {
      hub: local(hubPos),
      exits: exits.map((e) => ({ pos: local(e.pos), dir: rotateQuarter(e.dir[0], e.dir[1], -this.rotation), road: e.road >= 0, site: (e.site ?? -1) >= 0, ...(e.edge ? { edge: local(e.edge) } : {}) })),
      lines: walks.lines.map((line) => line.map(local)),
      plaza: walks.plaza,
      loop: walks.loop,
      centre: local(walks.centre),
    };
    return this;
  }

  // ----- variation -----

  range(min, max) {
    return min + this.random() * (max - min);
  }

  int(min, max) {
    return min + Math.floor(this.random() * (max - min + 1));
  }

  pick(list) {
    return list[Math.floor(this.random() * list.length)];
  }

  chance(p) {
    return this.random() < p;
  }

  // ----- public API -----

  // A solid's `box` is its ground area in view axes ([x0, y0, x1, y1], both
  // growing towards the viewer), used by toSVG() to sort: a primitive's
  // footprint (`fixed`), or else the point it starts at, grown by the faces
  // and lines drawn into it.
  solid(x, y, z, { bend = false } = {}) {
    const [wx, wy, wz] = this._world(x, y, z);
    const foot = this._footprint;
    this._footprint = null;
    const box = foot ? this._viewBox(foot.length === 2 ? [foot[0], [foot[1][0], foot[0][1]], foot[1], [foot[0][0], foot[1][1]]] : foot)
      : this._viewBox([[x, y]]);
    this.current = { depth: this.camera.depth(wx, wy) + wz * 1e-3, parts: [], at: [wx, wy, wz], box, fixed: !!foot, bend };
    this.solids.push(this.current);
    return this;
  }

  // The solid just drawn rests on those drawn before it (a bench's seat on
  // its legs, a plank on two stumps): drawn after them, though a leg at the
  // near end has its centre nearer the eye than the seat's.
  onTop() {
    const c = this.current;
    if (!c) return this;
    for (const s of this.solids) if (s !== c && s.depth >= c.depth) c.depth = s.depth + 1e-4;
    return this;
  }

  // Bounding box of local ground points in the axes of the view's nearest
  // quarter turn (Camera.quarter; null for a camera without them: the
  // photo's perspective one sorts by its own depth).
  _viewBox(points) {
    if (!this.camera.quarter) return null;
    let b = null;
    for (const [x, y] of points) {
      const [wx, wy] = this._world(x, y, 0);
      const [rx, ry] = this.camera.quarter(wx, wy);
      if (!b) b = [rx, ry, rx, ry];
      else { b[0] = Math.min(b[0], rx); b[1] = Math.min(b[1], ry); b[2] = Math.max(b[2], rx); b[3] = Math.max(b[3], ry); }
    }
    return b;
  }

  // Grow the current solid's box by what is drawn into it (solids without a
  // primitive's footprint: plates, props made of faces and lines).
  _spread(points) {
    const c = this.current;
    if (c.fixed || !c.box) return;
    const b = this._viewBox(points);
    c.box = [Math.min(c.box[0], b[0]), Math.min(c.box[1], b[1]), Math.max(c.box[2], b[2]), Math.max(c.box[3], b[3])];
  }

  face(points, opts = {}) {
    if (this.relief && !this.current?.bend && !this._settling) return this._settle(points, opts);
    this._ensure(...points[0]);
    this._spread(points);
    const n = newellNormal(points);
    if (n[2] > 1e-9 && !this._onRoof) this.roofs.push({ pts: points, n, solid: this.current });
    else if (!this._onRoof && opts.shade !== false && this._wallNormal(n)) this.walls.push({ pts: points, n, solid: this.current, wood: this.wood });
    if (opts.shadow !== false && !this._footOf(points, n)) this._castFace(points);
    this._lastPaint = '';
    if (!this._facing(n, points[0])) return this;
    const paint = this._wash(n, points);
    this._lastPaint = paint;
    // its corners rounded by what it is (LOOK.round): a wall, else a roof
    if (opts.round === undefined) opts = { ...opts, round: LOOK.round[this._wallNormal(n) ? 'walls' : 'roofs'] };
    if (paint) opts = { ...opts, cls: opts.cls ? `${opts.cls} ${paint}` : paint };
    // In a photo a wall has no line along its foot: seen from someone's
    // eyes the ruled edge where it meets the ground makes the house look set
    // down on the picture, a model on a board; left open, the ground runs
    // up to the wall as in a drawing
    // – a gable wall too, outlined only in part (_walls: `open`)
    let runs = null;
    if (this.camera.perspective && this._wallNormal(n)) {
      const k = points.length, low = (i) => points[i][2] <= 1e-6;
      const foot = points.findIndex((_, i) => low(i) && low((i + 1) % k));
      if (foot >= 0) {
        // the outline as a list of points round from just past the foot,
        // cut wherever an edge of it runs along the ground
        const ring = opts.open ?? Array.from({ length: k }, (_, i) => (foot + 1 + i) % k);
        const side = (a, b) => (b - a + k) % k === 1 || (a - b + k) % k === 1;
        runs = [[ring[0]]];
        for (let i = 1; i < ring.length; i++) {
          const [a, b] = [ring[i - 1], ring[i]];
          if (low(a) && low(b) && side(a, b)) runs.push([]);
          runs[runs.length - 1].push(b);
        }
        runs = runs.filter((r) => r.length > 1);
      }
    }
    if (this._lod(opts) <= this.keep) {
      const lod = this._lod(opts), { open, ...rest } = opts;
      runs ??= open ? [open] : null;
      if (!runs) this.current.parts.push(this._outline(points, true, opts, lod));
      else {
        // (filled whole, outlined only along the points listed, in order:
        // its other edges are drawn by what lies over them)
        this.current.parts.push(this._outline(points, true, { ...rest, stroke: 'none' }, lod));
        for (const run of runs) this.current.parts.push(this._outline(run.map((i) => points[i]), false, { ...rest, fill: 'none' }, lod, 'sk filled'));
      }
    }
    if (paint.startsWith('ww')) this._washDetail(points, n, paint);
    if (opts.shadow !== false && Math.max(1, this.lod) <= this.keep) this._shade(points, n);
    return this;
  }

  // A coloured scheme's classes for a face (styles.css, html.tint): what
  // it is – a wall (ww), a pitched roof (wp) or a flat top (wt) –, dark (wd)
  // when it is turned to the right on screen, as the light falls from the
  // left in a painted view, and the paint of this drawing's walls (v0–2)
  // or roofs (r0–3). '' when the scheme is another or the face is a floor.
  _wash(n, points) {
    if (!washOn()) return '';
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-9) return '';
    const wall = this._wallNormal(n);
    const roof = this.wood ? 3 : this.stone ? 2 : ROOF_OF[this.paint];
    if (!wall && n[2] > 0.985 * len) return `wt r${roof}`;
    if (!wall && n[2] <= 0) return '';
    const [tx, ty] = wall ?? this._turn(n[0], n[1]);
    const o = this._world(...points[0]);
    const a = this._project(o[0], o[1], o[2]), b = this._project(o[0] + tx * 0.2, o[1] + ty * 0.2, o[2]);
    const dark = b[0] > a[0] + 1e-6 ? ' wd' : '';
    if (!wall) return `wp${dark} r${roof} sa${this._slopeOnScreen(n, o, len)}`;
    const mat = this._wallMat(points);
    return `ww${dark} v${this.paint % 3}${mat ? ` ${mat}` : ''}`;
  }

  // Which way a roof runs down on screen, in sixths of a half turn (0–5):
  // the Painted schemes' brush follows it (styles.css .sa0–5, gl/objects.js).
  _slopeOnScreen([nx, ny, nz], o, len) {
    const k = nz / len;
    const [dx, dy] = this._turn((nx / len) * k, (ny / len) * k);
    const dz = k * k - 1;
    const a = this._project(o[0], o[1], o[2]), b = this._project(o[0] + dx * 0.2, o[1] + dy * 0.2, o[2] + dz * 0.2);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return ((Math.round(ang / (Math.PI / 6)) % 6) + 6) % 6;
  }

  // What a wall standing on the ground is built of, in the coloured
  // schemes: timber boards under a brown roof (barns, sheds), logs on some
  // one-storey cottages under tiles (roubenky, their gables plastered), else plaster
  // ('').
  _wallMat(points) {
    if (this.stone) return '';
    const wood = this.wood || ROOF_OF[this.paint] === 3;
    if (!points.some((p) => p[2] <= ON_GROUND)) return wood ? 'wtimber' : '';
    if (wood) return 'wtimber';
    const level = Math.min(...points.filter((p) => p[2] > ON_GROUND).map((p) => p[2]));
    // (not under slate: that is the 70s cube house's roof, never a log one's)
    return level <= 0.22 && this.paint % 5 < 2 && ROOF_OF[this.paint] !== 2 ? 'wlogs' : '';
  }

  // The painted detail on a wall in the coloured schemes (`paint` its
  // classes from _wash): a stone plinth along its foot, and logs or boards
  // up to its eaves (a gable above stays plastered).
  _washDetail(points, n, paint) {
    const L = points.length;
    const i = points.findIndex((p, k) => p[2] <= ON_GROUND && points[(k + 1) % L][2] <= ON_GROUND);
    const dark = /\bwd\b/.test(paint) ? ' wd' : '';
    if (i < 0) {
      // (a gable drawn apart from its walls: a triangle above the eaves)
      const q = [...points].sort((p, r) => p[2] - r[2]);
      if (L === 3 && Math.max(1, this.lod) <= this.keep && Math.abs(q[0][2] - q[1][2]) < 0.01 && q[2][2] > q[0][2] + 0.04) {
        this._washGable(q[0], q[1], q[2], n, !this.stone && (this.wood || ROOF_OF[this.paint] === 3), dark);
      }
      return;
    }
    const a = points[i], b = points[(i + 1) % L];
    const level = Math.min(...points.filter((p) => p[2] > ON_GROUND).map((p) => p[2]));
    const lod = Math.max(1, this.lod);
    // (no detail on what is barely a wall: a kerb, a fence's foot)
    if (lod > this.keep || !(level < Infinity) || level < 0.04) return;
    // (`za`, `zb`: from the foot at each end instead of the floor – on
    // uneven ground below it, _settle)
    const band = (z0, z1, cls, za = 0, zb = 0) => this.current.parts.push(this._outline(
      [[a[0], a[1], za + z0], [b[0], b[1], zb + z0], [b[0], b[1], zb + z1], [a[0], a[1], za + z1]], true, { cls: cls + dark, wobble: 0.08 }, lod));
    const PLINTH = 0.022;
    if (/\bwlogs\b/.test(paint)) {
      for (let z = PLINTH + 0.006; z + 0.01 < level; z += 0.021) band(z, Math.min(z + 0.012, level), 'wlog');
    } else if (/\bwtimber\b/.test(paint)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const k = Math.max(2, Math.round(len / 0.028));
      for (let j = 1; j < k; j++) {
        const t = j / k, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
        this.line([[x, y, PLINTH], [x, y, level - 0.004]], { facing: n, cls: `wboard${dark}`, wobble: 0.3, lod });
      }
    }
    band(0, PLINTH, 'wplinth', Math.min(a[2], 0), Math.min(b[2], 0)); // (the stone plinth on the ground)
    const top = points.reduce((m, p) => (p[2] > m[2] ? p : m));
    if (top[2] >= level + 0.04) this._washGable([a[0], a[1], level], [b[0], b[1], level], top, n, /\bwtimber\b/.test(paint), dark);
  }

  // A gable above the eaves (A, B its foot, `top` its peak): a board across
  // its foot, and on a barn (`wood`) the gable boarded upright (lomenice),
  // on a house a trim painted in round its edge, as on the whitewashed
  // gables of Bohemian villages.
  _washGable(A, B, top, n, wood, dark) {
    const ab = [B[0] - A[0], B[1] - A[1]], l2 = ab[0] * ab[0] + ab[1] * ab[1];
    if (l2 < 1e-6) return;
    const level = A[2];
    const tt = Math.min(0.95, Math.max(0.05, ((top[0] - A[0]) * ab[0] + (top[1] - A[1]) * ab[1]) / l2));
    const lineOn = (pts, cls) => this.line(pts, { facing: n, cls: cls + dark, wobble: 0.3, lod: 2 });
    lineOn([A, B], 'wtrim');
    if (wood) {
      const k = Math.max(3, Math.round(Math.sqrt(l2) / 0.028));
      for (let j = 1; j < k; j++) {
        const t = j / k, h = (top[2] - level) * (t < tt ? t / tt : (1 - t) / (1 - tt));
        if (h < 0.01) continue;
        const x = A[0] + ab[0] * t, y = A[1] + ab[1] * t;
        lineOn([[x, y, level], [x, y, level + h - 0.006]], 'wboard');
      }
    } else {
      const c = [0, 1, 2].map((i) => (A[i] + B[i] + top[i]) / 3);
      const inset = (p, k) => p.map((v, i) => v + (c[i] - v) * k);
      lineOn([inset(A, 0.28), inset(top, 0.28), inset(B, 0.28)], 'wtrim');
    }
  }

  // The paint of the roof plane just drawn (face, _wash), for its hatching:
  // the coloured sketch draws the strokes in it (styles.css html.tint).
  // Its colour classes only (wp, wd, r0–3), so few kinds of stroke.
  _roofPaint() {
    const tags = (this._lastPaint ?? '').split(' ').filter((c) => c === 'wp' || c === 'wd' || /^r\d$/.test(c));
    return tags.includes('wp') ? ` ${tags.join(' ')}` : '';
  }

  // A wall turned away from the sun gets hatched (SUN.strokes,
  // render/shadows.js wallStrokes), the more densely the further it is turned,
  // sketched with the painter's own wobble. Drawn right after the wall, so
  // what is drawn on it later (ink windows) covers them; by the roof
  // hatching's density tiers, and hidden with the facade detail when far.
  _shade(points, n) {
    if (!SUN.strokes || !this.casting || (!this.sunFree && !SUN.on)) return;
    const w = this._wallNormal(n);
    if (!w) return;
    // for the sun as it is; or, sun-free, all of the wall's strokes, each
    // tagged with the share of them from which it shows (sunFree.js)
    let share = 1;
    if (!this.sunFree) {
      this._sun ??= sunFor(this.camera);
      share = strokeShare(awayFrom(w, this._sun), this._sun);
      if (share <= 0) return;
    }
    // the wall in its own plane: u along it from points[0], w up
    const o = points[0];
    const e = points.map((p) => [p[0] - o[0], p[1] - o[1]]).find(([dx, dy]) => Math.hypot(dx, dy) > 1e-6);
    if (!e) return;
    const l = Math.hypot(e[0], e[1]), ex = e[0] / l, ey = e[1] / l;
    const flat = points.map((p) => [(p[0] - o[0]) * ex + (p[1] - o[1]) * ey, p[2]]);
    const back = ([u, z]) => [o[0] + ex * u, o[1] + ey * u, z];
    const [wx, wy] = this.toWorld(o[0], o[1]);
    // (by where the wall is on the building, not on the map: a building in
    // hand keeps its strokes as it's moved and turned)
    const seed = Math.abs(o[0] * 13.1 + o[1] * 7.7 + o[2] * 5.3) % 97;
    // In a photo the wall is seen big, and strokes left out here and there
    // read as a few lines scratched on it, not as shade: there they are all
    // drawn, evenly, a set distance apart on the picture – closer the more
    // the wall is turned from the sun – so they make a tone, as a pen shades
    let strokes = SUN.strokes;
    const photo = this.camera.perspective, loose = photo && PHOTO_SHADE.walls === 'loose';
    if (photo) {
      if (PHOTO_SHADE.walls === 'none') return;
      strokes = { ...strokes, gap: Math.min(strokes.gap / share, PHOTO_WALL / share / this.camera.scaleAt(wx, wy)) };
      if (loose) strokes.ragged = Math.max(strokes.ragged, PHOTO_SHADE.ragged);
      share = 1;
    }
    const d = new Map(); // `${tier}|${level}` -> path data
    for (let [a, b, k] of wallStrokes(flat, strokes, share, seed)) {
      if (loose) {
        // turned a little about its middle, and its start cut back a bit
        // too, by chance: as a hand hatches, not a ruler
        const t = PHOTO_SHADE.askew * (2 * hash(k + seed, 7.1) - 1), c = Math.cos(t), sn = Math.sin(t);
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const turn = (p, s0) => { const x = (p[0] - m[0]) * s0, y = (p[1] - m[1]) * s0; return [m[0] + x * c - y * sn, m[1] + x * sn + y * c]; };
        a = turn(a, 1 - PHOTO_SHADE.ragged * hash(k, seed + 2.3));
        b = turn(b, 0.94); // (in from the end, so it stays on the wall turned)
      }
      if (tierOf(k) > this.keepTier) continue;
      // (sun-free, by level alone: the tiers the band leaves out are not
      // drawn at all, keepTier, and a path for each would be many)
      const key = this.sunFree ? `0|${strokeLevel(k, seed)}` : `${tierOf(k)}|`;
      d.set(key, (d.get(key) ?? '') + this._sketch([back(a), back(b)], false, 0.7).d);
    }
    const dir = this.sunFree ? ` sf wd${wallDir(w[0], w[1])}` : '';
    for (const [key, path] of d) {
      const [t, b] = key.split('|');
      this.current.parts.push(`<path d="${path}"${attrs({}, Math.max(1, this.lod), `ln wall-shade${penClass(SUN.strokes.pen)}${tierClass(+t, 'rh')}${dir}${b !== '' ? ` wl${b}` : ''}`)}/>`);
    }
  }


  // The outward world normal (unit, horizontal) of a wall with local normal
  // n; null for what is not a wall (roofs, floors).
  _wallNormal([nx, ny, nz]) {
    const h = Math.hypot(nx, ny);
    if (h < 1e-9 || Math.abs(nz) > h * 0.2) return null;
    return this._turn(nx / h, ny / h);
  }

  // Record where a wall stands on the ground (its foot: world ends, height,
  // the height its top is level to, outward normal), for the shadow it
  // casts (render/shadows.js). A wall whose top is not level (a gable end
  // drawn as one face) casts the rest of itself as a face (_castFace).
  // True if it stands on the ground, so it casts from its foot.
  _footOf(points, n) {
    if (!this.casting) return false;
    const w = this._wallNormal(n);
    if (!w) return false;
    const low = points.filter((p) => p[2] <= ON_GROUND);
    if (low.length !== 2) return false;
    const tops = points.filter((p) => p[2] > ON_GROUND).map((p) => p[2]);
    const h = Math.max(...tops), level = Math.min(...tops);
    this.feet.push({ a: this.toWorld(low[0][0], low[0][1]), b: this.toWorld(low[1][0], low[1][1]), h, level, n: w });
    if (h - level > ON_GROUND) this._castFace(points);
    return true;
  }

  // A face above the ground – a roof plane, a gable, a chimney's or an
  // upper storey's wall – casts its own outline along the sun
  // (render/shadows.js castShapes); a wall standing on the ground casts
  // from its foot instead (_footOf).
  _castFace(points) {
    if (!this.casting || Math.max(...points.map((p) => p[2])) < SUN.low) return;
    this.casts.push({ kind: 'face', pts: points.map(([x, y, z]) => [...this.toWorld(x, y), z]) });
  }

  // A face on uneven ground (relief): its corners on the floor (z = 0)
  // taken down to the ground under them, so a wall runs on down unbroken
  // where the ground falls away – no line where the floor is – and shows a
  // cellar storey there (_cellar).
  _settle(points, opts) {
    const on = points.map((p) => p[2] === 0);
    this._settling = true;
    if (on.every(Boolean) || !on.some(Boolean)) {
      this.face(points, opts);
    } else {
      const low = points.map(([x, y, z], i) => [x, y, on[i] ? Math.min(0, this.relief(...this.toWorld(x, y)) - this.level) : z]);
      this.face(low, opts);
      const top = Math.max(...points.map((p) => p[2]));
      for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length;
        if (on[i] && on[j] && top >= CELLAR.wall && this.cellars) this._cellar(points[i], points[j], -low[i][2], -low[j][2]);
      }
    }
    this._settling = false;
    return this;
  }

  // The openings in a wall's part below the floor, from a to b (local, on
  // the floor), da and db deep at its ends: small windows high under the
  // floor where there is room, and – once a drawing – a door at its deepest
  // where a person fits.
  _cellar(a, b, da, db) {
    const C = CELLAR, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < C.len || Math.max(da, db) < C.window[1] + C.under + 0.01) return;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, n = [uy, -ux, 0];
    const at = (t, z) => [a[0] + ux * t, a[1] + uy * t, z];
    const depth = (t) => da + ((db - da) * t) / len;
    let door = null;
    const td = da > db ? C.corner : len - C.corner;
    if (!this._cellarDoor && depth(td) >= C.door[1] + 0.02) {
      const [w, h] = C.door, zb = -depth(td);
      this.line([at(td - w / 2, zb), at(td - w / 2, zb + h), at(td + w / 2, zb + h), at(td + w / 2, zb)], { facing: n, round: LOOK.round.windows });
      door = [td - w / 2 - 0.03, td + w / 2 + 0.03];
      this._cellarDoor = true;
    }
    const [ww, wh] = C.window, cols = Math.floor((len - 0.08) / C.bay);
    const cls = LOOK.ink ? 'ink' : undefined;
    for (let c = 0; c < cols; c++) {
      const t0 = 0.04 + (len - 0.08 - cols * C.bay) / 2 + c * C.bay + (C.bay - ww) / 2, t1 = t0 + ww;
      if (door && t1 > door[0] && t0 < door[1]) continue;
      if (Math.min(depth(t0), depth(t1)) < wh + C.under + 0.017) continue;
      const zt = -C.under, zb = zt - wh;
      this.line([at(t0, zb), at(t1, zb), at(t1, zt), at(t0, zt), at(t0, zb)], { facing: n, cls });
    }
  }

  // What follows stands at the highest ground under `points` (local; two
  // points: a rectangle's corners) – a building, a piece of a yard wall.
  // Only on uneven ground (relief).
  stand(points) {
    if (!this.relief) return this;
    const pts = points.length === 2 ? [points[0], [points[1][0], points[0][1]], points[1], [points[0][0], points[1][1]]] : points;
    let hi = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      for (const t of [0, 0.5]) hi = Math.max(hi, this.relief(...this.toWorld(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)));
    }
    this.level = hi;
    return this;
  }

  // A pitched roof plane: a face whose first edge is the eave, hatched with
  // LOOK.hatch.
  _plane(pts, opts = {}) {
    this.face(pts, opts);
    this._hatch(pts, newellNormal(pts));
    return this;
  }

  prism(base, z0, z1, opts = {}) {
    this._grow(base, z0, z1 - z0);
    const cx = base.reduce((s, p) => s + p[0], 0) / base.length;
    const cy = base.reduce((s, p) => s + p[1], 0) / base.length;
    this.solid(cx, cy, (z0 + z1) / 2);
    this._walls(base, z0, z1, opts, opts.gables);
    this._foot(base, z0, z1 - z0);
    this.face(base.map(([x, y]) => [x, y, z1]), opts);
    return this;
  }

  // A chimney (or a vent pipe) `s` square standing on the roof drawn
  // before it, at (x, y), starting at z – inside the roof – up to z + h.
  // Drawn as a box from z, drawn after the roof, its foot would show on the
  // roof, and it would sit on it like a picture pasted there. So its walls
  // start where they meet the roof, each corner at the roof's height there;
  // and it is drawn just after the roof when it stands on a slope turned to
  // the eye, just before it when on one turned away (behind the ridge, which
  // hides its foot) – not by its middle's distance, which in a photo puts
  // one behind the ridge over the whole roof when it stands towards a gable
  // end. (ROOF_STACKS.map: on the map too, not only in photos.)
  // Its top (z); false where there is no roof under it: draw a box.
  onRoof(x, y, z, s, h, opts = {}) {
    if (!this.camera.perspective && !ROOF_STACKS.map) return false;
    let top = z + h;
    const c = [[x - s / 2, y - s / 2], [x + s / 2, y - s / 2], [x + s / 2, y + s / 2], [x - s / 2, y + s / 2]];
    const inside = (pts, px, py) => {
      let ok = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) ok = !ok;
      }
      return ok;
    };
    const height = (r, px, py) => r.pts[0][2] - (r.n[0] * (px - r.pts[0][0]) + r.n[1] * (py - r.pts[0][1])) / r.n[2];
    // the roof under its middle: the highest face turned up below its top
    let roof = null, best = -Infinity;
    for (const r of this.roofs) {
      if (!inside(r.pts, x, y)) continue;
      const hz = height(r, x, y);
      if (hz < top - 1e-6 && hz > best) { best = hz; roof = r; }
    }
    if (!roof) return false;
    // (its height was set for a box seen whole: by the ridge it would show
    // as a stub, so it stands at least ROOF_STACKS.rise times its width
    // clear of the roof)
    top = Math.max(top, best + ROOF_STACKS.rise * s);
    // each corner on the roof where it is: the highest face over it, not
    // the plane under the middle carried on – by the ridge that would lift
    // the corners over the other slope off the roof
    const under = (px, py) => {
      let hz = -Infinity;
      for (const r of this.roofs) {
        if (!inside(r.pts, px, py)) continue;
        const v = height(r, px, py);
        if (v < top - 1e-6 && v > hz) hz = v;
      }
      return hz > -Infinity ? hz : height(roof, px, py);
    };
    const foot = c.map(([px, py]) => [px, py, Math.min(top - 1e-3, Math.max(z, under(px, py)))]);
    this._onRoof = true;
    this._grow(c);
    this.solid(x, y, (best + top) / 2);
    const facing = this._facing(roof.n, [x, y, best]);
    if (roof.solid) this.current.depth = roof.solid.depth + (facing ? 1e-4 : -1e-4);
    for (let i = 0; i < 4; i++) {
      const a = foot[i], b = foot[(i + 1) % 4];
      this.face([a, b, [b[0], b[1], top], [a[0], a[1], top]], opts);
    }
    this.face(c.map(([px, py]) => [px, py, top]), opts);
    this._onRoof = false;
    return top;
  }

  box(x, y, z, w, d, h, opts = {}) {
    return this.prism([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z, z + h, opts);
  }

  gable(x, y, z, w, d, h, roofH, opts = {}) {
    const x0 = x, x1 = x + w, y0 = y, y1 = y + d, ym = y + d / 2;
    const zt = z + h, zr = zt + roofH;
    this._grow([[x0, y0], [x1, y1]], z, h);
    this.solid(x + w / 2, ym, z + (h + roofH) / 2);
    this._walls([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z, zt, opts, { 1: { peak: zr }, 3: { peak: zr } });
    this._foot([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z, h);
    this._plane([[x0, y0, zt], [x1, y0, zt], [x1, ym, zr], [x0, ym, zr]], opts);
    this._plane([[x1, y1, zt], [x0, y1, zt], [x0, ym, zr], [x1, ym, zr]], opts);
    return this;
  }

  cylinder(x, y, z, r, h, sides = 8, opts = {}) {
    const base = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      base.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    return this.prism(base, z, z + h, opts);
  }

  // opts: a number (inset from the corners) or { inset, skip: [side…] };
  // sides are 'front' (-y), 'right' (+x), 'back' (+y), 'left' (-x) – skip
  // the walls shared with a joined neighbour.
  floors(x, y, w, d, z0, z1, step, opts = {}) {
    if (!LOOK.floors) return this;
    const { inset = 0.04, skip } = typeof opts === 'number' ? { inset: opts } : opts;
    for (let z = z0 + step; z < z1 - step * 0.3; z += step) {
      for (const { n, a, b } of boxSides(x, y, w, d, inset, skip)) {
        this.line([[a[0], a[1], z], [b[0], b[1], z]], { facing: n });
      }
    }
    return this;
  }

  mullions(x, y, w, d, z0, z1, step, opts = {}) {
    const { inset = 0.03, skip } = typeof opts === 'number' ? { inset: opts } : opts;
    for (const { n, a, b } of boxSides(x, y, w, d, 0, skip)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const count = Math.max(1, Math.round(len / step));
      for (let k = 1; k < count; k++) {
        const t = k / count;
        const px = a[0] + (b[0] - a[0]) * t;
        const py = a[1] + (b[1] - a[1]) * t;
        this.line([[px, py, z0 + inset], [px, py, z1 - inset]], { facing: n });
      }
    }
    return this;
  }

  // Punched windows: a row per storey (`step` high) between z0 and z1, about
  // `spacing` apart along every wall. opts = {
  //   skip     sides to leave blank (as for floors)
  //   w, h     window size as fractions of spacing / step (0.45, 0.45)
  //   ribbon   true = one long window band per storey instead
  //   from     first storey to draw (0; 1 = leave the ground floor blank)
  // }
  windows(x, y, w, d, z0, z1, step, spacing = 0.09, opts = {}) {
    const { skip, ribbon = false, from = 0 } = opts;
    let ww = spacing * (opts.w ?? 0.45), wh = step * (opts.h ?? 0.45);
    if (LOOK.tall && !ribbon) {
      // about 2:3 upright, as big as the bay allows
      wh = step * Math.max(opts.h ?? 0.45, 0.5);
      ww = Math.min(spacing * 0.55, wh * 0.66);
    }
    const sill = LOOK.sill && !LOOK.ink && !ribbon ? Math.min(0.012, ww * 0.25) : 0;
    // ink: solid windows, and fewer of them (wider bays, same window size)
    const cls = LOOK.ink ? 'ink' : undefined;
    if (LOOK.ink && !ribbon) spacing *= LOOK.thin;
    const storeys = Math.round((z1 - z0) / step);
    for (const { n, a, b } of boxSides(x, y, w, d, 0, skip)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      const at = (t, z) => [a[0] + ux * t, a[1] + uy * t, z];
      let cols = Math.floor(len / spacing);
      if (cols < 1) continue;
      const pad = (len - cols * spacing) / 2;
      // each window in the middle of its bay – but at least LOOK.clear from
      // the corners (where the pen's lines would run into it): then spread
      // evenly between, one fewer while they would stand too close
      const clear = Math.min(LOOK.clear, (len - ww) / 2);
      let place = (c) => pad + c * spacing + (spacing - ww) / 2;
      if (place(0) < clear) {
        while (cols > 1 && (len - 2 * clear - cols * ww) / (cols - 1) < ww * 0.8) cols--;
        const step = cols > 1 ? (len - 2 * clear - ww) / (cols - 1) : 0;
        place = (c) => (cols > 1 ? clear + c * step : (len - ww) / 2);
      }
      for (let i = from; i < storeys; i++) {
        const zb = z0 + i * step + (step - wh) * (LOOK.tall ? 0.4 : 0.55), zt = zb + wh;
        if (ribbon) {
          const t0 = spacing * 0.3, t1 = len - spacing * 0.3;
          this.line([at(t0, zb), at(t1, zb), at(t1, zt), at(t0, zt), at(t0, zb)], { facing: n, cls, bay: spacing });
          continue;
        }
        for (let c = 0; c < cols; c++) {
          const t0 = place(c), t1 = t0 + ww;
          this.line([at(t0, zb), at(t1, zb), at(t1, zt), at(t0, zt), at(t0, zb)], { facing: n, cls });
          if (sill) this.line([at(t0 - sill, zb - sill * 0.6), at(t1 + sill, zb - sill * 0.6)], { facing: n });
        }
      }
    }
    return this;
  }

  gableY(x, y, z, w, d, h, roofH, opts = {}) {
    const x0 = x, x1 = x + w, y0 = y, y1 = y + d, xm = x + w / 2;
    const zt = z + h, zr = zt + roofH;
    this._grow([[x0, y0], [x1, y1]], z, h);
    this.solid(xm, y + d / 2, z + (h + roofH) / 2);
    this._walls([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z, zt, opts, { 0: { peak: zr }, 2: { peak: zr } });
    this._foot([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z, h);
    this._plane([[x0, y1, zt], [x0, y0, zt], [xm, y0, zr], [xm, y1, zr]], opts);
    this._plane([[x1, y0, zt], [x1, y1, zt], [xm, y1, zr], [xm, y0, zr]], opts);
    return this;
  }

  // Block with any common roof. roof = {
  //   h        roof height (0 = flat)
  //   ridge    'x' (default) or 'y': direction of the ridge
  //   hip      [start, end]: how far the ridge stops short of each end
  //            (0 = gable end; half the length on both = pyramid).
  //            A number sets both. Default 0.
  //   mansard  { h, inset }: a steep lower roof first, the roof above it.
  //            Gable ends (hip 0) stay vertical there.
  //   hatch    false = no pencil hatching on the roof planes
  //   on       () => …: drawing on the roof, done with the roof's solid
  //            current (say, a hand-drawn roof)
  // }
  // g.roofed(x, y, 0, w, d, h, { h: 0.15 }) is g.gable(...);
  // { h: 0.1, hip: w / 2, ridge: 'x' } on a square is a pyramid roof.
  roofed(x, y, z, w, d, h, roof = {}, opts = {}) {
    const alongY = roof.ridge === 'y';
    // canonical frame: u along the ridge (0..L), v across (0..D)
    const L = alongY ? d : w, D = alongY ? w : d;
    const P = alongY ? (u, v, zz) => [x + v, y + u, zz] : (u, v, zz) => [x + u, y + v, zz];
    const face = (pts) => {
      const out = pts.map(([u, v, zz]) => P(u, v, zz)).filter((p, i, a) => {
        const q = a[(i + a.length - 1) % a.length];
        return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 1e-9;
      });
      if (out.length < 3) return;
      // swapping axes mirrors the frame: keep faces counter-clockwise
      this.face(alongY ? out.reverse() : out, opts);
    };
    // a hatched roof plane: eave corners first, then the top edge
    const plane = (pts) => {
      face(pts);
      const q = pts.map(([u, v, zz]) => P(u, v, zz));
      if (roof.hatch !== false) this._hatch(q, newellNormal(alongY ? [...q].reverse() : q));
    };
    const hip = Array.isArray(roof.hip) ? roof.hip : [roof.hip ?? 0, roof.hip ?? 0];
    const rh = roof.h ?? 0, zt = z + h;
    const m = roof.mansard;

    // gable ends (a pitched roof, no hip there, no mansard): their walls
    // run on up to the ridge (_walls), whose ends sit on their peaks – the
    // roof doesn't overhang them, so the two meet in one point
    const gabled = [!m && rh > 0 && !(hip[0] > 0), !m && rh > 0 && !(hip[1] > 0)];
    // (the eaves beside them: on the walls along v = 0 and v = D, none
    // over a wall shared with a neighbour – as below)
    const eaveAt = (v) => {
      const [px] = P(L / 2, v, 0);
      return (this.join.left && px <= -0.5 + 1e-6) || (this.join.right && px >= 0.5 - 1e-6) ? 0 : (roof.eave ?? LOOK.eave);
    };
    const [e0, e1] = [eaveAt(0), eaveAt(D)];
    // (each gable wall's corners a, b – in _walls' order round the base –
    // on the v = 0 or the v = D side)
    const gables = {};
    if (gabled[0]) gables[alongY ? 0 : 3] = alongY ? { peak: zt + rh, ea: e0, eb: e1 } : { peak: zt + rh, ea: e1, eb: e0 };
    if (gabled[1]) gables[alongY ? 2 : 1] = alongY ? { peak: zt + rh, ea: e1, eb: e0 } : { peak: zt + rh, ea: e0, eb: e1 };

    this._grow([[x, y], [x + w, y + d]], z, h);
    this.solid(x + w / 2, y + d / 2, z + (h + rh + (m?.h ?? 0)) / 2);
    this._walls([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z, zt, opts, gables);
    this._foot([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z, h);
    // The roof is its own solid just in front of the walls, so window lines
    // drawn on the walls afterwards stay under the eaves.
    const walls = this.current;
    this.current = { depth: walls.depth + 1e-6, parts: [], at: walls.at, box: walls.box, fixed: true };
    this.solids.push(this.current);
    const onWalls = (fn) => { const roofSolid = this.current; this.current = walls; fn(); this.current = roofSolid; };

    // mansard: lower roof from the wall tops to an inset rectangle
    let [u0, u1, v0, v1, zb] = [0, L, 0, D, zt];
    if (m) {
      const iv = m.inset ?? 0.05;
      const iu0 = hip[0] > 0 ? iv : 0, iu1 = hip[1] > 0 ? iv : 0;
      const zm = zt + m.h;
      plane([[0, 0, zt], [L, 0, zt], [L - iu1, iv, zm], [iu0, iv, zm]]);
      plane([[L, D, zt], [0, D, zt], [iu0, D - iv, zm], [L - iu1, D - iv, zm]]);
      plane([[0, D, zt], [0, 0, zt], [iu0, iv, zm], [iu0, D - iv, zm]]);
      plane([[L, 0, zt], [L, D, zt], [L - iu1, D - iv, zm], [L - iu1, iv, zm]]);
      [u0, u1, v0, v1, zb] = [iu0, L - iu1, iv, D - iv, zm];
    }

    if (rh <= 0) {
      face([[u0, v0, zb], [u1, v0, zb], [u1, v1, zb], [u0, v1, zb]]);
      roof.on?.();
      this.current = walls;
      return this;
    }
    const vm = (v0 + v1) / 2, zr = zb + rh;
    const span = u1 - u0;
    let ra = u0 + Math.min(hip[0], span / 2), rb = u1 - Math.min(hip[1], span / 2);
    if (ra > rb) ra = rb = (ra + rb) / 2;

    // Eaves: the roof planes run on past the walls, their edge level with the
    // wall tops (a touch flatter there, so the top-floor windows stay clear),
    // with a thin board under the edge. Not over a wall shared with a
    // neighbour, and not on mansards.
    const e = m ? 0 : (roof.eave ?? LOOK.eave);
    const shared = (u, v) => {
      const [px] = P(u, v, 0);
      return (this.join.left && px <= -0.5 + 1e-6) || (this.join.right && px >= 0.5 - 1e-6);
    };
    const ev0 = shared(L / 2, v0) ? 0 : e, ev1 = shared(L / 2, v1) ? 0 : e;
    const eu0 = gabled[0] || shared(u0, D / 2) ? 0 : e, eu1 = gabled[1] || shared(u1, D / 2) ? 0 : e;
    const [U0, U1, V0, V1] = [u0 - eu0, u1 + eu1, v0 - ev0, v1 + ev1];
    const RA = ra > u0 ? ra : U0, RB = rb < u1 ? rb : U1;

    // gables on a mansard belong to the walls, so the verges overlap them
    // (other gables are the walls' own, _walls)
    onWalls(() => {
      if (ra <= u0 && !gabled[0]) face([[u0, v1, zb], [u0, v0, zb], [u0, vm, zr]]);
      if (rb >= u1 && !gabled[1]) face([[u1, v0, zb], [u1, v1, zb], [u1, vm, zr]]);
    });
    const f = e ? LOOK.fascia : 0;
    if (f) {
      if (ev0) face([[U0, V0, zb - f], [U1, V0, zb - f], [U1, V0, zb], [U0, V0, zb]]);
      if (ev1) face([[U1, V1, zb - f], [U0, V1, zb - f], [U0, V1, zb], [U1, V1, zb]]);
      if (ra > u0 && eu0) face([[U0, V1, zb - f], [U0, V0, zb - f], [U0, V0, zb], [U0, V1, zb]]);
      if (rb < u1 && eu1) face([[U1, V0, zb - f], [U1, V1, zb - f], [U1, V1, zb], [U1, V0, zb]]);
    }
    plane([[U0, V0, zb], [U1, V0, zb], [RB, vm, zr], [RA, vm, zr]]);
    plane([[U1, V1, zb], [U0, V1, zb], [RA, vm, zr], [RB, vm, zr]]);
    if (ra > u0) plane([[U0, V1, zb], [U0, V0, zb], [RA, vm, zr]]);
    if (rb < u1) plane([[U1, V0, zb], [U1, V1, zb], [RB, vm, zr]]);
    roof.on?.();
    this.current = walls;
    return this;
  }

  // Solid of revolution around the vertical axis at (x, y): profile is
  // [[radius, height]…] from the bottom up (radius 0 = a point). Domes,
  // spires, cooling towers, water towers, tapered chimneys.
  // opts.phase turns the polygon (in fractions of a side).
  // opts.smooth: a smooth round body – no facet edges, only its outline
  // (the silhouette and the near half of the bottom rim), plus the near
  // half of the profile rings listed in opts.rings (indices into profile).
  // opts.hatch (with smooth): pencil strokes down the segments listed
  // (indices into profile, segment i runs from point i to i + 1), LOOK.hatch
  // apart round the rim – a conical or domed roof drawn like the others.
  lathe(x, y, z, profile, sides = 12, opts = {}) {
    const rmax = Math.max(...profile.map((p) => p[0]));
    // (on the ground: as wide as it is at its foot, a lamp's post not its head)
    const foot = Math.max(...profile.filter((p) => p[1] <= profile[0][1] + GROUNDED.h).map((p) => p[0]));
    if (this.grounds) this._grow([[x - foot, y - foot], [x + foot, y + foot]], z, profile[profile.length - 1][1] - profile[0][1]);
    this._grow([[x - rmax, y - rmax], [x + rmax, y + rmax]]);
    const top = profile[profile.length - 1][1];
    this.solid(x, y, z + top / 2);
    const ang = (j) => ((j + (opts.phase ?? 0)) / sides) * Math.PI * 2;
    const at = (r, j, h) => [x + Math.cos(ang(j)) * r, y + Math.sin(ang(j)) * r, z + h];
    const { smooth, rings = [], hatch = [], ...faceOpts } = opts;
    const side = smooth ? { ...faceOpts, stroke: 'none' } : faceOpts;
    const seen = []; // seen[i][j]: side face j of segment i faces the viewer
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, h0] = profile[i], [r1, h1] = profile[i + 1];
      seen.push([]);
      for (let j = 0; j < sides; j++) {
        const pts = [];
        if (r0 > 0) pts.push(at(r0, j, h0), at(r0, j + 1, h0));
        else pts.push(at(0, 0, h0));
        if (r1 > 0) pts.push(at(r1, j + 1, h1), at(r1, j, h1));
        else pts.push(at(0, 0, h1));
        seen[i].push(pts.length >= 3 && this._facing(newellNormal(pts), pts[0]));
        if (pts.length >= 3) this.face(pts, side);
      }
    }
    if (smooth) {
      const n = profile.length - 1;
      // the outline, like a face's edge, drawn with a steadier hand (a
      // long curve with the usual jitter at every point would look wavy)
      const pen = { stroke: 'main', width: 1.4, wobble: 0.12, ...faceOpts }; // pen 4, as .foot
      // The outline is worked out exactly rather than from the facets: the
      // view is a linear test on normals (Camera.facing), so on each ring
      // the surface turns away from the viewer at th ± d, where the normal
      // (cos φ, sin φ, m) with m = -dr/dh is edge-on.
      const va = this._view([1, 0, 0]), vb = this._view([0, 1, 0]), vc = this._view([0, 0, 1]);
      const R = Math.hypot(va, vb), th = Math.atan2(vb, va);
      const slope = (k) => {
        const ms = [];
        for (const [p, q] of [[k - 1, k], [k, k + 1]]) {
          if (p < 0 || q > n) continue;
          const dh = profile[q][1] - profile[p][1];
          if (Math.abs(dh) > 1e-9) ms.push(-(profile[q][0] - profile[p][0]) / dh);
        }
        return ms.length ? ms.reduce((t, m) => t + m, 0) / ms.length : null;
      };
      // half-width of the near side of ring k (angle), 'full', or null (none)
      const half = (k) => {
        const m = slope(k);
        if (m === null || R < 1e-9) return null;
        const q = (-m * vc) / R;
        return q >= 1 ? null : q <= -1 ? 'full' : Math.acos(q);
      };
      const P = (r, h, phi) => [x + Math.cos(phi) * r, y + Math.sin(phi) * r, z + h];
      for (const sgn of [-1, 1]) {
        let run = [];
        const flush = () => { if (run.length > 1) this.line(run, pen); run = []; };
        for (let k = 0; k <= n; k++) {
          const [r, h] = profile[k];
          if (r <= 0) { if (run.length) run.push([x, y, z + h]); flush(); continue; }
          const d = half(k);
          if (typeof d !== 'number') { flush(); continue; }
          run.push(P(r, h, th + sgn * d));
        }
        flush();
      }
      // near halves of the rim and the chosen rings
      for (const k of [0, ...rings]) {
        const [r, h] = profile[k], d = half(k);
        if (r <= 0 || d === null) continue;
        const span = d === 'full' ? Math.PI : d, steps = Math.max(4, Math.round((span / Math.PI) * 24));
        const arc = Array.from({ length: steps + 1 }, (_, i) => P(r, h, th - span + (2 * span * i) / steps));
        this.line(arc, k === 0 ? pen : faceOpts);
      }
      // roof hatching: strokes down the chosen segments on the near side
      if (LOOK.hatch) {
        for (const i of hatch) {
          const [r0, h0] = profile[i], [r1, h1] = profile[i + 1];
          const count = Math.max(sides, Math.round((2 * Math.PI * Math.max(r0, r1)) / LOOK.hatch));
          const lod = Math.max(1, this.lod);
          for (let k = 0; k < count; k++) {
            const j = (k * sides) / count; // angle in sides
            const face = Math.floor(j) % sides;
            if (!seen[i][face] || !seen[i][(face + sides - 1) % sides] || !seen[i][(face + 1) % sides]) continue;
            const a = 0.04 + 0.08 * Math.abs(hash2(k, i, 6)), b = 0.08 + 0.2 * Math.abs(hash2(k, i, 7));
            const lerp = (t) => [r0 + (r1 - r0) * t, h0 + (h1 - h0) * t];
            const [ra, ha] = lerp(a), [rb, hb] = lerp(1 - b);
            this.line([at(ra, j, ha), at(rb, j, hb)], { cls: `roof-hatch${tierClass(tierOf(k), 'rh')}`, lod });
          }
        }
      }
    }
    const [rt] = profile[profile.length - 1];
    if (rt > 0) {
      const cap = [];
      for (let j = 0; j < sides; j++) cap.push(at(rt, j, top));
      this.face(cap, faceOpts);
    }
    return this;
  }

  // Block with a barrel-vault roof (arched halls, hangars): the arch spans
  // across the block, rising `rise` above the walls, and runs along x
  // (or along y with opts.alongY). `segs` facets make the curve.
  vault(x, y, z, w, d, h, rise, segs = 6, opts = {}) {
    const alongY = !!opts.alongY;
    const L = alongY ? d : w, D = alongY ? w : d;
    const P = alongY ? (u, v, zz) => [x + v, y + u, zz] : (u, v, zz) => [x + u, y + v, zz];
    const face = (pts) => {
      const out = pts.map(([u, v, zz]) => P(u, v, zz));
      this.face(alongY ? out.reverse() : out, opts);
    };
    const zt = z + h;
    this._grow([[x, y], [x + w, y + d]], z, h);
    this.solid(x + w / 2, y + d / 2, z + (h + rise) / 2);
    this._walls([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], z, zt, opts);
    // arch profile across v: points (v, z) from v = 0 to v = D
    const arch = [];
    for (let i = 0; i <= segs; i++) {
      const a = Math.PI * (i / segs);
      arch.push([D / 2 - Math.cos(a) * (D / 2), zt + Math.sin(a) * rise]);
    }
    for (let i = 0; i < segs; i++) {
      const [va, za] = arch[i], [vb, zb] = arch[i + 1];
      face([[0, va, za], [L, va, za], [L, vb, zb], [0, vb, zb]]);
    }
    face(arch.map(([v, zz]) => [0, v, zz]));           // end at u = 0
    face(arch.map(([v, zz]) => [L, v, zz]).reverse()); // end at u = L
    return this;
  }

  // ----- ground -----

  // Ground lines wobble like everything else with LOOK.sketch.
  groundLine(points, opts = {}) {
    return this._groundOutline(points, false, opts);
  }

  groundPoly(points, opts = {}) {
    return this._groundOutline(points, true, opts);
  }

  _groundOutline(points, closed, opts) {
    const pts = points.map(([x, y]) => [x, y, 0]);
    const n = this.ground.length;
    this._onGround = true;
    if (LOOK.sketch) {
      const { d } = this._sketch(pts, closed);
      if (d) this.ground.push(`<path d="${d}"${attrs(opts, this._lod(opts), 'gnd')}/>`);
    } else {
      for (const run of this._screenRuns(pts, closed)) {
        this.ground.push(`<${closed ? 'polygon' : 'polyline'} points="${run.map(([sx, sy]) => `${r2(sx)},${r2(sy)}`).join(' ')}"${attrs(opts, this._lod(opts), 'gnd')}/>`);
      }
    }
    this._onGround = false;
    if (this.ground.length > n) {
      const cam = this.camera;
      let at;
      if (cam.perspective) {
        // the nearest point in front, so the photo's nearer ground bands
        // don't cover part of it
        for (const [px, py] of points) {
          const w = this.toWorld(px, py), a = cam.ahead(...w);
          if (a >= cam.near && (!at || a < cam.ahead(...at))) at = w;
        }
      }
      if (!at) at = this.toWorld(points.reduce((a, p) => a + p[0], 0) / points.length, points.reduce((a, p) => a + p[1], 0) / points.length);
      while (this.groundAt.length < this.ground.length) this.groundAt.push(at);
    }
    return this;
  }

  groundCircle(x, y, r, opts = {}) {
    if (this.camera.perspective) {
      const ring = Array.from({ length: 16 }, (_, i) => [x + Math.cos((i / 16) * Math.PI * 2) * r, y + Math.sin((i / 16) * Math.PI * 2) * r]);
      return this.groundPoly(ring, opts);
    }
    this._onGround = true;
    const [sx, sy] = this._project(...this._world(x, y, 0));
    this._onGround = false;
    const [rx, ry] = this.camera.groundEllipse(r);
    this.groundAt.push(this.toWorld(x, y));
    this.ground.push(`<ellipse cx="${r2(sx)}" cy="${r2(sy)}" rx="${r2(rx)}" ry="${r2(ry)}"${attrs(opts, this._lod(opts), 'gnd')}/>`);
    return this;
  }

  groundCurve(p0, c, p1, opts = {}, samples = 10) {
    const pts = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
      pts.push([a * p0[0] + b * c[0] + d * p1[0], a * p0[1] + b * c[1] + d * p1[1]]);
    }
    return this.groundLine(pts, opts);
  }

  // A shape standing at local (x, y) that casts a shadow on the ground:
  // shape = { kind, … } as render/shadows.js castShapes takes, without
  // `at` (heights from the ground, grid units).
  cast(x, y, shape) {
    if (this.casting) this.casts.push({ ...shape, at: this.toWorld(x, y) });
    return this;
  }

  // Local point -> world (x, y).
  toWorld(x, y) {
    const [wx, wy] = this._world(x, y, 0);
    return [wx, wy];
  }

  // Run fn with a higher detail level for everything it draws.
  detailed(level, fn) {
    const prev = this.lod;
    this.lod = Math.max(prev, level);
    fn();
    this.lod = prev;
    return this;
  }

  // Does a surface with local normal n face the viewer? (For drawings that
  // outline curved or broken shapes themselves.)
  facing(n) {
    return this._facing(n);
  }

  isFree(x, y, r = 0) {
    return !this.free || this.free(x, y, r);
  }

  // A lamp's head at local (x, y), h above the ground: where its light
  // hangs at night (painter.lamps, world x, y and the height).
  lampAt(x, y, h) {
    const [lx, ly] = this._turn(x, y);
    (this.lamps ??= []).push([this.ox + lx, this.oy + ly, h]);
    return this;
  }

  // `dir`: the way a car parked there faces (local; default nose to +y).
  spot(x, y, dir = [0, 1]) {
    const [wx, wy] = this._world(x, y, 0);
    const [dx, dy] = this._turn(dir[0], dir[1]);
    this.spots.push([wx, wy, Math.atan2(dy, dx)]);
    return this;
  }

  // A chimney's mouth at local (x, y, z), giving off smoke of `kind`
  // (render/particles.js PARTICLES) at size k. Call right after drawing
  // the chimney, so it moves with it on the relief.
  vent(x, y, z, kind = 'house', k = 1) {
    const [lx, ly] = this._turn(x, y);
    const at = [this.ox + lx, this.oy + ly, this.oz + this.level + z];
    const [x0, y0] = this._project(...at);
    const seed = Math.imul(Math.round(at[0] * 997), 2654435761) ^ Math.imul(Math.round(at[1] * 991), 40503) ^ Math.round(z * 1013);
    this.vents.push({ x: x0, y: y0, at, kind, k, seed: seed >>> 0 });
    return this;
  }

  // Ground point (world x, y) -> scene px, as this painter draws its ground:
  // for drawing its shadows (render/shadows.js).
  groundProjector() {
    const at = this.rigid, lift = this.follow ? null : this.rigid;
    return (x, y) => this.camera.project(x, y, this.oz, at, lift);
  }

  // Combine another painter's output (same camera) into this one. `aside`:
  // what it drew isn't the building itself (its yard, its plot) – toSVG
  // groups each such piece in a <g class="aside">, so the building's own
  // parts can be told apart (Renderer.buildingParts).
  merge(other, { aside = false } = {}) {
    if (aside) for (const one of [...other.solids, ...other.panes]) one.aside = true;
    this.feet.push(...other.feet);
    this.casts.push(...other.casts);
    this.panes.push(...other.panes);
    this.top = Math.max(this.top, other.top + other.oz - this.oz);
    this.solids.push(...other.solids);
    this.ground.push(...other.ground);
    this.groundAt.push(...other.groundAt);
    this.spots.push(...other.spots);
    this.vents.push(...other.vents);
    return this;
  }

  line(points, opts = {}) {
    this._ensure(...points[0]);
    this._spread(points);
    if (opts.facing && !this._facing(opts.facing, points[0])) return this;
    const lod = opts.lod ?? (opts.facing ? Math.max(2, this.lod) : this.lod);
    if (lod > this.keep) return this;
    if (opts.cls === 'ink' && paintedOn() && this._arch(points, lod)) return this;
    if (opts.cls === 'ink' && (this.camera.perspective || LOOK.open) && this._window(points, opts, lod)) return this;
    this.current.parts.push(this._outline(points, false, opts, lod));
    return this;
  }

  // A window in a Painted scheme: a small dark opening with a round top, as
  // in a gouache of a village – narrower and lower than the window it
  // stands for, in its middle. `points`: its outline on the wall, closed
  // (bottom left, bottom right, top right, top left, back to the start).
  // False if it isn't one.
  _arch(points, lod) {
    if (points.length !== 5) return false;
    const [p0, p1, , p3] = points;
    const u = [0, 1, 2].map((i) => p1[i] - p0[i]), v = [0, 1, 2].map((i) => p3[i] - p0[i]);
    const w = Math.hypot(...u), h = Math.hypot(...v);
    if (w < 1e-6 || h < 1e-6) return false;
    const W = 0.6, H = 0.8, r = (W * w) / 2;
    const at = (x, y) => [0, 1, 2].map((i) => p0[i] + (u[i] / w) * x + (v[i] / h) * y);
    const x0 = (w - W * w) / 2, cx = w / 2, y0 = (h - H * h) / 2, spring = Math.max(y0, y0 + H * h - r);
    const pts = [at(x0, y0), at(x0 + W * w, y0)];
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * Math.PI;
      pts.push(at(cx + Math.cos(a) * r, spring + Math.sin(a) * r));
    }
    this.current.parts.push(this._outline(pts, true, { cls: 'arch', wobble: 0.1 }, lod));
    return true;
  }

  // An ink window (a closed outline of four corners: bottom left, bottom
  // right, top right, top left) drawn open, as a frame: in a photo always,
  // on the map with LOOK.open. Its glazing bars – a casement's cross, a
  // ribbon's mullions every opts.bay – only close up: in a photo once the
  // window is PHOTO_PANE px wide, on the map when the building is drawn
  // `near` (Renderer.paintStructure, lod.near) and the window is LOOK.pane
  // wide. On the map they go after the solid's other parts, so the frames
  // of a wall make one run (mergeRuns) and the bars another, rather than
  // an element each.
  _window(points, opts, lod) {
    if (points.length !== 5) return false;
    const photo = this.camera.perspective;
    const [a, b, c, e] = points;
    const scr = (p) => this._project(...this._world(p[0], p[1], p[2]));
    const [sa, sb, sc] = [scr(a), scr(b), scr(c)];
    this.openings.push([a, b, c, e]);
    // on a building let go, broken and boarded up – and dark at night
    const fate = windowFate(this.seed, this.decay, a, c);
    // kept for the night, with its number, 0–99, seeded by where it is: the
    // map lights so many hundredths of its windows, the lowest numbers first;
    // and one low on its wall the light it throws on the ground in front
    // (SPILL), out along the wall's normal and widening (opts.facing: the
    // wall's outward normal, as windows() gives it)
    if (!photo && !fate) {
      const mid = this._world((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2);
      const n = Math.min(99, Math.floor(hash(mid[0] * 31.7 + mid[2] * 13.1, mid[1] * 17.3) * 100));
      let spill = null;
      const f = opts.facing, ul = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (f && ul > 1e-6 && a[2] <= SPILL.below) {
        const fl = Math.hypot(f[0], f[1]) || 1, [nx, ny] = [f[0] / fl, f[1] / fl], [ux, uy] = [(b[0] - a[0]) / ul, (b[1] - a[1]) / ul];
        // out from the wall's foot under it, the far edge bowed and uneven
        // (seeded by where the window is), as a hand rounds it off
        const reach = SPILL.reach, wide = ul * SPILL.widen, far = [];
        for (let i = 0; i <= 6; i++) {
          const t = i / 6, r = reach * (1 + 0.35 * Math.sin(Math.PI * t) + 0.18 * (hash(mid[0] + i, mid[1] * 3.1) - 0.5));
          const along = -wide + (ul + 2 * wide) * (1 - t); // from b's side round to a's
          const base = [a[0] + ux * along, a[1] + uy * along];
          far.push([base[0] + nx * r, base[1] + ny * r, 0]);
        }
        spill = [[a[0], a[1], 0], [b[0], b[1], 0], ...far].map(scr);
      }
      this.panes.push({ pts: [sa, sb, sc, scr(e)], n, spill });
    }
    const wide = Math.hypot(sb[0] - sa[0], sb[1] - sa[1]), high = Math.hypot(sc[0] - sb[0], sc[1] - sb[1]);
    const out = this.current.parts;
    // the map's windows are 1–3 px at zoom 1: bars (and shards) only where there's room
    const room = !(photo ? wide < PHOTO_PANE : !this.near || (wide * 32) / this.camera.tile < LOOK.pane);
    if (fate) return this._brokenWindow(points, opts, lod, fate, room), true;
    out.push(this._outline(points, false, { ...opts, cls: 'pane', round: LOOK.round.windows }, lod));
    if (!room) return true;
    const late = photo ? out : (this.current.late ??= []);
    const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
    const bar = (p, q) => late.push(this._outline([p, q], false, { ...opts, cls: 'pane bar' }, lod));
    // in a photo, big enough, the sill under it: a little wider than the
    // window, just below it
    if (photo && wide >= PHOTO_SILL) {
      const down = (p) => p.map((v, i) => v + (a[i] - e[i]) * 0.08);
      bar(down(mix(a, b, -0.1)), down(mix(a, b, 1.1)));
    }
    if (opts.bay && wide > high * 3) {
      // a band of windows: a mullion every bay
      const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / opts.bay);
      for (let i = 1; i < n; i++) bar(mix(a, b, i / n), mix(e, c, i / n));
      return true;
    }
    // a casement: a bar down the middle and a transom
    bar(mix(a, b, 0.5), mix(e, c, 0.5));
    bar(mix(a, e, 0.68), mix(b, c, 0.68));
    return true;
  }

  // A building let go (render/decay.js): once it's drawn, holes in its
  // roof, its plaster fallen off its walls and cracks in them.
  letGo() {
    letGo(this);
    return this;
  }

  // A window on a building let go (render/decay.js), `points` as _window's:
  // boarded up, two planks nailed across its dark hole – and where the
  // glass was broken (not gone), shards of it left in the frame's corners
  // showing round them (only where there's `room` to see it).
  _brokenWindow(points, opts, lod, fate, room) {
    const [a, b, c, e] = points;
    const out = this.current.parts;
    const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
    const at = (u, v) => mix(mix(a, b, u), mix(e, c, u), v); // u across, v up
    out.push(this._outline(points, false, { ...opts, cls: 'ink', round: LOOK.round.windows }, lod));
    if (fate === 'broken' && room) {
      // a jagged piece in one bottom corner and one top corner
      const lo = hash2(a[0] * 97, a[1] * 89, 7) > 0, hi = hash2(c[0] * 83, c[2] * 79, 11) > 0;
      const shard = (pts) => out.push(this._outline([...pts, pts[0]], false, { ...opts, cls: 'pane', wobble: 0.3 }, lod));
      shard(lo ? [at(0, 0), at(0.55, 0), at(0.3, 0.22), at(0.16, 0.5), at(0, 0.62)] : [at(1, 0), at(1, 0.48), at(0.78, 0.3), at(0.6, 0.12), at(0.42, 0)]);
      shard(hi ? [at(1, 1), at(0.5, 1), at(0.7, 0.82), at(1, 0.66)] : [at(0, 1), at(0, 0.7), at(0.24, 0.84), at(0.4, 1)]);
    }
    // the planks, running on a little past the frame, one a bit askew
    const plank = (v0, v1, t) => out.push(this._outline([at(-0.14, v0), at(1.14, v1), at(1.14, v1 + t), at(-0.14, v0 + t), at(-0.14, v0)], false, { ...opts, cls: 'pane', wobble: 0.4 }, lod));
    plank(0.14, 0.26, 0.24);
    plank(0.6, 0.54, 0.24);
  }

  disc(x, y, z, r, opts = {}) {
    this._ensure(x, y, z);
    const a = this._anchor(x, y, z);
    if (!a) return this;
    const [sx, sy, t] = a;
    this.current.parts.push(`<circle cx="${r2(sx)}" cy="${r2(sy)}" r="${r2(r * t)}"${attrs(opts, this._lod(opts))}/>`);
    return this;
  }

  shape(x, y, z, points, opts = {}) {
    this._ensure(x, y, z);
    const a = this._anchor(x, y, z);
    if (!a) return this;
    const [sx, sy, t] = a;
    const p = points.map(([u, v]) => [r2(sx + u * t), r2(sy - v * t)]);
    this._cover(p);
    // (coloured: a crown's paint, by where the tree stands, see _wash)
    if (washOn() && /\b(crown|pool)\b/.test(opts.cls ?? '')) {
      const [wx, wy] = this._world(x, y, z);
      opts = { ...opts, cls: `${opts.cls} t${Math.floor((hash2(wx, wy, 11) + 1) * 2.5) % 5}` };
    }
    if (!opts.smooth) {
      this.current.parts.push(`<polygon points="${p.map((q) => q.join(',')).join(' ')}"${attrs(opts, this._lod(opts))}/>`);
      return this;
    }
    // quadratic curves from midpoint to midpoint, each point a control point
    const mid = (a, b) => [r2((a[0] + b[0]) / 2), r2((a[1] + b[1]) / 2)];
    let d = `M${mid(p[p.length - 1], p[0]).join(' ')}`;
    for (let i = 0; i < p.length; i++) d += `Q${p[i].join(' ')} ${mid(p[i], p[(i + 1) % p.length]).join(' ')}`;
    this.current.parts.push(`<path d="${d}Z"${attrs(opts, this._lod(opts), 'filled')}/>`);
    return this;
  }

  strokes(x, y, z, lines, opts = {}) {
    return this.strokeGroups([{ x, y, z, lines }], opts);
  }

  strokeGroups(groups, opts = {}) {
    groups = groups.filter((gr) => gr.lines.length);
    if (!groups.length) return this;
    this._ensure(groups[0].x, groups[0].y, groups[0].z);
    // one decimal is plenty for these small glyphs, and keeps the markup small
    const r1 = (n) => Math.round(n * 10) / 10;
    // (a crown's outline and its leaves in the crown's own paint, by where
    // the tree stands as shape() picks it: the coloured sketch, html.tint)
    if (washOn() && /\b(crown-line|leaf)\b/.test(opts.cls ?? '')) {
      const [wx, wy] = this._world(groups[0].x, groups[0].y, groups[0].z);
      opts = { ...opts, cls: `${opts.cls} crown t${Math.floor((hash2(wx, wy, 11) + 1) * 2.5) % 5}` };
    }
    let d = '';
    for (const { x, y, z, lines } of groups) {
      const a = this._anchor(x, y, z);
      if (!a) continue;
      const [sx, sy, t] = a;
      for (const pts of lines) d += pts.map(([u, v], i) => `${i ? 'L' : 'M'}${r1(sx + u * t)} ${r1(sy - v * t)}`).join('');
    }
    this.current.parts.push(`<path d="${d}"${attrs(opts, this._lod(opts), 'glyph')}/>`);
    return this;
  }

  toGroundSVG() {
    return this.ground.join('');
  }

  // The solid just started is a tree that leans in the wind about its foot
  // (local x, y): toSVG wraps it in a <g class="sway"> carrying the foot's
  // scene point, which Renderer.swayTrees tilts. Only with `sways` (garden
  // trees in a building's drawing; forest clumps lean as a whole).
  // `trees`, if given, gets where it stands on the map (the birds sit in it).
  swayFrom(x, y) {
    if (this.trees) {
      const [lx, ly] = this._turn(x, y);
      this.trees.push([this.ox + lx, this.oy + ly]);
    }
    if (this.sways && this.current) this.current.sway = this._project(...this._world(x, y, 0));
  }

  toSVG() {
    return orderSolids(this.solids, this.camera.quarterView?.()[1]).map((s) => (s.sway
      ? `<g class="sway" data-foot="${r2(s.sway[0])} ${r2(s.sway[1])}">${s.parts.join('')}</g>`
      : s.aside ? `<g class="aside">${s.parts.join('')}${s.late?.join('') ?? ''}</g>`
        : s.parts.join('') + (s.late?.join('') ?? ''))).join('');
  }
}
