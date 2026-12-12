// Boot: create / load the world, wire systems together, run the loop.

import { PEOPLE } from './render/people.js';
import { CONFIG } from './config.js';
import { applyTheme } from './theme.js';
import { STYLE } from './render/style.js';
import { makeWarp, makeLift } from './render/warp.js';
import { ELEVATION } from './terrain/elevation.js';
import { Annotations } from './ui/annotations.js';
import { Bubbles } from './ui/bubbles.js';
import { startHints } from './ui/hint.js';
import { ChronicleBook } from './ui/chronicleBook.js';
import { Chronicle } from './sim/chronicle.js';
import { Storyteller } from './story/storyteller.js';
import { Kecy } from './story/kecy.js';
import { UNLOCKS, applyScheme } from './story/unlocks.js';
import { SHOWCASE, showcaseMode, showcaseMap, startShowcase, continueShowcase, showcaseBegun, leaveShowcase, whenLeftAlone } from './story/showcase.js';
import { EndSheet } from './ui/endSheet.js';
import { World } from './core/world.js';
import { generateWorld } from './terrain/generate.js';
import { Camera } from './render/camera.js';
import { Renderer } from './render/renderer.js';
import { sunAt, DAY, hourAt, holdDay, goOnDay, stepAt, dayLength } from './render/shadows.js';
import { OverlayKit } from './render/overlay.js';
import { AgentSystem } from './sim/agents.js';
import { FireSystem } from './sim/fire.js';
import { GrowthSystem } from './sim/growth.js';
import { Families } from './sim/families.js';
import { SimClock } from './sim/clock.js';
import { WeatherSystem, mistRisen } from './sim/weather.js';
import { Ambience } from './audio/ambience.js';
import { parseVoices } from './audio/voice.js';
import { SOUNDS, LICENCES, sourceOf } from './audio/sounds.js';
import { RainCanvas } from './render/rain.js';
import { CloudShadows } from './render/cloudShadows.js';
import { CloudsAbove } from './render/cloudsAbove.js';
import { Paper } from './render/paper.js';
import { TrainSystem } from './sim/trains.js';
import { BoatSystem } from './sim/boats.js';
import { DeerSystem } from './sim/deer.js';
import { BirdSystem } from './sim/birds.js';
import { birdsAt } from './audio/birds.js';
import { LivestockSystem } from './sim/livestock.js';
import { fieldsOf, CROPS } from './sim/fields.js';
import { ToolManager } from './tools/manager.js';
import { createInspectTool } from './tools/inspect.js';
import { createNetworkTool } from './tools/network.js';
import { createCropBrush } from './tools/cropBrush.js';
import { createBuildTool } from './tools/build.js';
import { createBulldozeTool } from './tools/bulldoze.js';
import { createHammerTool } from './tools/hammer.js';
import { createPhotoTool } from './tools/photo.js';
import { contoursSetting } from './tools/terrain.js';
import { takePhoto } from './render/photo.js';
import { PhotoPrint } from './ui/photoPrint.js';
import { printImage, putPrint, deletePrint, newPrintId, clearPrints } from './ui/prints.js';
import { Popup } from './ui/popup.js';
import { Hud } from './ui/hud.js';
import { DevMenus } from './ui/devMenus.js'; // TEMPORARY
import { ColorMenu } from './ui/colorMenu.js';
import { NewMapMenu } from './ui/newMapMenu.js';
import { Tips } from './ui/tips.js';
import { MainMenu } from './ui/mainMenu.js';
import { SettingsPanel } from './ui/settingsPanel.js';
import { StoryClock } from './ui/storyClock.js';
import { askLanguage } from './ui/languages.js';
import { loadIcons } from './ui/uiIcons.js';
import { AssetsPage } from './ui/assetsPage.js';
import { sketchFrames, HANDS } from './ui/sketchFrame.js';
import { penMarks } from './ui/penMarks.js';
import { reveal } from './ui/motion.js';
import { attachInput } from './ui/input.js';
import { exportCity, pickCity, putPrints, readCity } from './ui/saveFile.js';
import { createCommands } from './dev/commands.js';
import { Dreams } from './sim/dreams.js';
import { DevConsole } from './dev/console.js';
import { STRUCTURES, STRUCTURE_TYPES, REVIEWED, kindShown, matches } from '../structures/index.js';
import { keyOf } from './ui/keys.js';
import { loadText, t, reasonText, language, saveLanguage, needsLanguage, LANGUAGES } from './core/text.js';

applyTheme();
// the words for everything on screen (text/*.txt) and the UI's drawings
// (icons/ui/), before any of it is built
await Promise.all([loadText(), loadIcons()]);

// The map is drawn with WebGL 2 (src/render/gl/): without it there is no
// map – the opening cover says so, and stays.
// (the context asked for only to see, on a canvas 1 px square that is never
// put on the page, and left to be collected. Not lost on purpose: Firefox
// says so in the console as if the map had lost its own. A page may hold
// only so many – Chrome 16, the map takes 13 – and the oldest goes first
// when there are more, which is this one.)
const probeCanvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
const probe = probeCanvas.getContext('webgl2');
if (!probe) {
  const card = document.querySelector('.intro-card');
  const note = card?.appendChild(document.createElement('p'));
  if (note) {
    note.className = 'intro-note';
    note.textContent = t('noWebGL');
    card.classList.add('shown');
  }
  throw new Error('No WebGL 2: the map cannot be drawn');
}

// ---------- world ----------

// The showcase (story/showcase.js): its own story, kecy and save, and the
// map it always starts on – read before the town is loaded.
const showcase = showcaseMode(new URLSearchParams(location.search).has('showcase'));
const showcaseStart = showcase.on && !(() => {
  try { return localStorage.getItem(CONFIG.storageKey); } catch { return null; }
})() ? await showcaseMap() : null;

// Set up in the New map menu, handed over across the reload (see newMap).
const PENDING_KEY = 'urbanismus.pendingMap';

// A town saved by a version before free placement can't be loaded: it's
// kept under OLD_SAVE_KEY (once – an earlier copy isn't overwritten), the
// game starts on a new map and says so (see the end of the set-up).
const OLD_SAVE_KEY = `${CONFIG.storageKey}.old`;
let oldSave = false;
// how the town came: from its save (and not empty: there is a town to go
// back into), or made new with the New map menu's settings
let loadedSave = false;
let fromPending = false;

function loadWorld() {
  let pending = null;
  try {
    pending = JSON.parse(localStorage.getItem(PENDING_KEY));
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // storage unavailable or garbled: no settings
  }
  fromPending = !!pending;
  // the showcase from its beginning: its map, the story not yet told
  if (showcaseStart) {
    try {
      const start = readCity(showcaseStart);
      start.story = { seen: [], vars: {}, unlocks: [], places: {} };
      start.name = SHOWCASE.name;
      return start;
    } catch (err) {
      console.warn('story/showcase/map.json could not be loaded; a map rolled instead.', err);
    }
  }
  if (!pending) {
    try {
      const raw = localStorage.getItem(CONFIG.storageKey);
      if (raw) {
        const saved = World.fromJSON(JSON.parse(raw));
        loadedSave = true;
        return saved;
      }
    } catch (err) {
      if (err.code === 'old-save') {
        oldSave = true;
        try {
          if (!localStorage.getItem(OLD_SAVE_KEY)) localStorage.setItem(OLD_SAVE_KEY, localStorage.getItem(CONFIG.storageKey));
        } catch {
          // storage full or unavailable: the old town can't be kept aside
        }
      }
      console.warn('Could not load save, starting fresh.', err);
    }
  }
  const seed = pending?.seed ?? CONFIG.seed ?? Math.floor(Math.random() * 1e9);
  const world = new World({ ...CONFIG.grid, seed, name: pending?.name ?? CONFIG.townName, hilliness: pending?.hilliness, land: 'round' });
  generateWorld(world, { ...CONFIG, terrain: { ...CONFIG.terrain, ...pending?.terrain } });
  return world;
}

const world = loadWorld();
const hasSave = loadedSave && world.structures.size > 0;

