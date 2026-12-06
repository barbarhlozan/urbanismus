// The showcase (docs/showcase-plan.md): a short game for a laptop at a
// stand, with a start and an end. Someone sits down and builds what the
// story opens, a cottage, then a field…, and the next visitor starts it
// again from the beginning.
//
// It is told from its own files, in story/showcase/ (unlocks.txt,
// story.txt, kecy.md, as story/README.md describes them), and it keeps a
// save of its own, so the player's own town is never touched. It always
// starts on the same map: story/showcase/map.json, laid out by
// tools/showcase-map.mjs (a town exported from the game would do too);
// without one, a map rolled from SHOWCASE.seed.
//
// Played two ways. From the main menu's Hrát it's a game like any other:
// the Menu leads back to the main menu, and Pokračovat there goes on where
// it was left. With ?showcase in the address it's the stand: no way out but
// Ctrl+Alt+S (main.js; Ctrl+Alt+R starts it again), and left alone it starts
// again by itself. This tab then stays in it: a reload (the GL loss in
// main.js, the browser letting the tab go) comes back where the game was, and only starting it
// again (startShowcase) goes back to the beginning.

import { CONFIG } from '../config.js';

export const SHOWCASE = {
  dir: 'story/showcase/',
  storageKey: 'urbanismus.showcase.v1',
  seed: 1848,          // the map rolled when story/showcase/map.json isn't there
  name: 'Bozděchov',   // the village's name, whatever map it starts on
  idle: 120,           // seconds nobody touches it before it starts again (once the story has begun)
  endFor: 45,          // seconds the closing sheet stays before it starts again
};

// sessionStorage: 'new' – start from the beginning on this load; 'on' –
// this tab plays the showcase
const KEY = 'urbanismus.showcase';
const read = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
const write = (v) => { try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ } };

// Is this load the showcase, and is it to start from the beginning? Asked
// once, before the town is loaded: it points the story, the kecy and the
// save at the showcase's own.
export function showcaseMode(asked) {
  let state = read();
  if (asked && !state) state = 'new'; // (?showcase, first time in this tab)
  if (!state) return { on: false, fresh: false, stand: false };
  const fresh = state === 'new';
  if (fresh) {
    try { localStorage.removeItem(SHOWCASE.storageKey); } catch { /* storage unavailable */ }
  }
  write('on');
  CONFIG.story.file = `${SHOWCASE.dir}story.txt`;
  CONFIG.story.unlocks = `${SHOWCASE.dir}unlocks.txt`;
  CONFIG.kecy.file = `${SHOWCASE.dir}kecy.md`;
  CONFIG.storageKey = SHOWCASE.storageKey;
  CONFIG.seed = SHOWCASE.seed;
  CONFIG.townName = SHOWCASE.name;
  return { on: true, fresh, stand: asked };
}

// The map it starts on (story/showcase/map.json, as an exported town), or
// null when there is none.
export async function showcaseMap() {
  try {
    const res = await fetch(`${SHOWCASE.dir}map.json`, { cache: 'no-cache' });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

// From the beginning, on the next load (the main menu's Hrát, the end
// of the showcase, a stand left alone).
export function startShowcase() {
  write('new');
}

// Where it was left, on the next load (the main menu's Pokračovat).
export function continueShowcase() {
  write('on');
}

// Begun and not yet ended: the village's name, or null.
export function showcaseBegun() {
  try {
    const save = JSON.parse(localStorage.getItem(SHOWCASE.storageKey));
    if (!save || save.story?.ended != null) return null;
    return save.structures?.length || save.story?.seen?.length ? save.name : null;
  } catch {
    return null;
  }
}

// Out of it: the next load is the main menu, with the player's own town
// (the Menu's Hlavní menu, the stand's Ctrl+Alt+S, main.js).
export function leaveShowcase() {
  write(null);
}

// A stand left alone: `fn` once nobody has touched the game (pointer, key,
// wheel) for `seconds`; checked again every few seconds after that.
export function whenLeftAlone(seconds, fn) {
  let last = performance.now();
  const touched = () => { last = performance.now(); };
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(type, touched, { passive: true, capture: true });
  setInterval(() => {
    if (performance.now() - last >= seconds * 1000) {
      last = performance.now();
      fn();
    }
  }, 5000);
}
