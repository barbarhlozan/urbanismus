// Hints for a first game: shown only while the story
// asks for them (`set tutorials = true` in its script – the showcase's does),
// each once a town (world.story.tips, kept with it).
//
//   new     the dot on what was just unlocked is drawn bigger, till the
//           first building is picked up (.tips-new, styles.css)
//   turn    a building in hand for the first time: a bubble at the dock's
//           options saying their keys – Tab or the wheel turns it, Space
//           draws another look – till one is tried or it's built
//   clock   the story's clock, the first time it shows: its time beside it
//           for a while, as when it's pointed at
//   photo   the camera opened (the showcase's end): a bubble at it saying
//           to draw the village, till it's picked up, as the game's last
//           step would otherwise go unseen
//
// Both bubbles are the hints' own (ui/hint.js pointOut), one at a time:
// a card of drawings over the dock read as a second dock.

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

  // Each frame (cheap: a few flags and, while a bubble is out, one box).
  frame() {
    const on = this.on();
    this.root.classList.toggle('tips-new', on && !this.seen('new'));
    this.clockFrame(on);
    // (the camera's comes at the end, when nothing is in hand)
    const [at, text, side] = this.photoTip(on) ?? this.turnTip(on) ?? [];
    pointOut(at, text, side);
  }

  photoTip(on) {
    const camera = this.root.querySelector('.hud-photo');
    const show = on && !this.seen('photo') && UNLOCKS.allowsControl('photo') && !this.story.telling
      && this.tools.active?.id !== 'photo' && !document.body.classList.contains('print-open');
    return show && camera ? [camera, t('tip.photo')] : null;
  }

  turnTip(on) {
    const opts = this.root.querySelector('.bm-opts');
    const show = on && !this.seen('turn') && !!this.tools.active?.def && !!opts?.getBoundingClientRect().width;
    this.turning = show;
    if (!show) return null;
    const icons = this.tools.actions().map((a) => a.icon);
    const said = [icons.includes('rotate') && t('tip.turn'), icons.includes('another-look') && t('tip.look')].filter(Boolean);
    return said.length ? [opts, said.join(', '), 'above'] : null; // (beside, it'd hide the building's name)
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

