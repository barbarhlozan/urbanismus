// A building let go (render/decay.js, World.setDecay): its level is kept
// to 0–3, and what's broken at one level stays broken at the next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatWorld, road } from './helpers.js';
import { windowFate } from '../src/render/decay.js';

test('a house is let go and mended', () => {
  const w = flatWorld(20, 20);
  road(w, [1, 5], [18, 5]);
  const s = w.placeStructure('house', w.grid.index(6, 6));
  assert.ok(w.setDecay(s.id, 2));
  assert.equal(s.data.decay, 2);
  w.setDecay(s.id, 9);
  assert.equal(s.data.decay, 3);
  w.setDecay(s.id, 0);
  assert.equal(s.data.decay, undefined);
});

test('a window broken stays broken as the house goes on falling', () => {
  let broken = [0, 0, 0, 0];
  for (let i = 0; i < 200; i++) {
    const a = [i * 0.013, -0.2, 0.05], c = [i * 0.013 + 0.03, -0.2, 0.1];
    const fates = [0, 1, 2, 3].map((lv) => windowFate(777, lv, a, c));
    assert.equal(fates[0], null);
    for (let lv = 1; lv < 3; lv++) if (fates[lv]) assert.ok(fates[lv + 1], `window ${i} mended itself at level ${lv + 1}`);
    fates.forEach((f, lv) => (broken[lv] += !!f));
  }
  assert.ok(broken[1] < broken[2] && broken[2] < broken[3]);
});

test('the story lets a house go', async () => {
  const { parseStory } = await import('../src/story/script.js');
  const { Storyteller } = await import('../src/story/storyteller.js');
  const { Chronicle } = await import('../src/sim/chronicle.js');
  const { CONFIG } = await import('../src/config.js');
  assert.deepEqual(parseStory('::A::\npick farm = oldest house\ndecay farm 2\ndecay 4 0\n::').errors, []);
  assert.equal(parseStory('::A::\ndecay 4 7\n::').errors.length, 1);
  assert.equal(parseStory('::A::\ndecay nobody 2\n::').errors.length, 1); // (never picked)

  const w = flatWorld(20, 20);
  road(w, [1, 5], [18, 5]);
  const s = w.placeStructure('house', w.grid.index(6, 6));
  const script = 'if house >= 1 trigger A\n::A::\npick farm = oldest house\ndecay farm 3\n::';
  globalThis.fetch = async (url) => new Response(String(url).includes('unlocks') ? '' : script);
  const dialogue = { say: async () => {}, choose: async () => 0, close: () => {} };
  const story = new Storyteller({ world: w, dialogue, chronicle: new Chronicle(w, CONFIG), config: CONFIG });
  await story.load();
  story.update(CONFIG.story.check);
  for (let i = 0; i < 20 && story.telling; i++) await new Promise((r) => setTimeout(r, 0));
  assert.equal(s.data.decay, 3);
});

// The Kladivo (tools/hammer.js): each click one step worse, from the worst
// back to kept, and ⌘Z takes a blow back.
test('the hammer goes round the four levels', async () => {
  const { createHammerTool } = await import('../src/tools/hammer.js');
  const w = flatWorld(20, 20);
  road(w, [1, 5], [18, 5]);
  const s = w.placeStructure('house', w.grid.index(6, 6));
  const hammer = createHammerTool({ world: w });
  const [x, y] = w.centerOf(s);
  const levels = [];
  for (let i = 0; i < 5; i++) {
    hammer.snap(x, y);
    hammer.click();
    levels.push(s.data.decay ?? 0);
    await new Promise((r) => setTimeout(r)); // (each click a step of its own)
  }
  assert.deepEqual(levels, [1, 2, 3, 0, 1]);
  w.history.undo();
  assert.equal(s.data.decay ?? 0, 0);
});
