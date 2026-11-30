// The animals' shared hand (deer.js, livestock.js): sketched as the
// walkers are (people.js sketchFigure), as an architect puts a cow into a
// field – no outline round it: one line along the top, from the back of
// the hind hoof up round the rump, along the back, round the chest and
// down the front of the foreleg, another underneath, up the back of the
// foreleg, along the belly and down the hind leg; so the near legs are
// each two lines with paper between, and a dark hoof stroke under each.
// The far legs are single strokes behind. Inside it is paper (fig-fill),
// hiding what's behind.
//
// Sketch units: x forward (facing right), y up negative, the ground at 0;
// `s` scene px per unit.

import { PEOPLE, smooth, lumpyRound } from './people.js';

const r2 = (n) => Math.round(n * 100) / 100;

// The hand for one animal: points scaled by `s` and each a little off
// (as the walkers'), strokes bowed through a point between each two.
export function hand(rnd, s) {
  const wob = () => PEOPLE.wobble * 2.5 * s * (rnd() * 2 - 1);
  const S = ([x, y]) => [x * s, y * s];
  const sp = (pts, k = 1) => pts.map((p) => { const [x, y] = S(p); return [x + wob() * k, y + wob() * k]; });
  const stroke = (pts) => {
    const q = sp(pts), all = [];
    q.forEach((p, i) => { if (i) all.push([(q[i - 1][0] + p[0]) / 2 + wob() * 0.6, (q[i - 1][1] + p[1]) / 2 + wob() * 0.6]); all.push(p); });
    return smooth(all, false);
  };
  const shape = (pts) => smooth(sp(pts), true);
  const blob = ([x, y], rx, ry, lump = 0.2, n = 5) => lumpyRound(rnd, x * s, y * s, rx * s, ry * s, lump, n);
  // legs steadier than the rest: thin strokes show every wobble
  const leg = (pts) => smooth(sp(pts, 0.3), false);
  return { s, S, sp, stroke, shape, blob, leg };
}

// A four-legged body as [class, d] parts, far legs first. `o`:
//   rear, chest     x of the rump's and the chest's ends
//   top, bot        y of the back and the belly
//   hind, fore      x of the near hind and fore leg (the far ones `far` behind them)
//   leg             a leg's width
//   hock            how far back the hind leg bends at the hock (0: straight)
//   spread          the feet apart, stepping (0 standing)
//   rump, withers   how far the back rises over the hips and the shoulders
//   lying           folded down on the grass: no legs, the belly on the ground
//   ink             inked in all over (a dark cow), not paper
export function quadruped(h, o) {
  const { rear, chest, top, bot, hind, fore, leg, hock = 0, spread = 0, far = 0.1, rump = 0, withers = 0 } = o;
  const mid = (top + bot) / 2, w = leg / 2;
  const parts = [];
  const hoof = (x) => `M${r2(x * h.s)} ${r2(-0.02 * h.s)}l${r2(leg * 1.1 * h.s)} 0`;
  if (o.lying) {
    const outer = [[rear + 0.12, -0.01], [rear - 0.01, mid + 0.04], [rear + 0.1, top - rump], [(rear + chest) / 2, top + 0.02],
      [chest - 0.12, top - withers], [chest + 0.02, mid], [chest - 0.04, -0.01]];
    const q = h.sp(outer);
    parts.push([o.ink ? 'fig-ink' : 'fig-fill', `${smooth(q, false)}Z`]);
    parts.push(['fig-side', smooth(q, false)]);
    // a foreleg folded under the chest, its hoof out in front
    parts.push(['fig-side', h.leg([[chest - 0.24, -0.03], [chest + 0.1, -0.03]])]);
    parts.push(['fig-foot', hoof(chest + 0.08)]);
    return parts;
  }
  // where each foot is: the near hind and the far fore back, the others
  // forward, as a step has them
  const fH = spread, fF = -spread;
  // a leg's middle line, top to hoof: the hind one back at the hock
  const hindLeg = (x, f) => [[x, bot + 0.04], [x - hock + f / 2, bot * 0.45], [x - hock * 0.15 + f, 0]];
  const foreLeg = (x, f) => [[x, bot + 0.04], [x + f / 2, bot * 0.5], [x + f, 0]];
  // the far legs: one stroke each and a hoof, under the paper
  const farHind = hindLeg(hind - far, -fH), farFore = foreLeg(fore - far, -fF);
  parts.push(['fig-side', h.leg(farHind) + h.leg(farFore)]);
  parts.push(['fig-foot', hoof(farHind[2][0] - w) + hoof(farFore[2][0] - w)]);
  // the near legs' two sides
  const side = (pts, k) => pts.map(([x, y], i) => [x + k * w * (i === 2 ? 0.8 : 1), y]);
  const hl = hindLeg(hind, fH), fl = foreLeg(fore, fF);
  const outer = h.sp([
    ...side(hl, -1).reverse(),
    [rear + 0.02, mid + 0.06], [rear + 0.12, top - rump * 0.5], [rear + 0.3, top - rump], [(rear + chest) / 2, top + 0.02],
    [chest - 0.2, top - withers], [chest - 0.04, top + 0.06], [chest + 0.02, mid + 0.04],
    ...side(fl, 1).slice(0, 1).map(([x, y]) => [x, y + 0.02]), ...side(fl, 1).slice(1),
  ]);
  const under = h.sp([
    ...side(fl, -1).reverse(),
    [fore - w - 0.08, bot + 0.01], [(rear + chest) / 2, bot + 0.03], [hind + w + 0.08, bot + 0.01],
    ...side(hl, 1),
  ]);
  parts.push([o.ink ? 'fig-ink' : 'fig-fill', `${smooth(outer, false)}L${smooth(under, false).slice(1)}Z`]);
  parts.push(['fig-side', smooth(outer, false) + smooth(under, false)]);
  parts.push(['fig-foot', hoof(hl[2][0] - w) + hoof(fl[2][0] - w)]);
  return parts;
}
