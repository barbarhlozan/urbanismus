# Feedback to do

Notes from playing the showcase, to be worked through later. Each item goes
when it's done (the lasting rule into the README), and this file with the
last of them.

## Plan

In this order, each step its own commit, `npm test` and a look in the game
(Playwright, `?dev&testing`; the showcase's scenes with
`cmd.story.goto('…')`) before the next.

1. **A house turned in hand** – two things change the drawing as it turns:
   - its view: drawn as the nearest of its four quarter-turned views,
     tilted by the rest (`ghostAt` in `src/render/overlay.js`: `rotation =
     round(angle / 90°)`, `freeTilt`), so past each 45° it's another view;
   - its randomness: the building's own seed is kept (`drawSeed`), but the
     painter draws its walls from one random sequence (`mulberry32(seed)`,
     `src/render/painter.js`), which another view takes in another order,
     and the walls' hatching is seeded by where it stands (`(wx * 13.1 +
     wy * 7.7)`, painter.js) – so each turn, each step even, redraws the
     strokes anew.
   To do: a seed taken when the building is picked up and held while it's
   in hand (every stroke drawn from it, not from where it is or in which
   order), so turning only turns it; then pictures every 5° to see what's
   left of the jump at 45°, and the view kept a little past it (so it
   doesn't flicker back and forth) if needed. Built houses keep their seed
   as they are.
2. **The buildings' drawing, faster?** (to measure first) – they're already
   triangles on the GPU (`src/render/gl/objects.js`), but each building is
   its own draw call and the whole layer is drawn again when anything in it
   moves. Measured on a big village (`tools/perf/profile.mjs`, `bench.mjs`);
   worked on only if that layer is the cost (details in the notes below).

Later, on its own (not in this round):

- **A lab for the cutscenes.** The night's dream and the other full-screen
  scenes made anew, with a small editor to play a scene on its own, scrub
  it and tune it (the edge, the dark, the blur, the vision coming in and
  going, the bubbles of people gone in the dark) – instead of patching
  `src/render/dreams.js` as it is. The notes on the dream below are what it
  should fix.
- **Two houses put over each other become one.** A house put down over
  another (or against it) joins it into one building: the roofs, walls and
  doors of both drawn as one stead, one plot, their people together, taken
  down as one. A piece of new drawing on its own; villages' houses already
  share a wall side by side (`join`, `joinSnap`), the nearest thing there is.

Waiting on a decision (not in the plan yet): a fence following a way; ways
drawn only by dragging.

## The notes

- **(Not decided yet.) A fence drawn along a way follows it.** A fence
  drawn beside a road or footpath already there could take its line: run
  alongside it, just off its edge (`wayClear`), its bends with the way's,
  instead of wobbling as drawn by hand. To talk over before doing
  (`src/tools/network.js`, the fence's snapping).
- **Ways drawn finely, as meant.** Players draw ways carefully and want
  them where they drew them, but too often get "can't build" – too short,
  and the like – where two ends of ways come close together. Instead: ends
  this near another way meet it in a junction (as `snapPoint` joins an end
  to a way, but from further and for the short stub between); and a way
  drawn close by a house sends a short path to its door, gently curved,
  not the old straight stub (`doorOf`, `src/tools/network.js`). Belongs
  with the dragging question below: both are about how much friction
  drawing a way has.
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