// Where a reload that was the player's own doing goes (set before it, read
// once here): '1' straight into the town, past the main menu
// (ui/mainMenu.js) – a town opened from a file, another language picked in
// the town; 'settings' straight back to the main menu's Settings, without
// the cover's name – another language picked there. A new map goes
// straight in too (fromPending).
const ENTER_KEY = 'urbanismus.enter';
const entering = (() => {
  try {
    const where = sessionStorage.getItem(ENTER_KEY);
    sessionStorage.removeItem(ENTER_KEY);
    return where;
  } catch {
    return null;
  }
})();
// ?dev in the address: the tools for making the game, not playing it – the
// console's cmd, the time, fire and kecy menus, the Catalogue (\) and
// ?testing – so a player never meets them. `cmd.devmode()` puts it on and
// off while the game runs (setDev)
const flag = (name) => {
  const v = new URLSearchParams(location.search).get(name);
  return v !== null && v !== '0' && v !== 'false';
};
let dev = flag('dev');
// ?dev&testing: never the main menu, the town straight away – for trying
// things out quickly
const testing = dev && flag('testing');
const enterGame = entering === '1' || testing || showcase.on; // (the showcase: never the main menu)
const backToSettings = entering === 'settings';
const goStraightIn = (where = '1') => {
  try { sessionStorage.setItem(ENTER_KEY, where); } catch { /* storage unavailable: the main menu again */ }
};

