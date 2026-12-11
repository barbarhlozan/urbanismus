// Sun and night (Renderer methods; see renderer.js): the sun's place and
// the shadows it casts, swept across the view as it moves, the night's
// grey, and the lights – windows, lamps and headlights.

import { wobble } from '../painter.js';
import { VEHICLES } from '../vehicles.js';
import { drawIn, drawEnabled, DRAW } from '../draw.js';
import { SUN, DAY, sunFor, sunOfHour, lightOf, hourAt } from '../shadows.js';
import { NIGHT, softLamp, softFan, softPane, softSpill, headBeam } from '../lights.js';
import { sunStyle } from '../sunFree.js';
import { treeLightSector } from '../../../features/trees.js';
import { MIST, FLOOD } from '../mist.js';
import { hashKey, NO_COVER, COS30, r2 } from './shared.js';
import { elKeyOf } from './movers.js';

// An object's light shapes as path data, for the night's mask
// (renderLights), worked out once per drawing: its outline (Painter.covers)
// its rings turned anticlockwise, so that where they overlap they add up,
// and each window's pane with its glow and the light it throws on the
// ground (lights.js).
function lightShapes(night, px) {
  if (night.d?.px === px) return night.d;
  const xy = ([x, y]) => `${r2(x)} ${r2(y)}`;
  const ring = (pts) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) a += pts[i][0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * pts[i][1];
    return `M${(a > 0 ? pts : [...pts].reverse()).map(xy).join('L')}Z`;
  };
  night.d = {
    px,
    cover: night.covers.map(ring).join(''),
    wins: night.wins.map((w) => ({ n: w.n, pane: softPane(w.pts, NIGHT.glow * px), spill: w.spill && softSpill(w.spill) })).sort((p, q) => p.n - q.n),
  };
  return night.d;
}
// The densest tier of the paper's hatching (hatch.js) the shadows and the
// night keep at each level of detail: every line close up (3), every other
// further out, every 4th far out.
const SHADE_TIERS = [3, 2, 1];
// Seconds the night and the lights take to come to the hour's, when it
// jumps (they follow a day going by at once, however fast); how fast the
// windows go out (or come on), a share of them a second, at least.
const EASE = 0.35;
const WINDOWS_BY = 0.06;
// ms between the sun's moves between the day's steps (followSun)
const SUN_EVERY = 100;
// The day turned on faster than this (hours a second): the shadows follow
// every frame, the walls' hatching every STYLE_EVERY ms, and the hills'
// shadows, dear to work out, are away until it slows.
const RUSH = 0.5;
const STYLE_EVERY = 400;
// The hills' shadows follow the sun this far at a time (degrees, share of
// their length), at most every HILLS_EVERY ms, the new fading in over the old
// (gl/shadows.js).
const HILLS_BY = [2, 0.06];
const HILLS_EVERY = 1500;
// While the view turns the map is drawn in draft (goDraft): it leaves out
// the meadow's tufts and the buildings' and gardens' fine
// detail (styles.css, svg.draft), and the objects' shadows (cast for the
// view as it was, they would point the wrong way; the hills' stay, read
// again as it turns). Panning and zooming leave everything as it is:
// what is on the GPU is drawn anew cheaply, and the rest moves with the
// map. Once it rests the detail is back; the shadows wait until what the
// turn redraws is drawn (frame), then are hatched in in `steps`, `step`
// ms apart.
const DRAFT = { steps: 3, step: 80 };

// Seconds since this was last asked (at most 0.1).
function dtOf(r, name) {
  const now = performance.now(), dt = Math.min(0.1, (now - (r[name] ?? now)) / 1000);
  r[name] = now;
  return dt;
}

export class LightDrawing {
  // An object's shadow (shadows.js): the feet of its walls and the other
  // shapes it casts from, in world points, and how its ground projects –
  // kept on the object's entry, so the shadow alone can be drawn again for
  // another sun (renderShadows).
  nightOf(painter) {
    return { wins: painter.panes, covers: painter.covers() };
  }

  shadeOf(painter) {
    return painter.feet.length || painter.casts.length ? { feet: painter.feet, casts: painter.casts, project: painter.groundProjector() } : null;
  }

