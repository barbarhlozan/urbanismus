// Posed: a hunter's high seat at the edge of the woods – four poles a
// little apart at the foot, a boarded box on top with a slit to look out
// of and a lean-to roof, a ladder up to it. Set where the woods meet the
// meadow; from it someone sits the night out and watches who comes. A
// small thing (def.small), with no house number: not a building anyone
// lives in. (In the showcase's story it's one of the two things the
// village can't have both of: storyteller, story/showcase/story.txt.)

// Sizes as the wayside crosses have them: a man stands about 0.09, so the
// seat, some four metres up, is at about 0.2.
const FOOT = 0.034, TOP = 0.024, SEAT = 0.2, BOX = 0.06;
const POLE = { width: 1.4, stroke: 'main' };

function posed(g) {
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  g.detailed(1, () => {
    g.solid(0, 0, SEAT / 2);
    for (const [sx, sy] of legs) g.line([[sx * FOOT, sy * FOOT, 0], [sx * TOP, sy * TOP, SEAT]], POLE);
    // a brace across two sides, as a farmer nails one on
    g.line([[-FOOT * 0.8, -FOOT * 0.8, 0.04], [TOP, -TOP * 1.05, SEAT * 0.62]]);
    g.line([[FOOT * 0.8, -FOOT * 0.8, 0.04], [TOP * 1.05, TOP, SEAT * 0.62]]);
    // the ladder, leaning against the front up to the seat
    for (const sx of [-1, 1]) g.line([[sx * 0.011, -0.075, 0], [sx * 0.011, -TOP - 0.004, SEAT]]);
  });
  g.detailed(2, () => {
    for (let k = 1; k < 7; k++) {
      const f = k / 7, y = -0.075 + (0.075 - TOP - 0.004) * f, z = SEAT * f;
      g.line([[-0.011, y, z], [0.011, y, z]]);
    }
  });
  // the box, boarded, and its roof sloping to the back
  g.wood = true;
  g.box(-BOX / 2, -BOX / 2, SEAT, BOX, BOX, 0.052);
  g.roofed(-BOX / 2 - 0.006, -BOX / 2 - 0.008, SEAT + 0.052, BOX + 0.012, BOX + 0.016, 0, { h: 0.014, ridge: 'x' });
  g.wood = false;
  // the slit to look out of, along the front
  g.detailed(1, () => g.line([[-BOX * 0.36, -BOX / 2, SEAT + 0.036], [BOX * 0.36, -BOX / 2, SEAT + 0.036]], { facing: [0, -1, 0], width: 1.6 }));
}

export const highSeat = {
  id: 'posed',
  name: 'High seat',
  blurb: 'At the edge of the woods, to watch from',
  category: 'spaces',
  code: 'PS',
  tags: [],
  access: 'any',
  small: true,
  numbered: false,
  footprint: [[0, 0]],
  stats: {},
  agents: 0,
  sim: { destinations: [] },
  yards: [],
  draw(g) {
    posed(g);
  },
};
