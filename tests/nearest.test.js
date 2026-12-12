// A way drawn that can't be laid quite as drawn is laid as near it as it
// can be (roads/nearest.js, tools/network.js): bends too tight for the
// kind are driven wider, a building in the way is gone round, and a stroke
// that runs into what it can't cross is laid up to there – something is
// always built, and the map says where and why it left the line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { flatWorld, river } from './helpers.js';
import { createNetworkTool } from '../src/tools/network.js';
import { followBends, departures, clearStretch } from '../src/roads/nearest.js';
import { curveThrough, tightestBend } from '../src/roads/curves.js';

const ZIGZAG = [[4, 10], [5, 12], [6, 10], [7, 12], [8, 10], [9, 12], [10, 10]];
const UTURN = [[8, 4], [8, 12], [9, 12], [9, 4]];

const drag = (tool, pts) => {
  tool.sketch.start(...pts[0]);
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    for (let k = 1; k <= 40; k++) tool.sketch.move(a[0] + ((b[0] - a[0]) * k) / 40, a[1] + ((b[1] - a[1]) * k) / 40);
  }
  tool.sketch.end();
};
const roadTool = (w, kind = 'road') => createNetworkTool({ world: w, config: {} }, { kind });
const edges = (w) => [...w.ways.edges.values()];
const far = (line, from) => Math.max(...line.map(([x, y]) => Math.min(...from.map(([px, py]) => Math.hypot(px - x, py - y)))));
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

test('driven no tighter than the radius, from end to end', () => {
  for (const pts of [ZIGZAG, UTURN]) {
    const drawn = curveThrough(pts, 0.1);
    for (const r of [1, 0.3]) {
      const line = followBends(drawn, r);
      assert.ok(line, 'a line');
      assert.ok(tightestBend(line) > r * 0.95, `bends no tighter than ${r}: ${tightestBend(line)}`);
      assert.ok(dist(line[0], pts[0]) < 1e-6 && dist(line.at(-1), pts.at(-1)) < 1e-6, 'from the first point to the last');
      assert.ok(far(line, drawn) < 1.6, `near the drawn line: ${far(line, drawn)}`);
    }
  }
});

test('a U-turn too narrow for the road swings out wider', () => {
  const line = followBends(curveThrough(UTURN, 0.1), 1);
  const wide = Math.max(...line.map(([x]) => x)) - Math.min(...line.map(([x]) => x));
  assert.ok(wide >= 1.9, `as wide as the turn needs: ${wide}`);
});

test('departures: where the laid line leaves the drawn one, the furthest first', () => {
  const drawn = [[0, 0], [1, 0], [2, 0.5], [3, 0], [4, 0], [5, 1], [6, 0]];
  const laid = [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0]];
  assert.deepEqual(departures(drawn, laid, 0.3), [[5, 0], [2, 0]]);
  assert.deepEqual(departures(laid, laid, 0.3), []);
});

test('clearStretch: up to the first place it cannot go, else the longest clear stretch', () => {
  const line = Array.from({ length: 101 }, (_, i) => [i / 10, 0]);
  assert.deepEqual(clearStretch(line, [[6, 0]], { margin: 0.5 }), { from: 0, to: 5.5 });
  const late = clearStretch(line, [[0.3, 0], [2, 0]], { margin: 0.5 });
  assert.deepEqual([late.from, late.to], [2.5, 10]);
  assert.equal(clearStretch(line, [[5, 0]], { margin: 6 }), null);
});

// (a footpath turns tighter: its shapes a third the size)
const third = (pts) => pts.map(([x, y]) => [4 + (x - 4) / 3, 4 + (y - 4) / 3]);
for (const kind of ['road', 'path']) {
  for (const [name, shape] of [['zigzag', ZIGZAG], ['U-turn', UTURN]]) {
    const pts = kind === 'path' ? third(shape) : shape;
    test(`a ${kind} drawn in a tight ${name} is laid, as near as it turns`, () => {
      const w = flatWorld();
      drag(roadTool(w, kind), pts);
      const [e, ...more] = edges(w);
      assert.ok(e, 'laid');
      assert.equal(more.length, 0);
      const ends = [e.pts[0], e.pts.at(-1)];
      assert.ok(ends.some((p) => dist(p, pts[0]) < 0.05) && ends.some((p) => dist(p, pts.at(-1)) < 0.05), 'from where it was drawn to where it ended');
      assert.ok(far(e.pts, curveThrough(pts, 0.1)) < (kind === 'path' ? 0.6 : 1.6));
    });
  }
}

test('a road drawn through a house goes round it', () => {
  const w = flatWorld();
  assert.ok(w.placeStructureAt('house', 10, 6, 0, { seed: 1 }));
  drag(roadTool(w), [[4, 6], [16, 6]]);
  const [e] = edges(w);
  assert.ok(e, 'laid');
  assert.equal(w.buildingsOnLine('road', e.pts, e).length, 0, 'clear of the house');
  assert.ok(dist(e.pts[0], [4, 6]) < 0.05 && dist(e.pts.at(-1), [16, 6]) < 0.05, 'end to end');
  assert.equal(w.structures.size, 1, 'the house stays');
});

