// The story script: a plain text file (story/story.txt) of rules and
// branches of dialogue. See story/README.md for how to write one. This file
// only reads the text and works out conditions – nothing here knows about
// the town; the storyteller (storyteller.js) hands in the numbers.
//
//   parseStory(text)          { rules, branches, errors }
//   evaluate(expr, lookup, seen, exists)   the value of a parsed condition;
//                             lookup(name) gives a variable's value,
//                             seen(name) whether a branch has been told,
//                             exists(ref) whether a building stands
//   normalName(name)          how names are compared: lower case, '_' for
//                             any '-', '.' or space, no '_amount' at the end
//
// Rules, one per line, outside branches:
//   if <condition> trigger <Branch>
//   if <condition> trigger <Branch> at 10:00 when <condition>
//                       its turn comes with the first condition, it starts
//                       when the clock gets to that hour – if what `when`
//                       asks for is there; if not, the clock stops at the
//                       hour till it is (either part may be left out)
//   narrator Name       whose lines are the caption, not a bubble (any number)
// Branches:
//   ::Name::            starts one (a line of just '::' ends it)
//   Speaker: text       a line of dialogue, in a bubble over the scene's place
//   Speaker @place: text   …over that building instead
//   at <place>          where the lines after it are said (at nowhere: no place)
//   dots / dots <place> three dots over it (or where it's said): the story
//                       waits there till the player clicks them
//   ~crowd / ~calm      lines come by themselves, over each other / wait again
//   text                a line with nobody speaking (narration)
//     en: text          under any of these (or an end, a choice, a line for
//                       the chronicle): the same in another language
//   > text -> Branch    a choice; choices one after another are offered together
//   -> Branch           go on in another branch
//   if <condition> -> Branch   …only if it holds
//   set name = <expression>    remember a number for later conditions
//   chronicle: text     write a line in the town's chronicle
//   end / end: text     the game ends: its closing sheet, with that line
//   end with photo: text   …once a photo is drawn and its Konec clicked
//   unlock name / lock name    what may be built (see unlocks.js)
//   allow name N        …and at most N of it standing
//   scheme name         the colour scheme (as in unlocks.txt)
//   hour 19 / hour 19:30 hold   the day turned on to that hour (and held there
//                       after the talk too: while they talk it stands anyway)
//   time runs           the day goes on while they talk here (it stands by itself)
//   weather mist / weather mist hold   the weather now (and kept so)
//   pick name = <which> a building, by its house number, remembered as
//                       `name`: a number, or [oldest | newest | random]
//                       <type or tag>, or nearest <type or tag> to <place>
//   home name = <type> "Who" "Label"   the next <type> built is Who's home,
//                       remembered as `name` (as pick); written in the
//                       register under the town's name, and while it waits
//                       the Build menu's tile reads Label ("Dům Milady");
//                       `… decay 3`: it stands let go from when it's built
//   spot name = <where> a place out on the map, remembered as `name`:
//                       meadow, grain, potatoes or field (beside the biggest
//                       of them, on open ground at its edge) or water (a
//                       bank), each maybe
//                       `near <place>` (the one nearest it); or `by <place>`,
//                       on open ground beside that building (or `by pond`: a
//                       type, the newest of it – numbered or not); `at name` then
//                       has the speakers stand there, bubbles over their heads
//   send <places> -> <place>   their people go there, stay, come home
//   go <who> to <where> [with light]   one of the homes' people (home
//                       name) walks from where they are (out of their
//                       house) to a building or a spot, a lamp in hand at night
//   light out <who>     their lamp goes out, and they're lost in the dark
//   ignite <place>      it catches fire, and burns until put out or burnt
//   ignite <place> for <n> minutes   …or burns down when they're up
//   put out <place>     the fire there is put out: it stays
//   burn <place>        it burns down (now, burning or not)
//   decay <place> <0–3> it's let go: 1 neglected … 3 falling down, 0
//                       mended (render/decay.js; only how it looks)
//   radio <place>       a song from a radio in it (`radio`: in a home at
//                       random; `radio off`: quiet again)
//   announce            the song from the village loudspeakers
//   bark <place>        a dog barks there (`bark`: nowhere in particular;
//                       `bark off`: hushed)
//   silence / sound     everything out there goes quiet (the birds, the
//                       rain, the wind, the radio; nothing by itself) / back
//   bells               the church bells now (heard in a silence too)
//   bells off / bells off 10   the bells die away (over 5 s, or as many)
//   hooves              a herd tramples by, unseen (heard in a silence too)
//   rooks over <place>  a flock of rooks wheels over it (a building or a
//                       spot); `rooks on <place>`: and comes down to sit,
//                       on its roof or the ground; `rooks off`: they go
//   vision 0.4          the edges of the picture blur and darken, as eyes
//                       do when something is wrong: 0 – 1 how much
//                       (`vision 1` a dream's whole), it creeping in or
//                       back a few seconds; `vision off`: gone
//   dream herd          a dream: nobody about, the edge closing in, and
//                       deer gathering round the place (fire, fields,
//                       flood: as sim/dreams.js);
//                       another `dream` joins it; `wake`: all as it was
//   tracks from <place> to <place>   a car's tyre tracks in the mud, from
//                       the one to the other (`tracks off`: gone)
//   car at <place>      a car left standing there, at the tracks' end if
//                       they end there; `… stuck`: sunk in a ditch, its
//                       door open, nobody in it (`car off`: gone)
//   drive from <place> with lights   a car drives off from there out
//                       into the dark, its lights on, till they go out
//   days 3              three days on, at once (the hour kept): the
//                       picture goes pale a moment, as a page turned
//   wait 6              nothing is said for 6 seconds
//   songs off / songs on   whether a radio plays now and then by itself
// A <place> is a house number or a name picked; exists(place) in a
// condition is whether it stands (and isn't burnt).
// '#' starts a comment (a whole line). {name} in a text is replaced by the
// variable's value, {town} by the town's name.

