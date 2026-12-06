import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIGHTS, NIGHT, softLamp, softPane, softSpill } from '../src/render/lights.js';
import { lightOf } from '../src/render/shadows.js';

const px = 32;
const project = (x, y, z = 0) => [x * px, y * px - z * px]; // (flat will do)

test('a lamp lights the ground round its foot and glows at its head, brightest in the middle', () => {
  const [pool, head] = softLamp(3, 4, project, px);
  for (const [tris, x, y, r] of [[pool, 3 * px, 4 * px, NIGHT.pool * px], [head, 3 * px, (4 - LIGHTS.high) * px, NIGHT.head * px]]) {
    assert.equal(tris.length % 3, 0);
    for (const [a, b, s] of tris) assert.ok(Math.abs(Math.hypot(a - x, b - y) - (s ? 0 : r)) < 1e-6);
  }
});

test('a pane is bright all over, its glow going out past it; its light lies before the wall', () => {
  const tris = softPane([[0, 0], [10, 0], [10, 6], [0, 6]], 4);
  assert.equal(tris.length % 3, 0);
  for (const [x, y, s] of tris) {
    const inside = x > -1e-6 && x < 10 + 1e-6 && y > -1e-6 && y < 6 + 1e-6;
    assert.equal(s, inside ? 1 : 0);
    assert.ok(x > -4.1 && x < 14.1 && y > -4.1 && y < 10.1);
  }
  const spill = softSpill([[0, 0], [10, 0], [15, 8], [5, 12], [-5, 8]]);
  assert.ok(spill.some(([, y, s]) => y > 12 && s === 0) && spill.some(([x, y, s]) => x === 5 && y === 0 && s === 1));
});

test('the lamps are lit all night, at dusk and dawn, and not by day', () => {
  for (const h of [21, 23, 0, 2, 4]) assert.equal(lightOf(h).lamps, 1);
  for (const h of [6, 9, 12, 18, 19.5]) assert.equal(lightOf(h).lamps, 0);
  assert.ok(lightOf(20.3).lamps > 0 && lightOf(4.5).lamps > 0);
});

test('headlights throw a beam ahead, widening, a train\'s further', async () => {
  const { headBeam } = await import('../src/render/lights.js');
  const car = headBeam(0, 0, 1, 0, false, 3), train = headBeam(0, 0, 1, 0, true, 3);
  const xs = (p) => p.map(([x]) => x), ys = (p) => p.map(([, y]) => y);
  // ahead (+x), none behind
  assert.ok(Math.min(...xs(car)) >= -1e-9 && Math.max(...xs(car)) > LIGHTS.beam.reach * 0.9);
  // narrow at the lamps, wide at the far end
  const near = car.filter(([x]) => x < 0.01), far = car.filter(([x]) => x > LIGHTS.beam.reach * 0.6);
  const span = (p) => Math.max(...ys(p)) - Math.min(...ys(p));
  assert.ok(span(far) > span(near) * 3);
  assert.ok(Math.max(...xs(train)) > Math.max(...xs(car)) * 1.3);
  // the same vehicle, the same beam
  assert.deepEqual(headBeam(0, 0, 1, 0, false, 3), car);
});
