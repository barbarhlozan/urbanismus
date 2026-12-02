// The sound through the day (audio/birds.js, audio/night.js): the morning,
// the forest and the night each have their hours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { birdsAt, morningAt } from '../src/audio/birds.js';
import { nightAt } from '../src/audio/night.js';

test('the morning gives way to the forest by noon', () => {
  assert.equal(morningAt(6.5), 1);
  assert.equal(morningAt(10.5), 0.5);
  assert.equal(morningAt(15), 0);
});

test('the night is heard when the birds are not, and never in the day', () => {
  for (const h of [23, 0, 2]) assert.ok(nightAt(h) === 1 && birdsAt(h) === 0);
  for (const h of [6, 12, 18]) assert.ok(nightAt(h) === 0 && birdsAt(h) > 0);
  // no gap of quiet between them
  for (let h = 0; h < 24; h += 0.05) assert.ok(nightAt(h) + birdsAt(h) > 0.3, `quiet at ${h}`);
});
