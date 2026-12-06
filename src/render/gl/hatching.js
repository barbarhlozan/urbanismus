// The paper's strokes (hatch.js) drawn with WebGL2 where something lies in
// shade – the shadows, the night, the clouds' shadows – instead of on 2D
// canvases: a 2D canvas is a new picture whenever it changes, which Firefox
// copies to the GPU whole; here the strokes are a small tile kept on the
// GPU and the shapes they show through are drawn over it each frame.
//
// The tile is the same as the 2D canvases' pattern: the strokes of one
// repeat (hatchTileLines) drawn once on a little canvas, at a quarter of a
// doubling's steps of the zoom, and sampled where a shape lies – in scene
// px, turned to the lines' angle, so a shadow anywhere picks out exactly
// the strokes the night has there.
//
// Shapes (path data from the shadows' masks, the lights, the clouds) are
// flattened and filled once (geometry.js, kept per path) and laid each time
// as pieces: a filled triangle, or a segment of a pen stroke – their
// ragged edges, as the masks have them (a dashed line round the shape),
// and the trees' trunks' lines – antialiased as the map's lines are
// (gl/lines.js, gl/movers.js). Where pieces overlap they are one shape
// (the strokes are the same: the most of them is kept, blending MAX). What
// is left out – the lamps' pools, a sweep's other side – goes by the
// stencil, or for the night by a mask drawn in order.
//
//   const h = Hatching.make(canvas)      (null without WebGL2)
//   const pieces = new Pieces(); pieces.shape(kind, d, matrix, alpha, group, evenodd)
//   h.size(w, h); h.clear(); h.load(pieces) -> buffer
//   h.pieces(buffer, { base, tile, colour, alphas, stencil })
//   h.sheet({ base, dark, colour, angle, zoom })   (the night)

import { program, rgb } from './common.js';
import { flattenPath, triangulate } from './geometry.js';
import { hatchTileLines } from '../hatch.js';
import { brushPath2D, GRAPHITE, GRAPHITE_GLSL, GRAPHITE_UNIFORMS, setGraphite } from '../brush.js';

// The ragged edge of a shadow or a light, as the masks have it (styles.css
// .shade-mask .shade): a dashed line round it (its own units); the width of
// the trunks' lines in a shadow.
export const EDGE = { width: 2.5, dash: [3, 2, 1.5, 3.5, 2.5, 1, 4, 2.5, 1, 3] };
const LINE = 2.2;
// Curves flattened to within this of the true line (scene px).
const TOLERANCE = 0.1;
// floats per piece
export const STRIDE = 24;