let saveTimer = null;
function saveNow() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(CONFIG.storageKey, JSON.stringify(world.toJSON()));
  } catch (err) {
    console.warn('Autosave failed.', err);
  }
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, CONFIG.autosaveDelay);
}
// Off before the game loads itself again (switching language, new map,
// import): the save is then written or dropped on purpose, and leaving the
// page must not put the old town back.
let autosave = true;
function stopAutosave() {
  autosave = false;
  world.events.off('*', scheduleSave);
  clearTimeout(saveTimer);
  try { sessionStorage.removeItem(VIEW_KEY); } catch { /* storage unavailable */ } // (the opening cover again)
}
world.events.on('*', scheduleSave);
scheduleSave();
// A browser may throw a page out of memory once it's out of sight (or, on a
// phone, when it runs short while in sight) and load it afresh when it comes
// back: the town is saved as it goes out of sight, and every half a minute
// besides for the clock and the weather, which change without an event. The
// view is kept for this tab only (sessionStorage): loaded again, the game
// comes back where it was, without the opening (openIntro, resumed).
const VIEW_KEY = 'urbanismus.view';
let savedAt = world.time;
const keepView = () => {
  if (!autosave || opening || atMenu) return;
  const [x, y] = camera.unprojectFlat(...camera.clientToScene(innerWidth / 2, innerHeight / 2));
  try {
    sessionStorage.setItem(VIEW_KEY, JSON.stringify({ x, y, zoom: camera.zoom, angle: camera.angle }));
  } catch { /* storage unavailable: the opening again next time */ }
};
const keepSaved = () => {
  if (!autosave) return;
  savedAt = world.time;
  saveNow();
  keepView();
};
document.addEventListener('visibilitychange', () => { if (document.hidden) keepSaved(); });
addEventListener('pagehide', keepSaved);
setInterval(() => {
  if (document.hidden) return;
  if (world.time - savedAt >= 30) keepSaved();
  else keepView();
}, 30000);
// The browser may take a canvas's WebGL away (short of GPU memory, a GPU
// reset, too many contexts at once), and the map, drawn on a dozen of them,
// is gone with only the paper left – nothing here could draw it again. So
// the town is saved and the page loaded afresh, back where it was (as
// above), once it's in sight; not again within half a minute, so a loss
// that keeps coming doesn't keep reloading.
const GL_LOST_KEY = 'urbanismus.glLost';
let glLost = false;
const reloadAfterLoss = () => {
  if (!glLost || document.hidden) return;
  glLost = false;
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(GL_LOST_KEY)) || 0;
    sessionStorage.setItem(GL_LOST_KEY, String(Date.now()));
  } catch { /* storage unavailable */ }
  if (Date.now() - last < 30000) return;
  keepSaved();
  location.reload();
};
// (on the way down to the canvas: the event doesn't bubble)
addEventListener('webglcontextlost', (e) => {
  console.warn('WebGL context lost: saving and loading the town again.', e.target);
  glLost = true;
  setTimeout(reloadAfterLoss, 0);
}, true);
document.addEventListener('visibilitychange', reloadAfterLoss);
// a view kept from before: this tab's game loaded again
const resumed = (() => {
  try { return JSON.parse(sessionStorage.getItem(VIEW_KEY)); } catch { return null; }
})();
// The game opens on the main menu, but for the reloads above and a tab the
// browser let go and loaded again (resumed: it comes back where it was).
const toMenu = !resumed && !enterGame && !fromPending;
let atMenu = toMenu;
document.body.classList.toggle('at-menu', atMenu);
// No town to go back into: the main menu stands over a little village put
// up for the picture – the church and a few cottages round it, as on the
// game's cover – on the map just made, which is never saved (Sandbox
// makes the real one).
if (toMenu && !hasSave) {
  stopAutosave();
  demoVillage(world);
}
function demoVillage(world) {
  const [cx, cy] = [(world.grid.width - 1) / 2, (world.grid.height - 1) / 2];
  // what stands where (dots from the middle), the nearest free spot taken
  const plan = [
    ['church', 0, 0], ['house', -2.5, 2], ['house-wide', 2, 2.5], ['farmstead', 3, -1.5],
    ['house', -2, -2.5], ['house', 0.5, 4], ['house-wide', -3.5, 0], ['house', 3.5, 1],
  ];
  const rings = [[0, 0], [0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  plan.forEach(([type, dx, dy], i) => {
    if (!STRUCTURE_TYPES[type]) return;
    for (const [ox, oy] of rings) {
      const p = world.freePlacement(type, cx + dx + ox, cy + dy + oy, { rotation: i % 4, seed: 101 + i });
      if (!p.check.ok) continue;
      world.placeStructureAt(type, p.x, p.y, p.angle, { seed: 101 + i });
      return;
    }
  });
}

// ---------- systems ----------

const svg = document.getElementById('world');
const uiRoot = document.getElementById('ui');
startHints();

const camera = new Camera(world.grid, CONFIG.camera);
camera.warp = makeWarp(world.seed, STYLE.warp, STYLE.tremor);
camera.lift = makeLift(world.elevation, ELEVATION.relief, STYLE.relief,
  [-3, -3, world.grid.width + 2, world.grid.height + 2], 0.125); // (fine enough for the cliff faces, terrain/rocks.js)
camera.setViewport(innerWidth, innerHeight); // (keeps the map in view, see Camera.pan)
camera.centerOn(camera.cx, camera.cy, innerWidth, innerHeight);
if (resumed) {
  camera.angle = Camera.FIXED ? 0 : resumed.angle;
  camera.zoom = Math.min(camera.maxZoom, Math.max(camera.minZoom, resumed.zoom));
  camera.centerOn(resumed.x, resumed.y, innerWidth, innerHeight);
}

// Keep whatever is in the middle of the screen in the middle when resizing.
// (the SVGs reach past the window, see Renderer.placeView, so use the window)
let viewport = [innerWidth, innerHeight];
window.addEventListener('resize', () => {
  const [w, h] = [innerWidth, innerHeight];
  camera.panX += (w - viewport[0]) / 2;
  camera.panY += (h - viewport[1]) / 2;
  viewport = [w, h];
  camera.setViewport(w, h);
});

const clock = new SimClock(CONFIG);
clock.elapsed = world.time; // (the town's own time carries on from the save)
DAY.shift = DAY.start - hourAt(world.time, { ...DAY, shift: 0 }); // (but each visit opens in the morning)
const agents = new AgentSystem(world, CONFIG);
const fires = new FireSystem(world, agents, CONFIG);
const growth = new GrowthSystem(world, CONFIG);
new Families(world); // who lives where and runs what (kept on the buildings)
const trains = new TrainSystem(world, CONFIG);
const boats = new BoatSystem(world, CONFIG);
const deer = new DeerSystem(world, CONFIG, agents);
const birds = new BirdSystem(world, CONFIG);
const livestock = new LivestockSystem(world, CONFIG);
const weather = new WeatherSystem(world, CONFIG);
const rain = new RainCanvas(document.getElementById('rain'));
const ambience = new Ambience(); // (the weather's sound: the wind and the rain)
ambience.church = () => { for (const o of world.structures.values()) if (o.type === 'church') return true; return false; };
// (the radio: a home lived in, at random; where a house is on the screen)
ambience.home = () => {
  const homes = [...world.structures.values()].filter((o) => !o.ruin && !o.burning && matches(STRUCTURE_TYPES[o.type], 'residential'));
  return homes[Math.floor(Math.random() * homes.length)] ?? null;
};
// (the village loudspeakers: those standing, and none in ruins)
ambience.speakers = () => [...world.structures.values()].filter((o) => o.type === 'loudspeaker' && !o.ruin && !o.burning);
ambience.placeOf = (s) => {
  if (world.structures.get(s.id) !== s || s.ruin) return null;
  const [cx, cy] = world.centerOf(s), [ax, ay] = world.anchorOf(s);
  const [x, y] = camera.project(cx, cy, world.terrain.heightAt(ax, ay), [cx, cy]);
  const sx = x * camera.zoom + camera.panX, sy = y * camera.zoom + camera.panY;
  return { x: sx / innerWidth, d: Math.hypot(sx - innerWidth / 2, sy - innerHeight / 2) / innerHeight, zoom: camera.zoom };
};
const cloudShadows = new CloudShadows(world.seed);
const cloudsAbove = new CloudsAbove(document.getElementById('clouds-above'), cloudShadows); // (zoomed far out, the clouds themselves)
const paper = new Paper(document.getElementById('paper')); // (the sheet under the drawing, fixed to the ground)
// the shadows follow the sun (styles.css --sun), and a grey sky
// shades the whole map (#gloom) and, a little less, the UI's paper (--gloom)
const objectsSvg = document.getElementById('objects');
const groundSvg = document.getElementById('ground'); // (the hills' shadows, render/hillShadows.js)
const gloomEl = document.getElementById('gloom');
// As the weather turns these go over gradually (WeatherSystem.sky), but in
// steps – each new --sun repaints the whole map – and the CSS eases between.
// The UI's paper goes over in a few bigger steps and no easing: every pen
// line of the UI is drawn through the paper's tooth (a mask), so a repaint
// of it is dear, and --gloom eased would repaint it every frame while the
// sky turns (seconds of a few frames a second as the rain came on).
let sunFor = null, gloomFor = null, uiGloomFor = null;
let wind = 0;
const showSun = ({ sun, gloom }) => {
  sun = Math.round(sun * 20) / 20;
  const ui = Math.round(gloom * 20) / 20;
  gloom = Math.round(gloom * 50) / 50;
  if (sun !== sunFor) {
    sunFor = sun;
    for (const el of [groundSvg, svg, objectsSvg]) el.style.setProperty('--sun', sun);
  }
  if (gloom !== gloomFor || ui !== uiGloomFor) {
    gloomFor = gloom;
    uiGloomFor = ui;
    gloomEl.style.opacity = gloom;
    uiRoot.style.setProperty('--gloom', `${Math.round(ui * 100)}%`);
  }
};
agents.trains = trains;
trains.onCall = (id) => agents.transitCall(id); // passengers get on and off
const renderer = new Renderer(svg, document.getElementById('ground'), { world, camera, agents, trains, boats, deer, livestock, birds, config: CONFIG });
renderer.setSun(sunAt(world.time)); // (the sun as the day has it, before the map is first drawn)
const overlayKit = new OverlayKit(world, camera, CONFIG);
const popup = new Popup(uiRoot);
const annotations = new Annotations({
  world, camera, clock, heights: () => renderer.contours,
  // (no name over a house while a talk is written over it: the bubble's there)
  homeOf: (s) => (s.no != null && !dialogue.over(s) ? story.homes().find((h) => h.no === s.no)?.label : null),
  roofOf: (s) => renderer.roofPoint(`s${s.id}`),
});
agents.log = growth.log = trains.log = (text, pos) => annotations.log(text, pos);

// the town's chronicle, and the story told along the way (story/story.txt)
UNLOCKS.setWorld(world); // (what may be built: story/unlocks.txt, read with the story)
const chronicle = new Chronicle(world, CONFIG);
// what's said shows over the building it's said at (ui/bubbles.js): its
// roof, as drawn, in client px; out on the map (the story's `spot`s), over
// the speaker's head – or the spot's middle, a head high, for its dots
const HEAD = PEOPLE.height * PEOPLE.scale + 1.5; // scene px, foot to a little over the head
const dialogue = new Bubbles(uiRoot, {
  typing: CONFIG.story.typing,
  avoid: '.build-menu',
  roofOf: (s) => {
    if (s.actor) {
      const [x, y] = renderer.projectDeck(s.x, s.y, 0.04);
      return [x * camera.zoom + camera.panX, (y - HEAD) * camera.zoom + camera.panY];
    }
    if (!world.structures.has(s.id)) return null;
    const roof = renderer.roofPoint(`s${s.id}`);
    if (roof) return roof;
    const top = renderer.objs.get(`s${s.id}`)?.at?.top ?? 1;
    const [ax, ay] = world.anchorOf(s), [cx, cy] = world.centerOf(s);
    const [x, y] = camera.project(cx, cy, world.terrain.heightAt(ax, ay) + top, [cx, cy]);
    return [x * camera.zoom + camera.panX, y * camera.zoom + camera.panY];
  },
});
const story = new Storyteller({ world, agents, fires, trains, dialogue, chronicle, config: CONFIG });
// The story's `hour` and `weather` (and unlocks.txt's, for a town just
// begun): the day turned on to that hour – over a few seconds, the light,
// the shadows and the lamps going through the hours between (dayGlide, the
// loop below), or at once – and on from there, or held there; the weather
// now, or kept so. Where the day stands is kept with the town
// (world.story.day: DAY's shift and the hour held).
const DAY_GLIDE = 4; // real seconds a day is turned on in
let dayGlide = null;
const keepDay = () => { world.story.day = { shift: DAY.shift ?? 0, held: DAY.held ?? null, length: DAY.day }; };
const holdAt = (hour) => holdDay(hour); // (the loop then draws its step: sunOrHeld)
story.onHour = (hour, hold, { now = false } = {}) => {
  goOnDay(world.time); // (from an hour held before, too)
  let ahead = (((hour - hourAt(world.time)) % 24) + 24) % 24;
  // (a scene come at its hour finds the clock a little past it: that's the
  // hour still, not the same one tomorrow)
  if (ahead > 23) ahead = 0;
  if (now) {
    DAY.shift = (DAY.shift ?? 0) + ahead;
    if (hold) holdAt(hour);
    keepDay();
    return;
  }
  dayGlide = { left: DAY_GLIDE, rate: ahead / DAY_GLIDE, hour, hold };
};
function glideDay(dt) {
  if (!dayGlide) return;
  const d = Math.min(dt, dayGlide.left);
  DAY.shift = (DAY.shift ?? 0) + dayGlide.rate * d;
  dayGlide.left -= d;
  if (dayGlide.left > 1e-6) return;
  if (dayGlide.hold) holdAt(dayGlide.hour);
  dayGlide = null;
  keepDay();
}
// the story told by the clock (rules `at 10:00`): the hour now, the clock
// stopped at a scene's hour while it waits for a building, and going on
story.hours = () => DAY.held ?? hourAt(world.time);
story.onStop = (hour) => { dayGlide = null; holdAt(hour); keepDay(); };
// (a scene's `hour … hold` still on its way there: it goes on from there instead)
story.onGo = () => { if (dayGlide) dayGlide.hold = false; goOnDay(world.time); keepDay(); };
story.onDayLength = (seconds) => { dayLength(seconds, world.time); keepDay(); };
story.onWeather = (kind, hold) => weather.set(kind, hold);
// the voices the story's and the kecy's people speak in (story/voices.txt):
// heard as each line comes up, stopped when it's gone on from
dialogue.onSpeak = (who, text, o) => ambience.speak(who, text, o);
dialogue.onHush = () => ambience.hush();
fetch(CONFIG.story.voices, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((text) => {
  const { voices, errors } = parseVoices(text);
  ambience.voices = voices;
  for (const e of errors) console.warn(`${CONFIG.story.voices} line ${e.line}: ${e.msg}`);
}, () => {});
// (a place that isn't standing: a home at random)
// the story's `silence`, `sound`, `bells` and `songs off / on`; in the
// showcase no radio by itself (its day goes through many hours, and a song
// would start at every few)
story.onSound = (what, on) => ambience.storySound(what, on);
if (showcase.on) ambience.songs = false;
// (a dog at that building, or with none standing just heard)
story.onBark = (off, house) => (off ? ambience.hushDog() : ambience.bark(house));
// rooks wheeling over a building or a spot, or sitting there (sim/dreams.js)
story.onTracks = (from, to) => dreams.tracks(from, to);
story.onCar = (where, opts) => dreams.car(where, opts);
story.onDrive = (from, opts) => dreams.driveOff(from, opts);
story.onDream = (kind) => dreams.start(kind);
story.onWake = () => dreams.wake();
// days on, at once: the hour the same, the picture pale a moment
story.onDays = (n) => {
  DAY.shift = (DAY.shift ?? 0) + 24 * n;
  keepDay();
  dreams.edge.flash();
};
story.onVision = (much) => dreams.setVision(much);
story.onRooks = (mode, where) => (mode === 'off' ? dreams.rooksOff() : dreams.rooks(where, { sit: mode === 'on' ? 'roof' : null }));
story.onRadio = (what, house) => (what === 'off' ? ambience.quiet() : what === 'announce' ? ambience.announce() : ambience.playRadio(house ?? undefined));
if (world.story.day) {
  DAY.day = world.story.day.length ?? DAY.day; // (the shift was worked out with it)
  DAY.shift = world.story.day.shift;
  if (world.story.day.held != null) holdAt(world.story.day.held);
}
// now and then three dots over a house: clicked, two talk there (story/kecy.md)
const kecy = new Kecy({ world, dialogue, config: CONFIG });
// (in the showcase none of the village's own talk: their dots would be
// taken for the story's)
kecy.busy = () => story.telling || showcase.on;
story.waitAt = (s) => kecy.waitAt(s); // (the story's `dots`)
story.unwait = () => kecy.unwait();
story.busy = () => !!kecy.playing;
// what the story waited for is done (its next part starts): building is
// put down – the field drawn big enough, the path trodden (photo mode stays)
story.begins = () => { if (tools.active && tools.active.id !== tools.defaultId && tools.active.id !== 'photo') tools.use(tools.defaultId); };
// a talk starting at a house: the view glides there, the house low on the
// screen and the talk's bubbles above it, and halfway there starts leaning
// in, a step closer, before the first line; the talk over, it steps back
// again (CONFIG.camera.talk)
let talkAt = CONFIG.camera.talk.screenAt; // (where the house was put: stepped back from there)
const lookAtTalk = async (s) => {
  const { zoom, closer, lean, near } = CONFIG.camera.talk;
  let { screenAt } = CONFIG.camera.talk;
  const [cx, cy] = s.actor ? [s.x, s.y] : world.centerOf(s), [ax, ay] = s.actor ? [s.x, s.y] : world.anchorOf(s), z = world.terrain.heightAt(ax, ay);
  // a house already near the spot (within `near` of it, an oval) stays where
  // it is, one further away comes only as far as the oval's edge: the talk
  // is read in about the same place every time, without the view jumping
  // to the very same point
  const [hx, hy] = camera.project(cx, cy, z);
  const d = [(hx * camera.zoom + camera.panX) / innerWidth - screenAt[0], (hy * camera.zoom + camera.panY) / innerHeight - screenAt[1]];
  const r = Math.hypot(d[0] / near[0], d[1] / near[1]), k = r > 1 ? 1 / r : 1;
  screenAt = [screenAt[0] + d[0] * k, screenAt[1] + d[1] * k];
  // the Build menu folds away, so it doesn't cover the house (it opens
  // again on its button, as ever); the story's talks put it away whole
  if (!story.telling && !hud.buildMenu.folded) hud.buildMenu.fold(true, false);
  talkAt = screenAt;
  await camera.flyTo([cx, cy, z], { screenAt, zoom: Math.max(camera.zoom, zoom) * closer, lag: lean });
};
// whether a building (or a spot) a talk is at is well on screen: its roof
// out of the edges' `margin` (a share of the screen)
const inTalkView = (s, margin = 0.08) => {
  const [ax, ay] = s.actor ? [s.x, s.y] : world.anchorOf(s);
  const [hx, hy] = camera.project(ax, ay, world.terrain.heightAt(ax, ay));
  const x = (hx * camera.zoom + camera.panX) / innerWidth, y = (hy * camera.zoom + camera.panY) / innerHeight;
  return x > margin && x < 1 - margin && y > margin && y < 1 - margin;
};
let storyShown = false; // (the Build menu put away while the story talks: the frame loop)
const talkOver = () => camera.zoomBy(1 / CONFIG.camera.talk.closer, { screenAt: talkAt });
kecy.look = lookAtTalk;
story.look = lookAtTalk;
story.inView = inTalkView;
kecy.inView = inTalkView;
kecy.over = talkOver;
story.over = talkOver;
// (read with the opening, below: openIntro)

const tools = new ToolManager(world.grid, 'inspect');
tools.allowed = (tool) => (!tool.def || REVIEWED.has(tool.def.id)) && UNLOCKS.allowsTool(tool);
// (contours: the Terrain button beside Erase, tools/terrain.js; the button is
// told whenever it changes)
const contours = contoursSetting({ renderer, fallback: STYLE.contours, changed: (on) => hud.buildMenu.showTerrain(on) });
const ctx = { world, camera, tools, popup, growth, renderer, config: CONFIG, sound: ambience };
tools.register(createInspectTool(ctx));
tools.register(createNetworkTool(ctx, { kind: 'road', id: 'street', street: true, group: 'transport' }));
tools.register(createNetworkTool(ctx, { kind: 'road', group: 'transport' }));
tools.register(createNetworkTool(ctx, { kind: 'road', id: 'lane', lane: true, group: 'transport' }));
tools.register(createNetworkTool(ctx, { kind: 'path', fineGrid: true, group: 'transport' }));
tools.register(createNetworkTool(ctx, { kind: 'rail', fineGrid: true, group: 'transport' }));
for (const def of STRUCTURES) tools.register(createBuildTool(ctx, def));
tools.register(createNetworkTool(ctx, { kind: 'fence', fineGrid: true, group: 'farming' }));
// the power line: wooden poles and their wires (roads/power.js)
tools.register(createNetworkTool(ctx, { kind: 'power', fineGrid: true, group: 'transport' }));
// fields and meadows: painted with a brush (tools/cropBrush.js, sim/fields.js)
for (const crop of CROPS) tools.register(createCropBrush(ctx, { crop, group: 'farming' }));
tools.register(createBulldozeTool(ctx));
tools.register(createHammerTool(ctx));
// while a print is out, photo mode rests (see the input below): no menu
// left open on the map, the dock and the camera put by
const photoPrint = new PhotoPrint(uiRoot, {
  onToggle: (open) => {
    if (open) popup.hide();
    document.body.classList.toggle('print-open', open);
  },
  // the story's `end with photo`: this photo has Konec, and it ends the game
  ending: () => world.story.endPhoto != null && world.story.ended == null,
  onEnd: () => {
    world.story.ended = world.story.endPhoto;
    world.events.emit('story:changed');
    story.onEnd?.(world.story.ended);
  },
});
tools.register(createPhotoTool(ctx, {
  shoot: (shot) => {
    // captioned with the town's name
    const caption = world.name;
    // (pasted into the chronicle once it's drawn: the print is of the
    // finished drawing, and making it doesn't hold up the drawing's start)
    photoPrint.show(takePhoto(renderer, shot), caption, (photo) => pasteIn(photo, caption));
    world.story.vars.photos_taken = (world.story.vars.photos_taken ?? 0) + 1;
  },
}));

// Every photo goes into the chronicle: its print kept (ui/prints.js), then
// its entry written, so the book never shows an entry before its picture.
// The chronicle keeps only the last few (config.chronicle.photos): the
// oldest go, prints and all.
async function pasteIn(svg, caption) {
  const id = newPrintId();
  try {
    const blob = await printImage(svg);
    if (blob) await putPrint(id, blob);
  } catch (err) {
    console.warn('The print could not be kept.', err);
  }
  for (const old of chronicle.photo(id, caption)) deletePrint(old);
}

const actions = {
  colors: () => { colorMenu.toggle(); if (colorMenu.open) hud.buildMenu.makeRoom(); },
  assets: () => assetsPage.toggle(),
  newMap: () => newMapMenu.toggle(),
  photo: () => tools.use(tools.active?.id === 'photo' ? 'inspect' : 'photo'),
  terrain: () => contours.toggle(),
  undo: () => takeBack('undo'),
  redo: () => takeBack('redo'),
  export: () => exportCity(world),
  import: () => importCity(),
  fullscreen: () => toggleFullscreen(),
  sound: () => ambience.toggle(),
  // the showcase from its beginning (the Menu's, only in the showcase)
  restart: () => playShowcase(),
  mainMenu: () => backToMenu(),
  settings: () => {
    settingsPanel.toggle({ opener: uiRoot.querySelector('.controls [data-act="settings"]') });
    if (settingsPanel.open) hud.buildMenu.makeRoom();
  },
  chronicle: () => { if (UNLOCKS.allowsControl('chronicle')) chronicleBook.toggle(); },
  language: () => switchLanguage(Object.keys(LANGUAGES).find((code) => code !== language())),
};

// Another language (the Menu's language button, or picked on the opening cover):
// everything on screen was written in the old one, so the town is saved
// straight away and the game loads again (behind the opening cover). Picked
// on the cover, a first-time player comes to the main menu as a player who
// had it already would, not to the Settings (only the language is asked).
function switchLanguage(code, { cover = false } = {}) {
  saveLanguage(code);
  if (!(cover && atMenu)) goStraightIn(atMenu ? 'settings' : '1');
  if (atMenu && !hasSave) return location.reload(); // (the village for the picture isn't saved)
  stopAutosave();
  try {
    localStorage.setItem(CONFIG.storageKey, JSON.stringify(world.toJSON()));
  } catch (err) {
    console.warn('Save before switching language failed.', err);
  }
  // (picked now: ?ask-language, for trying the question, has done its job)
  const url = new URL(location.href);
  url.searchParams.delete('ask-language');
  location.replace(url);
}

// Full screen: the whole page, UI and all. Safari (iPad too) wants its own
// prefixed names. An iPhone has no full screen for pages at all: there the
// button explains how to put the game on the home screen, from where it
// opens as an app, without Safari around it (manifest.webmanifest). Opened
// that way it's as full as it gets, and the button hides.
const fs = {
  // what the browser can do, not what it says (iPad Safari leaves
  // fullscreenEnabled out but can go full screen all the same)
  enabled: () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen),
  app: () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true,
  element: () => document.fullscreenElement ?? document.webkitFullscreenElement,
  enter: () => (document.documentElement.requestFullscreen ?? document.documentElement.webkitRequestFullscreen)?.call(document.documentElement),
  exit: () => (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document),
};
function toggleFullscreen() {
  if (!fs.enabled()) return explainHomeScreen();
  const p = fs.element() ? fs.exit() : fs.enter();
  p?.catch?.(() => { /* refused (not from a click, or not allowed here) */ });
}

// iPhone: no full screen for pages, but the game added to the home screen
// opens without Safari's bars – say how, under the button.
function explainHomeScreen() {
  const at = settingsPanel.el.querySelector('[data-st="fullscreen"]').getBoundingClientRect();
  popup.show(at.left, at.bottom, t('fullscreen'), [
    { label: t('fullscreen.iphone'), info: true },
    { label: t('fullscreen.iphone.share'), info: true },
    { label: t('fullscreen.iphone.add'), info: true },
    { label: t('fullscreen.iphone.open'), info: true },
  ]);
}

// Discard this city and start over with the New map menu's settings.
async function newMap(settings) {
  stopAutosave();
  try {
    localStorage.removeItem(CONFIG.storageKey);
    localStorage.setItem(PENDING_KEY, JSON.stringify(settings));
  } catch {
    // storage unavailable: the reload rolls a map of its own
  }
  await clearPrints(); // (the old town's photos go with it)
  location.reload();
}

// Replace this city with one from a file (see saveFile.js): it goes in as the
// autosave and the reload picks it up, as after newMap.
async function importCity(from = null) {
  // (beside the main menu's word, or under the Menu)
  const at = from ?? uiRoot.querySelector('.controls').getBoundingClientRect();
  const say = (title, items) => (from ? popup.show(at.right + 16, at.top, title, items) : popup.show(innerWidth, at.bottom, title, items));
  let city;
  try {
    city = await pickCity();
  } catch (err) {
    return say(t('import.failed'), [{ label: err.message, info: true }]);
  }
  if (!city) return;
  const n = city.structures.size;
  say(t('import.ask', { town: city.name }), [
    { label: t('import.buildings', { n }), info: true },
    { label: t('import.replace'), note: t('import.replace.note'), action: () => replaceCity(city) },
    { label: t('cancel'), action: () => {} },
  ]);
  async function replaceCity(city) {
    stopAutosave();
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify(city.toJSON()));
    } catch {
      autosave = true;
      world.events.on('*', scheduleSave);
      return say(t('import.failed'), [{ label: t('import.storage'), info: true }]);
    }
    await putPrints(city);
    goStraightIn();
    location.reload();
  }
}

