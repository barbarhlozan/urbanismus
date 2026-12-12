// The storyteller (story/storyteller.js) with a stand-in dialogue window:
// rules start branches once, choices and jumps lead on, `set` and
// `chronicle:` lines do their part, and it's all kept with the town.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatWorld, road, path } from './helpers.js';
import { WalkNetwork } from '../src/sim/walking.js';
import { UNLOCKS } from '../src/story/unlocks.js';
import { Storyteller } from '../src/story/storyteller.js';
import { parseStory } from '../src/story/script.js';
import { Chronicle } from '../src/sim/chronicle.js';
import { World } from '../src/core/world.js';
import { CONFIG } from '../src/config.js';

const SCRIPT = `
if house_amount > 2 trigger introDialogue
if church >= 1 and seen(IntroDialogue) trigger Bells

::IntroDialogue::
Grandma: So in this village there were {residential} houses and not much else.
> Ask about the geese -> Geese
> Leave -> Bye
::Geese::
set geese = 11
chronicle: Grandma counted {geese} geese.
-> Bye
::Bye::
Grandma: Off you go.
::Bells::
The bells of {town}.
`;

// A dialogue that writes down what it's shown and picks the first choice.
function fakeDialogue(picks = []) {
  const said = [];
  return {
    said,
    say: async (speaker, text) => { said.push(speaker ? `${speaker}: ${text}` : text); },
    choose: async (options) => { said.push(`? ${options.join(' / ')}`); return picks.shift() ?? 0; },
    close: () => {},
  };
}

async function teller(world, dialogue) {
  globalThis.fetch = async (url) => new Response(String(url).includes('unlocks') ? '' : SCRIPT);
  const chronicle = new Chronicle(world, CONFIG);
  const story = new Storyteller({ world, dialogue, chronicle, config: CONFIG });
  await story.load();
  return { story, chronicle };
}

const tick = async (story) => {
  story.update(CONFIG.story.check);
  // let the branch run to its end
  for (let i = 0; i < 20 && story.telling; i++) await new Promise((r) => setTimeout(r, 0));
};

test('a rule starts its branch once, choices lead on', async () => {
  const w = flatWorld();
  const dialogue = fakeDialogue([0]);
  const { story, chronicle } = await teller(w, dialogue);
  road(w, [2, 5], [10, 5]);
  w.placeStructure('house', w.grid.index(3, 6));
  w.placeStructure('house', w.grid.index(4, 6));
  await tick(story);
  assert.deepEqual(dialogue.said, []); // two houses: not yet
  w.placeStructure('house', w.grid.index(5, 6));
  await tick(story);
  assert.deepEqual(dialogue.said, [
    'Grandma: So in this village there were 3 houses and not much else.',
    '? Ask about the geese / Leave',
    'Grandma: Off you go.',
  ]);
  assert.deepEqual(w.story.seen, ['introdialogue', 'geese', 'bye']);
  assert.equal(w.story.vars.geese, 11);
  assert.equal(chronicle.entries.at(-1).text, 'Grandma counted 11 geese.');
  await tick(story);
  assert.equal(dialogue.said.length, 3); // told once
});

test('what was told is kept with the town', async () => {
  const w = flatWorld();
  w.story.seen.push('introdialogue');
  const copy = World.fromJSON(JSON.parse(JSON.stringify(w.toJSON())));
  assert.deepEqual(copy.story.seen, ['introdialogue']);
});

test('seen() and {town}', async () => {
  const w = flatWorld();
  const dialogue = fakeDialogue([1]);
  const { story } = await teller(w, dialogue);
  assert.deepEqual(story.script.errors, []);
  road(w, [2, 5], [10, 5]);
  w.placeStructure('church', w.grid.index(3, 3));
  await tick(story);
  assert.deepEqual(dialogue.said, []); // the bells wait for Grandma
  for (const x of [3, 4, 5]) w.placeStructure('house', w.grid.index(x, 6));
  await tick(story);
  await tick(story);
  assert.equal(dialogue.said.at(-1), 'The bells of Testov.');
});

