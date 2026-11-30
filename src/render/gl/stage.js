// The map on one canvas: one WebGL2 context that every layer of the map is
// drawn with – the terrain, the meadow, the roads, the shadows, the night,
// the people, the buildings – each into a picture of its own (a Surface),
// and the pictures laid over each other on the one canvas each frame, in a
// single pass (compose). The browser then has one picture of the map to
// lay under the overlay and the weather, where it had a dozen canvases; and
// the shaders, tiles and textures are kept once, not in each context.
//
// A Surface stands in for the <canvas> a layer used to have (gl/lines.js,
// objects.js, hatching.js, movers.js take either): its width and height
// size its picture, getContext() gives the stage's context, and begin()
// is drawing into it – the layer's own `canvas.width = …; gl.clear()` as
// before. A layer that doesn't change keeps its picture, as a canvas did.
// The labs and the Catalogue still give them canvases of their own.
//
//   const stage = Stage.make(canvas)        (null without WebGL2)
//   const s = stage.surface({ stencil, samples })   in order, back to front
//   s.opacity, s.fade(to, ms) (as a CSS transition), s.transform (a
//     DOMMatrix, css px of the window: where its picture shows; null as drawn)
//   stage.keepTogether()   the layers so far laid together, kept until one changes
//   stage.compose()   each frame, once the layers are drawn

import { program } from './common.js';
import { canvasDpr } from '../dpr.js';

const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);

// CSS's `ease`, for a fade as the shadows' canvas had it (transition: --sun 4s)
const ease = (t) => {
  // cubic-bezier(0.25, 0.1, 0.25, 1): x(s) solved for s, then y(s)
  const bez = (s, a, b) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  let s = t;
  for (let i = 0; i < 8; i++) {
    const x = bez(s, 0.25, 0.25) - t;
    const dx = 3 * 0.25 * (1 - s) ** 2 + 6 * (0.25 - 0.25) * s * (1 - s) + 3 * (1 - 0.25) * s * s;
    if (Math.abs(x) < 1e-5 || !dx) break;
    s = Math.min(1, Math.max(0, s - x / dx));
  }
  return bez(s, 0.1, 1);
};

export class Surface {
  constructor(stage, { stencil = false, samples = 0 } = {}) {
    this.stage = stage;
    this.stencil = stencil;
    this.samples = samples;
    this.w = 0;
    this.h = 0;
    this.stale = true;  // to be made at the new size before it's drawn into
    this.tex = null;
    this.fb = null;
    this.style = {};    // (what a canvas's caller sets on its style: unused)
    this.opacity = 1;
    this.shown = true;
    this.transform = null;
    this.fading = null;
    this.dirty = true;  // changed since it was laid
  }

  // left out (tools/perf/bench.mjs)
  get hidden() { return !this.shown; }
  set hidden(on) { if (on === this.shown) [this.shown, this.dirty] = [!on, true]; }

  get width() { return this.w; }
  set width(w) { if (w !== this.w) [this.w, this.stale] = [w, true]; }
  get height() { return this.h; }
  set height(h) { if (h !== this.h) [this.h, this.stale] = [h, true]; }

  getContext() {
    return this.stage.gl;
  }

  // Drawn into from here: its picture bound, and the context as a fresh one
  // would be, whatever the layer before left set.
  begin() {
    this.bind();
    this.stage.reset();
    this.dirty = true;
  }

