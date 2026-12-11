// What moves (Renderer methods; see renderer.js): trains, canoes, deer and
// livestock, people, cyclists and cars – placed each frame, boiling and
// puffing exhaust – and the level crossings' signs.

import { THEME } from '../../theme.js';
import { wobble } from '../painter.js';
import { VEHICLES, vehicleSVG, modelFor, truckFor, headingIndex } from '../vehicles.js';
import { EXHAUST, puffShapes } from '../exhaust.js';
import { PEOPLE, bodyFor, walkerSVG, cyclistSVG, canoeSVG, canoeMarkSVG } from '../people.js';
import { DEER, deerSVG, deerMark } from '../deer.js';
import { LIVESTOCK, livestockSVG, livestockMark } from '../livestock.js';
import { drawEnabled, growScale, shrinkScale } from '../draw.js';
import { AGENT_STYLES, shapesOf, shape, boiled } from '../agentCanvas.js';
import { signsAt, signSVG, flashSVG, litLight } from '../crossings.js';
import { carMark, personMark } from '../marks.js';
import { r2 } from './shared.js';

// A closed outline, its points (gl/movers.js drawScene).
const outline = (pts) => ({ pts });

// A bird's look (renderBirds): wingtip to wingtip in grid steps – and never
// less than `least` css px on screen, so they still show zoomed out – its
// pen in --strokes, how dark its shadow (0 … 1).
const BIRD = { span: 0.05, least: 3, pen: 0.9, shadow: 0.14 };

// A rook sitting, seen from the side, `u` px to its length's half, facing
// `face` (±1; 1 right): its body hunched, tail down, head and the long
// beak forward (`peck`: down to the ground), a stroke filling it in, and
// its legs. Strokes of [x, y] points.
function rookSitting(x, y, u, face = 1, peck = false) {
  const P = (px, py) => [x + px * u * face, y + py * u];
  const head = peck ? [[0.5, -0.5], [0.8, -0.35], [1.15, -0.05], [0.75, -0.2]] : [[0.45, -0.95], [0.7, -1.1], [1.2, -0.95], [0.7, -0.82]];
  return [
    { pts: [P(-1.1, -0.1), P(-0.5, -0.7), ...head.map(([a, b]) => P(a, b)), P(0.45, -0.35), P(-0.1, -0.2), P(-1.1, -0.1)] },
    { pts: [P(-0.8, -0.3), P(-0.2, -0.55), P(0.4, -0.6)] },
    { pts: [P(-0.1, -0.2), P(-0.1, 0)] },
    { pts: [P(0.15, -0.25), P(0.2, 0)] },
  ];
}

// The plain mark for a car far out: a square dot.
let CAR_MARK = null;

// What an agent's drawing is kept by: a car by the car (sim/cars.js), so
// the one that drives into a stall is the one standing there after, and
// the one driven off again; everyone else by themselves.
export const elKeyOf = (a) => (a.car != null && a.trip?.mode === 'drive' && !a.afoot && !a.truck && !a.bus ? `c${a.car}` : a.id);

// What renderAgents keeps about one agent, with every field it may get set
// up front in one order (all undefined until then): read for thousands of
// agents every frame, records that grew their fields in different orders
// would make each read a slow lookup in the engine.
function agentEl(kind, born) {
  return {
    kind, born, seen: 0, gone: undefined, key: undefined, shapes: undefined, parts: undefined, body: undefined,
    model: undefined, brolly: undefined, at: undefined, heading: undefined, angle: undefined, hand: undefined, walked: undefined, left: undefined,
    squash: undefined, mirror: undefined, shear: undefined, sx: 0, sy: 0, dot: undefined, path: undefined,
    puffs: undefined, puffAt: undefined, puffN: undefined,
  };
}

