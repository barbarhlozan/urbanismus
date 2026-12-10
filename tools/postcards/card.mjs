// The postcards' size and what their backs say. Sizes in mm, each card
// with `bleed` of picture round it for the cut to go into. Two sizes
// ($CARD): `mini`, 18 to a sheet of A4, three across and six down, the
// crop marks in the margin left over; and `a6`, a postcard as the post
// takes it, on its own. Both on their side and of the same proportions,
// so the A6 back fits the mini card too. `horizon`: where the photos' horizon is (PHOTO.horizon),
// lower on the nearly square mini card, for less of the meadow in front.
// `name`: the village's name on the front, its size and how far in from
// the card's bottom left corner (mm). `back`: the QR code's size (mm; on the
// mini card bigger than the A6's would be scaled, for a phone to read it)
// and the address lines' letters (pt).
export const FORMATS = {
  mini: { w: 62, h: 44, bleed: 2, horizon: 0.62, name: { pt: 9, left: 4, bottom: 3.5 }, back: { qr: 13, pt: 7 } },
  a6: { w: 148, h: 105, bleed: 2, horizon: 0.62, name: { pt: 15, left: 7, bottom: 6 }, back: { qr: 24, pt: 13 } },
};
export const FORMAT = process.env.CARD ?? 'mini';
export const CARD = FORMATS[FORMAT];
// where its pictures are kept, under press/postcards/
export const SHOTS = FORMAT === 'mini' ? 'shots' : `shots-${FORMAT}`;
export const SHEET = { w: 210, h: 297, cols: 3, rows: 6 };
// CSS px per mm the pictures are taken at (the map at its own scale; drawn
// twice as fine, about 300 dpi)
export const PX = 8;

export const BACK = {
  ink: '#2b2925',
  // the inks a card's back may be written in (shots.json `ink`): the blue
  // pen's for the pictures drawn in blue
  inks: { blue: '#424493' },
  paper: '#ebe7dd', // the game's paper, round the names on the fronts
  // printed on a paper of its own ($PAPER=game: on white, the game's
  // printed too): the game's paper taken out of the pictures (faces.mjs
  // whiten), the backs left bare
  blank: process.env.PAPER !== 'game',
  text: 'Malá černobílá hra o stavění vesnice, celá kreslená perem. Vyveď cestu, postav chalupy, kostel a hospodu – a dívej se, jak se ve vsi žije.',
  link: 'mlozanek.itch.io/dedina',
  // the back: written on its address lines, and in its QR code
  lines: ['Dědina', 'mlozanek.itch.io/dedina', '@mlozanek'],
  url: 'https://mlozanek.itch.io/dedina',
  // under it, small: which village is on the front
  from: (card) => `Na obrázku: ${card.name}`,
};
