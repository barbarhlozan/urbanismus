// The showcase (docs/showcase-plan.md): a short game for a laptop at a
// stand, with a start and an end. Someone sits down and builds what the
// story opens, a cottage, then a field…, and the next visitor starts it
// again from the beginning.
//
// It is told from its own files, in story/showcase/ (unlocks.txt,
// story.txt, kecy.md, as story/README.md describes them), and it keeps a
// save of its own, so the player's own town is never touched. It always
// starts on the same map: story/showcase/map.json, a town exported from
// the game (Export) or the autosave copied out; without one, a map rolled
// from SHOWCASE.seed.
//
// Started by ?showcase in the address, or by Ukázka in the main menu. This
// tab then stays in it: a reload (the GL loss in main.js, the browser
// letting the tab go) comes back where the game was, and only starting it
// again (startShowcase) goes back to the beginning.

import { CONFIG } from '../config.js';

export const SHOWCASE = {
  dir: 'story/showcase/',
  storageKey: 'urbanismus.showcase.v1',
  seed: 1848,          // the map rolled when story/showcase/map.json isn't there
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
  if (!state) return { on: false, fresh: false };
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
  return { on: true, fresh };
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

// From the beginning, on the next load (the main menu's Ukázka; the end
// of the showcase and a stand left alone, later).
export function startShowcase() {
  write('new');
}

// Out of it: the next load is the player's own game again.
export function leaveShowcase() {
  write(null);
}
