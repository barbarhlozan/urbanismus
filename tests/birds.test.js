// Birds flying over (sim/birds.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { BirdSystem } from '../src/sim/birds.js';
import { flatWorld } from './helpers.js';

const quiet = { birds: { ...CONFIG.birds, interval: [1e9, 1e9], first: 1e9 } };

test('birds set off from beyond the map, cross it and are gone', () => {
  const world = flatWorld(24, 16);
  const birds = new BirdSystem(world, quiet);
  const made = birds.launch();
  assert.ok(made.length >= CONFIG.birds.group[0] && made.length <= CONFIG.birds.group[1]);
  const { cx, cy, r } = birds.bounds();
  for (const b of made) assert.ok(Math.hypot(b.x - cx, b.y - cy) > r - CONFIG.birds.gap * 6);
  assert.equal(birds.visible().length, 0); // (still out past the edge)
  let over = false;
  for (let t = 0; t < 120 && birds.count; t += 0.25) {
    birds.update(0.25);
    if (birds.visible().some((b) => b.k === 1)) over = true;
  }
  assert.ok(over, 'seen over the map');
  assert.equal(birds.count, 0, 'flown off');
});

test('each bird keeps its own position and velocity, and flies by them', () => {
  const birds = new BirdSystem(flatWorld(24, 16), quiet);
  const [b] = birds.launch();
  const { x, y } = b, speed = Math.hypot(b.vx, b.vy);
  assert.ok(speed > 0);
  birds.update(0.5);
  // (steered first – a wander, which turns it but keeps its pace – then moved by it)
  assert.ok(Math.abs(Math.hypot(b.vx, b.vy) - speed) < 1e-9);
  assert.ok(Math.abs(b.x - (x + b.vx * 0.5)) < 1e-9 && Math.abs(b.y - (y + b.vy * 0.5)) < 1e-9);
});

test('no birds come when there are none (night), more often the more there are', () => {
  const none = new BirdSystem(flatWorld(24, 16), CONFIG);
  for (let t = 0; t < 600; t += 1) none.update(1, 0);
  assert.equal(none.count + none.seq, 0);
  const few = new BirdSystem(flatWorld(24, 16), CONFIG), many = new BirdSystem(flatWorld(24, 16), CONFIG);
  for (let t = 0; t < 1200; t += 1) {
    few.update(1, 0.1);
    many.update(1, 1);
  }
  assert.ok(many.seq > few.seq);
});
