// What may be built (story/unlocks.js): the file's rules and the story's
// unlocks on top.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { flatWorld, road } from './helpers.js';
import { UNLOCKS, parseUnlocks, resolveScheme } from '../src/story/unlocks.js';
import { parseStory } from '../src/story/script.js';
import { CONFIG } from '../src/config.js';

const rules = (text) => {
  const { rules, errors } = parseUnlocks(text);
  assert.deepEqual(errors, []);
  UNLOCKS.setBase(rules);
};

beforeEach(() => {
  UNLOCKS.setWorld(flatWorld());
  UNLOCKS.setBase([]);
});

test('everything is open unless locked', () => {
  assert.equal(UNLOCKS.allows('castle'), true);
  assert.equal(UNLOCKS.allowsNetwork('rail'), true);
});

test('the last line that matches wins', () => {
  rules(`
    lock all
    unlock road
    unlock residential
    lock block
    unlock block_wide
  `);
  assert.equal(UNLOCKS.allows('castle'), false);
  assert.equal(UNLOCKS.allowsNetwork('road'), true);
  assert.equal(UNLOCKS.allowsNetwork('path'), false);
  assert.equal(UNLOCKS.allows('house'), true);       // (by its tag)
  assert.equal(UNLOCKS.allows('apartments-wide'), true);
  assert.equal(UNLOCKS.allows('block'), false);      // (by its name: every size)
  assert.equal(UNLOCKS.allows('block-wide'), true);  // one size, by its id
});

test('groups, by id, label or old name, and sizes', () => {
  rules('lock landmarks\nlock market_square\nlock deep-mine\nunlock chapel');
  assert.equal(UNLOCKS.allows('castle'), false);
  assert.equal(UNLOCKS.allows('chapel'), true);
  assert.equal(UNLOCKS.allows('plaza'), true);
  assert.equal(UNLOCKS.allows('market-square'), false);
  assert.equal(UNLOCKS.allows('colliery'), true);
  assert.equal(UNLOCKS.allows('deep-mine'), false);
  rules('lock Národní výbor');
  assert.equal(UNLOCKS.allows('office-tower-wide'), false);
  assert.equal(UNLOCKS.allows('post-office'), true);
  rules('lock Občanská vybavenost\nunlock hospoda');
  assert.equal(UNLOCKS.allows('jednota'), false);
  assert.equal(UNLOCKS.allows('school'), false);
  assert.equal(UNLOCKS.allows('hospoda'), true);
  assert.equal(UNLOCKS.allows('plaza'), true);
  rules('lock public');
  assert.equal(UNLOCKS.allows('plaza'), false);
  assert.equal(UNLOCKS.allows('house'), true);
});

test('tools: each size its own, networks their own', () => {
  rules('lock station\nlock station_main');
  assert.equal(UNLOCKS.allowsTool({ def: { id: 'stop' } }), true);
  assert.equal(UNLOCKS.allowsTool({ def: { id: 'station' } }), false);
  assert.equal(UNLOCKS.allowsTool({ id: 'lane' }), true);
  rules('lock lane');
  assert.equal(UNLOCKS.allowsTool({ id: 'lane' }), false);
  assert.equal(UNLOCKS.allowsTool({ id: 'bulldoze' }), true);
});

test('the story unlocks on top of the file, kept with the town', () => {
  const w = flatWorld();
  UNLOCKS.setWorld(w);
  rules('lock railway');
  UNLOCKS.apply(true, 'Railway');
  assert.equal(UNLOCKS.allowsNetwork('rail'), true);
  assert.deepEqual(JSON.parse(JSON.stringify(w.toJSON())).story.unlocks, [{ unlock: true, name: 'railway' }]);
});

test('mistakes: what is not a line, what is not a name', () => {
  assert.equal(parseUnlocks('unlcok road').errors.length, 1);
  assert.equal(UNLOCKS.known('castle'), true);
  assert.equal(UNLOCKS.known('block_wide'), true);
  assert.equal(UNLOCKS.known('residential_panel_block'), false); // levels are gone
  assert.equal(UNLOCKS.known('footpaths'), true);
  assert.equal(UNLOCKS.known('spaceport'), false);
});

test('unlock and lock in a branch', () => {
  const { branches, errors } = parseStory('::A::\nunlock station\nlock block\nGrandma: hi');
  assert.deepEqual(errors, []);
  assert.deepEqual(branches.get('a').steps.map((s) => [s.kind, s.unlock, s.name]).slice(0, 2), [['unlock', true, 'station'], ['unlock', false, 'block']]);
});

