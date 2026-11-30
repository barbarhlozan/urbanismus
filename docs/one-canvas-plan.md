# One canvas for the map – plan

The map is drawn with WebGL on about a dozen canvases stacked in the page, each its own
WebGL context. The browser then lays them over each other on every frame. Something
always moves in the town, so every frame there are six or more full-window pictures
(at 2× on a sharp screen: 2560×1600 each, for a 1280×800 window) for the GPU to blend.
The game's own JS is 1–2 % of the time. The plan: draw the map on **one canvas, in one
WebGL context**, so the browser blends one picture where it now blends many.

This file goes once the work is done; what lasts goes into the README and the comment
at the top of `styles.css` (World).

## What is there now

Back to front (`index.html`, `styles.css` World, `renderer.js`):

| in the page | what it is | drawn by | when |
|---|---|---|---|
| canvas (mirror) | the terrain: brows, rocks, shores, waves | `gl/objects.js` from `#ground` | on change |
| `#ground` svg | the terrain's source, mostly hidden; patterns and clips show | browser | on change |
| `#terrain-gl` | contours, steep slopes | `gl/lines.js` | on change |
| canvas (mirror) | the meadow, the lots | `gl/objects.js` from `#world` | on change |
| `#world` svg | their source, mostly hidden | browser | on change |
| `#map-gl` | roads, paths, rails, fences | `gl/lines.js` | on change |
| `#shade-canvas` | the shadows; CSS `opacity: var(--sun)` | `gl/shadows.js` | on change |
| `#night-ground` | the night on the ground | `gl/night.js` | every frame |
| `#agents` | people, cars, boats, animals, trains | `gl/movers.js` | every frame |
| `#objects-gl` | buildings, trees, lamps, mist | `gl/objects.js` from `#objects` | on change, sway |
| `#objects` svg | their source (hidden) **and the overlay**: tool previews, hover rings, signs | browser | on change |
| `#night-top` | the night over the objects | `gl/night.js` | every frame |
| `#trains-top` | carriages nothing nearer hides | `gl/movers.js` | every frame |
| `#smoke`, `#fire` | chimney smoke, a house on fire | 2D canvas | every frame |
| `#clouds-above`, `#gloom`, `#rain`, `#paper` | the weather and the paper | DOM, 2D | every frame |

How it moves:

- **The view is still:** each layer redraws only when its picture would change (each
  `draw()` has a key and skips a repeat). The browser still blends them all every frame.
- **Panning and zooming:** `placeView` moves the SVG wrappers with a CSS transform, and
  moves each WebGL canvas back by as much (`glCss`). Every canvas is then drawn for the
  camera as it is: all of them redraw on every frame of a pan.
- **Turning:** `turnFrame` turns the SVG layers by attribute and the terrain's svg and
  its mirror with a CSS transform.

## What changes

1. **One context.** A new `src/render/gl/stage.js` owns the canvas and the WebGL2
   context. It keeps one cache of programs and textures (the graphite, the paper's tooth,
   the hatching tiles), which today each context compiles and uploads for itself
   (`GLObjects.make` alone three times). The layer classes (`GLLines`, `GLObjects`,
   `GLShadows`, `GLNight`, `GLMovers`) take the stage and a target instead of a canvas.
   `make(canvas)` stays as a thin wrapper, so the labs and the Catalogue keep working
   with a context of their own.
2. **Still layers drawn into textures.** Terrain, contours, meadow and lots, roads,
   shadows and objects each draw into a texture of their own (a framebuffer), only when
   their key changes, exactly as they skip now. A still town costs only the next step.
3. **One compose pass per frame,** in today's order: the cached textures, with the
   layers that change every frame (night, movers) drawn straight in between. All of
   them are premultiplied already, so they lay over each other with
   `blendFunc(ONE, ONE_MINUS_SRC_ALPHA)`, as the browser does now. The CSS effects
   become uniforms: the shadows' `opacity: var(--sun)` and its 4 s ease, the terrain's
   turn (`turnFrame`, a matrix on its texture).
