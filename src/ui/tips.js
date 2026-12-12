// Hints for a first game, drawn rather than said: shown only while the story
// asks for them (`set tutorials = true` in its script – the showcase's does),
// each once a town (world.story.tips, kept with it).
//
//   new     the dot on what was just unlocked is drawn bigger, till the
//           first building is picked up (.tips-new, styles.css)
//   turn    a building in hand for the first time: over the dock, its
//           options drawn large with their keys – Tab or the wheel turns it,
//           Space draws another look – till one is tried or it's built
//   clock   the story's clock, the first time it shows: its time beside it
//           for a while, as when it's pointed at
//   photo   the camera opened (the showcase's end): a bubble at it saying
//           to draw the village, till it's picked up – the one tip in words,
//           as the game's last step would otherwise go unseen
//
// Everything here is the game's own drawings (the dock's option icons), so
// it reads in either language.

import { option } from './buildMenu.js';
import { reveal } from './motion.js';
import { sketchFrame, HANDS } from './sketchFrame.js';
import { pointOut } from './hint.js';
import { UNLOCKS } from '../story/unlocks.js';
import { t } from '../core/text.js';

const CLOCK_SHOWN = 8000; // ms the clock's time stays out

export class Tips {
  constructor(root, { world, story, tools }) {
    this.world = world;
    this.story = story;
    this.tools = tools;
    this.root = root;

    this.card = document.createElement('div');
    this.card.className = 'tip-card hidden';
    this.card.setAttribute('role', 'note');
    root.appendChild(this.card);
    sketchFrame(this.card, HANDS.loose);

    // what counts as trying the options: their keys or a click on one (not
    // the wheel: it zooms the map as often as it turns a building)
    const tried = () => { if (this.turning) this.done('turn'); };
    addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key === ' ') tried(); }, true);
    root.addEventListener('click', (e) => { if (e.target.closest('.bm-opts button')) tried(); }, true);
    world.events.on('structure:added', () => { if (this.turning) this.done('turn'); });
    tools.onChange((tool) => {
      if (tool?.def && this.on()) this.done('new');
      if (tool?.id === 'photo' && this.on() && UNLOCKS.allowsControl('photo')) this.done('photo');
    });
  }

  on() {
    return !!this.story.state?.vars?.tutorials;
  }

  seen(tip) {
    return (this.world.story.tips ?? []).includes(tip);
  }

  done(tip) {
    if (this.seen(tip)) return;
    (this.world.story.tips ??= []).push(tip);
  }

  // Each frame (cheap: a few flags and, while the card is out, one box).
  frame() {
    const on = this.on();
    this.root.classList.toggle('tips-new', on && !this.seen('new'));
    this.turnFrame(on);
    this.clockFrame(on);
    this.photoFrame(on);
  }

  photoFrame(on) {
    const camera = this.root.querySelector('.hud-photo');
    const show = on && !this.seen('photo') && UNLOCKS.allowsControl('photo') && !this.story.telling
      && this.tools.active?.id !== 'photo' && !document.body.classList.contains('print-open');
    pointOut(show ? camera : null, t('tip.photo'));
  }

  turnFrame(on) {
    const tool = this.tools.active;
    const opts = this.root.querySelector('.bm-opts');
    const box = opts?.getBoundingClientRect();
    const show = on && !this.seen('turn') && !!tool?.def && !!box?.width;
    this.turning = show;
    if (show) {
      const acts = this.tools.actions().filter((a) => a.icon === 'rotate' || a.icon === 'another-look');
      const key = acts.map((a) => a.icon).join();
      if (key !== this.cardKey) {
        this.cardKey = key;
        // ↻ Tab (or the wheel) · ▦ Space – pictures and keys, no sentences
        this.card.innerHTML = acts.map((a) => `<span class="tip-pair">${option(a.icon) ?? ''}<span class="tip-key">${a.key}</span>${a.icon === 'rotate' ? `<span class="tip-or">/</span>${WHEEL}` : ''}</span>`).join('');
      }
      if (!acts.length) return reveal(this.card, false);
      const w = this.card.offsetWidth || 200;
      const x = Math.min(innerWidth - w - 8, Math.max(8, box.left + box.width / 2 - w / 2));
      this.card.style.transform = `translate(${x.toFixed(0)}px, ${(box.top - (this.card.offsetHeight || 40) - 14).toFixed(0)}px)`;
    }
    reveal(this.card, show);
  }

  clockFrame(on) {
    const clock = this.root.querySelector('.story-clock');
    if (!clock) return;
    const visible = !clock.classList.contains('hidden');
    if (on && visible && !this.seen('clock') && !this.clockSince) {
      this.clockSince = performance.now();
      this.done('clock');
    }
    const out = this.clockSince && performance.now() - this.clockSince < CLOCK_SHOWN;
    clock.classList.toggle('tip-time', !!out);
  }
}

// the mouse with its wheel (turns a building placed freely, tools/build.js)
const WHEEL = '<svg class="icon opt-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 C11 1.8 12.4 3.8 12.4 6.8 V9.6 C12.4 12.6 10.6 14.3 8 14.3 C5.4 14.3 3.6 12.6 3.6 9.6 V6.8 C3.6 3.8 5 1.8 8 1.8 Z M8 4 V6.6"/></svg>';
