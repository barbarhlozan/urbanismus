// Tells the story written in story/story.txt (format in story/README.md).
// Every few seconds the rules are checked against the town (variables.js),
// in the order they are written; the first that holds, for a branch not
// told yet, is told: in bubbles over the building where it happens (`at`,
// `@place`), the narrator's lines in a caption (src/ui/bubbles.js). Each
// branch is told once.
// What has been told, the numbers the story `set` and the buildings it
// picked (house numbers by name) are kept with the town (world.story), so
// a reload carries on where it was. A picked name reads as its number in
// conditions and in {name}; send, ignite, put out and burn act on it
// (agents.send; fires: it burns a while as the town turns out, then it's a
// ruin unless put out – the town's own doing, not the player's: ⌘Z
// leaves it).
//
// Mistakes in the file are listed in the caption when it loads (and in the
// console), with their line.
//
// From the console (see src/dev/commands.js):
//   cmd.story.play('IntroDialogue')   tell a branch now
//   cmd.story.reset()                 forget what was told, start over
//   cmd.story.reload()                read the file again (after editing it)

import { parseStory, evaluate, fillIn, namesIn, normalName } from './script.js';
import { townVariables } from './variables.js';
import { UNLOCKS, loadUnlocks, resolveScheme, applyScheme } from './unlocks.js';
import { STRUCTURE_TYPES, isNumbered } from '../../structures/index.js';

// Can `pick` look for this (a normalName)? A type, a tag, or any building.
const PICKABLE = (what) => what === 'building' || what === 'buildings'
  || Object.values(STRUCTURE_TYPES).some((def) => [def.id, ...(def.tags ?? [])].some((n) => normalName(n) === what));

export class Storyteller {
  constructor({ world, agents, fires, trains, dialogue, chronicle, config }) {
    this.world = world;
    this.agents = agents;
    this.fires = fires;
    this.trains = trains;
    this.dialogue = dialogue;
    this.chronicle = chronicle;
    this.config = config.story;
    this.kinds = config.weather?.kinds ?? []; // (the weather a story may name)
    this.script = null;
    this.timer = 0;
    this.telling = false;
  }

  get state() {
    return this.world.story;
  }

  async load() {
    // what may be built (story/unlocks.txt): its mistakes are listed with the story's
    const unlockErrors = (await loadUnlocks(this.config.unlocks)).map((e) => `${this.config.unlocks} line ${e.line}: ${e.msg}`);
    let text = '';
    try {
      const res = await fetch(this.config.file, { cache: 'no-store' });
      if (res.ok) text = await res.text(); // (no story: nothing to tell)
    } catch {
      // no story
    }
    this.script = parseStory(text);
    // a town just begun: the hour and the weather unlocks.txt starts it in
    // (`hour 7`, `weather cloudy hold`)
    if (this.state.started == null) {
      const { hour, weather } = UNLOCKS.start ?? {};
      if (hour) this.onHour?.(hour.hour, hour.hold, { now: true });
      if (weather && this.kinds.includes(weather.weather)) this.onWeather?.(weather.weather, weather.hold);
    }
    this.state.started ??= Date.now();
    const problems = [...this.script.errors.map((e) => `${this.config.file} line ${e.line}: ${e.msg}`), ...unlockErrors];
    for (const b of this.script.branches.values()) {
      for (const s of b.steps) if (s.kind === 'scheme' && !resolveScheme(s.value)) problems.push(`${this.config.file} line ${s.line}: "${s.value}" is no colour scheme`);
      for (const s of b.steps) if (s.kind === 'weather' && !this.kinds.includes(s.weather)) problems.push(`${this.config.file} line ${s.line}: "${s.weather}" is no weather – ${this.kinds.join(', ')}`);
      for (const s of b.steps) if (s.kind === 'unlock' && !UNLOCKS.known(s.name)) problems.push(`${this.config.file} line ${s.line}: "${s.name}" is nothing that can be locked`);
    }
    // names a condition reads that are neither the town's nor set anywhere
    const known = this.variables();
    const set = new Set(this.script.picked);
    for (const b of this.script.branches.values()) for (const s of b.steps) if (s.kind === 'set') set.add(s.name);
    for (const b of this.script.branches.values()) {
      for (const s of b.steps) {
        if (s.kind !== 'pick') continue;
        if (s.which.what && !PICKABLE(s.which.what)) problems.push(`${this.config.file} line ${s.line}: "${s.which.what}" is nothing that can be built (a type or tag, or building)`);
      }
    }
    const conditions = [
      ...this.script.rules.map((r) => [r.expr, r.line]),
      ...[...this.script.branches.values()].flatMap((b) => b.steps.filter((s) => s.expr).map((s) => [s.expr, s.line])),
    ];
    for (const [expr, line] of conditions) {
      for (const v of namesIn(expr)) {
        if (!known.has(v.var) && !set.has(v.var)) problems.push(`${this.config.file} line ${line}: "${v.name}" is nothing the story knows (it counts as 0)`);
      }
    }
    if (problems.length) {
      console.warn(problems.join('\n'));
      // (nothing is told meanwhile: closing this would close it too)
      this.telling = true;
      this.dialogue.say(null, `The story has mistakes:\n${problems.join('\n')}`, { title: 'Story', instant: true }).then(() => {
        this.telling = false;
        this.dialogue.close();
      });
    }
  }

