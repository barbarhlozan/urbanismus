// Structure registry. To add a building: create a file next to this one
// (copy residential.js), then import it and add it to the list below.
// Toolbar buttons, the click menu, shortcuts and the simulation pick it up
// automatically. Every structure is one thing to build: nothing grows or
// upgrades into something else.
//
// Optional definition fields beyond those documented in residential.js:
//   category   Build menu group – see CATEGORIES (default 'housing')
//   blurb      a few words for the Build menu on what it is, e.g. 'Trees and paths'
//   size       label for the Size button when it shares a tool (default Small / Large)
//   tags       extra names agents, the story and unlocks can match, e.g. ['park']
//   access     'road' (default) or 'any' – 'any' also counts a footpath as access:
//              such a building works without a road, its people walk
//              or cycle, and its surroundings leave out the car park and garages
//   code       short prefix for annotations, e.g. 'R' -> "R-012" (default: first letter)
//   trucks     how many trucks it keeps, if it is one of config.trucks.homes (default 1)
//   site       true = fills its lot up to the road and merges with neighbouring
//              sites; drawings get the area as g.site (parks, squares)
//   canPlace(world, nodes, rotation) -> { ok, reason }
//              extra placement rule on top of free ground (stations need track)
//              When it fails, the build tool also tries the footprint turned
//              half round on the same dots (World.placementFor). It may
//              return { ok, lay } – something placing will build (a
//              station's own track); the other way round is preferred if it
//              needs no `lay`.
//   small      true = a small thing to set anywhere as a decoration (a wayside
//              cross, a well, a bus stop): no plot, yard or garden, drawn
//              round its middle, taking only the ground it's drawn on, so it
//              goes right up to a house or a road's edge
//   body       [x0, y0, x1, y1]: its body given, not measured from its drawing
//              (tools/bodies.mjs) – for what's drawn on the ground (a pond)
//   lies       true = lies on the ground and follows it, as a park does, not
//              standing level on its highest point (a pond)
//   needsRoad  true = placed freely only where a road takes it (a bus stop)
//   placed(world, s)  called once a new structure stands (a station lays its track)
//   railStop   true = trains stop here (stations, src/sim/trains.js)
//   busStop    true = buses call here (src/sim/agents.js, updateBuses)
//   tracks     [{ pts, buffer }] extra railway drawn with the real lines, in
//              local coordinates (stations' passing tracks and sidings)
//   tilt       true = may stand a little askew on its dot (see tiltOf)
//   keepsGrid  true = a single-dot structure never turned to a road at an angle
//              to the grid (squares: their paving joins the neighbours')
//   facesRoad  true = a single-dot structure that always faces its road (the
//              player can't turn it; a bus stop). Other single-dot ones can
//              be turned side or back to it (s.data.turn, World.facingRotation); all
//              but these keep the facing they were built with (World.faceOnce)
//   yards      surroundings styles it may get (see yards.js)
//   numbered   false = gets no house number, not being a building (see isNumbered)
//   court      { own }: may have a walled yard beside it (see courts.js)

import { rotateQuarter } from '../src/core/grid.js';
import { mulberry32 } from '../src/core/random.js';
import { YARDS } from './yards.js';
import { courtOf } from './courts.js';
import { LOOK } from '../src/render/painter.js';
import * as housing from './residential.js';
import * as business from './business.js';
import * as industry from './industrial.js';
import * as park from './park.js';
import * as square from './square.js';
import * as services from './services.js';
import * as heritage from './heritage.js';
import * as station from './station.js';
import { busStop } from './busStop.js';
import { wayside } from './wayside.js';
import { highSeat } from './posed.js';
import { loudspeaker } from './loudspeaker.js';
import * as small from './smallThings.js';
import * as landmarks from './landmarks.js';
import * as grounds from './grounds.js';
import * as mine from './mine.js';
import * as farm from './farm.js';
import pool from './pool.js';

// Build menu groups, in order, named as the planners of the time did:
// housing, civic amenities (občanská vybavenost – shops, pubs, schools,
// clinics and culture alike, all of it public), production, farming (and
// the works that served the farms), open spaces and landmarks. The network
// tools (road, footpath, railway) join 'transport' too, the fence
// 'farming' (src/main.js).
export const CATEGORIES = [
  { id: 'transport', label: 'Doprava' },
  { id: 'housing', label: 'Bydlení' },
  { id: 'amenities', label: 'Občanská vybavenost' },
  { id: 'work', label: 'Výroba' },
  { id: 'farming', label: 'Zemědělství' },
  { id: 'spaces', label: 'Prostranství' },
  { id: 'heritage', label: 'Památky' },
];

