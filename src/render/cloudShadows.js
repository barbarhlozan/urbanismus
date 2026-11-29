// Where the clouds are: drifting over the map, sliding slowly with the
// wind, each at the place on the ground its shadow would lie. Their shadows
// aren't drawn (as hatching they read as any other shadow, not a cloud's);
// zoomed far out, the clouds themselves are, up above (cloudsAbove.js).
//
// The clouds live in scene units (the map's own px at zoom 1), so they stay
// put on the map as it is panned or zoomed; each is squashed onto the
// ground (the view is isometric). Only those
// near the view are kept: they come in from beyond its edge, and while the
// sky is clouding over (the cover growing) more fade in where they are
// seen, as they fade out when it clears. Rain and storm have none – it is
// all shade then, and the walls lose their shading instead
// (config.weather.sun, cover).

export const CLOUD_SHADOWS = {
  // grid units² of map per cloud under a cloudy sky (cover 1; config
  // .weather.cover); a cloud's width, grid units, from a thin sky's to a
  // cloudy one's
  spread: 520,
  size: { thin: [3, 7], cloudy: [5, 20] },
  lumps: [2, 4],      // lumps in one cloud
  squash: 0.58,       // on the ground: height per width (isometric)
  wind: 0.22,         // grid units per simulated second
  fade: 6,            // seconds to fade in or out
  most: 80,           // clouds kept at most (far zoomed out)
};

const between = (rnd, [a, b]) => a + rnd() * (b - a);
// a number about 0 – roughly bell-shaped, so most nudges are small
const nudge = (rnd) => (rnd() + rnd() + rnd() - 1.5) / 1.5;

export class CloudShadows {
  constructor(seed = 1) {
    this.clouds = [];
    this.view = null;
    // the wind's way across the map, the same for a town every time
    const a = ((seed * 2654435761) >>> 0) / 4294967296 * Math.PI * 2;
    this.windAngle = a;
    this.wind = [Math.cos(a), Math.sin(a) * CLOUD_SHADOWS.squash];
  }

  // One frame: `dt` simulated seconds, `cover` how cloudy (config.weather
  // .cover: 1 cloudy, 0 none).
  frame(dt, camera, cover) {
    const C = CLOUD_SHADOWS;
    const tile = camera.tile, zoom = camera.zoom;
    const W = innerWidth, H = innerHeight;
    // the view in scene units, and around it as far as a cloud reaches
    const v = { x0: -camera.panX / zoom, y0: -camera.panY / zoom, x1: (W - camera.panX) / zoom, y1: (H - camera.panY) / zoom };
    const m = C.size.cloudy[1] * tile;
    const out = { x0: v.x0 - m, y0: v.y0 - m, x1: v.x1 + m, y1: v.y1 + m };
    const first = !this.view;
    this.view = v;

    // drift, fade, and let go of those gone off past the edge or faded out
    const step = C.wind * tile * dt;
    const fade = dt / C.fade;
    this.clouds = this.clouds.filter((c) => {
      c.x += this.wind[0] * step;
      c.y += this.wind[1] * step;
      if (c.leaving) c.a -= fade;
      else if (c.a < 1) c.a = Math.min(1, c.a + fade);
      return c.a > 0 && c.x > out.x0 && c.x < out.x1 && c.y > out.y0 && c.y < out.y1;
    });

    // as many as the sky wants over this much map
    const area = ((out.x1 - out.x0) * (out.y1 - out.y0)) / (tile * tile * C.squash);
    const want = Math.min(C.most, Math.round((area / C.spread) * cover));
    const staying = this.clouds.filter((c) => !c.leaving);
    for (let i = want; i < staying.length; i++) staying[i].leaving = true;
    // new ones come in from beyond the edge – unless the sky is clouding
    // over or the view zoomed, when they may fade in where it is seen
    const anywhere = first || cover > this.cover || zoom !== this.zoom;
    this.cover = cover;
    this.zoom = zoom;
    const inside = (x, y) => x > v.x0 - m / 2 && x < v.x1 + m / 2 && y > v.y0 - m / 2 && y < v.y1 + m / 2;
    for (let i = staying.length; i < want; i++) {
      let x, y, tries = 0;
      do {
        x = out.x0 + Math.random() * (out.x1 - out.x0);
        y = out.y0 + Math.random() * (out.y1 - out.y0);
      } while (!anywhere && inside(x, y) && ++tries < 30);
      if (!anywhere && inside(x, y)) break; // (no room past the edge: wait for the wind)
      this.clouds.push(this.cloud(x, y, cover, tile, inside(x, y) && !first ? 0 : 1));
    }
  }

  // A cloud: a few lumps strung out along the wind.
  cloud(x, y, cover, tile, a) {
    const C = CLOUD_SHADOWS;
    const rnd = Math.random;
    const k = Math.min(1, cover);
    const w = between(rnd, [0, 1].map((i) => C.size.thin[i] + (C.size.cloudy[i] - C.size.thin[i]) * k)) * tile;
    const n = Math.round(between(rnd, C.lumps));
    const lumps = [];
    for (let i = 0; i < n; i++) {
      // on the ground, `u` along the wind and `v` across it
      const u = (n === 1 ? 0 : i / (n - 1) - 0.5) * w * 0.55 + nudge(rnd) * w * 0.08;
      const v = nudge(rnd) * w * 0.12;
      const ru = w * (0.25 + rnd() * 0.12) * (1 - Math.abs(u) / w), rv = ru * (0.55 + rnd() * 0.3);
      lumps.push({ u, v, ru, rv });
    }
    return { x, y, w, tile, lumps, a };
  }
}
