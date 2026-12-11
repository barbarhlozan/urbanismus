// Tells the story written in story/story.txt (format in story/README.md).
// Every few seconds the rules are checked against the town (variables.js),
// in the order they are written; the first that holds, for a branch not
// told yet, is told: in bubbles over the building where it happens (`at`,
// `@place`), the narrator's lines in a caption (src/ui/bubbles.js). Each
// branch is told once.
// What has been told, the numbers the story `set` and the buildings it
// picked (house numbers by name) are kept with the town (world.story), so
// a reload carries on where it was. A spot (`spot`, a place out on the
// map) is kept the same way, as where it is (world.story.spots); a scene
// `at` one has its speakers walk up together from the village's side and
// stand there (agents.actors), and when it's over they're gone
// (config.story.walk); the village's own (`home`) walk from where they were
// last seen (or their door), to a spot or to stand at the building a scene
// is at. A picked name reads as its number in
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
import { STRUCTURE_TYPES, REVIEWED, isNumbered } from '../../structures/index.js';
import { fieldsOf } from '../sim/fields.js';
import { pathsToWater, laneEnds } from './variables.js';
import { language } from '../core/text.js';

// The people of a scene out on the map stand this far (grid units) from
// its middle, round it, facing in – a ring the wider the more of them.
const RING = { one: 0, least: 0.22, each: 0.05 };
// Can `pick` look for this (a normalName)? A type, a tag, or any building.
const PICKABLE = (what) => what === 'building' || what === 'buildings'
  || Object.values(STRUCTURE_TYPES).some((def) => [def.id, ...(def.tags ?? [])].some((n) => normalName(n) === what));

// The first home a town's story (world.story) still waits for a building
// of this type to be, or null (the Build menu's tile takes its label).
export function waitingHome(story, def) {
  if (!def) return null;
  const names = [def.id, ...(def.tags ?? [])].map(normalName);
  return story?.homes?.find((h) => h.no == null && names.includes(h.what)) ?? null;
}

// Did the clock, going from hour `from` to `to` (0–24, round the day),
// come to `at`? (A jump back, or of half a day or more, is no going on.)
export function passed(from, to, at) {
  const gone = (((to - from) % 24) + 24) % 24, ahead = (((at - from) % 24) + 24) % 24;
  return gone < 12 && ahead <= gone;
}

