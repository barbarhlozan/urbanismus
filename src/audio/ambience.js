// The game's sound (Web Audio), all of it from recordings (sounds.js):
// the birds (birds.js), as many as the weather and the hour of the day
// bring; the night in the fields (night.js); the rain in the woods and the wind in the trees before it (bed.js),
// as hard as they are; the church bells at noon and in the evening
// (bells.js), while a church stands; a song now and then from a radio in a
// house or the village loudspeakers (radio.js), while one stands, every
// day at noon too; a dog barking when the
// story has it (dog.js), a herd trampling by (hooves.js); the murmur of whoever is
// talking in the story or the kecy (voice.js); the pencil when the player builds and a tap of wood
// on the buttons (effects.js). The weather's follow what is seen of it
// (WeatherSystem.sky()), so they come and go as gradually as the rain and
// the clouds on the map do.
//
// A browser lets a page make sound only after the player has done something
// on it, so nothing is set up until the first click or key. Whether there
// is sound at all is the player's (the Menu's Sound button), remembered in
// this browser; it's on unless they turned it off. How loud is theirs too
// (the main menu's Settings, mainMenu.js): the whole of it, the nature (the
// birds, the rain, the wind, the bells, the radio, the dog) and the pencil, the buttons
// and the voices, each 0 … 1,
// remembered apart (SOUND.levels).

import { Birds, birdsAt, morningAt } from './birds.js';
import { Night, nightAt } from './night.js';
import { Bed } from './bed.js';
import { Bells } from './bells.js';
import { Dog } from './dog.js';
import { Hooves } from './hooves.js';
import { Radio } from './radio.js';
import { Voice, voiceFor } from './voice.js';
import { Effects } from './effects.js';
import { load } from './sounds.js';

const SOUND = {
  key: 'urbanismus.sound',
  byDefault: true,
  volume: 0.5, // the whole of it at its loudest setting
  // the player's levels, 0 … 1: all of it, the nature, the pencil and buttons
  levels: { key: 'urbanismus.volume', all: 1, nature: 1, effects: 1 },
  // how often the levels are set (s), and how fast each setting is eased to
  every: 0.1,
  ease: 0.3,
  // the rain in the woods (sounds/rain-woods.mp3): the rain from 33 s on,
  // and the wind in the trees before it began; how loud each is at its
  // hardest (the rain at `rain` and over, config.weather.rain; the wind at
  // `wind`, config.weather.wind.storm)
  rain: { part: [33, 47.6], stretch: [5, 9], fade: 2.5, volume: 2.8, at: 1.6 },
  wind: { part: [1, 28], stretch: [8, 16], fade: 4, volume: 1.75, at: 0.14 },
  // the pencil: how long for one building, and for a line (a road, a path,
  // a fence) by its segments
  build: { one: [0.4, 0.75], line: [0.35, 0.06, 2.2] },
  // a field: the brush is the pencil soft and low, piece after piece as
  // long as it sows (each piece s long, from … to); rubbed out, the pencil
  // lower and duller, longer for a bigger field (s: at the least, for each
  // grid square's root, at most)
  brush: { piece: [0.3, 0.5], rate: 0.85, dull: 0.35, soft: 0.5 },
  // the voices: how loud, and a crowd's (lines over each other) softer
  voice: { volume: 0.45, crowd: 0.6 },
  rubOut: { length: [0.35, 0.12, 1.3], rate: 0.7, dull: 0.65, soft: 0.65 },
  // the story's silence (`silence`, `sound`): how fast the birds, the rain
  // and the wind die away, and come back (s, as `ease`)
  hush: { out: 0.5, back: 1.2 },
};