export class MoverDrawing {
  // Trains: close up the railcar's model, further out a filled oblong as
  // long as it. Railcars beyond where the exits fade out are left
  // out. First the signs at level crossings (crossings.js), close up only:
  // under the trains, their flashing lights over everything.
  renderTrains() {
    if (this.camera.zoom >= VEHICLES.minZoom) this.renderCrossings();
    const { grid } = this.world;
    const m = 1.9;
    const onMap = ([x, y]) => x > -m && y > -m && x < grid.width - 1 + m && y < grid.height - 1 + m;
    const seen = new Set();
    for (const t of this.trains.visible()) {
      seen.add(t.id);
      let el = this.trainEls.get(t.id);
      if (!el) this.trainEls.set(t.id, el = { id: t.id });
      this.placeTrain(el, t.points.map((p, i) => ({ i, p })).filter(({ p }) => onMap(p)));
    }
    for (const id of this.trainEls.keys()) if (!seen.has(id)) this.trainEls.delete(id);
  }

  // Canoes (sim/boats.js): close up the boat and its crew (people.js),
  // further out its outline inked in. Under a bridge they're out of sight.
  // One put in by a house grows there, as people do out of a building.
  renderBoats() {
    if (!this.boats) return;
    const cam = this.camera, near = cam.zoom >= VEHICLES.minZoom;
    const { deck } = this.bridgeState();
    const now = performance.now(), pop = drawEnabled() && this.agentsShown;
    const seen = new Set();
    for (const b of this.boats.visible()) {
      seen.add(b.id);
      if (!this.boatBorn.has(b.id)) this.boatBorn.set(b.id, b.home && pop ? now : -Infinity);
      if (deck(b.x, b.y) > 0) continue;
      const [sx, sy] = this.project(b.x, b.y);
      if (!this.pen.onScreen(sx, sy)) continue;
      const heading = headingIndex(b.angle);
      const svg = close ? canoeSVG(cam, heading, b.crew.map((v) => v % PEOPLE.bodies), b.stroke) : canoeMarkSVG(cam, heading);
      const shapes = close ? boiled(shapesOf(svg), this.boil({}, modelFor(b.id), true)) : shapesOf(svg); // (always under way)
      this.pen.draw(shapes, sx, sy, growScale(now - this.boatBorn.get(b.id)));
    }
    for (const id of this.boatBorn.keys()) if (!seen.has(id)) this.boatBorn.delete(id);
  }

  // Deer (sim/deer.js), cows and sheep (sim/livestock.js): close up the
  // pen figures (deer.js, livestock.js), mirrored to face the way they last
  // went, stepping as they walk; further out a low mark. They grow in where
  // they appear (deer among the trees they come out of) and shrink away
  // where they go. A dream's deer (`fade`) come out of the paper instead,
  // slowly, their lines faint and then darker.
  renderAnimals() {
    const cam = this.camera, near = cam.zoom >= VEHICLES.minZoom;
    const now = performance.now(), pop = drawEnabled() && this.agentsShown;
    const seen = new Set();
    const all = function* (systems) { for (const s of systems) if (s) yield* s.visible(); };
    for (const d of all([this.deer, this.livestock])) {
      seen.add(d.id);
      const farm = d.kind === 'cow' || d.kind === 'sheep';
      // (a dream's deer drawn whole however far out: no mere marks)
      const close = near || d.fade != null;
      let el = this.deerEls.get(d.id);
      if (!el) this.deerEls.set(d.id, el = { born: pop ? now : -Infinity });
      const [sx, sy] = this.project(d.x, d.y);
      const stride = farm ? LIVESTOCK.stride : DEER.stride;
      const pose = d.pose !== 'walk' ? d.pose : Math.floor(d.walked / stride) % 2 ? 'step' : 'stand';
      const hand = close ? this.boil(el, (el.model ??= modelFor(d.id)), d.pose === 'walk') : 0;
      const key = close ? `${d.kind}|${pose}|${d.variant}|${hand}` : `m${d.kind}`;
      if (el.key !== key) {
        el.key = key;
        el.shapes = close ? boiled(shapesOf(farm ? livestockSVG(d.kind, pose, d.variant) : deerSVG(d.kind, pose, d.variant)), hand)
          : [shape('walker', farm ? livestockMark(d.kind) : deerMark(d.kind))];
      }
      const [fx] = this.project(d.x + Math.cos(d.facing) * 0.1, d.y + Math.sin(d.facing) * 0.1);
      if (Math.abs(fx - sx) > 1e-4) el.mirror = close && fx < sx;
      el.sx = sx;
      el.sy = sy;
      // (not squashed as it steps: its outline boiling is enough)
      el.squash = 1;
      const grow = d.fade != null ? 1 : growScale(now - el.born);
      this.pen.draw(el.shapes, sx, sy, grow * (d.size ?? 1), el.mirror, 0, el.squash, d.fade ?? 1);
    }
    for (const [id, el] of this.deerEls) {
      if (seen.has(id)) continue;
      this.deerEls.delete(id);
      if (pop) this.deerGone.add(Object.assign(el, { gone: now }));
    }
    for (const el of this.deerGone) {
      const k = shrinkScale(now - el.gone);
      if (k > 0) this.pen.draw(el.shapes, el.sx, el.sy, k, el.mirror, 0, el.squash);
      else this.deerGone.delete(el);
    }
  }