// (the showcase's first tile dotted from the start: story/showcase.js)
const hud = new Hud(uiRoot, { world, tools, chronicle, actions, newAtStart: showcase.on, showcase: showcase.on });
// what stands changes how many more the story allows (the tallies)
// the story's clock beside the town's name (rules told at an hour)
new StoryClock(uiRoot, { story, hours: () => DAY.held ?? hourAt(world.time) });
// hints for a first game, while the story asks for them (ui/tips.js)
const tips = new Tips(uiRoot, { world, story, tools });
world.events.on('story:waiting', () => hud.buildMenu.want(story.wanted));
for (const e of ['structure:added', 'structure:removed', 'structure:changed', 'story:homes']) world.events.on(e, () => hud.buildMenu.refreshMarks());
// the last one the story allows built: the tool in hand is put down
world.events.on('structure:added', () => {
  const t = tools.active;
  if (t?.def && !(UNLOCKS.allows(t.def.id) && UNLOCKS.left(t.def.id) > 0)) tools.use(tools.defaultId);
});
// a home the story named, built (Dům Jiřiny): the tool is put down and the
// Build menu left folded, so the player opens it again and finds the next
// one's name on the tile (Dům Milady)
world.events.on('story:homes', (home) => {
  if (!home || !tools.active?.def) return;
  hud.buildMenu.autoFolded = false;
  tools.use(tools.defaultId);
});
const chronicleBook = new ChronicleBook(uiRoot, { world, chronicle });
// something locked or unlocked: the Build menu and the buttons at the top
// follow, a tool in hand that may no longer be used is put down, and a panel
// whose button went is closed
const followUnlocks = () => {
  hud.buildMenu.refreshLocks();
  if (tools.active && !tools.allowed(tools.active)) tools.use(tools.defaultId);
  // cars, trucks and buses: off the map if locked
  agents.followVehicles();
  for (const btn of uiRoot.querySelectorAll('.controls [data-act], .bm-loose [data-act="terrain"], .hud-photo')) {
    btn.classList.toggle('locked', !UNLOCKS.allowsControl(btn.dataset.act ?? 'chronicle'));
  }
  const panels = { chronicle: chronicleBook, assets: assetsPage, colors: colorMenu, newMap: newMapMenu, settings: settingsPanel };
  for (const [id, panel] of Object.entries(panels)) {
    if (panel?.open && !UNLOCKS.allowsControl(id)) (panel.hide ? panel.hide() : panel.toggle(false));
  }
};

