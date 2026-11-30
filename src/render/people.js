// People close up: little pen figures drawn freehand – a coat (or a skirt,
// a short jacket over trousers) as a lumpy rounded shape, a head as a rough
// round, open or inked in, legs as two strokes of their own lengths, and
// some carry an inked-in bag; in the rain an umbrella over the head
// (umbrella()), open or inked in. Each body is a build (BUILDS): tall and
// thin, stout, a long coat to the calves, a wide skirt, stooped, a short
// jacket with long legs, a child – what they wear decides how much leg
// shows. They face the viewer like the map's other glyphs; the renderer
// mirrors them to face the way they walk. A cyclist is the same figure sat
// upright on an old village bike (a Ukrajina: a man's diamond frame with a
// carrier, or a woman's step-through), legs down to the pedals, an arm out
// to the swept-back bars; the bike is set along the way it rides, its
// wheels upright discs that narrow to a line seen end on. In a canoe
// (canoeSVG), one or two of them seated, paddling. At a fire
// (src/sim/fire.js) they carry a bucket, throw it, or hold the hose
// (carried()), always out on their right: the renderer mirrors them to
// face the fire.
//
// Drawn in scene px around the figure's ground point. PEOPLE.bodies
// variants per kind, picked by the agent's id; the cyclists' bikes come in
// VEHICLES.headings directions. Everything is cached.

import { mulberry32 } from '../core/random.js';
import { convexHull } from '../core/geom2d.js';
import { VEHICLES, headingIndex } from './vehicles.js';

export const PEOPLE = {
  bodies: 24,    // body shapes to pick from (BUILD_ORDER round twice, each its own hand)
  height: 2.5,   // a walker's height to the top of the head, scene px
  scale: 1.15,   // drawn this many times as big, its pen as it is (tried in labs/pencil-lab.html):
                 // a little over a person's height, so they don't get lost by the houses
  legs: 0.22,    // share of the height that is legs, for a plain build
  wobble: 0.02,  // how far each point of an outline strays, a share of the height
  lumpy: 0.18,   // how far a head strays from round
  wheel: 0.07,   // grid units between a bike's wheel centres
};

// The builds: height (× PEOPLE.height), half width at the shoulders and
// the hem (× that) as shares of the height, legs (× PEOPLE.legs), how
// round the shoulders, a belly, a stoop.
const BUILDS = {
  thin:    { h: 1.08, w: 0.13, hem: 1,    legs: 1.25, up: 0.5 },
  stout:   { h: 0.9,  w: 0.27, hem: 0.95, legs: 0.8,  up: 0.9, belly: 0.06 },
  coat:    { h: 1,    w: 0.19, hem: 1.15, legs: 0.6,  up: 0.5 },  // a long coat to the calves
  skirt:   { h: 0.95, w: 0.16, hem: 1.6,  legs: 1,    up: 0.5 },
  stooped: { h: 0.92, w: 0.2,  hem: 1,    legs: 0.85, up: 1, lean: 0.09, stoop: 0.05 },
  jacket:  { h: 1,    w: 0.19, hem: 0.9,  legs: 1.6,  up: 0.5 },  // a short jacket, trousers
  plain:   { h: 1,    w: 0.19, hem: 1,    legs: 1,    up: 0.5 },
  child:   { h: 0.62, w: 0.2,  hem: 1,    legs: 1.1,  up: 0.4, head: 1.35 },
};
const BUILD_ORDER = ['thin', 'stout', 'coat', 'skirt', 'stooped', 'plain', 'jacket', 'skirt', 'coat', 'thin', 'stout', 'child'];
const buildOf = (variant) => BUILD_ORDER[variant % BUILD_ORDER.length];

const r2 = (n) => Math.round(n * 100) / 100;
const COS30 = Math.cos(Math.PI / 6);
const P = ([x, y]) => `${r2(x)} ${r2(y)}`;

