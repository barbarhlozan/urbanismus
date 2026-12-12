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
