# Dědina

A little black-and-white isometric city builder. Plain JS, no build step.

## Running it

```
python3 serve.py
```

Then open http://localhost:8173. The city saves itself in the browser; **New map** starts over, after you pick the new town's name, lakes, forests, hills and water (none, a stream, a river, or a river with streams). The hills' slider is dashed towards Hory (mountains): they can be picked, but a village hardly fits among them.

The game opens on the **main menu** (`src/ui/mainMenu.js`): the game's name underlined by the
pen, as on the cover, and a column of words at the left (at the bottom on a phone) over the map,
which drifts slowly behind it – the saved town (nothing is built and nothing burns while it's
up; its people go about as ever), or on a first visit a little village with a church put up for
the picture (never saved). **Pokračovat** (once it's begun) goes on with the story, **Hrát** starts it from its beginning (the
showcase, below), **Sandbox** is the free game: the saved town (its name written under it), or the
first time a map rolled at random (another is made with New map in the Menu), **Otevřít ze souboru** opens a town from a file, **Nastavení** opens the Settings in the column's place, **Ukončit hru** (only in the desktop app) closes the game, and **Poděkování** the credits. **↑ ↓**
go from word to word, **Enter** picks one. From the town, **Hlavní menu** in the Menu (≡) goes
back to it (Esc only puts things away, it never leaves the town); come from the sandbox, the
column starts with **Pokračovat** back into it, in Sandbox's place, and the story's own is
**Pokračovat v příběhu**. A new map, a town opened from a file and
another language picked in the town go straight into the town; another language picked in the
main menu comes back to its Settings. With **`?dev&testing`** in the address
(http://localhost:8173/?dev&testing) the main menu is skipped altogether and the game opens straight
in the town, as it did before there was one (a first visit plays the new map at once); Hlavní
menu in the Menu still opens it. **`?dev`** alone brings out what's only for making the game:
`window.cmd` in the console, the time, fire and kecy menus beside the chronicle, the
Catalogue of drawings on `\`, and the game's own **console** on the key above Tab (`` ` `` on an
English keyboard, `;` on a Czech one; `src/dev/console.js`): cmd's commands typed without the
`cmd.` (`story.goto('Vecer')`, `weather('rain')`, a bare `story.times` does it), or without
the brackets (`weather.rain`, `place house 20 20`), what fits
offered as you type with its line of the help (Tab takes it), `help` / `help story`, ↑ ↓ for
what was typed before. A player without it meets none of them. Without `?dev` the console opens
when its key is held for 3 s; `devmode` typed there turns the rest on (and puts `?dev` in the
address), and `devmode` again, or the last drawing beside the chronicle, off.

**Settings** (`src/ui/settingsPanel.js`) is one panel, in the main menu or under the Menu's
Nastavení in the town: the sound's three levels (all of it – down to nothing, the sound off –
the nature (the bells and the radio with it), the pencil, buttons and voices; pen-drawn sliders, as in New map), the language, the colour
schemes and full screen. A first visit asks only the language, on the opening cover; the rest
waits in Settings.

The UI's boxes and controls are built from shared pieces, so a change in one place reaches them
all: boxes come and go with `src/ui/motion.js`, have pen frames from `sketchFrame.js` and marks
on their controls from `penMarks.js` (underlined when pointed at or in keyboard focus,
`.choice` ticked when picked, `.toggle` boxed and crossed while on); a box of settings is a
`.panel` with a `.panel-head`, `.setting-row`s and a `.panel-foot` (`styles.css`, Panels), its
sliders `sketchSlider.js`. What a drawing does is said in a small bubble like the talk's, pointed
at it, never the browser's tooltip: `data-hint="…"` (and `data-hint-key="Tab"`) on the control,
`hint.js`.

## Controls

Full list of tools, keys and gestures: [docs/controls.md](docs/controls.md). In short: everything
you can build is in the **Build** menu (along the right edge: tabs of what a village has – houses,
the village's own, farms, faith, ways, fields, parks, small buildings and trimmings – each a
drawer of drawings, three across, the name in a bubble when pointed at); pick a tool, click to place it, Esc puts it down. Zpět/Znovu, Erase, the
camera and Terrain sit along its bottom. On a phone, tap once to preview and again to confirm.