test('a seen() of a branch that does not exist is a mistake', () => {
  globalThis.fetch = null;
  const { errors } = parseStory('if seen(Nobody) trigger A\n::A::\nhi');
  assert.match(errors[0].msg, /no branch called Nobody/);
});

// `end`: the game's closing sheet, with its line (filled in when told).
test('end calls the closing sheet', () => {
  const story = parseStory('::A::\nend: Konec {town}.\n::\n::B::\nend\n::');
  assert.deepEqual(story.errors, []);
  const steps = [...story.branches.values()].map((b) => b.steps[0]);
  assert.deepEqual(steps.map((s) => [s.kind, s.text]), [['end', 'Konec {town}.'], ['end', '']]);
});

// `dots`: the story waits over a building till the player clicks there.
test('dots wait for a click', async () => {
  const w = flatWorld(30, 30);
  const p = w.freePlacement('house', 10, 10, { rotation: 0, seed: 1 });
  const house = w.placeStructureAt('house', p.x, p.y, p.angle, { seed: 1 });
  const said = [];
  const dialogue = { say: async (who, text) => { said.push(text); }, choose: async () => 0, close() {} };
  const teller = new Storyteller({ world: w, dialogue, config: CONFIG });
  teller.script = parseStory(`::A::\npick h = oldest house\nat h\ndots\nX: hi\n::`);
  let click;
  teller.waitAt = (s) => new Promise((r) => { assert.equal(s, house); click = r; });
  const told = teller.play('A');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(said, []);
  click();
  await told;
  assert.deepEqual(said, ['hi']);
});

// cmd.story.goto: the branches before it taken as told, their unlocks
// done, and it told; reset forgets them again.
test('goto skims what comes before', async () => {
  const { UNLOCKS } = await import('../src/story/unlocks.js');
  const w = flatWorld(30, 30);
  UNLOCKS.setWorld(w);
  UNLOCKS.setBase([]);
  const said = [];
  const dialogue = { say: async (who, text) => { said.push(text); }, choose: async () => 0, close() {} };
  const teller = new Storyteller({ world: w, dialogue, config: CONFIG });
  teller.script = parseStory('if house >= 1 trigger A\nif house >= 2 trigger B\n::A::\nX: a\nallow house 4\n::\n::B::\nX: b\n::');
  assert.equal(teller.goto('B'), 'b told');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(said, ['b']);
  assert.deepEqual(w.story.seen, ['a', 'b']);
  assert.equal(UNLOCKS.left('house'), 4);
  assert.deepEqual(w.story.times.map((t) => t.what + ' ' + t.branch), ['begins b', 'ends b']);
  teller.reset();
  assert.equal(UNLOCKS.left('house'), Infinity);
  UNLOCKS.setWorld(flatWorld());
});

// goto while a branch waits on its dots: that one broken off (its dots
// taken away, never going on), the other told; a wrong name says so.
test('goto breaks off the branch being told', async () => {
  const w = flatWorld(30, 30);
  const said = [];
  const dialogue = { say: async (who, text) => { said.push(text); }, choose: async () => 0, close() {}, abandon() { said.push('(dropped)'); } };
  const teller = new Storyteller({ world: w, dialogue, config: CONFIG });
  const house = w.placeStructure('house', w.grid.index(10, 10));
  teller.script = parseStory('::A::\npick h = oldest house\nat h\ndots\nX: a\n::\n::B::\nX: b\n::');
  let click, unwaited = false;
  teller.waitAt = (s) => new Promise((r) => { assert.equal(s, house); click = r; });
  teller.unwait = () => { unwaited = true; };
  teller.play('A');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(teller.goto('B'), 'a broken off, b told');
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(unwaited);
  click(); // (the old dots, had they been clicked: A goes no further)
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(said, ['(dropped)', 'b']);
  assert.equal(teller.telling, false);
  assert.match(teller.goto('Nope'), /no branch "Nope"/);
});

