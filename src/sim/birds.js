// Birds flying over: small ones, tits and swallows, specks more than birds.
// Now and then a few cross the map, each wandering a little off its line,
// in the bounding flight of small birds – a quick burst of wingbeats that
// lifts it, a moment with the wings shut that drops it – and fly off the
// far side. How often depends on how many birds there are now (`amount`,
// 0 … 1: the weather's sky.birds by the hour, as the bird song has it) –
// fewer in rain, none at night.
//
// Each bird keeps its own position and velocity (grid steps, and per
// second) and moves by them alone; steer() is where it would turn for its
// neighbours (keeping apart, flying the way they fly, keeping together),
// so a flock can be added there without the drawing knowing.
//
// And birds living in the trees (the town's and the forests'): a few
// together in a crown, unseen while they sit, then off together to another
// tree near by – up out of the crown, a short bounding hop a little over
// the tops, and down into the next one. The more trees, the more of them;
// as many as the weather and the hour have birds (none fly at night: they
// sit). They are birds as the others are – a position and a velocity each,
// flown by fly() – so a flock's rules would reach them too.
//
// And rooks (rooks()): a flock of big black birds, come in together, wheeling
// slow rings over one place – a house, the pond, a field – gliding more
// than beating, for as long as they are let; then off together (leave()).
// Or they come down and sit: along a roof's ridge and on its chimney, or
// on the ground, pecking – one now and then up for a round and back.
//
// The renderer reads birds.visible() -> { id, x, y, z, vx, vy, flap, k }:
// `z` how high above the ground, `size` how big against a small bird
// (`sit`: sitting, 'roof' or 'ground', facing `face` ±1, pecking `peck`), `flap` the wings' beat (radians: its sine
// how far up the wings are, 0 held level in a glide), `k` how far in over the map (0 out beyond its edge, 1 in).

// (cells of the map the trees are kept in, grid steps)
const TREE_CELL = 4;

export class BirdSystem {
  constructor(world, config) {
    this.world = world;
    this.config = config.birds;
    this.birds = new Map();
    this.seq = 0;
    this.timer = this.config.first;
    this.parties = [];   // living in the trees: { tree, birds, wait, hop }
    this.trees = null;   // the trees, and in cells of the map (treeIndex)
    this.gardens = new Map(); // a building's id -> its garden trees ({ x, y }…), as drawn (setGardenTrees)
    for (const e of ['feature:added', 'feature:removed']) world.events?.on?.(e, () => (this.trees = null));
    world.events?.on?.('structure:removed', (s) => this.setGardenTrees(s.id, []));
  }

  get count() {
    return this.birds.size;
  }

  update(dt, amount = 1) {
    if (!dt) return;
    this.updateTrees(dt, amount);
    this.updateFlocks(dt);
    for (const [id, b] of this.birds) {
      this.steer(b, dt);
      this.fly(b, dt);
      if (!b.rook && this.left(b)) this.birds.delete(id);
    }
    // (fewer birds: longer between them; none, and the timer waits)
    if (!(amount > 0)) return;
    this.timer -= dt * amount;
    if (this.timer > 0) return;
    const [lo, hi] = this.config.interval;
    this.timer = lo + Math.random() * (hi - lo);
    if (this.count < this.config.max) this.launch();
  }

  // Where a bird turns. On its own it wanders a little either way, its
  // turning drifting at random; a flock's rules would change b.vx, b.vy
  // here from the birds around it.
  steer(b, dt) {
    if (b.rook) return this.wheel(b, dt);
    const w = this.config.wander;
    b.turn += (Math.random() * 2 - 1) * w * 4 * dt;
    b.turn = Math.max(-w, Math.min(w, b.turn * (1 - dt)));
    const a = b.turn * dt, c = Math.cos(a), s = Math.sin(a);
    [b.vx, b.vy] = [b.vx * c - b.vy * s, b.vx * s + b.vy * c];
  }