  // Birds flying over (sim/birds.js), on top of everything (penTop): each
  // the bird a pen draws in a sky, one stroke wingtip to wingtip through
  // the body – bent at the wrists, which stay up in a glide while the tips
  // droop, a gull's shallow M – facing us whichever way it flies (laid flat
  // on the map, its wings would show edge-on, a dash), banked a little as
  // it goes and narrower seen from the side. Its wings go up and down as it
  // beats them. Under it on the ground its shadow (pen, under the
  // buildings): faint, and none at night. They fade in and out past the
  // map's edge.
  renderBirds() {
    if (!this.birds) return;
    const half = Math.max(BIRD.span * this.camera.tile, BIRD.least / this.camera.zoom) / 2;
    const shade = BIRD.shadow * (1 - (this.light?.night ?? 0));
    const width = this.strokeK * BIRD.pen;
    const marks = [], shadows = [];
    const sitters = [];
    for (const b of this.birds.visible()) {
      const [sx, sy] = this.project(b.x, b.y, b.z);
      if (!this.penTop.onScreen(sx, sy)) continue;
      if (b.sit) {
        // sitting (a rook on a roof, or on the ground): seen from the side
        (b.sit === 'roof' ? marks : sitters).push({ colour: 'main', width: width * 1.4, k: b.k, subs: rookSitting(sx, sy, half * (b.size ?? 1) * 0.6, b.face, b.peck) });
        continue;
      }
      // which way it goes on the screen
      const [ax, ay] = this.project(b.x + b.vx, b.y + b.vy, b.z);
      const v = Math.hypot(ax - sx, ay - sy) || 1;
      const hx = (ax - sx) / v, hy = (ay - sy) / v;
      const big = b.size ?? 1, bank = hx * hy * 0.2, wide = half * big * (0.65 + 0.35 * Math.abs(hy));
      const c = Math.cos(bank), s = Math.sin(bank);
      const lift = Math.sin(b.flap);
      const glyph = (x0, y0, flat) => {
        const at = (x, y) => [x0 + (x * c - y * s) * wide, y0 + (x * s + y * c) * half * big * flat];
        const tip = 0.1 - lift * 0.65, wrist = -0.22 - lift * 0.25;
        return [at(-1, tip), at(-0.45, wrist), at(0, 0), at(0.45, wrist), at(1, tip)];
      };
      marks.push({ colour: 'main', width: width * Math.sqrt(big), k: b.k, subs: [{ pts: glyph(sx, sy, 1) }] });
      if (shade > 0.01) {
        const [gx, gy] = this.project(b.x, b.y);
        shadows.push({ colour: 'detail', width: width * 1.4, k: b.k * shade, subs: [{ pts: glyph(gx, gy, 0.5) }] });
      }
    }
    // (one note per bird: each fades on its own)
    for (const { k, ...m } of shadows) this.pen.marks([m], k);
    for (const { k, ...m } of marks) this.penTop.marks([m], k);
    // (on the ground: under the buildings, which may stand in front)
    for (const { k, ...m } of sitters) this.pen.marks([m], k);
  }