// `hour` and `weather`: in a branch, and in unlocks.txt for a town just
// begun; a held weather stays past its spell.
test('hour and weather', async () => {
  const { parseUnlocks } = await import('../src/story/unlocks.js');
  const { WeatherSystem } = await import('../src/sim/weather.js');
  const story = parseStory('::A::\nhour 19:30 hold\nweather mist\nhour 7\n::');
  assert.deepEqual(story.errors, []);
  assert.deepEqual([...story.branches.values()][0].steps.map((s) => [s.kind, s.hour ?? s.weather, s.hold]),
    [['hour', 19.5, true], ['weather', 'mist', false], ['hour', 7, false]]);
  const { start, errors } = parseUnlocks('lock all\nhour 7\nweather cloudy hold');
  assert.deepEqual(errors, []);
  assert.equal(start.hour.hour, 7);
  assert.deepEqual([start.weather.weather, start.weather.hold], ['cloudy', true]);
  const w = flatWorld();
  const sky = new WeatherSystem(w, CONFIG);
  sky.set('mist', true);
  w.time += 10000;
  sky.update();
  assert.equal(w.weather.kind, 'mist');
  sky.set('rain');
  w.time += 10000;
  sky.update();
  assert.equal(w.weather.held, undefined);
});

// `spot` and `at` it: the speakers walk up together and stand on the
// meadow, each line over its speaker; when the talk is over they're gone.
test('a scene out on the meadow', async () => {
  const w = flatWorld(30, 30);
  w.paintCrops([[8, 8], [12, 8]], 2, 'meadow');
  const at = [];
  const actors = new Map();
  let standing;
  const dialogue = {
    say: async (who, text, o) => { at.push(o.at); standing ??= [...actors.values()].map((a) => ({ ...a })); },
    choose: async () => 0,
    close() {},
  };
  const teller = new Storyteller({ world: w, agents: { actors }, dialogue, config: CONFIG });
  teller.script = parseStory(`::A::\nspot louka = meadow\nat louka\nMilada: Srna.\nVáclav: To je po vojácích.\nMilada: Není.\n::`);
  assert.deepEqual(teller.script.errors, []);
  let done = false;
  const told = teller.play('A').then(() => { done = true; });
  const walked = [];
  for (let i = 0; i < 200 && !done; i++) {
    teller.walk(0.1);
    if (i === 1) walked.push(...[...actors.values()].map((a) => !!a.to));
    await new Promise((r) => setTimeout(r, 0));
  }
  await told;
  assert.deepEqual(walked, [true, true]); // on their way first
  const [x, y] = w.story.spots.louka;
  assert.ok(x > 6 && x < 14 && Math.abs(y - 8) < 2.5, `${x} ${y}`);
  assert.deepEqual(standing.map((a) => a.id), ['actor:milada', 'actor:vaclav']);
  assert.ok(standing.every((a) => !a.to && Math.hypot(a.x - x, a.y - y) < 0.5)); // there before the first line
  assert.equal(at[0], at[2]); // Milada both times
  assert.notEqual(at[0], at[1]);
  assert.ok(Math.hypot(standing[0].x - standing[1].x, standing[0].y - standing[1].y) > 0.2); // apart
  assert.equal(actors.size, 0); // the talk over: gone
});

// The talk moves from one place to another: the sheet left at the first
// goes, it doesn't hang there while they talk at the next.
test('moving on closes the last place\'s bubbles', async () => {
  const w = flatWorld(30, 30);
  w.paintCrops([[8, 8], [12, 8]], 2, 'meadow');
  const actors = new Map(), log = [];
  const dialogue = { say: async (who) => { log.push(who); }, choose: async () => 0, close() { log.push('close'); } };
  const teller = new Storyteller({ world: w, agents: { actors }, dialogue, config: CONFIG });
  teller.script = parseStory(`::A::\nspot a = meadow\nspot b = meadow\nat a\nMilada: Tady.\nat b\nVáclav: A tady.\n::`);
  assert.deepEqual(teller.script.errors, []);
  let done = false;
  const told = teller.play('A').then(() => { done = true; });
  for (let i = 0; i < 400 && !done; i++) {
    teller.walk(0.1);
    await new Promise((r) => setTimeout(r, 0));
  }
  await told;
  assert.deepEqual(log.slice(0, 3), ['Milada', 'close', 'Václav']);
});

