// The voices (audio/voice.js): a line's syllables and breaths, who speaks
// in which voice, and a recording cut into syllables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { phrasing, parseVoices, voiceFor, syllables, VOICES } from '../src/audio/voice.js';

test('a line is counted in syllables, its sentences end rising or falling', () => {
  const p = phrasing('Dobrý den, pane. Kde je škola? Vlk prchl!');
  assert.deepEqual(p.map((g) => g.n), [3, 2, 4, 2]);
  assert.deepEqual(p.map((g) => g.end), ['', '.', '?', '.']);
  assert.ok(p[0].pause < p[1].pause);
});

test('voices.txt gives each speaker a kind, higher or lower', () => {
  const { voices, errors } = parseVoices('# who\nMirek: kid\nWenzlová: old -2\nNobody: robot\n');
  assert.equal(errors.length, 1);
  assert.equal(voiceFor(voices, 'MIREK').pitch, VOICES.kid.pitch);
  assert.equal(voiceFor(voices, 'Wenzlova').pitch, VOICES.old.pitch - 2);
  const stranger = voiceFor(voices, 'Pan Novák');
  assert.equal(stranger.speed, VOICES.regular.speed);
  assert.ok(Math.abs(stranger.pitch - VOICES.regular.pitch) <= 1.5);
  assert.equal(voiceFor(voices, 'Pan Novák').pitch, stranger.pitch);
});

test('a recording is cut into syllables between its silences', () => {
  // three bursts of a tone, 0.6 s each, with silence between
  const sr = 8000, x = new Float32Array(sr * 3);
  for (const start of [0.2, 1.1, 2.0]) for (let i = 0; i < sr * 0.6; i++) x[Math.floor(start * sr) + i] = Math.sin(i / 3) * (0.5 + 0.4 * Math.sin(i / 400));
  const cuts = syllables({ getChannelData: () => x, sampleRate: sr, duration: 3 });
  assert.ok(cuts.length >= 3);
  for (const c of cuts) {
    assert.ok(c.to > c.from);
    assert.ok(c.gain >= 1);
  }
  assert.ok(readFileSync(new URL('../story/voices.txt', import.meta.url), 'utf8').includes('kid'));
});
