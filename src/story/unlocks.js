// What may be built: story/unlocks.txt says what's locked at the start, and
// the story unlocks (or locks) more as it goes – `unlock station` in a
// branch. What the story changed is kept with the town (world.story.unlocks),
// on top of the file. See story/README.md.
//
// The file and the story both use two commands, read top to bottom, the
// last one that matches deciding:
//
//   lock all
//   unlock road
//   unlock residential
//   lock block
//   allow house 2     open, and at most two standing (counted by that name,
//                     ruins not); a later unlock or lock of it ends the limit
//
// Names (as in story conditions: case, accents, '-', '.' and spaces don't
// matter):
//   all
//   doprava, bydleni, vyroba,                  a whole Build menu group, by
//   obcanska_vybavenost, prostranstvi, pamatky  its name or its id (transport,
//                                              housing, work, amenities,
//                                              spaces, heritage); zones is
//                                              housing, work and farming, public is
//                                              amenities and spaces
//   house, block, fire_station, narodni_vybor…  a thing in all its sizes, by
//                                              its name in the Build menu
//   house_wide, fire_house, office_tower…      one size, by its id
//   only house, only statek, only hospoda…     one size, by its id, where
//                                              the id is also the name its
//                                              sizes share (`statek` alone
//                                              is the small and the large)
//   residential, business, heritage, park…     a tag (every type that has it)
//   street, road, lane, footpath, railway     the network tools
//   chronicle, photo, terrain, colors, assets, export, import,
//   new_map, fullscreen, settings, main_menu,  the buttons at the top (not in
//   restart (the showcase's: start it again)
//                                              `all`; `controls`: all of them)
//   cars, trucks, buses                        traffic (not in `all`;
//                                              `vehicles`: all three)
//
// A town just begun starts at the file's `hour 7` and in its `weather
// cloudy` (`hold`: kept so), as the story's own steps (storyteller.js).
// `day 8 minutes`: how long its day is, in real minutes (the game's own:
// config.js DAY, half an hour) – so a story told by the clock gets through
// its day in the time it's played.
//
// And one more line, in the file or the story: `scheme Night` – the colour
// scheme (by name, by number from 1, `custom`, or three colours: bg, main,
// detail, e.g. `scheme #ebe7dd #3e12b6 #9b9486` – or five, shade and green
// after them). The file's is put on when
// it changes, or every time while `colors` is locked; the player's own pick
// stays otherwise.
//
// Everything is open unless locked. A locked type or size isn't in the
// Build menu or among what a building can be turned into. What already
// stands stays.
//
//   UNLOCKS.allows(type)              is this type offered (in the Build menu)?
//   UNLOCKS.left(type)                how many more may stand (Infinity: no limit)
//   UNLOCKS.allowsTool(tool)          may this tool be picked up?
//   UNLOCKS.allowsNetwork(kind)       'street' | 'road' | 'lane' | 'path' | 'rail' | 'fence' | 'power' | 'grain' | 'potatoes' | 'meadow'
//   UNLOCKS.allowsControl(id)         a button at the top, by its data-act ('colors'…)
//   UNLOCKS.allowsVehicle(kind)       'cars' | 'trucks' | 'buses'
//   UNLOCKS.scheme                    the file's `scheme` line: { value, line } or null
//   UNLOCKS.start                     how a new town starts: { hour, weather } (storyteller.js)
//   UNLOCKS.onChange(fn)

import { STRUCTURE_TYPES, CATEGORIES, categoryOf } from '../../structures/index.js';
import { normalName, parseHour, parseWeather } from './script.js';
import { SCHEMES, COLOR_NAMES, normalizeHex, applyTheme, setCustomColor } from '../theme.js';

// Names of the network tools (tool id -> names that mean it).
const NETWORKS = {
  street: ['street', 'streets'],
  road: ['road', 'roads'],
  lane: ['lane', 'lanes'],
  path: ['footpath', 'footpaths', 'path', 'paths'],
  rail: ['railway', 'railways', 'rail', 'rails'],
  fence: ['fence', 'fences', 'pasture', 'pastures'],
  power: ['power', 'power_line', 'power_lines', 'electricity', 'elektrina', 'vedeni'],
  grain: ['grain', 'grain_field', 'grain_fields', 'field', 'fields'],
  potatoes: ['potatoes', 'potato', 'potato_field', 'potato_fields', 'field', 'fields'],
  meadow: ['meadow', 'meadows'],
};
// The buttons at the top (data-act -> names that mean it), and Terrain,
// the contour lines offered in the dock (tools/terrain.js). `all` leaves
// them be; `controls` is all of them.
const CONTROLS = {
  chronicle: ['chronicle', 'book'],
  photo: ['photo', 'photos', 'camera'],
  terrain: ['terrain', 'contours'],
  hammer: ['hammer', 'kladivo'],
  colors: ['colors', 'colours', 'color_schemes', 'colour_schemes', 'schemes'],
  assets: ['assets'],
  export: ['export'],
  import: ['import'],
  newMap: ['new_map', 'newmap'],
  fullscreen: ['fullscreen', 'full_screen'],
  settings: ['settings'],
  mainMenu: ['main_menu', 'mainmenu', 'menu'],
  restart: ['restart'],
};
// Traffic (src/sim/agents.js): `all` leaves it be; `vehicles` is all of it.
const VEHICLES = {
  cars: ['cars', 'car'],
  trucks: ['trucks', 'truck', 'lorries'],
  buses: ['buses', 'bus'],
};
// More names for the Build menu groups (each is also called by its id and
// its label, see CATEGORIES).
const GROUP_NAMES = { transport: ['transport'], housing: ['zones'], work: ['zones'], farming: ['zones'], amenities: ['public'], spaces: ['public'], heritage: ['landmarks'] };