test('a spot is no building', () => {
  const s = parseStory(`::A::\nspot louka = meadow\nburn louka\nspot x = moon\n::`);
  assert.deepEqual(s.errors.map((e) => e.line).sort(), [3, 4]);
});

// Walking up to a spot: one after another along the one way there, from
// the nearest house, each on at its end to their own place round it.
test('the ways to a spot: one after another, from the village', async () => {
  const w = flatWorld(30, 30);
  w.paintCrops([[8, 8], [12, 8]], 2, 'meadow');
  const house = w.placeStructure('house', w.grid.index(22, 22));
  const actors = new Map();
  const teller = new Storyteller({ world: w, agents: { actors }, dialogue: {}, config: CONFIG });
  teller.script = parseStory(`::A::\nspot louka = meadow\n::`);
  w.story.spots = { louka: teller.spotAt('meadow') };
  teller.stage({ name: 'louka' }, ['A', 'B', 'C'].map((who) => ({ kind: 'say', speaker: who })));
  const all = [...actors.values()];
  assert.equal(all.length, 3);
  // all from one point, the nearer the house than the spot is
  const from = [all[0].x, all[0].y], [cx, cy] = w.story.spots.louka, [hx, hy] = w.centerOf(house);
  assert.ok(all.every((a) => a.x === from[0] && a.y === from[1]));
  assert.ok(Math.hypot(hx - from[0], hy - from[1]) < Math.hypot(hx - cx, hy - cy));
  // the same way, but for where each ends; one after another
  const ways = all.map((a) => [a.to, ...a.path]);
  assert.deepEqual(ways[1].slice(0, -1), ways[0].slice(0, -1));
  assert.notDeepEqual(ways[1].at(-1), ways[0].at(-1));
  assert.ok(all[0].hidden < all[1].hidden && all[1].hidden < all[2].hidden);
  teller.unstage();
});