  // The day at step i (DAY.steps): the sun up or not. What goes on evenly
  // is followLight's and followSun's. Not mid-turn: false if put off, to
  // try again.
  setSun(i) {
    if (i == null || i === this.dayStep) return true;
    if (this.turning || this.bare) return false;
    const step = DAY.steps[i], drawn = this.dayStep != null;
    this.dayStep = i;
    this.dark = step.night ? 1 : 0;
    const on = step.sun != null;
    if (drawn && on === SUN.on) return true;
    SUN.on = on;
    if (on) [SUN.azimuth, SUN.length] = sunOfHour(this.hour()) ?? DAY.positions[step.sun];
    this.updateSunStyle(drawn && drawEnabled());
    this.hillsFor = null; // (with the day turned on fast, the hills' wait till it slows: followSun)
    if (!on || !this.rushing) this.dirty.add('hillshade');
    return true;
  }

  // The hour of the day (shadows.js DAY): the clock's, or where it is held.
  hour() {
    return DAY.on || DAY.held == null ? hourAt(this.world.time) : DAY.held;
  }

  // The sun going on (sunOfHour), a little at a time: the objects'
  // shadows follow it at once (cast on the GPU, gl/shadows.js), the walls'
  // hatching and the trees' shaded sides as the light comes round to them
  // (updateSunStyle), the hills' every so often. Not mid-turn.
  followSun() {
    if (this.turning || this.dayStep == null) return;
    const now = performance.now(), hour = this.hour();
    // (how fast the day goes, so far: hours a second, the shorter way round)
    const gone = Math.abs(((hour - (this.hourWas ?? hour) + 36) % 24) - 12), dt = now - (this.hourWasAt ?? now);
    this.hourWas = hour;
    this.hourWasAt = now;
    if (dt > 0 && gone < 3 && gone / (dt / 1000) > RUSH) this.rushedAt = now;
    this.rushing = now - (this.rushedAt ?? -1e9) < 200;
    if (!SUN.on) return;
    if (this.rushing || now - (this.sunFollowed ?? 0) >= SUN_EVERY) {
      this.sunFollowed = now;
      const at = sunOfHour(hour);
      if (at && (at[0] !== SUN.azimuth || at[1] !== SUN.length)) {
        [SUN.azimuth, SUN.length] = at;
        this.styleLate = true;
      }
    }
    if (this.styleLate && (!this.rushing || now - (this.styledAt ?? 0) > STYLE_EVERY)) {
      this.styledAt = now;
      this.styleLate = false;
      this.updateSunStyle(drawEnabled() && !this.rushing);
    }
    const was = this.hillsFor;
    if (this.rushing || (was && now - was.at < HILLS_EVERY)) return;
    if (was && Math.abs(was.azimuth - SUN.azimuth) < HILLS_BY[0] && Math.abs(was.length / SUN.length - 1) < HILLS_BY[1]) return;
    // (a first one, or one after the hills were away, just comes: renderShadeCanvas fades them)
    if (was && (this.hillsShown ?? 1) > 0.01) this.glShadows?.fadeHills();
    this.hillsFor = { azimuth: SUN.azimuth, length: SUN.length, at: now };
    this.dirty.add('hillshade');
  }

  // The lights of the hour (lightOf), every frame: how dark the night is,
  // how strong the shadows, how far up the lamps – eased, for an hour
  // jumped to – and the windows going on and out one by one.
  followLight(dt) {
    const at = lightOf(this.hour());
    const s = (this.light ??= { ...at }), k = this.rushing ? 1 : 1 - Math.exp(-dt / EASE);
    for (const name of ['night', 'shade', 'lamps']) {
      s[name] += (at[name] - s[name]) * k;
      if (Math.abs(s[name] - at[name]) < 0.002) s[name] = at[name];
    }
    const left = at.windows - s.windows, by = dt * Math.max(WINDOWS_BY, Math.abs(left) * 2);
    s.windows += Math.max(-by, Math.min(by, left));
    const on = s.lamps > 0;
    if (on !== this.lampsOn) {
      this.lampsOn = on;
      this.dirty.add('lights');
    }
    const now = performance.now();
    if (this.mistComing && s.night > 0 && now - this.mistLaid > 60) this.dirty.add('lights');
    if (Math.round(s.windows * 100) !== this.litDrawn && now - (this.litAt ?? 0) > 100) {
      this.litAt = now;
      this.dirty.add('lights');
    }
  }