test('a road drawn up onto steep ground is laid up to where it gets too steep', () => {
  const w = flatWorld();
  const rise = CONFIG.steep.road + 2;
  w._relief = { rivers: w.terrain.rivers, field: null, elevation: (x) => (x < 10 ? 0 : rise * (x - 10)) };
  drag(roadTool(w), [[3, 5], [15, 5]]);
  const [e, ...more] = edges(w);
  assert.ok(e, 'laid');
  assert.equal(more.length, 0);
  const xs = e.pts.map(([x]) => x);
  assert.ok(Math.min(...xs) < 3.05, 'from where it was drawn');
  assert.ok(Math.max(...xs) <= 10 && Math.max(...xs) > 7.5, `up to the slope: ${Math.max(...xs)}`);
});

test('a road drawn into a river stops on the bank; drawn across it, it gets a bridge', () => {
  const into = flatWorld();
  river(into, 10);
  drag(roadTool(into), [[4, 5], [10.2, 5]]);
  const [e] = edges(into);
  assert.ok(e, 'laid');
  assert.ok(Math.max(...e.pts.map(([x]) => x)) < 9.6, 'not into the water');

  const across = flatWorld();
  river(across, 10);
  drag(roadTool(across), [[6, 5], [8.5, 5.6], [10, 5.1], [11.6, 5.7], [14, 5]]);
  assert.equal(edges(across).length, 1, 'laid');
  assert.ok(Math.max(...edges(across)[0].pts.map(([x]) => x)) > 13.9, 'over the river');
});

test('clicked: a U-turn too tight is laid wider, not refused', () => {
  const w = flatWorld();
  const tool = roadTool(w);
  for (const p of UTURN) { tool.snap(...p); tool.click(); }
  const [e, ...more] = edges(w);
  assert.equal(more.length, 0);
  assert.ok([e.pts[0], e.pts.at(-1)].some((p) => dist(p, UTURN.at(-1)) < 0.05), 'to the last point clicked');
  assert.ok(tightestBend(e.pts) > 0.9);
});

test('a footpath drawn onto a house leads to its door', async () => {
  const { createNetworkTool } = await import('../src/tools/network.js');
  for (const [from, to] of [[[10, 4], [10, 10]], [[10, 16], [10, 10]], [[10, 10], [10, 4]]]) {
    const w = flatWorld();
    const house = w.placeStructureAt('house', 10, 10, 0); // (its front to -y)
    const tool = createNetworkTool({ world: w, config: {} }, { kind: 'path', fineGrid: true });
    tool.sketch.start(...from);
    for (let i = 1; i <= 60; i++) tool.sketch.move(from[0] + ((to[0] - from[0]) * i) / 60, from[1] + ((to[1] - from[1]) * i) / 60);
    tool.sketch.end();
    const [edge] = [...w.ways.edges.values()];
    assert.ok(edge, `laid from ${from}`);
    const ends = [edge.pts[0], edge.pts.at(-1)];
    // (ending just outside its walls, on the side it came from)
    const end = ends.reduce((a, b) => (Math.hypot(b[0] - 10, b[1] - 10) < Math.hypot(a[0] - 10, a[1] - 10) ? b : a));
    const [, y0, , y1] = w.bodyBox('house'), pad = w.wayClear('path') + 0.03;
    const want = from[1] > 10 || to[1] > 10 && from[1] === 10 ? 10 + y1 + pad : 10 + y0 - pad;
    assert.ok(Math.abs(end[0] - 10) < 0.05 && Math.abs(end[1] - want) < 0.05, `by its wall from ${from}: ${end}`);
    assert.equal(w.buildingsOnLine('path', edge.pts).filter((h) => h.id === house.id).length, 0);
  }
});

test("a refused way's cross goes when the tool is put down", async () => {
  const { createNetworkTool } = await import('../src/tools/network.js');
  const w = flatWorld();
  river(w, 9, 4); // (too wide to bridge: drawn into it, the way is refused)
  const tool = createNetworkTool({ world: w, config: {} }, { kind: 'path', fineGrid: true });
  const kit = new Proxy({}, { get: (_, k) => (k === 'crossAt' ? () => 'X' : () => '') });
  tool.enter();
  tool.sketch.start(10, 4);
  for (let i = 1; i <= 20; i++) tool.sketch.move(10 + i * 0.05, 4 + i * 0.2);
  tool.sketch.end();
  assert.match(tool.overlay(kit), /X/);
  tool.exit();
  tool.enter();
  assert.doesNotMatch(tool.overlay(kit), /X/);
});
