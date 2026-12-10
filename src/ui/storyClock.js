// The clock beside the town's name, in a story told by the clock (rules
// `at 10:00`, storyteller.js): a face drawn in the pen, its hands at the
// hour, four strokes for 12, 3, 6 and 9 – no figures: the story goes by
// the hour, not the minute, and the hour is written beside it for
// whoever points at it (7:42). When the next scene's hour
// is still to come and what it needs is built, the clock can be clicked to
// turn it on to that hour (Přetočit na 10:00) – for a player who has done
// what they wanted to meanwhile. While a scene waits for a building the
// clock stands still at its hour (the Build menu beats on what's wanted).
//
//   new StoryClock(root, { story, hours })   hours(): the hour now, 0–24

import { sketchEllipse, sketchLine } from '../render/sketch.js';
import { t } from '../core/text.js';

const time = (h) => `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

export class StoryClock {
  constructor(root, { story, hours }) {
    this.story = story;
    this.hours = hours;
    const face = sketchEllipse(8, 8, 6.6, 6.5, 11, { turns: 1.08, lump: 0.05 });
    const ticks = [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
      return `M${(8 + c * 5.4).toFixed(2)} ${(8 + s * 5.4).toFixed(2)}L${(8 + c * 4.4).toFixed(2)} ${(8 + s * 4.4).toFixed(2)}`;
    }).join('');
    root.querySelector('.hud .name-label').insertAdjacentHTML('afterend', `
      <button class="close story-clock hidden">
        <svg class="icon stat-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="${face}"/><path class="ticks" d="${ticks}"/><path class="hands"/></svg><span class="clock-time"></span>
      </button>`);
    this.el = root.querySelector('.hud .story-clock');
    this.hands = this.el.querySelector('.hands');
    this.timeEl = this.el.querySelector('.clock-time');
    // (never `disabled`: a disabled button isn't pointed at, and the time
    // has to show when it can't be wound on as well)
    this.el.addEventListener('click', () => { if (this.wind && story.windOn()) this.draw(); });
    setInterval(() => this.draw(), 500);
  }

  draw() {
    const timed = !!this.story.script?.rules.some((r) => r.at != null);
    this.el.classList.toggle('hidden', !timed);
    if (!timed) return;
    const h = this.hours(), m = Math.floor((h % 1) * 60);
    const key = `${Math.floor(h)}:${m}`;
    if (key !== this.key) {
      this.key = key;
      const hand = (turn, r, seed) => {
        const a = turn * Math.PI * 2 - Math.PI / 2;
        return sketchLine([8, 8], [8 + Math.cos(a) * r, 8 + Math.sin(a) * r], seed, { bow: 0.3 });
      };
      this.hands.setAttribute('d', hand((h % 12) / 12, 3.2, 3) + hand(m / 60, 4.8, 5));
    }
    const n = this.story.next, stopped = !!this.story.state?.stopped;
    const wind = !stopped && !this.story.telling && n?.ready && n.at != null && this.story.state.due !== n.branch;
    this.el.classList.toggle('stopped', stopped);
    this.wind = wind;
    this.el.setAttribute('aria-disabled', String(!wind));
    const title = stopped ? t('clock.stopped', { time: time(h) }) : wind ? t('clock.wind', { time: time(n.at) }) : time(h);
    if (this.el.getAttribute('aria-label') !== title) this.el.setAttribute('aria-label', title);
    // why it stands still in a hint bubble (ui/hint.js); the time, or where
    // it would wind on to, written beside it while pointed at
    if (stopped) this.el.dataset.hint = title;
    else delete this.el.dataset.hint;
    const shown = wind ? title : time(h);
    if (this.timeEl.textContent !== shown) this.timeEl.textContent = shown;
  }
}
