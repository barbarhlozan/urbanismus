// The church bells: rung at noon and in the evening, as a village's are,
// while a church stands in the town. The recording (sounds/bells.mp3) is a
// whole peal, near two minutes: played from its first strokes for `most`
// seconds, then dying away over `fade` – long enough to be heard, not so
// long it rings on into the next scene. A peal still going isn't begun
// again; the story can hush it sooner (`bells off`: hush).

import { load } from './sounds.js';

export const BELLS = {
  hours: [12, 18], // when they ring (the hour of the day)
  volume: 0.9,
  // a jump of the clock further than this (hours: a story's `hour`, cmd.day)
  // passes the hour unheard
  leap: 1,
  most: 35, // seconds of it heard…
  fade: 8, // …then dying away over these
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

  get ringing() {
    return this.ctx.currentTime < this.until;
  }

  ring() {
    const ctx = this.ctx, now = ctx.currentTime;
    if (!this.buffer || now < this.until) return false;
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    const g = ctx.createGain();
    const end = Math.min(this.buffer.duration, BELLS.most + BELLS.fade);
    g.gain.setValueAtTime(BELLS.volume, now);
    if (end < this.buffer.duration) {
      g.gain.setValueAtTime(BELLS.volume, now + BELLS.most);
      g.gain.linearRampToValueAtTime(0, now + end);
    }
    src.connect(g).connect(this.out);
    src.start(now);
    src.stop(now + end);
    this.until = now + end;
    this.peal = { src, g };
    src.onended = () => { if (this.peal?.src === src) this.peal = null; };
    return true;
  }

  // The peal ringing now dies away over `seconds` (and none begins in them).
  hush(seconds = 5) {
    if (!this.peal) return;
    const ctx = this.ctx, now = ctx.currentTime, { src, g } = this.peal;
    const s = Math.max(0.1, seconds);
    if (now + s >= this.until) return; // (dying away sooner already)
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(0, now + s);
    src.stop(now + s);
    this.until = now + s;
  }
}