  // The stylesheet for the sun and the view as they are (sunFree.js); with
  // `pen`, what it shows that it didn't is drawn in by the pen, on the
  // objects in sight.
  updateSunStyle(pen = false) {
    const sun = sunFor(this.camera), sector = treeLightSector(this.camera);
    this.styleAngle = this.camera.angle;
    // (written only when what it shows changes: each time restyles the drawings)
    const { css, shown } = sunStyle(sun, sector);
    if (css === this.sunStyleKey) return;
    this.sunStyleKey = css;
    const was = new Set(this.sunShown ?? []);
    this.sunShown = shown;
    this.sunCss.textContent = css;
    const fresh = shown.filter((s) => !was.has(s));
    if (!pen || !fresh.length || this.turning) return;
    const sel = fresh.join(', '), tile = this.camera.tile, scale = this.drawn.zoom;
    for (const e of this.objs.values()) {
      if (e.shown === false || !e.g?.isConnected || (e.box && !this.inView(e.box))) continue;
      const only = new Set(e.g.querySelectorAll(sel));
      if (only.size) drawIn([e.g], { tile, scale, only, speed: DRAW.detail });
    }
  }

  // The lights (lights.js), left out of the night (see the constructor).
  // On the ground: with the lamps on, a pool under every street lamp, and
  // the light a lit window low on its wall throws on the ground before it –
  // the objects, drawn over the ground, hide what of it lies behind them.
  // Over the objects, the night is their outlines (Painter.covers), painted
  // from the furthest to the nearest (this.order), each with its own lights
  // left out after it: the windows lit (so many hundredths of them, by each
  // window's number, Painter._window) and the lamps' heads – so a house
  // hides the windows behind it along its outline. Drawn again when the
  // lamps come on or go off, the windows change, objects are drawn anew,
  // and once a turn of the view rests; while it turns, the objects' night
  // lies over everything (it can't follow them), and the ground's pools
  // turn as a sheet.
  renderLights() {
    const px = this.camera.tile;
    const project = (x, y, z) => this.project(x, y, z);
    const turning = this.turning || !this.order;
    this.litDrawn = Math.round((this.light?.windows ?? 0) * 100);
    const lit = turning ? 0 : this.litDrawn;
    const cover = this.mistCover(), ground = [];
    this.glMist = [...cover];
    const view = `${this.camera.angle}|${px}`;
    for (const e of turning ? this.objs.values() : this.order) {
      // (the light where its head hangs: a street's lamp, or one set down by itself)
      const lamp = this.lampsOn && (e.key?.[0] === 'k' ? (e.lampHead ?? e.at?.points?.[0]) : e.lampHead);
      let head = '';
      if (lamp) {
        // (worked out once per view and lamp)
        if (e.lampD?.view !== view || e.lampD.at !== lamp) {
          e.lampD = { view, at: lamp, soft: softLamp(lamp[0], lamp[1], project, px, lamp[2]) };
        }
        ground.push(...e.lampD.soft);
        head = e.lampD.soft[1];
      }
      if (turning) continue;
      const under = e.g?.classList.contains('mist-under');
      const n = !under && e.night && lightShapes(e.night, px);
      if (n?.cover) cover.push(n.cover); // (by day too, for the night as it comes in or lifts)
      if (head) cover.push(head);
      if (lit && n) {
        for (const w of n.wins) {
          if (w.n >= lit) continue;
          cover.push(w.pane);
          if (w.spill) ground.push(w.spill);
        }
      }
      // (the mist it stands in, over its windows)
      if (this.mistLevel != null && e.g) for (const p of e.g.querySelectorAll(':scope > .mist-cover:not(.leaving) > .mist')) cover.push(p.getAttribute('d'));
    }
    this.glCover = cover;
    this.glGround = ground;
  }

