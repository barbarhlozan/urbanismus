// Traffic: vehicles keep behind the one in front and queue, pass cyclists
// by the edge, don't lock up at a junction; slower through the village.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatWorld, road } from './helpers.js';
import { CONFIG } from '../src/config.js';
import { AgentSystem } from '../src/sim/agents.js';
import { UNLOCKS } from '../src/story/unlocks.js';
import { pointAt } from '../src/roads/geometry.js';

// A town with roads, two buildings at a time to drive between, and nobody
// out but the drivers a test sends.
function town(build) {
  const w = flatWorld(30, 30);
  UNLOCKS.setWorld(w);
  build(w);
  const agents = new AgentSystem(w, CONFIG);
  return { w, agents };
}

// Someone from `from` on the way to `to`, by `mode`, `ahead` along already.
function send(agents, from, to, mode = 'drive', ahead = 0) {
  const a = agents.agents.get(`${from.id}:0`);
  const plan = mode === 'drive' ? agents.driveRoute(from, to) : { mode: 'cycle', ...agents.ride.route(from, to, 40) };
  agents.begin(a, plan, to.id);
  a.state = 'out';
  a.s = ahead;
  return a;
}

// Nobody else about.
function only(agents, ...list) {
  agents.agents.clear();
  for (const a of list) agents.agents.set(a.id, a);
}