const KEYWORDS = new Set(['and', 'or', 'not', 'true', 'false']);

export function normalName(name) {
  return String(name).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s.\-]+/g, '_').replace(/_(amount|count|number)$/, '');
}

// ---------- conditions ----------

function tokenize(src) {
  const out = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_À-ɏ][\w.\-À-ɏ]*)|(>=|<=|==|!=|&&|\|\||[<>=!+\-*/(),]))/y;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`can't read "${src.slice(i).trim()}"`);
    if (m[1]) out.push({ k: 'num', v: Number(m[1]) });
    else if (m[2]) {
      // a trailing '-' or '.' belongs to what follows (a minus), not the name
      const name = m[2].replace(/[.\-]+$/, '');
      out.push({ k: 'name', v: name });
      i = m.index + m[0].length - (m[2].length - name.length);
      continue;
    } else out.push({ k: 'op', v: m[3] });
    i = re.lastIndex;
  }
  return out;
}

// Precedence climbing: or < and < not < comparison < + - < * / < unary.
export function parseExpression(src) {
  const tokens = tokenize(src);
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (...ops) => peek()?.k === 'op' && ops.includes(peek().v);
  const isWord = (w) => peek()?.k === 'name' && peek().v.toLowerCase() === w;
  const take = () => tokens[i++];

  const or = () => {
    let a = and();
    while (isWord('or') || isOp('||')) { take(); a = { op: 'or', a, b: and() }; }
    return a;
  };
  const and = () => {
    let a = not();
    while (isWord('and') || isOp('&&')) { take(); a = { op: 'and', a, b: not() }; }
    return a;
  };
  const not = () => {
    if (isWord('not') || isOp('!')) { take(); return { op: 'not', a: not() }; }
    return compare();
  };
  const compare = () => {
    let a = sum();
    if (isOp('>', '<', '>=', '<=', '==', '!=', '=')) {
      const op = take().v;
      a = { op: op === '=' ? '==' : op, a, b: sum() };
    }
    return a;
  };
  const sum = () => {
    let a = product();
    while (isOp('+', '-')) { const op = take().v; a = { op, a, b: product() }; }
    return a;
  };
  const product = () => {
    let a = unary();
    while (isOp('*', '/')) { const op = take().v; a = { op, a, b: unary() }; }
    return a;
  };
  const unary = () => {
    if (isOp('-')) { take(); return { op: 'neg', a: unary() }; }
    return primary();
  };
  const primary = () => {
    const t = take();
    if (!t) throw new Error('the condition ends too soon');
    if (t.k === 'num') return { num: t.v };
    if (t.k === 'op' && t.v === '(') {
      const e = or();
      if (!isOp(')')) throw new Error('a ")" is missing');
      take();
      return e;
    }
    if (t.k === 'name') {
      const low = t.v.toLowerCase();
      if (low === 'true') return { num: 1 };
      if (low === 'false') return { num: 0 };
      if (KEYWORDS.has(low)) throw new Error(`"${t.v}" where a value should be`);
      if (isOp('(')) {
        take();
        const arg = take();
        if (low === 'exists') {
          if (!(arg?.k === 'name' || arg?.k === 'num') || !isOp(')')) throw new Error('exists( ) takes a house number or a name picked');
          take();
          return { exists: placeRef(String(arg.v)), name: String(arg.v) };
        }
        if (arg?.k !== 'name' || !isOp(')')) throw new Error(`${t.v}( ) takes one name`);
        take();
        if (low !== 'seen') throw new Error(`unknown function ${t.v}( ) – only seen( ) and exists( ) are known`);
        return { seen: normalName(arg.v), name: arg.v };
      }
      return { var: normalName(t.v), name: t.v };
    }
    throw new Error(`unexpected "${t.v}"`);
  };

  const e = or();
  if (i < tokens.length) throw new Error(`unexpected "${tokens[i].v}"`);
  return e;
}