  // A rook wheeling: it makes for a point a little ahead of it on its own
  // circle round the flock's middle, so it comes round and round, each on
  // its own ring and at its own pace, rising and sinking a little.
  wheel(b, dt) {
    const f = b.rook, o = b.orbit;
    if (b.sit) return; // (sat down: turned about only now and then, updateFlocks)
    if (b.up > 0) b.up -= dt;
    else if (f.landing && b.perch) return this.land(b, dt);
    const dx = b.x - f.x, dy = b.y - f.y, d = Math.hypot(dx, dy) || 1e-6;
    const a = Math.atan2(dy, dx) + f.dir * (0.35 + 0.6 / Math.max(1, d / o.r));
    const r = o.r * (1 + 0.15 * Math.sin(f.age * 0.3 + o.phase));
    const tx = f.x + Math.cos(a) * r - b.x, ty = f.y + Math.sin(a) * r - b.y, t = Math.hypot(tx, ty) || 1;
    // (still on the way there: faster)
    const v = b.cruise * (1 + Math.min(1.5, Math.max(0, d - 2 * o.r) / 3)), k = Math.min(1, dt * 1.6);
    b.vx += ((tx / t) * v - b.vx) * k;
    b.vy += ((ty / t) * v - b.vy) * k;
    b.height = o.z + 0.3 * Math.sin(f.age * 0.5 + o.phase * 2);
  }

  // A rook coming down to its perch: slowing as it nears, dropping to its
  // height, and there it sits.
  land(b, dt) {
    const [px, py, pz] = b.perch, dx = px - b.x, dy = py - b.y, d = Math.hypot(dx, dy);
    if (d < 0.05) {
      Object.assign(b, { x: px, y: py, z: pz, vx: 0, vy: 0, sit: true, gliding: true, face: Math.random() < 0.5 ? 1 : -1, fidget: 1 + Math.random() * 4 });
      return;
    }
    const v = Math.min(b.cruise * 1.2, d * 1.8 + 0.25), k = Math.min(1, dt * 2.5);
    b.vx += ((dx / d) * v - b.vx) * k;
    b.vy += ((dy / d) * v - b.vy) * k;
    b.height = pz + Math.min(1.5, d * 0.6);
  }

  // Rooks: a flock of `count` big black birds comes in together from one
  // side and wheels over (x, y) – `r` grid steps round, `z` up – slowly,
  // gliding more than beating, the ring drifting a little about its place;
  // after `hold` seconds (Infinity: until leave()) they go off together.
  // Given `perches` ([x, y, z, kind]… – kind 'roof' or 'ground'), after
  // `circle` seconds they come down and sit there, one each – now and then
  // one up again for a round or two, then back down.
  rooks({ x, y, count = 36, r = 2.4, z = 2.6, hold = Infinity, perches = null, circle = 7 } = {}) {
    const c = this.config;
    const { cx, cy, r: far } = this.bounds();
    x ??= cx;
    y ??= cy;
    const from = Math.random() * Math.PI * 2;
    const f = { x, y, home: [x, y], dir: Math.random() < 0.5 ? 1 : -1, birds: [], hold, age: 0, circle, landing: false };
    for (let i = 0; i < count; i++) {
      const back = Math.random() * 3, side = (Math.random() - 0.5) * 3, near = Math.min(far, 12);
      const b = {
        id: `b${++this.seq}`,
        x: x + Math.cos(from) * (near + back) - Math.sin(from) * side,
        y: y + Math.sin(from) * (near + back) + Math.cos(from) * side,
        z, height: z, turn: 0, vx: -Math.cos(from), vy: -Math.sin(from),
        cruise: 1.1 + Math.random() * 0.6,
        flap: Math.random() * Math.PI * 2, rate: 4 + Math.random() * 1.2,
        // (long glides, a few slow beats between)
        beat: [0.35, 0.8], glide: [0.9, 2.4], gliding: Math.random() < 0.6, spell: Math.random() * 2,
        rook: f, orbit: { r: r * (0.45 + Math.random() * 0.85), z: z * (0.75 + Math.random() * 0.5), phase: Math.random() * 6.283 },
        size: 1.5, // (bigger and black: rooks, not tits)
        perch: perches?.[i % perches.length] ?? null, up: 0,
      };
      this.birds.set(b.id, b);
      f.birds.push(b);
    }
    (this.flocks ??= []).push(f);
    return f;
  }

  // The rooks go: all of them off the same way, out over the map's edge.
  leave(f = null) {
    for (const flock of this.flocks ?? []) if (!f || flock === f) flock.age = flock.hold = Math.min(flock.hold, flock.age);
  }

