// A song in the village (sounds/radio-song.mp3), two ways:
//
//   radio      from a house's open window: a small set's narrow tone, heard
//              from where the house is on the screen (left, right) and only
//              near it – zoomed out, or with the house far off, it's gone.
//              Now and then by itself, from a home picked at random, tuned in
//              somewhere in the middle of the song.
//   announce   the village loudspeakers (obecní rozhlas, structures/
//              loudspeaker.js): the whole song from its start, the horns'
//              harsh tone, heard all over the village – loudest by the
//              nearest pole, from its side – with the echo of the further
//              ones coming after it. Every day at noon (after the bells, if
//              they ring), now and then by itself too. Only while a
//              loudspeaker stands: with none, nothing is announced.
//
// One at a time: a new one takes the old one's place. Each may also be
// called for (the dev menu, cmd.radio, the story's `radio` and `announce`).

import { load } from './sounds.js';

export const RADIO = {
  // by itself, at the turn of a whole hour within `hours`: the chance of it
  radio: { hours: [7, 21], chance: 0.12, volume: 0.35, band: [300, 3200] },
  announce: { hours: [8, 17], chance: 0.02, volume: 0.22, band: [500, 3800], echo: [[0.38, 0.4], [0.71, 0.22]],
    noon: 12, // the hour it plays every day
    // how near the nearest pole is (screen heights from the middle: full
    // within the first, `far` past the second) – heard faintly anywhere
    near: [0.35, 1.4], far: 0.35 },
  // how near a house must be to be heard (screen heights from the middle:
  // full within the first, nothing past the second), and the zoom it is
  // heard fully at and not at all under
  near: [0.25, 0.9],
  zoom: [1.2, 0.45],
  fade: 1.2, // s in and out
  leap: 1, // hours: a jump of the clock past this passes the hour by
};

const clamp = (v) => Math.min(1, Math.max(0, v));
// 1 up to `full`, 0 from `none` on
const smooth = (v, [full, none]) => clamp((none - v) / (none - full));

