// Dreams, visions and omens: for the story's uncanny turns (a dream the
// night before, a sign nobody mentions). Tried out live in
// labs/dreams-lab.html; from the console cmd.dream('flood'), cmd.wake(),
// cmd.rooks(4).
//
// A dream takes the whole village. Its edge closes in from the screen's
// – blurred and dark, beating, or scribbled over (render/dreams.js) –, the
// people and cars are gone –
// nobody is about, only the animals – and then:
//
//   herd     deer come out of the dark one by one all round the middle of
//            the view (the pond, in the showcase), faint and then clear, and
//            stand looking at it (DeerSystem.gather); `{ run: true }`: a
//            great herd runs wild straight across the land instead, through
//            yards and fences, the hooves heard as they go (stampede)
//   fire     every house catches, one after another within a few breaths,
//            and burns, nobody coming; nothing is burnt when you wake
//            (render/fire.js setDream)
//   fields   the fields burn, a line of low flames walking across each,
//            black behind it (the same)
//   flood    the water comes up over the land in steps, level, the roofs
//            and the church standing out of it (the mist's drawing,
//            render/mist.js floodSVG)
//
// How strong the edge is the story says too (setVision: `vision 0.4`), and
// without a dream it is a waking day's unease.
//
// wake() ends it: the edge draws back, the picture goes pale a moment and
// all is as it was.
//
// And what isn't a dream: a car's tracks in the mud and the car at their
// end, left there (tracks, car), for the story's search.
//
// An omen is smaller and comes in the waking day: rooks, a flock of them
// wheeling slow over one house, the pond, a field, as long as they are let
// (BirdSystem.rooks).

import { FireCanvas } from '../render/fire.js';
import { DreamFrame, DREAM_FRAME } from '../render/dreams.js';
import { fieldsOf } from './fields.js';

export const DREAMS = ['herd', 'fire', 'fields', 'flood'];

// Where on a roof the rooks sit: the ridge `length` grid steps long, at
// `under` the chimney's height, turned `turn` from across the front, a
// rook every `gap` along it.
export const RIDGE = { length: 0.7, under: 0.86, turn: 0, gap: 0.08 };

// Round (x, y) on the ground, scattered thicker in the middle (from
// `inner` out).
function groundPerches(x, y, count, inner = 0.2) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, r = inner + Math.random() ** 0.7 * 1.3;
    out.push([x + Math.cos(a) * r, y + Math.sin(a) * r, 0, 'ground']);
  }
  return out;
}

export class Dreams {
  constructor({ world, renderer, deer, birds, cars = null, ambience = null }) {
    this.world = world;
    this.cars = cars;
    this.storyCar = null;
    this.renderer = renderer;
    this.deer = deer;
    this.birds = birds;
    this.ambience = ambience;
    this.on = null; // { kinds: Set, … } while dreaming
    this.vision = null; // how strong the edge is, 0 – 1, when the story says (null: a dream's whole)
    this.edge = new DreamFrame(document.getElementById('dream'));
  }

  get dreaming() {
    return !!this.on;
  }

  // A dream begins (or another joins it): `kind` one of DREAMS. opts:
  //   herd   { count, ring, over } round the view's middle, or with `run`
  //          { count, angle, wide, speed } across the land
  //   fire   { spread, ramp }  seconds over which they catch; to ablaze
  //   fields { speed, angle }  grid steps a second the fire walks
  //   flood  { height, step, every }  how high it comes (share of the way
  //          from the lowest ground to the highest), in steps of `step`
  //          every `every` seconds
  //   any    { edge }  how its edge looks: 'blur', 'scribble', 'cutout',
  //          or more of them ('blur scribble')
  //   any    { frame }  DREAM_FRAME's numbers to change (the blur, the
  //          scribbles…); with no `kind` only these and `edge` are set
  start(kind, opts = {}) {
    if (opts.edge) DREAM_FRAME.style = opts.edge;
    if (opts.frame) Object.assign(DREAM_FRAME, opts.frame);
    if (!kind) return true;
    if (!DREAMS.includes(kind)) throw new Error(`Unknown dream '${kind}' (${DREAMS.join(', ')})`);
    const { world, renderer } = this;
    this.on ??= { kinds: new Set(), fire: {} };
    const on = this.on;
    on.kinds.add(kind);
    renderer.dreaming = true;
    if (kind === 'herd') {
      on.herd = opts.run ? this.deer.stampede({ at: this.viewMiddle(), ...opts }) : this.deer.gather({ at: this.viewMiddle(), ...opts });
      on.hooves = 0;
    } else if (kind === 'fire') {
      on.fire.houses = { ids: new Set(world.structures.keys()), at: world.time, spread: opts.spread ?? 5, ramp: opts.ramp ?? 9 };
    } else if (kind === 'fields') {
      const fields = world.crops ? fieldsOf(world).list.filter((f) => f.area >= 0.3) : [];
      const angle = opts.angle ?? Math.random() * Math.PI * 2;
      on.fire.fields = { at: world.time, speed: opts.speed ?? 0.45, pts: FireCanvas.fieldFire(world, fields, angle) };
    } else if (kind === 'flood') {
      on.flood = { to: opts.height ?? 0.6, step: opts.step ?? 0.07, every: opts.every ?? 3, wait: 0, risen: renderer.floodRisen ?? 0 };
    }
    renderer.fire.setDream({ ...on.fire });
    return true;
  }

