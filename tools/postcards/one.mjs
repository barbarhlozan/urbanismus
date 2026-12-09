// One postcard on its own, for trying out how it looks: its front and its
// back, each as a PDF the size of the card with its bleed (as a print shop
// wants it) and a PNG of it as it will be once cut, to look at.
//
//   CARD=a6 node tools/postcards/one.mjs 41-photo2 [--qr]      a shot from shots-a6/
//
// All into press/postcards/<format>/: <id>-lic.pdf/.png, <id>-rub.pdf/.png
// (<id>-rub-qr with --qr).
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, server } from '../perf/chrome.mjs';
import { mulberry32 } from '../../src/core/random.js';
import { CARD, FORMAT, SHOTS, BACK } from './card.mjs';
import { qrSVG } from './qr.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = join(ROOT, 'press/postcards');
const OUT = join(DIR, FORMAT);
mkdirSync(OUT, { recursive: true });
const id = process.argv[2];
const shot = JSON.parse(readFileSync(join(DIR, SHOTS, 'shots.json'), 'utf8'))[id];
if (!shot) throw new Error(`No shot ${id} in press/postcards/${SHOTS}/`);

const { w, h, bleed } = CARD;
const [pw, ph] = [w + 2 * bleed, h + 2 * bleed];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// a rim of paper round the letters, so they read over the lines
const rim = (r) => Array.from({ length: 16 }, (_, k) => `${(Math.cos(k * 0.3927) * r).toFixed(2)}mm ${(Math.sin(k * 0.3927) * r).toFixed(2)}mm 0.5mm ${BACK.paper}`).join(', ');

const page = (body, css) => `<!doctype html><html lang="cs"><head><meta charset="utf-8"><style>
@font-face { font-family: "Basteleur"; src: url("/fonts/Basteleur-Moonlight.woff2") format("woff2"); }
@page { size: ${pw}mm ${ph}mm; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${pw}mm; height: ${ph}mm; overflow: hidden; }
body { position: relative; font-family: "Basteleur", serif; color: ${BACK.ink}; background: ${BACK.paper}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${css}
</style></head><body>${body}</body></html>`;

// The front: the picture over the whole card and its bleed, the village's
// name at the bottom left, over the meadow in front.
const front = page(`<img src="/press/postcards/${SHOTS}/${id}.png"><div class="name">${esc(shot.name)}</div>`, `
img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.name { position: absolute; left: ${bleed + 7}mm; bottom: ${bleed + 6}mm; font-size: 15pt; line-height: 1; text-shadow: ${rim(0.7)}; }`);

// The back, as a postcard's is, the left half left free to write on; a
// line down the middle; on the right, where the stamp goes, a house the
// game draws (or with --qr the link as a QR code, the house beside it),
// and on the address lines the game's name, where to get it and who made
// it. The lines drawn by hand, a little unsteady, as the game's are.
const withQR = process.argv.includes('--qr');
const rnd = mulberry32(7);
const hand = (pts) => {
  // a pen line through the points, wavering by up to `wob` mm
  const wob = 0.18, out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 12));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n, edge = k === 0 || k === n ? 0.3 : 1;
      out.push([x0 + (x1 - x0) * t + (rnd() - 0.5) * wob * edge, y0 + (y1 - y0) * t + (rnd() - 0.5) * wob * edge]);
    }
  }
  return `<path d="M${out.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L')}"/>`;
};
// (in mm from the card's top left, as cut)
const mid = w * 0.5;
const right = [mid + 6, w - 8];
const rows = [56, 70, 84]; // the address lines
const stamp = [w - 8 - 24, 8, 24]; // its box: left, top, size
const lines = [hand([[mid, 12], [mid, h - 12]]), ...rows.map((y) => hand([[right[0], y], [right[1], y]]))];
const at = (x, y, size) => `left:${bleed + x}mm;top:${bleed + y}mm;width:${size}mm`;
const back = page(`
<svg class="lines" viewBox="${-bleed} ${-bleed} ${pw} ${ph}">${lines.join('')}</svg>
${withQR
    ? `<div class="qr" style="${at(...stamp)}">${qrSVG(BACK.url, { quiet: 0, ink: BACK.ink })}</div>
       <img class="house" style="${at(stamp[0] - 30, stamp[1] + 1, 26)}" src="/press/black-pen/house-farmstead.svg">`
    : `<img class="house" style="${at(stamp[0] - 4, stamp[1] - 2, stamp[2] + 6)}" src="/press/black-pen/house-farmstead.svg">`}
${BACK.lines.map((t, i) => `<div class="on-line" style="left:${bleed + right[0] + 2}mm;top:${bleed + rows[i]}mm">${esc(t)}</div>`).join('')}`, `
.lines { position: absolute; inset: 0; width: 100%; height: 100%; }
.lines path { fill: none; stroke: ${BACK.ink}; stroke-width: 0.25; stroke-linecap: round; stroke-linejoin: round; opacity: 0.85; }
.house, .qr { position: absolute; }
.qr svg { display: block; width: 100%; height: auto; }
/* the press drawing is in the map's light pencil: darkened to the card's ink */
.house { filter: brightness(0.55) contrast(1.6); }
/* written on the line: the letters' foot on it */
.on-line { position: absolute; transform: translateY(-100%); padding-bottom: 0.9mm; font-size: 13pt; line-height: 1; }`);

const origin = await server(process.env.ORIGIN);
const mm = 96 / 25.4; // CSS px to the mm
const b = await launch({ port: 9353, width: Math.round(pw * mm), height: Math.round(ph * mm), dpr: 1 });
try {
  for (const [side, html] of [['lic', front], [withQR ? 'rub-qr' : 'rub', back]]) {
    writeFileSync(join(OUT, `${side}.html`), html);
    await b.send('Page.navigate', { url: `${origin}/press/postcards/${FORMAT}/${side}.html` });
    await b.evaluate(`new Promise((r) => { const go = () => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => r(true)); document.readyState === 'complete' ? go() : addEventListener('load', go); })`);
    const pdf = await b.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
    writeFileSync(join(OUT, `${id}-${side}.pdf`), Buffer.from(pdf.data, 'base64'));
    // the PNG: as cut, without the bleed, three times as fine as the page
    const png = await b.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: bleed * mm, y: bleed * mm, width: w * mm, height: h * mm, scale: 3 } });
    writeFileSync(join(OUT, `${id}-${side}.png`), Buffer.from(png.data, 'base64'));
    console.log(`press/postcards/${FORMAT}/${id}-${side}.pdf, .png`);
  }
} finally {
  b.close();
  process.exit(0);
}