const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;  // x 0 at a, 1 at b; y across (±1) – for a triangle the corners are its points
layout(location = 1) in vec4 ab;      // a fill: its first two points; a stroke: a, b (scene px)
layout(location = 2) in vec4 cp;      // a fill: its third point; a stroke: the point before a, after b
layout(location = 3) in vec4 kind;    // fill (0) or stroke (1), the stroke's half width (scene px), its ends at a and b (0 a join, 1 round, 2 butt)
layout(location = 4) in vec4 paint;   // alpha, group (its alpha a uniform), the value it writes to a mask
layout(location = 5) in vec4 lift;    // cast (below), or on the ground (rise): the heights a, b, c (a fill) or a, b, before, after (a stroke)
layout(location = 6) in vec4 casting; // cast: a wall's outward normal (world), how (1 cast, 2 a wall's, 3 4 a crown's: gl/shadows.js castPieces), where its dashes start (scene px; < 0 none)
uniform vec3 base;                    // scene px -> device px: scale, x, y
uniform mat3 pre;                     // the pieces' own px -> scene px (all of them alike: a turn's sheet)
uniform vec2 size;                    // the canvas, device px
uniform vec4 alphas;                  // per group
uniform vec2 sun;                     // the ground shift per unit of height (world; 0 0 no sun)
uniform mat2 iso;                     // a shift on the ground (world) -> the pieces' px
uniform vec2 rise;                    // on the ground (Pieces.ground): scene px per unit of height, after pre (0 0 none)
out vec2 local;
out vec2 joins;
out float len;
out vec2 scene;
flat out vec4 kindF;
flat out float alpha;
flat out float value;
out float bright;                     // a soft light's, at each point (Pieces.soft; -1: not one)
flat out float dash;
vec2 unit(vec2 v, vec2 or) { float l = length(v); return l > 1e-4 ? v / l : or; }
vec2 dev(vec2 p, float z) { return ((pre * vec3(p, 1.0)).xy + rise * z) * base.x + base.yz; }
// a crown's shadow (how 3, 4): the ring point i round its middle m
vec2 ring(vec2 m, float i) {
  float L = length(sun), t = i / 12.0 * 6.2831853;
  vec2 c = sun / L, q = vec2(-c.y, c.x);
  return m + iso * (c * cos(t) * length(vec2(ab.z, L * ab.w)) + q * sin(t) * ab.z);
}
void main() {
  kindF = vec4(kind.x, kind.y * base.x * sqrt(abs(pre[0][0] * pre[1][1] - pre[0][1] * pre[1][0])), kind.zw);
  alpha = paint.x * alphas[int(paint.y)];
  value = paint.z;
  bright = -1.0;
  dash = -1.0;
  vec2 A = ab.xy, B = ab.zw, C = cp.xy, D = cp.zw;
  int how = int(casting.z + 0.5);
  // (heights raise the pieces on the ground; a cast's are along the sun)
  vec4 up = how > 0 || paint.w > 0.5 ? vec4(0.0) : lift;
  if (how > 0) {
    // cast along the sun: each point by its height; a wall turned to the
    // sun casts nothing, nor anything with no sun
    vec2 s = iso * sun;
    if (dot(sun, sun) < 1e-12 || how == 2 && dot(casting.xy, sun) <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    if (how >= 3) {
      vec2 m = A + lift.x * s;
      float i = cp.x;
      if (how == 3) { A = m; B = ring(m, i); C = ring(m, i + 1.0); }
      else { A = ring(m, i); B = ring(m, i + 1.0); C = ring(m, i - 1.0); D = ring(m, i + 2.0); }
    } else { A += lift.x * s; B += lift.y * s; C += lift.z * s; D += lift.w * s; }
    dash = casting.w;
  }
  vec2 p;
  if (kind.x < 0.5) {
    int c = int(corner.x + 0.5) + 2 * int(corner.y > 0.0);
    p = c == 0 ? dev(A, up.x) : c == 1 ? dev(B, up.y) : dev(C, up.z);
    local = vec2(0.0); joins = vec2(1e6); len = 0.0;
    if (paint.w > 0.5) bright = c == 0 ? lift.x : c == 1 ? lift.y : lift.z;
  } else {
    vec2 pa = dev(A, up.x), pb = dev(B, up.y), pp = dev(C, up.z), pn = dev(D, up.w);
    float r = kindF.y + 1.0;
    len = length(pb - pa);
    vec2 dir = unit(pb - pa, vec2(1.0, 0.0)), nrm = vec2(-dir.y, dir.x);
    vec2 tA = unit(dir + unit(pa - pp, dir), dir), tB = unit(dir + unit(pn - pb, dir), dir);
    if (corner.x < 0.5) {
      if (kind.z < 0.5) { vec2 m = vec2(-tA.y, tA.x); p = pa + m * corner.y * r / max(dot(m, nrm), 0.3); }
      else p = pa + dir * (kind.z > 1.5 ? -1.0 : -r) + nrm * corner.y * r;
    } else {
      if (kind.w < 0.5) { vec2 m = vec2(-tB.y, tB.x); p = pb + m * corner.y * r / max(dot(m, nrm), 0.3); }
      else p = pb + dir * (kind.w > 1.5 ? 1.0 : r) + nrm * corner.y * r;
    }
    local = vec2(dot(p - pa, dir), dot(p - pa, nrm));
    joins = vec2(kind.z < 0.5 ? dot(p - pa, tA) : 1e6, kind.w < 0.5 ? dot(pb - p, tB) : 1e6);
  }
  scene = (p - base.yz) / base.x;
  gl_Position = vec4(p / size * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
}`;

// mode 0: the tile's strokes where the piece lies, in `colour`; 1: only
// where it lies (the stencil, a mask: `value`)
const FS = `#version 300 es
precision highp float;
in vec2 local;
in vec2 joins;
in float len;
in vec2 scene;
flat in vec4 kindF;
flat in float alpha;
flat in float value;
in float bright;
flat in float dash;
uniform vec3 base;                    // (its scale: the dashes go by scene px)
uniform int mode;
uniform sampler2D tile;
uniform vec3 tileAt;                  // cos, sin of the lines' angle, the tile's size (scene px)
uniform vec4 colour;
out vec4 outColour;
${GRAPHITE_GLSL}
const float DASH[${EDGE.dash.length}] = float[](${EDGE.dash.map((v) => v.toFixed(2)).join(', ')});
void main() {
  float cover = 1.0;
  if (kindF.x > 0.5) {
    if (joins.x < 0.0 || joins.y < 0.0) discard;
    float hw = kindF.y, d, edge = 1.0;
    float u = local.x, v = local.y;
    float e = u < 0.0 ? -u : u - len;
    float end = u < 0.0 ? kindF.z : kindF.w;
    if (e > 0.0 && end > 0.5) {
      if (end < 1.5) d = length(vec2(e, v));
      else { d = abs(v); edge = clamp(0.5 - e, 0.0, 1.0); }
    } else d = abs(v);
    cover = clamp(min(d + 0.5, hw) - max(d - 0.5, -hw), 0.0, 1.0) * edge;
    // (a cast shadow's ragged edge: dashed, as EDGE.dash, from where dash says)
    if (dash >= 0.0 && mode != 2) {
      float t = mod(dash + u / base.x, ${EDGE.dash.reduce((a, b) => a + b, 0).toFixed(2)});
      bool on = true;
      for (int k = 0; k < ${EDGE.dash.length}; k++) {
        float l = DASH[k];
        if (t < l) break;
        t -= l;
        on = !on;
      }
      if (!on) discard;
    }
  }
  if (mode == 1) {
    if (cover < 0.5) discard;
    // (a soft light takes away its share of what is there; overlapping, they add up)
    outColour = bright > -0.5 ? vec4(0.0, 0.0, 0.0, smoothstep(0.0, 1.0, bright) * alpha) : vec4(vec3(value), 1.0);
    return;
  }
  if (cover <= 0.0) discard;
  // (a tone scheme: a see-through wash instead of the strokes, thicker in
  // places as a wash dries)
  if (mode == 2) {
    vec2 c = floor(scene * 0.06), f = fract(scene * 0.06);
    f = f * f * (3.0 - 2.0 * f);
    float h00 = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453), h10 = fract(sin(dot(c + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
    float h01 = fract(sin(dot(c + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453), h11 = fract(sin(dot(c + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    float n = mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
    outColour = colour * ((0.17 + 0.07 * n) * cover * alpha);
    return;
  }
  vec2 t = vec2(scene.x * tileAt.x + scene.y * tileAt.y, -scene.x * tileAt.y + scene.y * tileAt.x) / tileAt.z;
  // (the strokes in the pencil too, their grain fixed to the ground as the map's lines' is)
  float lead = graphite(0.0, 2.0, scene, tileAt.xy, graphiteW);
  outColour = colour * (texture(tile, t).a * lead * cover * alpha);
}`;

// The night over the whole canvas, all but where the mask leaves out.
const SHEET_VS = `#version 300 es
layout(location = 0) in vec2 corner;
void main() { gl_Position = vec4(corner.x * 2.0 - 1.0, corner.y, 0.0, 1.0); }`;
const SHEET_FS = `#version 300 es
precision highp float;
uniform vec3 base;
uniform vec2 size;
uniform sampler2D mask;
uniform float dark;                   // 0 … 1
uniform vec4 colour;
uniform vec2 dir;                     // the strokes' direction: cos, sin
out vec4 outColour;
float hash(float a, float b) { return fract(sin(a * 127.1 + b * 311.7) * 43758.5453); }
// The night rubbed in with the side of a pencil: how much lead takes at p
// (scene px), 0 … 1 – broad streaks along the hatching, the paper's tooth,
// and uneven pressure. Fixed to the ground, its size on screen kept: drawn
// at two sizes a doubling apart, going over from one to the other in a zoom.
uniform float zoom;                   // css px to a scene px
float vnoise(vec2 p) {
  vec2 c = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(c.x, c.y), hash(c.x + 1.0, c.y), f.x), mix(hash(c.x, c.y + 1.0), hash(c.x + 1.0, c.y + 1.0), f.x), f.y);
}
float rubbed(vec2 p) {
  float c = dir.x, s = dir.y;
  vec2 q = vec2(p.x * c + p.y * s, -p.x * s + p.y * c);
  // (a hand's strokes waver and don't run on for ever)
  q.y += (vnoise(q / vec2(70.0, 40.0)) - 0.5) * 9.0;
  float broad = vnoise(vec2(q.x / 55.0, q.y / 5.5) + 13.7);
  float fine = vnoise(vec2(q.x / 22.0, q.y / 1.7) + 4.1);
  float tooth = vnoise(p / 1.25 + 91.0);
  float press = vnoise(p / 85.0 + 37.0);
  return clamp(0.5 + (broad - 0.5) * 0.28 + (fine - 0.5) * 0.34 + (tooth - 0.5) * 0.65 + (press - 0.5) * 0.2, 0.0, 1.0);
}
float lead(vec2 p) {
  float z = log2(zoom), k = floor(z);
  return mix(rubbed(p * exp2(k)), rubbed(p * exp2(k + 1.0)), smoothstep(0.3, 0.7, z - k));
}
void main() {
  vec2 d = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float m = texelFetch(mask, ivec2(gl_FragCoord.xy), 0).r;
  if (m <= 0.0) discard;
  // where a light shines the pencil was lighter on the paper – so the
  // light ends in strokes and grain, not in a blur
  float n = lead((d - base.yz) / base.x);
  float tone = dark * smoothstep(0.3, 0.8, m + (n - 0.5) * 0.9 * step(0.004, m));
  float a = clamp(tone + (n - 0.5) * 1.2 * min(tone, 1.0 - tone), 0.0, 1.0);
  outColour = vec4(colour.rgb * a, a);
}`;


// ------------------------------------------------------------------ shapes

// A shape's fill (triangles) and its pen lines (polylines, with how their
// ends are drawn), in its own units, kept per path: `kind` 'shape' (filled,
// its edge dashed round it), 'fill' (filled only), 'line' (a pen line,
// round ends). Not kept (`keep` false) for a shape seen once (a beam).
const meshes = new Map();
export function meshOf(kind, d, evenodd = false, keep = true) {
  const key = `${kind}${evenodd ? 'e' : ''}|${d}`;
  let m = keep ? meshes.get(key) : null;
  if (m) {
    // (the most recently used last: the oldest go first)
    meshes.delete(key);
    meshes.set(key, m);
    return m;
  }
  const subs = flattenPath(d, TOLERANCE);
  let tris = new Float32Array(0);
  if (kind !== 'line') {
    const { positions, indices } = triangulate(subs, evenodd ? 'evenodd' : 'nonzero');
    tris = new Float32Array(indices.length * 2);
    for (let i = 0; i < indices.length; i++) {
      tris[i * 2] = positions[indices[i] * 2];
      tris[i * 2 + 1] = positions[indices[i] * 2 + 1];
    }
  }
  let lines = [];
  if (kind === 'line') lines = subs.filter((s) => s.pts.length > 1).map((s) => ({ pts: s.pts, closed: s.closed, cap: 1 }));
  else if (kind === 'shape') lines = dashed(subs, EDGE.dash);
  m = { tris, lines, width: kind === 'line' ? LINE : EDGE.width };
  if (!keep) return m;
  meshes.set(key, m);
  if (meshes.size > 6000) for (const k of [...meshes.keys()].slice(0, 2000)) meshes.delete(k);
  return m;
}

// Subpaths cut into the dashes of `pattern` (on and off by turns, from each
// subpath's start, as a canvas dashes them): polylines with butt ends.
export function dashed(subs, pattern) {
  const out = [], total = pattern.reduce((a, b) => a + b, 0);
  for (const { pts, closed } of subs) {
    const ring = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
    let at = 0, cur = null;
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
      const len = Math.hypot(bx - ax, by - ay);
      let s = 0;
      while (s < len) {
        let k = 0, rest = at % total;
        while (k < pattern.length - 1 && rest >= pattern[k]) rest -= pattern[k++];
        const step = Math.max(1e-6, Math.min(pattern[k] - rest, len - s));
        // (any coordinates past x and y – a height – along too)
        const p = ring[i - 1].map((v, j) => v + ((ring[i][j] - v) * s) / len);
        const q = ring[i - 1].map((v, j) => v + ((ring[i][j] - v) * (s + step)) / len);
        if (k % 2 === 0) {
          if (!cur) out.push((cur = { pts: [p], closed: false, cap: 2 }));
          cur.pts.push(q);
        } else cur = null;
        s += step;
        at += step;
      }
    }
    cur = null;
  }
  return out;
}

// The pieces of many shapes, each where it lies (matrix: its own units ->
// scene px), written into one growing array.
export class Pieces {
  constructor() {
    this.data = new Float32Array(STRIDE * 1024);
    this.n = 0;
  }

  room(k) {
    if ((this.n + k) * STRIDE <= this.data.length) return;
    let len = this.data.length * 2;
    while ((this.n + k) * STRIDE > len) len *= 2;
    const more = new Float32Array(len);
    more.set(this.data);
    this.data = more;
  }

  // A shape (meshOf) laid with `m` = [a, b, c, d, e, f]; `alpha`, `group`
  // (whose alpha the draw gives), `value` (what it writes into a mask).
  shape(mesh, m, alpha = 1, group = 0, value = 1) {
    const [a, b, c, d, e, f] = m;
    const t = mesh.tris;
    this.room(t.length / 6);
    let D = this.data;
    for (let i = 0; i < t.length; i += 6) {
      const o = this.n++ * STRIDE;
      D[o] = a * t[i] + c * t[i + 1] + e; D[o + 1] = b * t[i] + d * t[i + 1] + f;
      D[o + 2] = a * t[i + 2] + c * t[i + 3] + e; D[o + 3] = b * t[i + 2] + d * t[i + 3] + f;
      D[o + 4] = a * t[i + 4] + c * t[i + 5] + e; D[o + 5] = b * t[i + 4] + d * t[i + 5] + f;
      D[o + 6] = D[o + 7] = D[o + 8] = D[o + 9] = D[o + 10] = D[o + 11] = 0;
      D[o + 12] = alpha; D[o + 13] = group; D[o + 14] = value; D[o + 15] = 0;
      D.fill(0, o + 16, o + 24);
    }
    if (!mesh.lines.length) return;
    // the pen's width as the matrix scales it (on average)
    const hw = (mesh.width / 2) * Math.sqrt(Math.abs(a * d - b * c));
    for (const { pts, closed, cap } of mesh.lines) {
      const count = pts.length + (closed ? 1 : 0);
      this.room(count);
      D = this.data;
      const X = (i) => { const p = pts[i % pts.length]; return a * p[0] + c * p[1] + e; };
      const Y = (i) => { const p = pts[i % pts.length]; return b * p[0] + d * p[1] + f; };
      const ring = closed && count > 3;
      for (let i = 1; i < count; i++) {
        const ip = i > 1 ? i - 2 : ring ? count - 2 : i - 1;
        const iq = i < count - 1 ? i + 1 : ring ? 1 : i;
        const t1 = Math.atan2(Y(i - 1) - Y(ip), X(i - 1) - X(ip)), t2 = Math.atan2(Y(i) - Y(i - 1), X(i) - X(i - 1));
        const turn = Math.abs(Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1)));
        const endA = i === 1 && !ring ? cap : ip !== i - 1 && turn > 0.35 ? 1 : 0;
        const endB = i === count - 1 && !ring ? cap : 0;
        const o = this.n++ * STRIDE;
        D[o] = X(i - 1); D[o + 1] = Y(i - 1); D[o + 2] = X(i); D[o + 3] = Y(i);
        D[o + 4] = X(ip); D[o + 5] = Y(ip); D[o + 6] = X(iq); D[o + 7] = Y(iq);
        D[o + 8] = 1; D[o + 9] = hw; D[o + 10] = endA; D[o + 11] = endB;
        D[o + 12] = alpha; D[o + 13] = group; D[o + 14] = value; D[o + 15] = 0;
        D.fill(0, o + 16, o + 24);
      }
    }
  }
}

// A soft light in the mask (lights.js softFan): triangles of [x, y, how
// bright], taking up to `alpha` of the night away.
Pieces.prototype.soft = function (tris, [a, b, c, d, e, f], alpha = 1) {
  this.room(tris.length / 3);
  const D = this.data;
  for (let i = 0; i < tris.length; i += 3) {
    const o = this.n++ * STRIDE;
    D.fill(0, o, o + STRIDE);
    for (let k = 0; k < 3; k++) {
      const [x, y, s] = tris[i + k];
      D[o + k * 2] = a * x + c * y + e; D[o + k * 2 + 1] = b * x + d * y + f;
      D[o + 16 + k] = s;
    }
    D[o + 12] = alpha; D[o + 13] = 1; D[o + 15] = 1; // (group 1: the lamps', mask)
  }
};

// Shapes on the ground (the hills' shadows): rings of [x, y, z] – x, y in
// the ground's px as it lies flat, z its height there – filled and their
// edge dashed (EDGE) as a 'shape' is, each point keeping its height, so a
// turn of the view moves them as a matrix (pre) and raises each by its
// height (rise) on the GPU: exact over the hills, nothing built anew.
Pieces.prototype.ground = function (rings, alpha = 1, group = 0, value = 1) {
  const subs = rings.filter((r) => r.length > 2).map((pts) => ({ pts, closed: true }));
  const height = new Map();
  for (const { pts } of subs) for (const [x, y, z] of pts) height.set(`${Math.fround(x)},${Math.fround(y)}`, z);
  const { positions, indices } = triangulate(subs, 'evenodd');
  const zOf = (i) => height.get(`${positions[i * 2]},${positions[i * 2 + 1]}`) ?? 0;
  this.room(indices.length / 3);
  let D = this.data;
  for (let i = 0; i < indices.length; i += 3) {
    const o = this.n++ * STRIDE;
    for (let k = 0; k < 3; k++) {
      D[o + k * 2] = positions[indices[i + k] * 2];
      D[o + k * 2 + 1] = positions[indices[i + k] * 2 + 1];
      D[o + 16 + k] = zOf(indices[i + k]);
    }
    D.fill(0, o + 6, o + 12);
    D[o + 12] = alpha; D[o + 13] = group; D[o + 14] = value; D[o + 15] = 0;
    D.fill(0, o + 19, o + 24);
  }
  for (const { pts } of dashed(subs, EDGE.dash)) {
    this.room(pts.length);
    D = this.data;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], prev = pts[Math.max(0, i - 2)], next = pts[Math.min(pts.length - 1, i + 1)];
      // (a sharp turn: a round join, as shape's)
      const t1 = Math.atan2(a[1] - prev[1], a[0] - prev[0]), t2 = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const sharp = i > 1 && Math.abs(Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1))) > 0.35;
      const o = this.n++ * STRIDE;
      D.set([a[0], a[1], b[0], b[1], prev[0], prev[1], next[0], next[1], 1, EDGE.width / 2, i === 1 ? 2 : sharp ? 1 : 0, i === pts.length - 1 ? 2 : 0, alpha, group, value, 0, a[2], b[2], prev[2], next[2], 0, 0, 0, 0], o);
    }
  }
};

// ------------------------------------------------------------------- the GPU

const TILE_BYTES = 32 * 2 ** 20; // the strokes' tiles kept on a canvas's GPU (tile)

// The worker the tiles are drawn in (gl/tileWorker.js), one for the page;
// null where it can't start (then they are drawn here, as they once were).
let tileWorker;
const tileJobs = new Map(); // id -> (reply) => void
let tileJobId = 0;
function worker() {
  if (tileWorker === undefined) {
    try {
      tileWorker = new Worker(new URL('./tileWorker.js', import.meta.url), { type: 'module' });
      tileWorker.onmessage = ({ data }) => { tileJobs.get(data.id)?.(data); tileJobs.delete(data.id); };
      tileWorker.onerror = () => { tileWorker = null; for (const f of tileJobs.values()) f({ error: 'worker' }); tileJobs.clear(); };
    } catch {
      tileWorker = null;
    }
  }
  return tileWorker;
}

export class Hatching {
  static make(canvas) {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, depth: false, stencil: true });
    return gl ? new Hatching(canvas, gl) : null;
  }

  constructor(canvas, gl) {
    this.canvas = canvas;
    this.gl = gl;
    this.prog = program(gl, VS, FS, ['base', 'pre', 'size', 'alphas', 'mode', 'tile', 'tileAt', 'colour', 'sun', 'iso', 'rise', ...GRAPHITE_UNIFORMS]);
    this.sheetProg = program(gl, SHEET_VS, SHEET_FS, ['base', 'size', 'mask', 'dark', 'colour', 'dir', 'zoom']);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.sheetVao = gl.createVertexArray();
    gl.bindVertexArray(this.sheetVao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.tiles = new Map(); // key -> { tex, size }
    this.asked = new Set(); // tiles being drawn in the worker (tile)
    this.version = 0;       // one up for every tile that came from it: the callers draw again
    this.w = this.h = 0;
  }

  // A buffer of pieces to draw (again and again, until loaded anew).
  buffer() {
    const { gl } = this;
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (const [loc, off] of [[1, 0], [2, 4], [3, 8], [4, 12], [5, 16], [6, 20]]) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, STRIDE * 4, off * 4);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    return { vao, buf, n: 0 };
  }

  load(b, pieces) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    gl.bufferData(gl.ARRAY_BUFFER, pieces.data.subarray(0, pieces.n * STRIDE), gl.DYNAMIC_DRAW);
    b.n = pieces.n;
    b.pre = null;
    return b;
  }

  // The canvas `w` × `h` device px (its css size set by the caller).
  size(w, h) {
    const { canvas, gl } = this;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      if (this.maskTex) {
        this.gl.deleteTexture(this.maskTex.tex);
        this.gl.deleteFramebuffer(this.maskTex.fb);
        this.maskTex = null;
      }
    }
    this.w = w;
    this.h = h;
    gl.viewport(0, 0, w, h);
  }

  clear() {
    const { gl } = this;
    // (its own canvas, or a picture on the map's one canvas: gl/stage.js)
    if (this.canvas.begin) this.canvas.begin();
    else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clearStencil(0);
    gl.stencilMask(0xff);
    gl.colorMask(true, true, true, true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  }

  // The tile of the paper's strokes up to `tier` (hatch.js), drawn with a
  // pen `width` scene px wide at `q` device px to a scene px (the callers
  // step `q` by a quarter of a doubling, so zooming draws it only now and then).
  // A new one is drawn in the worker (tileWorker.js); meanwhile the latest of
  // the same strokes stands in, a little off in weight, and when it comes
  // `version` goes up – the callers keep it in what they compare, and draw
  // again. With none to stand in (the first), it is drawn here and now.
  tile(tier, hatch, px, width, q) {
    width *= GRAPHITE.shade; // (in the pencil's weight, brush.js)
    const lines = `${tier}|${JSON.stringify(hatch)}|${px}`;
    const key = `${lines}|${width}|${q}`;
    let t = this.tiles.get(key);
    if (t) {
      // (the latest used last: what is drawn now is kept)
      this.tiles.delete(key);
      this.tiles.set(key, t);
      return t;
    }
    const standIn = [...this.tiles].reverse().find(([k]) => k.startsWith(`${lines}|`))?.[1];
    if (standIn && worker()) {
      if (!this.asked.has(key)) {
        this.asked.add(key);
        const id = ++tileJobId;
        tileJobs.set(id, ({ bitmap, size, n, error }) => {
          this.asked.delete(key);
          if (error || this.gl.isContextLost()) return bitmap?.close();
          this.keep(key, this.texture(bitmap), size, hatch.angle, n);
          bitmap.close();
          this.version++;
        });
        tileWorker.postMessage({ id, tier, hatch, px, width, q });
      }
      return standIn;
    }
    const { d, size } = hatchTileLines(tier, hatch, px);
    const n = Math.max(1, Math.min(4096, Math.round(size * q)));
    // (drawn on the CPU, willReadFrequently: Firefox draws a 2D canvas on the
    // GPU, in its GPU process, and handing one of those to WebGL as a texture
    // crashed that process, taking every WebGL canvas of the map with it)
    const off = new OffscreenCanvas(n, n), c = off.getContext('2d', { willReadFrequently: true });
    c.scale(n / size, n / size);
    // (the pen's strokes by the brush, brush.js, else even)
    const brushed = brushPath2D(d, width);
    c.fillStyle = c.strokeStyle = '#fff';
    c.lineWidth = width;
    c.lineCap = c.lineJoin = 'round';
    if (brushed) c.fill(brushed);
    else c.stroke(new Path2D(d));
    const tex = this.texture(off);
    off.width = off.height = 0; // (its pixels let go now, not at the next collection)
    return this.keep(key, tex, size, hatch.angle, n);
  }

  // A tile's pixels (a canvas or an ImageBitmap) as a repeating texture.
  texture(src) {
    const { gl } = this;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
  }

  // A tile kept (tile), the oldest let go past TILE_BYTES.
  keep(key, tex, size, angle, n) {
    const { gl } = this;
    const t = { tex, size, angle, bytes: 4 * n * n };
    this.tiles.set(key, t);
    // (a few kept: the shadows', the night's, the clouds' at a zoom or two –
    // a new one for every quarter of a doubling zoomed, up to 2048² px, 16 MB
    // each: the oldest let go past TILE_BYTES, but never the latest three)
    let bytes = 0;
    for (const v of this.tiles.values()) bytes += v.bytes;
    for (const [k0, t0] of this.tiles) {
      if (this.tiles.size <= 3 || (this.tiles.size <= 8 && bytes <= TILE_BYTES)) break;
      gl.deleteTexture(t0.tex);
      this.tiles.delete(k0);
      bytes -= t0.bytes;
    }
    return t;
  }

  // Pieces drawn: `base` [scale, x, y] scene px -> device px; with the
  // tile's strokes in `colour` ([r, g, b]) where they lie, the groups'
  // `alphas`; or (`stencil`: { ref, write, test }) into the stencil only.
  // (`rise`: pieces on the ground, Pieces.ground, raised by their heights)
  pieces(b, { base, pre = b?.pre, rise = b?.rise, tile = null, colour = [0, 0, 0], alphas = [1, 1, 1, 1], stencil = null, test = null, sun = null, wash = false }) {
    if (!b?.n) return;
    const { gl } = this, { p, u } = this.prog;
    gl.useProgram(p);
    // (cast pieces: the sun's shift on the ground, and a ground shift in the pieces' px)
    gl.uniform2f(u.sun, sun?.cast[0] ?? 0, sun?.cast[1] ?? 0);
    gl.uniformMatrix2fv(u.iso, false, sun?.iso ?? [1, 0, 0, 1]);
    gl.uniform2f(u.rise, rise?.[0] ?? 0, rise?.[1] ?? 0);
    setGraphite(gl, u);
    gl.uniform3fv(u.base, base);
    const m = pre ?? [1, 0, 0, 1, 0, 0];
    gl.uniformMatrix3fv(u.pre, false, [m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1]);
    gl.uniform2f(u.size, this.w, this.h);
    gl.uniform4fv(u.alphas, alphas);
    if (stencil) {
      gl.uniform1i(u.mode, 1);
      gl.colorMask(false, false, false, false);
      gl.disable(gl.BLEND);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilMask(stencil.write);
      gl.stencilFunc(gl.ALWAYS, stencil.ref, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    } else {
      gl.uniform1i(u.mode, wash ? 2 : 0);
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      if (test) {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilMask(0);
        gl.stencilFunc(gl.EQUAL, test.ref, test.mask);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      } else gl.disable(gl.STENCIL_TEST);
      const a = (tile.angle * Math.PI) / 180;
      gl.uniform3f(u.tileAt, Math.cos(a), Math.sin(a), tile.size);
      gl.uniform4f(u.colour, colour[0], colour[1], colour[2], 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tile.tex);
      gl.uniform1i(u.tile, 0);
    }
    gl.bindVertexArray(b.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n);
    gl.bindVertexArray(null);
    gl.colorMask(true, true, true, true);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.STENCIL_TEST);
  }

  // The mask the night's sheet is drawn through (texelFetch by the canvas's
  // px): cleared to `fill` (0 or 1), then the buffers' pieces in order, each writing
  // its value (1 the night, 0 a light) – later ones over earlier.
  // `lit` how far up the lights are (the pieces' groups, pieces()).
  mask(bs, base, fill, lit = 1) {
    const { gl } = this;
    if (!this.maskTex) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.w, this.h, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindTexture(gl.TEXTURE_2D, null); // (drawn into: not bound)
      this.maskTex = { tex, fb };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.maskTex.fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(fill, fill, fill, fill);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const b of bs) {
      if (!b?.n) continue;
      const { p, u } = this.prog;
      gl.useProgram(p);
      gl.uniform3fv(u.base, base);
      const m = b.pre ?? [1, 0, 0, 1, 0, 0];
      gl.uniformMatrix3fv(u.pre, false, [m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1]);
      gl.uniform2f(u.size, this.w, this.h);
      gl.uniform4fv(u.alphas, [1, lit, 1, 1]);
      gl.uniform1i(u.mode, 1);
      gl.uniform2f(u.rise, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(b.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n);
      gl.bindVertexArray(null);
    }
    gl.disable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ZERO);
    if (this.canvas.bind) this.canvas.bind();
    else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
  }

  // The night's sheet over the canvas, through the mask (mask()): `dark`
  // of it in `colour`, its strokes at `angle` (degrees).
  sheet({ base, dark, colour, angle, zoom }) {
    const { gl } = this, { p, u } = this.sheetProg;
    gl.useProgram(p);
    gl.uniform3fv(u.base, base);
    gl.uniform2f(u.size, this.w, this.h);
    gl.uniform1f(u.dark, dark);
    gl.uniform4f(u.colour, colour[0], colour[1], colour[2], 1);
    gl.uniform2f(u.dir, Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180));
    gl.uniform1f(u.zoom, zoom);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex.tex);
    gl.uniform1i(u.mask, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND);
    gl.disable(gl.STENCIL_TEST);
    gl.bindVertexArray(this.sheetVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    // (the mask let go: drawn into next time, it mustn't be bound)
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }
}