  // Awake: all as it was.
  wake() {
    if (!this.on) return false;
    const { renderer } = this;
    if (this.on.herd) this.deer.herds.delete(this.on.herd.id);
    renderer.fire.setDream(null);
    renderer.setFlood(0);
    renderer.dreaming = false;
    this.on = null;
    this.vision = null;
    this.edge.waken();
    return true;
  }

  // How strong the edge is, 0 (gone) to 1 (a dream's whole): the story's
  // `vision 0.4`, a blur creeping in at the edges of the waking day as
  // much as of a dream; null back to the dream's own (whole while one is
  // on, none without).
  setVision(v) {
    if (v != null && !(v >= 0 && v <= 1)) throw new Error('vision: how strong, 0 … 1');
    this.vision = v;
    return true;
  }

  // Rooks wheeling over `where` – a house (its number, or the building
  // itself), a point [x, y], or the middle of the view (null); opts as
  // BirdSystem.rooks (count, r, z, hold, circle), and `sit`: after a few
  // rounds they come down and sit – 'roof' (the house's, along its ridge
  // and on its chimney) or 'ground' (round the place). A flock already
  // there goes first.
  rooks(where = null, opts = {}) {
    let x = opts.x, y = opts.y, s = null;
    if (typeof where === 'number') {
      s = this.world.structureByNo?.(where);
      if (!s) throw new Error(`No house č. p. ${where}`);
    } else if (where && typeof where === 'object' && !Array.isArray(where)) s = where;
    else if (Array.isArray(where)) [x, y] = where;
    if (s) [x, y] = this.middleOf(s);
    if (x == null || y == null) [x, y] = this.viewMiddle(0.55);
    const count = opts.count ?? 36;
    const sit = opts.sit === 'roof' && !s ? 'ground' : opts.sit;
    const perches = sit === 'roof' ? this.roofPerches(s, count) : sit === 'ground' ? groundPerches(x, y, count) : null;
    this.birds.leave();
    return this.birds.rooks({ ...opts, count, x, y, perches }).birds.length;
  }

  middleOf(s) {
    if (s.free) return [s.x, s.y];
    const ns = this.world.nodesOf(s).map((n) => this.world.grid.xy(n));
    return [ns.reduce((m, p) => m + p[0], 0) / ns.length, ns.reduce((m, p) => m + p[1], 0) / ns.length];
  }