## How it works, roughly

- Every building is built as what it is – a house, apartments, a panel block, a Jednota, a
  hospoda – and stays that way; to have something else there, take it down and build anew.
  Clicking a building opens nothing for now (its card is put away, `CARD` in
  `src/tools/inspect.js`); while a line of talk waits, a click anywhere goes on with it and opens nothing. Clicking a road, path, railway, fence, wall or trees does nothing: Erase
  removes them, and ⌘Z brings back what was removed.
- A house taken in hand comes a little askew – each one a few degrees another way – so a
  village laid out in the fields doesn't stand in ranks. It stands where it's put and as it's
  turned, by a road too; with **Natáčet k cestě** on (Settings, Budovy; off to begin with) a
  building brought near a road turns to face it and lines up with it (`src/tools/align.js`) –
  the bus stop always does. Nothing being placed jumps: turning to a road, fitting to a neighbour's
  wall, a turn with **Tab**, a station hopping to the next dot, it glides there in a moment,
  while it still keeps right under the pointer (`settler` in `src/ui/motion.js`).
- Not everything needs a road. Homes, shops and offices, services, landmarks and the
  cemetery do fine with just a footpath within a dot and a half: their people walk or
  cycle, and they face the footpath; so do a statek and a stodola. Industry, mines, the big
  farms and stations still need a road.
  Buildings without a road keep their surroundings (gardens, trees, a plaza) but never get a
  car park or garages.
- A building nothing reaches (no road, or for those above no footpath either) gets a planner's
  pencil note on the map: a short stub of road from its door that breaks off into nothing.
  It's faint all the time and firmer while a building or road tool is in hand; it goes when a
  road (or footpath) reaches the building, and never shows in a photo. `cmd.roadMark('query')`
  or `'cross'` switches to the other hands tried (`src/render/roadMarks.js`).
- Neighbouring apartments and shops facing the same road often share a wall and form a
  street front; panel blocks join into one long block built in sections.
- **Small things** – the boží muka and crosses, the well, the bench, the tree, the pond and the
  bus stop – have no plot or garden: each takes only the ground it's drawn on, so it goes right
  up to a house, a wall or a road's edge, stands where it's put – not lined up along the road,
  only the bus stop goes to its edge, facing it –, turns any way (scroll, **Tab**) and
  gets no house number. A tree planted in a field keeps no clearing: the crop grows up to it. A park is made of them: trees, benches, a pond, and the footpaths the
  player draws through.
- **Strom** (Prostranství) plants one tree where it's put, its trunk all it takes, so trees go
  in a row along a road or right by a wall: **Space** steps through a linden, a poplar, a
  spruce and a young tree.
- The **Rybník** (Parky) is the water alone, lying on the ground: **Space** steps
  between the concrete požární nádrž with its railing and ramp and the rybník with its rushes,
  and the **Koupák** beside it is the big one.
- **Boží muka a křížek** (Památky, beside the chapel): **Space** steps through a granite boží
  muka with its niches, a cast-iron cross on a stone plinth and a wooden cross under a little
  tin roof.
- The **Landmarks** group has the old town (a chapel, a church, a town hall in three sizes, a
  war memorial, a castle) and the new one (a stadium or Sokol hall, and a TV
  tower or lookout, which only goes on a hilltop). A church sometimes appears by itself in a
  big enough neighbourhood without one. A church stands on its own in the grass, as the houses do, and
  nothing round it: a **Hřbitov** (in Víra, after the church) can go beside it – rows of graves,
  a lime alley, a mourning chapel at the back; **Space** steps between one walled all round,
  one open to the fields, and the old village one: no wall, no rows, the graves scattered
  among a few old trees, a little room for the last rites at the back of some, a cross on others.