  // The flocks' rings drift about their place; a flock whose time is up
  // turns off together, each bird still a little its own way.
  updateFlocks(dt) {
    if (!this.flocks?.length) return;
    for (const f of this.flocks) {
      f.age += dt;
      if (f.age > f.circle) f.landing = true;
      for (const b of f.birds) {
        if (!b.sit) continue;
        // sitting: turning about now and then, a ground one pecking; and
        // once in a while up again for a round
        if ((b.fidget -= dt) <= 0) {
          b.fidget = 3 + Math.random() * 6;
          if (Math.random() < 0.25) b.face = -b.face;
          b.peck = b.perch[3] === 'ground' && Math.random() < 0.5;
        }
        if (Math.random() < dt / 30) Object.assign(b, { sit: false, peck: false, up: 3 + Math.random() * 6, height: b.orbit.z, vx: (Math.random() - 0.5) * b.cruise, vy: (Math.random() - 0.5) * b.cruise });
      }
      f.x = f.home[0] + 0.8 * Math.sin(f.age * 0.07 + 1) + 0.3 * Math.sin(f.age * 0.19);
      f.y = f.home[1] + 0.8 * Math.cos(f.age * 0.05) + 0.3 * Math.sin(f.age * 0.23 + 2);
      if (f.age < f.hold || f.gone) continue;
      f.gone = true;
      const a = Math.random() * Math.PI * 2;
      for (const b of f.birds) {
        b.rook = null;
        b.sit = false;
        b.height = b.orbit.z;
        b.leaving = { a: a + (Math.random() - 0.5) * 0.6, k: 0 };
      }
    }
    this.flocks = this.flocks.filter((f) => !f.gone);
  }

  // On along its velocity; the wings beat for a while, rising, then close
  // for a dip, then beat again – and it keeps near its own height.
  fly(b, dt) {
    if (b.sit) return;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spell -= dt;
    if (b.spell <= 0) {
      b.gliding = !b.gliding;
      const [lo, hi] = b.gliding ? b.glide ?? this.config.glide : b.beat ?? this.config.beat;
      b.spell = lo + Math.random() * (hi - lo);
    }
    if (b.leaving && b.leaving.k < 1) {
      // (rooks going off: turning onto their way, up to speed)
      b.leaving.k = Math.min(1, b.leaving.k + dt / 3);
      const v = Math.hypot(b.vx, b.vy), k = Math.min(1, dt * 1.2);
      b.vx += (Math.cos(b.leaving.a) * Math.max(v, b.cruise * 1.4) - b.vx) * k;
      b.vy += (Math.sin(b.leaving.a) * Math.max(v, b.cruise * 1.4) - b.vy) * k;
    }
    // (rooks don't bound as the small birds do: they hold their height)
    const bound = b.size > 1 ? 0 : this.config.bound;
    b.z += ((b.gliding ? -1 : 1) * bound + (b.height - b.z) * 0.5) * dt;
    if (!b.gliding) b.flap += dt * b.rate * Math.PI * 2;
    // a glide holds the wings out level: the beat eases to where they are
    else b.flap -= Math.sin(b.flap) * Math.min(1, dt * 4);
  }

  // The middle of the map and how far out a crossing starts and ends.
  bounds() {
    const { width, height } = this.world.grid;
    const cx = (width - 1) / 2, cy = (height - 1) / 2;
    return { cx, cy, r: Math.hypot(cx, cy) + this.config.margin };
  }

  // Gone out past where crossings start, and still going.
  left(b) {
    const { cx, cy, r } = this.bounds();
    const dx = b.x - cx, dy = b.y - cy;
    return dx * dx + dy * dy > r * r && dx * b.vx + dy * b.vy > 0;
  }

