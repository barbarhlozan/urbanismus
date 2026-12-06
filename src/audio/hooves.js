// A herd trampling by in the dark, which nobody sees (the story's
// `hooves`): no recording, but soft thuds made here, each hoof a low knock
// and a breath of grass. They come from one side, all round, and go off on
// the other.

const HOOVES = {
  volume: 0.9,
  seconds: 9,
  animals: 7,
  gait: [0.42, 0.6],  // s between an animal's bounds
  pitch: [62, 95],    // Hz a thud begins at; it falls to half
  long: 0.13,         // s a thud lasts
};

const between = ([a, b]) => a + Math.random() * (b - a);

export class Hooves {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.now = null; // the gain of the herd going by
    const n = Math.round(ctx.sampleRate * HOOVES.long), x = (this.noise = ctx.createBuffer(1, n, ctx.sampleRate)).getChannelData(0);
    for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  }

  run() {
    this.stop();
    const ctx = this.ctx, start = ctx.currentTime + 0.1, { seconds } = HOOVES;
    const herd = this.now = ctx.createGain();
    herd.gain.value = HOOVES.volume;
    const pan = ctx.createStereoPanner?.() ?? null;
    if (pan) {
      pan.pan.setValueAtTime(-0.7, start);
      pan.pan.linearRampToValueAtTime(0.7, start + seconds);
      herd.connect(pan).connect(this.out);
    } else herd.connect(this.out);
    for (let k = 0; k < HOOVES.animals; k++) {
      const gait = between(HOOVES.gait);
      for (let t = Math.random() * 1.5; t < seconds; t += gait * between([0.9, 1.1])) {
        const near = Math.sin((Math.PI * t) / seconds) ** 1.5; // from far off, close, and away
        this.thud(start + t, near, herd);
        this.thud(start + t + between([0.06, 0.1]), near * 0.8, herd);
      }
    }
    return true;
  }

  thud(at, near, out) {
    const ctx = this.ctx, g = ctx.createGain(), level = 0.02 + 0.3 * near * between([0.5, 1]);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, at + HOOVES.long);
    g.connect(out);
    const knock = ctx.createOscillator(), f = between(HOOVES.pitch);
    knock.frequency.setValueAtTime(f, at);
    knock.frequency.exponentialRampToValueAtTime(f / 2, at + HOOVES.long);
    knock.connect(g);
    knock.start(at);
    knock.stop(at + HOOVES.long);
    const grass = ctx.createBufferSource(), dull = ctx.createBiquadFilter();
    grass.buffer = this.noise;
    dull.type = 'lowpass';
    dull.frequency.value = 300 + 900 * near;
    grass.connect(dull).connect(g);
    grass.start(at);
  }

  stop() {
    if (!this.now) return false;
    const t = this.ctx.currentTime, old = this.now;
    this.now = null;
    old.gain.setTargetAtTime(0, t, 0.1);
    setTimeout(() => old.disconnect(), 1000);
    return true;
  }
}
