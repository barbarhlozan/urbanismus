// A building let go (s.data.decay, World.setDecay): 0 kept, 1 neglected,
// 2 derelict, 3 falling down. Only how it looks: who lives there lives
// there still.
//
// Each thing that can go wrong with it – a window, later a stretch of roof
// or of fence – has its own number in [0, 1), fixed by the building's seed
// and where the thing is; it's gone wrong when that number is under the
// share for the level. So a higher level only adds to what's already
// broken, and a house let go step by step (or mended) keeps its own
// broken windows. These numbers are drawn apart from the drawing's own
// randomness (Painter.random), so a kept house looks just as it did.

export const DECAY = {
  levels: 3, // (World.setDecay keeps to these)
  // windows broken or boarded up, by level; of those, `boarded` are
  // boarded up, and from level 3 the rest are just holes, no glass left
  windows: [0, 0.25, 0.55, 0.85],
  boarded: 0.4,
};

// A number in [0, 1) for one thing on one building: its seed, where the
// thing is (local coordinates, so it stays put as the map turns) and a
// salt for which question is asked of it.
export function fate(seed, x, y, z, salt = 0) {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt + 1, 0x7feb352d);
  for (const v of [x, y, z]) {
    h = Math.imul(h ^ Math.round(v * 1000), 0x85ebca6b);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0xc2b2ae35);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// What became of a window (its outline's opposite corners `a` and `c`, in
// the drawing's local coordinates) on a building `level` gone: null (whole),
// 'boarded', 'broken' (shards of glass left in the frame) or 'gone'.
export function windowFate(seed, level, a, c) {
  if (!level) return null;
  const x = (a[0] + c[0]) / 2, y = (a[1] + c[1]) / 2, z = (a[2] + c[2]) / 2;
  if (fate(seed, x, y, z, 1) >= DECAY.windows[level]) return null;
  if (fate(seed, x, y, z, 2) < DECAY.boarded) return 'boarded';
  return level >= DECAY.levels ? 'gone' : 'broken';
}
