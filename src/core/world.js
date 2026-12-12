// The single source of truth for game state. Everything that changes the
// world goes through a World method, which validates it and emits an event.
// Everything here is plain data and round-trips through toJSON/fromJSON.
//
// Two grids:
//   grid – the main dots (buildings, roads)
//   fine – twice as dense (footpaths, railways – so their curves can be
//          gentler). Fine node (2x, 2y) sits on main dot (x, y).
//
// This file keeps the set-up, the grid and the lookups, saving and loading;
// the rest of World's methods are in ./world/, by topic: networks.js
// (roads, paths, rails, fences, bridges, sidewalks), placement.js (what may
// be built where), access.js (sites, exits, facing, access) and
// structures.js (placing, fire, removing, converting; features). Each is a
// class whose methods are copied onto World.prototype (at the end), so all
// share `this`.

import { Land } from './land.js';
import { EventBus } from './events.js';
import { CONFIG } from '../config.js';
import { townName } from './townName.js';
import { Grid } from './grid.js';
import { Terrain } from '../terrain/terrain.js';
import { findHills } from '../terrain/hills.js';
import { DENSE_WET } from '../terrain/rivers.js';
import { RoadNetwork } from '../roads/network.js';
import { NetworkLayer } from '../roads/layer.js';
import { Ways } from '../roads/ways.js';
import { STRUCTURE_TYPES, footprintOffsets, joinSides, courtSides } from '../../structures/index.js';
import { FEATURE_TYPES } from '../../features/index.js';
import { History } from './history.js';
import { SpatialIndex, rectOutline } from './spatial.js';
import { WorldNetworks } from './world/networks.js';
import { WorldPlacement, COURT_TO } from './world/placement.js';
import { WorldAccess } from './world/access.js';
import { WorldStructures } from './world/structures.js';
import { WorldCrops } from './world/crops.js';
import { fieldEdgesToCrops } from '../sim/fields.js';
import { carsToJSON, carsFromJSON } from '../sim/cars.js';

// 11: positions and angles (free placement). Older saves aren't converted:
// the game says so and starts a new map (OldSaveError).
const SAVE_VERSION = 12; // 12: the ways graph (roads/ways.js) instead of dot networks

// A save from before SAVE_VERSION: not loaded (the town was laid out on
// dots that are going away).
export class OldSaveError extends Error {
  constructor(version) {
    super(`Save is from an older version (${version})`);
    this.code = 'old-save';
  }
}

// _rebodyAround(): how near a free house's middle another's body comes
// for the two to share a wall or a court to give way
const REBODY_REACH = 1.6;

