// Trees and weather on the map (Renderer methods; see renderer.js): trees
// swaying in the wind, smoke and fire, and the mist lying in the valleys.

import { MIST, FLOOD, mistLevel, mistSurface, mistSVG, floodSVG, coverSVG, mistIn, mistOut, mistHold } from '../mist.js';
import { drawEnabled } from '../draw.js';
import { SVGNS, VIEW_SETTLE, r2, detailRank, TREE_SWAY } from './shared.js';

export class NatureDrawing {
  // Hide the objects (and their ground drawing) that lie outside the drawn
  // view: the browser then skips them when the view is redrawn (every
  // shape's line width is kept constant on screen, so every shown one has
  // to be laid out and painted again at each new zoom) and when the detail
  // level changes. All of them, or just `entries`.
  // The trees lean in the wind: each forest clump (feature) as a whole, and
  // each garden tree in a building's drawing (Painter.swayFrom) – sheared
  // about its foot, so the foot stays put and the top swings – by a few
  // sines over each other, their phase running across the map so gusts
  // roll through. `time` simulated seconds, `strength` how far a top leans
  // per height (config.weather.wind).
  //
  // Every lean repaints the map's whole object layer, so it is kept in
  // budget (TREE_SWAY): only trees on screen, at most `most` of them – a
  // share of those in view, picked by a hash of where each stands so the
  // same ones keep swaying as the view moves – only this close or closer,
  // and `fps` times a second. While the view moves they hold still where
  // they lean: the drawing is moved on the GPU then (placeView), and a
  // lean would paint it all again.
  swayTrees(time, strength) {
    const S = TREE_SWAY;
    strength *= Math.max(0, 1 - (this.light?.night ?? 0) / S.still);
    if (this.turning || performance.now() - this.movedAt < VIEW_SETTLE) return;
    const on = strength > 0 && this.drawn.zoom >= S.minZoom;
    if (!on && this.swayIdle) return;
    if (on && time >= this.swayTime && time - this.swayTime < 1 / S.fps) return;
    this.swayTime = time;
    const units = [];
    for (const e of this.objs.values()) {
      if (!e.shown) continue;
      if (e.swayAt !== e.at) this.swayUnits(e);
      for (const u of e.sway) units.push(u);
    }
    const share = on ? Math.min(1, S.most / Math.max(1, units.length)) : 0;
    for (const u of units) {
      let k = 0;
      if (u.h < share) {
        const lean = strength * (0.6 * Math.sin(time * 1.3 - u.ph) + 0.3 * Math.sin(time * 2.9 - u.ph * 1.7 + 1.1) + 0.25);
        k = Math.round(lean * 400) / 400;
      }
      if (k === u.lean) continue;
      u.lean = k;
      u.t = k ? `matrix(1 0 ${k} 1 ${r2(-k * u.foot[1])} 0)` : '';
      if (u.e) this.placeGroups(u.e); // (a clump: with its slide, mid-turn)
      else if (u.t) u.el.setAttribute('transform', u.t);
      else u.el.removeAttribute('transform');
    }
    this.swayIdle = !on;
  }

  // What leans in an object's drawing: a forest clump whole, or the garden
  // trees in a building's ({ el, foot, h: hash in [0, 1), ph: phase }).
  swayUnits(e) {
    e.swayAt = e.at;
    e.sway = [];
    const unit = (el, foot, whole) => {
      const h = Math.abs(Math.sin(foot[0] * 12.9898 + foot[1] * 78.233) * 43758.5453) % 1;
      e.sway.push({ el, foot, h, ph: foot[0] * 0.03 + foot[1] * 0.05, lean: 0, t: '', e: whole });
    };
    if (e.key[0] === 'f') {
      const f = this.world.features.get(Number(e.key.slice(1)));
      if (!f) return;
      unit(e.g, this.project(f.x, f.y), e);
    } else if (e.key[0] === 's') {
      for (const el of e.g.querySelectorAll('g.sway')) unit(el, el.dataset.foot.split(' ').map(Number));
    }
  }

  // Chimney smoke (particles.js) from the buildings in sight: `time`
  // simulated seconds, `env` the weather ({ wind, rain, mist }). Not from a
  // chimney under the mist, which hides it.
  smokeFrame(time, env) {
    if (!this.showAgents) return this.smoke.clear();
    const vents = [];
    const height = this.mistLevel != null ? this.groundHeight() : null;
    for (const e of this.objs.values()) {
      if (!e.vents || e.shown === false || e.ventsTurn !== this.camera.angle) continue;
      for (const v of e.vents) {
        if (height && (this.camera.lift?.(v.at[0], v.at[1]) ?? 0) + v.at[2] < this.mistLevel) continue;
        vents.push(v);
      }
    }
    this.smoke.frame(this.camera, this.strokeK, vents, time, env);
  }

  // A building on fire, burning out or put out (fire.js), drawn from its
  // windows and outline as drawn: `time` simulated seconds, `env` the weather.
  fireFrame(time, env) {
    this.fire.frame(this.camera, this.strokeK, (id) => this.objs.get(`s${id}`), time, env, (x, y, z) => this.project(x, y, z));
  }

  // A dream's flood (sim/dreams.js): `risen` 0 (none) to 1, the water's
  // top that share of the way from the lowest ground to the highest; drawn
  // as the mist is (it takes the mist's place while it's up), each step
  // coming in over the last.
  setFlood(risen) {
    if (risen === this.floodRisen) return;
    this.floodRisen = risen;
    this.dirty.add('mist');
  }

