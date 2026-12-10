// A card's two faces as HTML, each a box the size of the card with its
// bleed (mm), for one.mjs to print on its own and sheet.mjs twelve to a
// sheet. Every length in mm; the A6 card's layout, the rest scaled to the
// card's width (`k`).
import { mulberry32 } from '../../src/core/random.js';
import { BACK } from './card.mjs';
import { qrSVG } from './qr.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// the paper under it all: the game's, or none, the sheet's own
const PAPER = BACK.blank ? '#fff' : BACK.paper;
// a rim of paper round the letters, so they read over the lines
const rim = (r) => Array.from({ length: 16 }, (_, k) => `${(Math.cos(k * 0.3927) * r).toFixed(2)}mm ${(Math.sin(k * 0.3927) * r).toFixed(2)}mm ${(r * 0.7).toFixed(2)}mm ${PAPER}`).join(', ');

// the styles both faces want, once on the page
export const facesCSS = (card) => `
.face { position: absolute; overflow: hidden; background: ${PAPER}; width: ${card.w + 2 * card.bleed}mm; height: ${card.h + 2 * card.bleed}mm; }
.face > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.face .name { position: absolute; left: ${card.bleed + card.name.left}mm; bottom: ${card.bleed + card.name.bottom}mm; font-size: ${card.name.pt}pt; line-height: 1; white-space: nowrap; text-shadow: ${rim(card.name.pt / 21)}; }
.face .lines { position: absolute; inset: 0; width: 100%; height: 100%; }
.face .lines path { fill: none; stroke: currentColor; stroke-width: ${(0.25 * Math.sqrt(card.w / 148)).toFixed(3)}; stroke-linecap: round; stroke-linejoin: round; opacity: 0.85; }
.face .qr { position: absolute; }
.face .qr svg { display: block; width: 100%; height: auto; }
/* written on the line: the letters' foot on it */
.face .on-line { position: absolute; white-space: nowrap; transform: translateY(-100%); padding-bottom: ${(card.back.pt * 0.07).toFixed(2)}mm; font-size: ${card.back.pt}pt; line-height: 1; }`;

// The front: the picture over the whole card and its bleed, the village's
// name at the bottom left, over the meadow in front, in the picture's ink.
export const frontHTML = (card, src, name, { style = '', ink = BACK.ink } = {}) =>
  `<div class="face" style="${style};color:${ink}"><img src="${src}"><div class="name">${esc(name)}</div></div>`;

// The back, as a postcard's is, the left half left free to write on; a
// line down the middle; on the right, where the stamp goes, the link as
// a QR code, and on the address lines the game's name, where to get it
// and who made it. The lines drawn by hand, a little unsteady, as the
// game's are (each card's its own way: `seed`), in the ink of its front's
// picture (`ink`).
export function backHTML(card, { seed = 7, style = '', ink = BACK.ink } = {}) {
  const { w, h, bleed } = card, k = w / 148;
  const rnd = mulberry32(seed);
  const hand = (pts) => {
    const wob = 0.18 * Math.sqrt(k), out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / (12 * k)));
      for (let j = i ? 1 : 0; j <= n; j++) {
        const t = j / n, edge = j === 0 || j === n ? 0.3 : 1;
        out.push([x0 + (x1 - x0) * t + (rnd() - 0.5) * wob * edge, y0 + (y1 - y0) * t + (rnd() - 0.5) * wob * edge]);
      }
    }
    return `<path d="M${out.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L')}"/>`;
  };
  // (from the card's top left, as cut)
  const mid = w * 0.5;
  const right = [mid + 6 * k, w - 8 * k];
  const rows = [0.533, 0.667, 0.8].map((f) => f * h); // the address lines
  const q = card.back.qr;
  const stamp = [w - 8 * k - q, 8 * k]; // the QR's top left
  const lines = [hand([[mid, 12 * k], [mid, h - 12 * k]]), ...rows.map((y) => hand([[right[0], y], [right[1], y]]))];
  const room = right[1] - right[0] - 3 * k;
  return `<div class="face back" style="${style};color:${ink}" data-room="${room}">
<svg class="lines" viewBox="${-bleed} ${-bleed} ${w + 2 * bleed} ${h + 2 * bleed}">${lines.join('')}</svg>
<div class="qr" style="left:${bleed + stamp[0]}mm;top:${bleed + stamp[1]}mm;width:${q}mm">${qrSVG(BACK.url, { quiet: 0, ink })}</div>
${BACK.lines.map((t, i) => `<div class="on-line" style="left:${bleed + right[0] + 2 * k}mm;top:${bleed + rows[i]}mm">${esc(t)}</div>`).join('')}
</div>`;
}

// (run on the page) the game's paper taken out of the pictures, for a
// sheet of paper of its own to show through: each pixel divided by the
// picture's paper (the colour most of it is), what is left of the paper's
// grain lifted to white, the pen's strokes a little darker for it
const whiten = `window.whiten = async () => {
  for (const img of document.querySelectorAll('.face > img')) {
    await img.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [img.naturalWidth, img.naturalHeight];
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
    // the paper: the commonest of the light colours
    const count = new Map();
    for (let i = 0; i < d.length; i += 4 * 7) {
      if (d[i] + d[i + 1] + d[i + 2] < 540) continue;
      const key = (d[i] >> 2) << 12 | (d[i + 1] >> 2) << 6 | d[i + 2] >> 2;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
    const top = [...count].sort((a, b) => b[1] - a[1])[0][0];
    const paper = [(top >> 12 & 63) * 4 + 2, (top >> 6 & 63) * 4 + 2, (top & 63) * 4 + 2];
    for (let i = 0; i < d.length; i += 4) {
      for (let k = 0; k < 3; k++) d[i + k] = 255 * Math.min(1, d[i + k] / paper[k] / 0.93) ** 1.6;
    }
    g.putImageData(im, 0, 0);
    img.src = c.toDataURL('image/png');
    await img.decode();
  }
};`;

// (run on the page) a line longer than its line – the link – written
// smaller till it fits
export const fitScript = `<script>
${BACK.blank ? whiten : ''}
window.fit = () => {
  for (const back of document.querySelectorAll('.face.back')) {
    const room = back.dataset.room * 96 / 25.4;
    for (const el of back.querySelectorAll('.on-line')) {
      let pt = parseFloat(getComputedStyle(el).fontSize) * 0.75;
      while (el.offsetWidth > room && pt > 4) { pt -= 0.25; el.style.fontSize = pt + 'pt'; }
    }
  }
};
</script>`;