// The colour scheme from story/unlocks.txt (`scheme Night`): put on when the
// line changes (so editing it shows), or every time while the Colors button
// is locked; otherwise the player's own pick from the Colors menu stays.
const FILE_SCHEME_KEY = 'urbanismus.fileScheme';
function fileScheme() {
  const value = UNLOCKS.scheme?.value;
  if (!value) return;
  let last = null;
  try { last = localStorage.getItem(FILE_SCHEME_KEY); } catch { /* storage unavailable */ }
  if (last === value && UNLOCKS.allowsControl('colors')) return;
  applyScheme(value);
  colorMenu.refresh();
  try { localStorage.setItem(FILE_SCHEME_KEY, value); } catch { /* storage unavailable */ }
}
story.onScheme = () => colorMenu.refresh();
// The sound of the buttons (a tap of wood; a knock for opening the Menu and
// folding the Build menu), and of building: the pencil (audio/ambience.js).
uiRoot.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (btn && !btn.disabled) ambience.tap(btn.matches('.menu-toggle, .bm-fold'), e.clientX / innerWidth);
}, true);
world.history.onStep((step) => ambience.built(step));

// Who made what the game uses (the main menu's Poděkování, opening beside it):
// the recordings, each with its author, its name on Freesound and its licence.
function showCredits(at) {
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const link = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  const sounds = Object.values(SOUNDS).map((s) => ({
    block: `<span class="credit"><b>${esc(t(s.what))}</b><span>${sourceOf(s) ? link(sourceOf(s), s.title) : esc(s.title)}, ${esc(s.author)}${s.licence ? `, ${link(LICENCES[s.licence], s.licence)}` : ''}</span></span>`,
  }));
  popup.show(at.right + 16, at.top, t('credits'), [{ section: t('credits.sounds') }, ...sounds]);
}

const colorMenu = new ColorMenu(uiRoot, uiRoot.querySelector('[data-act="colors"]'));
const assetsPage = new AssetsPage(uiRoot);
const newMapMenu = new NewMapMenu(uiRoot, uiRoot.querySelector('[data-act="newMap"]'), {
  onCreate: newMap,
  onExport: () => exportCity(world),
});
// The main menu (ui/mainMenu.js): what the game opens on, and where the
// Menu's Hlavní menu (and Esc, with nothing else to put away) goes back to.
// Settings (ui/settingsPanel.js): one panel, in the main menu's column or
// hanging under the Menu in the town. (Full screen: where the browser has
// it, or on an iPhone, where it says how to get the game on the home
// screen; not when it already runs from there.)
const settingsPanel = new SettingsPanel(uiRoot, {
  ambience,
  fullscreen: { can: () => !fs.app() && UNLOCKS.allowsControl('fullscreen'), on: () => !!fs.element() },
  actions: {
    language: (code) => switchLanguage(code),
    scheme: (choice) => { applyTheme(choice); colorMenu.refresh(); },
    fullscreen: () => toggleFullscreen(),
  },
});
const mainMenu = new MainMenu(uiRoot, {
  begun: showcaseBegun(),
  town: hasSave ? world.name : null,
  settings: settingsPanel,
  actions: {
    resume: () => playShowcase({ from: continueShowcase }),
    play: () => playShowcase(),
    sandbox: () => (hasSave || mainMenu.back ? enterTown() : rollSandbox()),
    open: (btn) => importCity(btn.getBoundingClientRect()),
    credits: (btn) => showCredits(btn.getBoundingClientRect()),
  },
});