  reload() {
    return this.load();
  }

  // Forget the story, and what it opened (its unlocks, what the Build menu
  // marked new, the times kept): as it stood when the town began.
  reset() {
    Object.assign(this.state, { seen: [], vars: {}, places: {}, unlocks: [], times: [], started: Date.now() });
    delete this.state.offered;
    delete this.state.ended;
    delete this.state.day;
    UNLOCKS.changed();
    this.world.events.emit('story:changed');
  }

  // Straight to a branch, for a playtest: the story forgotten, then the
  // branches of the rules written before its own taken as told – what they
  // unlock, allow, pick and set done, nothing said – and that one told now.
  goto(name) {
    const key = normalName(name);
    if (!this.script?.branches.has(key) || this.telling) return false;
    this.reset();
    for (const r of this.script.rules) {
      if (r.branch === key) break;
      this.skim(r.branch);
    }
    this.play(key);
    return true;
  }

  // A few lines written as in a branch, told now without being in the
  // file (cmd.story.run): for trying a line, an `hour`, a `weather`.
  async run(text) {
    const tried = parseStory(`::Run::\n${text}\n::`);
    if (tried.errors.length) throw new Error(tried.errors.map((e) => e.msg).join('; '));
    if (!this.script || this.telling) return false;
    this.script.branches.set('run', tried.branches.get('run'));
    try {
      await this.play('run');
    } finally {
      this.script.branches.delete('run');
      this.state.seen = this.state.seen.filter((k) => k !== 'run');
    }
    return true;
  }

  skim(key) {
    const branch = this.script.branches.get(key);
    if (!branch || this.seen(key)) return;
    this.state.seen.push(key);
    const lookup = (k) => this.variables().get(k);
    for (const step of branch.steps) {
      if (step.kind === 'unlock') UNLOCKS.apply(step.unlock, step.name, step.cap);
      else if (step.kind === 'pick') this.state.places[step.name] = this.pick(step.name, step.which);
      else if (step.kind === 'set') this.state.vars[step.name] = evaluate(step.expr, lookup, (k) => this.seen(k), (ref) => !!this.standing(ref));
    }
  }

  // When each branch began, its dots were clicked and it ended, in seconds
  // from the story's start (world.story.times, cmd.story.times()): how long
  // a playtest took, and where it stood.
  mark(what, branch) {
    if (branch === 'run') return; // (lines only tried)
    const s = this.state;
    s.started ??= Date.now();
    (s.times ??= []).push({ what, branch, at: Math.round((Date.now() - s.started) / 100) / 10 });
  }

  // The town's numbers, then what the story set (the town's win: a story
  // can't change how many houses there are), then the places it picked.
  variables() {
    const v = townVariables(this.world, { agents: this.agents, trains: this.trains, photos: this.state.vars.photos_taken ?? 0 });
    for (const [k, n] of Object.entries(this.state.vars)) if (!v.has(k)) v.set(k, n);
    // a name picked means that building's number, even one the town counts
    // by (pick farm = …: `farm` is no longer how many farms there are)
    for (const [k, n] of Object.entries(this.state.places)) v.set(k, n);
    return v;
  }

