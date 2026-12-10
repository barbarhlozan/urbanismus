// The power line's poles (roads/power.js): where they stand along the line,
// and which get a strut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { powerLayout, POWER } from '../src/roads/power.js';
import { crossRule } from '../src/roads/rules.js';

// a world with just its ways: power edges a–b along `pts`, roads `roads`
function worldWith(lines, roads = []) {
  const edges = new Map();
  let id = 1;
  for (const [a, b, pts] of lines) edges.set(id, { id: id++, a, b, kind: 'power', pts });
  const near = (x, y, r) => roads.some(([px, py]) => Math.hypot(px - x, py - y) < r);
  return { ways: { version: 1, edges, edgeNear: (x, y, r) => (near(x, y, r) ? {} : null) } };
}

test('poles stand at the ends and evenly between, no further apart than the spacing', () => {
  const { poles, spans } = powerLayout(worldWith([[1, 2, [[0, 0], [4, 0]]]]));
  const xs = [...poles.values()].map((p) => p.x).sort((a, b) => a - b);
  assert.equal(xs[0], 0);
  assert.equal(xs.at(-1), 4);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] <= POWER.spacing + 1e-9);
  assert.equal(spans.size, poles.size - 1);
  // only the ends are strutted
  assert.deepEqual([...poles.values()].filter((p) => p.strut).map((p) => p.x).sort((a, b) => a - b), [0, 4]);
});

test('a line laid as many short edges is one run; a sharp bend gets one pole, strutted', () => {
  const steps = [[0, 0], [0.5, 0], [1, 0], [1.5, 0], [2, 0], [2, 0.5], [2, 1], [2, 1.5], [2, 2]];
  const lines = steps.slice(1).map((p, i) => [i + 1, i + 2, [steps[i], p]]);
  const { poles } = powerLayout(worldWith(lines));
  // the ends, the bend and one in the middle of each leg
  assert.equal(poles.size, 5);
  const bend = [...poles.values()].find((p) => p.x === 2 && p.y === 0);
  assert.ok(bend?.strut, 'the bend has its pole and strut');
  // the strut leans in from the inside of the bend
  assert.ok(bend.strut[0] < 0 && bend.strut[1] > 0);
});

test('a pole steps off a road the line crosses; the wires pass over it', () => {
  const { poles } = powerLayout(worldWith([[1, 2, [[0, 0], [3, 0]]]], [[1.5, 0]]));
  for (const p of poles.values()) assert.ok(Math.hypot(p.x - 1.5, p.y) >= POWER.road);
  assert.equal(crossRule('power', 'road'), 'gap');
});

test('an end at the land\'s edge has no strut: the wires run on off the map', () => {
  const world = worldWith([[1, 2, [[1, 2], [4, 2]]]]);
  // the land: x up to 4 (its edge there, off it towards +x)
  world.land = { depth: (x) => 4 - x, outward: () => [1, 0] };
  const { poles, spans } = powerLayout(world);
  const edge = [...poles.values()].find((p) => p.x === 4);
  assert.equal(edge.strut, null);
  const off = [...spans.values()].filter((s) => s.out);
  assert.equal(off.length, 1);
  assert.deepEqual(off[0].out.map((v) => v + 0), [1, 0]);
  // the end inside the land keeps its strut
  assert.ok([...poles.values()].find((p) => p.x === 1).strut);
});

test('over water no pole stands in it: the wires span it bank to bank', () => {
  // a river from x 1.2 to x 3.8, the line straight across it
  const world = worldWith([[1, 2, [[0, 0], [5, 0]]]]);
  world.waterDepth = (x) => (x > 1.2 && x < 3.8 ? 0.1 : -1);
  const { poles, spans } = powerLayout(world);
  const xs = [...poles.values()].map((p) => p.x).sort((a, b) => a - b);
  assert.ok(xs.every((x) => x <= 1.2 - POWER.bank || x >= 3.8 + POWER.bank), `no pole in the water: ${xs}`);
  assert.equal(xs[0], 0);
  assert.equal(xs.at(-1), 5);
  assert.equal(spans.size, poles.size - 1, 'one line, unbroken');
});
