# Measuring the buildings' drawing (on a real machine)

Is drawing the buildings what slows the map in a big village? The cloud
container can't tell: its browser draws on a software GPU, and there the
game's own script was about 1 % of a frame (363 buildings on 30 × 30; the GL
objects' draw 5 ms in 3 s) and the rest the browser's work. This is the
test for a Mac with its own GPU. Delete this file once it's answered, the
answer going into `docs/feedback.md` (or the README, if something changes).

## Before

- In the repo's folder, on the branch with the work:
  `git fetch origin claude/sleepy-ramanujan-66qapy && git checkout claude/sleepy-ramanujan-66qapy && git pull`
- Chrome for Testing: `npx playwright install chromium` – or point `CHROME`
  at your own Chrome:
  `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`
- Two towns, saved from the game (Menu › Save to a file, into
  `~/Downloads`):
  - **big** – the biggest village there is, a few hundred buildings;
  - **small** – a dozen buildings, to compare against.
  With none big enough: open `?dev&testing`, fill a new map with buildings
  by `cmd.place` in a loop (as `cmd.help()` shows), save it.
- Nothing else heavy running; on mains power.

## The runs

One after the other (numbers move by about ±20 % between runs, so compare
runs made together, and do each twice):

```
node tools/perf/bench.mjs ~/Downloads/big.urbanismus.json base noBuildings noObjects noShadows --dpr 2
node tools/perf/bench.mjs ~/Downloads/small.urbanismus.json base --dpr 2
```

Then where the time goes in the big town, panning and turning:

```
node tools/perf/profile.mjs ~/Downloads/big.urbanismus.json --ms 3000
node tools/perf/profile.mjs ~/Downloads/big.urbanismus.json --ms 3000 --step 'cam => cam.turnAt(innerWidth / 2, innerHeight / 2, Math.PI / 360)'
```

Keep the tables (copy them into the chat, or a file in the scratchpad).

## Reading it

Per scenario (idle, pan, zoom, settle, turn): `fps` and `p95` (ms) for
`base` against `noBuildings`, and `main` / `raster` (ms of work per second).

- **`noBuildings` much faster than `base`** (fps up by half or more, p95
  down by a third or more) and `noObjects` about as slow as `base`: the
  buildings cost, not their GL layer. Look at the profile: their SVG on the
  page (the elements count in the table's last line), `renderGlObjects`,
  the redraw when anything in the layer moves.
- **`noObjects` much faster**: the GL objects layer (`src/render/gl/objects.js`)
  – each object its own draw call, the layer drawn again when anything in it
  changes. Then: the objects in a few large buffers (fewer draw calls), or
  what doesn't move kept as one picture and only what does drawn over it.
- **Neither much faster**: the buildings aren't the cost; the profile's top
  functions say what is (shadows: `noShadows`; others by the variants in
  `tools/perf/README.md`). Note that and close the item.
- The small town as fast as the big: size isn't the problem at all.

## Afterwards

Write in `docs/feedback.md`, under the buildings' drawing, what it showed
(the numbers in a line or two) and what's next, or that nothing is; delete
this file.