  // People and vehicles grow out of the building they leave and shrink back
  // into the one they reach (a car put away in a yard, a walker getting
  // into a car…). Each agent keeps a little record (`el`) of what it looks
  // like: its shapes, where it stands, which way it faces. Cars parked in a
  // stall (sim/cars.js) first, under what moves.
  renderAgents() {
    const now = performance.now();
    const pop = drawEnabled() && this.agentsShown;
    // the share of walkers under an umbrella (config.weather.people), the
    // same for everyone this frame
    this.umbrellas = this.config.weather?.people?.[this.world.weather?.kind]?.umbrellas ?? 0;
    const close = this.camera.zoom >= VEHICLES.minZoom;
    this.renderParked(now, pop);
    for (const a of this.agents.visible()) {
      const kind = a.bus ? 'bus' : a.truck ? 'truck' : a.afoot ? 'walker' : a.trip.mode === 'drive' ? 'car' : a.trip.mode === 'cycle' ? 'cyclist' : 'walker';
      const id = elKeyOf(a);
      let el = this.agentEls.get(id);
      if (el && el.kind !== kind) {
        this.agentGone(el, now, pop);
        el = null;
      }
      if (!el) {
        el = agentEl(kind, pop ? now : -Infinity);
        this.agentEls.set(id, el);
      }
      el.seen = now; // (gone: not seen this frame)
      const k = growScale(now - el.born);
      if (kind === 'truck' || kind === 'bus') {
        this.placeVehicle(el, a, kind === 'bus' ? 'bus' : a.engine ?? truckFor(a.id));
        this.drawAgent(el, k);
        continue;
      }
      const [wx, wy] = wobble(a.x, a.y); // on the swaying road
      const [sx, sy] = this.projectDeck(a.x + wx, a.y + wy, 0.04);
      // off screen: not placed (choosing a model, leaning it, stepping),
      // which zoomed in is most of the work; only where it is is kept, so
      // its ghost shrinks in the right place if it goes in meanwhile
      if (!this.pen.onScreen(sx, sy)) {
        el.sx = sx;
        el.sy = sy;
        continue;
      }
      if (kind === 'car') {
        this.placeCar(el, a, id);
        // further out a car is a square dot: leaning it wouldn't show, and
        // finding the lean is four projections per car per frame
        if (close) {
          const t = ((el.heading ?? 0) / VEHICLES.headings) * Math.PI * 2, ux = Math.cos(t) * 0.08, uy = Math.sin(t) * 0.08;
          el.shear = this.slopeShear([a.x + wx - ux, a.y + wy - uy], [a.x + wx + ux, a.y + wy + uy]);
          el.squash = 1;
          this.exhaust(el, a.x + wx - ux, a.y + wy - uy, now);
        } else {
          el.shear = 0;
          el.squash = 1;
        }
      }
      // facing left: mirrored
      el.mirror = kind !== 'car' && this.placePerson(el, a, kind, sx);
      el.sx = sx;
      el.sy = sy;
      this.drawAgent(el, k);
    }
    for (const [id, el] of this.agentEls) {
      if (el.seen !== now) {
        this.agentGone(el, now, pop);
        this.agentEls.delete(id);
      }
    }
    for (const el of this.agentGhosts) {
      const k = shrinkScale(now - el.gone);
      if (k > 0) this.drawAgent(el, k);
      else this.agentGhosts.delete(el);
    }
    this.agentsShown = true;
  }