// what a telling broken off (breakOff) stops with, at its next step
const BROKEN = Symbol('broken off');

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
    this.told = 0; // (which telling is the current one: breakOff counts it on)
    // the homes the story waits for: each taken by the next of its kind built
    world.events.on('structure:added', (s) => this.housed(s));
    world.events.on('structure:removed', (s) => this.unhoused(s));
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
    // (how long its day is: every load, it isn't kept)
    if (UNLOCKS.start?.day) this.onDayLength?.(UNLOCKS.start.day);
    // a branch cut off by a reload (the game loaded again mid-talk): as if
    // never told, so it's told again from its start, with all it opens
    if (this.state.telling) {
      this.state.seen = this.state.seen.slice(0, this.state.telling.before);
      delete this.state.telling;
    }
    const problems = [...this.script.errors.map((e) => `${this.config.file} line ${e.line}: ${e.msg}`), ...unlockErrors];
    for (const b of this.script.branches.values()) {
      for (const s of b.steps) if (s.kind === 'scheme' && !resolveScheme(s.value)) problems.push(`${this.config.file} line ${s.line}: "${s.value}" is no colour scheme`);
      for (const s of b.steps) if (s.kind === 'weather' && !this.kinds.includes(s.weather)) problems.push(`${this.config.file} line ${s.line}: "${s.weather}" is no weather – ${this.kinds.join(', ')}`);
      for (const s of b.steps) if (s.kind === 'unlock' && !UNLOCKS.known(s.name)) problems.push(`${this.config.file} line ${s.line}: "${s.name}" is nothing that can be locked`);
      // opened, but none of it offered yet (structures/index.js REVIEWED): the story would wait for it for ever
      for (const s of b.steps) {
        const types = s.kind === 'unlock' && s.unlock ? UNLOCKS.typesNamed(s.name) : [];
        if (types.length && !types.some((id) => REVIEWED.has(id))) problems.push(`${this.config.file} line ${s.line}: "${s.name}" can't be built yet (not offered in the Build menu: REVIEWED in structures/index.js)`);
      }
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
      for (const s of b.steps) {
        if (s.kind === 'home' && !PICKABLE(s.what)) problems.push(`${this.config.file} line ${s.line}: "${s.what}" is nothing that can be built (a type or tag)`);
      }
      for (const s of b.steps) {
        if (s.kind === 'spot' && s.byType && !PICKABLE(s.byType)) problems.push(`${this.config.file} line ${s.line}: "${s.byType}" is nothing picked and nothing that can be built`);
      }
    }
    const conditions = [
      ...this.script.rules.map((r) => [r.expr, r.line]),
      ...this.script.rules.filter((r) => r.when).map((r) => [r.when, r.line]),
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
    Object.assign(this.state, { seen: [], vars: {}, places: {}, spots: {}, homes: [], unlocks: [], times: [], drunk: [], started: Date.now() });
    delete this.state.telling;
    delete this.state.due;
    if (this.state.stopped) this.onGo?.();
    delete this.state.stopped;
    delete this.state.offered;
    delete this.state.ended;
    delete this.state.endPhoto;
    delete this.state.day;
    UNLOCKS.changed();
    this.onSound?.('sound'); // (a silence lifted)
    this.world.events.emit('story:changed');
  }

  // Straight to a branch, for a playtest: the story forgotten, then the
  // branches of the rules written before its own taken as told – what they
  // unlock, allow, pick and set done, nothing said – and that one told now.
  // A branch being told is broken off first. Returns what it did, in words
  // (the console shows them).
  goto(name) {
    const key = normalName(name);
    if (!this.script) return 'no story loaded';
    if (!this.script.branches.has(key)) {
      return `no branch "${name}"; the branches: ${[...this.script.branches.values()].map((b) => b.name).join(', ')}`;
    }
    const was = this.state.telling?.branch;
    this.breakOff();
    this.reset();
    for (const r of this.script.rules) {
      if (r.branch === key) break;
      this.skim(r.branch);
    }
    this.play(key);
    return was ? `${was} broken off, ${key} told` : `${key} told`;
  }

  // The branch being told stopped where it is (goto): its bubbles and dots
  // go, and so do the people it brought out; what it was waiting for (a
  // click, a line read, a wait) is forgotten, and when it would have come
  // the telling goes no further.
  breakOff() {
    if (!this.telling) return;
    this.told++;
    this.unwait?.(); // (main.js: the dots over its house)
    this.dialogue.abandon();
    this.unstage();
    if (this.looked) this.over?.();
    this.looked = null;
    this.ahead = null;
    this.telling = false;
    delete this.state.telling;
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
      else if (step.kind === 'home') this.expect(step);
      else if (step.kind === 'spot') (this.state.spots ??= {})[step.name] = this.spotAt(step.what, step.near, step.byType, step.toPath);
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

  // ----- homes: who lives where (named on pointing, ui/annotations.js) -----

  // The homes, in the order the story named them: { name, what, who,
  // label, no } – `no` the house number once built, null while it waits.
  homes() {
    return this.state.homes ?? [];
  }

  waiting(def) {
    return waitingHome(this.state, def);
  }

  // `home`: the next one of its kind built is this one's – or the oldest
  // already standing that's nobody's yet (built before the story said so).
  expect({ name, what, who, label, decay }) {
    const homes = (this.state.homes ??= []);
    if (homes.some((h) => h.name === name)) return;
    const home = { name, what, who, label, no: null, ...(decay != null && { decay }) };
    homes.push(home);
    this.state.places[name] = 0;
    const taken = new Set(homes.map((h) => h.no));
    const free = [...this.world.structures.values()]
      .filter((s) => s.no != null && !s.ruin && !taken.has(s.no) && waitingHome({ homes: [home] }, STRUCTURE_TYPES[s.type]))
      .sort((a, b) => a.no - b.no)[0];
    if (free) this.housed(free);
    else this.world.events.emit('story:homes');
  }

  housed(s) {
    const home = s.no != null && this.waiting(STRUCTURE_TYPES[s.type]);
    if (!home) return;
    home.no = s.no;
    this.state.places[home.name] = s.no;
    // (`home … decay 3`: let go as it's built – the town's doing, not a step ⌘Z takes back)
    if (home.decay != null) this.world.history.aside(() => this.world.setDecay(s.id, home.decay));
    this.world.events.emit('story:homes', home);
  }

  // (erased, or taken back: the home waits again)
  unhoused(s) {
    const home = s.no != null && this.homes().find((h) => h.no === s.no);
    if (!home) return;
    home.no = null;
    this.state.places[home.name] = 0;
    this.world.events.emit('story:homes');
  }

  // ----- out on the map -----

  // (one the file names, or one made by lines only tried: cmd.story.run)
  isSpot(ref) {
    return !!ref?.name && (!!this.script?.spots?.has(ref.name) || Object.hasOwn(this.state.spots ?? {}, ref.name));
  }

  // `spot`: where a place out on the map is ([x, y], world units), or null:
  // beside the biggest field of that crop (any crop: field), or of
  // the one nearest `near`; for water, a bank – the dry dot by a pond (by
  // a river if there's none) nearest `near`, or the map's middle, out in
  // the open where there's one (the people standing there would be lost
  // among trees).
  // `by` a building: the open dot nearest it, outside it (none standing:
  // null); `byType`, the newest of that type or tag standing, numbered or not.
  // `toPath` (water near footpath): the bank where a footpath comes down to it.
  // A lane: where one ends, the end furthest from `near`.
  spotAt(what, near, byType, toPath = false) {
    const w = this.world;
    const newest = byType && [...w.structures.values()].filter((s) => !s.ruin && [STRUCTURE_TYPES[s.type]?.id, ...(STRUCTURE_TYPES[s.type]?.tags ?? [])].some((n) => normalName(n) === byType)).at(-1);
    const from = near ? this.standing(near) : newest ?? null;
    const path = toPath ? pathsToWater(w).at(-1) : null;
    const [fx, fy] = path ?? (from ? w.centerOf(from) : [w.grid.width / 2, w.grid.height / 2]);
    const far = ([x, y]) => (x - fx) ** 2 + (y - fy) ** 2;
    if (what === 'by') {
      if (!from) return null;
      const t = w.terrain, g = w.grid, taken = (n) => w.structureAt(n) || w.featureAt(n) || t.isWater(n);
      let best = null;
      for (let n = 0; n < g.size; n++) {
        if (taken(n)) continue;
        const p = g.xy(n);
        if (!best || far(p) < far(best) || far(p) === far(best) && !g.neighbors(n).some(taken)) best = p;
      }
      return best;
    }
    // the end of a lane, the one furthest from `near` (out in the fields)
    if (what === 'lane') {
      const ends = laneEnds(w);
      return ends.length ? ends.reduce((a, b) => (far(b) > far(a) ? b : a)) : null;
    }
    if (what === 'water') {
      const t = w.terrain, g = w.grid;
      const taken = (n) => w.structureAt(n) || w.featureAt(n);
      let best = null, rank = -1;
      for (let n = 0; n < g.size; n++) {
        if (t.isWater(n) || taken(n)) continue;
        const by = g.neighbors(n, false).filter((m) => t.isWater(m));
        if (!by.length) continue;
        const p = g.xy(n);
        const r = (by.some((m) => !t.isRiver(m)) ? 2 : 0) + (g.neighbors(n).some(taken) ? 0 : 1);
        if (r < rank || r === rank && far(p) >= far(best)) continue;
        best = p;
        rank = r;
      }
      return best;
    }
    const fields = w.crops ? fieldsOf(w).list.filter((f) => f.area >= 1 && (what === 'field' || f.crop === what)) : [];
    if (!fields.length) return null;
    const centres = (f) => f.cells.map((c) => w.cropCellCenter(c));
    const nearest = (pts, [x, y]) => pts.reduce((a, b) => ((b[0] - x) ** 2 + (b[1] - y) ** 2 < (a[0] - x) ** 2 + (a[1] - y) ** 2 ? b : a));
    const field = from
      ? fields.reduce((a, b) => (far(nearest(centres(b), [fx, fy])) < far(nearest(centres(a), [fx, fy])) ? b : a))
      : fields.reduce((a, b) => (b.area > a.area ? b : a));
    // at its edge, on the side towards `near` (or its middle's nearest),
    // on open ground just off it: out in it they'd be lost among the crop
    const pts = centres(field), mid = [0, 1].map((k) => pts.reduce((n, p) => n + p[k], 0) / pts.length);
    const edge = nearest(pts, from ? [fx, fy] : mid);
    const g = w.grid, t = w.terrain;
    const sown = (x, y) => { const c = w.cropCellAt(x, y); return c >= 0 && !!w.crops[c]; };
    let best = null, d = Infinity;
    for (let n = 0; n < g.size; n++) {
      const [x, y] = g.xy(n);
      if (Math.abs(x - edge[0]) > 3 || Math.abs(y - edge[1]) > 3) continue;
      if (t.isWater(n) || w.structureAt(n) || w.featureAt(n) || sown(x, y)) continue;
      const dd = (x - edge[0]) ** 2 + (y - edge[1]) ** 2;
      if (dd < d) [best, d] = [[x, y], dd];
    }
    return best ?? nearest(pts, mid);
  }

  // What the dots over a spot hang from, and the view looks at.
  // A building standing, or a spot's place [x, y]: where a thing out on
  // the map is (rooks, tracks, a car), or null.
  whereOf(ref) {
    const mark = this.isSpot(ref) ? this.spotMark(ref) : null;
    return mark ? [mark.x, mark.y] : this.standing(ref);
  }

  spotMark(ref) {
    const p = this.state.spots?.[ref.name];
    return p ? { id: `spot:${ref.name}`, actor: true, spot: true, x: p[0], y: p[1] } : null;
  }

  // The scene out on the map at `ref`: everyone who speaks there, from the
  // `at` on to the next (or the branch's end), walks up together from
  // along the way there (approach) and stands round it. Resolves when
  // they're there.
  stage(ref, steps) {
    const who = this.speakersAt(ref, steps);
    this.unstage(who); // (those coming already come on)
    const p = this.state.spots?.[ref.name];
    if (!p) return Promise.resolve();
    this.staged = { ref, at: p, ...this.approach(p) };
    const walkers = who.map((name, k) => this.actor(name, k, who.length, true));
    return this.arrived(walkers);
  }

  // Who speaks at `ref`, from here to the next `at` (the narrator not).
  speakersAt(ref, steps, who = [], been = new Set()) {
    const here = (s) => !s.place || s.place.name === ref.name;
    // (on into the branches it may go to – a choice's, a jump's – as the
    // scene goes on there till another `at`)
    const into = (to) => {
      const b = this.script?.branches.get(to);
      if (b && !been.has(to)) {
        been.add(to);
        this.speakersAt(ref, b.steps, who, been);
      }
    };
    for (const s of steps) {
      if (s.kind === 'at') break;
      if (s.kind === 'say' && s.speaker && !this.narrates(s.speaker) && here(s) && !who.includes(normalName(s.speaker))) who.push(normalName(s.speaker));
      if (s.kind === 'jump') into(s.to);
      if (s.kind === 'choice') for (const o of s.options) into(o.to);
    }
    return who;
  }

  // A scene at a building: those of its speakers who are the village's
  // own (`home`) walk over, from where they were last seen (or their door) – along the
  // paths where there are any, else across the grass – and stand in front
  // of it side by side; one who lives there just steps out. Resolves when
  // they're all there (the dots come then). The others (the priest in
  // his church) are inside, as before: their bubbles hang over the house.
  async gather(ref, steps) {
    const who = this.speakersAt(ref, steps).filter((name) => this.known(name));
    this.unstage(who); // (those coming already come on)
    const s = this.standing(ref);
    if (!s || !this.agents) return;
    if (!who.length) return;
    // someone coming from elsewhere: the view goes there first, to see them come
    if (who.some((name) => (this.out(name)?.near ?? this.homeOf(name)?.id) !== s.id) && s.id !== this.looked?.id) {
      await this.look?.(s);
      this.looked = s;
    }
    // (two or more turn to each other; one alone looks out from the door)
    const stands = this.standAt(s, who.length);
    this.staged = { ref, at: stands[0].mid, building: true };
    const walkers = who.map((name, k) => {
      const a = this.person(name);
      a.facing = stands[k].facing;
      this.goTo(a, stands[k].at, s);
      return a;
    });
    await this.arrived(walkers);
  }

  // ----- the story's people -----
  // Each one with a home (`home`) is someone on the map while the story
  // has them out: they come out of their door, walk where the scene is
  // (gather, stage, `go`), and when it's over walk home and go in. Where
  // each one is: agents.actors (`actor:jirina`), or at home.

  // Their home standing, or null (by the name the story gave it, or by
  // who it's for: `jirina` and Jiřina alike).
  homeOf(name) {
    const h = this.homes().find((h) => h.name === name || normalName(h.who) === name);
    const s = h?.no != null ? this.world.structureByNo(h.no) : null;
    return s && !s.ruin ? s : null;
  }

  // One of the story's people: out, with a home, or seen somewhere before.
  known(name) {
    return !!(this.out(name) || this.homeOf(name) || this.state.last?.[name]);
  }

  out(name) {
    const a = this.agents?.actors.get(`actor:${name}`);
    return a && !a.gone ? a : null;
  }

  // One of them: out on the map already, or coming from where they were
  // last seen (the scene before: so they come in along the way from
  // there, and one scene follows on from the other), or else out of
  // their door.
  person(name) {
    let a = this.out(name);
    if (a) {
      Object.assign(a, { landed: null, light: false, drunk: this.drunk(name) });
      return a;
    }
    const home = this.homeOf(name), last = this.state.last?.[name];
    if (!home && !last) return null;
    const [x, y] = last ?? this.frontOf(home).at;
    // (out of the door, they stand a moment before setting off)
    a = { id: `actor:${name}`, actor: true, own: true, x, y, state: 'actor', afoot: true, trip: { mode: 'walk' }, home: home?.id ?? null, near: last ? null : home.id, wait: 0.3 + Math.random() * 0.4, drunk: this.drunk(name), fresh: true };
    this.agents.actors.set(a.id, a);
    return a;
  }

  // Have they been drinking (`drunk bohous`, till `sober bohous`)?
  drunk(name) {
    return !!this.state.drunk?.includes(name);
  }

  // Where to stand in front of a building: { at, dir } – a little out from
  // its front (the side it faces: towards its road or path), dir the way
  // it looks.
  frontOf(s) {
    const w = this.world, dir = [[0, -1], [1, 0], [0, 1], [-1, 0]][w.drawnRotation(s) & 3];
    const [cx, cy] = w.centerOf(s);
    let d = 0.1;
    while (d < 3 && w.structureIndex.at(cx + dir[0] * d, cy + dir[1] * d).includes(s.id)) d += 0.1;
    return { at: [cx + dir[0] * (d + 0.18), cy + dir[1] * (d + 0.18)], dir };
  }

  // `a` sets off for `to` ([x, y]; at building `toS` if it's at one), the
  // way wayBetween finds. From far off they come into sight part of the way
  // along (config.story.walk.home) – unless `whole`: setting off early,
  // with the time to walk it all. One already seen out on the map goes out
  // of sight where they are, as into a doorway, and comes back into it
  // there (hidden: not drawn a moment), rather than leaping along the way.
  goTo(a, to, toS = null, { whole = false } = {}) {
    let pts = this.rounded([a.x, a.y], this.wayBetween([a.x, a.y], to, a.id));
    if (a.drunk) pts = this.reeling([a.x, a.y], pts, a.id);
    const { pace = 0.6, home = 12 } = this.config.walk ?? {};
    let left = whole ? Infinity : home * pace, at = [a.x, a.y];
    // (counted back from the end: the last `left` of the way is walked)
    const len = pts.reduce((sum, p, i) => sum + Math.hypot(p[0] - (i ? pts[i - 1][0] : a.x), p[1] - (i ? pts[i - 1][1] : a.y)), 0);
    if (len > left) {
      let skip = len - left;
      while (pts.length > 1) {
        const l = Math.hypot(pts[0][0] - at[0], pts[0][1] - at[1]);
        if (l > skip) break;
        skip -= l;
        at = pts.shift();
      }
      const l = Math.hypot(pts[0][0] - at[0], pts[0][1] - at[1]) || 1;
      at = [at[0] + ((pts[0][0] - at[0]) * skip) / l, at[1] + ((pts[0][1] - at[1]) * skip) / l];
      [a.x, a.y] = at;
      if (!a.fresh) a.hidden = 0.5;
    }
    Object.assign(a, { to: pts.shift(), path: pts, near: toS?.id ?? null, watch: null, wait: a.wait ?? 0 });
  }

  // The way from one point to another, as people go: along the footpaths,
  // lanes and roads that run their way (agents' walk network), even a good
  // deal longer than over the grass – to the path and from it there, a
  // step counted as `grass` steps on a path, and so the way over the grass
  // all along (overGround: round the water by its bank, as long as that
  // is), not quite straight (rough). Points after `from`, `to` last.
  wayBetween(from, to, seed = '') {
    const grass = 2.2, reach = 8, g = this.agents?.walk?.graph;
    const k = [...String(seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7);
    const direct = this.overGround(from, to, k);
    const across = [from, ...direct].reduce((sum, p, i, all) => sum + (i ? Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0), 0) * grass;
    let on = null;
    if (g && across > 1.8) {
      const ends = (p) => g.attachAll(p[0], p[1], reach).slice(0, 6).map((at) => ({ place: at, cost: at.dist * grass, door: p }));
      const s = ends(from), e = ends(to);
      const r = s.length && e.length ? g.routeMany(s, e, { maxCost: across }) : null;
      if (r?.pts?.length > 1) on = r.pts.map(([x, y]) => [x, y]);
    }
    if (!on) return direct;
    return [...this.overGround(from, on[0], k), ...on.slice(1, -1), ...this.overGround(on.at(-1), to, k + 1)];
  }

  // Is the ground at (x, y) clear of the water as it's drawn – its shore,
  // not only its dots – by `margin`?
  dryAt(x, y, margin = 0.2) {
    const w = this.world, n = w.grid.nodeAt(x, y);
    return n >= 0 && !w.terrain.isWater(n) && !(w.waterDepth?.(x, y) > -margin);
  }

  // Over the grass from p to q (rough), and if the water lies across the
  // straight way, round it: from dry dot to dry dot along the shore, the
  // corners rounded. Points after p.
  overGround(p, q, seed = 0) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(len / 0.15);
    let wet = false;
    // (its ends may stand at the water's edge: a spot on the shore)
    for (let i = 1; i < n && !wet; i++) {
      const t = i / n;
      if (t * len > 0.3 && (1 - t) * len > 0.3) wet = !this.dryAt(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0.05);
    }
    if (!wet) return this.rough(p, q, seed);
    const round = this.roundWater(p, q);
    if (!round) return this.rough(p, q, seed);
    // from dot to dot, pulled taut: on to the furthest it can see over dry
    // ground (a little off the bank), so it goes round in long straights
    const all = [p, ...round, q], out = [];
    for (let i = 0; i < all.length - 1;) {
      let j = all.length - 1;
      while (j > i + 1 && !this.clearWay(all[i], all[j], i === 0, j === all.length - 1)) j--;
      out.push(...this.rough(all[i], all[j], seed + i));
      i = j;
    }
    return this.rounded(p, out);
  }

  // Can one walk straight from p to q without coming near the water (its
  // ends, when `atP` / `atQ`, may stand at the edge: a spot on the shore)?
  clearWay(p, q, atP = false, atQ = false) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(len / 0.12);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if ((atP && t * len < 0.3) || (atQ && (1 - t) * len < 0.3)) continue;
      if (!this.dryAt(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0.15)) return false;
    }
    return true;
  }

  // The dry dots from near p to near q, the shortest way round the water
  // (A* over the grid, a dot's 8 neighbours), as [x, y]; null if there's none.
  roundWater(p, q) {
    const { grid } = this.world;
    const dry = (n) => { const [x, y] = grid.xy(n); return this.dryAt(x, y, 0.3); };
    const near = ([x, y]) => {
      let best = -1, d = Infinity;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const n = grid.nodeAt(Math.round(x) + dx, Math.round(y) + dy);
        if (n < 0 || !dry(n)) continue;
        const [nx, ny] = grid.xy(n), e = Math.hypot(nx - x, ny - y);
        if (e < d) [best, d] = [n, e];
      }
      return best;
    };
    const a = near(p), b = near(q);
    if (a < 0 || b < 0) return null;
    const [bx, by] = grid.xy(b);
    const h = (n) => { const [x, y] = grid.xy(n); return Math.hypot(bx - x, by - y); };
    const g = new Map([[a, 0]]), from = new Map(), open = new Set([a]);
    for (let guard = 0; open.size && guard < 4000; guard++) {
      let n = -1, f = Infinity;
      for (const m of open) { const v = g.get(m) + h(m); if (v < f) [n, f] = [m, v]; }
      if (n === b) {
        const out = [];
        for (let m = b; m !== undefined; m = from.get(m)) out.push(grid.xy(m));
        return out.reverse();
      }
      open.delete(n);
      const [x, y] = grid.xy(n);
      for (const m of grid.neighbors(n)) {
        if (!dry(m)) continue;
        const [mx, my] = grid.xy(m), c = g.get(n) + Math.hypot(mx - x, my - y);
        if (c < (g.get(m) ?? Infinity)) { g.set(m, c); from.set(m, n); open.add(m); }
      }
    }
    return null;
  }

  // The corners of a way rounded off (a little: no one walks a sharp
  // turn, nor cuts far across a bend), its ends as they were.
  rounded(from, pts) {
    let all = [from, ...pts];
    for (const cut of [0.18, 0.08]) {
      // (points one on another out: on a closely stepped way the first pass
      // meets itself at each step's middle, and the second would lose them all)
      all = all.filter((q, i) => !i || i === all.length - 1 || Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > 1e-6);
      if (all.length < 3) break;
      const out = [all[0]];
      for (let i = 1; i < all.length - 1; i++) {
        const [p, q, r] = [all[i - 1], all[i], all[i + 1]];
        const a = Math.hypot(q[0] - p[0], q[1] - p[1]), b = Math.hypot(r[0] - q[0], r[1] - q[1]);
        if (!a || !b) continue;
        const ka = Math.min(cut, a / 2) / a, kb = Math.min(cut, b / 2) / b;
        out.push([q[0] + (p[0] - q[0]) * ka, q[1] + (p[1] - q[1]) * ka], [q[0] + (r[0] - q[0]) * kb, q[1] + (r[1] - q[1]) * kb]);
      }
      out.push(all.at(-1));
      all = out;
    }
    return all.slice(1);
  }

  // The same way as someone who's had too much walks it: from one side of
  // it to the other and back, unevenly, straight only at its ends (out of
  // the door, at the place) – never out into the water.
  reeling(from, pts, seed = '') {
    const all = [from, ...pts], out = [];
    const len = all.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0), 0);
    if (len < 0.6) return pts;
    const ph = [...String(seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 3);
    const w = this.world;
    let s = 0;
    for (let i = 1; i < all.length; i++) {
      const [p, q] = [all[i - 1], all[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (!l) continue;
      const [nx, ny] = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
      for (let t = 0.12; t < l; t += 0.12) {
        const at = s + t, edge = Math.min(1, at / 0.6, (len - at) / 0.6);
        const off = edge * 0.2 * (0.65 * Math.sin(at * 2.3 + ph) + 0.35 * Math.sin(at * 5.9 + ph * 1.7));
        const x = p[0] + ((q[0] - p[0]) * t) / l, y = p[1] + ((q[1] - p[1]) * t) / l;
        const n = w.grid.nodeAt(x + nx * off, y + ny * off);
        out.push(n >= 0 && !w.terrain.isWater(n) ? [x + nx * off, y + ny * off] : [x, y]);
      }
      s += l;
      out.push(q);
    }
    return out;
  }

  // Over the grass from p to q: a little this way and that, as someone walks
  // who isn't following anything – a slow sway either side of the straight
  // line, none at its ends, never out into the water. Points after p.
  rough(p, q, seed = 0) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.5) return [q];
    const n = Math.ceil(len / 0.3), amp = Math.min(0.16, len * 0.06);
    const [nx, ny] = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
    const ph = seed * 1.7 + p[0] * 0.9 + p[1] * 1.3, waves = 1 + (seed % 3) * 0.5;
    const out = [];
    for (let i = 1; i < n; i++) {
      const t = i / n, off = amp * Math.sin(Math.PI * t) * (0.7 * Math.sin(t * Math.PI * 2 * waves + ph) + 0.3 * Math.sin(t * Math.PI * 5 + ph * 2));
      const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
      out.push(this.dryAt(x + nx * off, y + ny * off, 0.1) ? [x + nx * off, y + ny * off] : [x, y]);
    }
    out.push(q);
    return out;
  }

  // Where they'll stand for a scene at building `s`: in front of it, side by
  // side (gather). [{ at, facing }] for n of them.
  standAt(s, n) {
    const { at: [fx, fy], dir: [dx, dy] } = this.frontOf(s);
    const [px, py] = [-dy, dx], gap = 0.24;
    const mid = [fx + dx * 0.12, fy + dy * 0.12];
    return Array.from({ length: n }, (_, k) => {
      const off = (k - (n - 1) / 2) * gap, at = [mid[0] + px * off, mid[1] + py * off];
      return { at, mid, facing: n > 1 ? mid : [at[0] + dx, at[1] + dy] };
    });
  }

  // ----- between the scenes -----

  // The next scene told by the clock, its place built and what it needs
  // there: its people set off from home in time to get there at its hour
  // (as far as the clock can be read: the hours a real second, measured),
  // so the player sees them go – and where the next thing will happen.
  // Not while the clock stands waiting for a building: they stay in.
  comeAhead(rule, hour) {
    if (!this.agents || this.ahead?.branch === rule.branch) return;
    const rate = this.rate;
    if (!(rate > 0)) return;
    const plan = this.planOf(rule.branch);
    if (!plan?.who.length) return;
    const { pace = 0.6 } = this.config.walk ?? {};
    const { home = 12 } = this.config.walk ?? {};
    const from = (name) => {
      const a = this.out(name), h = this.homeOf(name);
      return a ? [a.x, a.y] : this.state.last?.[name] ?? (h ? this.frontOf(h).at : null);
    };
    const people = plan.who.map(from).filter(Boolean);
    // (seen only the last part of the way: goTo)
    const far = Math.max(...people.map(([x, y]) => Math.min(home * pace, Math.hypot(plan.stands[0].at[0] - x, plan.stands[0].at[1] - y) * 1.4)));
    const slow = plan.who.some((name) => this.drunk(name)) ? 0.45 : 0.85; // (stride: never quite at the pace)
    const lead = (far / (pace * slow) + 3) * rate, left = (rule.at - hour + 24) % 24;
    if (left > lead) return;
    this.ahead = { branch: rule.branch, spots: plan.spots };
    plan.who.forEach((name, k) => {
      const a = this.person(name);
      if (!a) return;
      a.facing = plan.stands[k].facing;
      this.goTo(a, plan.stands[k].at, plan.s);
    });
  }

  // Where branch `key` will first be told and by whom, read ahead without
  // telling it (its jumps as things stand, its picks and spots worked out):
  // { s (a building, or null at a spot), stands, who, spots }, or null.
  planOf(key) {
    const v = this.variables(), lookup = (k) => v.get(k), seen = (k) => this.seen(k), exists = (ref) => !!this.standing(ref);
    let b = this.script.branches.get(key), i = 0, guard = 0;
    const picks = {}, spots = {};
    while (b && i < b.steps.length && guard++ < 300) {
      const st = b.steps[i++];
      if (st.kind === 'jump') {
        if (!st.expr || evaluate(st.expr, lookup, seen, exists)) [b, i] = [this.script.branches.get(st.to), 0];
      } else if (st.kind === 'pick') picks[st.name] = this.pick(st.name, st.which);
      else if (st.kind === 'spot') spots[st.name] = this.spotAt(st.what, st.near, st.byType, st.toPath);
      else if (st.kind === 'at') {
        const who = this.speakersAt(st.place, b.steps.slice(i)).filter((name) => this.known(name));
        if (this.isSpot(st.place)) {
          const p = spots[st.place.name] ?? this.state.spots?.[st.place.name];
          if (!p) return null;
          const n = who.length, r = n > 1 ? RING.least + RING.each * n : RING.one;
          const stands = who.map((_, k) => {
            const a = -Math.PI / 2 + (k / Math.max(n, 1)) * Math.PI * 2;
            return { at: this.ashore([p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r]), facing: n > 1 ? p : null };
          });
          return { s: null, stands, who, spots };
        }
        const no = st.place.name && st.place.name in picks ? picks[st.place.name] : this.numberOf(st.place);
        const s = no ? this.world.structureByNo(no) : null;
        if (!s || s.ruin) return null;
        return { s, stands: this.standAt(s, who.length), who, spots };
      } else if (['say', 'dots', 'choice', 'go', 'end'].includes(st.kind)) return null;
    }
    return null;
  }

  // Where they come from to a scene out at [cx, cy], and the way they come:
  // the way there from the nearest building (the village) as people go
  // (wayBetween: along the paths that run their way, round the water by
  // its bank), its last stretch – as much of it as they'd walk in
  // `walk.most` seconds. { from, way: the points after it, short of the
  // spot itself }; nowhere to come from: the spot, no way.
  approach([cx, cy]) {
    const w = this.world, { pace, most } = this.config.walk ?? {};
    const far = (pace ?? 0) * (most ?? 0);
    let home = null, best = Infinity;
    for (const s of w.structures.values()) {
      if (s.ruin || s.free) continue;
      const [x, y] = w.centerOf(s), d = Math.hypot(x - cx, y - cy);
      if (d < best && d > 0.5) [best, home] = [d, s];
    }
    if (!(far > 0.05)) return { from: [cx, cy], way: [] };
    // (no building yet: from out of the fields, the first way there that's dry)
    const start = home ? this.frontOf(home).at : this.outOfTheFields([cx, cy], far);
    const all = [start, ...this.rounded(start, this.wayBetween(start, [cx, cy], 'stage'))];
    all.pop(); // (the spot: each goes on to their own place round it)
    // back from its end as far as they'd walk
    let left = far, i = all.length - 1;
    while (i > 0) {
      const [p, q] = [all[i - 1], all[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l >= left) {
        const k = left / l;
        return { from: [q[0] + (p[0] - q[0]) * k, q[1] + (p[1] - q[1]) * k], way: all.slice(i) };
      }
      left -= l;
      i--;
    }
    return { from: all[0], way: all.slice(1) };
  }

  // A point `far` off [cx, cy] with dry ground on the straight way to it:
  // a random way first, then turned a little either way; the spot itself
  // if there's none.
  outOfTheFields([cx, cy], far) {
    const toward = Math.random() * Math.PI * 2;
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
      const q = [cx + Math.cos(toward + turn) * far, cy + Math.sin(toward + turn) * far];
      if (this.world.grid.nodeAt(q[0], q[1]) >= 0 && this.clearWay([cx, cy], q, true)) return q;
    }
    return [cx, cy];
  }

  // Resolves when every one of them has got where they were going (or a
  // little after they should have: a paused game doesn't hold the story).
  arrived(walkers) {
    const going = walkers.filter((a) => a.to);
    if (!going.length) return Promise.resolve();
    const { pace = 0.6 } = this.config.walk ?? {};
    const way = (a) => [a.to, ...(a.path ?? [])].reduce((sum, p, i, all) => sum + Math.hypot(p[0] - (i ? all[i - 1][0] : a.x), p[1] - (i ? all[i - 1][1] : a.y)), 0);
    // (as slow as they may go: getting going, slowing down, reeling, stopping)
    const longest = Math.max(...going.map((a) => way(a) / (pace * (a.drunk ? 0.4 : 0.8)) + (a.wait ?? 0) + (a.hidden ?? 0)));
    return new Promise((resolve) => {
      let left = going.length;
      const t = setTimeout(() => { for (const a of going) this.land(a); resolve(); }, (longest + 2) * 1000);
      for (const a of going) a.landed = () => { if (--left === 0) { clearTimeout(t); resolve(); } };
    });
  }

  // Each frame: those walking take their step (dt: real seconds; by the
  // clock if not given, so a slow frame doesn't slow them); there, they
  // turn to the others, or, walking off, are gone.
  walk(dt) {
    const now = performance.now() / 1000;
    dt ??= Math.min(0.5, now - (this.walkedAt ?? now));
    this.walkedAt = now;
    const actors = this.agents?.actors;
    if (!actors?.size) return;
    const pace = this.config.walk?.pace ?? 0.3;
    for (const a of actors.values()) {
      a.fresh = false; // (drawn from now on: see goTo)
      if (a.gone > 0) { if ((a.gone -= dt) <= 0) actors.delete(a.id); continue; }
      if (a.hidden > 0) { a.hidden -= dt; continue; }
      if (a.wait > 0) { a.wait -= dt; continue; }
      if (!a.to) { a.going = 0; continue; }
      a.going = (a.going ?? 0) + dt;
      // (on along the way: what's left of a step past a point is walked on
      // from it, so they don't hitch at each one)
      let step = pace * this.stride(a, dt) * dt;
      while (a.to) {
        const dx = a.to[0] - a.x, dy = a.to[1] - a.y, d = Math.hypot(dx, dy);
        if (d > step) { [a.x, a.y] = [a.x + (dx / d) * step, a.y + (dy / d) * step]; break; }
        step -= d;
        [a.x, a.y] = a.to;
        if (a.path?.length) a.to = a.path.shift();
        else this.land(a);
      }
    }
  }

  // How fast they go this moment, times the pace: getting going out of a
  // stand, slowing as they come up to the place, and never quite even – a
  // slow ebb and flow of their own. Someone drunk goes slower and by fits
  // and starts, and now and then stands a moment, swaying, before going on.
  stride(a, dt) {
    const t = a.going, ph = (a.seed ??= [...a.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 1) / 97);
    const e = Math.min(1, t / 0.6), start = 0.3 + 0.7 * e * e * (3 - 2 * e);
    let left = Math.hypot(a.to[0] - a.x, a.to[1] - a.y);
    for (let i = 0, p = a.to; i < (a.path?.length ?? 0) && left < 0.4; p = a.path[i++]) left += Math.hypot(a.path[i][0] - p[0], a.path[i][1] - p[1]);
    const end = 0.35 + 0.65 * Math.min(1, left / 0.4);
    if (!a.drunk) return start * end * (1 + 0.07 * Math.sin(t * 0.9 + ph) + 0.04 * Math.sin(t * 2.3 + ph * 1.7));
    if (left > 1 && t > 1.5 && Math.random() < dt * 0.15) a.wait = 0.5 + Math.random() * 1.1;
    return start * end * 0.8 * Math.max(0.3, 1 + 0.35 * Math.sin(t * 1.3 + ph) + 0.2 * Math.sin(t * 3.7 + ph * 2.3));
  }

  land(a) {
    if (!a.to) return;
    [a.x, a.y] = a.path?.length ? a.path.at(-1) : a.to;
    a.to = null;
    a.path = [];
    a.watch = a.facing;
    a.landed?.();
  }

  // One of them, the k-th of n, standing in the ring (on dry land: pulled
  // in towards the middle where the ring would be in the water); walking
  // in along the way the group comes by (approach), one after another.
  actor(name, k = this.agents?.actors.size ?? 0, n = k + 1, walking = false) {
    const [cx, cy] = this.staged.at, t = this.world.terrain, g = this.world.grid;
    let r = n > 1 ? RING.least + RING.each * n : RING.one;
    const a = -Math.PI / 2 + (k / Math.max(n, 1)) * Math.PI * 2;
    let x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    for (let i = 0; i < 3 && t.isWater(g.nodeAt(x, y)); i++) {
      r /= 2;
      [x, y] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }
    [x, y] = this.ashore([x, y]);
    // (group: what their bubbles share, one sheet over them all – ui/bubbles.js)
    const facing = n > 1 ? [cx, cy] : null;
    const actor = { id: `actor:${name}`, actor: true, x, y, state: 'actor', afoot: true, trip: { mode: 'walk' }, watch: facing, facing, group: this.spotMark(this.staged.ref), drunk: this.drunk(name) };
    const { from: [fx, fy], way = [] } = this.staged;
    const own = walking && this.agents && this.known(name) && this.person(name);
    if (own) {
      // one of the village's own: from where they are, or were last seen
      Object.assign(own, { facing, group: actor.group });
      this.goTo(own, [x, y]);
      return own;
    }
    // along the way they come by, one after another, each on at the end to
    // their place in the ring
    if (walking && Math.hypot(fx - x, fy - y) > 0.05) {
      const [to, ...path] = [...way, [x, y]];
      Object.assign(actor, { x: fx, y: fy, to, path, watch: null, hidden: k * 0.45 });
    }
    this.agents?.actors.delete(actor.id);
    this.agents?.actors.set(actor.id, actor);
    return actor;
  }

  // The nearest place to [x, y] with dry ground all round it a little way
  // (a bank's tile is dry where the drawn water already reaches): nobody
  // stands in the pond.
  ashore([x, y]) {
    const t = this.world.terrain, g = this.world.grid;
    const dry = (px, py) => [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]].every(([ox, oy]) => {
      const n = g.nodeAt(px + ox, py + oy);
      return n >= 0 && !t.isWater(n);
    });
    if (dry(x, y)) return [x, y];
    for (let r = 0.15; r <= 2.5; r += 0.15) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (dry(px, py)) return [px, py];
      }
    }
    return [x, y];
  }

  // The one saying a line at a spot (someone not foreseen steps in).
  actorFor(ref, speaker) {
    if (this.staged?.ref.name !== ref.name) this.stage(ref, []); // (no one foreseen: none walking)
    if (!this.staged) return null;
    return this.agents?.actors.get(`actor:${normalName(speaker)}`) ?? this.actor(normalName(speaker));
  }

  // The scene over: they're gone from the map at once – walking off home
  // only muddled who was coming and who going – and where they stood is
  // kept: the next scene they come to, they come from there (person).
  unstage(keep = []) {
    const actors = this.agents?.actors;
    for (const a of actors ? [...actors.values()] : []) {
      a.landed = null;
      if (keep.includes(a.id.slice(6)) && !a.gone && !a.lost) continue;
      if (!a.gone && !a.lost) (this.state.last ??= {})[a.id.slice(6)] = [a.x, a.y];
      actors.delete(a.id);
    }
    this.staged = null;
  }

  narrates(speaker) {
    return !speaker || !!this.script.narrators?.has(normalName(speaker));
  }

  seen(key) {
    return this.state.seen.includes(key);
  }

  // dt: real seconds.
  update(dt) {
    this.walk(); // (the story's people out on the map, coming and going)
    if (!this.script || this.telling || this.busy?.()) return;
    this.timer += dt;
    if (this.timer < this.config.check) return;
    this.timer = 0;
    const v = this.variables();
    const lookup = (k) => v.get(k);
    const seen = (k) => this.seen(k);
    const exists = (ref) => !!this.standing(ref);
    const rule = this.script.rules.find((r) => !this.seen(r.branch) && evaluate(r.expr, lookup, seen, exists));
    const ready = !rule?.when || evaluate(rule.when, lookup, seen, exists);
    const hour = this.hours?.();
    // (its hour come: the turn of the clock since the last look passed it)
    const came = rule?.at == null || hour == null || this.state.due === rule.branch || passed(this.lastHour ?? hour, hour, rule.at);
    // (how fast the clock goes: hours a real second, not while it's turned on)
    const step = hour != null && this.lastHour != null ? (hour - this.lastHour + 24) % 24 : null;
    if (step > 0 && step / this.config.check < 0.2) this.rate = step / this.config.check;
    this.lastHour = hour;
    if (rule && ready && !came && rule.at != null && hour != null) this.comeAhead(rule, hour);
    this.next = rule ? { branch: rule.branch, at: hour == null ? null : rule.at ?? null, ready } : null;
    if (!rule || !came) return void this.waitFor(null);
    if (!ready) {
      // its hour, and what it needs isn't there: the clock stops at the
      // hour till it is, and the Build menu shows what's wanted
      if (rule.at != null && hour != null) {
        this.state.due = rule.branch;
        if (!this.state.stopped) {
          this.state.stopped = true;
          this.onStop?.(rule.at);
        }
      }
      return void this.waitFor(rule.when);
    }
    this.waitFor(null);
    delete this.state.due;
    if (this.state.stopped) {
      delete this.state.stopped;
      this.onGo?.();
    }
    this.begins?.(); // (main.js: a tool in hand is put down)
    this.play(rule.branch);
  }

  // What the story waits to see built (the names in a rule's `when`, as
  // `wanted`, for the Build menu), or nothing; said when it changes.
  waitFor(expr) {
    const names = expr ? [...new Set(namesIn(expr).map((v) => v.var))] : [];
    if (names.join() === (this.wanted ?? []).join()) return;
    this.wanted = names;
    this.world.events.emit('story:waiting');
  }

  // The clock turned on to the next scene's hour, when what it needs is
  // there (the clock beside the town's name, clicked): true if it was.
  windOn() {
    const n = this.next;
    if (!n?.ready || n.at == null || this.telling || this.state.due === n.branch) return false;
    this.onHour?.(n.at, false);
    return true;
  }

  // Tell a branch (and those it leads on to), then close the window.
  async play(name) {
    const key = normalName(name);
    if (!this.script?.branches.has(key) || this.telling) return;
    this.telling = true;
    // (kept with the town till it's over: a reload meanwhile tells it again, load)
    if (key !== 'run') this.state.telling = { branch: key, before: this.state.seen.length };
    this.mark('begins', key);
    // the day stands while they talk (unless the branch says `time runs`),
    // and goes on after – unless an `hour … hold` keeps it there
    const timed = this.hours?.() != null;
    this.timeRuns = false;
    this.keepHeld = false;
    if (timed) this.onStop?.(this.hours());
    this.scene = null; // (where the lines are said: `at`)
    this.crowd = false;
    this.looked = null; // (the house the view last went to)
    const told = ++this.told;
    try {
      await this.tell(key, told);
    } catch (err) {
      if (err !== BROKEN) console.error('Story failed:', err);
    } finally {
      // (broken off: breakOff has tidied up, and another may be told now)
      if (told === this.told) this.finished(key, timed);
    }
  }

  // A telling come to its end: the day goes on, the view steps back.
  finished(key, timed) {
    this.telling = false;
    delete this.state.telling;
    this.world.events.emit('story:changed'); // (saved: told to the end)
    this.mark('ends', key);
    if (this.looked) this.over?.(); // (main.js: the view steps back)
    this.dialogue.close();
    this.unstage(); // (they go as the bubbles do)
    this.ahead = null;
    if (timed && !this.state.stopped && !this.keepHeld) this.onGo?.();
  }

  async tell(key, told = this.told) {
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
      if (told !== this.told) throw BROKEN;
      const step = branch.steps[i++];
      // a branch that only jumps and sets, round and round, would hang the game
      if (++quiet > 500) throw new Error(`branch ${branch.name} goes round in circles`);
      const v = this.variables();
      const lookup = (k) => v.get(k);
      const seen = (k) => this.seen(k);
      const exists = (ref) => !!this.standing(ref);
      // (a line's words: in the player's language, if written in it)
      const fill = (said) => fillIn(said.in?.[language()] ?? said.text, lookup, this.world.name);
      switch (step.kind) {
        case 'say': {
          // the narrator, and narration, in the caption; the others over
          // the building where it's said (none standing: the caption too)
          const narrator = this.narrates(step.speaker);
          const place = step.place ?? this.scene;
          const spot = this.isSpot(place);
          const at = narrator || !place ? null : spot ? this.actorFor(place, step.speaker) : this.standing(place);
          // a new place: the view glides over to it before the line (main.js);
          // out on the map, to the spot, not from one speaker to the next –
          // and back to it if it's gone from sight meanwhile (the player
          // looked away, another talk took the view): off screen, the line
          // would stand at the screen's edge, as if said by nobody there
          const view = at && spot ? this.spotMark(place) : at;
          if (view && (view.id !== this.looked?.id || this.inView?.(view) === false)) await this.look?.(view);
          this.looked = view ?? this.looked;
          await this.dialogue.say(step.speaker, fill(step), { at, crowd: this.crowd && !!at });
          quiet = 0;
          break;
        }
        case 'at':
          // the talk moves on: what was said at the last place goes with it
          if (this.scene && this.scene !== step.place) this.dialogue.close();
          this.scene = step.place;
          if (this.isSpot(step.place)) {
            // the view there first, to see them come
            const mark = this.spotMark(step.place);
            if (mark && mark.id !== this.looked?.id) await this.look?.(mark);
            this.looked = mark ?? this.looked;
            await this.stage(step.place, branch.steps.slice(i));
          } else await this.gather(step.place, branch.steps.slice(i));
          break;
        case 'spot':
          // (where its people were sent ahead, if they were: comeAhead)
          (this.state.spots ??= {})[step.name] = this.ahead?.spots?.[step.name] ?? this.spotAt(step.what, step.near, step.byType, step.toPath);
          this.world.events.emit('story:changed');
          break;
        case 'dots': {
          // (main.js: kecy.waitAt; with nothing standing there, on at once)
          const ref = step.place ?? this.scene ?? {};
          const s = this.isSpot(ref) ? this.spotMark(ref) : this.standing(ref);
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
          const pick = await this.dialogue.choose(step.options.map((o) => fill(o)));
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
        case 'home':
          this.expect(step);
          break;
        case 'go': {
          // one of them walks there (the view goes to them first, to see
          // them set off), a lamp in hand if `with light`
          const a = this.agents && this.person(step.who);
          if (!a) break;
          const spot = this.isSpot(step.to), mark = spot ? this.spotMark(step.to) : null, s = spot ? null : this.standing(step.to);
          const to = mark ? [mark.x, mark.y] : s ? this.frontOf(s).at : null;
          if (!to) break;
          a.light = step.light;
          this.goTo(a, to, s); // (first: the view goes where they come into sight)
          await this.look?.(a);
          this.looked = a;
          await this.arrived([a]);
          quiet = 0;
          break;
        }
        case 'drunk': {
          // walking from now on as one who's had too much (or not, sober)
          const list = (this.state.drunk ??= []).filter((n) => n !== step.who);
          this.state.drunk = step.sober ? list : [...list, step.who];
          const a = this.out(step.who);
          if (a) a.drunk = !step.sober;
          break;
        }
        case 'lightOut': {
          // the lamp goes out, and in the dark they can't be seen
          const a = this.out(step.who);
          if (!a) break;
          a.light = false;
          a.lost = true;
          await new Promise((r) => setTimeout(r, 700));
          this.agents.actors.delete(a.id);
          break;
        }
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
        case 'bark':
          this.onBark?.(step.off, step.place ? this.standing(step.place) : null); // (main.js: audio/dog.js)
          break;
        case 'tracks': {
          // (main.js: sim/dreams.js) from a building or a spot's place to another
          if (step.off) { this.onTracks?.(null); break; }
          const a = this.whereOf(step.from), b = this.whereOf(step.to);
          if (a && b) this.onTracks?.(a, b);
          break;
        }
        case 'car': {
          if (step.off) { this.onCar?.(null); break; }
          const where = this.whereOf(step.place);
          if (where) this.onCar?.(where, { stuck: step.stuck });
          break;
        }
        case 'drive': {
          const from = this.whereOf(step.place);
          if (from) this.onDrive?.(from, { lights: step.lights });
          break;
        }
        case 'rooks': {
          // (main.js: sim/dreams.js) over a building, or a spot's place
          if (step.mode === 'off') { this.onRooks?.('off'); break; }
          const mark = this.isSpot(step.place) ? this.spotMark(step.place) : null;
          const where = mark ? [mark.x, mark.y] : this.standing(step.place);
          if (where) this.onRooks?.(step.mode, where);
          break;
        }
        case 'dream':
          this.onDream?.(step.dream); // (main.js: sim/dreams.js)
          break;
        case 'wake':
          this.onWake?.();
          break;
        case 'days':
          this.onDays?.(step.days); // (main.js: the clock on, at once)
          break;
        case 'vision':
          this.onVision?.(step.much); // (main.js: sim/dreams.js setVision)
          break;
        case 'wait':
          await new Promise((r) => setTimeout(r, step.seconds * 1000));
          break;
        case 'announce':
          this.onRadio?.('announce');
          break;
        case 'sound':
          this.onSound?.(step.what, step.on); // (main.js: audio/ambience.js storySound)
          break;
        case 'set':
          if (v.has(step.name) && !(step.name in this.state.vars)) console.warn(`${this.config.file} line ${step.line}: ${step.name} is one of the town's numbers, the story can't change it`);
          this.state.vars[step.name] = evaluate(step.expr, lookup, seen, exists);
          this.world.events.emit('story:changed');
          break;
        case 'hour':
          // (main.js: the day turned on to it; held there while they talk)
          if (step.hold) this.keepHeld = true;
          this.onHour?.(step.hour, step.hold || !this.timeRuns);
          break;
        case 'timeRuns':
          this.timeRuns = true;
          this.keepHeld = false;
          this.onGo?.();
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
          // with a photo: not yet – the next photo's Konec ends it (main.js)
          if (step.photo) {
            this.state.endPhoto = fill(step);
            this.world.events.emit('story:changed');
            break;
          }
          this.state.ended = fill(step); // (kept: the sheet again after a reload)
          this.onEnd?.(this.state.ended); // (main.js: the closing sheet)
          break;
        case 'chronicle':
          this.chronicle?.write(fill(step), 'story');
          break;
      }
    }
  }
}
