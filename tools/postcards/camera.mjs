// Taking a village's pictures in the game, in headless Chrome: the village
// opened as a saved town, then a photo with photo mode (render/photo.js,
// drawn with the pen's brush as a print in the game is) or the map seen
// from above, the controls put away. Each a PNG, as base64, the size of a
// card with its bleed (card.mjs), DPR times as fine as its CSS px.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openTown } from '../perf/chrome.mjs';
import { CARD, PX } from './card.mjs';

export const DPR = 2;
export const [W, H] = [Math.round((CARD.w + 2 * CARD.bleed) * PX), Math.round((CARD.h + 2 * CARD.bleed) * PX)];

// the village into the game: fair weather, the clock stopped, no deer or birds
export async function open(b, world) {
  const file = join(tmpdir(), `postcard-${world.seed}.json`);
  writeFileSync(file, JSON.stringify(world.toJSON()));
  await openTown(b, { town: file, query: '?dev&testing' });
  await b.evaluate(`(() => {
    cmd.weather('fair'); cmd.time('pause');
    for (const k of ['deer', 'birds']) cmd.clear(k);
    document.getElementById('ui').style.display = 'none';
    return true;
  })()`);
}

// A photo: shot { x, y, yaw, at?, eye? } (as takePhoto takes it), at `hour`,
// in `weather`, its horizon at `horizon` of its height (PHOTO.horizon).
export async function photo(b, shot, { hour = 11, weather = 'fair', horizon = CARD.horizon } = {}) {
  return b.evaluate(`(async () => {
    cmd.weather(${JSON.stringify(weather)}); cmd.day(${hour});
    const { takePhoto, PHOTO } = await import('/src/render/photo.js');
    const { brushPhoto } = await import('/src/ui/photoBrush.js');
    const { printImage } = await import('/src/ui/prints.js');
    Object.assign(PHOTO, { width: 480, height: ${Math.round((480 * H) / W)}, horizon: ${horizon} });
    const box = document.createElement('div');
    box.className = 'photo-print';
    box.style.cssText = 'position:fixed;left:0;top:0;width:480px;z-index:99';
    box.innerHTML = '<div class="photo-frame">' + takePhoto(R, ${JSON.stringify(shot)}) + '</div>';
    document.body.append(box);
    const svg = box.querySelector('svg');
    brushPhoto(svg);
    const blob = await printImage(svg, { scale: ${(W * DPR) / 480}, type: 'image/png' });
    box.remove();
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let j = 0; j < buf.length; j += 0x8000) s += String.fromCharCode(...buf.subarray(j, j + 0x8000));
    return btoa(s);
  })()`);
}

// The map from above, at `zoom`, its middle at `center` (map dots).
export async function top(b, { center, zoom = 2.4, hour = 10.5 }) {
  await b.evaluate(`(() => {
    cmd.day(${hour});
    R.camera.zoom = ${zoom};
    R.camera.centerOn(${center[0]}, ${center[1]}, innerWidth, innerHeight);
    R.invalidate();
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 3000));
  return (await b.send('Page.captureScreenshot', { format: 'png' })).data;
}

// Where to stand on the village's roads to photograph `target` (a point)
// from about `d` steps off (dmin … dmax): the more other buildings in sight
// round it the better, never right by a wall. { x, y, yaw, at } or null.
export function standOnRoad(world, target, { d = 4, dmin = 2.5, dmax = 6.5 } = {}) {
  const [tx, ty] = target;
  const all = [...world.structures.values()].map((s) => world.centerOf(s));
  let best = null;
  for (const pts of world.postcard.ways) for (let k = 0; k < pts.length - 1; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
    for (let u = 0; u <= 1; u += 0.05) {
      const x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
      const dist = Math.hypot(tx - x, ty - y);
      if (dist < dmin || dist > dmax) continue;
      const yaw = Math.atan2(ty - y, tx - x);
      let score = -Math.abs(dist - d);
      for (const [sx, sy] of all) {
        const dd = Math.hypot(sx - x, sy - y);
        if (dd < 1) score -= 4;
        const off = Math.abs(((Math.atan2(sy - y, sx - x) - yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        if (off < 0.5 && dd < 9) score += 0.6;
      }
      if (!best || score > best.score) best = { x, y, yaw, at: [tx, ty], score };
    }
  }
  if (!best) return null;
  const { score, ...shot } = best;
  return shot;
}

// Where to stand off in the fields to photograph `target` from about `d`
// steps off, the village between: the way the most buildings lie in front
// of it, on dry land, nothing right by. { x, y, yaw } (aimed, its own lens
// to be given) or null.
// `toward` (radians): only from that way round it, give or take `spread`;
// `high`: the higher up over it the better (looking down on it from a slope)
export function standAround(world, target, { d = 8, toward = null, spread = 0.45, high = 0 } = {}) {
  const e = world.elevation;
  const [tx, ty] = target;
  const all = [...world.structures.values()].map((s) => world.centerOf(s));
  let best = null;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    if (toward != null && Math.abs(((a - toward + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) > spread) continue;
    const [x, y] = [tx + Math.cos(a) * d, ty + Math.sin(a) * d];
    const node = world.grid.nodeAt(Math.round(x), Math.round(y));
    if (node < 0 || world.terrain.isWater(node) || world.land.depth(x, y) < 0.8) continue;
    const yaw = Math.atan2(ty - y, tx - x);
    let score = high * (e(x, y) - e(tx, ty)) / 10;
    for (const [sx, sy] of all) {
      const dd = Math.hypot(sx - x, sy - y);
      if (dd < 1.5) score -= 10;
      const off = Math.abs(((Math.atan2(sy - y, sx - x) - yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      if (off < 0.35 && dd < d + 2) score += 1;
    }
    if (!best || score > best.score) best = { x, y, yaw, score };
  }
  if (!best) return null;
  const { score, ...shot } = best;
  return shot;
}