// Hrát (story/showcase.js): the story from its beginning, or (Pokračovat)
// from where it was left; the player's own town saved and left as it is (in the showcase itself:
// again from the beginning, for the next visitor).
function playShowcase({ from = startShowcase, stand = showcase.stand } = {}) {
  if (autosave && hasSave && !showcase.on) saveNow();
  stopAutosave();
  from();
  const url = new URL(location.href);
  if (stand) url.searchParams.set('showcase', '');
  else url.searchParams.delete('showcase');
  location.replace(url);
}

// Sandbox with no town yet: a map rolled at random, everything else as the
// New map menu has it at first.
function rollSandbox() {
  stopAutosave();
  try { localStorage.setItem(PENDING_KEY, '{}'); } catch { /* storage unavailable: the main menu again */ }
  location.reload();
}

// The story's `end` (story/README.md): the closing sheet (ui/endSheet.js).
// At the stand it starts again for the next visitor – from its button,
// left a while, or the whole stand left alone once the story has begun.
const endSheet = new EndSheet(uiRoot, { again: showcase.stand ? playShowcase : null, menu: showcase.on ? leaveForSandbox : null });
story.onEnd = (line) => {
  tools.use(tools.defaultId);
  endSheet.show(world.name, line, { after: SHOWCASE.endFor });
};
// The showcase ended before a reload: its sheet again.
if (showcase.on && world.story.ended != null) setTimeout(() => endSheet.show(world.name, world.story.ended, { after: SHOWCASE.endFor }), 2500);
// Out of the showcase to the main menu, the story kept where it was (the
// Menu's Hlavní menu; at the stand Ctrl+Alt+S, below).
function leaveForSandbox() {
  if (autosave) saveNow();
  stopAutosave();
  leaveShowcase();
  const url = new URL(location.href);
  url.searchParams.delete('showcase');
  location.replace(url);
}
if (showcase.on && !showcase.stand) UNLOCKS.kept.add('mainMenu');
if (showcase.stand) {
  whenLeftAlone(SHOWCASE.idle, () => {
    if (world.story.seen.length || endSheet.shown) playShowcase();
  });
}

// Into the town from the main menu: the menu goes, the game's panels come
// in, one after another, as after the opening.
function enterTown() {
  if (!atMenu) return;
  popup.hide();
  mainMenu.hide();
  atMenu = false;
  document.body.classList.remove('at-menu');
  showPanels();
}

// Back to the main menu from the town (the Menu's Hlavní menu):
// the town saved, whatever was open put away, the panels gone, the menu
// over the map with this town to go back into.
function backToMenu({ always = false } = {}) {
  // (not while main_menu is locked: a visitor at the showcase stays in it;
  // `always`: cmd.menu() while making the game)
  if (atMenu || opening || (!always && !UNLOCKS.allowsControl('mainMenu'))) return false;
  if (showcase.on) return leaveForSandbox();
  if (autosave) saveNow();
  popup.hide();
  if (photoPrint.open) photoPrint.hide();
  if (chronicleBook.open) chronicleBook.toggle(false);
  if (colorMenu.open) colorMenu.toggle(false);
  if (newMapMenu.open) newMapMenu.toggle(false);
  settingsPanel.hide();
  tools.use(tools.defaultId);
  mainMenu.setTown(world.name);
  atMenu = true;
  document.body.classList.add('at-menu');
  mainMenu.show();
}

// The game's panels coming in, each in turn (after the opening, and on
// leaving the main menu).
function showPanels() {
  // (the Build menu's own box is centred with a transform: its panel and dock move instead)
  const panels = [...uiRoot.querySelectorAll('.hud, .controls, .bm-panel, .bm-dock')];
  // each stays out of sight until its own entrance starts (else it shows, blinks out, comes in)
  for (const el of panels) el.style.opacity = '0';
  panels.forEach((el, i) => setTimeout(() => {
    el.style.opacity = '';
    reveal(el, true, { force: true, from: [0, el.closest('.build-menu') ? 14 : -8] });
  }, i * 70));
}

// While the main menu is up the map drifts, slowly, a little this way and
// that; the town stands to the right of the column (below it on a narrow
// screen). Leaving it, the map eases back to where it was. (Applied to the
// camera's pan each frame: loop.)
const DRIFT = { x: 40, y: 18, speed: [0.045, 0.031], ease: 1.6 };
const drift = { t: 0, x: 0, y: 0 };
const menuAim = () => {
  if (!atMenu) return [0, 0];
  const wide = innerWidth > 640;
  return [
    (wide ? innerWidth * 0.16 : 0) + Math.sin(drift.t * DRIFT.speed[0]) * DRIFT.x,
    (wide ? 0 : -innerHeight * 0.14) + Math.sin(drift.t * DRIFT.speed[1]) * DRIFT.y,
  ];
};
function driftFrame(dt, jump = false) {
  if (atMenu) drift.t += dt;
  const [ax, ay] = menuAim();
  const k = jump ? 1 : Math.min(1, dt * DRIFT.ease);
  const nx = drift.x + (ax - drift.x) * k, ny = drift.y + (ay - drift.y) * k;
  if (Math.abs(nx - drift.x) + Math.abs(ny - drift.y) < 0.01) return;
  camera.panX += nx - drift.x;
  camera.panY += ny - drift.y;
  drift.x = nx;
  drift.y = ny;
}
driftFrame(0, true); // (the map already where the menu wants it, under the cover)
UNLOCKS.onChange(followUnlocks); // (once the panels it closes exist)
if (oldSave) {
  const at = uiRoot.querySelector('.controls').getBoundingClientRect();
  popup.show(innerWidth, at.bottom, t('import.older'), [
    { label: t('control.newMap'), action: () => newMapMenu.toggle() },
  ]);
}
followUnlocks();
// pen-drawn frames on every UI box, to match the sketched map
// (the corner menu has none: words on the paper)
sketchFrames(uiRoot, '.hud', HANDS.steady);
sketchFrames(uiRoot, '.controls, .bm-panel, .bm-dock, .bm-rail-box, .color-panel, .panel, .newmap-confirm, .story-cap');
sketchFrames(uiRoot, '.popup', HANDS.loose);
// what a control is doing drawn on it in the pen: pressed, in keyboard focus
penMarks(uiRoot);
penMarks(document.getElementById('intro'));

// Terrain contour lines: off unless switched on with the Terrain button beside
// Erase (tools/terrain.js), then on until switched off, whatever is in hand
// (remembered in this browser); shown anyway while building, once Terrain is
// unlocked.
contours.start();
// The dots around the pointer (OverlayKit.nearDots): only while building,
// Select and Photo show the bare map; only those the tool can use (with a
// structure in hand, those the type it's on could have).
let dots = null;
tools.onChange((tool) => {
  dots = tool.id === 'inspect' || tool.id === 'photo' ? null
    : { fine: !!tool.fineGrid, building: tool.id.startsWith('build:') ? tool : null, roads: ['road', 'lane', 'street'].includes(tool.id) };
  contours.lend(!!dots && tool.id !== 'bulldoze' && UNLOCKS.allowsControl('terrain'));
});
// Ways and buildings are placed freely (README, Free placement):
// the dots are shown only for what still stands on them – stations, whose
// track runs on the dots.
const dotsShown = () => !!dots?.building && !!STRUCTURE_TYPES[dots.building.type]?.canPlace;
// A building taken in hand: the view steps a little closer, and back when
// it's put down (CONFIG.camera.build); from one building to another it stays.
let holding = false;
tools.onChange((tool) => {
  const now = tool.id.startsWith('build:');
  if (now !== holding) camera.zoomBy(now ? CONFIG.camera.build : 1 / CONFIG.camera.build);
  holding = now;
});
tools.use('inspect');

// ---------- input ----------