  // The mist (weather 'mist', mist.js): `risen` 0 (none) to 1, in steps
  // (sim/weather.js mistRisen); each step draws it again.
  setMist(risen) {
    if (risen === this.mistRisen) return;
    this.mistRisen = risen;
    this.dirty.add('mist');
  }

  // The ground's height as drawn (the relief's lift and the terrain), and
  // its lowest and highest over the map, for the mist's top.
  groundHeight() {
    const { camera, world } = this;
    return (x, y) => (camera.lift?.(x, y) ?? 0) + world.terrain.heightAt(x, y);
  }

  mistTop() {
    const { grid } = this.world;
    if (!this.groundRange) {
      const height = this.groundHeight();
      let lo = Infinity, hi = -Infinity;
      for (let y = 0; y < grid.height; y += 0.5) for (let x = 0; x < grid.width; x += 0.5) { const h = height(x, y); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      this.groundRange = [lo, hi];
    }
    return mistLevel(...this.groundRange, this.config.weather.mist, this.mistRisen);
  }

  // Each step of the mist rising or sinking comes in slowly over the last
  // (mistIn, mistOut) – the paper settling, the pen drawing its lines –
  // and so do the covers of what stands in it. Drawn again for another
  // reason (the view turned, the ground changed), it is just there.
  renderMist() {
    const { camera, world } = this;
    if (this.floodRisen) this.mistTop(); // (the ground's range)
    const flood = !!this.floodRisen;
    const level = flood ? this.groundRange[0] + this.floodRisen * (this.groundRange[1] - this.groundRange[0]) : this.mistRisen ? this.mistTop() : null;
    this.flooding = flood;
    const animate = drawEnabled() && level !== this.mistLevel && this.mistLevel !== undefined;
    const seed = Math.round((level ?? 0) * 1000) ^ world.seed;
    let svg = '';
    if (level != null) {
      const { grid } = world;
      const m = 1.2; // (as the contours: the ground is drawn a little past the map)
      const surface = mistSurface(camera, this.groundHeight(), [-m, -m, grid.width - 1 + m, grid.height - 1 + m], level);
      svg = (flood ? floodSVG : mistSVG)(surface, camera, world.seed);
    }
    const layer = this.layers.mist;
    const fade = flood ? FLOOD.fade : MIST.fade;
    // (the flood rising: the water already there stays whole under the next
    // step coming in over it, and goes once that's in – fading the one out
    // as the other comes, the ground showing through both, it blinks)
    const hold = flood && level != null && level > (this.mistLevel ?? -Infinity);
    if (animate) for (const old of layer.querySelectorAll(':scope > g:not(.leaving)')) (hold ? mistHold : mistOut)(old, { seed, fade });
    else layer.innerHTML = '';
    if (svg) {
      const g = layer.appendChild(document.createElementNS(SVGNS, 'g'));
      g.innerHTML = svg;
      if (animate) mistIn(g, { seed, fade });
    }
    if (animate) {
      this.mistAt = performance.now(); // (the night over it, mistCover)
      this.mistRising = (level ?? -Infinity) > (this.mistLevel ?? -Infinity);
    }
    this.mistLevel = level;
    for (const e of this.objs.values()) this.coverMist(e, animate);
    this.renderLights();
  }

  // What of an object is under the mist: covered over with paper and the
  // cut lumped (coverSVG), or all of it hidden – coming and going slowly
  // with `animate` (as the mist's own steps, renderMist).
  coverMist(e, animate = false) {
    animate &&= e.shown !== false;
    const seed = detailRank(e.key ?? '') * 1e9;
    for (const old of e.g.querySelectorAll(':scope > .mist-cover:not(.leaving)')) {
      if (animate) (this.flooding && this.mistRising ? mistHold : mistOut)(old, { seed, owner: e.g, fade: this.flooding ? FLOOD.fade : MIST.fade });
      else old.remove();
    }
    if (!animate) for (const old of e.g.querySelectorAll(':scope > .mist-cover')) old.remove();
    const level = this.mistLevel;
    let svg = '';
    if (level != null && e.at) {
      const [ax, ay] = e.at.anchor ?? e.at.points[0];
      const height = this.groundHeight();
      svg = coverSVG(this.camera, e.at, height(ax, ay), height, level, seed, this.flooding ? FLOOD : MIST);
    }
    const under = svg === 'under';
    if (under !== (e.g.mistUnderTo ?? e.g.classList.contains('mist-under'))) {
      // sinking out of sight or coming up again: it fades
      const g = e.g, ms = MIST.fade * 0.85;
      clearTimeout(g.mistUnder);
      g.mistUnderTo = under;
      if (animate) {
        g.fade = { at: performance.now(), ms, from: under ? 1 : 1 - MIST.paper, to: under ? 1 - MIST.paper : 1, ease: 'in-out' }; // (gl/objects.js)
        g.classList.remove('mist-under');
        g.mistUnder = setTimeout(() => {
          g.classList.toggle('mist-under', under);
          g.fade = null;
        }, ms);
      } else {
        g.fade = null;
        g.classList.toggle('mist-under', under);
      }
    }
    if (!svg || under) return;
    const g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('class', 'mist-cover');
    g.innerHTML = svg;
    e.g.appendChild(g);
    if (animate) mistIn(g, { seed, owner: e.g, fade: this.flooding ? FLOOD.fade : MIST.fade });
  }
}