  // Its picture bound again, the state left as it is (hatching.js mask()).
  bind() {
    const { gl } = this.stage;
    if (this.stale) this.make();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFb ?? this.fb);
    if (this.msFb) this.unresolved = true;
  }

  // Eased to `to` over `ms`, from where it is now.
  fade(to, ms) {
    if (this.fading ? this.fading.to === to : this.opacity === to) return;
    this.fading = { from: this.opacity, to, at: performance.now(), ms };
  }

  tick(now) {
    const f = this.fading;
    if (!f) return false;
    const k = Math.min(1, (now - f.at) / f.ms);
    this.opacity = f.from + (f.to - f.from) * ease(k);
    if (k >= 1) this.fading = null;
    return true;
  }

  make() {
    const { gl } = this.stage;
    this.free();
    const w = Math.max(1, this.w), h = Math.max(1, this.h);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    if (this.samples) {
      // drawn antialiased into a multisampled buffer, resolved into the
      // picture before it's laid (resolve), as an antialiased canvas is
      this.msRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.RGBA8, w, h);
      this.msFb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msRb);
    }
    if (this.stencil) {
      this.stencilRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.stencilRb);
      if (this.samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.STENCIL_INDEX8, w, h);
      else gl.renderbufferStorage(gl.RENDERBUFFER, gl.STENCIL_INDEX8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.STENCIL_ATTACHMENT, gl.RENDERBUFFER, this.stencilRb);
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    // (a new picture is empty, as a resized canvas is)
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.msFb) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    this.stale = false;
  }

  resolve() {
    if (!this.unresolved) return;
    const { gl } = this.stage;
    const w = Math.max(1, this.w), h = Math.max(1, this.h);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msFb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fb);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    this.unresolved = false;
  }

  free() {
    const { gl } = this.stage;
    if (this.tex) gl.deleteTexture(this.tex);
    for (const fb of [this.fb, this.msFb]) if (fb) gl.deleteFramebuffer(fb);
    for (const rb of [this.msRb, this.stencilRb]) if (rb) gl.deleteRenderbuffer(rb);
    this.tex = this.fb = this.msFb = this.msRb = this.stencilRb = null;
  }

  // nothing to lay: not drawn yet, a layer's pixel when it has nothing
  // (night by day, nobody about), hidden or faded out
  get blank() {
    return this.hidden || !this.tex || this.w <= 1 || this.h <= 1 || this.opacity <= 0;
  }
}

