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
