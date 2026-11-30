// A voice for whoever is talking: no words, a murmur of syllables cut from
// one recording of someone speaking, a random one after another for as long
// as the line is being said. Each speaker has a voice of their own: how
// high (pitch, semitones), how fast, how much it wanders up and down.
// A line's syllables are counted from its vowels; a comma is a short
// breath, a full stop a longer one; a question rises at its end, anything
// else falls.
//
// Who speaks in which voice is in story/voices.txt (parseVoices); the
// knobs are tried out in labs/voice-lab.html.

import { normalName } from '../story/script.js';

// Where the recording's syllables are: between its silences, each voiced
// stretch cut at the quietest moment (10 ms windows, smoothed) between
// `least` and `most` s after the last cut – speech hardly falls quiet
// between syllables, but it always dips. { from, to, gain } in s, gain to
// make them as loud as each other.
export function syllables(buffer, { floor = 0.11, least = 0.36, most = 0.71 } = {}) {
  const x = buffer.getChannelData(0), sr = buffer.sampleRate;
  const hop = Math.round(sr * 0.01);
  const env = [];
  for (let i = 0; i + hop <= x.length; i += hop) {
    let s = 0;
    for (let j = 0; j < hop; j++) s += x[i + j] * x[i + j];
    env.push(Math.sqrt(s / hop));
  }
  // smoothed over 30 ms, so a syllable's own wobble isn't a dip
  const sm = env.map((_, i) => (env[i - 1] ?? env[i]) * 0.25 + env[i] * 0.5 + (env[i + 1] ?? env[i]) * 0.25);
  const quiet = Math.max(...sm) * floor;
  const runs = [];
  let a = -1;
  sm.forEach((v, i) => {
    if (v > quiet && a < 0) a = i;
    else if (v <= quiet && a >= 0) { runs.push([a, i]); a = -1; }
  });
  if (a >= 0) runs.push([a, sm.length]);
  const lo = Math.round(least / 0.01), hi = Math.round(most / 0.01);
  const out = [];
  for (const [ra, rb] of runs) {
    if (rb - ra < lo) continue; // (a click, a breath)
    let start = ra;
    while (rb - start > hi) {
      let cut = start + lo;
      for (let i = cut; i <= Math.min(rb - lo, start + hi); i++) if (sm[i] < sm[cut]) cut = i;
      out.push([start, cut]);
      start = cut;
    }
    out.push([start, rb]);
  }
  const peaks = out.map(([p, q]) => Math.max(...sm.slice(p, q)));
  const loud = Math.max(...peaks);
  return out.map(([p, q], k) => ({ from: p * 0.01, to: Math.min(buffer.duration, q * 0.01 + 0.015), gain: Math.min(3, loud / peaks[k]) }));
}

// How many syllables a line has and where its breaths are: [{ n, pause, end }]
// a group of syllables between punctuation; `end` '?' or '.' at a sentence's end.
export function phrasing(text) {
  const parts = String(text).split(/([,;:–—]|[.!?…]+)/);
  const out = [];
  for (let i = 0; i < parts.length; i += 2) {
    const words = parts[i] ?? '', mark = parts[i + 1] ?? '';
    // vowels (and Czech syllabic r, l between consonants) make a syllable
    const n = (words.toLowerCase().match(/[aáeéěiíoóuúůyý]+|(?<=[^aáeéěiíoóuúůyý\s])[rl](?=[^aáeéěiíoóuúůyý\s])/g) ?? []).length;
    if (!n) continue;
    const end = /\?/.test(mark) ? '?' : /[.!…]/.test(mark) ? '.' : '';
    out.push({ n, pause: end ? 0.35 : mark ? 0.18 : 0, end });
  }
  return out;
}

// The kinds of voice a speaker may have.
export const VOICES = {
  // pitch: semitones up (+) or down (−); speed: syllables a second;
  // wander: semitones each syllable may stray; tone: Hz the top is cut at
  deep: { pitch: -3, speed: 5, wander: 1.2, tone: 3500 }, // a big man, the innkeeper
  old: { pitch: 7.5, speed: 6.3, wander: 3.2, tone: 5400 }, // a grandmother
  regular: { pitch: 0, speed: 8, wander: 1, tone: 5000 }, // a man, the mayor
  woman: { pitch: 9.5, speed: 8, wander: 2, tone: 8000 }, // the teacher
  kid: { pitch: 14.5, speed: 6, wander: 4.5, tone: 9000 },
};

