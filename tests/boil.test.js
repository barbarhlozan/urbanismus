// Every walker can be boiled (agentCanvas.js boiled): its paths in points
// the boil can move. One it can't read would leave the whole figure unseen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walkerSVG, PEOPLE } from '../src/render/people.js';
import { shapesOf, boiled } from '../src/render/agentCanvas.js';

test('every walker boils into a figure that can be drawn', () => {
  for (let v = 0; v < PEOPLE.bodies; v++) {
    for (const rain of [false, true]) {
      const shapes = shapesOf(walkerSVG(v, rain));
      for (let hand = 0; hand < 4; hand++) {
        for (const s of boiled(shapes, hand)) assert.ok(!s.d.includes('NaN'), `walker ${v}${rain ? ' (umbrella)' : ''}, hand ${hand}: ${s.d.slice(0, 40)}`);
      }
    }
  }
});
