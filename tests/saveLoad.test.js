// A town saved and loaded again (the autosave, a reload) has every building
// the player put up: a structure placed freely stood where its body fit
// (fitsOutline), and on loading it isn't checked again by the dots, which
// neighbours standing close or a footpath by the garden would fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world.js';
import { STRUCTURE_TYPES } from '../structures/index.js';
import { flatWorld, road, path } from './helpers.js';

const reload = (w) => World.fromJSON(JSON.parse(JSON.stringify(w.toJSON())));

test('a save and load keeps every structure', () => {
  const w = flatWorld(30, 30);
  road(w, [2, 5], [25, 5]);
  path(w, [3, 12.5], [20, 12.5]);
  // houses side by side, one after another along the road, and by the path
  for (let i = 0; i < 6; i++) {
    const p = w.freePlacement('house', 6 + i * 1.1, 6.4, { seed: i });
    if (p?.check.ok) w.placeStructureAt('house', p.x, p.y, p.angle, { seed: i });
  }
  for (let i = 0; i < 4; i++) w.placeStructureAt('house', 5 + i * 0.95, 12, 0, { seed: 10 + i });
  // small things close by one another
  const small = Object.keys(STRUCTURE_TYPES).filter((t) => STRUCTURE_TYPES[t].small);
  small.forEach((t, i) => w.placeStructureAt(t, 4 + (i % 8) * 0.7, 18 + Math.floor(i / 8) * 0.8, 0, { seed: 20 + i }));
  // one on the dots too
  assert.ok(w.placeStructure('house', w.grid.index(20, 22)));
  assert.ok(w.structures.size >= 8, `only ${w.structures.size} built`);

  const back = reload(w);
  assert.deepEqual([...back.structures.keys()].sort((a, b) => a - b), [...w.structures.keys()].sort((a, b) => a - b));
  for (const s of w.structures.values()) {
    const t = back.structures.get(s.id);
    assert.deepEqual([t.type, t.x, t.y, t.angle, t.no], [s.type, s.x, s.y, s.angle, s.no]);
  }
  // and again: nothing lost the second time round
  assert.equal(reload(back).structures.size, w.structures.size);
});
