// The night drawn with WebGL2 (gl/hatching.js): the paper rubbed over with
// the side of a pencil, as much as the hour has it, and the lights left out
// (lights.js). On the ground (under what moves) the lamps' pools, the
// windows' light and the beams ahead of what moves are left out; over the
// objects the night lies only on them – their outlines from the furthest to
// the nearest, each with its own lit windows and lamp heads left out after
// it, so a house hides the windows behind it. Which is which goes into a
// mask, drawn in that order, and the night is drawn through it.
//
// A canvas in the map's wrapper (as gl/shadows.js), drawn for the camera
// as it is, every frame something changes – the beams move
// every frame – which costs the GPU a full-canvas pass and nothing more.
//
//   const n = GLNight.make(canvas)          (null without WebGL2)
//   n.draw(view, { dark, lit, hatch, lights, sheet, beams })   on the ground
//   n.draw(view, { dark, lit, hatch, cover })                  over the objects

import { rgb } from './common.js';
import { THEME } from '../../theme.js';
import { Hatching, Pieces, meshOf } from './hatching.js';
import { NIGHT, softFan } from '../lights.js';
import { canvasDpr } from '../dpr.js';

// The steps the dark and the lights go by (each a new picture): too small to see.
const STEP = 1 / 256;
const ID = [1, 0, 0, 1, 0, 0];
const mid2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

export class GLNight {
  static make(canvas) {
    const h = Hatching.make(canvas);
    return h ? new GLNight(h) : null;
  }

  constructor(h) {
    this.h = h;
    this.canvas = h.canvas;
    this.maskBuf = h.buffer();
    this.beamBuf = h.buffer();
    this.drawnKey = null;
    this.empty = true;
  }

  // One frame. `view`: the camera's view and the wrapper ({ zoom, panX,
  // panY, ox, oy, W, H }); `dark` how dark, `lit` how far up the lights are
  // (0 … 1); `hatch` the paper's strokes. On the ground: `lights` (lights.js
  // triangles, scene px), turned by `sheet` (a DOMMatrix, mid-turn);
  // `beams` polygons in scene px. Over the objects: `cover`, from the
  // furthest to the nearest: an outline's path data ([data, how much], the
  // mist as it comes), or a light's triangles.
  draw(view, { dark = 0, lit = 1, hatch, lights = null, sheet = null, beams = [], cover = null }) {
    const { h } = this;
    dark = Math.round(dark / STEP) * STEP;
    lit = Math.round(lit / STEP) * STEP;
    if (dark <= 0 || !hatch) {
      if (!this.empty) {
        // (by day a pixel's canvas: two of these, each the window and its
        // overscan, are a lot of memory on a phone)
        h.size(1, 1);
        h.clear();
        this.empty = true;
      }
      this.masked = this.drawnKey = null;
      return;
    }
    const dpr = canvasDpr();
    const w = Math.round((view.W + 2 * view.ox) * dpr), hgt = Math.round((view.H + 2 * view.oy) * dpr);
    const base = [dpr * view.zoom, dpr * (view.panX + view.ox), dpr * (view.panY + view.oy)];
    // the mask: what is left out, in order
    const sheetM = sheet ? [sheet.a, sheet.b, sheet.c, sheet.d, sheet.e, sheet.f] : ID;
    const beamsKey = cover ? '' : JSON.stringify(beams);
    const resized = h.canvas.width !== w || h.canvas.height !== hgt;
    h.size(w, hgt);
    const was = this.masked ?? {};
    const shapesChanged = resized || cover !== was.cover || lights !== was.lights || `${sheetM}` !== was.sheet;
    const maskChanged = shapesChanged || lit !== was.lit || beamsKey !== was.beams || `${base}` !== was.base;
    if (maskChanged) {
      this.masked = { cover, lights, lit, sheet: `${sheetM}`, beams: beamsKey, base: `${base}` };
      // (the lights kept until they change, the beams laid every time)
      if (shapesChanged) {
        const p = new Pieces();
        for (const s of cover ?? []) {
          if (typeof s === 'string') p.shape(meshOf('fill', s), sheetM);
          else if (typeof s[0] === 'string') p.shape(meshOf('fill', s[0]), sheetM, 1, 0, s[1]);
          else p.soft(s, sheetM);
        }
        for (const s of cover ? [] : lights ?? []) p.soft(s, sheetM, NIGHT.bright);
        h.load(this.maskBuf, p);
      }
      const b = new Pieces();
      for (const poly of cover ? [] : beams) b.soft(softFan(mid2(poly[0], poly[poly.length - 1]), poly, NIGHT.beam), ID, NIGHT.bright);
      h.load(this.beamBuf, b);
      h.mask([this.maskBuf, this.beamBuf], base, cover ? 0 : 1, lit);
    }
    const ink = THEME.palette.detail;
    const look = `${dark}|${ink}|${hatch.angle}`;
    if (!maskChanged && look === this.drawnKey) return;
    this.drawnKey = look;
    this.empty = false;
    h.clear();
    h.sheet({ base, dark, colour: rgb(ink), angle: hatch.angle, zoom: view.zoom });
  }
}