- With the farms, **Balíky sena**: round bales of hay lying on their sides, to set out on a
  meadow, one at a time and each turned its own way, as close together as you like.
  (There is no mowing in the game's year yet: they lie where they're put.)
- With the farms too, the **Včelín**: a long low hut on a dry-stone footing, its front a wall
  of hives in two rows under a strip of little windows – or (**Space**) hives out in the open,
  one to three storeys each, on a plank across two legs.
- With the houses, the small things of their yards, each set down by itself: a shed, an
  outhouse (kadibudka), and a washing line (**Space**: the washing hung out
  on it, or bare).
- **Občanská vybavenost** also has a house of culture and a cemetery. **Prostranství** has
  the pieces a park or a náves is made of, each size a building of its own, in their looks (**Space**):
  trees, a pond, a football pitch (the kids' one or a full one, lying on the ground, turned any
  way; people come to stand about on it), a village well (a small thing: a rumpál, or a pump on a concrete ring or a stone slab;
  people stop by it a moment), the village loudspeaker (a small thing: a pole with two horns or
  four; the announcements play only while one stands), a street lamp of its own (for a path or
  the náves, lit at night as the street's are), a noticeboard, a phone box, a bench (a small thing: the park one with cast-iron sides, the
  concrete one of the 70s náves, a plank on two stumps by a chalupa; people sit on it a while),
  and, locked for the story, a playground (a small thing too: a sandpit with swings, a slide
  and a seesaw, or the sídliště one round the steel rocket) and the town's garden and forest
  park on their lots. The greens, the paved squares and the summer cinema are no longer
  offered; the **Socha** (Víra) is what stood on a square, a small thing: St John of
  Nepomuk, a Marian column or a kašna. The ČSAD bus station is in **Doprava**.
- A park only gets walkways where people can come in: a footpath reaching it, a street
  (sidewalks) or lane along it, or a neighbouring park that has a way in. One way in runs to
  a loop, two curve into each other, more meet at a little plaza; with none it stays a plain
  green. People walk the walkways as drawn.
- Each building gets a random seed, so it always looks the same, but **C** / **Change look**
  rerolls it.
- People walk, cycle or drive, depending on distance. Cyclists use footpaths and roads and take
  about a third of the trips that would otherwise be by car (`bike` in `src/config.js`).
  Roads that hit the map edge let people leave and visitors come in.
- Every car is one car for good: whoever drives to the shop parks in a free stall of its car
  park – or, with none free or none there, pulls in to the roadside by it and leaves it standing
  there, a car's length from the next, and walks from it to the door (and back to it later) –
  and later drives off in that same car. A house's cars stand at home between drives; visitors bring theirs and take
  them away again. Parked cars are kept with the town and show in photos (`src/sim/cars.js`).
- Trucks (a cab and a trailer) belong to industry and the big farms (JZD, Státní statek): most
  runs export goods off the map through a road exit and come back later, the rest go to other
  industry or a big farm. Delivery trucks also drive in from outside, to the same – never to a
  shop or a pub. See `trucks` in `src/config.js`.
- Small birds (tits, swallows: specks) fly over now and then, a few at a time, in bounding flight, with
  faint shadows on the ground below: as many as the bird song has, fewer in rain and none at
  night (`birds` in `src/config.js`, `src/sim/birds.js`).
- More live in the trees – the forests', the town's and those in gardens and yards: a few together in a crown, unseen, then
  off together in a short hop to a tree near by – the more trees, the more birds (`birds.trees`;
  `cmd.spawn('treeBirds')` sends them all off now).
- As night comes the map is rubbed over with the side of a pencil, darkest in the small hours; lamps, lit
  windows and headlights are left out of it. How much at which hour is `DAY.light` in
  `src/render/shadows.js`, the lights `NIGHT` in `src/render/lights.js`.
- The countryside sounds different through the day: in the morning a waking village, from noon
  the June forest, at night crickets and the open fields, each passing slowly into the next
  (`src/audio/birds.js`, `src/audio/night.js`).