// The Build menu's tools, one for each structure, in this order (a bigger
// size beside the smaller); every structure is here exactly once.
export const STRUCTURES = [
  // Doprava
  station.station, station.main, station.stop, busStop, square.busStation, industry.benzina,
  // Bydlení
  housing.house, housing.houseWide, housing.familyHouse, housing.vymenek, small.shedThing, small.outhouseThing, small.washingLineThing, housing.apartments, housing.apartmentsWide, housing.block, housing.blockWide,
  // Občanská vybavenost
  business.jednota, business.jednotaWide, business.hospoda, business.hospodaWide, business.penzion, business.store, business.storeWide,
  business.office, business.officeWide, business.officeTower, business.officeTowerWide,
  business.postOffice, business.hotel, business.hotelWide,
  services.fireHouse, services.fireStation, services.fireStationLarge, services.police,
  services.healthCentre, services.clinic, services.hospital, services.school,
  landmarks.cultureHouse, landmarks.cultureHouseSmall, pool,
  // Výroba
  industry.autoopravna, industry.autoopravnaMedium, industry.kovarna, industry.kovarnaMedium,
  industry.truhlarna, industry.truhlarnaMedium, industry.komunalniPodnik,
  industry.pekarna, industry.pekarnaMedium, industry.pivovar, industry.pivovarMedium,
  industry.vytopna, industry.vytopnaMedium, industry.vytopnaLarge, industry.vodarna, industry.rozvodna,
  industry.pila, industry.sklarna, industry.textilka, industry.textilkaMedium, industry.strojirna,
  industry.panelarna, industry.vapenka, industry.elektrarna,
  mine.pit, mine.colliery, mine.deepMine,
  // Zemědělství
  farm.statek, farm.statekLarge, farm.stodola, small.hayBalesThing, small.beeHouseThing, farm.smallholding, farm.farmstead, farm.farmsteadDeep, farm.jzd, farm.stateFarm,
  industry.mlekarna, industry.mlekarnaMedium, industry.zzn, industry.zznLarge, industry.sts, industry.stsLarge,
  industry.cukrovar,
  // Prostranství
  park.green, park.meadow, park.playgroundSmall, park.playgroundLarge, park.pitchSmall, park.sportsGround,
  park.gardenPark, park.forestPark, park.pondPark, park.pond, park.pondLarge, park.field, park.fieldLarge, park.play, park.playLarge, park.well, loudspeaker, small.streetLampThing, small.noticeboardThing, small.phoneBoxThing, park.lavicka, park.plantedTree, highSeat, park.summerCinema,
  square.plaza, square.marketSquare, square.precinctLarge,
  // Památky
  heritage.chapel, wayside, square.monument, heritage.church, grounds.cemetery, heritage.townHall, heritage.townHallSmall, heritage.townHallLarge, heritage.memorial,
  heritage.castle, heritage.castleSmall, landmarks.tvTower, landmarks.stadium,
];

// Buildings through the one-by-one review: only their tools are offered
// for now. The rest stay registered (saves still load and draw them) but
// can't be picked up until their turn comes.
// The greens, the pitch and the playground on their lots, the paved
// squares and the summer cinema are no longer offered: a park or a náves is made of small things now (trees, benches,
// a pond, a pitch, a monument) and the footpaths the player draws.
export const REVIEWED = new Set(['bus-stop', 'house', 'house-wide', 'family-house', 'family-house-wide', 'vymenek', 'chapel', 'wayside-cross', 'monument', 'church', 'cemetery',
  'garden-park', 'forest-park', 'pond', 'pond-large', 'playing-field', 'playing-field-large', 'play', 'play-large', 'well', 'loudspeaker', 'street-lamp', 'noticeboard', 'phone-box', 'shed', 'outhouse', 'washing-line', 'bench', 'planted-tree', 'posed',
  'jednota', 'hospoda', 'hospoda-wide', 'penzion', 'statek', 'statek-large', 'stodola', 'hay-bales', 'bee-house', 'jzd']);

export const STRUCTURE_TYPES = Object.fromEntries(STRUCTURES.map((s) => [s.id, s]));