  // Cars standing in stalls: as one driving would be drawn there, nosed
  // the way the stall looks, still.
  renderParked(now, pop) {
    for (const c of this.agents.cars?.parked() ?? []) {
      const id = `c${c.id}`;
      let el = this.agentEls.get(id);
      if (!el) this.agentEls.set(id, el = agentEl('car', pop ? now : -Infinity));
      el.seen = now;
      const [sx, sy] = this.projectDeck(c.x, c.y, 0.04);
      el.sx = sx;
      el.sy = sy;
      if (!this.pen.onScreen(sx, sy)) continue;
      el.angle = c.angle;
      el.heading = headingIndex(c.angle);
      el.at = [c.x, c.y];
      this.placeCar(el, c, id);
      el.mirror = false;
      el.squash = 1;
      if (this.camera.zoom >= VEHICLES.minZoom) {
        const ux = Math.cos(c.angle) * 0.08, uy = Math.sin(c.angle) * 0.08;
        // (the story's, sunk in a ditch: leaning, `tilt`)
        el.shear = this.slopeShear([c.x - ux, c.y - uy], [c.x + ux, c.y + uy]) + (c.tilt ?? 0);
        if (c.driven != null) el.walked = c.driven; // (puffing as it goes)
        if (c.driven != null) this.exhaust(el, c.x - ux, c.y - uy, now);
        else if (el.puffs?.length) this.exhaust(el, c.x - ux, c.y - uy, now); // (the last of it, as it pulled in)
      } else el.shear = 0;
      this.drawAgent(el, growScale(now - el.born));
    }
  }

  agentGone(el, now, pop) {
    if (!pop || !el.shapes && !el.parts) return; // (never placed: never seen)
    el.gone = now;
    this.agentGhosts.add(el);
  }

  // Draw an agent at size k, scaled about its foot. A truck or bus far out
  // is one path in scene coordinates and fades instead.
  drawAgent(el, k) {
    const pen = this.pen;
    // (a walker or a cyclist drawn PEOPLE.scale times as big, its pen as it is)
    if (el.kind !== 'truck' && el.kind !== 'bus') return pen.draw(el.shapes, el.sx, el.sy, el.kind === 'car' ? k : k * PEOPLE.scale, el.mirror, el.shear ?? 0, el.squash ?? 1);
    if (el.key === 'dot') {
      if (el.path && pen.onScreen(el.dot[0], el.dot[1])) pen.drawScene(AGENT_STYLES.truck, el.path, k < 1 ? Math.max(0, k) : 1);
      return;
    }
    for (const p of el.parts) pen.draw(p.shapes, p.sx, p.sy, k, false, el.shear ?? 0, el.squash ?? 1);
  }

  // Its exhaust (exhaust.js): a puff given off at its back (x, y) every so
  // far driven, and those still going drawn, under it, carried after it.
  exhaust(el, x, y, now) {
    const puffs = (el.puffs ??= []);
    const driven = el.walked ?? 0;
    // (never quite evenly: each gap between ½ and 1½ of `every`)
    if (el.puffAt === undefined || driven - el.puffAt > EXHAUST.every * (0.5 + ((el.puffN ?? 0) * 0.618) % 1)) {
      if (el.puffAt !== undefined) {
        if (puffs.length >= EXHAUST.most) puffs.shift();
        puffs.push({ x, y, born: now, v: (el.puffN = (el.puffN ?? el.model.hand) + 1) % EXHAUST.variants });
      }
      el.puffAt = driven;
    }
    while (puffs.length && now - puffs[0].born > EXHAUST.life * 1000) puffs.shift();
    for (const p of puffs) {
      const u = (now - p.born) / (EXHAUST.life * 1000), c = EXHAUST.carry;
      const [sx, sy] = this.projectDeck(p.x + (x - p.x) * c, p.y + (y - p.y) * c, EXHAUST.low + EXHAUST.rise * u);
      this.pen.draw(puffShapes(p.v, u), sx, sy);
    }
  }

  // Vehicles are drawn level; on a slope this leans one from `back` to
  // `front` (world [x, y]) the way the ground does: the shear (y += k·x in
  // its drawing, about its middle) that lifts its front on screen by as much
  // more than its back as the ground (or a bridge deck) lifts it. Seen
  // nearly end-on it's left level.
  slopeShear(back, front) {
    const cam = this.camera;
    const [, ay] = this.projectDeck(...front), [, by] = this.projectDeck(...back);
    const [a0x, a0y] = cam.project(...front, 0), [b0x, b0y] = cam.project(...back, 0);
    const dx = a0x - b0x;
    if (Math.abs(dx) < 0.3 * Math.hypot(dx, a0y - b0y)) return 0;
    return Math.max(-1, Math.min(1, (ay - by - (a0y - b0y)) / dx));
  }

