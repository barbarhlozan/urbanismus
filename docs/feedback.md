# Feedback to do

Notes from playing the showcase, to be worked through later. Each item goes
when it's done (the lasting rule into the README), and this file with the
last of them.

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
