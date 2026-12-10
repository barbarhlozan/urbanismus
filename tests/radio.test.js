// The village loudspeakers (audio/radio.js): nothing announced without one
// standing; every day at noon with one, after the bells.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Radio } from '../src/audio/radio.js';

// a radio whose song is loaded and whose playing is only written down
function radio() {
  const ctx = { currentTime: 0, decodeAudioData: async () => null };
  const warn = console.warn;
  console.warn = () => {}; // (no song file to fetch here)
  const r = new Radio(ctx, null);
  setTimeout(() => { console.warn = warn; }, 50);
  r.buffer = { duration: 60 };
  r.played = [];
  r.play = (kind) => {
    r.played.push(kind);
    r.now = { kind, until: Infinity };
  };
  r.follow = () => {};
  Object.defineProperty(r, 'playing', { get: () => !!r.now });
  return r;
}

const pole = { id: 1, type: 'loudspeaker' };

test('nothing is announced without a loudspeaker standing', () => {
  const r = radio();
  assert.equal(r.announce([]), false);
  r.frame(11.95, () => null, () => null, true, () => []);
  r.frame(12.02, () => null, () => null, true, () => []);
  assert.deepEqual(r.played, []);
  assert.equal(r.announce([pole]), true);
});

test('at noon the loudspeakers play, once the bells have rung', () => {
  const r = radio();
  let bells = true;
  const speakers = () => [pole];
  r.frame(11.95, () => null, () => null, true, speakers, () => bells);
  r.frame(12.02, () => null, () => null, true, speakers, () => bells);
  assert.deepEqual(r.played, [], 'not over the bells');
  bells = false;
  r.frame(12.3, () => null, () => null, true, speakers, () => bells);
  assert.deepEqual(r.played, ['announce']);
  r.now = null;
  r.frame(12.5, () => null, () => null, true, speakers, () => bells);
  assert.deepEqual(r.played, ['announce'], 'once a day');
});
