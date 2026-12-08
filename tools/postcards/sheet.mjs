// The postcards laid out for printing: 12 to a sheet of A4, three across
// and four down, each picture running out past its card by the bleed, with
// crop marks in the margin. Two PDFs in press/postcards/: the fronts (the
// pictures, each with its village's name) and the backs (what the game is
// and where to get it), the backs' columns the other way round, so that
// printed on both sides of the sheet (turned over its long edge) each back
// lands behind its card.
//
//   node tools/postcards/sheet.mjs            the first 12 shots, or cards.json's
//
// cards.json (beside the shots): the 12 shots' ids, in order, left to right
// and top to bottom on the front.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, server } from '../perf/chrome.mjs';
import { CARD, SHEET, BACK } from './card.mjs';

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

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = (body, extra = '') => `<!doctype html><html lang="cs"><head><meta charset="utf-8"><style>
@font-face { font-family: "Basteleur"; src: url("/fonts/Basteleur-Moonlight.woff2") format("woff2"); }
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${SHEET.w}mm; height: ${SHEET.h}mm; }
body { position: relative; font-family: "Basteleur", serif; color: ${BACK.ink}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.marks { position: absolute; inset: 0; width: 100%; height: 100%; }
.marks line { stroke: #000; stroke-width: 0.15; }
.cell { position: absolute; width: ${cw}mm; height: ${ch}mm; overflow: hidden; }
${extra}
</style></head><body>${body}${marks()}</body></html>`;

// the fronts: the picture over the whole cell, the name on the card a little
// in from its top left corner, with a rim of paper round the letters so it
// reads over the lines
const front = page(cards.map((c, i) => {
  const [x, y] = cell(i);
  return `<div class="cell" style="left:${x}mm;top:${y}mm"><img src="shots/${c.id}.png"><div class="name">${esc(c.name)}</div></div>`;
}).join(''), `
.cell img { width: 100%; height: 100%; object-fit: cover; display: block; }
.name { position: absolute; left: ${bleed + 4}mm; top: ${bleed + 3.5}mm; right: ${bleed + 4}mm; font-size: 12pt; line-height: 1.1;
  text-shadow: ${Array.from({ length: 12 }, (_, k) => `${(Math.cos(k * 0.5236) * 0.6).toFixed(2)}mm ${(Math.sin(k * 0.5236) * 0.6).toFixed(2)}mm 0.4mm ${BACK.paper}`).join(', ')}; }`);

// the backs: all alike – the game's name, a line on what it is, the church
// drawn by the game, and where to get it
const backCard = `
  <img class="church" src="/press/black-pen/church-twin.svg">
  <div class="title">Dědina</div>
  <p>${BACK.text}</p>
  <div class="rule"></div>
  <div class="link">${esc(BACK.link)}</div>`;
const back = page(cards.map((c, i) => {
  const [x, y] = cell(i, true);
  return `<div class="cell" style="left:${x}mm;top:${y}mm"><div class="back">${backCard}<div class="from">${esc(BACK.from(c))}</div></div></div>`;
}).join(''), `
.back { position: absolute; left: ${bleed}mm; top: ${bleed}mm; width: ${w}mm; height: ${h}mm; padding: 5mm 5.5mm 4.5mm; display: flex; flex-direction: column; align-items: center; text-align: center; }
.church { width: 30mm; margin: 1mm 0 1.5mm; }
.title { font-size: 17pt; line-height: 1; }
.back p { font-size: 7.2pt; line-height: 1.35; margin-top: 2.2mm; }
.rule { width: 14mm; border-top: 0.2mm solid currentColor; margin: 2.8mm 0 2.2mm; opacity: 0.7; }
.link { font-size: 9pt; }
.from { margin-top: auto; font-size: 6pt; opacity: 0.75; }`);

writeFileSync(join(DIR, 'front.html'), front);
writeFileSync(join(DIR, 'back.html'), back);

const origin = await server(process.env.ORIGIN);
const b = await launch({ port: 9352, width: 800, height: 1100, dpr: 1 });
try {
  for (const side of ['front', 'back']) {
    await b.send('Page.navigate', { url: `${origin}/press/postcards/${side}.html` });
    await b.evaluate(`new Promise((r) => { const go = () => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => r(true)); document.readyState === 'complete' ? go() : addEventListener('load', go); })`);
    const pdf = await b.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
    writeFileSync(join(DIR, `pohledy-${side === 'front' ? 'lic' : 'rub'}.pdf`), Buffer.from(pdf.data, 'base64'));
    console.log(`press/postcards/pohledy-${side === 'front' ? 'lic' : 'rub'}.pdf`);
  }
} finally {
  b.close();
  process.exit(0);
}