export class Radio {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.buffer = null;
    this.now = null; // what's playing: { kind, house, src, gain, pan, tone, until }
    this.hour = null;
    load(ctx, 'song').then((b) => { this.buffer = b; }, (err) => console.warn('A sound is missing:', err));
  }

  get playing() {
    return !!this.now && this.ctx.currentTime < this.now.until;
  }

  // The song from `house` (a structure) – `placeOf(house)` says where it is
  // seen ({ x: 0 … 1 across the screen, d: screen heights from the middle,
  // zoom }, or null when it's gone); `from`: s into the song, or 'any'.
  radio(house, placeOf, { from = 0 } = {}) {
    if (!this.buffer || !house) return false;
    const start = from === 'any' ? Math.random() * this.buffer.duration * 0.7 : from;
    this.play('radio', start, { house, placeOf });
    this.follow(0.01);
    return true;
  }

  // The song from the village loudspeakers (`speakers`: those standing,
  // placeOf as for radio), from its start; not without one.
  announce(speakers = [], placeOf = () => null) {
    if (!this.buffer || !speakers.length) return false;
    this.noonDue = false;
    this.play('announce', 0, { speakers, placeOf });
    this.follow(0.01);
    return true;
  }

  // Quiet: what's playing fades out.
  stop() {
    const n = this.now;
    if (!n) return false;
    const t = this.ctx.currentTime;
    n.gain.gain.cancelScheduledValues(t);
    n.gain.gain.setTargetAtTime(0, t, RADIO.fade / 3);
    for (const s of n.srcs) s.stop(t + RADIO.fade * 2);
    this.now = null;
    return true;
  }

  play(kind, from, more = {}) {
    this.stop();
    const ctx = this.ctx, t = ctx.currentTime, o = RADIO[kind];
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    // the set's (or the horn's) narrow tone
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = o.band[0];
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = o.band[1];
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(low).connect(tone);
    const srcs = [src];
    let pan = null, end = gain;
    if (kind === 'announce') {
      // a horn pushed hard: a little grit, and the far ones' echo after it
      const grit = ctx.createWaveShaper();
      grit.curve = Float32Array.from({ length: 256 }, (_, i) => Math.tanh(((i / 255) * 2 - 1) * 2.2) / Math.tanh(2.2));
      tone.connect(grit).connect(gain);
      // (the further poles' echo: one for each beyond the nearest)
      for (const [delay, level] of o.echo.slice(0, Math.max(0, more.speakers.length - 1))) {
        const d = ctx.createDelay(1);
        d.delayTime.value = delay;
        const g = ctx.createGain();
        g.gain.value = level;
        const dull = ctx.createBiquadFilter();
        dull.type = 'lowpass';
        dull.frequency.value = 2200;
        grit.connect(d).connect(dull).connect(g).connect(gain);
      }
    } else tone.connect(gain);
    if (ctx.createStereoPanner) {
      pan = ctx.createStereoPanner();
      end = gain.connect(pan);
    }
    end.connect(this.out);
    src.start(t, from);
    const until = t + (this.buffer.duration - from) + 2;
    this.now = { kind, ...more, srcs, gain, pan, tone, until };
  }

  // A few times a second: the radio follows its house on the screen; and at
  // the turn of an hour, maybe one by itself (`home()`: a house to play
  // from, picked at random, or null; asked only then).
  // (byItself: false – none begun by itself, the story's silence or its
  // `songs off`)
  // (`speakers()`: the loudspeakers standing; `wait()`: true while
  // something else has the village's ear – the bells – and noon's song
  // waits for it)
  frame(hour, home, placeOf, byItself = true, speakers = () => [], wait = () => false) {
    if (this.now && !this.playing) this.now = null;
    if (this.now) this.follow(RADIO.fade / 3);
    const was = this.hour;
    this.hour = hour;
    if (was == null || !byItself) return void (this.noonDue = false);
    const passed = ((hour - was) % 24 + 24) % 24;
    const fresh = passed > 0 && passed <= RADIO.leap;
    const A = RADIO.announce;
    if (fresh && ((A.noon - was) % 24 + 24) % 24 > 0 && ((A.noon - was) % 24 + 24) % 24 <= passed) this.noonDue = true;
    if (this.noonDue && !wait() && this.now?.kind !== 'announce') {
      // (a radio in a window gives way to it; past the next hour it's let go)
      if (((hour - A.noon) % 24 + 24) % 24 > 1 || !this.announce(speakers(), placeOf)) this.noonDue = false;
      return;
    }
    if (this.playing || !fresh || Math.floor(hour) === Math.floor(was)) return;
    const h = Math.floor(hour);
    const within = ([a, b]) => h >= a && h < b;
    if (within(A.hours) && Math.random() < A.chance) this.announce(speakers(), placeOf);
    else if (within(RADIO.radio.hours) && Math.random() < RADIO.radio.chance) this.radio(home(), placeOf, { from: 'any' });
  }

  // The radio as loud, as far to one side and as muffled as its house is
  // near, to one side and far off; the loudspeakers by the nearest pole.
  follow(ease) {
    const n = this.now, t = this.ctx.currentTime;
    if (n.kind === 'announce') return this.followHorns(ease);
    const at = n.placeOf(n.house);
    if (!at) return void this.stop(); // (the house is gone)
    const [full, none] = RADIO.zoom;
    const heard = smooth(at.d, RADIO.near) * clamp((at.zoom - none) / (full - none));
    n.gain.gain.setTargetAtTime(RADIO.radio.volume * heard ** 1.5, t, ease);
    n.pan?.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, (at.x * 2 - 1) * 0.9)), t, ease);
    n.tone.frequency.setTargetAtTime(RADIO.radio.band[1] * (0.45 + 0.55 * heard), t, ease);
  }

  followHorns(ease) {
    const n = this.now, t = this.ctx.currentTime, A = RADIO.announce;
    let at = null;
    for (const s of n.speakers) {
      const p = n.placeOf(s);
      if (p && (!at || p.d < at.d)) at = p;
    }
    if (!at) return void this.stop(); // (the last pole is gone)
    const heard = A.far + (1 - A.far) * smooth(at.d, A.near);
    n.gain.gain.setTargetAtTime(A.volume * heard, t, ease);
    n.pan?.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, (at.x * 2 - 1) * 0.7 * heard)), t, ease);
  }
}