  // ----- buildings -----

  // The house number a place in the story means (placeRef in script.js):
  // a number as it is, a name what was picked for it (0: nothing).
  numberOf(ref) {
    return ref.no ?? this.state.places[ref.name] ?? 0;
  }

  // The building standing there, not burnt, or null.
  standing(ref) {
    const s = this.world.structureByNo(this.numberOf(ref));
    return s && !s.ruin ? s : null;
  }

  // `pick`: the house number of a building chosen by `which` (0 when
  // there's none). Only those standing; one picked under another name is
  // passed over while there are others, so two picks are two buildings.
  pick(name, which) {
    if (which.no != null) return which.no;
    const all = (which.what === 'building' || which.what === 'buildings')
      ? (def) => isNumbered(def)
      : (def) => [def.id, ...(def.tags ?? [])].some((n) => normalName(n) === which.what);
    const taken = new Set(Object.entries(this.state.places).filter(([k]) => k !== name).map(([, n]) => n));
    let list = [...this.world.structures.values()].filter((s) => s.no != null && !s.ruin && all(STRUCTURE_TYPES[s.type]));
    if (list.some((s) => !taken.has(s.no))) list = list.filter((s) => !taken.has(s.no));
    if (!list.length) return 0;
    if (which.how === 'oldest') return Math.min(...list.map((s) => s.no));
    if (which.how === 'newest') return Math.max(...list.map((s) => s.no));
    if (which.how === 'nearest') {
      const from = this.world.structureByNo(this.numberOf(which.to));
      if (!from) return 0;
      const [fx, fy] = this.world.centerOf(from);
      const far = (s) => { const [x, y] = this.world.centerOf(s); return Math.hypot(x - fx, y - fy); };
      list = list.filter((s) => s !== from);
      return list.length ? list.reduce((a, b) => (far(b) < far(a) ? b : a)).no : 0;
    }
    return list[Math.floor(Math.random() * list.length)].no;
  }

  seen(key) {
    return this.state.seen.includes(key);
  }

  // dt: real seconds.
  update(dt) {
    if (!this.script || this.telling || this.busy?.()) return; // (busy: kecy being told, main.js)
    this.timer += dt;
    if (this.timer < this.config.check) return;
    this.timer = 0;
    const v = this.variables();
    const lookup = (k) => v.get(k);
    const seen = (k) => this.seen(k);
    const exists = (ref) => !!this.standing(ref);
    const rule = this.script.rules.find((r) => !this.seen(r.branch) && evaluate(r.expr, lookup, seen, exists));
    if (!rule) return;
    this.begins?.(); // (main.js: a tool in hand is put down)
    this.play(rule.branch);
  }

  // Tell a branch (and those it leads on to), then close the window.
  async play(name) {
    const key = normalName(name);
    if (!this.script?.branches.has(key) || this.telling) return;
    this.telling = true;
    this.mark('begins', key);
    this.scene = null; // (where the lines are said: `at`)
    this.crowd = false;
    this.looked = null; // (the house the view last went to)
    try {
      await this.tell(key);
    } catch (err) {
      console.error('Story failed:', err);
    } finally {
      this.telling = false;
      this.mark('ends', key);
      if (this.looked) this.over?.(); // (main.js: the view steps back)
      this.dialogue.close();
    }
  }

