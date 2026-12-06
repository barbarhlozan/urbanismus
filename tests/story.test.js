// The story script (src/story/script.js): reading rules and branches,
// conditions, mistakes reported with their line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStory, parseExpression, evaluate, normalName, fillIn } from '../src/story/script.js';

const vars = { residential_house: 6, residents: 40, church: 0, heard_mill: 1 };
const lookup = (k) => vars[k];
const value = (src, seen = () => false) => evaluate(parseExpression(src), lookup, seen);

test('names are compared loosely', () => {
  assert.equal(normalName('Residential_House_Amount'), 'residential_house');
  assert.equal(normalName('residential-wide.Panel block'), 'residential_wide_panel_block');
  assert.equal(normalName('introDialogue'), normalName('IntroDialogue'));
});

test('conditions', () => {
  assert.equal(value('residential_house_amount > 5'), 1);
  assert.equal(value('residential_house > 5 and church >= 1'), 0);
  assert.equal(value('residential_house > 5 or church >= 1'), 1);
  assert.equal(value('not church'), 1);
  assert.equal(value('residents / 2 + 1 == 21'), 1);
  assert.equal(value('(residents - 10) * 2 = 60'), 1);
  assert.equal(value('unknown_thing > 0'), 0);
  assert.equal(value('seen(Intro)', (n) => n === 'intro'), 1);
  assert.equal(value('-residents < 0 && !church'), 1);
  assert.throws(() => parseExpression('residents >'), /ends too soon/);
  assert.throws(() => parseExpression('residents > 5 5'), /unexpected/);
});

test('a script with rules, lines, choices and jumps', () => {
  const { rules, branches, errors } = parseStory(`
# a comment
if residential_house_amount > 5 trigger introDialogue

::IntroDialogue::
Grandma: so in this village there were 5 houses and not much else
The wind blows over the meadow.
> Ask about the mill -> Mill
> Leave -> Bye
::

::Mill::
set heard_mill = heard_mill + 1
chronicle: Grandma told of the old mill.
if heard_mill > 1 -> Bye
Grandma: It burnt down in forty-five.

::Bye::
Grandma: Off you go then.
`);
  assert.deepEqual(errors, []);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].branch, 'introdialogue');
  const intro = branches.get('introdialogue');
  assert.deepEqual(intro.steps.map((s) => s.kind), ['say', 'say', 'choice']);
  assert.equal(intro.steps[0].speaker, 'Grandma');
  assert.equal(intro.steps[1].speaker, null);
  assert.equal(intro.steps[2].options.length, 2);
  assert.deepEqual(branches.get('mill').steps.map((s) => s.kind), ['set', 'chronicle', 'jump', 'say']);
});

test('mistakes come with their line', () => {
  const { errors } = parseStory(`if residents > trigger A
::A::
-> Nowhere
::A::
::
stray text`);
  const lines = errors.map((e) => e.line).sort();
  assert.deepEqual(lines, [1, 3, 4, 6]);
});

test('{name} in a line', () => {
  assert.equal(fillIn('{town} has {residents} people, {nobody}', lookup, 'Vranov'), 'Vranov has 40 people, {nobody}');
});

test('where lines are said: at, @place, narrator, crowd', () => {
  const { branches, errors, narrators } = parseStory(`narrator Děda
::Naves::
pick hudak = oldest house
Děda: Naproti bydleli Hudákovi.
at hudak
Hudák: No pozri.
Jarka @4: Umíš plavat?
~crowd
Host: Vodu!
~calm
at nowhere
::`);
  assert.deepEqual(errors, []);
  assert.ok(narrators.has('deda'));
  const steps = branches.get('naves').steps;
  assert.deepEqual(steps[2], { kind: 'at', place: { name: 'hudak' }, text: 'hudak', line: 5 });
  assert.equal(steps[3].place, undefined);
  assert.deepEqual([steps[4].speaker, steps[4].text, steps[4].place], ['Jarka', 'Umíš plavat?', { no: 4 }]);
  assert.deepEqual(steps.filter((s) => s.kind === 'crowd').map((s) => s.on), [true, false]);
  assert.equal(steps.at(-1).place, null);
  assert.match(parseStory('::A::\nat farm\n::').errors[0].msg, /nothing picked/);
});

test('a line in another language, under it', () => {
  const s = parseStory('::A::\nMilada: Ahoj\n  en: Hi\nend with photo: Konec\n  en: The end\n::');
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.branches.get('a').steps.map((x) => [x.text, x.in]), [['Ahoj', { en: 'Hi' }], ['Konec', { en: 'The end' }]]);
  assert.equal(parseStory('::A::\ndots\nen: Hi\n::').errors.length, 1);
});

test('a herd tramples by, and a wait', () => {
  const s = parseStory('::A::\nhooves\nwait 2.5\n::');
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.branches.get('a').steps.map((x) => [x.kind, x.what ?? x.seconds]), [['sound', 'hooves'], ['wait', 2.5]]);
});

test('a dog barks: at a place, nowhere in particular, hushed', () => {
  const s = parseStory(`::A::\npick farm = oldest house\nbark farm\nbark\nbark off\n::`);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.branches.get('a').steps.filter((x) => x.kind === 'bark').map((x) => [x.off, x.place]), [
    [false, { name: 'farm' }], [false, null], [true, null],
  ]);
});

test('the sound: silence, sound, bells, songs', () => {
  const s = parseStory(`::A::\nsilence\nbells\nsongs off\nsound\nSongs: are sung\n::`);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.branches.get('a').steps.map((x) => [x.kind, x.what ?? x.speaker, x.on]), [
    ['sound', 'silence', undefined], ['sound', 'bells', undefined], ['sound', 'songs', false], ['sound', 'sound', undefined], ['say', 'Songs', undefined],
  ]);
});

test('end with photo', () => {
  const s = parseStory(`::A::\nend with photo: Konec.\nend: Jinak.\n::`);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.branches.get('a').steps.map((x) => [x.text, !!x.photo]), [['Konec.', true], ['Jinak.', false]]);
});