// Over the grass round a pond: by its bank, never into the water.
test('a way over the grass goes round the water', () => {
  const w = flatWorld(30, 30);
  for (let y = 12; y <= 17; y++) for (let x = 12; x <= 17; x++) w.terrain.water[w.grid.index(x, y)] = 1;
  const teller = new Storyteller({ world: w, agents: { actors: new Map() }, dialogue: {}, config: CONFIG });
  const pts = [[8, 14.5], ...teller.wayBetween([8, 14.5], [21, 14.5], 'x')];
  for (let i = 1; i < pts.length; i++) {
    const [p, q] = [pts[i - 1], pts[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let t = 0; t <= l; t += 0.05) assert.ok(teller.dryAt(p[0] + ((q[0] - p[0]) * t) / l, p[1] + ((q[1] - p[1]) * t) / l, 0), `wet at ${p}`);
  }
});

// A reload in the middle of a talk: the branch is told again from its
// start (what it opens after the cut included), not taken as told.
test('a branch cut off by a reload is told again', async () => {
  const w = flatWorld();
  road(w, [2, 5], [10, 5]);
  for (const x of [3, 4, 5]) w.placeStructure('house', w.grid.index(x, 6));
  let cut;
  const dialogue = { say: () => new Promise((r) => { cut = r; }), choose: async () => 0, close() {} };
  const { story } = await teller(w, dialogue);
  story.update(CONFIG.story.check);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(w.story.seen, ['introdialogue']); // begun…
  const saved = World.fromJSON(JSON.parse(JSON.stringify(w.toJSON()))); // …and the page goes
  const again = fakeDialogue([1]);
  const { story: story2 } = await teller(saved, again);
  assert.deepEqual(saved.story.seen, []);
  await tick(story2);
  assert.equal(again.said[0], 'Grandma: So in this village there were 3 houses and not much else.');
  assert.equal(saved.story.telling, undefined);
  cut();
});

test('a spot by a building is just beside it', () => {
  const w = flatWorld(30, 30);
  const p = w.freePlacement('house', 10, 10, { rotation: 0, seed: 1 });
  const house = w.placeStructureAt('house', p.x, p.y, p.angle, { seed: 1 });
  const teller = new Storyteller({ world: w, dialogue: {}, config: CONFIG });
  teller.script = parseStory(`::A::\npick h = oldest house\nspot u = by h\n::`);
  assert.deepEqual(teller.script.errors, []);
  w.story.places = { h: house.no };
  const [x, y] = teller.spotAt('by', { name: 'h' });
  const [cx, cy] = w.centerOf(house);
  assert.ok(Math.hypot(x - cx, y - cy) < 2, `${x},${y} by ${cx},${cy}`);
  assert.ok(!w.structureAt(w.grid.index(x, y)));
});

test('a spot by the newest pond (no house number)', () => {
  const w = flatWorld(30, 30);
  const p = w.freePlacement('pond', 12, 12, { rotation: 0, seed: 1 });
  const pond = w.placeStructureAt('pond', p.x, p.y, p.angle, { seed: 1 });
  assert.ok(pond && pond.no == null);
  const teller = new Storyteller({ world: w, dialogue: {}, config: CONFIG });
  teller.script = parseStory(`::A::\nspot breh = by pond\n::`);
  assert.deepEqual(teller.script.errors, []);
  const step = teller.script.branches.get('a').steps[0];
  assert.equal(step.byType, 'pond');
  const [x, y] = teller.spotAt(step.what, step.near, step.byType);
  const [cx, cy] = w.centerOf(pond);
  assert.ok(Math.hypot(x - cx, y - cy) < 2.5, `${x},${y} by ${cx},${cy}`);
});

test('water near footpath: where a path comes down to a pond', async () => {
  const { pathsToWater } = await import('../src/story/variables.js');
  const s = parseStory(`::A::\nspot breh = water near footpath\n::`);
  assert.deepEqual(s.errors, []);
  const step = s.branches.get('a').steps[0];
  assert.equal(step.toPath, true);
  const w = flatWorld(30, 30);
  assert.deepEqual(pathsToWater(w), []); // no path, no water
});

// `home`: the next house built is the one named, in the order named; its
// number is what the name means, and erased, the home waits again (the
// register and the Build menu's tile read it: waitingHome).
test('homes are taken by the houses built for them', async () => {
  const { waitingHome } = await import('../src/story/storyteller.js');
  const { STRUCTURE_TYPES } = await import('../structures/index.js');
  const w = flatWorld(30, 30);
  const dialogue = { say: async () => {}, choose: async () => 0, close() {} };
  const teller = new Storyteller({ world: w, dialogue, config: CONFIG });
  teller.script = parseStory('::A::\nhome jirina = house "Jiřina" "Dům Jiřiny"\nhome milada = house "Milada"\n::');
  assert.deepEqual(teller.script.errors, []);
  await teller.play('A');
  assert.equal(waitingHome(w.story, STRUCTURE_TYPES.house).label, 'Dům Jiřiny');
  assert.equal(waitingHome(w.story, STRUCTURE_TYPES.church), null);
  const a = w.placeStructure('house', w.grid.index(3, 6));
  const b = w.placeStructure('house', w.grid.index(6, 6));
  assert.deepEqual(teller.homes().map((h) => [h.who, h.no]), [['Jiřina', a.no], ['Milada', b.no]]);
  assert.equal(teller.variables().get('milada'), b.no);
  assert.equal(waitingHome(w.story, STRUCTURE_TYPES.house), null);
  w.removeStructure(a.id);
  assert.equal(waitingHome(w.story, STRUCTURE_TYPES.house).who, 'Jiřina');
  assert.equal(teller.variables().get('jirina'), 0);
});

test('a home written wrong is a mistake', () => {
  assert.equal(parseStory('::A::\nhome milada = house Milada\n::').errors.length, 1);
});

test('a home named after its house was built takes it', async () => {
  const w = flatWorld(30, 30);
  const a = w.placeStructure('house', w.grid.index(3, 6));
  const teller = new Storyteller({ world: w, dialogue: { say: async () => {}, choose: async () => 0, close() {} }, config: CONFIG });
  teller.script = parseStory('::A::\nhome jirina = house "Jiřina"\nhome milada = house "Milada"\n::');
  await teller.play('A');
  assert.deepEqual(teller.homes().map((h) => h.no), [a.no, null]);
});

// Rules told by the clock: `at` an hour, `when` what's built; the clock
// stops at the hour while it isn't, and goes on as the scene starts.
test('a rule at an hour waits for it, and stops the clock for what it needs', async () => {
  const { passed } = await import('../src/story/storyteller.js');
  assert.equal(passed(6.5, 7.1, 7), true);
  assert.equal(passed(6.5, 6.9, 7), false);
  assert.equal(passed(23.5, 0.5, 0.2), true); // (round midnight)
  assert.equal(passed(10, 9, 9.5), false);    // (a jump back is no going on)
  const s = parseStory('if true trigger A at 7:00 when house >= 1\n::A::\nX: hi\n::');
  assert.deepEqual(s.errors, []);
  assert.equal(s.rules[0].at, 7);
  assert.equal(parseStory('if true trigger A at 25:00\n::A::\n::').errors.length, 1);

  const w = flatWorld(30, 30);
  const teller = new Storyteller({ world: w, dialogue: { say: async () => {}, choose: async () => 0, close() {} }, config: CONFIG });
  teller.script = s;
  let hour = 6.5, stopped = null;
  teller.hours = () => hour;
  teller.onStop = (h) => { stopped = h; };
  teller.onGo = () => { stopped = null; };
  const look = async () => { teller.update(CONFIG.story.check); await new Promise((r) => setTimeout(r, 0)); };
  await look();
  assert.equal(teller.seen('a'), false);
  hour = 7.05;
  await look();
  assert.equal(stopped, 7);
  assert.deepEqual(teller.wanted, ['house']);
  w.placeStructure('house', w.grid.index(3, 6));
  await look();
  assert.equal(stopped, null);
  assert.equal(teller.seen('a'), true);
});

// The story's people: one with a home comes out of their door and walks to
// the scene (the dots wait for them); when it's over they're gone, and the
// next scene they come from where they stood.
test('a scene at a house: the others walk there from their homes, then gone', async () => {
  const w = flatWorld(30, 30);
  const a = w.placeStructure('house', w.grid.index(5, 5));
  const b = w.placeStructure('house', w.grid.index(5, 9));
  const actors = new Map();
  const teller = new Storyteller({ world: w, agents: { actors }, dialogue: { say: async () => {}, choose: async () => 0, close() {} }, config: CONFIG });
  teller.script = parseStory('::A::\nhome jirina = house "Jiřina"\nhome milada = house "Milada"\nat jirina\nMilada: hi\nJiřina: hi\n::');
  assert.deepEqual(teller.script.errors, []);
  let done = false;
  const told = teller.play('A').then(() => (done = true));
  const at = teller.frontOf(a).at;
  let met = false;
  for (let i = 0; i < 200 && !done; i++) {
    await new Promise((r) => setTimeout(r, 0));
    teller.walk(0.25);
    const m = actors.get('actor:milada');
    if (m && !m.to && Math.hypot(m.x - at[0], m.y - at[1]) < 0.4) met = true;
  }
  await told;
  assert.ok(met, 'Milada stood at Jiřina\'s door');
  assert.equal(actors.size, 0); // (gone at once)
  const last = teller.state.last.milada;
  assert.ok(Math.hypot(last[0] - at[0], last[1] - at[1]) < 0.6); // …kept where she stood
  const again = teller.person('milada');
  assert.deepEqual([again.x, again.y], last); // and from there next time
  assert.ok(b.no);
});

// A footpath that runs their way is walked, though it's a good deal longer
// than across; over the grass only to it and from it.
test('the story\'s people keep to a path that runs their way', () => {
  const w = flatWorld(30, 30);
  UNLOCKS.setWorld(w);
  path(w, [4, 4], [4, 20]);
  path(w, [4, 20], [20, 20]);
  const teller = new Storyteller({ world: w, agents: { actors: new Map(), walk: new WalkNetwork(w, CONFIG) }, dialogue: {}, config: CONFIG });
  const pts = teller.wayBetween([5, 5], [19, 19], 'actor:x');
  const onPath = pts.filter(([x, y]) => Math.abs(x - 4) < 0.3 || Math.abs(y - 20) < 0.3).length;
  assert.ok(onPath > pts.length * 0.6, `${onPath} of ${pts.length} on the path`);
  // with no path, straight across
  const bare = new Storyteller({ world: flatWorld(30, 30), agents: { actors: new Map() }, dialogue: {}, config: CONFIG });
  assert.ok(bare.wayBetween([5, 5], [19, 19]).every(([x, y]) => Math.abs(x - y) < 0.5));
});

// Out of the door they stand a moment, get going, slow down coming up, and
// stop a moment at the door before they go in; the corners rounded off.
test('a walk eases in and out, and turns no sharp corner', () => {
  const w = flatWorld(30, 30);
  const teller = new Storyteller({ world: w, agents: { actors: new Map() }, dialogue: {}, config: CONFIG });
  const way = teller.rounded([0, 0], [[5, 0], [5, 5]]);
  for (let i = 1; i < way.length - 1; i++) {
    const [p, q, r] = [way[i - 1], way[i], way[i + 1]];
    const turn = Math.abs(Math.atan2(r[1] - q[1], r[0] - q[0]) - Math.atan2(q[1] - p[1], q[0] - p[0]));
    assert.ok(turn < Math.PI / 3, `a ${turn} turn`);
  }
  const a = { id: 'actor:x', x: 0, y: 0, to: [5, 0], path: [] };
  a.going = 0;
  const first = teller.stride(a, 0.1);
  a.going = 3;
  const mid = teller.stride(a, 0.1);
  a.x = 4.9;
  const last = teller.stride(a, 0.1);
  assert.ok(first < mid * 0.5 && last < mid * 0.6, `${first} ${mid} ${last}`);
});

// `drunk bohous`: from then on he reels from one side of the way to the
// other (never into the water), slower; `sober bohous` and he walks straight.
test('someone drunk reels about the way', async () => {
  const s = parseStory('::A::\nhome bohous = statek "Bohouš"\ndrunk bohous\nsober Bohouš\n::');
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.branches.get('a').steps.filter((st) => st.kind === 'drunk').map((st) => [st.who, st.sober]), [['bohous', false], ['bohous', true]]);
  assert.equal(parseStory('::A::\ndrunk nobody\n::').errors.length, 1);
  const w = flatWorld(30, 30);
  const teller = new Storyteller({ world: w, agents: { actors: new Map() }, dialogue: {}, config: CONFIG });
  const off = (pts) => Math.max(...pts.map(([, y]) => Math.abs(y - 5)));
  const straight = { id: 'actor:a', x: 2, y: 5 }, reeling = { id: 'actor:b', x: 2, y: 5, drunk: true };
  teller.goTo(straight, [20, 5], null, { whole: true });
  teller.goTo(reeling, [20, 5], null, { whole: true });
  assert.ok(off(reeling.path) > 0.1 && off(reeling.path) > off(straight.path) * 1.3, `${off(reeling.path)} ${off(straight.path)}`);
  assert.ok(Math.hypot(reeling.path.at(-1)[0] - 20, reeling.path.at(-1)[1] - 5) < 1e-9); // there in the end
});