export class Ambience {
  constructor() {
    this.on = SOUND.byDefault;
    try {
      const saved = localStorage.getItem(SOUND.key);
      if (saved !== null) this.on = saved === '1';
    } catch {
      // storage unavailable: the choice just won't be remembered
    }
    this.volume = { all: SOUND.levels.all, nature: SOUND.levels.nature, effects: SOUND.levels.effects };
    try {
      const saved = JSON.parse(localStorage.getItem(SOUND.levels.key) ?? '{}');
      for (const k of Object.keys(this.volume)) {
        if (typeof saved[k] === 'number') this.volume[k] = Math.min(1, Math.max(0, saved[k]));
      }
    } catch {
      // storage unavailable or garbled: the defaults
    }
    this.ctx = null;
    this.wait = 0;
    this.sky = { birds: 0, rain: 0, wind: 0 };
    this.hour = 12;
    this.changed = () => {};
    // whether a church stands in the town (main.js), for the bells
    this.church = () => false;
    // …and for the radio: a home to play from, at random, and where a house
    // is seen (main.js; radio.js says what)
    this.home = () => null;
    this.placeOf = () => null;
    // …and the village loudspeakers standing (main.js)
    this.speakers = () => [];
    // …and who speaks in which voice (story/voices.txt, main.js)
    this.voices = new Map();
    // the story's say (storySound): everything out there gone quiet, and
    // whether a radio plays now and then by itself
    this.hushed = false;
    this.songs = true;
    // the first click or key anywhere: the sound may start
    const first = () => {
      removeEventListener('pointerdown', first, true);
      removeEventListener('keydown', first, true);
      if (this.on) this.start();
    };
    addEventListener('pointerdown', first, true);
    addEventListener('keydown', first, true);
    // nobody's listening while the game is out of sight
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend();
      else if (this.on) this.ctx.resume();
    });
  }

  toggle() {
    this.set(!this.on);
  }

  set(on) {
    this.on = on;
    try {
      localStorage.setItem(SOUND.key, on ? '1' : '0');
    } catch {
      // storage unavailable
    }
    if (on) this.start();
    else if (this.ctx) {
      // it fades out, then stops working
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      clearTimeout(this.resting);
      this.resting = setTimeout(() => { if (!this.on) this.ctx.suspend(); }, 1000);
    }
    this.changed(on);
  }

  // Set up (the first time) and fade in. Called from a click or a key.
  start() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.build();
    }
    clearTimeout(this.resting);
    this.ctx.resume();
    this.levels(true);
    this.master.gain.setTargetAtTime(SOUND.volume * this.volume.all, this.ctx.currentTime, 0.4);
  }

  // One of the player's levels (all, nature, effects), 0 … 1: heard at once,
  // eased over a moment, and remembered.
  setVolume(which, v) {
    if (!(which in this.volume)) return;
    this.volume[which] = Math.min(1, Math.max(0, v));
    try {
      localStorage.setItem(SOUND.levels.key, JSON.stringify(this.volume));
    } catch {
      // storage unavailable: the level just won't be remembered
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (which === 'all' && this.on) this.master.gain.setTargetAtTime(SOUND.volume * this.volume.all, now, 0.08);
    if (which === 'nature') this.nature.gain.setTargetAtTime(this.volume.nature, now, 0.08);
    if (which === 'effects') this.fx.gain.setTargetAtTime(this.volume.effects, now, 0.08);
  }

  // Each frame: the real seconds since the last, what is seen of the weather
  // now (WeatherSystem.sky(): its birds, rain and wind) and the hour of the day.
  frame(dt, sky, hour = this.hour) {
    this.sky = sky;
    this.hour = hour;
    if (!this.ctx || !this.on) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = SOUND.every;
    // (a silence falling or lifting: eased at its own pace a while)
    this.levels(false, performance.now() < (this.hushing?.until ?? 0) ? this.hushing.ease : SOUND.ease);
    this.birds.frame();
    this.night.frame();
    this.rain.frame();
    this.wind.frame();
    // (in a silence nothing by itself: the bells and the radio only when called)
    this.bells.frame(this.hour, () => !this.hushed && this.church());
    this.dog.frame();
    this.radio.frame(this.hour, this.home, this.placeOf, !this.hushed && this.songs, this.speakers, () => this.bells.ringing);
  }

  // The story's say over the sound (story/README.md): `silence` – the
  // birds, the night, the rain, the wind and the radio go quiet, and nothing rings or
  // plays by itself; `sound` – it all comes back; `bells` – a peal now
  // (`bells off`: dying away over `on` seconds),
  // `hooves` – a herd tramples by: both
  // heard in a silence too; `songs` – whether a radio plays now and then
  // by itself (on: true / false).
  storySound(what, on) {
    if (what === 'silence') {
      this.hushed = true;
      this.quiet();
      this.hushDog();
      this.hooves?.stop();
    } else if (what === 'sound') this.hushed = false;
    else if (what === 'songs') this.songs = on;
    else if (what === 'bells') this.ring();
    else if (what === 'bells off') this.bells?.hush(on);
    else if (what === 'hooves') this.trample();
    if (what === 'silence' || what === 'sound') {
      const ease = this.hushed ? SOUND.hush.out : SOUND.hush.back;
      this.hushing = { ease, until: performance.now() + ease * 5000 };
    }
  }

  build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    // (a safety: never louder than this, however the sounds add up)
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.ratio.value = 6;
    this.master.connect(limit).connect(ctx.destination);
    // the player's two levels under the whole (setVolume)
    this.nature = ctx.createGain();
    this.nature.gain.value = this.volume.nature;
    this.nature.connect(this.master);
    this.fx = ctx.createGain();
    this.fx.gain.value = this.volume.effects;
    this.fx.connect(this.master);
    this.birds = new Birds(ctx, this.nature);
    this.night = new Night(ctx, this.nature);
    const woods = load(ctx, 'rain');
    this.rain = new Bed(ctx, this.nature, woods, SOUND.rain);
    this.wind = new Bed(ctx, this.nature, woods, SOUND.wind);
    this.bells = new Bells(ctx, this.nature);
    this.radio = new Radio(ctx, this.nature);
    this.dog = new Dog(ctx, this.nature);
    this.hooves = new Hooves(ctx, this.nature);
    this.effects = new Effects(ctx, this.fx);
    load(ctx, 'voice').then((b) => { this.voice = new Voice(ctx, this.fx, b); }, (err) => console.warn('A sound is missing:', err));
  }

  // A button pressed (`knock`: one of the bigger ones), at screen x 0 … 1.
  tap(knock, x) {
    if (this.ctx && this.on) this.effects.tap(knock ? 'knock' : 'tick', x);
  }

  // The bells now (cmd.bells), if a peal isn't ringing already.
  ring() {
    return !!(this.ctx && this.on && this.bells.ring());
  }

  // The song from a radio in `house` (none: a home at random), from the
  // village loudspeakers, or quiet (the dev menu, cmd.radio, the story).
  playRadio(house = this.home()) {
    return !!(this.ctx && this.on && this.radio.radio(house, this.placeOf));
  }

  // (not without a loudspeaker standing)
  announce() {
    return !!(this.ctx && this.on && this.radio.announce(this.speakers(), this.placeOf));
  }

  quiet() {
    return !!(this.ctx && this.radio.stop());
  }

  // A dog barks at `house` (none: nowhere in particular), or is hushed (the
  // dev menu, cmd.bark, the story's `bark`); heard in a silence too.
  bark(house = null) {
    return !!(this.ctx && this.on && this.dog.bark(house, this.placeOf));
  }

  trample() {
    return !!(this.ctx && this.on && this.hooves.run());
  }

  hushDog() {
    return !!(this.ctx && this.dog.stop());
  }

  // Someone says `text` (the dialogue, ui/bubbles.js): their voice murmurs
  // it; a crowd's line is softer and doesn't stop the one before.
  speak(name, text, { crowd = false } = {}) {
    if (!this.voice || !this.on || this.ctx.state !== 'running') return;
    if (!crowd) this.voice.hush();
    const v = SOUND.voice;
    this.voice.say(text, voiceFor(this.voices, name), { volume: v.volume * (crowd ? v.crowd : 1) });
  }

  // The line was gone on from: the voice stops.
  hush() {
    this.voice?.hush();
  }

  // The player built or took away something (a step of core/history.js):
  // the pencil, as long as it takes to draw – a building's while, a line's
  // by its length; taking away is the pencil low and dull, as if rubbed out.
  built(step) {
    if (!this.ctx || !this.on || this.ctx.state !== 'running') return;
    const added = step.structures.filter((s) => !s.before).length;
    const gone = step.structures.filter((s) => !s.after).length;
    const changed = step.structures.length - added - gone;
    let laid = 0, cut = 0;
    // ways (core/history.js step.ways): an edge that's new laid, one gone cut
    for (const c of step.ways?.edges ?? []) {
      if (c.after && !c.before) laid++;
      else if (c.before && !c.after) cut++;
    }
    const [first, each, most] = SOUND.build.line;
    const [a, b] = SOUND.build.one;
    const one = () => a + Math.random() * (b - a);
    if (laid) this.effects.scribble(Math.min(most, first + each * laid + (added ? one() / 2 : 0)));
    else if (added) this.effects.scribble(Math.min(most, one() + 0.25 * (added - 1)));
    else if (changed) this.effects.scribble(one() * 0.6, { soft: 0.8 });
    else if (gone || cut) this.effects.scribble(Math.min(1.2, 0.3 + 0.1 * (gone + cut / 4)), { rate: 0.8, dull: 0.6, soft: 0.6 });
    // a field rubbed out (sown, the brush is heard as it goes: brush())
    else if (step.crops?.length && step.crops.every(([, , now]) => !now)) this.rubOut(step.crops.length / 64);
  }

  // The crop brush sowing: the pencil goes on while it's drawn, the next
  // piece laid on as the last ends – so it stops soon after the brush does.
  brush() {
    if (!this.ctx || !this.on || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime, b = SOUND.brush;
    if ((this.brushUntil ?? 0) > now + 0.08) return;
    const at = Math.max(now, this.brushUntil ?? 0);
    const length = b.piece[0] + Math.random() * (b.piece[1] - b.piece[0]);
    this.effects.scribble(length, { at, rate: b.rate, dull: b.dull, soft: b.soft });
    this.brushUntil = at + length;
  }

  // A field rubbed out (`area` in grid squares; built()).
  rubOut(area) {
    const { length: [least, each, most], rate, dull, soft } = SOUND.rubOut;
    this.effects.scribble(Math.min(most, least + each * Math.sqrt(area)), { rate, dull, soft });
  }

  // Set every sound for the weather and the hour now (at once when `now`,
  // otherwise eased).
  levels(now = false, ease = now ? 0.01 : SOUND.ease) {
    const heard = this.hushed ? 0 : 1; // (the story's silence)
    const fair = clamp(this.sky.birds ?? 0);
    this.birds.level(heard * fair * birdsAt(this.hour), morningAt(this.hour), ease);
    this.night.level(heard * nightAt(this.hour), fair, ease);
    const { rain, wind } = SOUND;
    this.rain.level(heard * rain.volume * clamp((this.sky.rain ?? 0) / rain.at) ** 0.7, ease);
    this.wind.level(heard * wind.volume * clamp((this.sky.wind ?? 0) / wind.at) ** 1.3, ease);
  }
}

const clamp = (v) => Math.min(1, Math.max(0, v));
