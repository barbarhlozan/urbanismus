# Feedback to do

Notes from playing the showcase, to be worked through later. Each item goes
when it's done (the lasting rule into the README), and this file with the
last of them.

## Plan

In this order, each step its own commit, `npm test` and a look in the game
(Playwright, `?dev&testing`; the showcase's scenes with
`cmd.story.goto('…')`) before the next.

1. **Quick fixes** – small, sure, one file or two each:
   - the refused marks cleared when a way's tool is put down or picked up
     (`refused = null` in `enter()` / `exit()`, `src/tools/network.js`);
   - `unlock settings` in `story/showcase/unlocks.txt`, after looking over
     what Settings offers at the stand;
   - `camera.maxZoom` 4 → 6, then a look close up (pen, hatching, people,
     bubbles, the talks' zoom) and at the frame time there;
   - a line of talk goes on with a click anywhere on the map (not on the
     controls), that click building nothing: where the map's click is
     handed out (main.js, the input's `onClick`), first to the talk if a
     line waits;
   - the first building in hand shows two bars over the dock: the second is
     the first game's `turn` tip (`src/ui/tips.js`, `.tip-card`: the dock's
     Turn and Another look drawn large with their keys, till one is tried
     or it's built) – meant, but next to the new Build menu it reads as an
     old copy of the dock. Instead: a talk bubble at the dock's options, as
     the camera's at the end (`pointOut`, `src/ui/hint.js`), its keys in
     words ("Tab / kolečko – otočit, mezerník – jiný vzhled"), or none.
2. **Room round things** (`src/core/world/placement.js`,
   `tools/bodies.mjs`) – one change, as they bear on each other:
   - `MARGIN` 0.04 → 0.01 and the bodies made again; a small thing's body
     only what stands on the ground (its post, its trunk); the church's body
     fitted to its walls and tower;
   - `WAY_CLEAR`, `BANK_CLEAR` smaller (0.02?);
   - a small thing over a way's edge slid off it to just clear of it, or
     refused – never a detour (`freePlacement`: no `detoursFor` for
     `def.small`);
   - tests: a lamp by a road, a bench against a wall, the church by water,
     a bench put on a road's edge leaving the road as it was; then the
     drawing looked at (no road's edge through a wall, no eaves through a
     neighbour) and people still getting by.
3. **A house turned in hand** – found: a building at a free angle is drawn
   as the nearest of its four quarter-turned views, tilted by the rest
   (`ghostAt` in `src/render/overlay.js`: `rotation = round(angle / 90°)`,
   `freeTilt`), so each time the turn passes 45° it's another view – drawn
   anew, to the eye. First pictures of it every 5° to see how much each
   jump is; then either keep the view it started in for longer (switch only
   past 45° plus a margin, so it doesn't flicker back and forth), or the
   glide (`settler`) easing the switch. Built houses are drawn the same way,
   so the map shows it too.
4. **The night's dream** – the showcase's Noc looked at frame by frame:
   - Bohouš's bubble after `light out` (the actor gone: the bubble goes
     with him, or the line's said in the dark from where he stood);
   - the dream's edge (`src/render/dreams.js`): the beat smaller and
     slower, the changes eased every frame instead of the `boil` ticks,
     `vision` coming in and going more slowly; the backdrop blur's cost
     measured while it changes.
5. **The buildings' drawing** – measured first (below); worked on only if
   that layer is the cost.

Waiting on a decision (not in the plan yet): a fence following a way; ways
drawn only by dragging.

## The notes

- **A small thing doesn't bend a way.** A bench, a tree, a well – any small
  thing (`def.small`) – put down by a road or a footpath, its body over the
  way's edge, now bends the way round it: `World.freePlacement` passes a
  way across the body to `detoursFor`, and `placeStructureAt` lays the bend
  (`layDetours`, `src/core/world/placement.js`). The way should keep its
  shape. For a small thing, instead: slide it off the way to just clear of
  its edge (along the way's normal, as far as `wayClear` needs), or, if it
  can't go there, refuse it with the reason. Houses and other buildings keep
  their detours.
- **The church takes too much room.** By water or a road it's refused (or
  bends the road) well before its walls would touch. Its body in
  `structures/bodies.js` is `[-0.76, -0.76, 0.37, 0.77]` – lopsided, and
  probably taking in more than the walls and tower as drawn (the
  churchyard?); and `fitsOutline` samples the slope and the map's edge over
  its whole 2 × 2 footprint. Check the body against the drawing (the
  Catalogue on `\`, or `structures/heritage.js`), fit it to the walls, and
  see whether the footprint's ground check should be the body's too.
- **(Not decided yet.) A fence drawn along a way follows it.** A fence
  drawn beside a road or footpath already there could take its line: run
  alongside it, just off its edge (`wayClear`), its bends with the way's,
  instead of wobbling as drawn by hand. To talk over before doing
  (`src/tools/network.js`, the fence's snapping).
- **A way's "can't build here" marks stay.** After drawing stops and starts
  again, a cross and its words where a way was refused can still be there.
  Likely: the network tool's `refused` (`src/tools/network.js`) is cleared
  on a click or a new stroke, but not in `enter()` / `exit()` (only `shown`
  is) – so it waits for the next time that tool (street, road, lane,
  footpath: each its own) is picked up. Clear it there too, and check the
  marks fade as `shown`'s do.
- **(Not decided yet.) Ways drawn only by dragging.** Drawing ways has a lot
  of friction; maybe drop clicking point by point and keep only the drag
  (`sketch` in `src/tools/network.js`; the touch flow and the hints would
  change with it). To talk over.
- **A house turned in hand jumps about.** Turning a house (Tab, the wheel)
  looks as if it's drawn anew each time, not turned. To look into: whether
  the ghost's drawing depends on its angle (which walls show, the seed or
  kind picked again), and how the glide (`settler`, `src/tools/build.js`)
  and a road or a neighbour's wall pulling it (`freePlacement`,
  `joinSnap`) move it while it turns.
- **A line goes on with a click anywhere.** While a line of talk waits, a
  click on the map anywhere (not on a control: the Build menu, the Menu, a
  panel) should go on to the next, not only one on the bubble or the house
  being talked in (main.js `talk-here`, `dialogue.talkingAt`, the inspect
  tool's click). Now the player clicks the house, the pointer sits over the
  bubble and hides it. A click that goes on shouldn't build or pick anything
  too; a choice still waits for one of its options.
- **The night's dream looks broken.** In the showcase's Noc (`story/showcase/
  story.txt`: `vision 0.85`, `dream flood`, Bohouš's lines `at breh`, `light
  out bohous`, `wake`) a bubble gets stuck and the full-screen edge flickers.
  To look into: Bohouš's bubble once he's lost in the dark (`light out`: gone
  from the map – the bubble anchored to an actor that's gone,
  `ui/bubbles.js` layStack / roofOf), and the edge below.
- **Smoother full-screen effects, less pulsing.** The dream's edge
  (`src/render/dreams.js`, DreamFrame) is drawn again only a few times a
  second (`F.boil` ticks) – each a jump, read as flicker – and its blur and
  dark beat with a double pulse (`DREAM_FRAME.beat: 0.5`, `pulse: 1.4`),
  the blur a backdrop-filter changed each tick. Ease it: the beat much
  smaller and slower (or gone at `vision` below a dream's whole), the
  changes eased between ticks or every frame, the `vision` creeping in and
  out more slowly. Check the cost of the backdrop blur while it changes.
- **Settings during the story.** The showcase locks every button at the top
  (`lock controls`, `story/showcase/unlocks.txt`), Settings with them, so
  the language can't be changed while playing. Unlock `settings` there (the
  new map, files and the main menu stay locked), and check Settings has
  nothing a visitor shouldn't touch at the stand.
- **(To measure first.) The buildings' drawing, faster?** They're already
  triangles: `src/render/gl/objects.js` reads each one's SVG once into filled
  triangles and pen segments, kept on the GPU. But each object is its own
  draw call, and the whole layer is drawn again whenever anything in it
  changes – a tree swaying, a building pointed at – which may be most
  frames. Profile a big village first (`tools/perf/profile.mjs`,
  `bench.mjs`); if that layer is the cost: the objects in a few large
  buffers (fewer draw calls), or what doesn't move kept as one picture and
  only what does drawn over it. (Photos are SVG, not WebGL: their cost is
  elsewhere, see the photo fixes on main.)
- **Zoom in closer.** The view goes in only to `camera.maxZoom: 4`
  (`src/config.js`). Let it go further (6? 8?) and check what close up
  shows: the pen's weight (`penScale`), the drawings' level of detail, the
  hatching and the paper's grain, the people and their bubbles, the talks'
  own zoom (`camera.talk`), and the cost of the GL pictures that size.
- **Smaller room kept round things.** A lamp, a bench, a house should go
  closer to a way or a house. What keeps them apart now:
  - each body (`structures/bodies.js`, made by `tools/bodies.mjs`) is all
    the drawing covers on the ground – eaves, porches, a lamp's head – plus
    `MARGIN = 0.04` all round, so two things touching stand 0.08 apart and
    more;
  - a way keeps its half width plus `WAY_CLEAR = 0.04` off a body, and a
    body keeps `BANK_CLEAR = 0.04` off the water
    (`src/core/world/placement.js`);
  - a village house's own court (`COURT_TO = 0.48`) is part of its body on
    one side.
  To try: a smaller MARGIN (0.01?) and WAY_CLEAR; a small thing's body only
  what stands on the ground (a lamp its post, as a tree its trunk), what
  hangs over left to overlap; then check nothing is drawn through anything
  (a road's edge through a wall, eaves over a neighbour's roof) and people
  still get by.
- **Two bars over the dock the first time.** The first building in hand
  shows, over the dock, a second bar with the options' keys – the first
  game's `turn` tip (`src/ui/tips.js`) – which looks like an old version of
  the dock. Gone once something is built (the tip is done). See the plan.