// From far off, one already out on the map doesn't leap along the way:
// they go out of sight a moment and come into it further on; one just come
// out of their door is first seen there.
test('a long way: out of sight a moment, not a leap', () => {
  const w = flatWorld(40, 40);
  const actors = new Map();
  const teller = new Storyteller({ world: w, agents: { actors }, dialogue: {}, config: CONFIG });
  const seen = { id: 'actor:a', x: 2, y: 5 }, fresh = { id: 'actor:b', x: 2, y: 5, fresh: true };
  teller.goTo(seen, [35, 5]);
  teller.goTo(fresh, [35, 5]);
  assert.ok(seen.x > 10 && seen.hidden > 0, `${seen.x} ${seen.hidden}`);
  assert.ok(fresh.x > 10 && !fresh.hidden);
  actors.set(seen.id, seen);
  const x = seen.x;
  teller.walk(0.1);
  assert.equal(seen.x, x); // (still while out of sight)
});

test('a walk names someone with a home', () => {
  const ok = parseStory('::A::\nhome bohous = statek "Bohouš"\nspot breh = water\ngo bohous to breh with light\nlight out bohous\n::');
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.branches.get('a').steps.filter((s) => s.kind === 'go').map((s) => [s.who, s.light]), [['bohous', true]]);
  assert.equal(parseStory('::A::\nspot breh = water\ngo nobody to breh\n::').errors.length, 1);
});

