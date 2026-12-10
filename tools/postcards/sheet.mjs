// The postcards laid out for printing: 18 to a sheet of A4, three across
// and six down, each picture running out past its card by the bleed, with
// crop marks in the margin. Two PDFs in press/postcards/: the fronts (the
// pictures, each with its village's name) and the backs (the QR code and
// where to get the game, faces.mjs), the backs' columns the other way round, so that
// printed on both sides of the sheet (turned over its long edge) each back
// lands behind its card.
//
//   node tools/postcards/sheet.mjs            the first 18 shots, or cards.json's
//
// cards.json (beside the shots): the 18 shots (one may come more than once)' ids, in order, left to right
// and top to bottom on the front.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, server } from '../perf/chrome.mjs';
import { CARD, SHEET, BACK } from './card.mjs';
import { facesCSS, frontHTML, backHTML, fitScript } from './faces.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = join(ROOT, 'press/postcards');
const shots = JSON.parse(readFileSync(join(DIR, 'shots/shots.json'), 'utf8'));
const chosen = existsSync(join(DIR, 'cards.json')) ? JSON.parse(readFileSync(join(DIR, 'cards.json'), 'utf8')) : Object.keys(shots);
const cards = chosen.slice(0, SHEET.cols * SHEET.rows).map((id) => ({ id, ...shots[id] }));

const { w, h, bleed } = CARD;
const [cw, ch] = [w + 2 * bleed, h + 2 * bleed];
const [mx, my] = [(SHEET.w - SHEET.cols * cw) / 2, (SHEET.h - SHEET.rows * ch) / 2];
const cell = (i, mirror = false) => {
  const col = i % SHEET.cols, row = Math.floor(i / SHEET.cols);
  return [mx + (mirror ? SHEET.cols - 1 - col : col) * cw, my + row * ch];
};

// the crop marks: in the margin, in line with each card's edges
function marks() {
  const out = [], len = Math.min(mx, my) - 1.5;
  const line = (x1, y1, x2, y2) => out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`);
  for (let c = 0; c < SHEET.cols; c++) for (const x of [mx + c * cw + bleed, mx + c * cw + bleed + w]) {
    line(x, 0.5, x, 0.5 + len);
    line(x, SHEET.h - 0.5, x, SHEET.h - 0.5 - len);
  }
  for (let r = 0; r < SHEET.rows; r++) for (const y of [my + r * ch + bleed, my + r * ch + bleed + h]) {
    line(0.5, y, 0.5 + len, y);
    line(SHEET.w - 0.5, y, SHEET.w - 0.5 - len, y);
  }
  return `<svg class="marks" viewBox="0 0 ${SHEET.w} ${SHEET.h}">${out.join('')}</svg>`;
}

const page = (body) => `<!doctype html><html lang="cs"><head><meta charset="utf-8"><style>
@font-face { font-family: "Basteleur"; src: url("/fonts/Basteleur-Moonlight.woff2") format("woff2"); }
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${SHEET.w}mm; height: ${SHEET.h}mm; }
body { position: relative; font-family: "Basteleur", serif; color: ${BACK.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.marks { position: absolute; inset: 0; width: 100%; height: 100%; }
.marks line { stroke: #000; stroke-width: 0.15; }
${facesCSS(CARD)}
</style></head><body>${body}${marks()}${fitScript}</body></html>`;

// the fronts: each card's picture and its village's name (faces.mjs)
const front = page(cards.map((c, i) => {
  const [x, y] = cell(i);
  return frontHTML(CARD, `shots/${c.id}.png`, c.name, { style: `left:${x}mm;top:${y}mm`, ink: BACK.inks[c.ink] ?? BACK.ink });
}).join(''));

// the backs: all alike but for their hand-drawn lines and the ink, the
// pen's the front was drawn with (faces.mjs)
const back = page(cards.map((c, i) => {
  const [x, y] = cell(i, true);
  return backHTML(CARD, { seed: 7 + i, style: `left:${x}mm;top:${y}mm`, ink: BACK.inks[c.ink] ?? BACK.ink });
}).join(''));

writeFileSync(join(DIR, 'front.html'), front);
writeFileSync(join(DIR, 'back.html'), back);

const origin = await server(process.env.ORIGIN);
const b = await launch({ port: 9352, width: 800, height: 1100, dpr: 1 });
try {
  for (const side of ['front', 'back']) {
    await b.send('Page.navigate', { url: `${origin}/press/postcards/${side}.html` });
    await b.evaluate(`new Promise((r) => { const go = () => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => r(true)); document.readyState === 'complete' ? go() : addEventListener('load', go); })`);
    await b.evaluate('(async () => { await window.whiten?.(); window.fit?.(); return true; })()');
    const pdf = await b.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
    writeFileSync(join(DIR, `pohledy-${side === 'front' ? 'lic' : 'rub'}.pdf`), Buffer.from(pdf.data, 'base64'));
    console.log(`press/postcards/pohledy-${side === 'front' ? 'lic' : 'rub'}.pdf`);
  }
} finally {
  b.close();
  process.exit(0);
}