- While a church stands, its bells ring at noon and at six in the evening, about forty seconds
  of the peal, then dying away (`src/audio/bells.js`, under the nature's level; `cmd.bells()` rings them now).
- Now and then a song plays from a radio in a house – heard only near it, from its side of
  the screen – or from the village loudspeakers, while one stands (**Obecní rozhlas**): every day
  at noon, after the bells if they ring, and rarely by itself, heard all over the village,
  loudest by the nearest pole, the further ones' echo after it; with none standing, nothing
  is announced (`src/audio/radio.js`; the dev Rádio menu, `cmd.radio(4)` / `cmd.announce()`, and the
  story's `radio` and `announce`).
- A herd can trample by unseen (the story's `hooves`; `src/audio/hooves.js`, `cmd.hooves()`).
- A dog barks where the story has it (`bark statek`; `src/audio/dog.js`, `cmd.bark(4)`, the dev
  Rádio menu).
- A building can be let go (0 kept … 3 falling down): its windows broken and boarded up, holes
  in the roof, the plaster fallen off its walls in patches and cracks over the windows, the
  chimney broken off, the fence falling apart and the garden grown over with
  weeds and saplings – drawn only, whoever lives there stays (`src/render/decay.js`; the story's
  `decay farm 3`, `cmd.decay(4, 2)`; in the showcase Bohouš's statek stands so). In the
  sandbox **Poničit** (the hammer) beside Erase does it by hand: each click on a building one step
  worse, and from the worst back to kept (⌘Z takes a blow back; locked in the showcase).
- Whoever speaks in the story or the kecy is heard as a murmur of syllables in their own
  kind of voice (deep, old, regular, woman, kid: `story/voices.txt`, `src/audio/voice.js`;
  tuned in `labs/voice-lab.html`), under the pencil and buttons' level.
- Buses (one long box) call at up to four bus stops, wait a few seconds at each, turn round at a
  dead end and leave the map. See `buses` in `src/config.js`.
- Cars slow down on crowded roads (`traffic` in `src/config.js`). Pedestrians and cyclists
  aren't held up by them: a car stops for someone crossing the road in front of it, and goes by
  someone walking along it or standing in it a little over to the side (on a lane, two cars
  meeting each keep over the same way). At a junction a car turns in one curve, and out of a
  driveway onto the road. A car (a bus, a lorry, a cyclist) comes round to a new direction only
  as its outline is drawn anew, in the same beats as everything moving on the map. The stats
  panel shows how well traffic flows.
- The look is fixed, modelled on instrument approach charts: thin white lines that keep
  their width at every zoom. The map warp and annotations are set in `src/render/style.js`.

## The story and the chronicle

The town comes with a story, told in a dialogue window (bottom left) as the town grows. It is
written in `story/story.txt`, a plain text file of rules and branches of dialogue:

```
if house > 5 trigger IntroDialogue

::IntroDialogue::
Grandma: So in this village there were five houses and not much else.
> Ask about the geese -> Geese
> Say goodbye -> Goodbye
::
```

How to write it, and everything a rule can count, is in [`story/README.md`](story/README.md).

**The showcase** (`src/story/showcase.js`, plan in `docs/showcase-plan.md`) is a short game for
a laptop at a stand: **`?showcase`** in the address. **Hrát** in the main menu plays the same story off the stand: the
Menu leads back to the main menu (its place kept), nothing starts again by itself, and the
closing sheet's button goes to the main menu. It is told
from its own `story/showcase/` (`unlocks.txt`, `story.txt`, `kecy.md`), keeps its own save, and
starts on `story/showcase/map.json`: a pond off to one side for the village to grow round, a
narrow road winding in to it from the map's edge, woods to the north and wild meadows, laid out in
`tools/showcase-map.mjs` (run it again after changing the layout). It goes straight into the town, starting with two cottages and nothing else (the Build menu shows just them); the first talk, at Jiřina's, opens the large house, grain, the footpath, a bench, a well and trees; the Ohrada opens after the evening at the pub, and the night waits for a bit of it drawn. The first cottage built is Jiřina's, the next
Milada's; Václav's is the large one (house-wide) opened after. A home the story named, once
built, puts the tool down and leaves the Build menu folded: opened again, its tile reads the
next one's name (Dům Milady). The eraser leaves the story's own buildings be (a `home`, a
`pick`): it doesn't take them, so their place never opens again. Pointed at, a home the story
named tells whose it is over its roof (Dům Jiřiny, Hospoda Hynka), as a hill tells its name.
Talk bubbles and the three dots hang over a building's roof, not the middle of its plot. Its
story sets `tutorials` on: for a first game the new dot is bigger, the first building in hand
has a talk bubble over the dock's options saying their keys (Tab or the wheel turns it, Space
gives it another look), and the clock's time is out a
while when it first shows (`src/ui/tips.js`).
The cottage's tile reads whose house it will be (Dům Jiřiny) – the story's `home`.
The showcase is told by the clock: its day is eight minutes long, a clock beside the
town's name shows the hour – a face drawn in the pen, with no figures (pointed at, the time
written beside it, 7:42), its hands grey while it stands –, and each scene comes at its hour if what it needs is built; if
not, the clock stops and the Build menu beats on what's wanted till it is. Meanwhile the
village is the player's to see to, and the clock, clicked, winds on to the next scene once
it's ready (rules `at 10:00 when …`, story/README.md). Scenes that need nothing built come
straight after the one before; while a scene is talked the clock stands by itself,
and it goes on when the talk is over. The story's people walk to where each scene
is – from where they were last seen, the scene before, or else out of their door – and come
into sight on the way from there (the dots come once they're there); when it's over they're
gone. For a scene told by the clock they set off early enough to be there at its hour, so the
player sees where it'll be (not while the clock waits for a building). Nobody stands in the
water, nor walks across it: where it lies in the way they go round by the shore. They keep to a footpath or lane that runs their way, even when it's
a good deal longer than across, and go over the grass only to it and from it (or all the way,
with no path that way); off it they don't walk quite straight. They stand a moment out of the
door and at it before going in, get going and slow down as people do, and round the corners.
From far off they go out of sight a moment and come into it further along the way, rather
than leaping along it.
After the pub (Vecer) Bohouš walks drunk – from one side of the way to the other, by fits and
starts, now and then stopping – and in the
night (Noc) he goes down to the pond like that with a torch, and there it goes out. Nobody
narrates: three dots come up over a cottage (the story's `dots`; at the screen's edge while it's
off it), and clicked, the villagers talk there, their lines written down one sheet over the house (each line MARIE: "…", as in a script, the older lines faint; the oldest lines left out where it would reach past the top of the screen; when the talk ends, the sheet fades away); each talk clicked through opens the rest: `allow house 3` lets three stand, and rules can count fields (`largest_field`).
Nothing on screen says what to do next; the Build menu shows it in the pen: a dot of ink beats
in the corner of a tile just opened (and on its tab, and on the Build button while folded) until
it's picked, a tally stroke stands for each building still allowed, and with none left the tile
is struck through. `cmd.story.counts()` (with `?dev`) shows what the rules see.
While the story talks, the Build menu is put away; it comes back when the talk is over. The
village's own kecy don't come up in the showcase. The camera opens only at the very end
(`end with photo`): the photo drawn then has a **Konec** button, which
ends it; put away with × instead, the player goes on taking photos.
The story's `end` brings up a closing sheet (`src/ui/endSheet.js`): the town's name, the story's
last line and a thank you. Its **Hrát znovu**, or 45 s left on it, starts the showcase
again; so does the stand left untouched for 2 minutes once the story has begun (`SHOWCASE` in
`src/story/showcase.js`).

At the stand the Menu (≡) holds **Začít znovu** (the showcase from its beginning) and **Nastavení**, for the
language above all (a story line cut off by the switch is told again from its start).
At the stand: **Ctrl+Alt+R** starts the showcase again from the beginning (from anywhere, the
main menu too), **Ctrl+Alt+S** leaves it for the main menu and the free game. With `?dev`,
`cmd.story.goto('Branch')` jumps to a scene, even in the middle of another (that one is broken
off), the ones before it taken as told (what they open opened), and `cmd.story.times()` lists when each scene began, had its dots clicked and ended, to
time a playtest. While the showcase's story is still going, the village's own kecy keep quiet,
and the print of a photo has no download button (`export` is locked); the camera's Take button
works without placing the photographer first.

The story sets the time and the weather: `hour 19` turns the day on to seven in the evening over a
few seconds (`hour 19 hold` keeps it there; while people talk it stands anyway), `weather mist hold` brings mist and keeps it; in
`unlocks.txt` the same lines say how a town begins. Otherwise the day runs on (30 minutes long,
from 8:00) and the weather changes by itself. Its tab stays in it across reloads; a visitor can't leave for the main menu
(`lock main_menu`).
Each branch is told once per town. What has been told is kept with the town. Click the window,
anywhere on the map with nothing in hand, or press **Enter**, to go on (a choice waits to be picked).

The **book** beside the town's name opens the town's **chronicle**. Three thumb tabs on its
edge (along the top on a phone) open its parts:

- **Kronika** – the houses (each of the first ten, with where it stands – by the church, by the
  river – then round numbers of them), every first (the first road, the first panel block, the
  railway arriving), every landmark, the residents passing round numbers, a new name, whatever
  the story writes in it (`chronicle:` lines, set as paragraphs), and the last five photos taken
  (`chronicle.photos` in the config; older ones go, prints and all), pasted in with corner mounts
  under their day. A ribbon lies in the newest pages.
- **Fotografie** – the photos again, two to a page, each captioned with the village's name. The
  prints are kept in the browser's IndexedDB, apart from the save (`src/ui/prints.js`); a
  downloaded city carries them along.
- **Stav obce** – the ledger: the town as it stands today, written out by hand as a municipal
  register would have it – a rubric in the ruled margin and the number in words ("Lidé –
  šedesát", "Domy – padesát šest", "Práce – sedm"), then what stands in the village, one thing
  a line ("dva kostely", "škola"). Noughts are left out unless they are the news. It is counted
  afresh each time (`src/ui/ledger.js`) and never saved.

The book opens on the tab last open, or on the newest pages of Kronika when something was
written since it was last read; a dot on the book says so, and a pencil stroke in the margin
marks what is new. **← →** turn the pages; the page numbers stand in the outer corners.
The Building card writes its numbers in words too (`src/core/numberWords.js`).

## Free placement

Buildings and ways stand anywhere, not on a dot grid. Positions are floats in world units (one
unit = a house's plot); terrain (water, height, rock, slope) stays a raster read by position.
`src/core/spatial.js` (`SpatialIndex`) answers `at(x, y)`, `near(x, y, r)` and
`overlapping(polygon)` for structures, features and network segments.

- A building is `{ id, no, type, x, y, angle, seed, data }`; its outline is the footprint
  rectangle turned by `angle`. Near a road it snaps to the road as drawn: front to the road's
  direction, its walls a small step off the road's edge (a little more or less by seed), so
  houses line a street with a shallow garden in front; a small thing (`small`) has no plot, its
  outline is its body, and it stands where it's put (only one that `needsRoad`, the bus stop,
  goes right to the road's edge). Tab turns a quarter, Alt turns freely.
- Its body is what it stands on, not all it covers: its walls, a tower, a lamp's post, a
  shed's low roof – in a few rectangles where they leave ground free (a church's corner beside
  its tower, a farm's yard), a small thing's in one (`structures/bodies.js`, made by
  `node tools/bodies.mjs`). Eaves and canopies may reach over a way or a neighbour.
  `collisions 1` in the dev console (`cmd.collisions(1)`, `?dev`; `0` hides it) draws the
  bodies, plots and the ways' bands over the map.
- Valid when its body touches no other building and no way (roads, footpaths, railways as
  drawn, with their width), its walls no water (by a lake's shore or a river's bank as drawn,
  terrain/lakes.js: a house goes right down to the water, its garden to the shore), and the ground under it isn't too
  steep; a bus stop (`needsRoad`) only where a road takes it. A building put across a way has
  the way bent round it; a small thing put over a way's edge is stepped off it instead, just
  clear of the edge – a way never bends round a bench. Only types with a
  `canPlace` rule of their own (stations, the TV tower) still stand on the dots. Access is the road point nearest
  its front within `CONFIG.access.reach`; facing is set once when built.
- Same-`join` buildings side by side (angles within a few degrees, gap under ~0.1) share a wall.
- Ways (`src/roads/ways.js`, `curves.js`) are drawn point by point; people walk them via
  `src/sim/wayGraph.js`. What's drawn is laid as near as it can be rather than refused
  (`src/roads/nearest.js`): bends too tight for the kind are driven wider, as a cart would turn,
  a building in the way is gone round, and a stroke into what it can't cross is laid up to there;
  the map marks where and why for a few seconds. Parks and squares are rectangles fitted to the roads by `lots.js`.
- What happens where something new meets something there (refuse, join, gap, cut, go round) is one
  table, `src/roads/rules.js`: a new kind of way or field is a new row there, not a change in every file.
- Saves from before free placement aren't converted: the game says so and opens New map.

## Tests

```
npm test
```

(the same as `node --test tests/*.test.js`). No installs needed (Node 22 or newer). They cover the story script, park entrances and walkways,
bridges, the chronicle and its ledger, numbers in words, on small made-up towns (`tests/helpers.js`).

## Where things live

- `structures/` – the buildings (one file per type, registered in `index.js`)
- `features/` – trees and other nature bits
- `src/config.js` – most of the numbers worth tweaking
- `src/theme.js` – colours
- `src/render/` – drawing (`painter.js` has the drawing API at the top)
  - `renderer.js` – the map's set-up and frame loop; its methods by topic in `renderer/`
    (terrain, networks, objects, plots, light, nature, movers, view)
  - `gl/` – the map drawn with WebGL: each layer a picture of its own, all laid on the one
    canvas `#map` by `gl/stage.js` (the ground's laid together once, kept until it changes)
- `src/sim/` – people, the chronicle, the church that builds itself
  - `agents.js` – the people and vehicles; its methods by topic in `agents/`
    (leisure, transit, trips, movement)
  - `birds.js` – birds flying over, each with its position and velocity (`steer()` is where a
    flock's rules would go)
- `src/core/world.js` – the town itself; its methods by topic in `world/` (networks,
  placement, access, structures)
- `src/story/`, `story/` – the storyteller, and the story it tells
- `tests/` – see Tests above
- `docs/` – design notes and plans (the pen sketch, WebGL, weather, reviews)
- `labs/` – dev pages that each try out one part of the drawing live, with knobs (the pencil,
  houses, people in photos, the street lamps, the speakers' voices, the dreams and omens)
- `src/roads/`, `src/tools/`, `src/ui/` – what they say
- `desktop/` – the game as a desktop app (Electron), see its README
- `tools/postcards/` – postcards for the stand, 18 to a sheet of A4 (or one A6 postcard, `$CARD=a6`, `one.mjs`; `qr.mjs` draws its QR code): `shoot.mjs` builds villages
  (`villages.mjs`) and takes their pictures in the game, from above and with photo mode;
  `sheet.mjs` lays the 18 picked in `press/postcards/cards.json` out as two PDFs, the fronts
  (each with its village's name) and the backs (`faces.mjs` draws both, `card.mjs`: the sizes and what the back says),
  for a paper of their own: the game's taken out of the pictures (`$PAPER=game` keeps it);
  `motifs.mjs` takes the sheet's cards one by one, each to its own recipe (the village, what
  is built for it, where it's taken from and when), the numbered candidates among them;
  `camera.mjs` is what both take pictures with

**New building:** copy a definition in `structures/residential.js`, change the id/name/hotkey,
and add it to `STRUCTURES` in `structures/index.js`.