test('rooks over a house, on it, and off', async () => {
  const w = flatWorld();
  const { story } = await teller(w, fakeDialogue());
  road(w, [2, 5], [10, 5]);
  const s = w.placeStructure('house', w.grid.index(3, 6));
  const calls = [];
  story.onRooks = (mode, where) => calls.push([mode, where?.id ?? where]);
  await story.run(`rooks over ${s.no}\nrooks on ${s.no}\nrooks off`);
  assert.deepEqual(calls, [['over', s.id], ['on', s.id], ['off', undefined]]);
});

test('vision: how much, and off', async () => {
  const w = flatWorld();
  const { story } = await teller(w, fakeDialogue());
  const calls = [];
  story.onVision = (much) => calls.push(much);
  await story.run('vision 0.4\nvision 1\nvision off');
  assert.deepEqual(calls, [0.4, 1, 0]);
  assert.equal(parseStory('::A::\nvision 2\n::').errors.length, 1);
});

test('dream, wake and days', async () => {
  const w = flatWorld();
  const { story } = await teller(w, fakeDialogue());
  const calls = [];
  story.onDream = (kind) => calls.push(['dream', kind]);
  story.onWake = () => calls.push(['wake']);
  story.onDays = (n) => calls.push(['days', n]);
  await story.run('dream herd\ndream flood\nwake\ndays 3');
  assert.deepEqual(calls, [['dream', 'herd'], ['dream', 'flood'], ['wake'], ['days', 3]]);
  assert.equal(parseStory('::A::\ndream nightmare\n::').errors.length, 1);
});

