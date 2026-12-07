// Dreams, visions and omens: for the story's uncanny turns (a dream the
// night before, a sign nobody mentions). Tried out live in
// labs/dreams-lab.html; from the console cmd.dream('flood'), cmd.wake(),
// cmd.omen('cross').
//
// A dream takes the whole village. Its edge closes in from the screen's
// – blurred and dark, beating, or scribbled over (render/dreams.js) –, the
// people and cars are gone –
// nobody is about, only the animals – and then:
//
//   herd     a great herd of deer runs wild straight across the land,
//            through yards and fences, the hooves heard as they go
//            (DeerSystem.stampede)
//   fire     every house catches, one after another within a few breaths,
//            and burns, nobody coming; nothing is burnt when you wake
//            (render/fire.js setDream)
//   fields   the fields burn, a line of low flames walking across each,
//            black behind it (the same)
//   flood    the water comes up over the land in steps, level, the roofs
//            and the church standing out of it (the mist's drawing,
//            render/mist.js floodSVG)
//
// wake() ends it: the edge draws back, the picture goes pale a moment and
// all is as it was.
//
// An omen is smaller and comes in the waking day: the birds gather from
// all round into a figure in the sky – a cross, antlers, a wreath, a
// coffin – hold it a while and break (BirdSystem.form).

import { FireCanvas } from '../render/fire.js';
import { DreamFrame, DREAM_FRAME } from '../render/dreams.js';
import { fieldsOf } from './fields.js';

export const DREAMS = ['herd', 'fire', 'fields', 'flood'];

// The omens' figures: strokes as [across, up] points (grid steps, about
// the middle), a bird every `gap` along them.
const FIGURES = {
  cross: [[[0, -2.6], [0, 2.4]], [[-1.5, 1], [1.5, 1]]],
  antlers: [
    [[-0.3, -1.6], [-0.9, -0.2], [-1.4, 1], [-1.6, 2.4]], [[-0.95, -0.1], [-2, 0.4]], [[-1.3, 0.9], [-2.3, 1.6]], [[-1.45, 1.6], [-0.9, 2.5]],
    [[0.3, -1.6], [0.9, -0.2], [1.4, 1], [1.6, 2.4]], [[0.95, -0.1], [2, 0.4]], [[1.3, 0.9], [2.3, 1.6]], [[1.45, 1.6], [0.9, 2.5]],
  ],
  // (a funeral wreath, its two ribbons hanging)
  wreath: [arc(0, 0.6, 1.7, 0, Math.PI * 2, 24), [[-0.2, -1.1], [-0.6, -2.4]], [[0.2, -1.1], [0.7, -2.3]]],
  coffin: [[[-0.5, -2.4], [0.5, -2.4], [0.9, 1.2], [0.6, 2.4], [-0.6, 2.4], [-0.9, 1.2], [-0.5, -2.4]]],
};
export const OMENS = Object.keys(FIGURES);

function arc(cx, cy, r, a0, a1, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

// A figure's points, a bird every `gap` along its strokes, `size` times.
export function figurePoints(name, { gap = 0.24, size = 1 } = {}) {
  const strokes = FIGURES[name];
  if (!strokes) throw new Error(`Unknown omen '${name}' (${OMENS.join(', ')})`);
  const out = [];
  for (const line of strokes) {
    let left = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, ay] = line[i], [bx, by] = line[i + 1], len = Math.hypot(bx - ax, by - ay);
      for (let s = left; s <= len; s += gap / size) out.push([(ax + ((bx - ax) * s) / len) * size, (ay + ((by - ay) * s) / len) * size]);
      left = (gap / size - ((len - left) % (gap / size))) % (gap / size);
    }
  }
  return out;
}

export class Dreams {
  constructor({ world, renderer, deer, birds, ambience = null }) {
    this.world = world;
    this.renderer = renderer;
    this.deer = deer;
    this.birds = birds;
    this.ambience = ambience;
    this.on = null; // { kinds: Set, … } while dreaming
    this.edge = new DreamFrame(document.getElementById('dream'));
  }

  get dreaming() {
    return !!this.on;
  }

  // A dream begins (or another joins it): `kind` one of DREAMS. opts:
  //   herd   { count, angle, wide, speed }
  //   fire   { spread, ramp }  seconds over which they catch; to ablaze
  //   fields { speed, angle }  grid steps a second the fire walks
  //   flood  { height, step, every }  how high it comes (share of the way
  //          from the lowest ground to the highest), in steps of `step`
  //          every `every` seconds
  //   any    { edge }  how its edge looks: 'blur', 'scribble', 'cutout',
  //          or more of them ('blur scribble')
  start(kind, opts = {}) {
    if (opts.edge) DREAM_FRAME.style = opts.edge;
    if (!DREAMS.includes(kind)) throw new Error(`Unknown dream '${kind}' (${DREAMS.join(', ')})`);
    const { world, renderer } = this;
    this.on ??= { kinds: new Set(), fire: {} };
    const on = this.on;
    on.kinds.add(kind);
    renderer.dreaming = true;
    if (kind === 'herd') {
      on.herd = this.deer.stampede({ at: this.viewMiddle(), ...opts });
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
    return true;
  }

  // An omen: the birds into figure `name` (OMENS) over (x, y) – the middle
  // of the view if not given – `z` grid steps up, `size` times, held `hold`
  // seconds.
  omen(name, { x, y, z = 3.2, size = 1, hold = 9 } = {}) {
    const pts = figurePoints(name, { size });
    const cam = this.renderer.camera;
    if (x == null || y == null) [x, y] = this.viewMiddle(0.6);
    // (the map's way that runs across the screen, left to right)
    let [rx, ry] = cam.toWorld(1, -1);
    const l = Math.hypot(rx, ry);
    [rx, ry] = [rx / l, ry / l];
    if (this.renderer.project(x + rx, y + ry)[0] < this.renderer.project(x, y)[0]) [rx, ry] = [-rx, -ry];
    return this.birds.form(pts, { x, y, z, right: [rx, ry], hold }).birds.length;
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
    this.edge.frame(!!on, dt, { camera: r.camera, project: (x, y) => r.project(x, y) });
    if (!on) return;
    if (on.herd) {
      // the prints they leave, one every so far each runs
      for (const m of on.herd.members) {
        if (m.walked - (m.printed ?? -1) < 0.15) continue;
        m.printed = m.walked;
        const { width, height } = this.world.grid;
        if (m.x > 0 && m.y > 0 && m.x < width - 1 && m.y < height - 1) this.edge.print(m.x, m.y, m.facing);
      }
      // the hooves, now and again while they run
      if ((on.hooves -= dt) <= 0) {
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