  // The mist (renderMist), in the night as what stands is: its paper lies
  // over the ground's. While a step of it comes or goes, the strip it gains
  // or loses as far as it has got ([data, how far]), under the rest.
  mistCover() {
    // (at the pace its paper comes in, mist.js plan: over 0.85 of a step,
    // the flood's quicker than the mist's – else the strip shows white,
    // paper before the night is over it, or dark, the night over the
    // ground's night before its paper is in)
    const fade = (this.flooding ? FLOOD.fade : MIST.fade) * 0.85;
    const now = performance.now(), k = Math.min(1, (now - (this.mistAt ?? -1e9)) / fade);
    const of = (g) => [...g.querySelectorAll('.mist')].map((p) => p.getAttribute('d'));
    const groups = [...this.layers.mist.children];
    const old = groups.filter((g) => g.classList.contains('leaving')).pop(), cur = groups.find((g) => !g.classList.contains('leaving'));
    this.mistComing = k < 1;
    this.mistLaid = now;
    if (k >= 1) return cur ? of(cur) : [];
    // (the night's sheet takes a mask's value through smoothstep(0.3, 0.8)
    // – gl/hatching.js – so undo that, for the night to be as far in as
    // the paper is)
    const toMask = (a) => 0.3 + 0.5 * (0.5 - Math.sin(Math.asin(1 - 2 * a) / 3));
    const [part, whole, far] = this.mistRising ? [cur, old, toMask(k)] : [old, cur, toMask(1 - k)];
    return [...(part ? of(part).map((d) => [d, far]) : []), ...(whole ? of(whole) : [])];
  }

  // The lights of what moves, at night (with the lamps on): a beam on the
  // ground ahead of every car, bus, lorry and train (lights.js headBeam),
  // as polygons in scene px, for the night to leave out
  // (renderNightGround) – over the map's drawing, under what moves and
  // under the buildings in front.
  headlights() {
    const out = [];
    if (!this.lampsOn || !this.showAgents) return out;
    const beam = (x, y, dx, dy, long, seed) => {
      const pts = headBeam(x, y, dx, dy, long, seed).map(([px, py]) => this.projectDeck(px, py, 0.02));
      if (pts.some(([sx, sy]) => this.pen.onScreen(sx, sy))) out.push(pts);
    };
    for (const a of this.agents.visible()) {
      if (!(a.bus || a.truck || a.trip?.mode === 'drive') || a.afoot) continue;
      let dx, dy;
      if (a.bus || a.truck) {
        const l = Math.hypot(a.x - a.tx, a.y - a.ty);
        if (l < 1e-4) continue;
        [dx, dy] = [(a.x - a.tx) / l, (a.y - a.ty) / l];
      } else {
        const h = this.agentEls.get(elKeyOf(a))?.heading;
        if (h == null) continue;
        const t = (h / VEHICLES.headings) * Math.PI * 2;
        [dx, dy] = [Math.cos(t), Math.sin(t)];
      }
      const [wx, wy] = wobble(a.x, a.y);
      beam(a.x + wx + dx * 0.08, a.y + wy + dy * 0.08, dx, dy, false, typeof a.id === 'number' ? a.id : hashKey(a.id));
    }
    // the story's car with its lights on (sim/dreams.js drive), out where
    // no road goes
    for (const c of this.agents.cars?.parked() ?? []) {
      if (c.lights) beam(c.x + Math.cos(c.angle) * 0.08, c.y + Math.sin(c.angle) * 0.08, Math.cos(c.angle), Math.sin(c.angle), false, c.id);
    }
    // a lamp carried at night (the story's `go … with light`): a small
    // round of light on the ground about whoever carries it
    for (const a of this.agents.actors.values()) {
      if (!a.light) continue;
      const pts = Array.from({ length: 12 }, (_, i) => {
        const t = (i / 12) * Math.PI * 2, r = 0.2 * (1 + 0.12 * Math.sin(t * 3 + a.x));
        return this.projectDeck(a.x + Math.cos(t) * r, a.y + Math.sin(t) * r, 0.02);
      });
      if (pts.some(([sx, sy]) => this.pen.onScreen(sx, sy))) out.push(pts);
    }
    const half = this.config.trains.length / 2;
    for (const t of this.trains.visible()) {
      const [x, y, dx, dy] = t.points[0] ?? [];
      if (x == null) continue;
      const l = Math.hypot(dx, dy) || 1;
      beam(x + (dx / l) * half, y + (dy / l) * half, dx / l, dy / l, true, hashKey(String(t.id)));
    }
    return out;
  }