4. **What stays in the page.** What isn't map stays above the one canvas as it is: smoke,
   fire, clouds, gloom, rain, paper, `#input`, the UI. The SVGs stay in the page as the
   sources they already are, hidden.

## What has to be decided

- **The overlay** (tool previews, hover rings, signs, notes) sits today between the
  objects and `#night-top`, so the night lies over a preview. With one canvas it either
  goes **above the canvas** (a preview then stays bright at night: probably better
  anyway, the player is placing it) or gets drawn in GL. Proposal: above. One look at
  night before deciding.
- **The bits of `#ground` and `#world` still shown** (patterns, clips; the summits' marks
  and the water's washes are said to stay in SVG, `renderer/shared.js`). Each one is
  either drawn in GL like the rest, or found to be already hidden. The first step lists
  them.
- **The second movers canvas** (`#trains-top`) is an order inside the map (over the
  objects): it comes into the stage too.

## Steps

Each one ships on its own, with the game looking the same, and is checked as below.

0. **Measure, and list.** On real GPUs (an integrated laptop GPU, a phone, a desktop):
   `node tools/perf/bench.mjs town.json base noCanvases --dpr 2`, and the same at
   `--dpr 1`. Compare a Chrome Performance recording's GPU track with the stack as it
   is, and with the canvases set to `display: none` one by one. List what of
   `#ground`/`#world`/`#objects` is still painted, and every CSS property on the
   canvases and their wrappers. **If blending the layers turns out a small share on the
   laptop and the phone, stop here:** the work isn't worth it, and the speed is in
   the shaders instead (hatching, shadows).
1. **The stage, with nothing moved yet.** `gl/stage.js`, the shared program and texture
   cache, a target that is either a canvas (as now) or a framebuffer. The layer classes
   take a target. Each still has its own canvas: no visible change, less GPU memory
   (one copy of each texture).
2. **The ground into the stage.** Terrain mirror, contours, meadow and lots, roads,
   shadows and the night on the ground: one canvas instead of six. `placeView` moves the
   one canvas back (`glCss`) as it now moves each, and the terrain's turn becomes a
   matrix in the compose pass. `#ground`/`#world` lose `will-change` if nothing of
   them is shown any more.
3. **The rest into the stage.** Movers, objects, night over them, the carriages on top.
   The overlay goes where step 0 decided. `#view-top`'s canvases go.
4. **Clean up.** The wrappers' canvases and their CSS go. Look at `dpr.js` again: its
   comment counts "a dozen full-window WebGL canvases", which is why the phone gets
   capped at 2× and the light start exists; with one, the cap may rise. README,
   `styles.css` World, the comment at the top of `renderer.js`. This file goes.

## How each step is checked

- **The same picture:** screenshots before and after with `tools/perf/imgdiff.mjs`. By
  day, at night, mid-turn, mid-pan, zoomed out (`lod-2`), in rain and mist, with a house
  sketched in and one erased, with the shadows easing in after a turn.
- **Faster:** `bench.mjs` `base` before and after, on the same machine, one run after
  the other (they move ±20 %). Above all `pan` and `idle` on the laptop, and memory.
- **Elsewhere:** Safari on an iPhone (memory: `dpr.js` explains the crashes), Firefox
  (`tools/perf/firefox.mjs`), and the desktop app (`desktop/`).
- `npm test`; the photo mode (`photo.js`) and the prints, which draw the map their own
  way, still draw.

## What it will not fix

The time each layer's shaders take to draw it stays as it is. After this, the next
place to look is the hatching (`gl/hatching.js`) and the shadows (`gl/shadows.js`),
which the bench can now measure one by one. While the camera moves, every layer still
redraws on every frame, as today; drawing the ground's layers into textures with
overscan (and only shifting them while panning) would be a further step, worth
it only if step 0 shows panning is where the time goes.
