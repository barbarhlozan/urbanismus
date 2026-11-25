// The water as drawn: how far a point lies inside a lake's shore or a
// river's banks. A lake's shore is the soft round of its water dots (discs
// `radius` across, blended by `soft`), cut where the ground rises above its
// surface (`metres` of rise to a grid step), sampled every `step`. The
// renderer traces the shore from it (renderer/terrain.js); the world keeps
// buildings' walls off it (World.waterDepth), so both go by the same line.

export const WATER = { radius: 0.75, soft: 5, metres: 6, step: 0.08 };

// Depth below the shore of one body of water over a box round its dots:
// { x0, y0, nx, ny, step, wet }. `below(x, y)`: grid units under the
// surface by the ground's height; with `river` the box reaches the map's
// edge and the dots' reach doesn't cut it (a river's dots are its water).
export function wetGrid(cells, below, { width, height }, river = false) {
  const { radius, soft, step } = WATER;
  const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
  let [x0, y0, x1, y1] = [Math.min(...xs) - 1.5, Math.min(...ys) - 1.5, Math.max(...xs) + 1.5, Math.max(...ys) + 1.5];
  if (river) {
    const m = 1.2; // margin around the outermost dots
    [x0, y0, x1, y1] = [Math.max(x0, -m), Math.max(y0, -m), Math.min(x1, width - 1 + m), Math.min(y1, height - 1 + m)];
    if (x0 < 0) x0 = -m;
    if (y0 < 0) y0 = -m;
    if (x1 > width - 1) x1 = width - 1 + m;
    if (y1 > height - 1) y1 = height - 1 + m;
  }
  const nx = Math.ceil((x1 - x0) / step) + 1, ny = Math.ceil((y1 - y0) / step) + 1;
  // soft maximum of the discs' depths (radius - distance): sum exp(soft * depth) per sample
  const sum = new Float32Array(nx * ny);
  const reach = Math.ceil((radius + 1) / step);
  for (const [cx, cy] of cells) {
    const ci = Math.round((cx - x0) / step), cj = Math.round((cy - y0) / step);
    for (let j = Math.max(0, cj - reach); j <= Math.min(ny - 1, cj + reach); j++) {
      for (let i = Math.max(0, ci - reach); i <= Math.min(nx - 1, ci + reach); i++) {
        sum[j * nx + i] += Math.exp(soft * (radius - Math.hypot(x0 + i * step - cx, y0 + j * step - cy)));
      }
    }
  }
  // depth below the shore, but no further out than the dots' reach (a
  // river needs none: its water dots are exactly those inside its banks)
  const wet = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * step, y = y0 + j * step;
    const reachDepth = river ? Infinity : sum[k] > 0 ? Math.log(sum[k]) / soft : -1;
    wet[k] = Math.min(reachDepth, below(x, y));
  }
  return { x0, y0, nx, ny, step, wet };
}

// A wetGrid read at a world point, smoothly between its samples; null
// outside its box.
export function wetAt(l, x, y) {
  const fi = (x - l.x0) / l.step, fj = (y - l.y0) / l.step;
  if (fi < 0 || fj < 0 || fi >= l.nx - 1 || fj >= l.ny - 1) return null;
  const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * l.nx + i, w = l.wet;
  return (w[k] * (1 - u) + w[k + 1] * u) * (1 - v) + (w[k + l.nx] * (1 - u) + w[k + l.nx + 1] * u) * v;
}

// Water dots grouped into bodies (touching, diagonals too), as [[x, y]…] each.
export function waterBodies(grid, terrain) {
  const seen = new Uint8Array(grid.size);
  const bodies = [];
  for (let i = 0; i < grid.size; i++) {
    if (seen[i] || !terrain.isWater(i)) continue;
    const cells = [], stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const n = stack.pop();
      cells.push(grid.xy(n));
      for (const m of grid.neighbors(n)) if (!seen[m] && terrain.isWater(m)) { seen[m] = 1; stack.push(m); }
    }
    bodies.push(cells);
  }
  return bodies;
}

// The height of a lake's surface: halfway from its highest dot up to the
// lowest dry ground next to it (generate.js keeps lakes below their rim).
export function waterLevel(grid, terrain, cells, elev, ortho) {
  let top = -Infinity, rim = Infinity;
  for (const [x, y] of cells) {
    top = Math.max(top, elev(x, y));
    for (const [dx, dy] of ortho) {
      const n = grid.nodeAt(x + dx, y + dy);
      if (n >= 0 && !terrain.isWater(n)) rim = Math.min(rim, elev(x + dx, y + dy));
    }
  }
  return rim > top && rim < Infinity ? (top + rim) / 2 : top + 0.5;
}

// Every lake's wetGrid (not the rivers': their field says it), for a
// world's dots and relief.
export function lakeGrids(grid, terrain, elev, ortho, hasRivers) {
  const out = [];
  for (const cells of waterBodies(grid, terrain)) {
    if (hasRivers && terrain.isRiver(grid.nodeAt(...cells[0]))) continue;
    const level = waterLevel(grid, terrain, cells, elev, ortho);
    out.push(wetGrid(cells, (x, y) => (level - elev(x, y)) / WATER.metres, grid));
  }
  return out;
}