test('who speaks at a place: on through choices and jumps, till another at', async () => {
  const w = flatWorld();
  const { story } = await teller(w, fakeDialogue());
  story.script = parseStory('::A::\nat 1\nMilada: a\n> x -> B\n> y -> C\n::\n::B::\nVáclav: b\n-> D\n::\n::C::\nJiřina: c\nat 2\nHynek: d\n::\n::D::\nFarář: e\n::');
  const steps = story.script.branches.get('a').steps;
  assert.deepEqual(story.speakersAt(steps[0].place, steps.slice(1)), ['milada', 'vaclav', 'farar', 'jirina']);
});

test('a car stuck at a lane\'s end, and one driving off', async () => {
  const w = flatWorld();
  const { story } = await teller(w, fakeDialogue());
  road(w, [2, 5], [10, 5]);
  const s = w.placeStructure('house', w.grid.index(3, 6));
  const calls = [];
  story.onCar = (where, opts) => calls.push(['car', opts.stuck]);
  story.onDrive = (from, opts) => calls.push(['drive', from.id, opts.lights]);
  await story.run(`drive from ${s.no} with lights\ncar at ${s.no} stuck`);
  assert.deepEqual(calls, [['drive', s.id, true], ['car', true]]);
});

// A talk goes on at the same house after the player looked away: the view
// goes back to it, so the line stands over it and not at the screen's edge.
test('the view goes back to the house for the next line if it is out of sight', async () => {
  const w = flatWorld();
  const s = parseStory('if house >= 1 trigger A\n::A::\npick h = oldest house\nat h\nX: one\nX: two\nX: three\n::');
  assert.deepEqual(s.errors, []);
  const story = new Storyteller({ world: w, dialogue: fakeDialogue(), config: CONFIG });
  story.script = s;
  const looks = [];
  let shown = true;
  story.look = async (at) => { looks.push(at.id); shown = true; };
  story.inView = () => shown;
  // (the player looks away after the first line)
  const say = story.dialogue.say;
  story.dialogue.say = async (...a) => { await say(...a); shown = false; };
  w.placeStructure('house', w.grid.index(3, 6));
  await tick(story);
  assert.deepEqual(story.dialogue.said, ['X: one', 'X: two', 'X: three']);
  assert.equal(looks.length, 3);
});