  // Along a house's ridge – through its chimney, across its front – a
  // little under the chimney's mouth; and two on the chimney itself.
  roofPerches(s, count) {
    const e = this.renderer.objs?.get(`s${s.id}`);
    const [cx, cy] = this.middleOf(s);
    const ground = (x, y) => this.world.terrain.heightAt(x, y);
    const vent = e?.vents?.[0]?.at;
    const top = vent ? vent[2] - ground(vent[0], vent[1]) : (e?.at?.top ?? 0.5) * 0.85;
    const [ox, oy] = vent ? [vent[0], vent[1]] : [cx, cy];
    const a = (s.angle ?? (s.rotation ?? 0) * Math.PI / 2) + Math.PI / 2 + (RIDGE.turn ?? 0);
    const dx = Math.cos(a), dy = Math.sin(a), out = [];
    if (vent) out.push([vent[0], vent[1], top + 0.02, 'roof'], [vent[0] + dx * 0.03, vent[1] + dy * 0.03, top + 0.02, 'roof']);
    // a row along the ridge, a little apart; the rest down round the house
    const row = Math.min(count - out.length, Math.floor(RIDGE.length / RIDGE.gap));
    const mid = (cx - ox) * dx + (cy - oy) * dy;
    for (let i = 0; i < row; i++) {
      const t = mid + ((i + 0.5) / row - 0.5) * RIDGE.length + (Math.random() - 0.5) * RIDGE.gap * 0.4;
      out.push([ox + dx * t, oy + dy * t, top * RIDGE.under, 'roof']);
    }
    if (out.length < count) out.push(...groundPerches(cx, cy, count - out.length, 0.9));
    return out;
  }

  // Where a thing is: a building (its middle) or [x, y].
  pointOf(where) {
    return Array.isArray(where) ? where : this.middleOf(where);
  }