  // Signs at level crossings, and at closed road crossings their lights
  // flashing in turn.
  renderCrossings() {
    const cam = this.camera, t = performance.now() / 1000;
    const lit = litLight(t);
    for (const c of this.trains.crossingList()) {
      const closed = c.kind === 'road' && this.trains.closed.has(c.id);
      for (const sign of signsAt(c)) {
        const [sx, sy] = this.projectDeck(sign.x, sign.y, 0);
        if (!this.pen.onScreen(sx, sy)) continue;
        this.pen.draw(shapesOf(signSVG(cam, sign.heading, sign.kind)), sx, sy);
        if (closed) this.penTop.draw(shapesOf(flashSVG(cam, sign.heading, lit)), sx, sy);
      }
    }
  }

  // A train: close up the railcar (src/render/vehicles.js) turned along the
  // track, further out an oblong. `cars`: [{ i, p: [x, y, dx, dy] }], its
  // middle. It goes on the canvas over the buildings (penTop) unless
  // something nearer could hide it (screened), else on the one under them.
  placeTrain(el, cars) {
    const cam = this.camera, pen = this.pen;
    if (!cars.length) return;
    const penFor = (x, y) => (this.screened(x, y) ? pen : this.penTop);
    const len = r2(this.config.trains.length);
    if (cam.zoom < VEHICLES.minZoom) {
      const r = THEME.carriageRadius;
      for (const { p: [x, y, dx, dy] } of cars) {
        const half = len / 2 - 0.03;
        const [ax, ay] = this.projectDeck(x - dx * half, y - dy * half, 0.04);
        const [bx, by] = this.projectDeck(x + dx * half, y + dy * half, 0.04);
        if (!pen.onScreen(ax, ay) && !pen.onScreen(bx, by)) continue;
        // a band r either side of the line back to front, square ends
        const l = Math.hypot(bx - ax, by - ay) || 1;
        const [ux, uy] = [(bx - ax) / l, (by - ay) / l];
        const [nx, ny] = [-uy * r, ux * r];
        const path = outline([[ax - ux * r + nx, ay - uy * r + ny], [bx + ux * r + nx, by + uy * r + ny], [bx + ux * r - nx, by + uy * r - ny], [ax - ux * r - nx, ay - uy * r - ny]]);
        penFor(x, y).drawScene(AGENT_STYLES.train, path);
      }
      return;
    }
    const order = cars
      .map(({ i, p: [x, y, dx, dy] }) => ({ i, x, y, a: Math.atan2(dy, dx), h: headingIndex(Math.atan2(dy, dx)), depth: cam.depth(x, y) }))
      .sort((a, b) => a.depth - b.depth);
    // boiling as it runs, held at a stop (by where its first car is)
    const [fx, fy] = cars[0].p, moving = !el.at || Math.hypot(fx - el.at[0], fy - el.at[1]) > 1e-4;
    el.at = [fx, fy];
    const hand = this.boil(el, (el.model ??= modelFor(`train${el.id}`)), moving);
    const key = `${cam.angle}|${hand}|${order.map((c) => `${c.i}:${c.h}`).join(',')}`;
    if (el.key !== key) {
      el.key = key;
      el.shapes = order.map((c) => shapesOf(vehicleSVG(cam, `railcar:${len}`, c.h, (c.i + hand) % VEHICLES.hands)));
    }
    const half = len / 2;
    order.forEach((c, k) => {
      const [sx, sy] = this.projectDeck(c.x, c.y, 0);
      const [ux, uy] = [Math.cos(c.a), Math.sin(c.a)];
      const shear = this.slopeShear([c.x - ux * half, c.y - uy * half], [c.x + ux * half, c.y + uy * half]);
      penFor(c.x, c.y).draw(el.shapes[k], sx, sy, 1, false, shear);
    });
  }