export function categoryOf(def) {
  return def.category ?? 'housing';
}

// Does a structure definition answer to `name` (its id or one of its tags)?
export function matches(def, name) {
  return def.id === name || (def.tags ?? []).includes(name);
}

// Display name for a type id or tag used in rules.
export function nameOf(name) {
  return (STRUCTURE_TYPES[name]?.name ?? name).toLowerCase();
}

// Does it get a house number (číslo popisné, World.numberStructure)? Every
// building does; open ground (parks, squares) and what isn't a building
// (`numbered: false`: a bus stop, a halt, a memorial, the cemetery) don't.
export function isNumbered(def) {
  return !!def && !def.site && def.numbered !== false;
}

// The numbers a structure counts for (residents, jobs…, def.stats): none
// for a ruin (World.burnStructure).
export function statsOf(s) {
  return s.ruin ? {} : STRUCTURE_TYPES[s.type]?.stats ?? {};
}

// Short technical code for annotations, e.g. "R-012".
export function codeOf(s) {
  const def = STRUCTURE_TYPES[s.type];
  const prefix = def?.code ?? s.type[0].toUpperCase();
  return `${prefix}-${String(s.id).padStart(3, '0')}`;
}

// Every building has a random `seed` that drives its look (see Painter
// variation helpers).
export function newSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}

// The seed its drawing is made from. (Mixed with 1 – once the level – so
// buildings keep the look they had.)
export function drawSeed(s) {
  return (s.seed ^ 0x9e3779b1) >>> 0;
}

// A structure's kinds in the order Space steps through them (def.kinds
// without repeats; none: []), and the kind an instance is drawn as: its
// chosen one, else the one its seed picks (see kindOf in kit.js).
export const kindsOf = (def) => [...new Set(def.kinds ?? [])];

export function kindShown(def, s) {
  if (!def.kinds) return null;
  if (def.kinds.includes(s.data?.kind)) return s.data.kind;
  return def.kinds[Math.floor(mulberry32(drawSeed(s))() * def.kinds.length)];
}

// The fields an instance has, where its people work (def.fields by kind,
// '*' for any): [x0, x1, y0, y1, step] in its drawing's own units, the
// rows (furrows) running along y, `step` apart in x.
export function fieldsOf(def, s) {
  return def.fields?.[kindShown(def, s)] ?? def.fields?.['*'] ?? [];
}

// Surroundings style for an instance: the player's choice (s.data.yard),
// or one of its type's `yards` picked by seed. null = none. Without a road
// (cars: false) styles for cars (parking, garages) are left out.
export function yardOf(def, s, { cars = true } = {}) {
  if (!def.yards?.length) return null; // (a choice kept from when it had some)
  const chosen = s.data?.yard;
  if (chosen === 'none') return null;
  if (chosen && YARDS[chosen] && (cars || !YARDS[chosen].cars)) return chosen;
  const options = (def.yards ?? []).filter((y) => cars || !YARDS[y].cars);
  if (!options.length) return null;
  return options[Math.floor(mulberry32(drawSeed(s) ^ 0x51ed)() * options.length)];
}

// How far (radians) a single-dot building turns on its dot: square to its
// road where that runs at an angle to the grid (a diagonal, a bend – see
// roadFront); else a small turn so a street of houses doesn't line up like
// a grid, up to LOOK.tilt degrees either way, seeded like the rest of its
// look (only types with `tilt: true`). Never while sharing a wall with a
// neighbour (the walls must meet), and never for parks and squares (`site`):
// their ground – the outline fitted to the roads, the ways in, the walkways
// meeting a neighbour's – is laid out on the map, and turning the drawing
// would swing it off (walkways running out across the road). Without
// `world` (no road known) only the small turn.
export function tiltOf(def, s, join = { left: false, right: false }, world = null) {
  if (s.free) return freeTilt(s); // placed freely: as far off its quarter turn as it stands
  if ((def.footprint ?? [[0, 0]]).length !== 1 || join.left || join.right || def.site) return 0;
  const road = world ? roadFront(world, s).tilt : 0;
  if (Math.abs(road) > 1e-6) return road;
  if (!LOOK.tilt || !def.tilt) return 0;
  const r = mulberry32(drawSeed(s) ^ 0x7117)();
  return (r * 2 - 1) * LOOK.tilt * Math.PI / 180;
}

