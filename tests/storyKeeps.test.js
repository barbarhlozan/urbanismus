import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyKeeps } from '../src/tools/erase.js';

// The eraser leaves what the story named: someone's home, a place it picked.
test('the story keeps its homes and picks', () => {
  const world = { story: { homes: [{ name: 'jirina', no: 1 }, { name: 'milada', no: null }], places: { statek: 4, louka: 0 } } };
  assert.equal(storyKeeps(world, { no: 1 }), true);
  assert.equal(storyKeeps(world, { no: 4 }), true);
  assert.equal(storyKeeps(world, { no: 2 }), false);
  assert.equal(storyKeeps(world, { no: null }), false);
  assert.equal(storyKeeps({}, { no: 1 }), false);
});
