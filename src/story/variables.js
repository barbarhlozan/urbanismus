// The numbers a story's conditions can read (see story/README.md), counted
// from the town as it is now. Names go through normalName (script.js), so
// `block_wide_amount`, `Block.Wide` and `block-wide` are all the same.
//
//   <type or tag>              how many: house, block, block_wide, jednota,
//                              residential (every home), business, park,
//                              church, heritage…
//   residents, jobs            people living and working in town (as in the panel)
//   buildings                  everything built (ruins too)
//   ruins                      buildings burnt down and not cleared away
//   roads, lanes, streets, footpaths, railways, fences   how many dots long
//   bridges                    crossings over water (any network)
//   footpath_water             footpath dots that come down to a pond or a lake
//   trees                      trees and other nature on the map
//   fields, field_area         crop fields (grain, potatoes, meadow): how many,
//                              and how many grid squares sown in all
//   largest_field              grid squares of the biggest one
//   grain_area, potatoes_area, meadow_area   grid squares of each crop (a
//                              wild meadow on a new map counts as a field,
//                              but is no grain)
//   walking, cycling, driving, trains, buses     out and about right now
//   minutes                    how long the town has been running (game time)
//   photos                     photographs taken

import { STRUCTURE_TYPES, statsOf } from '../../structures/index.js';
import { normalName } from './script.js';
import { fieldsOf, CROPS } from '../sim/fields.js';

export function townVariables(world, { agents = null, trains = null, photos = 0 } = {}) {
  const v = new Map();
  const add = (name, n = 1) => {
    const key = normalName(name);
    v.set(key, (v.get(key) ?? 0) + n);
  };
  // every type and tag is known, even at nought
  for (const def of Object.values(STRUCTURE_TYPES)) {
    for (const name of [def.id, ...(def.tags ?? [])]) add(name, 0);
  }
  for (const name of ['residents', 'jobs', 'walking', 'cycling', 'driving', 'trains', 'buses']) add(name, 0);

  add('ruins', 0);
  for (const s of world.structures.values()) {
    const def = STRUCTURE_TYPES[s.type];
    if (s.ruin) { add('ruins'); continue; } // (a burnt house is no house)
    for (const name of [def.id, ...(def.tags ?? [])]) add(name);
    if (world.isServed(s)) for (const [k, n] of Object.entries(statsOf(s))) add(k, n);
  }
  v.set('buildings', world.structures.size);

  // networks, in dots of length
  const length = (layer, keep = () => true) => {
    let n = 0;
    for (const [a, b] of layer.graph.edges()) if (keep(a, b)) n += layer.grid.distance(a, b) * (layer.scale ?? 1);
    return Math.round(n);
  };
  const roads = world.networks.road;
  v.set('roads', length(roads, (a, b) => !world.isLane(a, b)));
  v.set('lanes', length(roads, (a, b) => world.isLane(a, b)));
  v.set('streets', length(roads, (a, b) => world.hasSidewalk(a, b)));
  v.set('footpaths', length(world.networks.path));
  v.set('fences', length(world.networks.fence));
  v.set('railways', length(world.networks.rail));
  v.set('bridges', countBridges(world));
  v.set('footpath_water', pathsToWater(world).length);
  v.set('trees', world.features.size);
  // (a crumb of crop left by the brush's wavering edge is no field)
  const fields = world.crops ? fieldsOf(world).list.filter((f) => f.area >= 1) : [];
  v.set('fields', fields.length);
  v.set('field_area', Math.round(fields.reduce((n, f) => n + f.area, 0)));
  v.set('largest_field', Math.round(Math.max(0, ...fields.map((f) => f.area))));
  for (const crop of CROPS) v.set(`${crop}_area`, Math.round(fields.reduce((n, f) => n + (f.crop === crop ? f.area : 0), 0)));

  for (const a of agents?.visible?.() ?? []) {
    if (a.actor) continue; // (the story's people, standing while they talk)
    if (a.bus) add('buses');
    else if (!a.truck) add(a.trip?.mode === 'drive' && !a.afoot ? 'driving' : a.trip?.mode === 'cycle' ? 'cycling' : 'walking');
  }
  v.set('trains', trains?.trains?.size ?? 0);
  v.set('minutes', Math.floor((world.time ?? 0) / 60));
  v.set('photos', photos);
  return v;
}

// Where the single-track lanes end (as [x, y], world units): the dots
// with only one lane going from them (the story's spot `lane`, the end of
// a lane drawn out into the fields).
export function laneEnds(world) {
  const layer = world.networks.road, scale = layer.scale ?? 1, ways = new Map();
  for (const [a, b] of layer.graph.edges()) {
    if (!world.isLane(a, b)) continue;
    for (const f of [a, b]) ways.set(f, (ways.get(f) ?? 0) + 1);
  }
  const out = [];
  for (const [f, n] of ways) if (n === 1) out.push(layer.grid.xy(f).map((v) => v * scale));
  return out;
}

// The footpath dots (as [x, y], world units) that come down to still water
// – a pond or a lake, not the river – within a dot of its edge: where a
// path leads to the water (the story's `footpath_water`, and its spot
// `water near footpath`).
export function pathsToWater(world) {
  const layer = world.networks.path, scale = layer.scale ?? 1, t = world.terrain, g = world.grid;
  const still = (x, y) => {
    const n = g.nodeAt(x, y);
    return n >= 0 && t.isWater(n) && !t.isRiver(n);
  };
  const seen = new Set(), out = [];
  for (const [a, b] of layer.graph.edges()) {
    for (const f of [a, b]) {
      if (seen.has(f)) continue;
      seen.add(f);
      const [fx, fy] = layer.grid.xy(f), x = fx * scale, y = fy * scale;
      if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => still(x + dx, y + dy))) out.push([x, y]);
    }
  }
  return out;
}

// Runs of a network over water (as render/bridges.js finds them, without
// their shape).
function countBridges(world) {
  let n = 0;
  for (const layer of Object.values(world.networks)) {
    const { graph, bridge } = layer;
    if (!bridge) continue;
    const seen = new Set();
    for (const start of graph.nodes()) {
      if (seen.has(start) || !bridge.water(start)) continue;
      n++;
      const todo = [start];
      seen.add(start);
      while (todo.length) {
        for (const m of graph.neighbors(todo.pop())) {
          if (bridge.water(m) && !seen.has(m)) { seen.add(m); todo.push(m); }
        }
      }
    }
  }
  return n;
}