test('the buttons at the top: by name or all together, not with `all`', () => {
  rules('lock all\nlock assets');
  assert.equal(UNLOCKS.allowsControl('assets'), false);
  assert.equal(UNLOCKS.allowsControl('chronicle'), true);
  assert.equal(UNLOCKS.allowsTool({ id: 'photo' }), true);
  rules('lock controls\nunlock chronicle');
  assert.equal(UNLOCKS.allowsControl('assets'), false);
  assert.equal(UNLOCKS.allowsControl('chronicle'), true);
  assert.equal(UNLOCKS.allowsTool({ id: 'photo' }), false);
  assert.equal(UNLOCKS.known('new map'), true);
});

test('the colour scheme line', () => {
  assert.deepEqual(resolveScheme('Countryside'), { choice: 2 });
  assert.deepEqual(resolveScheme('black-pen'), { choice: 1 });
  assert.deepEqual(resolveScheme('1'), { choice: 0 });
  assert.deepEqual(resolveScheme('custom'), { choice: 'custom' });
  assert.deepEqual(resolveScheme('#000 #fff #888'), { bg: '#000000', main: '#ffffff', detail: '#888888' });
  assert.equal(resolveScheme('Sepia'), null);
  const { scheme, errors } = parseUnlocks('scheme Black pen\nlock debug\nscheme Countryside');
  assert.deepEqual(errors, []);
  assert.equal(scheme.value, 'Countryside');
  assert.equal(parseUnlocks('scheme Sepia').errors.length, 1);
});

test('traffic: cars, trucks and buses, each on its own, not with `all`', () => {
  rules('lock all\nlock cars');
  assert.equal(UNLOCKS.allowsVehicle('cars'), false);
  assert.equal(UNLOCKS.allowsVehicle('trucks'), true);
  rules('lock vehicles\nunlock bus');
  assert.equal(UNLOCKS.allowsVehicle('buses'), true);
  assert.equal(UNLOCKS.allowsVehicle('trucks'), false);
  assert.equal(UNLOCKS.known('lorries'), true);
});

test('no cars: nobody drives; no trucks: industry keeps none', async () => {
  const { AgentSystem } = await import('../src/sim/agents.js');
  const w = flatWorld(30, 30);
  UNLOCKS.setWorld(w);
  const agents = new AgentSystem(w, CONFIG);
  road(w, [1, 5], [28, 5]);
  const home = w.placeStructure('house', w.grid.index(2, 6));
  const shop = w.placeStructure('jednota', w.grid.index(26, 6));
  const works = w.placeStructure('pila', w.grid.index(12, 6));
  assert.ok(home && shop && works);
  for (const s of [home, shop, works]) agents.sync(s);
  const trucks = () => [...agents.agents.values()].filter((a) => a.truck).length;
  assert.ok(trucks() > 0);

  rules('lock cars\nlock trucks');
  agents.followVehicles();
  assert.equal(trucks(), 0);
  for (let i = 0; i < 40; i++) {
    const plan = agents.planCommute(home, shop);
    assert.notEqual(plan?.mode, 'drive');
  }
  assert.equal(agents.planLeave(home), null); // no car, and no bus or train from here

  rules('');
  agents.followVehicles();
  assert.ok(trucks() > 0);
});

// The showcase's own files (story/showcase/, docs/showcase-plan.md) read
// without a mistake, and start with two cottages only (the small things
// come with the first talk, at Jiřina's).
test('the showcase starts with two cottages', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(`../story/showcase/${f}`, import.meta.url), 'utf8');
  rules(read('unlocks.txt'));
  const story = parseStory(read('story.txt'));
  assert.deepEqual(story.errors, []);
  // everything said is in English too (but the silences)
  for (const b of story.branches.values()) for (const s of b.steps) if (['say', 'end'].includes(s.kind) && /\p{L}/u.test(s.text)) assert.ok(s.in?.en, s.text);
  for (const b of story.branches.values()) for (const s of b.steps) if (s.kind === 'unlock') assert.ok(UNLOCKS.known(s.name), s.name);
  // and what it opens can be built (a story waiting for a building the Build menu doesn't offer never goes on)
  const { REVIEWED } = await import('../structures/index.js');
  for (const b of story.branches.values()) for (const s of b.steps) {
    const types = s.kind === 'unlock' && s.unlock ? UNLOCKS.typesNamed(s.name) : [];
    if (types.length) assert.ok(types.some((id) => REVIEWED.has(id)), `${s.name} can't be built`);
  }
  assert.equal(UNLOCKS.allows('house'), true);
  assert.equal(UNLOCKS.left('house'), 2);
  assert.equal(UNLOCKS.allows('house-wide'), false); // (only the small one)
  assert.equal(UNLOCKS.allows('church'), false);
  assert.equal(UNLOCKS.allowsNetwork('grain'), false);
  assert.equal(UNLOCKS.allowsNetwork('path'), false);
  for (const id of ['bench', 'well', 'planted-tree']) assert.equal(UNLOCKS.allows(id), false, id);
  assert.equal(UNLOCKS.allowsControl('photo'), false);
  assert.equal(UNLOCKS.allowsControl('hammer'), false); // (the story lets its own buildings go)
  assert.equal(UNLOCKS.allowsControl('mainMenu'), false);
  // (played from the main menu, the way back there stays)
  UNLOCKS.kept.add('mainMenu');
  assert.equal(UNLOCKS.allowsControl('mainMenu'), true);
  UNLOCKS.kept.clear();
  assert.equal(UNLOCKS.allowsControl('newMap'), false);
});