// Runs the agents for `seconds`, calling check() after every frame.
function run(agents, seconds, check = () => {}, dt = 1 / 30) {
  for (let t = 0; t < seconds; t += dt) {
    agents.update(dt);
    check(t);
  }
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

test('a car stops behind one standing in its lane and goes on after it', () => {
  let home, home2, shop;
  const { agents } = town((w) => {
    road(w, [1, 5], [28, 5]);
    home = w.placeStructure('house', w.grid.index(2, 6));
    home2 = w.placeStructure('house', w.grid.index(4, 6));
    shop = w.placeStructure('jednota', w.grid.index(26, 6));
  });
  const lead = send(agents, home2, shop, 'drive', 3);
  const lag = send(agents, home, shop);
  only(agents, lead, lag);
  const stop = lead.s;
  let closest = Infinity;
  // the one in front stands (held where it is) for a while…
  run(agents, 25, () => {
    lead.s = stop;
    closest = Math.min(closest, dist(lead, lag));
  });
  assert.ok(lag.s > stop - 0.5, `the one behind came up (${lag.s.toFixed(2)} of ${stop.toFixed(2)})`);
  assert.ok(closest > 0.17 + CONFIG.traffic.gap.drive * 0.8, `and kept behind (${closest.toFixed(3)} apart at the closest)`);
  // …then both drive on, never into each other
  const before = lag.s;
  run(agents, 6, () => (closest = Math.min(closest, dist(lead, lag))));
  assert.ok(lag.s > before + 0.5);
  assert.ok(closest > 0.18, `${closest.toFixed(3)}`);
});

test('cars pass a cyclist by the edge', () => {
  let home, home2, shop;
  const { agents } = town((w) => {
    road(w, [1, 5], [28, 5]);
    home = w.placeStructure('house', w.grid.index(2, 6));
    home2 = w.placeStructure('house', w.grid.index(4, 4));
    shop = w.placeStructure('jednota', w.grid.index(26, 6));
  });
  const bike = send(agents, home2, shop, 'cycle', 3);
  const car = send(agents, home, shop);
  only(agents, bike, car);
  let slowest = 1;
  run(agents, 30, () => (slowest = Math.min(slowest, car.state === 'out' && car.x > 4 ? car.followK : 1)));
  assert.ok(car.x > bike.x + 1, 'the car got past');
  assert.equal(slowest, 1, 'without slowing down for it');
});

test('two cars meeting across a crossroads both get through', () => {
  let a1, a2, b1, b2;
  const { agents } = town((w) => {
    road(w, [2, 10], [18, 10]);
    road(w, [10, 2], [10, 18]);
    a1 = w.placeStructure('house', w.grid.index(3, 11));
    a2 = w.placeStructure('jednota', w.grid.index(17, 11));
    b1 = w.placeStructure('house', w.grid.index(11, 3));
    b2 = w.placeStructure('jednota', w.grid.index(11, 17));
  });
  const east = send(agents, a1, a2);
  const south = send(agents, b1, b2);
  only(agents, east, south);
  // both about as far from the middle
  east.s = east.trip.out.total / 2 - 0.6;
  south.s = south.trip.out.total / 2 - 0.6;
  let closest = Infinity;
  run(agents, 30, () => {
    if (east.state === 'out' && south.state === 'out') closest = Math.min(closest, dist(east, south));
  });
  assert.notEqual(east.state, 'out', 'east got there');
  assert.notEqual(south.state, 'out', 'south got there');
  assert.ok(closest > 0.1, `kept apart crossing (${closest.toFixed(3)})`);
});

test('slower through the village than on the open road', () => {
  let home, far;
  const { agents } = town((w) => {
    road(w, [1, 5], [28, 5]);
    home = w.placeStructure('house', w.grid.index(2, 6));
    far = w.placeStructure('jednota', w.grid.index(27, 6));
  });
  const car = send(agents, home, far);
  only(agents, car);
  const k = car.trip.out.pace;
  const at = (x) => k[car.trip.out.points.findIndex((p) => p[0] >= x)];
  assert.equal(at(14), 1);                    // out in the fields
  assert.equal(at(2.5), CONFIG.sim.village); // by the house
});

test('a car and a cyclist side by side round a bend don\'t hold each other up', () => {
  let home, home2, shop;
  const { agents } = town((w) => {
    road(w, [1, 5], [10, 5]);
    road(w, [10, 5], [10, 20]);
    home = w.placeStructure('house', w.grid.index(2, 6));
    home2 = w.placeStructure('house', w.grid.index(3, 4));
    shop = w.placeStructure('jednota', w.grid.index(11, 19));
  });
  const bike = send(agents, home2, shop, 'cycle');
  const car = send(agents, home, shop);
  only(agents, bike, car);
  // both just before the bend, level with each other
  const before = (a) => {
    const leg = a.trip.out;
    a.s = leg.cum[leg.points.findIndex((p) => p[0] > 9.75)];
  };
  before(bike);
  before(car);
  run(agents, 8);
  assert.ok(car.y > 6 && bike.y > 5.6, `both round the bend (car ${car.y.toFixed(2)}, bike ${bike.y.toFixed(2)})`);
});

test('a queue waits short of a junction, not in it', () => {
  let home, home2, shop;
  const { agents } = town((w) => {
    road(w, [1, 5], [20, 5]);
    road(w, [10, 1], [10, 9]); // a crossroads at x 10
    home = w.placeStructure('house', w.grid.index(2, 6));
    home2 = w.placeStructure('house', w.grid.index(4, 6));
    shop = w.placeStructure('jednota', w.grid.index(19, 6));
  });
  const lead = send(agents, home2, shop);
  const lag = send(agents, home, shop);
  only(agents, lead, lag);
  // the one in front stands just past the junction, too near for another car to fit
  const leg = lead.trip.out;
  let s = 0;
  while (pointAt(leg, s)[0] < 10.45) s += 0.01;
  lag.s = s - 3;
  run(agents, 20, () => (lead.s = s));
  const front = lag.x + 0.085;
  assert.ok(front <= 10 - CONFIG.traffic.box + 0.03, `stopped short of it (front at ${front.toFixed(2)})`);
  assert.ok(front > 9.4, `but came up to it (${front.toFixed(2)})`);
});

test('a busy crossroads: everyone gets through, nobody drives through anyone', () => {
  const ends = {};
  const { agents } = town((w) => {
    road(w, [2, 12], [22, 12]);
    road(w, [12, 2], [12, 22]);
    // a house at each arm's end, a shop at each other arm's end
    ends.w = w.placeStructure('house', w.grid.index(3, 13));
    ends.e = w.placeStructure('house', w.grid.index(21, 11));
    ends.n = w.placeStructure('house', w.grid.index(11, 3));
    ends.s = w.placeStructure('house', w.grid.index(13, 21));
  });
  // from each end to the other three: straight on, left and right, five cars apart on each
  const cars = [];
  for (const [from, tos] of [['w', 'ens'], ['e', 'wns'], ['n', 'swe'], ['s', 'nwe']]) {
    [...tos].forEach((to, k) => {
      for (let i = 0; i < 2; i++) {
        const plan = agents.driveRoute(ends[from], ends[to]);
        const a = { ...agents.agents.get(`${ends[from].id}:0`), id: `${from}${to}${i}` };
        agents.begin(a, plan, ends[to].id);
        a.state = 'out';
        a.s = 8.5 - (k * 2 + i) * 0.45; // queued up towards the junction
        cars.push(a);
      }
    });
  }
  only(agents, ...cars);
  let worst = Infinity;
  run(agents, 120, () => {
    const out = cars.filter((a) => a.state === 'out' && !a.afoot); // (not those on foot from their car to the door)
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i], b = out[j];
        const dot = a.hx * b.hx + a.hy * b.hy;
        if (Math.abs(dot) < 0.7) worst = Math.min(worst, Math.hypot(a.x - b.x, a.y - b.y));
      }
    }
  });
  const left = cars.filter((a) => a.state === 'out').map((a) => `${a.id} at ${a.x.toFixed(2)},${a.y.toFixed(2)}`);
  assert.deepEqual(left, [], 'everyone got through');
  assert.ok(worst > 0.1, `no two crossing each other overlapped (closest ${worst.toFixed(3)})`);
});

