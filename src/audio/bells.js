// The church bells: rung at noon and in the evening, as a village's are,
// while a church stands in the town. The recording (sounds/bells.mp3) is a
// whole peal, from the first strokes to the last dying away, played as it
// is, once each time; a peal still going isn't begun again.

import { load } from './sounds.js';

export const BELLS = {
  hours: [12, 18], // when they ring (the hour of the day)
  volume: 0.9,
  // a jump of the clock further than this (hours: a story's `hour`, cmd.day)
  // passes the hour unheard
  leap: 1,
};

export class Bells {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.buffer = null;
    this.until = 0; // when the peal now ringing ends (ctx time)
    this.hour = null;
    load(ctx, 'bells').then((b) => { this.buffer = b; }, (err) => console.warn('A sound is missing:', err));
  }

  // Each check: the hour now; they ring when the day has just gone past one
  // of BELLS.hours and a church stands (asked only then: `church()`).
  frame(hour, church) {
    const was = this.hour;
    this.hour = hour;
    if (was == null) return;
    const passed = ((hour - was) % 24 + 24) % 24;
    if (passed <= 0 || passed > BELLS.leap) return;
    const ahead = (h) => ((h - was) % 24 + 24) % 24;
    if (BELLS.hours.some((h) => ahead(h) > 0 && ahead(h) <= passed) && church()) this.ring();
  }

  ring() {
    const ctx = this.ctx, now = ctx.currentTime;
    if (!this.buffer || now < this.until) return false;
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    const g = ctx.createGain();
    g.gain.value = BELLS.volume;
    src.connect(g).connect(this.out);
    src.start(now);
    this.until = now + this.buffer.duration;
    return true;
  }
}