  // Could a building or tree nearer the camera than (x, y), within a couple
  // of dots in front of it, hide what stands there?
  screened(x, y) {
    const { world, camera } = this;
    const [ax, ay] = camera.rotated(x, y);
    const gx0 = Math.round(x), gy0 = Math.round(y);
    for (let gy = gy0 - 2; gy <= gy0 + 2; gy++) {
      for (let gx = gx0 - 2; gx <= gx0 + 2; gx++) {
        if (!world.grid.inBounds(gx, gy)) continue;
        const n = world.grid.index(gx, gy);
        if (!world.structureAtNode.has(n) && !world.featureAt(n)) continue;
        const [rx, ry] = camera.rotated(gx, gy);
        if (rx + ry > ax + ay + 0.35 && Math.abs(rx - ry - (ax - ay)) < 1.3) return true;
      }
    }
    return false;
  }

  // A bus or truck: close up one rigid model `name` (src/render/vehicles.js)
  // between its front (a.x / a.y) and back (a.tx / a.ty), turned the way it
  // goes; further out a long box.
  placeVehicle(el, a, name) {
    const cam = this.camera;
    const [wx, wy] = wobble(a.x, a.y), [vx, vy] = wobble(a.tx, a.ty); // on the swaying road
    const front = [a.x + wx, a.y + wy], back = [a.tx + vx, a.ty + vy];
    const moved = el.at ? Math.hypot(a.x - el.at[0], a.y - el.at[1]) : 0;
    el.walked = (el.walked ?? 0) + moved; // (driven: it puffs by it)
    el.at = [a.x, a.y];
    if (Math.hypot(front[0] - back[0], front[1] - back[1]) > 1e-4) el.aim = headingIndex(Math.atan2(front[1] - back[1], front[0] - back[0]));
    const [sx, sy] = this.projectDeck((front[0] + back[0]) / 2, (front[1] + back[1]) / 2, 0.04);
    el.shear = this.slopeShear(back, front);
    el.squash = 1;
    if (cam.zoom < VEHICLES.minZoom) {
      el.key = 'dot';
      el.dot = [sx, sy];
      if (!this.pen.onScreen(sx, sy)) return;
      const [ax, ay] = this.projectDeck(...front, 0.04), [bx, by] = this.projectDeck(...back, 0.04);
      const r = THEME.truckRadius, l = Math.hypot(ax - bx, ay - by) || 1;
      const ux = ((ax - bx) / l) * r, uy = ((ay - by) / l) * r; // along, half a square
      el.path = outline([[ax + ux - uy, ay + uy + ux], [ax + ux + uy, ay + uy - ux], [bx - ux + uy, by - uy - ux], [bx - ux - uy, by - uy + ux]]);
      return;
    }
    const hand = this.boil(el, (el.model ??= modelFor(a.id)), moved > 1e-4);
    const heading = this.turnTo(el, hand, moved > 1e-4);
    const key = `${cam.angle}|${heading}|${name}|${hand}`;
    if (el.key !== key) {
      el.key = key;
      el.body = { shapes: shapesOf(vehicleSVG(cam, name, heading, hand)) };
    }
    Object.assign(el.body, { sx, sy });
    el.parts = [el.body];
    el.squash = 1; // (not jolting: its outline boiling is enough)
    this.exhaust(el, back[0], back[1], performance.now());
  }