// How a single-dot structure stands square to the road in front of it, e.g.
// a house on a bend: { tilt, gap }. The road's direction at that dot – along
// the line through its two neighbours where it runs on through the dot
// (straight or bending gently), else (a corner, a junction, an end) the one
// of its segments most across the front – as a turn of the front's
// own axis (tilt, radians, at most 45° either way), and how far that line
// passes from the structure's dot (gap; 1 beside a straight road, less
// beside a diagonal), for the drawing to keep its distance (g.roadGap).
export function roadFront(world, s) {
  const none = { tilt: 0, gap: 1 };
  if (s.free) return { tilt: freeTilt(s), gap: 1 }; // it was set square to its road as placed
  // squares: their paving joins their neighbours' on the grid, never turned
  if (STRUCTURE_TYPES[s.type]?.keepsGrid) return none;
  const rot = world.frontRotation(s);
  const [fx, fy] = rotateQuarter(0, -1, rot);
  const r = world.grid.offset(s.node, fx, fy);
  if (r < 0 || !world.hasRoad(r)) return none;
  const pos = (n) => world.networks.road.pos(n);
  const [rx, ry] = pos(r);
  const out = [...world.roads.neighbors(r)].map((n) => {
    const [x, y] = pos(n), l = Math.hypot(x - rx, y - ry) || 1;
    return [(x - rx) / l, (y - ry) / l];
  });
  if (!out.length) return none;
  let t;
  const through = out.length === 2 && out[0][0] * out[1][0] + out[0][1] * out[1][1] < -0.5; // bends 60° at most
  if (through) t = [out[1][0] - out[0][0], out[1][1] - out[0][1]];
  else t = out.reduce((best, d) => (Math.abs(d[0] * fx + d[1] * fy) < Math.abs(best[0] * fx + best[1] * fy) ? d : best));
  // into the frame of the structure facing its road (one turned side or back
  // to it – s.data.turn – turns by the same angle in its own frame)
  const [lx, ly] = rotateQuarter(t[0], t[1], (4 - rot) % 4);
  let a = Math.atan2(ly, lx);
  if (a > Math.PI / 2) a -= Math.PI;
  if (a < -Math.PI / 2) a += Math.PI;
  const [sx, sy] = world.grid.xy(s.node), tl = Math.hypot(...t) || 1;
  const gap = Math.abs((sx - rx) * t[1] - (sy - ry) * t[0]) / tl;
  return { tilt: Math.max(-Math.PI / 4, Math.min(Math.PI / 4, a)), gap: Math.max(0.5, Math.min(1, gap)) };
}

// Joined buildings: neighbouring single-dot buildings facing the same road
// can share a wall and read as one street front (a terrace of tenements, a
// panel block in sections). A type opts in with
//   join: { group, chance }
// Two neighbours join when both are in the same group, they stand side
// by side along their road (same drawn rotation), and a roll seeded by both
// buildings is under the lower chance – so it stays put until one of them is
// restyled. The draw function gets g.join = { left, right }.
export function joinSides(world, s) {
  return { left: !!joinedNeighbour(world, s, -1), right: !!joinedNeighbour(world, s, 1) };
}

// Every structure in the street front `s` belongs to (just [s] if it
// shares no walls), from one end to the other.
export function joinedRow(world, s) {
  const row = [s];
  for (const dir of [-1, 1]) {
    let cur = s;
    for (let o; (o = joinedNeighbour(world, cur, dir)) && !row.includes(o);) {
      if (dir < 0) row.unshift(o);
      else row.push(o);
      cur = o;
    }
  }
  return row;
}

