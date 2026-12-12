// Commands for trying things out from the browser console: window.cmd,
// and the game's own console (dev/console.js, the key above Tab, with
// ?dev). cmd.help() lists them. One place for "make this happen now", so a
// new kind of animal or event is one entry in SPAWN (or a new verb below).

import { exportCity } from '../ui/saveFile.js';
import { STRUCTURE_TYPES } from '../../structures/index.js';
import { planRoute } from '../roads/routing.js';
import { easeBends } from '../roads/curves.js';
import { eraseTarget } from '../tools/erase.js';
import { NIGHT } from '../render/lights.js';
import { SUN, DAY, sunAt, stepAt, holdDay, goOnDay, dayLength } from '../render/shadows.js';

const STEP = 0.5; // simulated seconds per step while jumping

export function createCommands({ world, config, clock, weather, agents, fires, trains, boats, deer, livestock, birds = null, dreams = null, growth, story, kecy = null, annotations, unlocks, tools = null, renderer = null, ambience = null, save = exportCity, menu = null, devmode = () => false, collisions = () => false }) {
  // What `cmd.spawn(name)` can make; each returns something truthy if it did.
  const SPAWN = {
    deer: () => deer.launch(),
    birds: () => birds?.launch().length,
    treeBirds: () => birds?.rouse(),
    boats: () => boats.launch(),
    train: () => trains.spawn(),
    visitor: () => agents.spawnVisitor(),
    commuter: () => agents.spawnVisitor({ commuter: true }),
    truck: () => agents.spawnVisitor({ truck: true }),
    bus: () => {
      const stops = agents.busStops();
      return stops.length && agents.spawnBus(stops);
    },
    cow: () => pasture('cow'),
    sheep: () => pasture('sheep'),
    church: () => growth.spawnChurch(),
  };

  // One more animal in a pasture that keeps that kind.
  function pasture(kind) {
    livestock.refresh();
    const list = livestock.pastures?.list ?? [];
    const options = list.map((p, i) => i).filter((i) => livestock.kindOf(list[i]) === kind);
    if (!options.length) return false;
    const at = livestock.spot(options[Math.floor(Math.random() * options.length)]);
    return at ? livestock.add(kind, at) : false;
  }

  function spawn(name, count = 1) {
    const make = SPAWN[name];
    if (!make) throw new Error(`Unknown '${name}' (${Object.keys(SPAWN).join(', ')})`);
    let made = 0;
    for (let i = 0; i < count; i++) if (make()) made++;
    if (!made) console.warn(`Nothing ${name} could be made (is there a place for it?)`);
    return made;
  }

  function time(what) {
    if (what === 'pause') clock.paused = true;
    else if (what === 'play') clock.paused = false;
    else if (Number.isInteger(what) && what >= 0 && what < clock.speeds.length) {
      clock.index = what;
      clock.paused = false;
    } else throw new Error(`time('pause' | 'play' | 0..${clock.speeds.length - 1})`);
    return { paused: clock.paused, speed: clock.speed.name ?? clock.index };
  }

  // Run the town ahead by some minutes without drawing, to see growth,
  // weather and herds come and go. (Up to an hour at a time.)
  function jump(minutes = 1) {
    const seconds = Math.min(60, Math.max(0, minutes)) * 60;
    for (let t = 0; t < seconds; t += STEP) {
      clock.elapsed += STEP;
      world.time = clock.elapsed;
      weather.update();
      agents.update(STEP);
      fires?.update(STEP);
      trains.update(STEP);
      boats.update(STEP);
      deer.update(STEP);
      livestock.update(STEP);
      birds?.update(STEP);
      growth.update(STEP);
    }
    return world.weather.kind;
  }

  function clear(what) {
    const sets = { deer: deer.herds, birds: birds?.birds, boats: boats.boats, cows: livestock.animals, sheep: livestock.animals };
    const set = sets[what];
    if (!set) throw new Error(`clear(${Object.keys(sets).join(' | ')})`);
    if (what === 'cows' || what === 'sheep') {
      const kind = what === 'cows' ? 'cow' : 'sheep';
      for (const [id, a] of set) if (a.kind === kind) set.delete(id);
    } else set.clear();
  }

  // ----- building (x, y are map dots, as the grid counts them; footpaths and
  // rails also take half steps) -----

  const fail = (what, reason) => {
    console.warn(`${what}: ${reason ?? 'no'}`);
    return false;
  };

  function build(type, x, y, { rotation = 0 } = {}) {
    if (!STRUCTURE_TYPES[type]) throw new Error(`Unknown structure '${type}' (cmd.types() lists them)`);
    const at = world.placementFor(type, world.grid.nodeAt(x, y), rotation);
    if (!at.check.ok) return fail(`Can't build ${type} at ${x}, ${y}`, at.check.reason);
    return world.placeStructure(type, at.node, { rotation: at.rotation });
  }

  // Placed freely, as the build tool does with the pointer at (x, y): by
  // a road, facing it and set back (World.freePlacement).
  function place(type, x, y, { rotation = 0, turn = 0, seed } = {}) {
    if (!STRUCTURE_TYPES[type]) throw new Error(`Unknown structure '${type}' (cmd.types() lists them)`);
    seed ??= Math.floor(Math.random() * 2 ** 31);
    const p = world.freePlacement(type, x, y, { rotation, turn, seed });
    if (!p.check.ok) return fail(`Can't place ${type} at ${x}, ${y}`, p.check.reason);
    return world.placeStructureAt(type, p.x, p.y, p.angle, { seed, data: turn ? { turn } : {} });
  }

  const NETWORKS = { street: ['road', false, true], road: ['road', false], lane: ['road', true], path: ['path', false], rail: ['rail', false], fence: ['fence', false], power: ['power', false], grain: ['field', false, false, 'grain'], potatoes: ['field', false, false, 'potatoes'], meadow: ['field', false, false, 'meadow'] };

  // A straight (or diagonal, then straight) run from one dot to another.
  function road(kind, [x0, y0], [x1, y1]) {
    const entry = NETWORKS[kind];
    if (!entry) throw new Error(`cmd.road(${Object.keys(NETWORKS).map((k) => `'${k}'`).join(' | ')}, [x, y], [x, y])`);
    const [layerKind, lane, street, crop] = entry, layer = world.networks[layerKind];
    // (a crop: painted along, as the brush paints it)
    if (crop) return world.paintCrops([[x0, y0], [x1, y1]], 0.6, crop) ? true : fail(`Can't sow ${kind}`, 'nothing to sow there');
    const a = layer.nodeAt(x0, y0), b = layer.nodeAt(x1, y1);
    if (a < 0 || b < 0 || a === b) return fail(`Can't lay ${kind}`, 'off the map, or both ends the same');
    const route = planRoute(layer.grid, a, b);
    const result = world.buildNetwork(layerKind, route, { lane, street });
    return result.ok ? true : fail(`Can't lay ${kind}`, result.reason);
  }

  // A way through points, as the drawing tool lays it (its bends eased
  // to radius r).
  function way(kind, points, r = kind === 'rail' ? 2.5 : kind === 'path' ? 0.3 : kind === 'fence' || kind === 'power' || kind === 'grain' || kind === 'potatoes' ? 0.15 : kind === 'lane' ? 0.7 : 1) {
    const entry = NETWORKS[kind];
    if (!entry) throw new Error(`cmd.way(${Object.keys(NETWORKS).map((k) => `'${k}'`).join(' | ')}, [[x, y], …])`);
    const [layerKind, lane, street, crop] = entry;
    if (crop) return world.paintCrops(points, 0.6, crop) ? true : fail(`Can't sow ${kind}`, 'nothing to sow there');
    const line = easeBends(points, r);
    if (!line) return fail(`Can't lay ${kind}`, 'too sharp a bend');
    const result = world.layWay(layerKind, line, { lane, street, crop });
    return result.ok ? true : fail(`Can't lay ${kind}`, result.reason);
  }

  function tree(x, y) {
    const f = world.addFeature('tree', world.grid.nodeAt(x, y));
    return f ?? fail(`Can't plant a tree at ${x}, ${y}`, 'off the map or one already there');
  }

  // Whatever the eraser would take there (a building, then a footpath, road…).
  function erase(x, y) {
    const target = eraseTarget(world, [x, y]);
    if (!target) return false;
    target.run();
    return true;
  }

  // A building by its house number (č. p.): what it is, where, who lives
  // there; with no number, every one standing, in order.
  function house(no) {
    const about = (s) => {
      const def = STRUCTURE_TYPES[s.type];
      const { x, y } = s;
      return { no: s.no, type: s.type, name: def.name, x, y, residents: def.stats?.residents ?? 0, served: world.isServed(s), id: s.id };
    };
    if (no === undefined) return [...world.structures.values()].filter((s) => s.no != null).sort((a, b) => a.no - b.no).map(about);
    const s = world.structureByNo(no);
    if (s) return about(s);
    return fail(`No building č. p. ${no}`, no > 0 && no < world.nextNo ? 'it stood once, and is gone' : `numbers run 1 … ${world.nextNo - 1}`);
  }

  // The people of houses `from` (a number or a list of them) who are in go
  // to house `to`, stay a while and come home: how many set off.
  function send(from, to) {
    const dest = world.structureByNo(to);
    if (!dest) return house(to); // (says why)
    const homes = [];
    for (const no of [from].flat()) {
      const s = world.structureByNo(no);
      if (s) homes.push(s);
      else house(no);
    }
    const { sent, missed } = agents.send(homes, dest);
    for (const { home, why } of missed) console.warn(`č. p. ${home.no}: ${why}`);
    return sent;
  }

  // Fires, as the story's `ignite`, `put out` and `burn` (src/sim/fire.js):
  // the town's doing, not steps ⌘Z takes back (demolish a ruin to clear it).
  // House `no` catches fire; the neighbours and the brigade turn out. It
  // burns until put out or burnt down – or, given `minutes`, burns down
  // when they're up.
  function ignite(no, minutes = null) {
    const s = world.structureByNo(no);
    if (!s) return house(no); // (says why)
    if (s.ruin) return fail(`č. p. ${no}`, 'burnt down already');
    if (s.burning) return fail(`č. p. ${no}`, 'burning already');
    return world.history.aside(() => fires.ignite(s, minutes === null ? null : minutes * 60));
  }

  // The fire at house `no` is put out: the house stays.
  function putOut(no) {
    const s = world.structureByNo(no);
    if (!s) return house(no);
    if (!s.burning) return fail(`č. p. ${no}`, 'not burning');
    return world.history.aside(() => fires.putOut(s));
  }

  // House `no` burns down: the fire there ends in a ruin, or it burns
  // down at once if it wasn't burning.
  function burn(no) {
    const s = world.structureByNo(no);
    if (!s) return house(no);
    if (s.ruin) return fail(`č. p. ${no}`, 'burnt down already');
    return world.history.aside(() => fires.burnDown(s));
  }

  // House `no` let go to `level`: 0 kept, 1 neglected, 2 derelict, 3
  // falling down (render/decay.js) – as the story's own doing, not a step
  // ⌘Z takes back.
  function decay(no, level = 2) {
    const s = world.structureByNo(no);
    if (!s) return house(no);
    if (s.ruin) return fail(`č. p. ${no}`, 'burnt down');
    return world.history.aside(() => world.setDecay(s.id, level));
  }

  // What's burning, and who's there doing what (src/sim/fire.js).
  function fire() {
    return [...(fires?.fires.values() ?? [])].map((f) => {
      const s = world.structures.get(f.id);
      const doing = {};
      for (const a of f.people) {
        const k = `${a.fire.role} ${a.fire.phase}`;
        doing[k] = (doing[k] ?? 0) + 1;
      }
      return { no: s?.no, left: !s?.burning ? 'out' : s.burning.left === null ? 'until told' : Math.round(s.burning.left), chain: f.chain ? `${f.chain.members.length} + ${f.chain.runners.length} running` : 0, engine: f.engine?.state ?? null, doing };
    });
  }

  // The view centred on house `no`, `zoom` close (to watch it, say, burn).
  function look(no, zoom = 3) {
    const s = world.structureByNo(no);
    if (!s) return house(no); // (says why)
    const cam = renderer?.camera;
    if (!cam) return fail('No view', 'no renderer');
    cam.zoom = Math.min(cam.maxZoom, Math.max(cam.minZoom, zoom));
    cam.centerOn(...world.centerOf(s), innerWidth, innerHeight);
    renderer.invalidate();
    return true;
  }

  // Glide to house `no` (camera.flyTo; opts: zoom, screenAt, duration,
  // ease, hop) – to try how a flight feels. Camera.FLIGHT has the defaults.
  function fly(no, opts = {}) {
    const s = world.structureByNo(no);
    if (!s) return house(no);
    const cam = renderer?.camera;
    if (!cam) return fail('No view', 'no renderer');
    const [cx, cy] = world.centerOf(s), [ax, ay] = world.anchorOf(s);
    cam.flyTo([cx, cy, world.terrain.heightAt(ax, ay)], { screenAt: config.camera.talk.screenAt, ...opts });
    return true;
  }

  const cmd = {
    spawn,
    house,
    look,
    fly,
    collisions, // what each thing keeps others off, drawn over the map: 1 on, 0 off (none: the other)
    camera: renderer?.camera, // (its zoom, pan, flight…)
    fire,
    send,
    ignite,
    putOut,
    burn,
    decay,
    build,
    road,
    way,
    world, renderer, agents, trains, // (for poking at from the console)
    tree,
    erase,
    undo: () => world.history.undo(), // the player's last change (each cmd that builds or erases is one too)
    redo: () => world.history.redo(),
    types:() => Object.keys(STRUCTURE_TYPES),
    weather: (kind) => {
      if (kind === undefined) return world.weather.kind;
      weather.set(kind);
      return kind;
    },
    time,
    jump,
    clear,
    unlock: (name) => unlocks.apply(true, name, null, 'cmd'),
    lock: (name) => unlocks.apply(false, name, null, 'cmd'),
    // what's unlocked as the story has it, the unlock()s and lock()s gone
    relock: () => unlocks.asStory(),
    // a building taken in hand, as from the Build menu (to try placing it)
    hold: (type) => (tools?.use(`build:${type}`), tools?.active?.id),
    // ?dev in the address and the tools with it, on or off (main.js setDev)
    devmode: () => (devmode() ? 'dev mode on' : 'dev mode off'),
    storyteller: story, // (for poking at from the console: its next scene, the clock stopped…)
    story: {
      play: (branch) => story.play(branch), // tell a branch now
      reset: () => story.reset(),           // forget what was told, start over
      run: (lines) => story.run(lines),      // lines as in a branch, told now: story.run('hour 19 hold')
      goto: (branch) => story.goto(branch),  // straight to a branch, those before it taken as told (unlocks and all), the one being told broken off
      times: () => { const rows = story.state.times ?? []; console.table(rows); return rows; }, // when each branch began, was clicked, ended (s)
      counts: (...names) => Object.fromEntries([...story.variables()].filter(([k, n]) => (names.length ? names.includes(k) : n))), // what the rules see now (those not 0, or the ones named)
      reload: () => story.reload(),         // read the file again
    },
    // kecy (story/kecy.md, src/story/kecy.js)
    kecy: {
      list: () => kecy.list.map((k) => k.title),     // the kecy in the file
      now: (name, no) => kecy.offer(name, no),        // the dots now (that kec, that house: either may be left out)
      start: () => kecy.start(),                      // as if its house were clicked
      reload: () => kecy.reload(),                    // read the file again
      reset: () => kecy.reset(),                      // forget what was told and the houses
    },
    log: (n = 20) => annotations.lines.slice(0, n), // what the systems reported, newest first
    seed: () => world.seed,
    // the sun and the pens of the shadows (SUN in render/shadows.js): the
    // settings given are changed, e.g. { length: 1.5, hatch: { gap: 0.03,
    // pen: 3 } }, and everything is drawn again with them
    sun(over = {}) {
      for (const [k, v] of Object.entries(over)) {
        if (!(k in SUN)) throw new Error(`cmd.sun: no setting '${k}' (${Object.keys(SUN).join(', ')})`);
        SUN[k] = v && typeof v === 'object' && SUN[k] ? { ...SUN[k], ...v } : v;
      }
      if (Object.keys(over).length) renderer?.invalidate();
      return structuredClone(SUN);
    },
    // how dark the dead of night is, 0 … 1 (NIGHT in render/lights.js)
    night(wash = null) {
      if (wash != null && !(wash >= 0 && wash <= 1)) throw new Error('cmd.night: how dark, 0 … 1');
      if (wash != null) NIGHT.wash = wash;
      return { ...NIGHT };
    },
    // the day (DAY in render/shadows.js): an hour (0 … 24, e.g. 20.5)
    // holds the time there – the sun, the dusk, the night – nothing lets
    // the day go on from there; { day } sets how long a day lasts
    // (simulated seconds), the hour kept
    day(hour, over = {}) {
      if (hour && typeof hour === 'object') [hour, over] = [undefined, hour];
      const { day: seconds, ...rest } = over;
      Object.assign(DAY, rest);
      if (seconds) dayLength(seconds, world.time);
      if (hour == null) {
        goOnDay(world.time); // (from where it was held)
        renderer?.setSun(sunAt(world.time));
      } else {
        if (!(hour >= 0 && hour <= 24)) throw new Error('cmd.day: an hour, 0 … 24');
        holdDay(hour);
        renderer?.setSun(stepAt(hour));
      }
      return { on: DAY.on, ...DAY.steps[renderer?.dayStep ?? stepAt(hour ?? 12)], day: DAY.day };
    },
    place,
    save: () => save(world), // downloads the town as a file: a backup outside the page
    // the main menu, as Esc with nothing left to put away (also in the
    // showcase, where Esc doesn't reach it)
    menu() {
      return menu ? menu() : fail("Can't open the menu", 'no menu here');
    },
    // the song from a radio in č. p. `no` (none: a home at random), from the
    // village loudspeakers, or quiet (audio/radio.js)
    radio(no = null) {
      const s = no == null ? undefined : world.structureByNo(no);
      if (no != null && !s) return house(no);
      return ambience?.playRadio(s) || fail('No radio', 'the sound is off or not started by a click yet, or no house to play from');
    },
    announce() {
      return ambience?.announce() || fail('No loudspeakers', 'none stands in the village, or the sound is off or not started by a click yet');
    },
    quiet() {
      const song = ambience?.quiet(), dog = ambience?.hushDog();
      return song || dog || fail('Quiet already', 'nothing is playing');
    },
    // a dream (sim/dreams.js): 'herd', 'fire', 'fields', 'flood' – more
    // than one at once if asked again – until cmd.wake()
    dream: (kind = 'herd', opts = {}) => dreams?.start(kind, opts),
    wake: () => dreams?.wake(),
    // rooks wheeling over č. p. `no` (none: the middle of the view); false: off
    tracks: (from, to) => dreams?.tracks(typeof from === 'number' ? world.structureByNo(from) : from, typeof to === 'number' ? world.structureByNo(to) : to),
    car: (where, opts) => dreams?.car(typeof where === 'number' ? world.structureByNo(where) : where, opts),
    drive: (from, opts) => dreams?.driveOff(typeof from === 'number' ? world.structureByNo(from) : from, opts),
    vision: (much = null) => dreams?.setVision(much),
    rooks: (no = null, opts = {}) => (no === false ? dreams?.rooksOff() : dreams?.rooks(no, opts)),
    hooves: () => ambience?.trample() || fail('No hooves', 'the sound is off or not started by a click yet'), // a herd tramples by (audio/hooves.js)
    // a dog barks at č. p. `no` (none: nowhere in particular; audio/dog.js)
    bark(no = null) {
      const s = no == null ? null : world.structureByNo(no);
      if (no != null && !s) return house(no);
      return ambience?.bark(s) || fail('No dog', 'the sound is off or not started by a click yet');
    },
    bells() {
      return ambience?.ring() || fail("The bells don't ring", 'the sound is off, not started by a click yet, or a peal is ringing');
    },
    help() {
      console.log(helpLines().join('\n'));
    },
  };
  // (also read by the game's own console, dev/console.js)
  cmd.help.lines = helpLines;
  return cmd;

  function helpLines() {
    return [
      `cmd.spawn(${Object.keys(SPAWN).map((k) => `'${k}'`).join(' | ')}, count = 1)`,
      `cmd.weather(${config.weather.kinds.map((k) => `'${k}'`).join(' | ')})   now: '${world.weather.kind}'`,
      `cmd.time('pause' | 'play' | 0..${clock.speeds.length - 1})`,
      'cmd.jump(minutes)         run the town ahead, up to 60',
      "cmd.place('house', x, y)  build off the dots, as the pointer would (by a road: facing it)",
      "cmd.clear('deer' | 'birds' | 'boats' | 'cows' | 'sheep')",
      "cmd.unlock(name) / cmd.lock(name)   as in story/unlocks.txt ('all': everything)",
      'cmd.devmode()             the tools for making the game (?dev) on or off',
      "cmd.hold('house')         take a building in hand, as from the Build menu",
      'cmd.relock()              back to what the story has unlocked (the unlock()s and lock()s taken back)',
      "cmd.story.play('Branch') / .reset() / .reload()",
      "cmd.story.run('hour 19 hold\\nweather mist')   lines as in a branch, told now (hour, weather, a line…)",
      "cmd.story.goto('Branch')   straight to it (one being told is broken off), the branches before it taken as told; cmd.story.times() how long each took",
      "cmd.story.counts('fields', 'house')   what the story's rules see now (no names: all but the noughts)",
      'cmd.log(n)               the last things the systems reported',
      "cmd.build('house', x, y, { rotation: 0..3 })   see cmd.types()",
      "cmd.road('street' | 'road' | 'lane' | 'path' | 'rail' | 'fence' | 'power' | 'grain' | 'potatoes', [x, y], [x, y])",
      "cmd.way('street', [[x, y], [x, y], …])   a curved way through points, as drawn",
      'cmd.tree(x, y)',
      'cmd.house(4)              the building č. p. 4; cmd.house() every one',
      'cmd.send([1, 2, 3], 7)    the people of č. p. 1, 2, 3 go to č. p. 7, stay and come home',
      'cmd.bells()               the church bells ring now (the sound on, after a click)',
      'cmd.radio(4)              the song from a radio in č. p. 4 (cmd.radio(): a home at random); cmd.quiet() stops it',
      "cmd.dream('herd' | 'fire' | 'fields' | 'flood', { edge: 'blur scribble' })   a dream: nobody about, the edge closing in; cmd.wake() ends it",
      'cmd.rooks(4, { count, r, z, hold })   rooks wheel over č. p. 4 (cmd.rooks(): the middle of the view); cmd.rooks(false) sends them off',
      'cmd.tracks(4, [20, 30]) / cmd.tracks(null)   a car’s tyre tracks from č. p. 4 to a point; cmd.car([20, 30]) / cmd.car(null) a car left there',
      'cmd.vision(0.4)   the edge of a dream, blurred, this strong (0 – 1) with or without one; cmd.vision() back to the dream’s own',
      'cmd.hooves()              a herd tramples by, unseen',
      'cmd.bark(4)               a dog barks at č. p. 4 (cmd.bark(): nowhere in particular); cmd.quiet() stops it',
      'cmd.announce()            the song from the village loudspeakers (obecní rozhlas)',
      'cmd.fire()                what burns, and who is there doing what',
      'cmd.look(4, 3)            the view on č. p. 4, zoomed in 3×',
      "cmd.collisions(1)         what can't be built over: bodies filled, plots dashed, the ways' bands; 0 hides it",
      'cmd.fly(4, { zoom: 3 })   glide to č. p. 4 (as a talk does; ease, hop, duration)',
      'cmd.ignite(4)             č. p. 4 catches fire, the town turns out; cmd.ignite(4, 2): burns down in 2 minutes',
      'cmd.putOut(4)             the fire at č. p. 4 is put out, the house stays',
      'cmd.burn(4)               č. p. 4 burns down now (a ruin until demolished)',
      'cmd.decay(4, 2)           č. p. 4 let go: 0 kept, 1 neglected, 2 derelict, 3 falling down',
      'cmd.erase(x, y)           what the eraser would take there',
      'cmd.undo() / cmd.redo()   the last change to the town, as ⌘Z / ⇧⌘Z',
      'cmd.sun({ length, hatch: { gap, pen }, strokes: { gap, pen } })   shadows; pens 1…5',
      'cmd.day(20.5) / cmd.day()   hold the time at 20:30 / let the day go on; cmd.day({ day: 120 }) a shorter day',
      'cmd.night(0.6)           how dark the dead of night is, 0 … 1',
      'cmd.seed()                the map seed',
      'cmd.save()                download the town as a file',
      'cmd.menu()                the main menu, as Esc (also in the showcase)',
      "cmd.kecy.list() / .now('Polívka', 7) / .start() / .reset() / .reload()   the village's own talk",
      'cmd.types()               every kind of building, by id',
    ];
  }
}