export function evaluate(e, lookup, seen = () => false, exists = () => false) {
  const ev = (x) => evaluate(x, lookup, seen, exists);
  if ('num' in e) return e.num;
  if ('var' in e) return Number(lookup(e.var)) || 0;
  if ('seen' in e) return seen(e.seen) ? 1 : 0;
  if ('exists' in e) return exists(e.exists) ? 1 : 0;
  switch (e.op) {
    case 'or': return ev(e.a) || ev(e.b) ? 1 : 0;
    case 'and': return ev(e.a) && ev(e.b) ? 1 : 0;
    case 'not': return ev(e.a) ? 0 : 1;
    case 'neg': return -ev(e.a);
    case '>': return ev(e.a) > ev(e.b) ? 1 : 0;
    case '<': return ev(e.a) < ev(e.b) ? 1 : 0;
    case '>=': return ev(e.a) >= ev(e.b) ? 1 : 0;
    case '<=': return ev(e.a) <= ev(e.b) ? 1 : 0;
    case '==': return ev(e.a) === ev(e.b) ? 1 : 0;
    case '!=': return ev(e.a) !== ev(e.b) ? 1 : 0;
    case '+': return ev(e.a) + ev(e.b);
    case '-': return ev(e.a) - ev(e.b);
    case '*': return ev(e.a) * ev(e.b);
    case '/': { const d = ev(e.b); return d ? ev(e.a) / d : 0; }
  }
  return 0;
}

// The variable names a condition reads (to warn about unknown ones).
export function namesIn(e, out = []) {
  if (!e || 'num' in e || 'exists' in e) return out;
  if ('var' in e) out.push(e);
  if (e.a) namesIn(e.a, out);
  if (e.b) namesIn(e.b, out);
  return out;
}

// ---------- the file ----------

const BRANCH_HEAD = /^::\s*([^:]+?)\s*::$/;
const RULE = /^if\s+(.+?)\s+(?:trigger|->|then)\s+([^\s]+)(?:\s+at\s+(\d{1,2})(?::(\d{2}))?)?(?:\s+when\s+(.+?))?\s*$/i;
const JUMP_IF = /^if\s+(.+?)\s*->\s*([^\s]+)\s*$/i;
const JUMP = /^->\s*([^\s]+)\s*$/;
const CHOICE = /^[>*]\s*(.+?)\s*->\s*([^\s]+)\s*$/;
const SET = /^set\s+([A-Za-z_][\w.\-]*)\s*=\s*(.+)$/i;
const CHRONICLE = /^chronicle\s*:\s*(.+)$/i;
const END = /^end(\s+with\s+photo)?(?:\s*:\s*(.*))?$/i;
const UNLOCK = /^(unlock|lock)\s+([^:]+)$/i;
const ALLOW = /^allow\s+([^:]+?)\s+(\d+)$/i;
const SCHEME = /^scheme\s+([^:]+)$/i;
const HOUR = /^hour\s+(\d{1,2})(?::(\d{2}))?(\s+hold)?\s*$/i;
const WEATHER = /^weather\s+([a-z]+)(\s+hold)?\s*$/i;