  // A few birds set off across the map: from beyond one side, headed over
  // it (not always through the middle) to beyond the other, one behind
  // another a little to the side, each at its own height and pace.
  launch() {
    const c = this.config;
    const { cx, cy, r } = this.bounds();
    const a = Math.random() * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    const off = (Math.random() * 2 - 1) * r * 0.6; // (to the side of the middle)
    const x0 = cx - dx * r - dy * off, y0 = cy - dy * r + dx * off;
    const [lo, hi] = c.group;
    const n = lo + Math.floor(Math.random() ** 1.5 * (hi - lo + 1));
    const speed = c.speed[0] + Math.random() * (c.speed[1] - c.speed[0]);
    const z = c.height[0] + Math.random() * (c.height[1] - c.height[0]);
    const made = [];
    for (let i = 0; i < n; i++) {
      const back = i * c.gap * (0.7 + Math.random() * 0.6), side = (Math.random() * 2 - 1) * c.gap * 1.2;
      const turn = (Math.random() * 2 - 1) * 0.04, v = speed * (0.95 + Math.random() * 0.1);
      const b = {
        id: `b${++this.seq}`,
        x: x0 - dx * back - dy * side,
        y: y0 - dy * back + dx * side,
        z: 0,
        height: z + (Math.random() * 2 - 1) * 0.15,
        turn: 0,
        vx: Math.cos(a + turn) * v,
        vy: Math.sin(a + turn) * v,
        flap: Math.random() * Math.PI * 2,
        rate: c.rate * (0.9 + Math.random() * 0.2),
        gliding: Math.random() < 0.5,
        spell: Math.random() * c.beat[1],
      };
      b.z = b.height;
      this.birds.set(b.id, b);
      made.push(b);
    }
    return made;
  }

  // The trees in a building's gardens and yards, where its drawing put them
  // ([x, y]…, the renderer as it draws it: Painter.swayFrom) – the
  // drawing alone knows.
  setGardenTrees(id, pts) {
    const was = this.gardens.get(id);
    if (!pts.length) {
      if (was) [this.trees] = [null, this.gardens.delete(id)];
      return;
    }
    if (was && was.length === pts.length && was.every((t, i) => t.x === pts[i][0] && t.y === pts[i][1])) return;
    this.gardens.set(id, pts.map(([x, y]) => ({ x, y })));
    this.trees = null;
  }