// A smooth curve through points (Catmull-Rom as cubic Béziers), closed or
// open – the figures' hand, shared with the animals (deer.js, livestock.js).
export function smooth(pts, closed) {
  const n = pts.length;
  const at = (i) => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
  let d = `M${P(pts[0])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    d += `C${P([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6])} ${P([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6])} ${P(p2)}`;
  }
  return closed ? `${d}Z` : d;
}

// A rough round of `n` points about (cx, cy), each off by up to `lump`.
export function lumpyRound(rnd, cx, cy, rx, ry, lump, n) {
  const a0 = rnd() * Math.PI * 2, pts = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.5, k = 1 + (rnd() * 2 - 1) * lump;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return smooth(pts, true);
}

// Which body an agent gets (by its id).
export function bodyFor(id) {
  let h = 0x811c9dc5;
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return (h >>> 5) % PEOPLE.bodies;
}

// A body's build, for those who draw it otherwise than the map (the
// photos' sketches): its height (× a grown-up's), half width at the
// shoulders and the hem as shares of its height.
export function buildFor(variant) {
  const b = BUILDS[buildOf(variant)];
  return { h: b.h, w: b.w, hem: b.hem };
}

// How people are sketched, in the photos (photo.js) and close up on the map
// (labs/photo-people-lab.html tries it live): `pen` the photo's lines' and
// `foot` its feet's weight (× the photo's pencil); in shares of a person's
// height each leg's width at the knee, from `legs` for the slightest build
// to `legsStout` for the stoutest, `shoulders` half the shoulders, `head`
// its radius.
export const SKETCH = { pen: 1.85, foot: 1.9, legs: 0.04, legsStout: 0.07, shoulders: 0.121, head: 0.064 };

// A walker `h` tall on its feet at (sx, sy), `face` the way it goes across
// (±1), as an architect sketches people into a street. No outline round it,
// no neck: each side one line, from the shoulder down the coat and on down
// the outside of the leg to the ankle, the inside of each leg another, the
// head a blot just over the shoulders, a dark foot under each leg – one a
// step ahead. A long coat or a skirt comes out wider and the legs start
// under it. Inside its lines it is paper (`fill`), hiding what's behind it.
// Returns the path data and where the head and the shoulders are.
export function sketchFigure(rnd, sx, sy, h, build, face) {
  const long = build.hem > 1.1;
  const s = Math.min(1.3, Math.max(0.8, build.w / 0.19)), j = h * 0.015;
  const lean = face * h * (0.01 + rnd() * 0.02);  // the top a little ahead, walking
  const X = (x, y) => sx + x * h + lean * (-y);   // (x, y in shares of the height, y up negative)
  const at = (x, y) => [X(x, y) + (rnd() - 0.5) * j, sy + y * h + (rnd() - 0.5) * j];
  const sw = SKETCH.shoulders * s, hemY = long ? -0.28 : -0.47, hw = (long ? 0.085 * build.hem : 0.075) * s * SKETCH.shoulders / 0.1;
  // (the builds run from thin, 0.13 wide, to stout, 0.27)
  const leg = SKETCH.legs + (SKETCH.legsStout - SKETCH.legs) * Math.min(1, Math.max(0, (build.w - 0.13) / 0.14)), gap = 0.008;
  const fore = face * (0.045 + rnd() * 0.035), back = -face * (0.015 + rnd() * 0.02);
  const [ankleL, ankleR] = fore < back ? [fore, back] : [back, fore];
  const side = (k, ankle) => [
    at(k * 0.035, -0.87), at(k * sw, -0.81), at(k * sw * 1.03, -0.64), at(k * hw, hemY),
    ...(long ? [at(k * (gap + leg * 1.2), hemY + 0.015)] : []),
    at(ankle * 0.5 + k * (gap + leg), -0.24), at(ankle + k * leg * 0.6, -0.03),
  ];
  const inner = (k, ankle) => [at(k * gap, long ? hemY + 0.015 : -0.45), at(ankle * 0.5 + k * gap * 0.5, -0.24), at(ankle - k * leg * 0.35, -0.03)];
  const sL = side(-1, ankleL), sR = side(1, ankleR), iL = inner(-1, ankleL), iR = inner(1, ankleR);
  // the paper: down one side, up the inside of that leg, down the other's,
  // up the other side
  const on = (d) => `L${d.slice(1)}`;
  const fill = `${smooth(sL, false)}${on(smooth([...iL].reverse(), false))}${on(smooth(iR, false))}${on(smooth([...sR].reverse(), false))}Z`;
  const lines = `${smooth(sL, false)}${smooth(sR, false)}${smooth(iL, false)}${smooth(iR, false)}`;
  // the feet: a short stroke each, pointing the way it goes
  // (absolute points only: the boil moves each, agentCanvas.js wobbled)
  const feet = [ankleL, ankleR].map((a) => `M${r2(X(a, 0))} ${r2(sy - h * 0.012)}L${r2(X(a, 0) + face * h * 0.04)} ${r2(sy - h * 0.012)}`).join('');
  return { fill, lines, feet, head: [X(face * 0.012, -0.92), sy - h * 0.92, h * SKETCH.head], shoulders: [sL[1], sR[1]], sw: sw * h };
}

// A figure standing on (ox, bottom), about `height` tall to the top of its
// head (its build makes it taller or shorter), as [class, d] parts – with
// `.shoulder` (the front of its shoulders: [x, y, half width]) and
// `.shoulders` ([left, right] points, for an arm). Seeded by `variant`.
// `seated`: no legs, nothing carried; `bag`: false with the hands full;
// `wide`: shoulders and head this much bigger for the height (one sat
// down: as broad as stood up, only shorter).
function figure(variant, height, bottom = 0, seated = false, ox = 0, bag = true, wide = 1) {
  const rnd = mulberry32(variant * 2654435761 + 23);
  const range = (a, b) => a + rnd() * (b - a);
  const name = buildOf(variant), b = BUILDS[name];
  const h = height * b.h;
  const jit = () => h * PEOPLE.wobble * range(-1, 1); // a hand's wobble
  const at = ([x, y]) => [x + ox, y + bottom];
  const parts = [];

  const leg = seated ? 0 : h * PEOPLE.legs * b.legs * range(0.9, 1.1);
  const base = -leg;                                     // the coat's hem
  const w = h * b.w * range(0.9, 1.1) * (seated ? 0.85 : 1) * wide; // half the shoulders' width
  const foot = w * b.hem * range(0.88, 1.12);            // half the hem's
  const lean = h * (b.lean ?? range(-0.04, 0.04));       // the top a touch off the base
  const r = h * range(0.095, 0.12) * (b.head ?? 1) * wide;
  const top = -h + h * (b.stoop ?? 0), hx = lean + h * (b.stoop ?? 0);
  const sh = top + 2 * r + h * (b.stoop ? -0.02 : range(0.01, 0.04)); // the shoulders' line

  // the coat, round from the left shoulder: rounded shoulders, sides a
  // little out (a belly), the hem
  const wl = w * range(0.82, 1.05), wr = w * range(0.82, 1.05), up = h * 0.06 * b.up;
  const mid = (sh + base) / 2, belly = h * (b.belly ?? 0);
  const coat = [
    [lean - wl + jit(), sh + up * range(0.5, 1) + jit()], [lean - wl * 0.45 + jit(), sh - up * 0.2 + jit()],
    [lean + wr * 0.45 + jit(), sh - up * 0.2 + jit()], [lean + wr + jit(), sh + up * range(0.5, 1) + jit()],
    [(lean + wr + foot) / 2 + belly + jit(), mid + jit()], [foot + jit(), base + jit() * 0.5], [jit(), base + jit() * 0.4],
    [-foot * range(0.92, 1.08) + jit(), base + jit() * 0.5], [(lean - wl - foot) / 2 - belly + jit(), mid + jit()],
  ];
  if (!seated) return sketched(variant, rnd, h, b, bottom, ox, bag);
  parts.push(['fig-body', smooth(coat.map(at), true)]);
  // the head, open or inked in
  const [cx, cy] = at([hx, top + r]);
  parts.push([rnd() < 0.5 ? 'fig-ink' : 'fig-body', lumpyRound(rnd, cx, cy, r * 0.95, r * 1.05, PEOPLE.lumpy, 7)]);

  if (!seated) {
    // two legs, a little bowed and splayed, not the same: closer under a
    // skirt or a coat, apart in trousers
    const gap = Math.min(foot, w) * (name === 'jacket' ? 0.55 : 0.4);
    let d = '';
    for (const s of [-1, 1]) {
      const x0 = s * gap * range(0.7, 1.3), x1 = x0 + s * leg * range(0, 0.18);
      d += smooth([[x0, base - h * 0.01], [(x0 + x1) / 2 + jit() * 0.6, base / 2], [x1, h * range(-0.02, 0.01)]].map(at), false);
    }
    parts.push(['fig-line', d]);
    // some carry a bag at one side
    if (name !== 'child' && rnd() < 0.3 && bag) { // (not with a hand full)
      const side = rnd() < 0.5 ? -1 : 1;
      const [bx, by] = at([side * (foot + h * 0.05), base - h * 0.14]);
      parts.push(['fig-ink', lumpyRound(rnd, bx, by, h * 0.055, h * 0.075, 0.2, 5)]);
    }
  }
  parts.shoulder = [ox + lean, bottom + sh + (base - sh) * 0.15, w];
  parts.shoulders = [at([lean - wl, sh + up]), at([lean + wr, sh + up])];
  return parts;
}

// A figure on its feet, sketched as in the photos (sketchFigure), facing
// right (the map mirrors one going left); a bag at one side for some.
function sketched(variant, rnd, h, b, bottom, ox, bag) {
  const f = sketchFigure(rnd, ox, bottom, h, b, 1);
  const parts = [['fig-fill', f.fill], ['fig-side', f.lines], ['fig-foot', f.feet], ['fig-ink', lumpyRound(rnd, f.head[0], f.head[1], f.head[2] * 0.85, f.head[2], 0.15, 6)]];
  if (buildOf(variant) !== 'child' && rnd() < 0.3 && bag) { // (not with a hand full)
    const side = rnd() < 0.5 ? -1 : 1;
    parts.push(['fig-ink', lumpyRound(rnd, ox + side * (f.sw + h * 0.04), bottom - h * 0.5, h * 0.05, h * 0.07, 0.2, 5)]);
  }
  parts.shoulder = [ox, bottom - h * 0.78, f.sw];
  parts.shoulders = f.shoulders;
  return parts;
}

// An umbrella held up over a figure's head, to one side: a dome with a
// scalloped rim, on a handle that comes down to the hand at the body's side.
function umbrella(variant, height, parts) {
  const rnd = mulberry32(variant * 2246822519 + 5);
  const [sx, sy, w] = parts.shoulder;
  const side = rnd() < 0.5 ? -1 : 1;
  const cx = sx + side * w * 1.05, hand = sy + height * 0.12;
  const uw = height * (0.34 + rnd() * 0.06), rim = -height * (1.14 + rnd() * 0.05), rise = height * 0.2;
  const pt = (x, y) => `${r2(x)} ${r2(y)}`;
  let d = `M${pt(cx - uw, rim)}A${r2(uw)} ${r2(rise)} 0 0 1 ${pt(cx + uw, rim)}`;
  for (let i = 2; i >= 0; i--) { // three scallops back along the rim
    const x0 = cx - uw + (2 * uw * (i + 1)) / 3, x1 = cx - uw + (2 * uw * i) / 3;
    d += `Q${pt((x0 + x1) / 2, rim - rise * 0.3)} ${pt(x1, rim)}`;
  }
  parts.push(['fig-line', `M${pt(cx, rim - rise)}L${pt(cx, hand)}`]);
  parts.push([rnd() < 0.5 ? 'fig-ink' : 'fig-body', `${d}Z`]);
}

// What a figure holds, out on its right (+x): in the village a 'hoe'
// leant on, a 'basket' for mushrooms on the arm, or a 'chair' to sit out on; at a fire a 'bucket' hanging
// from the hand, 'throw' swung up in front with the water flying out of
// it, 'hose' the branch pipe held level in both hands and its jet arcing
// out and down.
function carried(variant, height, parts, what) {
  const rnd = mulberry32(variant * 3266489917 + 7);
  const [sx, sy, w] = parts.shoulder;
  const pt = (x, y) => `${r2(x)} ${r2(y)}`;
  const bw = height * 0.09, bh = height * 0.12; // the bucket: a little tub, wider at the top
  const tub = (x, y, tilt) => {
    const c = Math.cos(tilt), s = Math.sin(tilt);
    const at = (u, v) => pt(x + u * c - v * s, y + u * s + v * c);
    return `M${at(-bw, 0)}L${at(bw, 0)}L${at(bw * 0.75, bh)}L${at(-bw * 0.75, bh)}Z`;
  };
  if (what === 'bucket') {
    const hx = sx + w * 1.15, hy = sy + height * 0.22;
    parts.push(['fig-line', `M${pt(sx + w * 0.9, sy)}L${pt(hx, hy)}`]); // the arm down
    parts.push(['fig-body', tub(hx, hy + height * 0.02, 0)]);
    parts.push(['fig-line', `M${pt(hx - bw, hy + height * 0.02)}Q${pt(hx, hy - height * 0.06)} ${pt(hx + bw, hy + height * 0.02)}`]); // the handle
  } else if (what === 'throw') {
    const hx = sx + w + height * 0.16, hy = sy - height * 0.04;
    parts.push(['fig-line', `M${pt(sx + w * 0.8, sy)}L${pt(hx, hy)}M${pt(sx + w * 0.6, sy + height * 0.06)}L${pt(hx - bw * 0.3, hy + bh * 0.8)}`]);
    parts.push(['fig-body', tub(hx + bw * 0.4, hy - bh * 0.3, -1.1)]);
    // the water, out of its mouth and falling away
    const mx = hx + bw * 1.3, my = hy - bh * 0.9, k = 0.8 + rnd() * 0.4;
    parts.push(['fig-line', `M${pt(mx, my)}Q${pt(mx + height * 0.25 * k, my - height * 0.12)} ${pt(mx + height * 0.42 * k, my + height * 0.2)}`
      + `M${pt(mx + height * 0.08, my + height * 0.05)}Q${pt(mx + height * 0.24 * k, my - height * 0.02)} ${pt(mx + height * 0.33 * k, my + height * 0.25)}`]);
  } else if (what === 'hoe') {
    // a hoe (motyka) held out in front, its blade down on the ground, the
    // handle up past the shoulder: leant on between strokes
    const gx = sx + w + height * 0.3, top = [sx + w * 0.5, sy - height * 0.16];
    parts.push(['fig-line', `M${pt(sx + w * 0.8, sy + height * 0.02)}L${pt(sx + w + height * 0.07, sy + height * 0.1)}`]); // the arm to it
    parts.push(['fig-line', `M${pt(...top)}Q${pt((top[0] + gx) / 2 + height * 0.02, (top[1] - height * 0.02) / 2)} ${pt(gx, -height * 0.04)}`]);
    parts.push(['fig-ink', `M${pt(gx + height * 0.02, -height * 0.07)}L${pt(gx - height * 0.1, -height * 0.03)}L${pt(gx - height * 0.09, height * 0.01)}L${pt(gx + height * 0.01, -height * 0.02)}Z`]); // the blade, turned back towards them
  } else if (what === 'chair') {
    // a chair (židle) carried out to sit on: hung from the hand by its back
    const hx = sx + w * 1.1, hy = sy + height * 0.2;
    parts.push(['fig-line', `M${pt(sx + w * 0.9, sy)}L${pt(hx, hy)}`]); // the arm down
    parts.push(['fig-line', chair(rnd, hx - height * 0.02, hy - height * 0.03, height * 0.16)]);
  } else if (what === 'basket') {
    // a wicker basket (košík) on the arm: a deep round body, a band of
    // weave, the handle arched over it
    const hx = sx + w * 1.05, hy = sy + height * 0.2, bw2 = height * 0.12, bh2 = height * 0.13;
    parts.push(['fig-line', `M${pt(sx + w * 0.9, sy)}L${pt(hx, hy - height * 0.02)}`]); // the arm down
    const body = [[hx - bw2, hy], [hx + bw2, hy - height * 0.005], [hx + bw2 * 0.8, hy + bh2], [hx - bw2 * 0.75, hy + bh2 * 1.02]];
    parts.push(['fig-body', `M${body.map((p) => pt(...p)).join('L')}Z`]);
    parts.push(['fig-line', `M${pt(hx - bw2 * 0.9, hy + bh2 * 0.45)}L${pt(hx + bw2 * 0.9, hy + bh2 * 0.42)}`
      + `M${pt(hx - bw2 * 0.85, hy)}Q${pt(hx, hy - height * 0.17)} ${pt(hx + bw2 * 0.85, hy)}`]);
  } else if (what === 'hose') {
    const hy = sy + height * 0.08, nx = sx + w + height * 0.28;
    parts.push(['fig-line', `M${pt(sx + w * 0.8, sy + height * 0.02)}L${pt(nx - height * 0.08, hy)}M${pt(sx + w * 0.4, sy + height * 0.12)}L${pt(nx - height * 0.16, hy + height * 0.02)}`]);
    parts.push(['fig-ink', `M${pt(sx + w * 0.6, hy - height * 0.025)}L${pt(nx, hy - height * 0.012)}L${pt(nx, hy + height * 0.012)}L${pt(sx + w * 0.6, hy + height * 0.03)}Z`]); // the branch pipe
    // the hose itself, down in front to the ground and away behind the feet
    parts.push(['fig-line', `M${pt(sx + w * 0.6, hy + height * 0.02)}Q${pt(sx + w * 1.5, hy + height * 0.3)} ${pt(sx + w * 0.6, -height * 0.01)}L${pt(sx - w * 2.6, height * 0.01)}`]);
    // the jet: up a little, out and falling, breaking up at its end
    const k = 0.9 + rnd() * 0.3, ex = nx + height * 0.85 * k, ey = hy + height * 0.3;
    parts.push(['fig-line', `M${pt(nx, hy)}Q${pt(nx + height * 0.45 * k, hy - height * 0.32)} ${pt(ex, ey)}`
      + `M${pt(ex + height * 0.05, ey + height * 0.06)}L${pt(ex + height * 0.08, ey + height * 0.13)}M${pt(ex - height * 0.06, ey + height * 0.08)}L${pt(ex - height * 0.05, ey + height * 0.14)}`]);
  }
}

// A kitchen chair (židle) side on, its seat towards +x, as one line: the
// back from its top (x, y) down to the back leg, the seat out `s` long
// and the front leg down; each a hair off true (`rnd`).
function chair(rnd, x, y, s) {
  const j = () => s * 0.06 * (rnd() * 2 - 1);
  const back = s * 1.55, leg = s * 1.1;
  const st = [x + s * 0.12, y + back]; // the seat's back corner: the back leans a touch
  const ft = [st[0] + s, st[1] + j()];
  return smooth([[x + j(), y], [(x + st[0]) / 2 + j(), (y + st[1]) / 2], st, [st[0] + j() * 0.5, st[1] + leg]], false)
    + smooth([[st[0], st[1]], [(st[0] + ft[0]) / 2, (st[1] + ft[1]) / 2 + j()], ft, [ft[0] + j() * 0.5, ft[1] + leg]], false)
    + smooth([[x + j(), y + back * 0.3], [x + s * 0.5, y + back * 0.3 + j()]], false); // a rail across the back
}

// Sat out on a chair carried from the house (sim: AgentSystem.startSit),
// facing us as every figure: the chair's back and legs behind, the figure
// on its seat without its legs, and its legs down from the hem, knees a
// little apart. Each line a hair off true.
function sitting(variant, height) {
  const rnd = mulberry32(variant * 1597334677 + 11);
  const range = (a, b) => a + rnd() * (b - a);
  const jit = () => height * PEOPLE.wobble * range(-1, 1);
  const seat = height * 0.2, cw = height * range(0.15, 0.18), back = height * range(0.3, 0.36);
  const line = (pts) => smooth(pts.map(([x, y]) => [x + jit() * 0.5, y + jit() * 0.5]), false);
  // the back: two posts up and a rail across; the legs, the far ones shorter
  let d = '';
  for (const s of [-1, 1]) d += line([[s * cw * 0.8, -seat], [s * cw * 0.82, -seat - back * 0.5], [s * cw * 0.84, -seat - back]])
    + line([[s * cw * 0.72, -seat], [s * cw * 0.72, -height * 0.04]]) + line([[s * cw, -seat], [s * cw * 1.02, 0]]);
  d += line([[-cw * 0.86, -seat - back * 0.95], [0, -seat - back * 1.02], [cw * 0.86, -seat - back * 0.95]]);
  const parts = [['fig-line', d]];
  parts.push(...figure(variant, height * 0.6, -seat, true, 0, true, 1.4));
  // the seat's front edge, under the coat's hem
  d = line([[-cw, -seat], [0, -seat + height * 0.005], [cw, -seat]]);
  // the legs
  const gap = height * range(0.04, 0.06);
  for (const s of [-1, 1]) d += line([[s * gap, -seat], [s * gap * range(1.3, 1.7), -seat * 0.5], [s * gap * range(1.1, 1.4), 0]]);
  parts.push(['fig-line', d]);
  return parts;
}

const svgOf = (parts) => parts.map(([cls, d]) => `<path class="${cls}" d="${d}"/>`).join('');

const cache = new Map();

// Inner SVG of a walker (body variant `variant`).
// `rain`: under an umbrella; `carry`: what it holds (carried()), or 'sit':
// sat on a chair (sitting()).
export function walkerSVG(variant, rain = false, carry = null) {
  const key = `w${variant}${rain ? 'u' : ''}${carry ?? ''}`;
  if (!cache.has(key)) {
    const parts = carry === 'sit' ? sitting(variant, PEOPLE.height) : figure(variant, PEOPLE.height, 0, false, 0, !carry);
    if (carry && carry !== 'sit') carried(variant, PEOPLE.height, parts, carry);
    else if (rain) umbrella(variant, PEOPLE.height, parts);
    cache.set(key, svgOf(parts));
  }
  return cache.get(key);
}

// Inner SVG of a cyclist riding towards `heading` (a VEHICLES.headings
// index) for `camera`: an old upright bike after the pen sketch – two
// wheels, upright discs along the way (round seen side on, a line seen end
// on), mudguards over them, the frame (a man's diamond, or a woman's
// step-through for a skirt or a coat), a carrier at the back, bars swept
// back – and the figure sat upright on the saddle, its legs down to the
// pedals (each rider's pedals somewhere else round), an arm to the bars.
// Every line a hair off true, as the figures.
export function cyclistSVG(camera, heading, variant) {
  // (by the heading on screen: on the ground plus the view's turn)
  const seen = headingIndex((heading / VEHICLES.headings) * Math.PI * 2 + camera.angle);
  const key = `c${variant}|${seen}|${camera.tile}`;
  if (cache.has(key)) return cache.get(key);
  const rnd = mulberry32(variant * 911 + seen * 7 + 3);
  const range = (a, b) => a + rnd() * (b - a);
  const H = PEOPLE.height, jit = (s = 1) => H * 0.012 * s * range(-1, 1);
  const a = (seen / VEHICLES.headings) * Math.PI * 2, half = PEOPLE.wheel / 2;
  const [rx, ry] = [Math.cos(a) * half, Math.sin(a) * half];
  const [dx, dy] = [(rx - ry) * COS30 * camera.tile, (rx + ry) * 0.5 * camera.tile];
  const wr = H * 0.19;
  // a wheel's round in its own plane: `ex, ey` along the bike (at full
  // length side on, nothing end on), up the screen across it
  const side = half * COS30 * camera.tile * Math.SQRT2;
  const [ex, ey] = [dx / side, dy / side];
  // a point `t` of the way from the middle to the front hub (-1 the back
  // one), `h` above the ground
  const at = (t, h) => [t * dx, t * dy - h];
  // a frame line through points, each a hair off, bowed a little between
  const line = (...pts) => {
    const q = pts.map(([t, h]) => { const [x, y] = at(t, h); return [x + jit(), y + jit()]; });
    const all = [];
    q.forEach((p, i) => { if (i) all.push([(q[i - 1][0] + p[0]) / 2 + jit(0.7), (q[i - 1][1] + p[1]) / 2 + jit(0.7)]); all.push(p); });
    return smooth(all, false);
  };
  // part of a wheel's round about (cx, cy), radius r, angles up from the front
  const round = ([cx, cy], r, from = 0, to = Math.PI * 2, n = 8) => {
    const closed = to - from >= Math.PI * 2 - 1e-6, a0 = closed ? rnd() * Math.PI * 2 : 0, pts = [];
    for (let i = 0; i < (closed ? n : n + 1); i++) {
      const t = a0 + from + ((to - from) * i) / n, k = r * (1 + range(-0.05, 0.05));
      pts.push([cx + Math.cos(t) * k * ex, cy + Math.cos(t) * k * ey - Math.sin(t) * k]);
    }
    return smooth(pts, closed);
  };
  const name = buildOf(variant), woman = name === 'skirt' || name === 'coat';
  const back = [-1, wr], front = [1, wr], crank = [-0.12, wr * 0.9];
  const seat = [-0.42, wr * 2.45], head = [0.6, wr * 2.45], low = [0.66, wr * 2];
  const saddle = [-0.42, wr * 2.75], bars = [0.36, wr * 3.35];
  const B = at(...back), F = at(...front);
  const parts = [['fig-wheel', round(B, wr) + round(F, wr) + round(B, wr * 1.18, 0.12 * Math.PI, 0.88 * Math.PI, 5) + round(F, wr * 1.18, 0.12 * Math.PI, 0.88 * Math.PI, 5)]];
  let frame = line(back, crank, seat, back) + line(low, front) + line(seat, saddle);
  frame += woman ? line(head, [0.15, wr * 1.2], crank) + line(head, low) : line(seat, head, low, crank);
  frame += line(head, [0.58, wr * 3.2], [0.5, wr * 3.38], bars);  // the stem, the bars swept back
  frame += line(seat, [-0.95, wr * 2.25], [-1.1, wr * 2.2]);      // the carrier
  parts.push(['fig-line', frame]);
  const [sx, sy] = at(...saddle), fwd = Math.sign(dx) || 1;
  parts.push(['fig-ink', smooth([[sx - fwd * 0.35, sy - 0.02], [sx + fwd * 0.12, sy - 0.07], [sx + fwd * 0.22, sy + 0.04], [sx - fwd * 0.3, sy + 0.08]], true)]);
  // the rider, sat a touch forward
  const ox = sx + fwd * 0.05, oy = sy - 0.05;
  const f = figure(variant, H * (name === 'child' ? 0.75 : 0.62), oy, true, ox);
  // legs from the hip down to the pedals (round the crank in the wheels'
  // plane), the knee bent forward: the far one under the body
  const [cx, cy] = at(...crank), pr = wr * 0.42, phase = range(0, Math.PI * 2);
  const leg = (ang) => {
    const pedal = [cx + Math.cos(ang) * pr * ex, cy + Math.cos(ang) * pr * ey - Math.sin(ang) * pr * 0.6];
    const hip = [ox + fwd * 0.05, oy - 0.05];
    const len = Math.hypot(pedal[0] - hip[0], pedal[1] - hip[1]), bend = Math.max(0, H * 0.42 - len) * 0.9 + H * 0.04;
    const knee = [(hip[0] + pedal[0]) / 2 + ex * bend + jit(0.5), (hip[1] + pedal[1]) / 2 + ey * bend - bend * 0.4];
    return smooth([hip, knee, pedal], false);
  };
  parts.push(['fig-line', leg(phase + Math.PI)], ...f, ['fig-line', leg(phase)]);
  // the arm, from the shoulder on the bars' side
  const [bx, by] = at(...bars);
  const [shx, shy] = f.shoulders[bx < ox ? 0 : 1];
  parts.push(['fig-line', smooth([[shx, shy + 0.18], [(shx + bx) / 2 + jit(), (shy + 0.18 + by) / 2 + 0.12], [bx, by]], false)]);
  if (woman && rnd() < 0.6) { // a bag hung on the bars
    parts.push(['fig-ink', smooth([[bx - 0.1, by + 0.05], [bx + 0.12, by + 0.04], [bx + 0.14, by + 0.36], [bx - 0.12, by + 0.38]].map(([x, y]) => [x + jit(0.5), y + jit(0.5)]), true)]);
  }
  const svg = svgOf(parts);
  cache.set(key, svg);
  return svg;
}

// A canoe as the figures' pen draws it, heading along `angle` (snapped to
// VEHICLES.headings) for `camera`: a long boat pointed and raised at both
// ends – its hull down to the water, the gunwale round the top – with the
// crew sat in it (`crew`: body variants, the back one first; one alone sits
// at the back), each with a paddle across, its blade in the water on one
// side (`stroke` 0 / 1: which; two paddle on opposite sides).
const CANOE = { length: 0.15, beam: 0.042, rim: 0.27, rise: 0.22, crew: 0.72 };

export function canoeSVG(camera, heading, crew, stroke) {
  // (by the heading on screen: on the ground plus the view's turn)
  const seen = headingIndex((heading / VEHICLES.headings) * Math.PI * 2 + camera.angle);
  const key = `k${seen}|${crew.join(',')}|${stroke}|${camera.tile}`;
  if (cache.has(key)) return cache.get(key);
  const a = (seen / VEHICLES.headings) * Math.PI * 2;
  const screen = (rx, ry) => [(rx - ry) * COS30 * camera.tile, (rx + ry) * 0.5 * camera.tile];
  const A = screen(Math.cos(a) * CANOE.length / 2, Math.sin(a) * CANOE.length / 2); // middle to the bow
  const N = screen(-Math.sin(a) * CANOE.beam / 2, Math.cos(a) * CANOE.beam / 2);   // middle to one side
  const H = PEOPLE.height; // heights in scene px, from the figures
  // t along (-1 stern, 1 bow), u across (-1, 1), h up
  const at = (t, u, h) => [t * A[0] + u * N[0], t * A[1] + u * N[1] - h];
  const rim = (t) => H * (CANOE.rim + CANOE.rise * t ** 4); // the gunwale, swept up at the ends
  const width = (t) => Math.sqrt(Math.max(0, 1 - t * t)) * (1 - 0.15 * t * t);
  const ts = Array.from({ length: 17 }, (_, i) => -1 + i / 8);
  const P = ([x, y]) => `${r2(x)} ${r2(y)}`;
  const poly = (pts, close = true) => `M${pts.map(P).join('L')}${close ? 'Z' : ''}`;
  // the nearer side: the one drawn lower on screen
  const near = N[1] >= 0 ? 1 : -1;
  const gunwale = (u) => ts.map((t) => at(t, u * width(t), rim(t)));
  const water = (u) => ts.map((t) => at(t * 0.92, u * width(t) * 0.8, 0));

  const parts = [];
  // the hull: everything from the waterline up to the gunwale, as one shape
  parts.push(['fig-body', poly(convexHull([...gunwale(1), ...gunwale(-1), ...water(1), ...water(-1)]))]);
  parts.push(['fig-line', poly([...gunwale(-near), ...gunwale(near).reverse()])]);

  // the crew, the one further back on screen first, and their paddles
  const seats = crew.length > 1 ? [-0.5, 0.45] : [-0.48];
  const sitters = crew.map((variant, i) => {
    const t = seats[i], [x, y] = at(t, 0, rim(t) * 0.6);
    const side = (i + stroke) % 2 ? 1 : -1;
    return { variant, t, x, y, side };
  }).sort((p, q) => p.y - q.y);
  const paddles = [];
  for (const { variant, t, x, y, side } of sitters) {
    const f = figure(variant, H * CANOE.crew, y, true, x);
    parts.push(...f);
    // the paddle: from above the far shoulder down across the body to the
    // water out on its side, a blade at the end
    const [shx, shy, shw] = f.shoulder;
    const blade = at(t + 0.12, side * 1.6, 0);
    const top = [shx - Math.sign(blade[0] - shx || 1) * shw * 1.2, shy - H * 0.22];
    const dx = blade[0] - top[0], dy = blade[1] - top[1], l = Math.hypot(dx, dy) || 1;
    const bw = H * 0.07, bl = H * 0.22, ux = dx / l, uy = dy / l;
    const b0 = [blade[0] - ux * bl, blade[1] - uy * bl];
    const paddle = [
      ['fig-line', `M${P(top)}L${P(b0)}`],
      ['fig-ink', poly([[b0[0] - uy * bw, b0[1] + ux * bw], [blade[0] - uy * bw, blade[1] + ux * bw], [blade[0] + uy * bw, blade[1] - ux * bw], [b0[0] + uy * bw, b0[1] - ux * bw]])],
    ];
    // a blade on the far side goes behind the near side of the hull
    if (side === near) paddles.push(...paddle);
    else parts.push(...paddle);
  }
  // the near side of the hull over their legs: from its gunwale down to the water
  parts.push(['fig-body', poly([...gunwale(near), ...water(near).reverse()])]);
  parts.push(...paddles);
  const svg = svgOf(parts);
  cache.set(key, svg);
  return svg;
}

// Far out: the canoe's outline from above, inked in.
export function canoeMarkSVG(camera, heading) {
  return canoeSVG(camera, heading, [], 0).match(/<path class="fig-body" d="[^"]*"\/>/)[0].replace('fig-body', 'fig-ink');
}