export class Stage {
  static make(canvas) {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, depth: false, stencil: false });
    return gl ? new Stage(canvas, gl) : null;
  }

  constructor(canvas, gl) {
    this.canvas = canvas;
    this.gl = gl;
    this.surfaces = [];
    this.kept = null; // the layers laid together and kept (keepTogether)
    this.maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.programs = new Map(); // how many layers -> its program
  }

  // A new layer, over those made before it. `samples`: antialiased (4, as
  // the browser's canvases are; fewer where the GPU can't).
  surface({ stencil = false, samples = 0 } = {}) {
    const s = new Surface(this, { stencil, samples: Math.min(samples, this.maxSamples) });
    this.surfaces.push(s);
    return s;
  }

  // The context as a fresh one has it (a layer's draw counts on that).
  reset() {
    const { gl } = this;
    gl.disable(gl.BLEND);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ZERO);
    gl.stencilMask(0xff);
    gl.stencilFunc(gl.ALWAYS, 0, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(null);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  // The pictures laid in one pass for `n` of them: back to front, each over
  // what's under it (premultiplied, as the browser lays canvases), where
  // its transform puts it.
  composer(n) {
    let p = this.programs.get(n);
    if (p) return p;
    const VS = `#version 300 es
layout(location = 0) in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;
    // (a picture the canvas's size where it was drawn – nearly always – is
    // read a pixel for a pixel; one moved, turned or of another size is
    // sampled where the transform puts it)
    const lay = Array.from({ length: n }, (_, i) => `
  if (alpha[${i}] > 0.0) {
    vec4 s;
    if (plain[${i}]) s = texelFetch(pic${i}, px, 0);
    else {
      vec2 q = (where[${i}] * vec3(p, 1.0)).xy / view;
      s = q.x >= 0.0 && q.y >= 0.0 && q.x <= 1.0 && q.y <= 1.0 ? texture(pic${i}, vec2(q.x, 1.0 - q.y)) : vec4(0.0);
    }
    s *= alpha[${i}];
    c = s + c * (1.0 - s.a);
  }`).join('');
    const FS = `#version 300 es
precision highp float;
${Array.from({ length: n }, (_, i) => `uniform sampler2D pic${i};`).join('\n')}
uniform float alpha[${n}];
uniform bool plain[${n}];
uniform mat3 where[${n}]; // css px of the window -> css px of the picture
uniform vec2 view;        // the window, css px
uniform vec2 size;        // the canvas, device px
uniform float dpr;
out vec4 colour;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / dpr;
  vec4 c = vec4(0.0);${lay}
  colour = c;
}`;
    const names = ['view', 'size', 'dpr', ...Array.from({ length: n }, (_, i) => `pic${i}`)];
    p = program(this.gl, VS, FS, names);
    p.alpha = this.gl.getUniformLocation(p.p, 'alpha');
    p.where = this.gl.getUniformLocation(p.p, 'where');
    p.plain = this.gl.getUniformLocation(p.p, 'plain');
    this.programs.set(n, p);
    return p;
  }

  // The layers made so far laid together once and kept until one of them
  // changes: the ground's (terrain, meadow, roads, shadows, the night on the
  // ground) are still nearly always, under what moves every frame.
  keepTogether() {
    this.kept = { upTo: this.surfaces.length, pic: new Surface(this) };
  }

  // Each frame, once the layers are drawn: the canvas the window's size,
  // and the pictures laid on it – only when one of them changed (drawn
  // into, fading, moved), else the canvas shows what it showed.
  compose() {
    const { gl, canvas, surfaces, kept } = this;
    const now = performance.now();
    const dpr = canvasDpr(), W = innerWidth, H = innerHeight;
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    let resized = false;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      resized = true;
    }
    for (const s of surfaces) {
      if (s.tick(now)) s.dirty = true;
      const where = s.transform ? `${s.transform}` : '';
      if (where !== s.where) [s.where, s.dirty] = [where, true];
    }
    if (!resized && !surfaces.some((s) => s.dirty)) return;
    const under = kept ? surfaces.slice(0, kept.upTo) : [];
    const over = kept ? surfaces.slice(kept.upTo) : surfaces;
    for (const s of surfaces) if (!s.blank) s.resolve();
    if (kept && (resized || under.some((s) => s.dirty))) {
      kept.pic.width = w;
      kept.pic.height = h;
      kept.pic.bind();
      this.lay(under, w, h, dpr);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lay(kept ? [kept.pic, ...over] : over, w, h, dpr);
    for (const s of surfaces) s.dirty = false;
  }

  // `list` laid back to front on what's bound, `w` × `h` device px.
  lay(list, w, h, dpr) {
    const { gl } = this;
    this.reset();
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const shown = list.filter((s) => !s.blank);
    if (!shown.length) return;
    const p = this.composer(shown.length);
    gl.useProgram(p.p);
    gl.uniform2f(p.u.view, w / dpr, h / dpr);
    gl.uniform2f(p.u.size, w, h);
    gl.uniform1f(p.u.dpr, dpr);
    const alphas = new Float32Array(shown.length), mats = new Float32Array(shown.length * 9), plain = new Int32Array(shown.length);
    shown.forEach((s, i) => {
      alphas[i] = s.opacity;
      plain[i] = !s.transform && s.w === w && s.h === h ? 1 : 0;
      // the window's css px back to the picture's: the transform undone
      const m = s.transform ? s.transform.inverse() : null;
      mats.set(m ? [m.a, m.b, 0, m.c, m.d, 0, m.e, m.f, 1] : [1, 0, 0, 0, 1, 0, 0, 0, 1], i * 9);
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, s.tex);
      gl.uniform1i(p.u[`pic${i}`], i);
    });
    gl.uniform1fv(p.alpha, alphas);
    gl.uniform1iv(p.plain, plain);
    gl.uniformMatrix3fv(p.where, false, mats);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    // (let go: a layer drawing into its picture mustn't find it bound)
    for (let i = shown.length - 1; i >= 0; i--) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }
}