  // The shadows (gl/shadows.js), for the camera as it is (glView),
  // fading with the weather as they do (--sun, main.js); the objects'
  // hidden while the view turns (hideShadows), hatched in once it rests.
  renderShadeCanvas() {
    const d = this.drawn;
    if (!d || !this.glShadows) return;
    const sun = this.svg.style.getPropertyValue('--sun');
    if (sun !== this.shadeSun) {
      this.shadeSun = sun;
      // (faded as the sun goes, as a CSS transition of --sun would: 4 s)
      const shade = this.glShadows.canvas, k = sun === '' ? 1 : parseFloat(sun);
      if (this.shadeFaded) shade.fade(k, 4000);
      else shade.opacity = k;
      this.shadeFaded = true;
    }
    const look = {
      view: this.glView(),
      hatch: SUN.hatch, tier: SHADE_TIERS[this.lodLevel ?? 0] ?? 1, px: this.camera.tile, stroke: this.strokeK,
    };
    // the sun the objects' shadows are cast by (gl/shadows.js castPieces):
    // its shift on the ground, and a shift on the ground on screen
    const cam = this.camera, [ux, uy] = cam.toView(1, 0), [vx, vy] = cam.toView(0, 1), T = cam.tile;
    const casting = {
      cast: SUN.on && SUN.hatch ? sunFor(cam).cast : [0, 0],
      iso: [(ux - uy) * COS30 * T, (ux + uy) * 0.5 * T, (vx - vy) * COS30 * T, (vx + vy) * 0.5 * T],
    };
    // (the hills' away while the day is turned on fast, back once it slows)
    const gone = this.rushing || (this.hillsFor == null && SUN.on), step = dtOf(this, 'hillsAt') / 0.5;
    this.hillsShown = Math.max(0, Math.min(1, (this.hillsShown ?? 1) + (gone ? -step : step)));
    this.glShadows.draw({ ...look, strength: this.light?.shade ?? 1, hills: this.hillsShown, hold: (this.shadesOff && !this.shadesComing) || this.turning, shown: this.shadesShown ?? 1, sun: casting });
  }

  hideShadows() {
    this.shadesComing = false;
    if (this.shadesOff) return;
    this.shadesOff = true;
    cancelAnimationFrame(this.shadesIn);
    this.shadesShown = 0;
  }

  // The shadows hatched in again once the view rests and what it redraws
  // is drawn (frame).
  showShadows() {
    this.shadesOff = this.shadesComing = false;
    const { steps, step } = DRAFT;
    this.shadesShown = 1;
    if (!drawEnabled()) return;
    const start = performance.now();
    const next = () => {
      const i = Math.min(steps, Math.floor((performance.now() - start) / step) + 1);
      this.shadesShown = i / steps;
      if (i < steps) this.shadesIn = requestAnimationFrame(next);
    };
    next();
  }

  // The night, every frame (gl/night.js): as dark as the hour has it, the
  // lights left out – on the ground, the lamps' pools, the windows' light
  // and the beams of what moves; over the objects, their lit windows.
  renderNightCanvases(dt) {
    this.followLight(dt);
    if (!this.glNight || !this.drawn) return;
    const view = this.glView();
    const look = { dark: this.light.night * NIGHT.wash, lit: this.light.lamps, hatch: SUN.hatch };
    this.glNight[0].draw(view, { ...look, lights: this.glGround, sheet: this.nightSheet, beams: this.headlights() });
    // (while the view turns the objects' night can't follow them: they go
    // without, bare paper, as they are drawn bare – the lights on the ground
    // and the mist stay)
    this.glNight[1].draw(view, { ...look, cover: this.turning ? this.glMist ?? NO_COVER : this.glCover, sheet: this.nightSheet });
  }

  // Every object's shadow drawn again from its feet, with SUN as it is
  // now – without repainting the objects (mark the layer dirty after a
  // change to SUN).
  renderShadows() {
    for (const e of this.objs.values()) this.glShadows?.castInto(e.sg, e.shade);
  }
}
