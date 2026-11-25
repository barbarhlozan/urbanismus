// The tiles of the paper's strokes (Hatching.tile), drawn off the page's
// thread: building one takes a good part of a second, and zooming asks for
// a new one every quarter of a doubling. Each comes back as an ImageBitmap.
//
//   { id, tier, hatch, px, width, q }  ->  { id, bitmap, size } (or { id, error })

import { hatchTileLines } from '../hatch.js';
import { brushPath2D } from '../brush.js';

onmessage = ({ data: { id, tier, hatch, px, width, q } }) => {
  try {
    const { d, size } = hatchTileLines(tier, hatch, px);
    const n = Math.max(1, Math.min(4096, Math.round(size * q)));
    // (on the CPU, as Hatching.tile's own: see there)
    const off = new OffscreenCanvas(n, n), c = off.getContext('2d', { willReadFrequently: true });
    c.scale(n / size, n / size);
    const brushed = brushPath2D(d, width);
    c.fillStyle = c.strokeStyle = '#fff';
    c.lineWidth = width;
    c.lineCap = c.lineJoin = 'round';
    if (brushed) c.fill(brushed);
    else c.stroke(new Path2D(d));
    const bitmap = off.transferToImageBitmap();
    postMessage({ id, bitmap, size, n }, [bitmap]);
  } catch (e) {
    postMessage({ id, error: String(e) });
  }
};