  async tell(key) {
    const { branches } = this.script;
    let branch = branches.get(key), i = 0, quiet = 0;
    const enter = (k) => {
      branch = branches.get(k);
      i = 0;
      if (!this.seen(k)) this.state.seen.push(k);
      this.world.events.emit('story:changed');
    };
    enter(key);
    while (branch && i < branch.steps.length) {
      const step = branch.steps[i++];
      // a branch that only jumps and sets, round and round, would hang the game
      if (++quiet > 500) throw new Error(`branch ${branch.name} goes round in circles`);
      const v = this.variables();
      const lookup = (k) => v.get(k);
      const seen = (k) => this.seen(k);
      const exists = (ref) => !!this.standing(ref);
      const fill = (t) => fillIn(t, lookup, this.world.name);
      switch (step.kind) {
        case 'say': {
          // the narrator, and narration, in the caption; the others over
          // the building where it's said (none standing: the caption too)
          const narrator = !step.speaker || this.script.narrators?.has(normalName(step.speaker));
          const place = step.place ?? this.scene;
          const at = narrator || !place ? null : this.standing(place);
          // a new place: the view glides over to it before the line (main.js)
          if (at && at !== this.looked) await this.look?.(at);
          this.looked = at ?? this.looked;
          await this.dialogue.say(step.speaker, fill(step.text), { at, crowd: this.crowd && !!at });
          quiet = 0;
          break;
        }
        case 'at':
          this.scene = step.place;
          break;
        case 'dots': {
          // (main.js: kecy.waitAt; with nothing standing there, on at once)
          const s = this.standing(step.place ?? this.scene ?? {});
          if (s && this.waitAt) {
            await this.waitAt(s);
            this.mark('clicked', branch.name ? normalName(branch.name) : key);
          }
          quiet = 0;
          break;
        }
        case 'crowd':
          this.crowd = step.on;
          break;
        case 'choice': {
          const pick = await this.dialogue.choose(step.options.map((o) => fill(o.text)));
          quiet = 0;
          enter(step.options[pick].to);
          break;
        }
        case 'jump':
          if (!step.expr || evaluate(step.expr, lookup, seen, exists)) enter(step.to);
          break;
        case 'pick':
          this.state.places[step.name] = this.pick(step.name, step.which);
          this.world.events.emit('story:changed');
          break;
        case 'send': {
          const dest = this.standing(step.to);
          const homes = step.from.map((r) => this.standing(r)).filter(Boolean);
          if (dest && homes.length) this.agents?.send(homes, dest);
          break;
        }
        case 'burn': {
          const s = this.standing(step.place);
          if (s) this.world.history.aside(() => (this.fires ? this.fires.burnDown(s) : this.world.burnStructure(s.id)));
          break;
        }
        case 'decay': {
          // let go (or mended): the town's doing, not a step ⌘Z takes back
          const s = this.standing(step.place);
          if (s) this.world.history.aside(() => this.world.setDecay(s.id, step.level));
          break;
        }
        case 'ignite': {
          const s = this.standing(step.place);
          if (s && !s.burning) this.world.history.aside(() => this.fires?.ignite(s, step.minutes === null ? null : step.minutes * 60));
          break;
        }
        case 'putOut': {
          const s = this.standing(step.place);
          if (s?.burning) this.world.history.aside(() => (this.fires ? this.fires.putOut(s) : this.world.extinguishStructure(s.id)));
          break;
        }
        case 'radio':
          if (step.off) this.onRadio?.('off');
          else this.onRadio?.('radio', step.place ? this.standing(step.place) : null); // (main.js: audio/radio.js)
          break;
        case 'announce':
          this.onRadio?.('announce');
          break;
        case 'set':
          if (v.has(step.name) && !(step.name in this.state.vars)) console.warn(`${this.config.file} line ${step.line}: ${step.name} is one of the town's numbers, the story can't change it`);
          this.state.vars[step.name] = evaluate(step.expr, lookup, seen, exists);
          this.world.events.emit('story:changed');
          break;
        case 'hour':
          this.onHour?.(step.hour, step.hold); // (main.js: the day turned on to it)
          break;
        case 'weather':
          this.onWeather?.(step.weather, step.hold);
          break;
        case 'scheme':
          applyScheme(step.value);
          this.onScheme?.();
          break;
        case 'unlock':
          UNLOCKS.apply(step.unlock, step.name, step.cap);
          break;
        case 'end':
          this.state.ended = fill(step.text); // (kept: the sheet again after a reload)
          this.onEnd?.(this.state.ended); // (main.js: the closing sheet)
          break;
        case 'chronicle':
          this.chronicle?.write(fill(step.text), 'story');
          break;
      }
    }
  }
}