  // The trees as points – the forests' and the town's standing alone, and
  // those in gardens – and by cells of the map for finding those near.
  treeIndex() {
    if (this.trees) return this.trees;
    const all = [], cells = new Map(), C = TREE_CELL;
    const points = [];
    for (const f of this.world.features?.values() ?? []) if (f.type === 'tree' && f.x != null) points.push(f);
    for (const g of this.gardens.values()) points.push(...g);
    for (const f of points) {
      const t = { x: f.x, y: f.y };
      all.push(t);
      const key = `${Math.floor(t.x / C)},${Math.floor(t.y / C)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(t);
    }
    return (this.trees = { all, cells });
  }

  // A tree from `r0` to `r1` away from `t`, at random (null: none).
  treeNear(t, r0, r1) {
    const { cells } = this.treeIndex(), C = TREE_CELL;
    const near = [];
    for (let cx = Math.floor((t.x - r1) / C); cx <= Math.floor((t.x + r1) / C); cx++) {
      for (let cy = Math.floor((t.y - r1) / C); cy <= Math.floor((t.y + r1) / C); cy++) {
        for (const u of cells.get(`${cx},${cy}`) ?? []) {
          const d = Math.hypot(u.x - t.x, u.y - t.y);
          if (d >= r0 && d <= r1) near.push(u);
        }
      }
    }
    return near.length ? near[Math.floor(Math.random() * near.length)] : null;
  }

  // As many living in the trees as there are trees for (and birds now):
  // new ones settle in a tree unseen, and with fewer birds those sitting go
  // quiet (gone, never mid-flight). Those sitting wait their time, then hop.
  updateTrees(dt, amount) {
    const c = this.config.trees;
    if (!c) return;
    const want = Math.round(Math.min(c.most, this.treeIndex().all.length * c.per) * Math.max(0, amount));
    let have = this.parties.reduce((n, p) => n + p.size, 0);
    while (have < want && this.treeIndex().all.length) {
      const p = this.settle(want - have);
      have += p.size;
    }
    for (let i = this.parties.length - 1; i >= 0 && have > want; i--) {
      const p = this.parties[i];
      if (p.hop) continue;
      this.parties.splice(i, 1);
      have -= p.size;
    }
    for (const p of this.parties) {
      if (p.hop) this.hopOn(p, dt);
      else if ((p.wait -= dt * (amount > 0 ? 1 : 0)) <= 0) this.takeOff(p);
    }
  }

  // A few birds settled in a tree at random, sitting for a while.
  settle(most = Infinity) {
    const c = this.config.trees;
    const { all } = this.treeIndex();
    const tree = all[Math.floor(Math.random() * all.length)];
    const size = Math.min(most, c.party[0] + Math.floor(Math.random() ** 1.5 * (c.party[1] - c.party[0] + 1)));
    const p = { tree, size, wait: c.perch[0] + Math.random() * (c.perch[1] - c.perch[0]), hop: null };
    this.parties.push(p);
    return p;
  }

  // Off to a tree near by, all of them, each a little apart and behind;
  // none near enough: they sit on.
  takeOff(p) {
    const c = this.config.trees;
    const to = this.treeNear(p.tree, c.hop[0], c.hop[1]);
    if (!to) {
      p.wait = c.perch[0] + Math.random() * (c.perch[1] - c.perch[0]);
      return;
    }
    const dx = to.x - p.tree.x, dy = to.y - p.tree.y, len = Math.hypot(dx, dy);
    const ux = dx / len, uy = dy / len;
    const speed = c.speed[0] + Math.random() * (c.speed[1] - c.speed[0]);
    const birds = [];
    for (let i = 0; i < p.size; i++) {
      const side = (Math.random() * 2 - 1) * 0.25, back = i * 0.25 * (0.6 + Math.random() * 0.8);
      const v = speed * (0.92 + Math.random() * 0.16);
      const b = {
        id: `b${++this.seq}`,
        x: p.tree.x - uy * side, y: p.tree.y + ux * side, z: c.crown,
        height: c.crown + c.rise * (0.7 + Math.random() * 0.6),
        turn: 0, vx: ux * v, vy: uy * v,
        flap: Math.random() * Math.PI * 2, rate: this.config.rate * (0.9 + Math.random() * 0.2),
        gliding: false, spell: Math.random() * this.config.beat[1],
        // (how far it has to go, and how far it has come; later ones wait)
        len: len + side * 0.5, gone: -back, k: 0,
      };
      birds.push(b);
    }
    p.hop = { to, birds };
  }

  // A hop under way: each bird on along its line, up out of the crown and
  // down into the next; in, the party sits there.
  hopOn(p, dt) {
    const c = this.config.trees;
    let flying = 0;
    for (const b of p.hop.birds) {
      if (b.gone >= b.len) continue;
      flying++;
      const v = Math.hypot(b.vx, b.vy);
      if (b.gone < 0) {
        b.gone += v * dt; // (waiting its turn, in the crown)
        continue;
      }
      this.fly(b, dt);
      b.gone += v * dt;
      // the arc over the tops, the bounding on it
      const f = Math.min(1, b.gone / b.len);
      const arc = c.crown + (b.height - c.crown) * Math.sin(Math.PI * f);
      b.z += (arc - b.z) * Math.min(1, dt * 6);
      b.k = Math.min(1, f / c.fade, (1 - f) / c.fade);
      if (b.gone >= b.len) b.k = 0;
    }
    if (!flying) {
      p.tree = p.hop.to;
      p.hop = null;
      p.wait = c.perch[0] + Math.random() * (c.perch[1] - c.perch[0]);
    }
  }

  // Every bird in the trees off now (cmd.spawn('treeBirds')).
  rouse() {
    let n = 0;
    for (const p of this.parties) {
      if (p.hop) continue;
      p.wait = 0;
      n += p.size;
    }
    return n;
  }

  visible() {
    const { width, height } = this.world.grid;
    const fade = this.config.fade;
    const out = [];
    for (const p of this.parties) {
      for (const b of p.hop?.birds ?? []) if (b.k > 0) out.push({ id: b.id, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, flap: b.flap, k: b.k, size: 1 });
    }
    for (const b of this.birds.values()) {
      // (how far outside the map, in grid steps: none inside it)
      const ox = Math.max(0, -b.x, b.x - (width - 1)), oy = Math.max(0, -b.y, b.y - (height - 1));
      const k = 1 - Math.min(1, Math.hypot(ox, oy) / fade);
      if (k > 0) out.push({ id: b.id, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, flap: b.flap, k, size: b.size ?? 1, sit: b.sit ? b.perch[3] : null, face: b.face, peck: !!b.peck });
    }
    return out;
  }
}
