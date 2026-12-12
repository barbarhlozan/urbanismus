// A building in hand (tools/build.js): a house comes a little askew, lines
// up with a road all the same, and glides where it jumps to instead of
// snapping there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatWorld, road } from './helpers.js';
import { STRUCTURE_TYPES } from '../structures/index.js';
import { createBuildTool } from '../src/tools/build.js';
import { ALIGN } from '../src/tools/align.js';

let now = 0;
Object.defineProperty(performance, 'now', { value: () => now, configurable: true });

// the tool held over a flat town with a road along y = 5; where its preview is drawn
function holding(type = 'house') {
  const w = flatWorld();
  road(w, [2, 5], [12, 5]);
  const camera = { facingViewer: () => 0, project: (x, y) => [x * 32, y * 16] };
  const tool = createBuildTool({ world: w, camera }, STRUCTURE_TYPES[type]);
  const drawn = [];
  const kit = { ghostAt: (d, x, y, angle) => (drawn.push({ x, y, angle }), ''), crossAt: () => '', noteAt: () => '', steepAt: () => '', blockedAt: () => '', sketchPath: () => '' };
  const at = (x, y) => {
    tool.overlay(kit, tool.snap(x, y));
    return drawn.at(-1);
  };
  return { w, tool, at };
}

test('askew only away from a road', () => {
  const w = flatWorld();
  road(w, [2, 5], [12, 5]);
  assert.ok(Math.abs(w.freePlacement('house', 6, 9, { lean: 0.1 }).angle - 0.1) < 1e-9);
  const by = w.freePlacement('house', 6.3, 5.5, { seed: 1, lean: 0.1 });
  assert.equal(by.angle, w.freePlacement('house', 6.3, 5.5, { seed: 1 }).angle);
});

test('a house taken in hand comes a little askew', () => {
  const random = Math.random;
  Math.random = () => 0.9;
  try {
    const { tool, at } = holding();
    tool.enter({});
    const a = at(6, 9).angle;
    assert.ok(Math.abs(a) > 0.05 && Math.abs(a) < 0.2, String(a));
  } finally {
    Math.random = random;
  }
});

test('it turns to face the road over a moment, not at once', () => {
  ALIGN.set(true); // (the player's setting; off to begin with)
  const random = Math.random;
  Math.random = () => 0.9;
  const { w, tool, at } = holding();
  tool.enter({});
  Math.random = random;
  now = 1000;
  const off = at(6.3, 5.7).angle; // askew, the road just out of reach
  assert.ok(off > 0.1);
  now += 16;
  const target = w.freePlacement('house', 6.3, 5.62, { seed: 1 });
  assert.ok(target.road && Math.abs(target.angle) < 1e-9);
  const first = at(6.3, 5.62);
  assert.ok(first.angle > off * 0.5, String(first.angle)); // set off, not there
  now += 400;
  const later = at(6.3, 5.62);
  assert.ok(Math.abs(later.angle) < 1e-3, String(later.angle));
  // following the pointer along the road it keeps up with it
  now += 16;
  assert.ok(Math.abs(at(6.5, 5.62).x - 6.5) < 1e-3);
});

test('a jump the pointer did not make is glided', () => {
  ALIGN.set(true);
  const { w, tool, at } = holding();
  tool.enter({});
  now = 5000;
  at(6.3, 5.62);
  tool.key({ key: 'Tab' }); tool.key({ key: 'Tab' }); // turned away: it stands where pointed…
  now += 16;
  const turned = w.freePlacement('house', 6.3, 5.62, { seed: 1, twist: Math.PI / 6 });
  const first = at(6.3, 5.62);
  assert.ok(Math.abs(first.angle) < turned.angle * 0.9, String(first.angle));
  now += 400;
  assert.ok(Math.abs(at(6.3, 5.62).angle - turned.angle) < 1e-3);
});

test('a small thing stands where it is put by a road; a bus stop goes to it', () => {
  const world = flatWorld();
  road(world, [2, 10], [18, 10]);
  const bench = world.freePlacement('bench', 10.6, 9.6, {});
  assert.equal(bench.road, null);
  assert.deepEqual([bench.x, bench.y], [10.6, 9.6]);
  assert.ok(world.freePlacement('bus-stop', 10.6, 9.6, {}).road);
  // …and right up to a house beside the road
  const p = world.freePlacement('house', 10, 9.3, {});
  world.placeStructureAt('house', p.x, p.y, p.angle, { seed: 1 }); // (one with no court of its own on that side)
  assert.ok(world.freePlacement('bench', p.x + 0.46, p.y, {}).check.ok);
});

test('a footpath set off beside another stands on its own', () => {
  const world = flatWorld();
  assert.ok(world.layWay('path', [[4, 10], [14, 10]]).ok);
  assert.ok(world.layWay('path', [[9, 10.25], [9, 14]]).ok);
  assert.equal(world.ways.edges.size, 2); // (not joined: the first is whole)
});

test('with the setting off a house stands as pointed by a road; a bus stop still goes to it', () => {
  ALIGN.set(false);
  const world = flatWorld();
  road(world, [2, 10], [18, 10]);
  const house = world.freePlacement('house', 10, 9.4, { align: false });
  assert.equal(house.road, null);
  assert.deepEqual([house.x, house.y, house.angle], [10, 9.4, 0]);
  assert.ok(world.freePlacement('bus-stop', 10.5, 9.6, { align: false }).road);
});