export class World {
  constructor({ width, height, seed = 1, name, hilliness = 1, rockiness = 1, land = 'square' }) {
    this.seed = seed;
    this.land = new Land(width, height, seed, land); // the map's own shape inside the grid (core/land.js)
    this.hilliness = hilliness; // scales the seed's hills (terrain/elevation.js)
    this.rockiness = rockiness; // 0–1, how much of the steep ground is rock (terrain/rocks.js)
    this.name = name || townName(seed); // what the player calls the town (older saves: from the seed)
    this.events = new EventBus();
    this.grid = new Grid(width, height);
    this.fine = new Grid(2 * width - 1, 2 * height - 1);
    this.initCrops(); // crop fields, painted on the squares between the dense dots (world/crops.js)
    this.terrain = new Terrain(this.grid);
    // Structures and features have a position in world units (x, y; for a
    // structure the middle of its footprint) and structures an angle
    // (radians, the way the front looks: rotation r = r·π/2, front
    // (sin a, -cos a)), kept up to date as they're indexed (poseStructure).
    // For now they're still placed on the dots (node, rotation), and only
    // the placement rules should read those – see README, Free placement.
    this.structures = new Map();      // id -> { id, no, type, x, y, angle, node, rotation, seed, data }
    this.features = new Map();        // id -> { id, type, x, y, node, ox, oy, variant, scale }
    this.structureIndex = new SpatialIndex(); // structure id by outline (outlineOf)
    this.featureIndex = new SpatialIndex();   // feature id by a small square round it
    this.structureAtNode = new Map(); // node -> structure id (every footprint node)
    this.featureAtNode = new Map();   // node -> feature id
    this.nextId = 1;
    this.nextNo = 1; // the next house number (numberStructure); a number gone with its building isn't given again
    this.cars = new Map(); // id -> the town's cars, parked or driving (src/sim/cars.js)
    this.nextCar = 1;
    this.time = 0; // simulated seconds the town has been running (the clock, kept in the save)
    this.weather = { kind: 'fair', from: 'fair', since: 0, until: 0, n: 0 }; // the weather now, the one before, since and until when (world.time), and how many changes so far (src/sim/weather.js)
    this.story = { seen: [], vars: {}, unlocks: [], places: {} }; // what the story has told, set, unlocked and picked (src/story/)
    this.chronicle = { entries: [], marks: [] }; // the town's chronicle (src/sim/chronicle.js)
    this.history = new History(this); // undo and redo of the player's changes; every change below calls history.touch() first

    // All the ways – roads, footpaths, railways, fences – as one graph
    // (roads/ways.js), the only truth about them. The layers below, and
    // the street sets, are its dot view (roads/dotView.js), rebuilt by
    // syncWays / refreshNetwork whenever it changes, for what still reads
    // dots (stage D of README, Free placement).
    this.ways = new Ways();
    this.sidewalks = new Set(); // edgeKey of road segments that are streets (have sidewalks)
    this.lanes = new Set();     // edgeKey of road segments that are single-track lanes (never streets)
    this.laneWalks = new Map(); // edgeKey of lanes -> sides with a sidewalk: bit 1 left of the way from
                                // the lower dot to the higher (offsetPolyline +), bit 2 right

    this.networks = {
      road: new NetworkLayer({
        id: 'road',
        grid: this.grid,
        scale: 1,
        isBlocked: (n) => this.isRoadBlocked(n),
        conflicts: (a, b) => this.railAlong(a, b),
        occupied: (a, b) => this.freeBuildingOn('road', a, b, CONFIG.road.kerb),
        steep: (a, b, { lane = false } = {}) => this.grade(this.networks.road, a, b) > (lane ? CONFIG.steep.lane : CONFIG.steep.road),
        coarseOf: (n) => n,
        event: 'roads:changed',
        bridge: this.bridgeRule(2, (n) => this.railNear(n)),
      }),
      // Railways are on the dense grid, like footpaths, so bends (45° at
      // most per dot) can follow each other closely enough for smooth
      // curves. They cross roads and footpaths (level crossings) but never
      // share a segment with one, and keep clear of buildings.
      rail: new NetworkLayer({
        id: 'rail',
        grid: this.fine,
        scale: 0.5,
        isBlocked: (f) => this.isRailBlocked(f),
        occupied: (f, g) => this.freeBuildingOn('rail', f, g, 0.12),
        conflicts: (f, g) => !!this.roadOn(...this.fine.xy(f), ...this.fine.xy(g)) || this.paths.hasEdge(f, g),
        steep: (f, g) => this.grade(this.networks.rail, f, g) > CONFIG.steep.rail,
        maxTurn: Math.PI / 4,
        coarseOf: (f) => this.fineToCoarse(f),
        event: 'rails:changed',
        bridge: {
          water: (f) => this.denseWater(f),
          river: (f) => !this.denseLake(f),
          span: 5,
          taken: (f) => this.roadAtFine(f),
        },
      }),
      path: new NetworkLayer({
        id: 'path',
        grid: this.fine,
        scale: 0.5,
        isBlocked: (f) => this.isPathBlocked(f),
        occupied: (f, g) => this.freeBuildingOn('path', f, g, CONFIG.path.edge),
        // (not along a road: sidewalks come with streets, the Street tool)
        conflicts: (f, g) => !!this.roadOn(...this.fine.xy(f), ...this.fine.xy(g)) || this.rails.hasEdge(f, g),
        coarseOf: (f) => this.fineToCoarse(f),
        event: 'paths:changed',
        // a dense dot is over water by the river itself (denseWater)
        bridge: {
          water: (f) => this.denseWater(f),
          river: (f) => !this.denseLake(f),
          span: 5,
          taken: () => false,
        },
      }),
      // Fences round pastures (sim/livestock.js), on the dense dots like
      // footpaths and up any slope. Not along a road or railway (crossing
      // one is allowed, but leaves a gap there), not over water.
      fence: new NetworkLayer({
        id: 'fence',
        grid: this.fine,
        scale: 0.5,
        isBlocked: (f) => this.isPathBlocked(f),
        occupied: (f, g) => this.freeBuildingOn('fence', f, g, 0.03),
        conflicts: (f, g) => !!this.roadOn(...this.fine.xy(f), ...this.fine.xy(g)) || this.rails.hasEdge(f, g),
        coarseOf: (f) => this.fineToCoarse(f),
        event: 'fences:changed',
      }),
      // The power line (roads/power.js), laid as fences are: its wires
      // pass over roads, railways and fences, but no pole stands along one.
      // Over water too, a river or a pond – straight across, as a bridge
      // goes, but with nothing built: the wires hang from the last pole on
      // the one bank to the first on the other (no pole in the water).
      power: new NetworkLayer({
        id: 'power',
        grid: this.fine,
        scale: 0.5,
        isBlocked: (f) => this.isPathBlocked(f),
        occupied: (f, g) => this.freeBuildingOn('power', f, g, 0.03),
        conflicts: (f, g) => !!this.roadOn(...this.fine.xy(f), ...this.fine.xy(g)) || this.rails.hasEdge(f, g),
        coarseOf: (f) => this.fineToCoarse(f),
        event: 'power:changed',
        bridge: {
          water: (f) => this.denseWater(f),
          river: () => true,
          span: 10,
          taken: () => false,
        },
      }),
      // The edges of crop fields (sim/fields.js), laid as fences are but
      // not drawn: a field closed all round grows its crop.
      field: new NetworkLayer({
        id: 'field',
        grid: this.fine,
        scale: 0.5,
        isBlocked: (f) => this.isPathBlocked(f),
        occupied: (f, g) => this.freeBuildingOn('field', f, g, 0),
        conflicts: (f, g) => !!this.roadOn(...this.fine.xy(f), ...this.fine.xy(g)) || this.rails.hasEdge(f, g),
        coarseOf: (f) => this.fineToCoarse(f),
        event: 'fields:changed',
      }),
    };
    // a bus stop always faces its road: as the roads change, so may it
    this.events.on('roads:changed', () => {
      for (const s of this.structures.values()) if (STRUCTURE_TYPES[s.type]?.facesRoad) this.poseStructure(s);
    });
    this.networks.rail.pos = (f) => this.networks.rail.curvePos?.get(f) ?? this.railPos(f);
    this.networks.path.pos = (f) => this.networks.path.curvePos?.get(f) ?? this.pathPos(f);
  }

