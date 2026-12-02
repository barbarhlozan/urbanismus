// A dog barking (sounds/dog.mp3) at a house someone comes to: heard from
// its side of the screen, softer further off, but never quite gone – the
// story calls for it (`bark`), so it has to be heard. Without a house it's
// just there, in the middle. One dog at a time: barking again begins anew.

import { load } from './sounds.js';

export const DOG = {
  volume: 0.5,
  faint: 0.35, // how much of it is left far off, or zoomed out
  near: [0.25, 0.9], // screen heights from the middle: full within, faintest past
  zoom: [1.2, 0.45], // full at, faintest under
  ease: 0.3,
  fade: 0.3, // s, when it's hushed
};

const clamp = (v) => Math.min(1, Math.max(0, v));

export class Dog {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.buffer = null;
    this.now = null; // { src, gain, pan, house, placeOf }
    load(ctx, 'dog').then((b) => { this.buffer = b; }, (err) => console.warn('A sound is missing:', err));
  }

  // At `house` (a structure, or null); `placeOf` as for the radio (radio.js).
  bark(house, placeOf) {
    if (!this.buffer) return false;
    this.stop();
    const ctx = this.ctx;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = this.buffer;
    gain.gain.value = DOG.volume;
    const pan = ctx.createStereoPanner?.() ?? null;
    src.connect(gain);
    (pan ? gain.connect(pan) : gain).connect(this.out);
    const now = this.now = { src, gain, pan, house, placeOf };
    src.onended = () => { if (this.now === now) this.now = null; };
    this.follow(true);
    src.start();
    return true;
  }

  stop() {
    const n = this.now, t = this.ctx.currentTime;
    if (!n) return false;
    this.now = null;
    n.gain.gain.cancelScheduledValues(t);
    n.gain.gain.setTargetAtTime(0, t, DOG.fade / 3);
    n.src.stop(t + DOG.fade * 2);
    return true;
  }

  // A few times a second: it stays where its house is on the screen.
  frame() {
    if (this.now) this.follow();
  }

  follow(atOnce = false) {
    const { house, placeOf, gain, pan } = this.now, t = this.ctx.currentTime;
    const at = house && placeOf(house);
    if (!at) return; // (nowhere, or the house is gone: as it was)
    const share = (v, [full, none]) => clamp((none - v) / (none - full));
    const heard = DOG.faint + (1 - DOG.faint) * share(at.d, DOG.near) * share(at.zoom, DOG.zoom);
    const side = Math.max(-0.8, Math.min(0.8, (at.x * 2 - 1) * 0.8));
    const set = (param, v) => (atOnce ? param.setValueAtTime(v, t) : param.setTargetAtTime(v, t, DOG.ease));
    set(gain.gain, DOG.volume * heard);
    if (pan) set(pan.pan, side);
  }
}
