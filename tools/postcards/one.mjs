// One postcard on its own, for trying out how it looks: its front and its
// back, each as a PDF the size of the card with its bleed (as a print shop
// wants it) and a PNG of it as it will be once cut, to look at.
//
//   CARD=a6 node tools/postcards/one.mjs 41-photo2 [--front]      a shot from shots-a6/
//
// All into press/postcards/<format>/: <id>-lic.pdf/.png, <id>-rub.pdf/.png.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, server } from '../perf/chrome.mjs';
import { CARD, FORMAT, SHOTS, BACK } from './card.mjs';
import { facesCSS, frontHTML, backHTML, fitScript } from './faces.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = join(ROOT, 'press/postcards');
const OUT = join(DIR, FORMAT);
mkdirSync(OUT, { recursive: true });
const id = process.argv[2];
const shot = JSON.parse(readFileSync(join(DIR, SHOTS, 'shots.json'), 'utf8'))[id];
if (!shot) throw new Error(`No shot ${id} in press/postcards/${SHOTS}/`);

const { w, h, bleed } = CARD;
const [pw, ph] = [w + 2 * bleed, h + 2 * bleed];
const page = (body) => `<!doctype html><html lang="cs"><head><meta charset="utf-8"><style>
@font-face { font-family: "Basteleur"; src: url("/fonts/Basteleur-Moonlight.woff2") format("woff2"); }
@page { size: ${pw}mm ${ph}mm; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: ${pw}mm; height: ${ph}mm; overflow: hidden; }
body { position: relative; font-family: "Basteleur", serif; color: ${BACK.ink}; background: ${BACK.blank ? '#fff' : BACK.paper}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${facesCSS(CARD)}
</style></head><body>${body}${fitScript}</body></html>`;
const front = page(frontHTML(CARD, `/press/postcards/${SHOTS}/${id}.png`, shot.name, { style: 'left:0;top:0', ink: BACK.inks[shot.ink] ?? BACK.ink }));
const back = page(backHTML(CARD, { style: 'left:0;top:0', ink: BACK.inks[shot.ink] ?? BACK.ink }));

const origin = await server(process.env.ORIGIN);
const mm = 96 / 25.4; // CSS px to the mm
const b = await launch({ port: 9353, width: Math.round(pw * mm), height: Math.round(ph * mm), dpr: 1 });
try {
  // (--front: only the front)
  for (const [side, html] of process.argv.includes('--front') ? [['lic', front]] : [['lic', front], ['rub', back]]) {
    writeFileSync(join(OUT, `${side}.html`), html);
    await b.send('Page.navigate', { url: `${origin}/press/postcards/${FORMAT}/${side}.html` });
    await b.evaluate(`new Promise((r) => { const go = () => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => r(true)); document.readyState === 'complete' ? go() : addEventListener('load', go); })`);
    await b.evaluate('(async () => { await window.whiten?.(); window.fit?.(); return true; })()');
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
