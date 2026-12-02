// The night: two recordings one over the other, each a bed that never comes
// round the same (bed.js) – crickets with a dog far off, and the open
// fields under them. They come as the birds go quiet in the evening and go
// before the dawn's. Crickets sing less in bad weather, as the birds do.

import { Bed } from './bed.js';
import { through } from './birds.js';
import { load } from './sounds.js';

export const NIGHT = {
  volume: { country: 1.3, fields: 0.5 },
  country: { stretch: [10, 18], fade: 4, drift: 0.03 },
  fields: { stretch: [14, 28], fade: 5, drift: 0.02 },
  // how much of the night is heard, 0 … 1, by the hour
  hours: [[0, 1], [3, 1], [5, 0], [20, 0], [22.5, 1], [24, 1]],
};

export const nightAt = (hour) => through(NIGHT.hours, hour);

export class Night {
  constructor(ctx, out) {
    this.country = new Bed(ctx, out, load(ctx, 'nightCountry'), NIGHT.country);
    this.fields = new Bed(ctx, out, load(ctx, 'nightFields'), NIGHT.fields);
  }

  // How much of it is heard (0 … 1), and how fair it is (0 … 1, the
  // weather's birds), eased to.
  level(k, fair, ease) {
    this.country.level(NIGHT.volume.country * k * fair, ease);
    this.fields.level(NIGHT.volume.fields * k, ease);
  }

  frame() {
    this.country.frame();
    this.fields.frame();
  }
}
