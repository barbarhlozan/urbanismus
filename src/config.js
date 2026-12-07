// Gameplay and engine tunables. No logic here.

export const CONFIG = {
  // shown in the corner of the screen
  app: { name: 'Dědina', version: '0.2', author: 'mlozanek' },

  grid: { width: 30, height: 30},

  // null = random seed for each new map
  seed: null,

  camera: {
    tile: 34,        // scene px per grid step
    zScale: 0.9,     // vertical exaggeration of heights
    zoom: 2.2,       // starting zoom: close enough for the drawings to read
    minZoom: 0.55,    // further out the linework turns to mush
    maxZoom: 4,
    // a talk starting at a house (main.js lookAtTalk): the house glides to
    // `screenAt` (fractions of the window) and steps `closer` than at
    // least `zoom` (back by as much when it's over); the zoom sets off
    // `lean` of the way in.
    // Within `near` of `screenAt` (half the oval's width, height: fractions
    // of the window) it's near enough, and only zooms.
    talk: { screenAt: [0.5, 0.72], near: [0.14, 0.08], zoom: 2, closer: 1.12, lean: 0.5 },
    // a building taken in hand: the view steps this much closer (and back
    // when it's put down)
    build: 1.07,
  },

  render: {
    // Detail levels by zoom: below `medium` small details hide (facade lines,
    // fences, props, paving patterns); below `far` lots hide too.
    // Each building, tree and lamp changes a little further out than that,
    // by up to `spread` of it (seeded per object, Renderer.bandOf), so the
    // detail goes a few at a time as you zoom out, not all at once.
    // From `near` on, windows get their glazing bars (LOOK.open, painter.js).
    lod: { medium: 0.9, far: 0.55, spread: 0.2, near: 3 },
    // Roof hatching thins out further away so that its strokes stay about
    // this many px apart on screen (every 2nd, 4th, 8th stroke kept) and
    // never close up into solid ink.
    roofGap: 1.5,
    // Forest trees are drawn plainer further out (smoother crown outlines,
    // see features/trees.js): below `medium` a little, below `far` more
    // (each tree by its own share, as lod.spread).
    trees: { medium: 1.5, far: 0.9 },
    // Line widths are kept about the same on screen by rescaling them when
    // the zoom has changed by this factor (styles.css, --stroke): in between
    // they grow and shrink with the map, at most by its square root (±12 %).
    // Each rescale restyles the whole map, so not on every zoom.
    strokeStep: 1.25,
    // All the map's lines a little heavier (or lighter) than their widths
    // in styles.css: 1 draws them as written.
    lineWeight: 1.2,
    // When the level of detail changes the objects in sight are redrawn
    // with it (Renderer.atDetail), from the middle of the window out, for at
    // most about this many ms each frame.
    rebuildBudget: 6,
    // While the view turns, the buildings and trees in sight not yet drawn
    // at the step of the turn it has reached are drawn, the furthest behind
    // first, for at most about `turnBudget` ms each frame (Renderer.
    // turnFrame). While it rests, their drawings `turnAhead` steps either
    // way are made ready, for at most `prepareBudget` ms each frame
    // (Renderer.prepareTurn).
    turnBudget: 12,
    turnAhead: 5,
    prepareBudget: 8,
    // ...and the meadow's chunks in sight drawn at the angle it has reached,
    // for at most this many ms each frame
    turnMeadow: 4,
    // Turned this many degrees from where it rested, the buildings, trees
    // and lamps are drawn bare until it rests again, when the pen puts
    // their detail back (Renderer.goBare); a smaller nudge just slides
    // them. Half a step of the turn (Camera.STEP): one let go short of it
    // comes back to the step it left, with nothing to draw anew.
    turnBare: 1,
  },

  road: {
    cornerRadius: 0.5, // fraction of the shorter adjoining segment (max 0.5)
    curveSamples: 8,
    edge: 0.11,        // roads are drawn as two edge lines this far from the centre (about 5.4 m
                       // wide at 24.5 m a step; cars keep sim.laneOffset right of the centre,
                       // cyclists bike.sideOffset; lots stop at ROAD_GAP in render/lots.js)
    kerb: 0.19,        // streets (roads with sidewalks): kerb lines this far from the centre,
                       // the sidewalk between them and the edge
    junctionRadius: 0.25, // cars turning at a junction start their turn this far (grid steps) before its middle
  },

  // Single-track lanes: road segments (world.lanes) one car wide – people
  // walk and cycle on them as on a footpath. A footpath drawn beside one
  // becomes a sidewalk on that side only.
  lane: {
    edge: 0.05,        // edge lines this far from the centre
    kerb: 0.116,       // a sidewalk (on one side or both, world.laneWalks): its kerb this far out
    taper: 0.3,        // where a lane meets a wider road, its edges widen over this length
    speed: 0.55,       // cars go this share of their speed on a lane…
    laneOffset: 0.012, // …near the middle (they squeeze past oncoming ones)
    walkCost: 1.1,     // walking along a lane counts as this much longer than a footpath
  },

  path: {
    cornerRadius: 0.5,
    curveSamples: 6,
    edge: 0.035,          // footpaths are drawn as two edge lines this far from the centre
    junctionRadius: 0.12, // people round turns at junctions this much
  },

  // Railways: on the dense grid, bends of at most 45° per dot (sharper
  // ones can't be built), smoothed along each run (World.railPos), level
  // crossings with roads.
  rail: {
    cornerRadius: 0.5,
    curveSamples: 10,
    gauge: 0,            // trains keep this far right of the centre line (0: on the rails)
    // close up (zoom VEHICLES.minZoom on) the track itself instead of the
    // map symbol: the ballast bed's edges `bed` either side of the centre,
    // rails `rail` either side, sleepers `sleeper` either side, every `every`
    track: { bed: 0.07, rail: 0.024, sleeper: 0.043, every: 0.045 },
  },

  // Trains come in through railways that run off the map edge, stop at the
  // stations they pass and leave through another exit (or turn round at a
  // station when there is no other way out).
  trains: {
    interval: 85,       // seconds between arrivals through one exit
    max: 1,             // trains on the map at once
    speed: 0.9,         // grid steps per second at full speed
    accel: 0.15,        // grid steps per second² (braking too)
    dwell: 17,          // seconds stopped at a station
    maxStops: 3,        // stations visited per run
    length: 0.57,       // grid steps: a train is one railcar (lokálka), M 152.0, 14 m
    lookAhead: 0.3,     // keep this far behind another train
  },

  // Level crossings: wherever a road, street or footpath crosses a railway.
  // A crossing closes while a train is within `approach` of it (ahead) until
  // its tail is `clear` past; cars, cyclists and pedestrians wait and queue.
  crossing: {
    approach: 1.8,
    clear: 0.3,
    gap: { drive: 0.3, cycle: 0.22, walk: 0.18 },   // stop this far before the line…
    queue: { drive: 0.17, cycle: 0.09, walk: 0.07 }, // …and this far behind the one in front
  },

  // canoes down the rivers and streams (sim/boats.js)
  boats: {
    // (a group takes some five minutes to float across the map: a quarter
    // of the time or so there are canoes on the water, the rest it's empty)
    first: 180,            // seconds before the first group
    interval: [900, 1800], // seconds between groups, at random
    group: [1, 3],         // canoes in a group (fewer more likely)
    max: 6,                // on the map at once
    speed: 0.16,         // grid steps per second, about
    gap: 0.4,            // grid steps between canoes in a group, about
    pair: 0.65,          // share of canoes with two aboard (else one, at the back)
    switch: 3,           // seconds between paddlers switching sides, about
    fromHome: 0.35,      // share of launches by a house near the water (when there is one)…
    homeReach: 3,        // …a house within this many grid steps of the river's line
    homeGroup: 2,        // …and at most this many canoes from there
  },

  // birds flying over (sim/birds.js); distances in grid steps, times in
  // seconds – the fewer birds there are now, the longer between them
  birds: {
    first: 6,            // before the first
    interval: [6, 20],   // between one crossing and the next, at random
    group: [2, 7],       // birds crossing together (fewer more likely)
    max: 40,             // over the map at once
    gap: 0.6,            // between birds crossing together
    speed: [1.8, 3],     // grid steps per second
    height: [0.6, 1.2],  // above the ground (a walker is about 0.08)
    wander: 0.8,         // how fast a bird may turn off its line (radians a second)
    bound: 0.35,         // how fast it rises beating and drops with the wings shut
    rate: 9,             // wing beats per second
    beat: [0.25, 0.6],   // beating for this long…
    glide: [0.15, 0.45], // …then wings shut for this long
    margin: 3,           // crossings start and end this far out past the map
    fade: 2.5,           // …fading in and out over this much past its edge
    // and those living in the trees: a few together in a crown, now and
    // then off to another tree near by – more of them where there are more
    // trees, as many as the weather and the hour have birds
    trees: {
      per: 0.5,            // birds for each tree (a forest's tree is a clump)
      most: 150,           // in the trees at once, at the most
      party: [1, 4],       // living together, flying off together
      perch: [3, 15],      // sitting in a crown, then off
      hop: [1.2, 6],       // to a tree this far off
      speed: [1.6, 2.6],   // grid steps per second
      crown: 0.45,         // how high in a tree they sit
      rise: 0.3,           // and how much higher they fly between trees
      fade: 0.15,          // the share of a hop they come out of / go into the crown over
    },
  },


  // deer out of the forests to graze (sim/deer.js)
  deer: {
    first: 15,           // seconds before the first herd
    interval: [40, 120], // seconds between herds, at random
    herd: [1, 4],        // deer in a herd (fewer more likely)
    max: 10,             // on the map at once
    forest: 12,          // trees a map needs before any come
    reach: 8,            // grid steps from the trees they'll go to graze
    graze: [40, 110],    // seconds they graze, at random
    roam: 0.4,           // grid steps they shuffle about while grazing
    speed: 0.16,         // grid steps per second, walking
    run: 0.7,            // …and running off
    gap: 0.35,           // grid steps between deer walking in file
    shy: 1.5,            // grid steps: anyone this near sends them off
    red: 0.3,            // share of herds that are red deer (else roe)
    male: 0.35,          // share of herds led by a stag / buck
    fawn: 0.5,           // share of herds of 2+ with a fawn
  },

  // fences (the 'fence' network, render/renderer.js), drawn as the garden
  // fences are (structures/kit.js fenceAlong): a rail along the top, short
  // posts close together; heights as the map's (a walker is about 0.08)
  fence: {
    cornerRadius: 0,     // (straight runs, sharp corners)
    curveSamples: 1,
    wander: 0.05,        // how far the runs drift off true (render/renderer.js fenceItems): hand-set, not ruled
    post: 0.06,          // as high as a garden fence
    rails: [0.06],       // heights of the rails: one, along the top
    spacing: 0.1,        // grid steps between posts, about
    gate: 0.07,          // grid steps from a gate's middle to its pillars, either side of the footpath through it
  },

  // churchyard walls (the 'wall' network, render/renderer/networks.js
  // wallItems): a low plastered wall under a pitched capping, stepping
  // with the ground; where a footpath goes through, an arched gateway
  wall: {
    cornerRadius: 0,
    curveSamples: 1,
    wander: 0.02,        // how far it drifts off true: laid by hand, but a mason's hand
    height: 0.065,       // to the capping, below a walker's shoulder (a walker is about 0.08)
    thick: 0.04,
    cap: 0.01,           // the capping's ridge above the wall's top
    gate: 0.055,         // half the gateway's opening
    pier: 0.04,          // the gateway's piers either side of it
    gateHeight: 0.14,    // the gateway's top
  },

  // cows and sheep in fenced pastures (sim/livestock.js)
  livestock: {
    steep: 6,                       // average slope (World.slopeAt) from which a pasture keeps sheep, below it cows
    area: { cow: 3, sheep: 1.5 },   // grid squares of pasture per head
    most: 16,                       // in one pasture at most
    speed: { cow: 0.1, sheep: 0.13 }, // grid steps per second, wandering
    wander: 1.2,                    // grid steps they wander at a time, at most
    room: 0.3,                      // grid steps they keep from each other
    lie: [30, 90],                  // seconds lying down, at random
  },

  growth: {
    interval: 6,               // simulated seconds between checks
    // A church appears by itself now and then (chance per check) where at
    // least minHomes homes are within radius and no church within spacing.
    church: { chance: 0.03, minHomes: 14, radius: 4, spacing: 9 },
  },

  terrain: {
    riverChance: 0.6,     // share of maps with a river across them
    riverSize: null,      // 'river' or 'stream' (terrain/rivers.js), null: either, at random
    tributaries: 0,       // streams running into it from the map's edges (generate.js)
    meander: [2.2, 0.7],  // grid steps the river swings to the sides: wide bends, small wiggles
    lakes: [1, 3],        // wanted per map, picked at random; fewer when the land has no hollows for them
    lakeSize: [8, 60],    // nodes: smaller hollows stay dry, bigger ones are only partly filled
    treeDensity: 3,       // 0 disables trees
    forestThreshold: 0.58, // forest noise above this grows trees: lower, more woodland
    clearRadius: 5,     // keep the map centre free for the player
    meadows: [0, 2],    // meadows on a new map (generate.js): from … to, now and then one more
  },

  // Too steep to build on (metres of rise per grid step): buildings where
  // the ground under any of their dots is steeper than `build` (not parks,
  // `anySlope`); roads and railways where a segment climbs more than
  // `road` / `rail` per grid step of its length, measured at its steepest
  // along the way (World.grade) – so a road may still run across a steep
  // hillside, just not straight up it. Footpaths go anywhere (steps);
  // bridges are level. 14 for roads: about three contour lines a step; on
  // a Hilly map that leaves out roughly one stretch in sixteen. Lanes
  // (narrow, slow) may climb steeper, `lane`.
  steep: { build: 14, road: 14, lane: 16, rail: 8 },

  // Weather: one for the whole map, turning every few minutes; src/sim/
  // weather.js.
  weather: {
    kinds: ['fair', 'mist', 'cloudy', 'rain', 'storm'],
    start: 'cloudy',
    // How long each lasts, in simulated seconds (real seconds at Normal, a
    // third of that at Fast): [shortest, longest, skew]. With a skew over 1
    // most spells are short and now and then one lasts – fair weather is
    // mostly two or three minutes, sometimes ten.
    lasts: {
      fair: [80, 600, 3],
      mist: [90, 180],
      cloudy: [60, 240],
      rain: [45, 150],
      storm: [60, 150],
    },
    // What can follow each kind, and how likely (the weights are shares):
    // rain and storms only out of clouds – a short shower passing, or a
    // storm building – and a storm mostly clears to fair; mist settles in
    // the valleys only after fair weather. Over a long time this comes to
    // roughly cloudy 39 %, fair 37 %, rain 14 %, storm 6 %, mist 3 %.
    next: {
      fair: { cloudy: 0.85, mist: 0.15 },
      mist: { fair: 0.5, cloudy: 0.5 },
      cloudy: { fair: 0.4, rain: 0.45, storm: 0.15 },
      rain: { cloudy: 0.7, fair: 0.15, storm: 0.15 },
      storm: { fair: 0.6, rain: 0.4 },
    },
    // How the look of it goes over from one kind to the next: [seconds
    // before the change, seconds after] for each of the tables below
    // (WeatherSystem.sky) – the wind picks up first, the clouds gather
    // around the change, the rain thickens after it. Each pair adds up to
    // no more than the shortest spell.
    blend: { wind: [25, 10], cover: [20, 20], rain: [10, 25], gloom: [10, 25], sun: [10, 25], birds: [20, 25] },
    // the clouds (render/cloudShadows.js): how many, 1 for a cloudy
    // sky's; under rain it is all shade instead (gloom)
    cover: { fair: 0.15, cloudy: 1 },
    // how much the shadows show (render/shadows.js, styles.css --sun; 1 full,
    // 0 none): under a grey sky there is little to tell one side from the other
    sun: { fair: 1, mist: 0.4, cloudy: 1, rain: 0.2, storm: 0.15 },
    // how hard it rains (render/rain.js: 1 = rain)
    rain: { rain: 1, storm: 2.4 },
    // the grey sky's shade over the whole map (styles.css #gloom): the detail
    // colour laid over it at this opacity
    gloom: { rain: 0.2, storm: 0.4 },
    // mist (render/mist.js): it lies flat in the valleys, up to `share` of
    // the way from the lowest ground to the highest, but at least `least`
    // (grid units) over the lowest, so a flat map has a low ground mist;
    // it rises over `rise` seconds as it comes and sinks as it goes, in
    // `steps` steps
    mist: { share: 0.4, least: 0.55, rise: 40, steps: 5 },
    // how many birds sing (audio/birds.js; 1 all of them, 0 none): they
    // fall quiet before a storm and come back slowly after it, and the hour
    // of the day has its say too (BIRDS.day)
    birds: { fair: 1, mist: 0.6, cloudy: 0.7, rain: 0.1 },
    // the wind in the trees (Renderer.swayTrees): how far a tree's top leans,
    // as a share of its height
    wind: { fair: 0.025, mist: 0.005, cloudy: 0.045, rain: 0.07, storm: 0.14 },
    // what people do in it (sim/agents.js, render/people.js): their
    // activities' weights scaled (config.activities: more stay in, fewer go
    // for a walk), the share still cycling, how often visitors come, and the
    // share of walkers under an umbrella
    people: {
      rain: { activities: { stay: 2.5, porch: 0.3, sit: 0.05, stroll: 0.3, park: 0.2, lunch: 0.5 }, bike: 0.4, visitors: 0.7, umbrellas: 0.8, chat: 0.2 },
      storm: { activities: { stay: 8, porch: 0, sit: 0, stroll: 0, park: 0, errand: 0.3, lunch: 0, leave: 0.3 }, bike: 0.1, visitors: 0.3, umbrellas: 1, chat: 0 },
    },
  },

  time: {
    // First entry is the starting speed (dev/commands.js time() picks others).
    // At Normal (scale 1) simulated seconds are real seconds: every speed
    // and duration in this file is tuned for that.
    speeds: [
      { name: 'Normal', scale: 1 },
      { name: 'Fast', scale: 3 },
    ],
  },

  sim: {
    // A village pace: at 24.5 m a step a car on an open road goes about
    // 55 km/h, in the village about 38 – some five times a walker, who at
    // about 9 km/h is still a little brisk (real life is ten times).
    agentSpeed: 0.62,   // cars on an open road, grid steps per second
    village: 0.7,       // …this share of it on roads through the village (streets, or buildings beside the road)…
    villageReach: 1.5,  // …a building within this many grid steps of the road
    walkSpeed: 0.1,     // pedestrians
    laneOffset: 0.052,  // cars keep this far right of the road centre (a car is 0.036 half-wide)
    doorPad: 0.45,      // trips start / end at the building's edge, this far from its dot
    doorSlowdown: 0.9,  // cars and bikes ease in / out over this distance from a door…
    doorMinSpeed: 0.2,  // …down to this share of their speed right at the door
    // A car with no stall where it goes stands at the roadside by it (sim/cars.js):
    curb: { road: 0.125, street: 0.095, lane: 0.08 }, // its middle this far from the centre…
    curbGap: 0.22,      // …a car's length and a bit from the next…
    curbSlots: 4,       // …in one of this many places along the road (none free: into the yard)
    curbEase: 0.4,      // easing over to the edge and out again along this much of the road
    retryDelay: 9,
    outsideMin: 55,       // seconds spent outside the map…
    outsideMax: 145,      // …at most
  },

  // What people do each time they set off: a weighted pick from their
  // building's list (def.sim.activities, 'worker' when not given). One that
  // can't happen (no park in reach, no footpath…) is dropped and the pick
  // repeated.
  //   stay     don't go out, just stay in a while longer
  //   porch    step out in front of the house and potter about (linger.porch)
  //   stroll   a loop walk along footpaths (or sidewalks) and home another way
  //   park     walk to a park / square (def.sim.leisure) and wander in it (linger.park)
  //   errand   to a shop or service (errands), a short stay
  //   work     to a workplace (def.sim.destinations), a long stay – off the
  //            map when the town is short of jobs (see commute)
  //   leave    off the map for a while, by bus / train or car (see transit)
  //   lunch    workers: a park if one is in reach, else a stroll
  //   delivery workers: a drive to one of def.sim.destinations and back
  //   garden   work round the house, a hoe in hand (village.garden)
  //   sit      a chair carried out of the house and sat on a while: by the
  //            front wall towards evening, else out in the garden (village.sit)
  //   forest   to the nearest wood for mushrooms, a basket on the arm: about
  //            among the trees a while (village.forest), then home
  activities: {
    resident: { stay: 20, porch: 15, stroll: 25, park: 15, errand: 15, work: 10, leave: 3, garden: 12, forest: 5, sit: 10 },
    worker: { stay: 60, lunch: 25, delivery: 3, garden: 15 }, // (garden: on a farm only)
    errands: ['business', 'services'],
    leisure: ['park', 'square', 'heritage', 'cemetery'], // when def.sim.leisure isn't given
  },

  // Seconds spent in one place, [min, max].
  dwell: {
    home: [30, 90],     // residents at home
    work: [60, 140],    // at work (also workers between their outings)
    errand: [12, 30],   // at a shop, a service, a delivery
    turn: [1, 4],       // a pause at a stroll's far end
    visit: [40, 80],    // where they were sent (AgentSystem.send: cmd.send, the story)
    setOff: [0.5, 4],   // seconds before each one sent leaves the house
  },

  // The day's rhythm, after a 1960s–70s village, by the hour (the sun's
  // clock, render/shadows.js DAY: a day is 30 minutes). Each band, up to
  // its hour `to`, scales the activities' weights (config.activities; one
  // not named stays as it is) and may say where errands go then (tags).
  rhythm: {
    bands: [
      { to: 4.5, activities: { sit: 0, garden: 0, forest: 0, porch: 0, stroll: 0, park: 0, errand: 0, work: 0, leave: 0, lunch: 0, delivery: 0 } },  // night: everyone in
      { to: 6.5, activities: { sit: 0, garden: 0.3, forest: 1.5, work: 6, porch: 0.2, stroll: 0, park: 0, errand: 0, leave: 0.5, lunch: 0, delivery: 0.3 } }, // to the JZD, the works: the shift starts at six
      { to: 8, activities: { sit: 0.1, garden: 1.5, forest: 3, work: 2, stroll: 0.3, park: 0.2, errand: 0.6, lunch: 0 }, errands: ['shop'] },           // bread and milk
      { to: 11.5, activities: { sit: 0.3, garden: 2, forest: 2, errand: 2.5, work: 0.4, lunch: 0 }, errands: ['shop', 'health', 'office'] },          // the Jednota, the doctor, the post office
      { to: 13.5, activities: { sit: 0.6, garden: 0.3, forest: 0.3, stay: 2, errand: 0.5, work: 0.2, lunch: 3 }, errands: ['shop', 'pub'] },              // dinner at home at noon
      { to: 16, activities: { sit: 1.2, garden: 1, forest: 0.6, work: 0.2, lunch: 0 } },
      { to: 19, activities: { sit: 1.5, garden: 2, forest: 0.3, work: 0, porch: 2, stroll: 1.5, errand: 1.2, lunch: 0 }, errands: ['shop', 'pub'] },    // home from the shift, the shop before it shuts
      { to: 21.5, activities: { sit: 2.5, garden: 0.3, forest: 0, stay: 2.5, work: 0, porch: 1.5, stroll: 0.5, park: 0.3, errand: 0.5, leave: 0.2, lunch: 0, delivery: 0 }, errands: ['pub'] }, // the bench in front of the house; the pub
      { to: 23, activities: { sit: 0.3, garden: 0, forest: 0, stay: 8, work: 0, porch: 0.3, stroll: 0.1, park: 0, errand: 0.15, leave: 0, lunch: 0, delivery: 0 }, errands: ['pub'] },
      { to: 24, activities: { sit: 0, garden: 0, forest: 0, porch: 0, stroll: 0, park: 0, errand: 0, work: 0, leave: 0, lunch: 0, delivery: 0 } },
    ],
    shiftBefore: 9,       // at work by this hour: there till the shift ends…
    shiftEnd: [14.5, 16], // …at an hour between these (the early shift, 6 till half past two)
    pub: [60, 150],       // seconds at the pub, rather than an errand's
  },

  // A village without work in it: people work at home – round the house
  // and in the garden – rather than go off the map to a job, and go to
  // the woods for mushrooms.
  village: {
    homeWork: 0.8,      // of the work trips there are no jobs in town for, this share stay to work at home
    garden: [60, 150],  // seconds working round the house
    fieldShare: 0.7,    // where the house has a field (structures' fields), this share of that work is out on it…
    hoe: [0.04, 0.09],  // …along a furrow this far between strokes
    sit: [90, 200],     // seconds sat out on a chair…
    sitFront: 17,       // …by the front wall from this hour, in the garden before it
    forest: [40, 100],  // seconds about among the trees
    forestReach: 12,    // the wood at most this far (walking, as walk.maxDistance)
    deep: 4,            // a tree with this many trees round it is in a wood (not a lone one)
    // two on foot meeting on the way stop for a word, facing each other;
    // one passing a pair already talking may stop with them
    chat: 0.5,          // the chance they stop (weather `chat` scales it)…
    chatJoin: 0.25,     // …that one passing joins in…
    chatReach: 0.12,    // …when this close
    chatTime: [8, 25],  // seconds talking
    chatMost: 4,        // no more in one group
  },

  // Lingering: people standing about in view, stepping between spots.
  linger: {
    park: [30, 75],     // seconds wandering in a park / square
    porch: [20, 50],    // seconds in front of the house
    pause: [2, 6],      // seconds standing at each spot
    speed: 0.8,         // share of walking speed
    porchReach: 0.65,   // the spot this far out from the door dot…
    porchWidth: 0.3,    // …give or take this much along the front
  },

  // Off the map by bus or train: walk to a stop / station in walking range
  // that buses (road exits) or trains (rail exits) call at, wait, board. On the
  // way back they get off a bus / train calling there and walk home.
  transit: {
    share: 0.75,        // off-map trips that go this way when a stop is in reach
    maxWait: 100,       // seconds; then they give up, walk home and drive instead
    returnWait: 120,    // seconds away waiting for a ride back; then they turn up anyway
    commuterWait: 200,  // seconds a commuter from outside waits for a ride home; then gone
  },

  // Jobs vs residents. More residents than jobs: that share of residents'
  // trips (times outShare) go to work off the map. More jobs than residents:
  // commuters come in to buildings with jobs, by bus / train or by car.
  commute: {
    transit: 0.75,        // commuters who come by bus / train when a stop is in walking range of work
    outShare: 0.8,        // how strongly a job shortage sends residents out
    interval: 115,        // seconds between commuter arrivals, divided by the missing workers
    max: 10,              // commuters in the city at once
    shiftMin: 70,         // seconds a commuter stays at work…
    shiftMax: 170,        // …at most
  },

  visitors: {
    interval: 100,        // seconds between arrivals through one exit, in a full-size city
    fullCity: 40,         // buildings for the full arrival rate (fewer = rarer visitors)
    max: 6,               // visitors in the city at once
    destinations: ['business', 'industrial', 'park', 'square', 'services', 'heritage'],
    dwellMin: 11,
    dwellMax: 43,
  },

  // Trucks: one long body. Industry and the big farms keep some (def.trucks,
  // default 1) that mostly carry goods off the map through a road exit and
  // come back, otherwise run to other industry or a big farm. Delivery trucks
  // also come in from outside to those – never to a shop or a pub.
  trucks: {
    homes: ['industrial', 'jzd', 'state-farm'],         // structure ids / tags that keep trucks
    exportShare: 0.6,                                    // trips that leave the map (needs a road exit)
    destinations: ['industrial', 'jzd', 'state-farm'],   // where runs and deliveries go
    speed: 0.75,                    // share of a car's speed
    dwellMin: 14,                   // seconds loading / unloading
    dwellMax: 34,
    firstTrip: 70,                  // new trucks set off within this many seconds
    outsideMin: 70,                 // seconds away on an export run…
    outsideMax: 170,                // …at most
    deliveryInterval: 160,          // seconds between delivery trucks from outside, full-size city
    deliveryMax: 2,                 // delivery trucks in the city at once
    trailer: 0.34,                  // grid steps from the truck's front to its back (a Škoda 706 RT, 8.2 m)
  },

  // A fire (src/sim/fire.js): the house burns until the story puts it out
  // or burns it down (or for as long as the story said), whatever the
  // town does. Neighbours in reach come – some to watch, some to
  // help with buckets (the first each running to and from home, then a
  // chain growing from the fire towards the nearest house) – and
  // the nearest brigade drives over.
  fire: {
    embers: [40, 70],     // seconds a ruin smoulders after
    reach: 12,            // grid steps (straight) people come from
    turnOut: 0.75,        // of those at home this near, the share that come (fewer further)
    household: [0, 2],    // more of each household that comes, with them
    most: 48,             // people at one fire at most
    helpers: 0.45,        // share of them who help, the rest watch
    notice: [3, 14],      // seconds before each sets off
    hurry: 1.5,           // everyone's pace to a fire, a share of walking speed
    crowd: [0.35, 0.75],  // watchers stand this far out from the building's edge…
    spread: 1.1,          // …within this angle (radians) either side of the way they came
    chainSource: 3,       // a bucket chain runs from a house this near (straight)…
    chainStart: 3,        // …once this many helpers have got to the fire, growing as more come…
    chainGap: 0.12,       // …someone every this many grid steps along it (as far apart as a bucket can be handed on)…
    chainClose: 0.07,     // …or closer, down to this, when there are more of them than it needs
    gapRunners: 4,        // while it doesn't reach the house: one helper in this many runs buckets to its end
    pass: 1.6,            // buckets passed along a chain per second
    splash: [1, 1.8],     // seconds a runner stands throwing water
    refill: [3, 6],       // seconds a runner is in the house filling the bucket
    alarm: { 'fire-house': [16, 30], station: [6, 12] }, // seconds before the brigade sets off
    crew: { 'fire-house': 3, station: 5 },
    engineSpeed: 1,       // the engine's pace, a share of a car's
    after: [6, 24],       // seconds people stay after it has burnt down
    brigadeAfter: [18, 30], // …and the brigade, damping it down
  },

  // Buses: come in through a road exit, call at a few bus stops (nearest
  // next) and leave through an exit. No road to the map edge, no buses.
  buses: {
    interval: 115,    // seconds between buses (with one stop; more stops, more often)
    max: 3,           // buses in the city at once (at most one per stop)
    maxStops: 4,      // stops one bus calls at
    speed: 0.8,       // share of a car's speed
    dwellMin: 9,      // seconds at a stop
    dwellMax: 17,
    length: 0.45,     // grid steps from front to back (a Karosa ŠM 11, 11 m)
  },

  walk: {
    reach: 1.5,           // how far from a building people step onto a path / pavement
    sidewalkCost: 1.4,    // walking along a road counts as this much longer than a footpath
    comfortDistance: 10,  // walk (rather than ride / drive) when the walk is at most this long
    maxDistance: 14,      // never walk further than this
    longWalkChance: 0.35, // chance of walking anyway when it's between the two (few families had a car)
    across: { reach: 6, cost: 1.35 }, // between neighbours with no path: straight over the ground this far at most, counted this much longer
    strollMin: 1.5,       // strolls turn round this far along footpaths…
    strollMax: 5,         // …at most this far (at walking pace, a couple of minutes there and back)
    sideOffset: 0.15,     // pedestrians keep this far right of the line on a street (its sidewalk)…
    laneOffset: 0.035,    // …this far on a lane (near its edge)…
    pathOffset: 0.015,    // …and this far on a footpath
  },

  bike: {
    speed: 0.25,          // grid steps per second
    // Chance of cycling a trip too long to walk, by its length: nearShare up
    // to `near`, falling to farShare at `far`, then `share` up to maxDistance.
    near: 8,
    far: 16,
    nearShare: 0.9,
    farShare: 0.65,
    share: 0.3,
    maxDistance: 30,      // never cycle further than this
    sideOffset: 0.1,      // cyclists keep this far right of the line on a road, by its edge, clear of the cars…
    laneOffset: 0.025,    // …this far on a lane…
    pathOffset: 0.015,    // …and this far on a footpath
  },

  // Cars, trucks, buses and cyclists keep behind whoever is in front of them
  // in their lane (sim/agents.js, follow): they look `look` grid steps
  // ahead (`across` for someone crossing their way), start braking `brake`
  // before and stop `gap` behind its back. So they queue at junctions,
  // behind a bus at its stop and at level crossings. Oncoming traffic and
  // cyclists by the edge are passed.
  traffic: {
    look: 0.8,            // (far enough to see a queue past a junction before going into it, `box`)
    across: 0.45,
    brake: 0.22,
    gap: { drive: 0.05, cycle: 0.035 },
    lane: 0.6,            // in the same lane: sideways within this share of their two half-widths
    creep: 2.5,           // seconds held up by someone across their way (a junction, a driveway): then they edge on through
    stall: 45,            // seconds standing still: stuck for good (a queue closed on itself), taken to the end of the way
    crawl: 0.12,          // grid steps per second: one in front slower than this, and nobody goes into a junction without room past it
    box: 0.26,            // grid steps round a junction's dot: one way through at a time (and no one may cross it), nobody stops in it in a queue
    claim: 0.12,          // this far before going into a junction its place there is held
    cell: 0.6,            // vehicles are looked up in squares this size (more than half of `look`, and a bit)
    ramp: 0.6,            // grid steps over which the speed changes between open road, village and lane
    swerve: 0.07,         // a car goes at most this far over to get by someone on foot, or an oncoming car on a lane
  },

  // The story (src/story/, written in story/story.txt – see story/README.md).
  story: {
    file: 'story/story.txt',
    unlocks: 'story/unlocks.txt', // what may be built (src/story/unlocks.js)
    voices: 'story/voices.txt', // who speaks in which voice (src/audio/voice.js)
    check: 1,             // real seconds between looks at the rules
    typing: 55,           // letters a second as a line is written out (0: all at once)
    // the story's people out on the map (`at` a spot) walk up together and
    // off again: grid units a real second, and at most this many seconds
    // on the way (from further, they come into sight that close); those
    // with a home walk from their door, at most `home` seconds of the way
    // (from further: out of sight a moment, and on), and home all the way
    walk: { pace: 0.6, most: 2.5, home: 12 },
  },

  // Kecy (src/story/kecy.js, written in story/kecy.md): now and then three
  // dots over a house; the house clicked, two neighbours talk there in bubbles.
  kecy: {
    file: 'story/kecy.md',
    every: [90, 200],     // real seconds from one kec told (or the town opened) to the next dots
    linger: 6,            // seconds the last line stays; then the talk ends: its tail goes…
    after: 0.6,           // …and this much later the sheet fades
  },

  // The town's chronicle (src/sim/chronicle.js), opened from the book by the town's name.
  chronicle: {
    day: 180,             // game seconds in one of the chronicle's days
    residents: [25, 50, 100, 250, 500, 1000, 2000, 3500, 5000, 7500, 10000], // worth a line when passed
    houses: [15, 20, 30, 50, 75, 100, 150, 200, 300, 500, 750, 1000], // after the first ten, each its own line
    check: 5,             // real seconds between counts of the residents
    photos: 5,            // photos kept in it: the oldest go when there are more
  },

  storageKey: 'urbanismus.save.v1',
  autosaveDelay: 600,
};
