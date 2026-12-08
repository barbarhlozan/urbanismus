// One postcard on its own, for trying out how it looks: its front as a PDF
// the size of the card with its bleed (as a print shop wants it), and a
// PNG of it as it will be once cut, to look at.
//
//   CARD=a6 node tools/postcards/one.mjs 41-photo2      a shot from shots-a6/
//
// Both into press/postcards/<format>/.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, server } from '../perf/chrome.mjs';
import { CARD, FORMAT, SHOTS, BACK } from './card.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = join(ROOT, 'press/postcards');
const OUT = join(DIR, FORMAT);
mkdirSync(OUT, { recursive: true });
const id = process.argv[2];
const shot = JSON.parse(readFileSync(join(DIR, SHOTS, 'shots.json'), 'utf8'))[id];
if (!shot) throw new Error(`No shot ${id} in press/postcards/${SHOTS}/`);

const { w, h, bleed } = CARD;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// a rim of paper round the letters, so they read over the lines
const rim = (r) => Array.from({ length: 16 }, (_, k) => `${(Math.cos(k * 0.3927) * r).toFixed(2)}mm ${(Math.sin(k * 0.3927) * r).toFixed(2)}mm 0.5mm ${BACK.paper}`).join(', ');

// The front: the picture over the whole card and its bleed, the village's
// name at the bottom left, over the meadow in front.
const front = `<!doctype html><html lang="cs"><head><meta charset="utf-8"><style>
@font-face { font-family: "Basteleur"; src: url("/fonts/Basteleur-Moonlight.woff2") format("woff2"); }
@page { size: ${w + 2 * bleed}mm ${h + 2 * bleed}mm; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${w + 2 * bleed}mm; height: ${h + 2 * bleed}mm; overflow: hidden; }
body { position: relative; font-family: "Basteleur", serif; color: ${BACK.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.name { position: absolute; left: ${bleed + 7}mm; bottom: ${bleed + 6}mm; font-size: 15pt; line-height: 1; text-shadow: ${rim(0.7)}; }
</style></head><body><img src="/press/postcards/${SHOTS}/${id}.png"><div class="name">${esc(shot.name)}</div></body></html>`;
writeFileSync(join(OUT, 'front.html'), front);

const origin = await server(process.env.ORIGIN);
// (the page at its CSS size, 96 px to the inch; the PNG three times as fine)
const PX = 4;
const b = await launch({ port: 9353, width: Math.round((w + 2 * bleed) * PX * 0.9449), height: Math.round((h + 2 * bleed) * PX * 0.9449), dpr: 1 });
try {
  await b.send('Page.navigate', { url: `${origin}/press/postcards/${FORMAT}/front.html` });
  await b.evaluate(`new Promise((r) => { const go = () => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => r(true)); document.readyState === 'complete' ? go() : addEventListener('load', go); })`);
  const pdf = await b.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  writeFileSync(join(OUT, `${id}-lic.pdf`), Buffer.from(pdf.data, 'base64'));
  // the PNG: as cut, without the bleed (1 mm = 96/25.4 CSS px)
  const mm = 96 / 25.4;
  const png = await b.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: bleed * mm, y: bleed * mm, width: w * mm, height: h * mm, scale: 3 } });
  writeFileSync(join(OUT, `${id}-lic.png`), Buffer.from(png.data, 'base64'));
  console.log(`press/postcards/${FORMAT}/${id}-lic.pdf, .png`);
} finally {
  b.close();
  process.exit(0);
}