// Right-click with nothing in hand picks up what's under the pointer (a
// building of the same kind and size, turned the same way, or the road,
// railway or footpath) to build more of it; right-click again puts it down.
// Not what can't be built now: locked, or none left of what the story allows.
const buildToolFor = (type) => tools.registry.get(`build:${type}`);
function pickUp() {
  const p = tools.point;
  const node = tools.hoverNode;
  if (!p || node < 0) return;
  const s = world.structureAtPoint(...p);
  let tool = null, params = {};
  if (s) [tool, params] = [buildToolFor(s.type), { type: s.type, rotation: s.rotation, turn: s.data?.turn ?? 0, kind: kindShown(STRUCTURE_TYPES[s.type], s) }];
  else if (world.paths.hasNode(world.networks.path.nodeAt(...p))) tool = tools.registry.get('path');
  else if (world.rails.hasNode(world.networks.rail.nodeAt(...p))) tool = tools.registry.get('rail');
  else if (world.fences.hasNode(world.networks.fence.nodeAt(...p))) tool = tools.registry.get('fence');
  else if (fieldsOf(world).at(...p) >= 0) tool = tools.registry.get(fieldsOf(world).list[fieldsOf(world).at(...p)].crop); // (in a field: its crop's tool)
  else if (world.hasRoad(node)) tool = tools.registry.get(world.laneOnly(node) ? 'lane' : [...world.roads.neighbors(node)].some((m) => world.hasSidewalk(node, m)) ? 'street' : 'road');
  if (!tool || !UNLOCKS.allowsTool(tool)) return;
  if (s && (!UNLOCKS.allows(s.type) || UNLOCKS.left(s.type) === 0)) return;
  tools.use(tool.id, params);
}

// Take back the last change, or put it back (⌘Z, ⇧⌘Z and the dock's Zpět
// and Znovu all come here). A step that can't be done, because something
// now stands in the way, says why in a small menu beside the dock, as the
// import's failure does.
function takeBack(which) {
  if (chronicleBook.open) return;
  popup.hide(); // (its building may be gone)
  if (!world.history[which === 'undo' ? 'canUndo' : 'canRedo']) return;
  const result = world.history[which]();
  if (result.ok) return;
  const dock = uiRoot.querySelector('.bm-dock').getBoundingClientRect();
  popup.show(innerWidth / 2, innerHeight, t(`${which}.refused`), [{ label: reasonText(result.reason), info: true }], null, dock.width ? dock : null);
}

// (with a photo's print out, the map takes no clicks: the photographer
// stays where they stood and looks where they looked, until it's put away)
const inputEl = document.getElementById('input');
attachInput(inputEl, {
  camera,
  onPointer: (x, y) => { if (!photoPrint.open) tools.pointer(x, y); },
  // (a line of talk waiting, nothing in hand: a click anywhere on the map
  // goes on, as one on the bubble would, and opens or builds nothing)
  onClick: (e) => {
    if (photoPrint.open) return;
    if (dialogue.waits() && tools.active?.id === tools.defaultId) return dialogue.next();
    tools.click(e);
  },
  onCancel: () => {
    if (photoPrint.open) return photoPrint.hide();
    if (popup.open) return popup.hide();
    if (tools.active?.id === tools.defaultId) return pickUp();
    tools.cancel();
  },
  // middle click: a building in hand gets another look (as Space), anything
  // else works like Tab (flip a line's bend…)
  onMiddle: () => {
    if (photoPrint.open) return;
    tools.key({ key: tools.active?.def ? ' ' : 'Tab', code: '', preventDefault() {} });
  },
  onWheel: (e) => !photoPrint.open && tools.wheel(e),
  // a way tool in hand: dragging draws the way (tools/network.js)
  sketch: {
    wants: () => !photoPrint.open && !!tools.active?.sketch,
    down: (x, y) => {
      if (!tools.active?.sketch?.down) return false;
      tools.pointer(x, y);
      tools.active.sketch.down(x, y);
      return true;
    },
    start: (x, y) => { tools.active?.sketch?.start(x, y); tools.pointer(x, y); },
    move: (x, y) => { tools.active?.sketch?.move(x, y); tools.pointer(x, y); },
    end: () => { tools.active?.sketch?.end(); tools.resnap(); },
    cancel: () => tools.active?.sketch?.cancel(),
  },
});