  // A car's tracks from `from` to `to` (buildings or [x, y]), a gentle bend
  // in them, setting off from beside the building; null: gone.
  tracks(from, to) {
    if (!from) return this.edge.setRuts([]);
    let [ax, ay] = this.pointOf(from);
    const [bx, by] = this.pointOf(to);
    const len = Math.hypot(bx - ax, by - ay) || 1;
    // (out of the yard, not through the house)
    if (!Array.isArray(from)) [ax, ay] = [ax + ((bx - ax) / len) * 0.9, ay + ((by - ay) / len) * 0.9];
    const L = Math.hypot(bx - ax, by - ay) || 1, bend = 0.18 * L * (Math.random() < 0.5 ? -1 : 1);
    const cx = (ax + bx) / 2 - ((by - ay) / L) * bend, cy = (ay + by) / 2 + ((bx - ax) / L) * bend;
    const n = Math.max(2, Math.round(L / 0.05)), pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const x = u * u * ax + 2 * u * t * cx + t * t * bx, y = u * u * ay + 2 * u * t * cy + t * t * by;
      const dx = 2 * u * (cx - ax) + 2 * t * (bx - cx), dy = 2 * u * (cy - ay) + 2 * t * (by - cy);
      pts.push([x, y, Math.atan2(dy, dx)]);
    }
    this.edge.setRuts(pts);
    return pts.length;
  }

  // A car left standing at `where` (a building's side or [x, y]) – at the
  // tracks' end, nosed their way, if they end there; null: gone. `stuck`:
  // sunk in a ditch, leaning, nobody in it.
  car(where, { stuck = false } = {}) {
    if (this.storyCar) this.cars?.remove(this.storyCar);
    this.storyCar = null;
    this.drive = null;
    this.edge.printsNew = true;
    if (!where || !this.cars) return false;
    let [x, y] = this.pointOf(where), angle = Math.random() * Math.PI * 2;
    const end = this.edge.ruts.at(-1);
    if (end && Math.hypot(end[0] - x, end[1] - y) < 0.5) [x, y, angle] = end;
    // (at the end of a lane: nosed along it, on into the field)
    else if (Array.isArray(where)) angle = this.laneWay(x, y) ?? angle;
    this.storyCar = this.cars.add({ story: true, curb: true, x, y, angle, tilt: stuck ? 0.35 : 0 });
    return true;
  }

  // The way a lane runs into its end at (x, y), or null: from the dot
  // before it.
  laneWay(x, y) {
    const w = this.world, layer = w.networks?.road;
    if (!layer) return null;
    const scale = layer.scale ?? 1;
    for (const [a, b] of layer.graph.edges()) {
      if (!w.isLane(a, b)) continue;
      for (const [f, t] of [[a, b], [b, a]]) {
        const [tx, ty] = layer.grid.xy(t).map((v) => v * scale);
        if (Math.hypot(tx - x, ty - y) > 0.01) continue;
        const [fx, fy] = layer.grid.xy(f).map((v) => v * scale);
        return Math.atan2(ty - fy, tx - fx);
      }
    }
    return null;
  }

  // A car drives off from `from` (a building), away from the village and
  // out into the dark – its lights on, with `lights` – and some way out
  // they go out, and it's gone.
  driveOff(from, { lights = true } = {}) {
    this.car(null);
    if (!from || !this.cars) return false;
    const [ax, ay] = this.pointOf(from);
    // (away from the village's middle)
    const all = [...this.world.structures.values()].filter((s) => !s.ruin).map((s) => this.middleOf(s));
    const mx = all.reduce((n, p) => n + p[0], 0) / (all.length || 1), my = all.reduce((n, p) => n + p[1], 0) / (all.length || 1);
    let a = Math.atan2(ay - my, ax - mx);
    if (!all.length || Math.hypot(ax - mx, ay - my) < 0.1) a = Math.random() * Math.PI * 2;
    const { width, height } = this.world.grid;
    const to = [Math.max(1, Math.min(width - 2, ax + Math.cos(a) * 6)), Math.max(1, Math.min(height - 2, ay + Math.sin(a) * 6))];
    const sx = ax + Math.cos(a) * 0.9, sy = ay + Math.sin(a) * 0.9;
    const mid = [(sx + to[0]) / 2 - Math.sin(a) * 1.2, (sy + to[1]) / 2 + Math.cos(a) * 1.2];
    this.storyCar = this.cars.add({ story: true, curb: true, x: sx, y: sy, angle: a, lights, driven: 0 });
    this.drive = { from: [sx, sy], mid, to, t: 0, len: Math.hypot(to[0] - sx, to[1] - sy) * 1.1, speed: 0.5 };
    // its tracks, out of the yard and on a little, till they're lost in the grass
    const ruts = [];
    for (let t = 0; t <= 0.3; t += 0.008) ruts.push(this.along(t));
    this.edge.setRuts(ruts);
    return true;
  }

  // [x, y, angle] at `t` along the drive's bend.
  along(t) {
    const d = this.drive, u = 1 - t, [ax, ay] = d.from, [cx, cy] = d.mid, [bx, by] = d.to;
    return [u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by, Math.atan2(2 * u * (cy - ay) + 2 * t * (by - cy), 2 * u * (cx - ax) + 2 * t * (bx - cx))];
  }

  // The driving car, along its bend; at the end its lights out, then gone.
  driving(dt) {
    const d = this.drive, c = this.storyCar;
    if (!d || !c) return;
    d.t += (dt * d.speed) / d.len;
    if (d.t >= 1) {
      c.lights = false;
      if (d.t >= 1.15) this.car(null);
      return;
    }
    const [x, y, angle] = this.along(d.t);
    c.driven += Math.hypot(x - c.x, y - c.y);
    [c.x, c.y, c.angle] = [x, y, angle];
  }

  // The rooks off, all together.
  rooksOff() {
    this.birds.leave();
    return true;
  }

  // The ground in the middle of the view (`down` of the way down it).
  viewMiddle(down = 0.5) {
    const cam = this.renderer.camera;
    return cam.unproject(...cam.clientToScene(innerWidth / 2, innerHeight * down));
  }

  // Every frame: `dt` real seconds, `simDt` the town's.
  update(dt, simDt) {
    const on = this.on;
    const r = this.renderer;
    this.edge.frame(this.vision ?? (on ? 1 : 0), dt, { camera: r.camera, project: (x, y, z) => r.project(x, y, z) });
    this.driving(dt);
    if (!on) return;
    if (on.herd) {
      // the prints they leave, one every so far each runs
      for (const m of on.herd.members) {
        if (m.at != null && on.herd.time < m.at) continue; // (a gathering's: once it's there)
        if (m.walked - (m.printed ?? -1) < 0.15) continue;
        m.printed = m.walked;
        const { width, height } = this.world.grid;
        if (m.x > 0 && m.y > 0 && m.x < width - 1 && m.y < height - 1) this.edge.print(m.x, m.y, m.facing);
      }
      // the hooves, now and again while they run (a gathering stands silent)
      if (on.herd.state === 'run' && (on.hooves -= dt) <= 0) {
        on.hooves = 8;
        this.ambience?.trample?.();
      }
      if (!this.deer.herds.has(on.herd.id)) on.herd = null;
    }
    const f = on.flood;
    if (f && f.risen < f.to && (f.wait -= simDt) <= 0) {
      f.wait = f.every;
      f.risen = Math.min(f.to, f.risen + f.step);
      this.renderer.setFlood(Math.round(f.risen * 1000) / 1000);
    }
  }
}
