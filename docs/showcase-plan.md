# Showcase: a short game with a start and an end

Decided with the user on 2026-11-29. A laptop at a showcase stand: someone
sits down, plays 5–10 minutes, and sees that the village builder has a story
in it. Building opens step by step (a cottage, then a field, then another
cottage…), and little scenes are told along the way. Nothing tells the
player what to do in words. The Build menu shows what's new
(show, don't tell).

Most of it is there already: `story/unlocks.txt` (what's locked at the
start), the story's rules (`if house >= 1 trigger …`), and `unlock` / `lock`
in a branch (`src/story/unlocks.js`, `script.js`, `storyteller.js`).

Done (2026-11-29): 1–4 below, in `src/story/showcase.js`, `story/showcase/`,
the Build menu (`buildMenu.js`, `penMarks.js`) and `src/ui/endSheet.js`.
Left: the hand-made map (`story/showcase/map.json`) and the story itself (5).

## 1. Showcase mode

- Its own files in `story/showcase/`: `unlocks.txt`, `story.txt` and
  `kecy.md`, used instead of the ones in `story/`. The normal game is left
  as it is.
- Started by `?showcase` and by an item in the main menu. It always starts
  on the same hand-made map (a save kept in `story/showcase/`), never on a
  saved town.
- Locked in it: new map, import and export, Settings in the town, assets.

## 2. How many, and fields

- `allow house 2`: at most two may stand (all-or-nothing `unlock` stays).
  The story raises the number as it goes. Counts are by what stands, so a
  house erased can be built again.
- Story conditions count fields: `fields` (how many) and `field_area`
  (squares sown). "A finished field" is e.g. `field_area >= 20`.

## 3. Shown in the Build menu, not said

All in the pen (`penMarks.js`), as the rest of the UI:

- **Something new:** a tile just unlocked has a dot of ink beating slowly
  in its corner. So do its tab and the Build button while the panel is
  folded, leading in from the edge. The dot stays until the tile is picked
  once. It is kept with the town, so a reload doesn't bring it back.
- **How many are left:** tally marks on the tile, one per building still
  allowed; one goes as each is built. With none left the
  tile is struck through, as a control that can't be used.
- **The start:** the only tile (the cottage) dotted.
- Maybe later: an empty dashed cell after the last tile, saying there's
  more to come without saying what.

## 4. The end, and the next visitor

- The story's last branch ends the game: a closing sheet in the pen
  (the town's name, a line, where to find the game), then back to the start.
- No input for a while (about 2 minutes, `SHOWCASE.idle` in showcase.js)
  → back to the start, for the next visitor.

## 5. The story

Written into `story/showcase/` alongside the code, which doesn't wait for
it. What of the main story is given away is still to be decided with the
user. Until then the kecy stand in.

Order: 1, then 2 and 3 together (the tallies need `allow`), then 4.