// `allow house 2`: open, and at most two standing (counted over all its
// sizes); a later unlock ends the limit. The story's `allow` the same.
test('allow keeps a count of what may stand', async () => {
  const { townVariables } = await import('../src/story/variables.js');
  const w = flatWorld(30, 30);
  UNLOCKS.setWorld(w);
  rules(`
    lock all
    allow house 2
  `);
  assert.equal(UNLOCKS.allows('house'), true);
  assert.equal(UNLOCKS.left('house'), 2);
  assert.equal(UNLOCKS.left('church'), Infinity);
  const build = (type, x, y) => {
    const p = w.freePlacement(type, x, y, { rotation: 0, seed: 1 });
    assert.ok(w.placeStructureAt(type, p.x, p.y, p.angle, { seed: 1 }));
  };
  build('house', 5, 5);
  assert.equal(UNLOCKS.left('house-wide'), 1);
  build('house-wide', 12, 12);
  assert.equal(UNLOCKS.left('house'), 0);
  UNLOCKS.apply(true, 'house', 3);
  assert.equal(UNLOCKS.left('house'), 1);
  UNLOCKS.apply(true, 'house');
  assert.equal(UNLOCKS.left('house'), Infinity);
  const story = parseStory('::A::\nallow house 4\n::');
  assert.deepEqual(story.errors, []);
  assert.equal([...story.branches.values()][0].steps[0].cap, 4);
  // and fields, for the story to count
  const f = flatWorld(30, 30);
  assert.equal(townVariables(f).get('fields'), 0);
  f.paintCrops([[15, 15], [18, 15]], 2, 'grain');
  const v = townVariables(f);
  assert.equal(v.get('fields'), 1);
  assert.ok(v.get('field_area') > 0 && v.get('largest_field') === v.get('field_area'));
  assert.equal(v.get('grain_area'), v.get('field_area'));
  assert.equal(v.get('meadow_area'), 0);
});

test("relock takes back what cmd opened or closed, not the story's", () => {
  rules('lock all');
  UNLOCKS.apply(true, 'railway');                // the story
  UNLOCKS.apply(true, 'all', null, 'cmd');       // cmd.unlock('all')
  UNLOCKS.apply(false, 'railway', null, 'cmd');  // cmd.lock('railway')
  assert.equal(UNLOCKS.allowsNetwork('rail'), false);
  assert.equal(UNLOCKS.asStory(), 2);
  assert.equal(UNLOCKS.allowsNetwork('rail'), true);
  assert.equal(UNLOCKS.allowsNetwork('road'), false);
});

// `only`: one size of a thing whose sizes share its name; the name alone
// is them all.
test('only opens one size', () => {
  rules(`
    lock all
    allow only statek 1
    unlock hospoda
  `);
  assert.equal(UNLOCKS.allows('statek'), true);
  assert.equal(UNLOCKS.allows('statek-large'), false);
  assert.equal(UNLOCKS.left('statek'), 1);
  assert.equal(UNLOCKS.allows('hospoda'), true);
  assert.equal(UNLOCKS.allows('hospoda-wide'), true);
  assert.ok(UNLOCKS.known('only statek'));
});

test("the showcase's small things are counted out", () => {
  rules('lock all\nallow bench 4\nallow well 2\nallow tree 10\nallow posed 2\nallow street-lamp 6');
  for (const [type, n] of [['bench', 4], ['well', 2], ['planted-tree', 10], ['posed', 2], ['street-lamp', 6]]) {
    assert.equal(UNLOCKS.allows(type), true, type);
    assert.equal(UNLOCKS.left(type), n, type);
  }
});