  // A walker's or cyclist's shapes: close up a pen figure
  // (src/render/people.js), further out a plain mark. Returns whether it
  // should be mirrored (walking to the left of the screen). `sx`: its screen x.
  placePerson(el, a, kind, sx) {
    const cam = this.camera;
    const body = (el.body ??= bodyFor(a.id));
    let moving = false;
    if (el.at) {
      const dx = a.x - el.at[0], dy = a.y - el.at[1];
      moving = dx * dx + dy * dy > 1e-8;
      if (dx * dx + dy * dy > 1e-8) el.aim = headingIndex(Math.atan2(dy, dx));
      if (Math.abs(sx - el.sx) > 1e-3) el.left = sx < el.sx;
    }
    el.at = [a.x, a.y];
    el.squash = 1; // (not bobbing as it walks: its outline boiling is enough)
    const close = cam.zoom >= VEHICLES.minZoom;
    // in the rain most walkers (this.umbrellas, from config.weather.people)
    // put up an umbrella; who does is fixed per walker, so worked out once
    const share = this.umbrellas;
    const brolly = kind === 'walker' && share > 0 && ((el.brolly ??= bodyFor(`${a.id}u`)) + 0.5) / PEOPLE.bodies <= share;
    const carry = kind === 'walker' ? a.carry : null; // (at a fire: a bucket, the hose)
    const hand = close ? this.boil(el, (el.model ??= modelFor(a.id)), moving) : 0;
    const heading = this.turnTo(el, hand, moving);
    const key = !close ? 'dot' : kind === 'cyclist' ? `c${body}|${heading}|${cam.angle}|${hand}` : `w${body}${brolly ? 'u' : ''}${carry ?? ''}|${hand}`;
    if (el.key !== key) {
      el.key = key;
      el.shapes = !close ? [shape(kind, personMark(kind, a.id))]
        : boiled(shapesOf(kind === 'cyclist' ? cyclistSVG(cam, heading, body) : walkerSVG(body, brolly, carry)), hand);
    }
    // at a fire, facing it (or whoever they pass the bucket to)
    if (a.watch) el.left = this.projectDeck(a.watch[0], a.watch[1], 0.04)[0] < sx;
    // cyclists' wheels already follow the way they ride
    return close && kind === 'walker' && !!el.left;
  }

  // A car's shapes: close up a model (src/render/vehicles.js) facing the
  // way it moves, further out a square dot. Rebuilt only when that
  // changes. `id`: what it's drawn by (its hand). It comes round to a new
  // way over VEHICLES.turn of driving, as a car's back follows its front,
  // not in one step each frame (a frame's little sideways move would flick
  // it to the next direction and back).
  placeCar(el, a, id) {
    let moving = false;
    if (el.at) {
      const dx = a.x - el.at[0], dy = a.y - el.at[1], d = Math.hypot(dx, dy);
      if (d > 1e-4) {
        const to = Math.atan2(dy, dx);
        if (el.angle === undefined) el.angle = to;
        else el.angle += (Math.atan2(Math.sin(to - el.angle), Math.cos(to - el.angle))) * (1 - Math.exp(-d / VEHICLES.turn));
        el.aim = headingIndex(el.angle);
      }
      el.walked = (el.walked ?? 0) + d; // (driven: it puffs by it)
      moving = d > 1e-4;
    }
    el.at = [a.x, a.y];
    const close = this.camera.zoom >= VEHICLES.minZoom;
    const model = (el.model ??= modelFor(id));
    const hand = this.boil(el, model, moving);
    const heading = this.turnTo(el, hand, moving);
    const key = close ? `${model.name}|${heading}|${this.camera.angle}|${hand}` : 'dot';
    if (el.key === key) return;
    el.key = key;
    el.shapes = close ? shapesOf(vehicleSVG(this.camera, model.name, heading, hand)) : (CAR_MARK ??= [shape('car', carMark())]);
  }

  // The way a vehicle is drawn facing (el.heading): turned to the way it
  // goes (el.aim) only as its outline is drawn anew (boil, `hand`), so it
  // comes round in the same beats as everything moving is redrawn – not
  // in steps of its own between them. Standing, at once.
  turnTo(el, hand, moving) {
    if (el.heading === undefined || !moving || hand !== el.turnHand) {
      el.heading = el.aim ?? el.heading ?? 0;
      el.turnHand = hand;
    }
    return el.heading;
  }

  // The hand anything that moves is drawn in this frame – a vehicle, a
  // walker, a cyclist, a canoe, an animal: while it moves the next of
  // VEHICLES.hands every 1 / VEHICLES.boil s, so its outline boils as a
  // drawn cartoon's does from drawing to drawing; standing, the last one
  // held. Each from its own hand and at its own moment (model: modelFor of
  // its id), so a queue or a crowd doesn't boil in step. Those drawn in
  // one hand only get the others from agentCanvas.js boiled.
  boil(el, model, moving) {
    if (moving || el.hand === undefined) el.hand = (model.hand + Math.floor((performance.now() / 1000) * VEHICLES.boil + model.seed)) % VEHICLES.hands;
    return el.hand;
  }
}