// The neighbour `s` shares its wall with on the local -x (dir -1) or +x
// (dir 1) side, or null.
// (`roll` false: whether one stands there to join, whatever the roll says)
function joinedNeighbour(world, s, dir, roll = true) {
  const def = STRUCTURE_TYPES[s.type];
  const join = def?.join;
  if (!join || world.nodesOf(s).length !== 1) return null;
  if (s.data?.turn) return null; // turned away from the street front
  if (s.free) {
    // placed freely: one standing wall to wall on that side, turned the same
    const o = freeSideBy(world, s, dir);
    if (!o || o.data?.turn) return null;
    const ojoin = STRUCTURE_TYPES[o.type]?.join;
    if (!ojoin || ojoin.group !== join.group || world.nodesOf(o).length !== 1) return null;
    return !roll || joinRoll(s, o, join, ojoin) ? o : null;
  }
  const rot = world.frontRotation(s);
  const { x, y } = s; // one dot: its middle is the dot
  const side = (dir) => {
    const [dx, dy] = rotateQuarter(dir, 0, rot);
    const n = world.grid.nodeAt(x + dx, y + dy);
    const o = n >= 0 ? world.structureAt(n) : null;
    if (!o || o.id === s.id) return null;
    const odef = STRUCTURE_TYPES[o.type];
    const ojoin = odef?.join;
    if (!ojoin || ojoin.group !== join.group || world.nodesOf(o).length !== 1) return null;
    if (o.data?.turn || world.frontRotation(o) !== rot) return null;
    if (!roll) return o;
    return joinRoll(s, o, join, ojoin) ? o : null;
  };
  return side(dir);
}

// Whether two neighbours that could share a wall do: a roll seeded by
// both, under the lower of their chances.
function joinRoll(s, o, join, ojoin) {
  const [a, b] = s.id < o.id ? [s, o] : [o, s];
  const r = mulberry32((drawSeed(a) ^ Math.imul(drawSeed(b), 0x85ebca6b) ^ 0x10ad) >>> 0)();
  return r < Math.min(join.chance ?? 1, ojoin.chance ?? 1);
}

// The freely placed structure standing wall to wall with free structure s
// on its local -x (dir -1) or +x (dir 1) side – its middle a width along
// that side (within JOIN_GAP), turned the same (within JOIN_TURN) – or null.
const JOIN_GAP = 0.1;
const JOIN_TURN = (3 * Math.PI) / 180;
export function freeSideBy(world, s, dir) {
  const [w] = world.outlineSize(s.type);
  const ax = Math.cos(s.angle), ay = Math.sin(s.angle);
  for (const id of world.structureIndex.near(s.x + dir * ax * w, s.y + dir * ay * w, 0.6)) {
    const o = world.structures.get(id);
    if (!o?.free || o.id === s.id) continue;
    const turn = Math.abs(Math.atan2(Math.sin(o.angle - s.angle), Math.cos(o.angle - s.angle)));
    if (turn > JOIN_TURN) continue;
    const [ow] = world.outlineSize(o.type), d = (w + ow) / 2;
    if (Math.hypot(o.x - (s.x + dir * ax * d), o.y - (s.y + dir * ay * d)) <= JOIN_GAP) return o;
  }
  return null;
}

// The courts beside a village house (structures/courts.js): shared with a
// joined neighbour, or its own away from any house it could have joined.
export function courtSides(world, s) {
  const def = STRUCTURE_TYPES[s.type];
  if (!def?.court) return { left: null, right: null };
  // (placed freely, nor where another building or a way leaves no room)
  const others = (dir) => !!joinedNeighbour(world, s, dir, false) || (!!s.free && world.courtBlocked(s, dir));
  return courtOf(def, s, drawSeed(s), joinSides(world, s), others);
}

// Footprint offsets relative to the anchor dot, after rotation.
export function footprintOffsets(def, rotation = 0) {
  return (def.footprint ?? [[0, 0]]).map(([dx, dy]) => rotateQuarter(dx, dy, rotation));
}

// Offset from the anchor dot to the middle of the footprint.
export function footprintCenter(def, rotation = 0) {
  const offs = footprintOffsets(def, rotation);
  return [
    offs.reduce((s, o) => s + o[0], 0) / offs.length,
    offs.reduce((s, o) => s + o[1], 0) / offs.length,
  ];
}

// A freely placed structure's angle past its quarter turn (radians, within
// ±π/4): what Painter.setTilt turns its drawing by.
export function freeTilt(s) {
  return s.angle - (Math.round(s.angle / (Math.PI / 2)) * Math.PI) / 2;
}

// Where a structure of `def` placed freely with its middle at (x, y),
// turned by `angle`, has the anchor its own coordinates start from (its
// footprint's [0, 0]): the middle, less the footprint's centre turned by
// the whole angle (the drawing turns about the anchor by its quarter turn
// and tilt together).
export function freeAnchor(def, x, y, angle) {
  const [cx, cy] = footprintCenter(def, 0), c = Math.cos(angle), sn = Math.sin(angle);
  return [x - (cx * c - cy * sn), y - (cx * sn + cy * c)];
}