// The names that mean a type: its group's, its tags, its name (which its
// sizes share) and its id; and `=id`, it alone (`only statek`, ruleName).
function namesOf(def) {
  const group = categoryOf(def);
  const label = CATEGORIES.find((c) => c.id === group)?.label ?? group;
  const names = new Set(['all', group, label, ...(GROUP_NAMES[group] ?? []), def.name, def.id, ...(def.tags ?? [])].map(normalName));
  return names.add(`=${normalName(def.id)}`);
}

// What a rule names, as namesOf has it: `only statek` is `=statek`, that
// one size; anything else as normalName.
export function ruleName(text) {
  const only = /^only\s+(.+)$/i.exec(String(text).trim());
  return only ? `=${normalName(only[1])}` : normalName(text);
}

// A line of the file or a story command: { unlock, name, line }; the last
// `scheme` line, { value, line }; and how a town starts: `hour 7`,
// `weather cloudy hold` ({ hour, weather }, as story steps take them),
// `day 8 minutes` ({ day: seconds }).
export function parseUnlocks(text) {
  const rules = [], errors = [], start = {};
  let scheme = null;
  String(text).split(/\r?\n/).forEach((raw, k) => {
    const t = raw.trim();
    if (!t || t.startsWith('#') || t.startsWith('//')) return;
    const hour = parseHour(t), weather = parseWeather(t);
    if (hour) return void (start.hour = { ...hour, line: k + 1 });
    const day = /^day\s+(\d+(?:[.,]\d+)?)\s*(?:minutes?|min)\s*$/i.exec(t);
    if (day) return void (start.day = Number(day[1].replace(',', '.')) * 60);
    if (weather) return void (start.weather = { ...weather, line: k + 1 });
    const sm = /^(?:scheme|colou?rs?)\s+(.+)$/i.exec(t);
    if (sm) {
      if (!resolveScheme(sm[1])) return errors.push({ line: k + 1, msg: `"${sm[1].trim()}" is no colour scheme – ${SCHEMES.map((s) => s.name).join(', ')}, custom, or three or five colours` });
      scheme = { value: sm[1].trim(), line: k + 1 };
      return;
    }
    const am = /^allow\s+(.+?)\s+(\d+)$/i.exec(t);
    if (am) return rules.push({ unlock: true, name: ruleName(am[1]), given: am[1].trim(), cap: Number(am[2]), line: k + 1 });
    const m = /^(unlock|lock)\s+(.+)$/i.exec(t);
    if (!m) return errors.push({ line: k + 1, msg: `"${t}" – lines here are "lock name", "unlock name", "allow name 2", "scheme name", "hour 7" "weather cloudy hold" or "day 8 minutes"` });
    rules.push({ unlock: m[1].toLowerCase() === 'unlock', name: ruleName(m[2]), given: m[2].trim(), line: k + 1 });
  });
  return { rules, errors, scheme, start };
}

// A `scheme` value as applyTheme takes it (an index into SCHEMES, or
// 'custom'), or three or five colours { bg, main, detail, shade, green }; null if it's none.
export function resolveScheme(value) {
  const v = String(value).trim();
  const hexes = v.split(/[\s,]+/).map(normalizeHex);
  // (three colours, bg main detail – or all five, shade and green after them)
  if ((hexes.length === 3 || hexes.length === COLOR_NAMES.length) && hexes.every(Boolean)) {
    return Object.fromEntries(hexes.map((h, i) => [COLOR_NAMES[i], h]));
  }
  if (normalName(v) === 'custom') return { choice: 'custom' };
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= SCHEMES.length) return { choice: n - 1 };
  const i = SCHEMES.findIndex((s) => normalName(s.name) === normalName(v));
  return i >= 0 ? { choice: i } : null;
}

// Put a scheme on (in the browser).
export function applyScheme(value) {
  const s = resolveScheme(value);
  if (!s) return;
  if ('choice' in s) applyTheme(s.choice);
  else for (const n of COLOR_NAMES) if (s[n]) setCustomColor(n, s[n]);
}

