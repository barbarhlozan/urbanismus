// The back of a photo turned over (ui/photoPrint.js, the showcase's last
// photo): a postcard's, in the pen – a line down the middle, on the left a
// few lines of handwriting that is only the look of it (loops and words,
// no letters), on the right the stamp's box and the address's lines.
// Every line is its own path (pathLength 1), so they can be written in one
// after another (motion.js drawOn).
//
//   postcardBack(w, h, seed)   an <svg> w × h px, its lines' paths in writing order

import { sketchLine, sketchSheet } from '../render/sketch.js';
import { smooth } from '../render/people.js';
import { mulberry32 } from '../core/random.js';

// The writing: how tall the small letters and the tall ones are, how far
// a loop goes on, the words' lengths and the gaps between them (px).
const HAND = { x: 5.5, tall: 11, step: [3.2, 5.2], word: [18, 58], gap: [7, 12], slant: 2.2 };

// A line of handwriting from x0 to x1 on baseline y: words of loops, a tall
// letter now and then, slanting forwards.
function scribble(x0, x1, y, rnd) {
  let d = '', x = x0;
  while (x < x1 - 14) {
    const end = Math.min(x1, x + HAND.word[0] + rnd() * (HAND.word[1] - HAND.word[0]));
    const pts = [[x, y]];
    let up = true;
    while (x < end) {
      x += HAND.step[0] + rnd() * (HAND.step[1] - HAND.step[0]);
      const h = up ? (rnd() < 0.14 ? HAND.tall : HAND.x) * (0.8 + rnd() * 0.35) : rnd() * 1.2;
      pts.push([x + (up ? HAND.slant : 0), y - h]);
      up = !up;
    }
    pts.push([x + 1.5, y - 1.5]);
    d += smooth(pts.map(([px, py]) => [Math.round(px * 10) / 10, Math.round(py * 10) / 10]), false);
    x += HAND.gap[0] + rnd() * (HAND.gap[1] - HAND.gap[0]);
  }
  return d;
}

export function postcardBack(w, h, seed = 1) {
  const rnd = mulberry32(seed);
  const pad = Math.max(16, w * 0.05), mid = w * 0.58;
  const paths = [];
  const pen = (d, cls = 'pc-pen') => paths.push(`<path class="${cls}" pathLength="1" d="${d}"/>`);
  // the message, on the left, its lines a little uneven
  const rows = Math.max(4, Math.min(8, Math.floor((h - 2 * pad) / 26)));
  const gapY = (h - 2 * pad) / (rows + 0.5);
  for (let i = 0; i < rows; i++) {
    const y = pad + gapY * (i + 1) + (rnd() - 0.5) * 2;
    const end = i === rows - 1 ? pad + (mid - 2 * pad) * (0.35 + rnd() * 0.3) : mid - pad - rnd() * 18;
    pen(scribble(pad + (i === 0 ? 0 : rnd() * 4), end, y, rnd));
  }
  // the line down the middle
  pen(sketchLine([mid, pad * 0.9], [mid, h - pad * 0.9], seed + 7, { bow: 1.2 }), 'pc-rule');
  // the stamp's box, top right, and the address on three ruled lines
  const sw = Math.min(64, w * 0.12), sh = sw * 1.18;
  pen(sketchSheet(w - pad - sw, pad, sw, sh, seed + 3, { amp: 1.2, step: 6 }), 'pc-rule');
  const ax = mid + pad * 0.8, aw = w - pad - ax;
  for (let i = 0; i < 3; i++) {
    const y = h * 0.52 + i * Math.min(34, h * 0.12);
    pen(sketchLine([ax, y], [ax + aw, y], seed + 11 + i, { bow: 0.6 }), 'pc-rule');
    pen(scribble(ax + 6, ax + aw * (0.55 + rnd() * 0.35), y - 4, rnd));
  }
  return `<svg class="postcard" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${paths.join('')}</svg>`;
}