// `hour 19:30 hold` / `weather mist hold` (a story's step, or a line of
// unlocks.txt): { hour, hold } / { weather, hold }, or null.
export function parseHour(t) {
  const m = HOUR.exec(t);
  return m && Number(m[1]) <= 24 && Number(m[2] ?? 0) < 60 ? { hour: Number(m[1]) + Number(m[2] ?? 0) / 60, hold: !!m[3] } : null;
}
export function parseWeather(t) {
  const m = WEATHER.exec(t);
  return m ? { weather: m[1].toLowerCase(), hold: !!m[2] } : null;
}
const SAY = /^([^:@]{1,40}?)\s*(?:@\s*([^\s:]+)\s*)?:\s+(.+)$/;
const AT = /^at\s+([^\s,.]+)\s*$/i;
const DOTS = /^dots(?:\s+([^\s,.]+))?\s*$/i;
const NARRATOR = /^narrator\s+(.+?)\s*$/i;
const CROWD = /^~\s*(crowd|calm)\s*$/i;
const PICK = /^pick\s+([A-Za-z_][\w.\-]*)\s*=\s*(.+)$/i;
const HOME = /^home\s+([A-Za-z_][\w.\-]*)\s*=\s*(\S+)\s+"([^"]+)"(?:\s+"([^"]+)")?(?:\s+decay\s+([0-3]))?\s*$/i;
const SPOT = /^spot\s+([A-Za-z_][\w.\-]*)\s*=\s*(.+)$/i;
export const SPOT_KINDS = ['meadow', 'grain', 'potatoes', 'field', 'water', 'lane', 'by'];
const SEND = /^send\s+(.+?)\s*(?:->|\s+to\s+)\s*([^\s,]+)\s*$/i;
const GO = /^go\s+([^\s,]+)\s+to\s+([^\s,]+)(\s+with\s+(?:a\s+)?(?:light|lamp|torch))?\s*$/i;
const LIGHT_OUT = /^light\s+out\s+([^\s,]+)\s*$/i;
const DRUNK = /^(drunk|sober)\s+([^\s,]+)\s*$/i;
const BURN = /^burn\s+([^\s,]+)\s*$/i;
const IGNITE = /^ignite\s+([^\s,]+)(?:\s+for\s+(\d+(?:[.,]\d+)?)\s*(?:minutes?|min))?\s*$/i;
const PUT_OUT = /^put\s+out\s+([^\s,]+)\s*$/i;
const DECAY = /^decay\s+([^\s,]+)\s+(\S+)\s*$/i;
const RADIO = /^radio(?:\s+([^\s,]+))?\s*$/i;
// (small letters only: a speaker's name begins with a capital)
const IN_LANGUAGE = /^(en|cs):\s*(.+)$/;
const BARK = /^bark(?:\s+([^\s,]+))?\s*$/i;
const ANNOUNCE = /^announce\s*$/i;
const SOUND = /^(silence|sound|bells|hooves)\s*$/i;
const BELLS_OFF = /^bells\s+off(?:\s+(\d+(?:[.,]\d+)?))?\s*$/i;
const ROOKS = /^rooks\s+(?:(over|on)\s+([^\s,]+)|(off))\s*$/i;
const DREAM = /^dream\s+([a-z]+)\s*$/i;
const WAKE = /^wake\s*$/i;
const TRACKS = /^tracks\s+(?:from\s+([^\s,]+)\s+to\s+([^\s,]+)|(off))\s*$/i;
const CAR = /^car\s+(?:at\s+([^\s,]+)(\s+stuck)?|(off))\s*$/i;
const DRIVE = /^drive\s+from\s+([^\s,]+)(\s+with\s+(?:the\s+)?lights?)?\s*$/i;
const DAYS = /^days\s+(\d+)\s*$/i;
const VISION = /^vision\s+(off|\d+(?:[.,]\d+)?)\s*$/i;
const WAIT = /^wait\s+(\d+(?:[.,]\d+)?)\s*$/i;
const SONGS = /^songs\s+(on|off)\s*$/i;

// A building named in the story: { no } (a house number) or { name } (one
// picked, normalName).
export function placeRef(text) {
  const t = String(text).trim();
  return /^\d+$/.test(t) ? { no: Number(t) } : { name: normalName(t) };
}

// What `pick` takes: a number, or [oldest | first | newest | last | random]
// <type or tag>, or nearest <type or tag> to <place>. `what` is normalName'd;
// 'building' (or 'buildings') is any of them.
function parseWhich(src) {
  const t = src.trim();
  if (/^\d+$/.test(t)) return { no: Number(t) };
  let m = /^nearest\s+(.+?)\s+(?:to|near)\s+(\S+)$/i.exec(t);
  if (m) return { how: 'nearest', what: normalName(m[1]), to: placeRef(m[2]), toText: m[2] };
  m = /^(?:(oldest|first|newest|last|random|any)\s+)?(.+)$/i.exec(t);
  const how = { first: 'oldest', last: 'newest', any: 'random' }[m[1]?.toLowerCase()] ?? m[1]?.toLowerCase() ?? 'random';
  if (/\s/.test(m[2].trim())) throw new Error(`can't tell what "${t}" is: say oldest house, newest pub, random farm, nearest hospoda to farm, or a number`);
  return { how, what: normalName(m[2]) };
}

export function parseStory(text) {
  const rules = [];
  const branches = new Map(); // normalName -> { name, line, steps }
  const errors = [];
  const fail = (line, msg) => errors.push({ line, msg });
  const cond = (src, line) => {
    try {
      return parseExpression(src);
    } catch (err) {
      fail(line, `in the condition "${src}": ${err.message}`);
      return null;
    }
  };

  const all = [];
  const narrators = new Set();
  let branch = null;
  String(text).split(/\r?\n/).forEach((raw, k) => {
    const line = k + 1;
    const t = raw.trim();
    if (!t || t.startsWith('#') || t.startsWith('//')) return;

    const head = BRANCH_HEAD.exec(t);
    if (head) {
      const key = normalName(head[1]);
      branch = { name: head[1], line, steps: [] };
      all.push(branch);
      // (a second one of the same name is still read, for its mistakes, but never told)
      if (branches.has(key)) fail(line, `there are two branches called ${head[1]} (the first is on line ${branches.get(key).line})`);
      else branches.set(key, branch);
      return;
    }
    if (t === '::') {
      branch = null;
      return;
    }

    if (!branch) {
      const who = NARRATOR.exec(t);
      if (who) return void narrators.add(normalName(who[1]));
      const rule = RULE.exec(t);
      if (!rule) return fail(line, `outside a branch only rules go ("if … trigger Branch"), not "${t}"`);
      const expr = cond(rule[1], line);
      const at = rule[3] != null ? Number(rule[3]) + Number(rule[4] ?? 0) / 60 : null;
      if (at != null && (at >= 24 || Number(rule[4] ?? 0) >= 60)) return fail(line, `"at ${rule[3]}:${rule[4] ?? '00'}" is no hour of the day`);
      const when = rule[5] != null ? cond(rule[5], line) : null;
      if (rule[5] != null && !when) return;
      if (expr) rules.push({ expr, branch: normalName(rule[2]), target: rule[2], line, src: rule[1], ...(at != null && { at }), ...(when && { when }) });
      return;
    }

    let m;
    if ((m = IN_LANGUAGE.exec(t))) {
      // the line above in another language (steps that are read: text, not names)
      const last = branch.steps.at(-1), said = last?.kind === 'choice' ? last.options.at(-1) : last;
      if (!['say', 'choice', 'chronicle', 'end'].includes(last?.kind)) fail(line, `"${t}" goes under the line it translates`);
      else (said.in ??= {})[m[1]] = m[2];
    } else if ((m = SPOT.exec(t))) {
      // `meadow`, `meadow near farm`, `by farm`
      const src = m[2].trim(), by = /^by\s+(\S+)$/i.exec(src);
      const w = by ? [src, 'by', by[1]] : /^(\S+)(?:\s+(?:near|to)\s+(\S+))?$/i.exec(src);
      // (`water near footpath`: where a footpath comes down to it)
      const toPath = !by && /^(footpath|path)s?$/i.test(w?.[2] ?? '');
      if (toPath) w[2] = undefined;
      const what = w && normalName(w[1]);
      if (!what || !SPOT_KINDS.includes(what) || (what === 'by' && !by)) fail(line, `a spot is ${SPOT_KINDS.filter((k) => k !== 'by').join(', ')}, maybe near a place (spot louka = meadow near farm), or by one (spot breh = by pond), not "${src}"`);
      else branch.steps.push({ kind: 'spot', name: normalName(m[1]), what, ...(w[2] ? { near: placeRef(w[2]), nearText: w[2] } : {}), ...(toPath && { toPath: true }), line });
    } else if ((m = HOME.exec(t))) {
      branch.steps.push({ kind: 'home', name: normalName(m[1]), what: normalName(m[2]), who: m[3], label: m[4] ?? m[3], ...(m[5] && { decay: Number(m[5]) }), line });
    } else if (/^home\b/i.test(t)) {
      fail(line, `a home is written: home milada = house "Milada" "Dům Milady" (and maybe decay 0–3), not "${t}"`);
    } else if ((m = PICK.exec(t))) {
      try {
        branch.steps.push({ kind: 'pick', name: normalName(m[1]), which: parseWhich(m[2]), line });
      } catch (err) {
        fail(line, err.message);
      }
    } else if ((m = SEND.exec(t))) {
      const from = m[1].split(/\s*,\s*|\s+and\s+|\s+/i).filter(Boolean);
      branch.steps.push({ kind: 'send', from: from.map(placeRef), fromText: from, to: placeRef(m[2]), toText: m[2], line });
    } else if ((m = GO.exec(t))) {
      branch.steps.push({ kind: 'go', who: normalName(m[1]), whoText: m[1], to: placeRef(m[2]), toText: m[2], light: !!m[3], line });
    } else if ((m = LIGHT_OUT.exec(t))) {
      branch.steps.push({ kind: 'lightOut', who: normalName(m[1]), whoText: m[1], line });
    } else if ((m = DRUNK.exec(t))) {
      branch.steps.push({ kind: 'drunk', who: normalName(m[2]), whoText: m[2], sober: m[1].toLowerCase() === 'sober', line });
    } else if (/^go\b/i.test(t)) {
      fail(line, `a walk is written: go bohous to breh (with light), not "${t}"`);
    } else if ((m = DECAY.exec(t))) {
      if (!/^[0-3]$/.test(m[2])) fail(line, `decay ${m[1]} takes 0, 1, 2 or 3 (how far it's let go), not "${m[2]}"`);
      else branch.steps.push({ kind: 'decay', place: placeRef(m[1]), text: m[1], level: Number(m[2]), line });
    } else if ((m = BURN.exec(t))) {
      branch.steps.push({ kind: 'burn', place: placeRef(m[1]), text: m[1], line });
    } else if ((m = IGNITE.exec(t))) {
      const minutes = m[2] ? Number(m[2].replace(',', '.')) : null;
      branch.steps.push({ kind: 'ignite', place: placeRef(m[1]), text: m[1], minutes, line });
    } else if ((m = PUT_OUT.exec(t))) {
      branch.steps.push({ kind: 'putOut', place: placeRef(m[1]), text: m[1], line });
    } else if ((m = RADIO.exec(t))) {
      const off = m[1]?.toLowerCase() === 'off';
      branch.steps.push({ kind: 'radio', off, place: m[1] && !off ? placeRef(m[1]) : null, text: m[1], line });
    } else if ((m = BARK.exec(t))) {
      const off = m[1]?.toLowerCase() === 'off';
      branch.steps.push({ kind: 'bark', off, place: m[1] && !off ? placeRef(m[1]) : null, text: m[1], line });
    } else if ((m = ROOKS.exec(t))) {
      branch.steps.push(m[3] ? { kind: 'rooks', mode: 'off', line } : { kind: 'rooks', mode: m[1].toLowerCase(), place: placeRef(m[2]), text: m[2], line });
    } else if ((m = DREAM.exec(t))) {
      const dream = m[1].toLowerCase();
      if (!['herd', 'fire', 'fields', 'flood'].includes(dream)) fail(line, `dream ${m[1]}: herd, fire, fields or flood`);
      else branch.steps.push({ kind: 'dream', dream, line });
    } else if (WAKE.test(t)) {
      branch.steps.push({ kind: 'wake', line });
    } else if ((m = TRACKS.exec(t))) {
      branch.steps.push(m[3] ? { kind: 'tracks', off: true, line } : { kind: 'tracks', from: placeRef(m[1]), to: placeRef(m[2]), text: [m[1], m[2]], line });
    } else if ((m = CAR.exec(t))) {
      branch.steps.push(m[3] ? { kind: 'car', off: true, line } : { kind: 'car', place: placeRef(m[1]), text: m[1], stuck: !!m[2], line });
    } else if ((m = DRIVE.exec(t))) {
      branch.steps.push({ kind: 'drive', place: placeRef(m[1]), text: m[1], lights: !!m[2], line });
    } else if ((m = DAYS.exec(t))) {
      branch.steps.push({ kind: 'days', days: Number(m[1]), line });
    } else if ((m = VISION.exec(t))) {
      const much = m[1].toLowerCase() === 'off' ? 0 : Number(m[1].replace(',', '.'));
      if (much > 1) fail(line, `vision ${m[1]}: how much, 0 – 1`);
      else branch.steps.push({ kind: 'vision', much, line });
    } else if ((m = WAIT.exec(t))) {
      branch.steps.push({ kind: 'wait', seconds: Number(m[1].replace(',', '.')), line });
    } else if (ANNOUNCE.test(t)) {
      branch.steps.push({ kind: 'announce', line });
    } else if ((m = BELLS_OFF.exec(t))) {
      branch.steps.push({ kind: 'sound', what: 'bells off', on: m[1] ? Number(m[1].replace(',', '.')) : 5, line });
    } else if ((m = SOUND.exec(t))) {
      branch.steps.push({ kind: 'sound', what: m[1].toLowerCase(), line });
    } else if ((m = SONGS.exec(t))) {
      branch.steps.push({ kind: 'sound', what: 'songs', on: m[1].toLowerCase() === 'on', line });
    } else if ((m = JUMP_IF.exec(t))) {
      const expr = cond(m[1], line);
      if (expr) branch.steps.push({ kind: 'jump', expr, to: normalName(m[2]), target: m[2], line });
    } else if ((m = JUMP.exec(t))) {
      branch.steps.push({ kind: 'jump', to: normalName(m[1]), target: m[1], line });
    } else if ((m = CHOICE.exec(t))) {
      const last = branch.steps[branch.steps.length - 1];
      const option = { text: m[1], to: normalName(m[2]), target: m[2], line };
      if (last?.kind === 'choice') last.options.push(option);
      else branch.steps.push({ kind: 'choice', options: [option], line });
    } else if ((m = SET.exec(t))) {
      const expr = cond(m[2], line);
      if (expr) branch.steps.push({ kind: 'set', name: normalName(m[1]), expr, line });
    } else if (/^time\s+runs\s*$/i.test(t)) {
      branch.steps.push({ kind: 'timeRuns', line });
    } else if ((m = parseHour(t))) {
      branch.steps.push({ kind: 'hour', ...m, line });
    } else if ((m = parseWeather(t))) {
      branch.steps.push({ kind: 'weather', ...m, line });
    } else if ((m = SCHEME.exec(t))) {
      branch.steps.push({ kind: 'scheme', value: m[1].trim(), line });
    } else if ((m = ALLOW.exec(t))) {
      branch.steps.push({ kind: 'unlock', unlock: true, name: m[1].trim(), cap: Number(m[2]), line });
    } else if ((m = UNLOCK.exec(t))) {
      branch.steps.push({ kind: 'unlock', unlock: m[1].toLowerCase() === 'unlock', name: m[2].trim(), line });
    } else if ((m = END.exec(t))) {
      branch.steps.push({ kind: 'end', text: m[2]?.trim() ?? '', ...(m[1] && { photo: true }), line });
    } else if ((m = CHRONICLE.exec(t))) {
      branch.steps.push({ kind: 'chronicle', text: m[1], line });
    } else if ((m = DOTS.exec(t))) {
      branch.steps.push({ kind: 'dots', ...(m[1] ? { place: placeRef(m[1]), text: m[1] } : {}), line });
    } else if ((m = AT.exec(t))) {
      const nowhere = /^(nowhere|none)$/i.test(m[1]);
      branch.steps.push({ kind: 'at', place: nowhere ? null : placeRef(m[1]), text: m[1], line });
    } else if ((m = CROWD.exec(t))) {
      branch.steps.push({ kind: 'crowd', on: m[1].toLowerCase() === 'crowd', line });
    } else if ((m = SAY.exec(t)) && !/^(if|set)\b/i.test(t)) {
      branch.steps.push({ kind: 'say', speaker: m[1], text: m[3], line, ...(m[2] ? { place: placeRef(m[2]), placeText: m[2] } : {}) });
    } else {
      branch.steps.push({ kind: 'say', speaker: null, text: t, line });
    }
  });

  // every branch named must exist
  const check = (key, name, line) => {
    if (!branches.has(key)) fail(line, `there is no branch called ${name}`);
  };
  for (const r of rules) check(r.branch, r.target, r.line);
  // seen(Name) in any condition
  // the names picked, so exists( ), send and burn only name those
  const picked = new Set();
  for (const b of all) for (const st of b.steps) if (st.kind === 'pick' || st.kind === 'home') picked.add(st.name);
  const homeNames = new Set();
  for (const b of all) for (const st of b.steps) if (st.kind === 'home') homeNames.add(st.name);
  // the spots out on the map: where lines are said (at, dots, @), not buildings
  const spots = new Set();
  for (const b of all) for (const st of b.steps) if (st.kind === 'spot') spots.add(st.name);
  for (const b of all) for (const st of b.steps) if (st.kind === 'pick' && spots.has(st.name)) fail(st.line, `"${st.name}" is a spot already, a building needs another name`);
  const placeOk = (ref, text, line) => {
    if (ref.name && spots.has(ref.name)) fail(line, `"${text}" is a spot out on the map, not a building`);
    else if (ref.name && !picked.has(ref.name)) fail(line, `"${text}" is no house number and nothing picked (pick ${text} = …)`);
  };
  const whereOk = (ref, text, line) => {
    if (ref.name && !picked.has(ref.name) && !spots.has(ref.name)) fail(line, `"${text}" is no house number, nothing picked and no spot (pick ${text} = …, spot ${text} = …)`);
  };
  const seenIn = (e, line) => {
    if (!e || 'num' in e || 'var' in e) return;
    if ('exists' in e) return placeOk(e.exists, e.name, line);
    if ('seen' in e) return check(e.seen, e.name, line);
    seenIn(e.a, line);
    seenIn(e.b, line);
  };
  for (const r of rules) { seenIn(r.expr, r.line); seenIn(r.when, r.line); }
  for (const b of all) for (const st of b.steps) seenIn(st.expr, st.line);
  for (const b of all) {
    for (const s of b.steps) {
      if (s.kind === 'jump') check(s.to, s.target, s.line);
      if (s.kind === 'send') { s.from.forEach((r, k) => placeOk(r, s.fromText[k], s.line)); placeOk(s.to, s.toText, s.line); }
      if (s.kind === 'go') { whereOk(s.to, s.toText, s.line); if (!homeNames.has(s.who)) fail(s.line, `"${s.whoText}" is nobody's home (home ${s.whoText} = …)`); }
      if ((s.kind === 'lightOut' || s.kind === 'drunk') && !homeNames.has(s.who)) fail(s.line, `"${s.whoText}" is nobody's home (home ${s.whoText} = …)`);
      if (s.kind === 'burn' || s.kind === 'ignite' || s.kind === 'putOut' || s.kind === 'decay') placeOk(s.place, s.text, s.line);
      if ((s.kind === 'radio' || s.kind === 'bark') && s.place) placeOk(s.place, s.text, s.line);
      if (s.kind === 'rooks' && s.place) whereOk(s.place, s.text, s.line);
      if ((s.kind === 'car' || s.kind === 'drive') && s.place) whereOk(s.place, s.text, s.line);
      if (s.kind === 'tracks' && !s.off) { whereOk(s.from, s.text[0], s.line); whereOk(s.to, s.text[1], s.line); }
      if ((s.kind === 'at' || s.kind === 'dots') && s.place) whereOk(s.place, s.text, s.line);
      if (s.kind === 'say' && s.place) whereOk(s.place, s.placeText, s.line);
      // (`by pond`: not a name picked, so a type – the storyteller checks it)
      if (s.kind === 'spot' && s.what === 'by' && s.near.name && !picked.has(s.near.name)) {
        s.byType = s.near.name;
        delete s.near;
      }
      if (s.kind === 'spot' && s.near) placeOk(s.near, s.nearText, s.line);
      if (s.kind === 'pick' && s.which.to) placeOk(s.which.to, s.which.toText, s.line);
      if (s.kind === 'choice') for (const o of s.options) check(o.to, o.target, o.line);
    }
  }
  return { rules, branches, errors, picked, spots, narrators };
}

// {name} in a line: a variable's value (or the town's name for {town}).
export function fillIn(text, lookup, town) {
  return text.replace(/\{([^}]+)\}/g, (all, name) => {
    const key = normalName(name);
    if (key === 'town') return town;
    const v = lookup(key);
    return v === undefined ? all : String(Math.round(Number(v) * 100) / 100);
  });
}
