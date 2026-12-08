// Takes the postcards' pictures: each village (villages.mjs) opened in the
// game in headless Chrome, seen from above (the map as the player sees it,
// the controls put away) and photographed from its streets with photo mode
// (render/photo.js, the pen's brush and all, as a print in the game is).
// Each picture a PNG in press/postcards/shots/, the size of a card with its
// bleed (card.mjs), and shots.json: which village each is of.
//
//   node tools/postcards/shoot.mjs [seed …]
//
// Here (Linux, as root) Chrome wants a wrapper with --no-sandbox: $CHROME.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { launch, openTown } from '../perf/chrome.mjs';
import { village } from './villages.mjs';
import { CARD, PX } from './card.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'press/postcards/shots');
mkdirSync(OUT, { recursive: true });

const SEEDS = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [11, 23, 37, 41, 58, 64, 72, 85, 93, 101, 117, 128, 131, 144];
// what is taken of each village: from above at a zoom and an hour, and
// photos – of what (the church, a house), from how far (d: about; dmax: at
// most), from how high (eye; PHOTO.eye is a person's) and at what hour
const TOP = [{ zoom: 2.4, hour: 10.5 }];
const PHOTOS = [
  { of: 'church', hour: 11 },
  { of: 'house', hour: 16.5, d: 4 },
  { of: 'church', hour: 9.5, eye: 0.5, d: 6, dmax: 9 },
];
// a little more of the town and less of the meadow in front than the game's
// photos have (PHOTO.horizon): the card is nearly square
const HORIZON = 0.7;

// the card with its bleed, in CSS px, drawn DPR times as fine (about 300 dpi)
const [W, H] = [Math.round((CARD.w + 2 * CARD.bleed) * PX), Math.round((CARD.h + 2 * CARD.bleed) * PX)];
const DPR = 2;

const index = existsSync(join(OUT, 'shots.json')) ? JSON.parse(readFileSync(join(OUT, 'shots.json'), 'utf8')) : {};
const save = (id, data, info) => {
  writeFileSync(join(OUT, `${id}.png`), Buffer.from(data, 'base64'));
  index[id] = info;
  writeFileSync(join(OUT, 'shots.json'), JSON.stringify(index, null, 2));
  console.log(id, info.name);
};
const b = await launch({ port: 9351, width: W, height: H, dpr: DPR });
try {
  for (const seed of SEEDS) {
    const world = village(seed);
    const { name } = world;
    const file = join(tmpdir(), `postcard-${seed}.json`);
    writeFileSync(file, JSON.stringify(world.toJSON()));
    await openTown(b, { town: file, query: '?dev&testing' });
    await b.evaluate(`(() => {
      cmd.weather('fair'); cmd.time('pause');
      for (const k of ['deer', 'birds']) cmd.clear(k);
      document.getElementById('ui').style.display = 'none';
      window.WAYS = ${JSON.stringify(world.postcard.ways)};
      return true;
    })()`);
    for (const [i, { zoom, hour }] of TOP.entries()) {
      // over the middle of the houses, the church near the middle when close in
      await b.evaluate(`(() => {
        cmd.day(${hour});
        const cam = R.camera, w = cmd.world, all = [...w.structures.values()];
        let [sx, sy] = [0, 0];
        for (const s of all) { const [x, y] = w.centerOf(s); sx += x / all.length; sy += y / all.length; }
        const church = all.find((s) => s.type === 'church');
        if (church && ${zoom} > 2) { const [x, y] = w.centerOf(church); sx = (sx + x * 2) / 3; sy = (sy + y * 2) / 3; }
        cam.zoom = ${zoom};
        cam.centerOn(sx, sy, innerWidth, innerHeight);
        R.invalidate();
        return true;
      })()`);
      await new Promise((r) => setTimeout(r, 3000));
      const shot = await b.send('Page.captureScreenshot', { format: 'png' });
      save(`${seed}-top${i}`, shot.data, { seed, name, kind: 'top' });
    }
    for (const [i, v] of PHOTOS.entries()) {
      const png = await b.evaluate(`(async () => {
        const v = ${JSON.stringify(v)};
        cmd.day(v.hour);
        const { takePhoto, PHOTO } = await import('/src/render/photo.js');
        const { brushPhoto } = await import('/src/ui/photoBrush.js');
        const { printImage } = await import('/src/ui/prints.js');
        const w = cmd.world, all = [...w.structures.values()];
        Object.assign(PHOTO, { width: 480, height: ${Math.round((480 * H) / W)}, horizon: ${HORIZON} });
        const of = all.filter((s) => s.type === v.of);
        const subject = of[${seed} % Math.max(1, of.length)] ?? all[0];
        const [tx, ty] = w.centerOf(subject);
        // stood on a road about d steps off, looking at it: the more other
        // houses in sight round it, the better; never right by a wall
        let best = null;
        for (const pts of WAYS) for (let k = 0; k < pts.length - 1; k++) {
          const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
          for (let u = 0; u <= 1; u += 0.05) {
            const x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
            const d = Math.hypot(tx - x, ty - y);
            if (d < 2.5 || d > (v.dmax ?? 6.5)) continue;
            const yaw = Math.atan2(ty - y, tx - x);
            let score = -Math.abs(d - (v.d ?? 4));
            for (const s of all) {
              const [sx, sy] = w.centerOf(s), dd = Math.hypot(sx - x, sy - y);
              if (dd < 1) score -= 4;
              const off = Math.abs(((Math.atan2(sy - y, sx - x) - yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
              if (off < 0.5 && dd < 9) score += 0.6;
            }
            if (!best || score > best.score) best = { x, y, yaw, score };
          }
        }
        if (!best) return null;
        const box = document.createElement('div');
        box.className = 'photo-print';
        box.style.cssText = 'position:fixed;left:0;top:0;width:480px;z-index:99';
        box.innerHTML = '<div class="photo-frame">' + takePhoto(R, { x: best.x, y: best.y, yaw: best.yaw, at: [tx, ty], eye: v.eye }) + '</div>';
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
      if (png) save(`${seed}-photo${i}`, png, { seed, name, kind: 'photo', of: v.of });
    }
  }
} finally {
  b.close();
  process.exit(0);
}