class Unlocks {
  constructor() {
    this.base = [];      // from the file
    this.world = null;   // world.story.unlocks: [{ unlock, name }] from the story
    this.listeners = new Set();
    this.names = null;   // type id -> namesOf(def), built when first needed
    this.kept = new Set(); // buttons no rule can lock (main.js)
    this.scheme = null;  // the file's `scheme` line
  }

  get rules() {
    return [...this.base, ...(this.world?.story.unlocks ?? [])];
  }

  setWorld(world) {
    this.world = world;
    this.changed();
  }

  setBase(rules) {
    this.base = rules;
    this.changed();
  }

  // Unlock or lock by the story (kept with the town); `by: 'cmd'` marks a
  // rule put in while making the game, so asStory() can take it back.
  apply(unlock, name, cap, by) {
    this.world.story.unlocks.push({ unlock, name: ruleName(name), ...(cap != null && { cap }), ...(by && { by }) });
    this.changed();
    this.world.events.emit('story:changed');
  }

  // Back to what the file and the story opened: the rules cmd put in go.
  asStory() {
    const list = this.world.story.unlocks, before = list.length;
    this.world.story.unlocks = list.filter((r) => r.by !== 'cmd');
    this.changed();
    this.world.events.emit('story:changed');
    return before - this.world.story.unlocks.length;
  }

  onChange(fn) {
    this.listeners.add(fn);
  }

  changed() {
    this.listeners.forEach((fn) => fn());
  }

  // Is `name` anything a rule can lock?
  known(name) {
    const n = ruleName(name);
    if (['all', 'controls', 'vehicles'].includes(n) || [...Object.values(NETWORKS), ...Object.values(CONTROLS), ...Object.values(VEHICLES)].some((ns) => ns.includes(n))) return true;
    return Object.values(this.namesFor()).some((names) => names.has(n));
  }

  // The building types a name means (none: a network, a button, traffic).
  typesNamed(name) {
    const n = ruleName(name);
    // (`meadow`: the crop brush first, as allowsNetwork reads it)
    if (n === 'all' || Object.values(NETWORKS).some((ns) => ns.includes(n))) return [];
    return Object.entries(this.namesFor()).filter(([, names]) => names.has(n)).map(([id]) => id);
  }

  namesFor() {
    this.names ??= Object.fromEntries(Object.values(STRUCTURE_TYPES).map((def) => [def.id, namesOf(def)]));
    return this.names;
  }

  allows(type) {
    const names = this.namesFor()[type];
    if (!names) return true;
    let open = true;
    for (const r of this.rules) {
      if (names.has(r.name)) open = r.unlock;
    }
    return open;
  }

  // How many more of a type may stand: the last rule that names it, if it
  // is an `allow`, counted over everything standing by the name it gave
  // (`allow house 2`: house and house_wide together).
  left(type) {
    const names = this.namesFor()[type];
    if (!names) return Infinity;
    let rule = null;
    for (const r of this.rules) if (names.has(r.name)) rule = r;
    if (rule?.cap == null || !this.world) return Infinity;
    let standing = 0;
    for (const s of this.world.structures.values()) if (!s.ruin && this.namesFor()[s.type]?.has(rule.name)) standing++;
    return Math.max(0, rule.cap - standing);
  }

  allowsNetwork(kind) {
    let open = true;
    for (const r of this.rules) {
      if (r.name === 'all' || r.name === 'transport' || r.name === 'doprava' || NETWORKS[kind]?.includes(r.name)) open = r.unlock;
    }
    return open;
  }

  allowsControl(id) {
    if (this.kept.has(id)) return true;
    let open = true;
    for (const r of this.rules) {
      if (r.name === 'controls' || CONTROLS[id]?.includes(r.name)) open = r.unlock;
    }
    return open;
  }

  allowsVehicle(kind) {
    let open = true;
    for (const r of this.rules) {
      if (r.name === 'vehicles' || VEHICLES[kind]?.includes(r.name)) open = r.unlock;
    }
    return open;
  }

  // A build tool needs its structure allowed; a network tool its network;
  // photo mode and the hammer their buttons.
  allowsTool(tool) {
    if (tool.def) return this.allows(tool.def.id);
    if (tool.id in NETWORKS) return this.allowsNetwork(tool.id);
    if (tool.id === 'photo') return this.allowsControl('photo');
    if (tool.id === 'hammer') return this.allowsControl('hammer');
    return true; // select, erase
  }
}

export const UNLOCKS = new Unlocks();

// Read story/unlocks.txt (none: everything open). Returns its mistakes,
// as { line, msg }.
export async function loadUnlocks(file) {
  let text = '';
  try {
    const res = await fetch(file, { cache: 'no-store' });
    if (res.ok) text = await res.text();
  } catch {
    // no file: everything open
  }
  const { rules, errors, scheme, start } = parseUnlocks(text);
  for (const r of rules) if (!UNLOCKS.known(r.name)) errors.push({ line: r.line, msg: `"${r.given}" is nothing that can be locked` });
  UNLOCKS.scheme = scheme;
  UNLOCKS.start = start;
  UNLOCKS.setBase(rules);
  return errors;
}