  get roads() {
    return this.networks.road.graph;
  }

  get paths() {
    return this.networks.path.graph;
  }

  get rails() {
    return this.networks.rail.graph;
  }

  get fences() {
    return this.networks.fence.graph;
  }

  // ---------- fine grid ----------

  coarseToFine(node) {
    const [x, y] = this.grid.xy(node);
    return this.fine.index(2 * x, 2 * y);
  }

  fineToCoarse(f) {
    const [fx, fy] = this.fine.xy(f);
    return fx % 2 || fy % 2 ? -1 : this.grid.index(fx / 2, fy / 2);
  }

  // Main dots touching a fine node: 1 (on a dot), 2 (between two), 4 (middle of a square).
  // A dense dot over water: in a river's band of dense dots (DENSE_WET:
  // narrower than the main dots', which reach a step either side of the
  // water), or by a lake or pond – those go by the main dots around (and
  // so does river water with no rivers' field to go by: the tests' towns).
  denseWater(f) {
    if (this.denseLake(f)) return true;
    const field = this.riverField;
    if (!field) return this.coarseAround(f).some((c) => this.terrain.isWater(c));
    const [x, y] = this.fine.xy(f);
    return field.wet(x / 2, y / 2, DENSE_WET) > 0;
  }

  denseLake(f) {
    return this.coarseAround(f).some((c) => this.terrain.isWater(c) && !this.terrain.isRiver(c));
  }

