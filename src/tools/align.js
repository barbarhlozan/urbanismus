// Whether a building brought near a road turns to face it and stands back
// from it in line (World.freePlacement), or stands where it's put and as
// it's turned. Off unless the player turns it on in Settings: many build
// close and by eye, and the turning took the building out of their hand.
// A building that needs the road (industry, a bus stop) goes to it all
// the same. Kept in the browser, not with the town.

const KEY = 'urbanismus.align';

let on = false;
try { on = localStorage.getItem(KEY) === '1'; } catch { /* no storage: off */ }

export const ALIGN = {
  get on() { return on; },
  set(value) {
    on = !!value;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* kept for this visit only */ }
  },
};
