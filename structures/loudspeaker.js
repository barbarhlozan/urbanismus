// The village loudspeaker (obecní rozhlas): a pole with its horns, set by
// a street or on the náves. While one stands the village hears its
// announcements (src/audio/radio.js), from the nearest one, the further
// ones' echo after it; with none, nobody announces anything.

import { loudspeakerPole } from './kit.js';

export const loudspeaker = {
  id: 'loudspeaker',
  name: 'Village loudspeaker',
  blurb: 'Announcements and a song',
  category: 'spaces',
  code: 'A',
  access: 'any',
  small: true,
  body: [-0.07, -0.07, 0.07, 0.07], // (drawn in lines: given, not measured)
  numbered: false,
  footprint: [[0, 0]],
  stats: {},
  agents: 0,
  sim: { destinations: [] },
  yards: [],
  kinds: ['two', 'four'],
  draw(g, s) {
    const pick = g.pick(this.kinds);
    const kind = this.kinds.includes(s?.data?.kind) ? s.data.kind : pick;
    loudspeakerPole(g, kind === 'four' ? 4 : 2);
  },
};