window.addEventListener('keydown', (e) => {
  // the key above Tab (without ?dev held): the game's console (dev/console.js)
  if (!e.target.closest?.('input, textarea') && devConsole.key(e)) return;
  // the stand's own keys, which a visitor won't hit by chance (by place:
  // the same on any layout): Ctrl+Alt+R the showcase from its start,
  // Ctrl+Alt+S out of it to the main menu, for the free game
  if (e.ctrlKey && e.altKey && !e.metaKey && (e.code === 'KeyR' || (e.code === 'KeyS' && showcase.on))) {
    e.preventDefault();
    if (e.code === 'KeyR') playShowcase({ stand: true });
    else leaveForSandbox();
    return;
  }
  // the main menu up: its keys only (the New map dialog keeps its own)
  if (atMenu) {
    if (opening) return;
    if (e.key === 'Escape' && popup.open) popup.hide();
    else mainMenu.key(e);
    return;
  }
  // ⌘Z / Ctrl+Z takes back the last change to the town, ⇧⌘Z / Ctrl+Y puts
  // it back (core/history.js); in a text field, the field's own
  if ((e.metaKey || e.ctrlKey) && !e.altKey && /^[zy]$/i.test(e.key) && !e.target.closest?.('input, textarea')) {
    e.preventDefault();
    if (chronicleBook.open) return;
    takeBack(e.shiftKey || e.key.toLowerCase() === 'y' ? 'redo' : 'undo');
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // the open book takes the keys (and nothing reaches the map behind it)
  if (chronicleBook.open) {
    if (chronicleBook.key(e)) e.preventDefault();
    return;
  }
  if (dialogue.key(e)) {
    e.preventDefault();
    return;
  }
  // a photo's print out: Esc puts it away, the other keys wait
  if (photoPrint.open) {
    if (e.key === 'Escape') photoPrint.hide();
    return;
  }
  if (e.key === 'Escape') {
    if (popup.open) popup.hide();
    // nothing in hand: Esc folds the open Build menu away – and no further:
    // pressed once too often it isn't to leave the town (the Menu's Hlavní
    // menu does that)
    else if (tools.active?.id === tools.defaultId) { if (!hud.buildMenu.folded) hud.buildMenu.fold(true); }
    else tools.cancel();
    return;
  }
  if (tools.key(e)) {
    e.preventDefault();
    return;
  }
  // by place on the keyboard (ui/keys.js): the number row opens a Build
  // menu group, the letter rows pick a tool in it; a few keys of their own
  const k = keyOf(e);
  if (k === ' ') e.preventDefault(); // (Space: another look, while building; not a page scroll)
  // with ?dev, \ the page of every drawing (still unless unlocked)
  if (k === '\\') {
    if (dev && UNLOCKS.allowsControl('assets')) actions.assets();
    return;
  }
  if (k === 'backspace') e.preventDefault(); // (Erase: not the browser's Back)
  const tool = tools.list().find((t) => t.hotkey === k);
  if (tool) {
    popup.hide();
    tools.use(tool.id);
  } else if (hud.buildMenu.key(k)) {
    popup.hide();
  }
});

// ---------- opening ----------

// The cover in index.html shows the town's name, underlined by a pen
// stroke as it appears, while everything loads. A new town (or a first
// visit) has no name to show yet: the game's own name comes first, and
// gives way to the town's once it's made. Once the story and what's
// unlocked are read (so the Build menu and the buttons are right from the
// first look), the map has been drawn and the underline is done, the name
// fades, a hole opens from the middle to show the map – the nearest
// buildings sketched in by the pen as the edge reaches them – and the
// panels come in.
const INTRO = {
  underline: 950, // ms from the name appearing to its underline done (.intro-pen in styles.css), and a breath
  title: 1700, // a new town: ms the game's name shows before the town's takes over…
  swap: 420,   // …and for it to fade out (.intro-card in styles.css) first;
  named: 1500, // then the new town's name shows this long before the map opens (it's new: time to read it)
  delay: 180,  // ms before the hole starts opening (the name fades meanwhile)
  open: 1300,  // ms for the hole to open (as .intro.opening in styles.css)
  panels: 650, // ms after it starts that the panels come in
  picked: 350, // ms the language picked on the cover shows ticked before the map opens
};
let opening = true;
async function openIntro() {
  await Promise.all([story.load(), kecy.load()]);
  fileScheme();
  const intro = document.getElementById('intro');
  const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // the map drawn with what's unlocked, and the name in its font
  await frames();
  // this tab's game loaded again (the browser let it go, see keepSaved):
  // no name and no pen, just the paper lifted off the map as it was
  if (resumed || backToSettings) {
    document.body.classList.remove('loading');
    // (another language picked in the main menu's Settings: back there)
    if (backToSettings && atMenu) {
      mainMenu.show();
      mainMenu.openSettings();
    }
    intro?.classList.add('lifted');
    setTimeout(() => {
      intro?.remove();
      opening = false;
    }, 300);
    return;
  }
  const card = intro?.querySelector('.intro-card');
  const name = intro?.querySelector('.intro-name');
  const show = () => {
    card?.classList.remove('out');
    card?.classList.add('shown'); // (its underline starts again with it)
    window.introShownAt = performance.now();
  };
  if (card && !card.classList.contains('shown')) show();
  if (window.introTitle && name && !toMenu) {
    // the game's name a while, then the new town's in its place
    await wait(Math.max(0, window.introShownAt + INTRO.title - performance.now()));
    card.classList.replace('shown', 'out');
    await wait(INTRO.swap);
    name.textContent = world.name;
    show();
  } else if (name && !toMenu && name.textContent !== world.name) {
    name.textContent = world.name;
  }
  await wait(Math.max(0, window.introShownAt + (window.introTitle && !toMenu ? INTRO.named : INTRO.underline) - performance.now()));
  // never picked a language: asked here, under the name, before the map
  // opens (the guess it's loaded in, from the browser, comes ticked)
  if (card && needsLanguage()) {
    const code = await askLanguage(card);
    if (code !== language()) return switchLanguage(code, { cover: true });
    saveLanguage(code);
    const url = new URL(location.href);
    if (url.searchParams.has('ask-language')) {
      url.searchParams.delete('ask-language');
      history.replaceState(null, '', url);
    }
    await wait(INTRO.picked);
  }
  // the pen gets the middle ready under the cover (each drawing hidden
  // until its turn), a couple of frames before the hole opens on it
  const start = performance.now() + 50;
  const reach = Math.hypot(innerWidth, innerHeight) * 1.5 / 2;
  renderer.sketchIntro((px) => start - performance.now() + INTRO.delay + INTRO.open * Math.sqrt(Math.min(1, px / reach)) * 0.85);
  await frames();
  intro?.classList.add('opening');
  setTimeout(() => {
    document.body.classList.remove('loading');
    // the main menu, or (a new map, a reload from inside the game) the panels
    if (atMenu) mainMenu.show();
    else showPanels();
  }, INTRO.panels);
  setTimeout(() => {
    intro?.remove();
    opening = false;
  }, INTRO.delay + INTRO.open + 100);
}
openIntro();

// ---------- loop ----------

let last = performance.now();
let reported = false;
function loop(now) {
  // schedule the next frame first, so one failing frame can't stop the game
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // the New map dialog: the town stands still behind it (nobody's watching,
  // and a still picture is cheap to blur), and carries on when it closes
  if (newMapMenu.open) return;
  // …and while a photo's print is out: the town as it was when it was
  // taken, so the print is drawn in (and kept for the chronicle) without
  // the map being drawn again under it every frame – on a slow machine that
  // took most of each frame, and the drawing-in stuttered
  if (photoPrint.open) return;
  try {
    const simDt = clock.step(dt);
    world.time = clock.elapsed;
    weather.update();
    agents.update(simDt);
    // (at the main menu the town is looked at, not played: nothing is built
    // and nothing burns, while its people go about as ever)
    if (!atMenu) fires.update(simDt);
    trains.update(simDt);
    boats.update(simDt);
    deer.update(simDt);
    livestock.update(simDt);
    // (as many seen as heard: the weather's birds by the hour, audio/birds.js)
    birds.update(simDt, weather.sky().birds * birdsAt(DAY.held ?? hourAt(world.time)));
    if (!atMenu) growth.update(simDt);
    camera.coast(dt); // (a turn let go: in real time, whatever the clock)
    camera.fly(); // (a glide: camera.flyTo)
    driftFrame(dt); // (the main menu's drift)
    // the building under the pointer, with nothing in hand
    const hovered = tools.active?.id === 'inspect' && !popup.open && !photoPrint.open && tools.point
      ? world.structureAtPoint(...tools.point) : null;
    // a line waiting (clicked anywhere to go on), or a house with dots over it: the hand
    inputEl.classList.toggle('talk-here', dialogue.waits() && tools.active?.id === tools.defaultId || !!hovered && (kecy.listens(hovered) || dialogue.talkingAt(hovered)));
    renderer.frame((overlayKit.showRoom ? overlayKit.room() : '') + (dotsShown() ? overlayKit.nearDots(tools.point, { ...dots, building: dots.building?.type }) : '') + tools.overlay(overlayKit) + annotations.overlay(overlayKit, popup.open || photoPrint.open ? null : tools.point, tools.active?.id));
    const sky = weather.sky();
    // (none at night: they fade away)
    cloudShadows.frame(simDt, camera, renderer.dark ? 0 : sky.cover);
    cloudsAbove.frame(dt, camera, renderer.dark ? 0 : sky.cover, renderer.strokeK, renderer.dark ? 0 : sky.rain);
    rain.frame(simDt, camera, sky.rain);
    paper.frame(camera);
    ambience.frame(dt, sky, DAY.held ?? hourAt(world.time)); // (the birds keep the hour too)
    showSun(sky);
    glideDay(dt); // (the story's `hour`)
    renderer.setSun(sunAt(world.time) ?? (DAY.held != null ? stepAt(DAY.held) : null)); // (the sun steps through the day, shadows.js DAY; or stays at an hour held)
    renderer.setMist(mistRisen(world.weather, world.time, CONFIG.weather.mist));
    // the wind eases to the weather's (already gradual, but cmd.weather()
    // may jump it)
    wind += (sky.wind - wind) * Math.min(1, simDt / 4);
    renderer.swayTrees(world.time, wind);
    renderer.smokeFrame(world.time, { wind, rain: sky.rain, mist: renderer.mistRisen });
    renderer.fireFrame(world.time, { wind, rain: sky.rain });
    dreams?.update(dt, simDt); // (a dream's or an omen's, sim/dreams.js)
    hud.update();
    tips.frame();
    chronicle.update(dt);
    if (!opening && !atMenu) story.update(dt); // (the story waits for the map to be drawn, and for the player)
    if (!opening && !atMenu) kecy.update(dt);
    // while the story talks the Build menu is put away, so all there is is
    // the talk; it's back when the talk is over – the sign to build again
    if (story.telling !== storyShown) {
      storyShown = story.telling;
      reveal(hud.buildMenu.el, !storyShown, { from: [16, 0] });
    }
    dialogue.frame();
    kecy.frame();
  } catch (err) {
    if (!reported) console.error('Frame failed:', err);
    reported = true;
  }
}
// dreams and omens (sim/dreams.js), for the story's uncanny turns
const dreams = new Dreams({ world, renderer, deer, birds, cars: agents.cars, ambience });
requestAnimationFrame(loop);

// Handy for debugging, with ?dev from the browser's console: cmd.help() (src/dev/commands.js).
const cmd = createCommands({ world, config: CONFIG, collisions: (on = !overlayKit.showRoom) => { overlayKit.showRoom = !!on; renderer.invalidate(); return overlayKit.showRoom; }, clock, weather, agents, fires, trains, boats, deer, livestock, birds, dreams, growth, story, kecy, annotations, renderer, ambience, unlocks: UNLOCKS, tools, devmode: () => setDev(!dev), menu: () => { const ok = backToMenu({ always: true }) !== false; if (ok) devConsole.toggle(false); return ok; } });
// …and typed in the game's own console, the key above Tab, without ?dev held (dev/console.js)
const devConsole = new DevConsole(uiRoot, cmd, { hold: () => !dev });
// TEMPORARY: the time and the fires from two drawings beside the chronicle
// (the fires act on the building whose card was opened last)
let devMenus = null;
ctx.onPick = (s) => devMenus?.pick(s);
function showDev() {
  if (dev) {
    window.cmd = cmd;
    devMenus ??= new DevMenus(uiRoot, { world, cmd, popup });
  } else {
    delete window.cmd;
    devMenus?.remove();
    devMenus = null;
    if (assetsPage.open) assetsPage.toggle(false);
  }
}
// On or off without loading again; the address keeps it for the next load.
function setDev(on) {
  dev = on;
  const url = new URL(location.href);
  if (on) url.searchParams.set('dev', '');
  else for (const name of ['dev', 'testing']) url.searchParams.delete(name);
  history.replaceState(null, '', url);
  showDev();
  return dev;
}
showDev();
// a house being talked in: clicking it goes on a line (src/story/kecy.js;
// the story's talks too, its sheet over the house, ui/bubbles.js)
ctx.onBuilding = (s) => kecy.click(s) || dialogue.click(s);