  coarseAround(f) {
    const [fx, fy] = this.fine.xy(f);
    const xs = fx % 2 ? [(fx - 1) / 2, (fx + 1) / 2] : [fx / 2];
    const ys = fy % 2 ? [(fy - 1) / 2, (fy + 1) / 2] : [fy / 2];
    const out = [];
    for (const y of ys) for (const x of xs) out.push(this.grid.index(x, y));
    return out;
  }

  // Fine nodes lying completely inside a set of main dots (a building's area).
  fineCoveredBy(nodes) {
    const set = new Set(nodes);
    const out = new Set();
    for (const n of nodes) {
      const [x, y] = this.grid.xy(n);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const fx = 2 * x + dx;
          const fy = 2 * y + dy;
          if (!this.fine.inBounds(fx, fy)) continue;
          const f = this.fine.index(fx, fy);
          if (this.coarseAround(f).every((c) => set.has(c))) out.add(f);
        }
      }
    }
    return [...out];
  }

  // ---------- queries ----------

  // The building under a point in world units (the pointer), placed freely
  // or on the dots: the one whose outline holds it – the nearest, if
  // outlines touch – or else the nearest within `reach` (a click on its
  // roof lands on the ground just behind it), or else the one on the dot
  // there. null if none.
  structureAtPoint(x, y, reach = 0.3) {
    const pick = (ids) => {
      let best = null, bd = Infinity;
      for (const id of ids) {
        const s = this.structures.get(id);
        const d = s ? Math.hypot(s.x - x, s.y - y) : Infinity;
        if (d < bd) [best, bd] = [s, d];
      }
      return best;
    };
    const under = pick(this.structureIndex.at(x, y));
    if (under) return under;
    const near = pick(this.structureIndex.near(x, y, reach));
    if (near) return near;
    const n = this.grid.nodeAt(x, y);
    return n < 0 ? null : this.structureAt(n);
  }

  structureAt(node) {
    const id = this.structureAtNode.get(node);
    return id === undefined ? null : this.structures.get(id);
  }

  featureAt(node) {
    const id = this.featureAtNode.get(node);
    return id === undefined ? null : this.features.get(id);
  }

  footprintNodes(type, node, rotation = 0) {
    return footprintOffsets(STRUCTURE_TYPES[type], rotation).map(([dx, dy]) => this.grid.offset(node, dx, dy));
  }

  nodesOf(s) {
    return this.footprintNodes(s.type, s.node, s.rotation);
  }

  // Ground height in metres at a world position: the seed's hills with the
  // river valleys cut in (terrain/elevation.js) and the steepest slopes
  // broken into cliff bands (terrain/rocks.js). `riverField` is the rivers'
  // distance field (terrain/rivers.js), null without rivers. Both are worked
  // out once per set of rivers.
  get elevation() {
    return this.relief().elevation;
  }

  get riverField() {
    return this.relief().field;
  }

  // The named hills (terrain/hills.js), highest first, found once per relief.
  get hills() {
    const r = this.relief();
    r.hills ??= findHills(r.elevation, this.grid, this.seed, {
      isWater: (x, y) => {
        const n = this.grid.nodeAt(Math.round(x), Math.round(y));
        return n >= 0 && this.terrain.isWater(n);
      },
    });
    return r.hills;
  }

  // ---------- persistence ----------

  // A structure's outline: the rectangle round its footprint, in world
  // units ([[x, y], …]; a one-dot house a 1×1 square round its middle),
  // turned with it.
  outlineOf(s) {
    return this.outlineAt(s.type, s.x, s.y, s.angle);
  }

  // A structure's body: what others and ways keep off (structureIndex), as
  // polygons. Placed freely, what it stands on (bodyPartsAt) – a village
  // house's walls in one box out to its outline's side where it shares a
  // wall with a neighbour (or a court between them) and over its own court;
  // on the dots, its whole outline.
  bodyOf(s) {
    if (!s.free) return [this.outlineOf(s)];
    const def = STRUCTURE_TYPES[s.type];
    if (def?.join) {
      let [x0, y0, x1, y1] = this.bodyBox(s.type);
      const [w] = this.outlineSize(s.type);
      const join = joinSides(this, s), court = courtSides(this, s);
      if (join.left) x0 = -w / 2;
      if (join.right) x1 = w / 2;
      if (court.left === 'own') x0 = Math.min(x0, -COURT_TO);
      if (court.right === 'own') x1 = Math.max(x1, COURT_TO);
      if (join.left || join.right || court.left === 'own' || court.right === 'own') return [this.bodyAt(s.type, s.x, s.y, s.angle, [x0, y0, x1, y1])];
    }
    return this.bodyPartsAt(s.type, s.x, s.y, s.angle);
  }

  // Sets s.x, s.y (the footprint's middle) and s.angle (the way it's drawn
  // facing, drawnRotation) from where it stands on the dots. A structure
  // placed freely (s.free, placeStructureAt) keeps its own.
  poseStructure(s) {
    if (s.free) return;
    const pts = this.nodesOf(s).map((n) => this.grid.xy(n));
    s.x = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    s.y = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    s.angle = (this.drawnRotation(s) * Math.PI) / 2;
  }

  _insertStructure(s) {
    this.structureVersion = (this.structureVersion ?? 0) + 1;
    this.structures.set(s.id, s);
    for (const n of this.nodesOf(s)) this.structureAtNode.set(n, s.id);
    if (s.x == null || !s.free) this.poseStructure(s);
    // (its walls first: whether it shares one, or has a court, goes by
    // its neighbours' – and theirs by its)
    this.structureIndex.insert(s.id, s.free ? this.bodyPartsAt(s.type, s.x, s.y, s.angle) : this.outlineOf(s));
    this._rebodyAround(s);
  }

  _unindexStructure(s) {
    this.structureVersion = (this.structureVersion ?? 0) + 1;
    for (const n of this.nodesOf(s)) {
      if (this.structureAtNode.get(n) === s.id) this.structureAtNode.delete(n);
    }
    this.structureIndex.remove(s.id);
    this._rebodyAround(s);
  }

  // A free structure placed or taken away near `s`: its body, and those of
  // the free houses that join beside it, again (bodyOf – walls shared or
  // not, courts there or not).
  _rebodyAround(s) {
    if (!s.free) return;
    const ids = this.structureIndex.near(s.x, s.y, REBODY_REACH);
    for (const id of ids) {
      const o = this.structures.get(id);
      if (o?.free && STRUCTURE_TYPES[o.type]?.join) this.structureIndex.insert(id, this.bodyOf(o));
    }
  }

  _insertFeature(f) {
    const [x, y] = this.grid.xy(f.node);
    f.x = x + (f.ox ?? 0);
    f.y = y + (f.oy ?? 0);
    this.features.set(f.id, f);
    this.featureAtNode.set(f.node, f.id);
    this.featureIndex.insert(f.id, rectOutline(f.x, f.y, 0.2, 0.2));
  }

  _unindexFeature(f) {
    if (this.featureAtNode.get(f.node) === f.id) this.featureAtNode.delete(f.node);
    this.featureIndex.remove(f.id);
  }

  rename(name) {
    name = name.trim();
    if (!name || name === this.name) return;
    this.name = name;
    this.events.emit('world:renamed', name);
  }

  toJSON() {
    return {
      version: SAVE_VERSION,
      seed: this.seed,
      name: this.name,
      hilliness: this.hilliness,
      rockiness: this.rockiness,
      land: this.land.kind,
      width: this.grid.width,
      height: this.grid.height,
      nextId: this.nextId,
      nextNo: this.nextNo,
      terrain: this.terrain.toJSON(),
      ways: this.ways.toJSON(),
      crops: this.cropsToJSON(),
      structures: [...this.structures.values()],
      features: [...this.features.values()],
      cars: carsToJSON(this),
      time: Math.round(this.time),
      weather: this.weather,
      story: this.story,
      chronicle: this.chronicle,
    };
  }

  static fromJSON(data) {
    if (data.version > SAVE_VERSION) throw new Error(`Save is from a newer version (${data.version})`);
    if ((data.version ?? 1) < SAVE_VERSION) throw new OldSaveError(data.version ?? 1);
    const world = new World({ ...data, rockiness: data.rockiness ?? 0 }); // (older saves: no rock, their ground stays as built on)
    world.terrain.load(data.terrain);

    world.ways = Ways.fromJSON(data.ways);
    // (older saves: the churchyard walls, since replaced by the cemetery's walled look)
    for (const e of [...world.ways.edges.values()]) if (!world.networks[e.kind]) world.ways.removeEdge(e.id);
    for (const kind of Object.keys(world.networks)) world.refreshNetwork(kind);
    world.cropsFromJSON(data.crops);
    fieldEdgesToCrops(world); // (older saves: fields closed in by drawn edges)

    for (const s of data.structures) {
      s.rotation ??= 0;
      s.seed ??= Math.imul(s.id, 2654435761) >>> 0;
      s.data ??= {};
      if (!STRUCTURE_TYPES[s.type]) continue;
      // Footprints may have grown since the save was made; skip what no longer fits.
      // (Not one placed freely: it stood where its body fit, and the dots
      // under it – shared with a neighbour, a footpath by its garden – would
      // drop a building the player put up.)
      if (s.free ? s.node >= 0 : world.fitsStructure(s.type, s.node, s.rotation).ok) world._insertStructure(s);
      else console.warn(`Dropped ${s.type} #${s.id}: no longer fits`);
    }
    for (const f of data.features) {
      if (FEATURE_TYPES[f.type] && !world.structureAt(f.node)) world._insertFeature(f);
    }
    world.nextId = data.nextId;
    // house numbers: a town saved before them numbers its buildings once,
    // in the order they were built (and any that became buildings since
    // get the next ones)
    world.nextNo = Math.max(data.nextNo ?? 1, ...[...world.structures.values()].map((s) => (s.no ?? 0) + 1));
    for (const s of [...world.structures.values()].sort((a, b) => a.id - b.id)) world.numberStructure(s);
    carsFromJSON(world, data.cars); // (older saves: none, each house gets its own as it drives)
    world.time = data.time ?? 0;
    if (data.weather) world.weather = { kind: data.weather.kind, from: data.weather.from, since: data.weather.since, until: data.weather.until, n: data.weather.n ?? 0, ...(data.weather.held && { held: true }) }; // (older saves start fair; without `from` or `since`, WeatherSystem works them out)
    world.story = { seen: data.story?.seen ?? [], vars: data.story?.vars ?? {}, unlocks: data.story?.unlocks ?? [], places: data.story?.places ?? {}, ...(data.story?.kecy && { kecy: data.story.kecy }), ...(data.story?.offered && { offered: data.story.offered }), ...Object.fromEntries(['times', 'started', 'ended', 'endPhoto', 'day', 'spots', 'telling', 'tips'].filter((k) => data.story?.[k] != null).map((k) => [k, data.story[k]])) }; // (offered: ui/buildMenu.js, what's new; times, started, ended, endPhoto, spots, telling: storyteller.js; day: main.js, the story's hour; tips: ui/tips.js, the hints shown) // (kecy: src/story/kecy.js, made when first told)
    const marks = data.chronicle?.marks ?? [];
    world.chronicle = { entries: data.chronicle?.entries ?? [], marks };
    // how many of the entries have been read, and the book's tab last open
    // (older saves: everything read, the book at its chronicle)
    world.chronicle.seen = data.chronicle?.seen ?? world.chronicle.entries.length;
    if (data.chronicle?.tab) world.chronicle.tab = data.chronicle.tab;
    return world;
  }
}

// World's methods are kept by topic in ./world/ – each file a class
// whose methods are copied onto World.prototype here (all share `this`).
for (const part of [WorldNetworks, WorldPlacement, WorldAccess, WorldStructures, WorldCrops]) {
  for (const key of Object.getOwnPropertyNames(part.prototype)) {
    if (key !== 'constructor') Object.defineProperty(World.prototype, key, Object.getOwnPropertyDescriptor(part.prototype, key));
  }
}