// (stage D: on the ways themselves)
test('a drive follows a curved way, not its dots', async () => {
  const { curveThrough } = await import('../src/roads/curves.js');
  const { w, agents } = town((w) => {
    const r = w.layWay('road', curveThrough([[0, 10], [8, 6], [15, 10], [22, 6], [29, 10]]));
    assert.ok(r.ok !== false, r.reason);
  });
  const g = agents.driveGraph();
  const curve = [...w.ways.edges.values()].find((e) => e.kind === 'road');
  const from = g.attach(4, 8, 1), to = g.attach(26, 8, 1);
  const way = agents.driveWay(from, to);
  assert.ok(way, 'a drive along the curve');
  assert.deepEqual(way.ways, [curve.id]);
  // every point of it on the curve
  for (const p of way.pts) assert.ok(g.attach(p[0], p[1], 1e-6), `${p} off the curve`);
  // and the map's edge is a way out at both ends
  assert.equal(agents.driveExits().length, 2);
});

test('a bus comes in, calls at the stops on the way and leaves', () => {
  const { agents } = town((w) => {
    road(w, [0, 10], [29, 10]);
    w.placeStructure('bus-stop', w.grid.index(8, 9));
    w.placeStructure('bus-stop', w.grid.index(20, 11));
  });
  const stops = agents.busStops();
  assert.equal(stops.length, 2);
  agents.agents.clear();
  assert.ok(agents.spawnBus(stops));
  const bus = [...agents.agents.values()].find((a) => a.bus);
  assert.ok(bus.legs.length >= 1);
  const calls = bus.legs.flatMap((l) => l.calls);
  assert.equal(calls.length, 2);
});

// Turning at a crossroads a car goes round in one curve: no corner it
// takes on the spot, nowhere a step back (the loop the lane's offset made
// on the inside of a tight turn).
test('a car turns at a crossroads in one curve', () => {
  let a, b;
  const { agents } = town((w) => {
    road(w, [2, 10], [18, 10]);
    road(w, [10, 2], [10, 18]);
    a = w.placeStructure('house', w.grid.index(3, 11));
    b = w.placeStructure('house', w.grid.index(11, 3));
  });
  const car = send(agents, a, b);
  for (const leg of [car.trip.out, car.trip.back]) {
    const p = leg.points.filter((q) => Math.hypot(q[0] - 10, q[1] - 10) < 1);
    let was = null;
    for (let i = 1; i < p.length; i++) {
      const h = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]);
      if (was !== null) assert.ok(Math.abs(Math.atan2(Math.sin(h - was), Math.cos(h - was))) < Math.PI / 4, 'a sharp turn');
      was = h;
    }
  }
});

// Someone on foot in the road: crossing it, a car stops for them; standing
// in it, it goes by them a little over to the side.
function walkerTown(lane = false) {
  let home, shop;
  const t = town((w) => {
    w.buildNetwork('road', runOf(w, [1, 5], [28, 5]), { lane });
    home = w.placeStructure('house', w.grid.index(2, 6));
    shop = w.placeStructure('jednota', w.grid.index(14, 6));
  });
  return { ...t, home, shop };
}
const runOf = (w, [x0, y0], [x1, y1]) => Array.from({ length: x1 - x0 + 1 }, (_, i) => w.grid.index(x0 + i, y0));

test('a car stops for someone crossing the road', () => {
  const { agents, home, shop } = walkerTown();
  const car = send(agents, home, shop, 'drive', 2);
  only(agents, car);
  const p = { id: 'actor:x', x: 8, y: 4.9 };
  agents.actors.set(p.id, p);
  let closest = Infinity;
  run(agents, 90, () => {
    if (car.x > p.x - 1.2 && p.y < 5.25) p.y += 0.002; // (steps out as it comes, and slowly across)
    if (car.state === 'out') closest = Math.min(closest, Math.hypot(car.x - p.x, car.y - p.y));
  });
  assert.ok(closest > 0.05, `kept off them (${closest.toFixed(3)})`);
  assert.notEqual(car.state, 'out', 'and got there after');
});

test('a car goes by someone standing on a lane, over to the side', () => {
  const { agents, home, shop } = walkerTown(true);
  const car = send(agents, home, shop, 'drive', 2);
  only(agents, car);
  const at = pointAt(car.trip.out, car.trip.out.total / 2);
  const p = { id: 'actor:x', x: at[0], y: at[1] };
  agents.actors.set(p.id, p);
  let closest = Infinity;
  run(agents, 90, () => { if (car.state === 'out') closest = Math.min(closest, Math.hypot(car.x - p.x, car.y - p.y)); });
  assert.notEqual(car.state, 'out', 'got by');
  assert.ok(closest > 0.045, `not through them (${closest.toFixed(3)})`);
});

test('two cars meeting on a lane each keep over and pass', () => {
  const { agents, home, shop } = walkerTown(true);
  const east = send(agents, home, shop, 'drive', 2);
  const west = send(agents, shop, home, 'drive', 2);
  only(agents, east, west);
  let closest = Infinity;
  run(agents, 90, () => { if (east.state === 'out' && west.state === 'out') closest = Math.min(closest, Math.hypot(east.x - west.x, east.y - west.y)); });
  assert.notEqual(east.state, 'out');
  assert.notEqual(west.state, 'out');
  assert.ok(closest > 0.07, `side by side, not through each other (${closest.toFixed(3)})`);
});
