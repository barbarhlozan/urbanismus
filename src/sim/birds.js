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
// The renderer reads birds.visible() -> { id, x, y, z, vx, vy, flap, k }:
// `z` how high above the ground, `flap` the wings' beat (radians: its sine
// how far up the wings are, 0 held level in a glide), `k` how far in over the map (0 out beyond its edge, 1 in).

export class BirdSystem {
  constructor(world, config) {
    this.world = world;
    this.config = config.birds;
    this.birds = new Map();
    this.seq = 0;
    this.timer = this.config.first;
  }

  get count() {
    return this.birds.size;
  }

  update(dt, amount = 1) {
    if (!dt) return;
    for (const [id, b] of this.birds) {
      this.steer(b, dt);
      this.fly(b, dt);
      if (this.left(b)) this.birds.delete(id);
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
    const w = this.config.wander;
    b.turn += (Math.random() * 2 - 1) * w * 4 * dt;
    b.turn = Math.max(-w, Math.min(w, b.turn * (1 - dt)));
    const a = b.turn * dt, c = Math.cos(a), s = Math.sin(a);
    [b.vx, b.vy] = [b.vx * c - b.vy * s, b.vx * s + b.vy * c];
  }

  // On along its velocity; the wings beat for a while, rising, then close
  // for a dip, then beat again – and it keeps near its own height.
  fly(b, dt) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spell -= dt;
    if (b.spell <= 0) {
      b.gliding = !b.gliding;
      const [lo, hi] = b.gliding ? this.config.glide : this.config.beat;
      b.spell = lo + Math.random() * (hi - lo);
    }
    b.z += ((b.gliding ? -1 : 1) * this.config.bound + (b.height - b.z) * 0.5) * dt;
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

  visible() {
    const { width, height } = this.world.grid;
    const fade = this.config.fade;
    const out = [];
    for (const b of this.birds.values()) {
      // (how far outside the map, in grid steps: none inside it)
      const ox = Math.max(0, -b.x, b.x - (width - 1)), oy = Math.max(0, -b.y, b.y - (height - 1));
      const k = 1 - Math.min(1, Math.hypot(ox, oy) / fade);
      if (k > 0) out.push({ id: b.id, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, flap: b.flap, k });
    }
    return out;
  }
}