// story/voices.txt: a line a speaker, `Name: kind` or `Name: kind +2` (that
// many semitones higher, or lower with −); '#' a comment. Map of the
// speaker's normalName -> { kind, shift }, and the lines it couldn't read.
export function parseVoices(text) {
  const voices = new Map(), errors = [];
  String(text).split(/\r?\n/).forEach((raw, k) => {
    const t = raw.trim();
    if (!t || t.startsWith('#')) return;
    const m = /^(.+?)\s*:\s*([a-z]+)(?:\s+([+\-−]?\d+(?:[.,]\d+)?))?\s*$/i.exec(t);
    if (!m || !VOICES[m[2].toLowerCase()]) {
      errors.push({ line: k + 1, msg: `"${t}" – lines here are "Name: kind" or "Name: kind +2", kinds ${Object.keys(VOICES).join(', ')}` });
      return;
    }
    voices.set(normalName(m[1]), { kind: m[2].toLowerCase(), shift: Number((m[3] ?? '0').replace('−', '-').replace(',', '.')) });
  });
  return { voices, errors };
}

// The voice `name` speaks in: theirs from story/voices.txt, or else a
// regular one; either a little higher or lower by the name, so no two
// people sound quite alike.
export function voiceFor(voices, name) {
  const key = normalName(name ?? '');
  const own = voices?.get(key);
  const v = VOICES[own?.kind] ?? VOICES.regular;
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const nudge = own ? 0 : ((h % 7) - 3) * 0.5;
  return { ...v, pitch: v.pitch + (own?.shift ?? 0) + nudge };
}

// How everyone speaks (the same for all voices): `shift` semitones added to
// every voice; `hold` how long a piece plays, in a syllable's time (over 1:
// it runs on under the next); `fade` s in and out of each piece; how far a
// sentence's end rises (a question) or falls (semitones); how long the
// breaths at commas and full stops are (times their usual).
export const SPEECH = { shift: 0, hold: 0.7, fade: 0.03, rise: 3.5, fall: 1.2, breath: 0.55 };

const between = (a, b) => a + Math.random() * (b - a);

export class Voice {
  constructor(ctx, out, buffer, cuts = syllables(buffer), speech = SPEECH) {
    this.ctx = ctx;
    this.out = out;
    this.buffer = buffer;
    this.cuts = cuts;
    this.speech = speech;
    this.last = -1;
    this.playing = [];
  }

  // Say `text` in the voice `v` (VOICES, or one of its own), from ctx time
  // `at`; how long it takes (s). `volume`: 0 …
  say(text, v, { at = this.ctx.currentTime, volume = 1 } = {}) {
    const sp = this.speech;
    let t = at;
    for (const { n, pause, end } of phrasing(text)) {
      for (let k = 0; k < n; k++) {
        // the last two syllables of a sentence rise (a question) or fall
        const tail = end && k >= n - 2 ? (k - (n - 3)) / 2 : 0;
        const bend = end === '?' ? sp.rise * tail : end ? -sp.fall * tail : 0;
        const semis = v.pitch + sp.shift + bend + between(-v.wander, v.wander);
        const step = between(0.85, 1.15) / v.speed;
        this.syllable(t, semis, step * sp.hold, v.tone, volume);
        t += step;
      }
      t += pause * sp.breath * between(0.8, 1.2) * 6 / v.speed;
    }
    return t - at;
  }

  // One piece at `at`, `semis` up or down, played for `length` s at most
  // (a shorter piece: all of it).
  syllable(at, semis, length, tone, volume) {
    const ctx = this.ctx;
    let i = Math.floor(Math.random() * this.cuts.length);
    if (i === this.last && this.cuts.length > 1) i = (i + 1) % this.cuts.length;
    this.last = i;
    const c = this.cuts[i];
    const rate = 2 ** (semis / 12);
    const span = Math.min((c.to - c.from) / rate, length);
    const fade = Math.min(this.speech.fade, span / 3);
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = rate;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = tone;
    const g = ctx.createGain();
    const level = volume * c.gain * between(0.75, 1);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + fade);
    g.gain.setValueAtTime(level, at + span - fade);
    g.gain.linearRampToValueAtTime(0, at + span);
    src.connect(lp).connect(g).connect(this.out);
    src.start(at, c.from, span * rate);
    this.playing.push(src);
    src.onended = () => { this.playing = this.playing.filter((s) => s !== src); };
  }

  // Stop talking (the line was skipped).
  hush() {
    for (const s of this.playing) s.stop();
    this.playing = [];
  }
}
