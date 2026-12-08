// The postcards' size and what their backs say. Sizes in mm: 12 cards to
// a sheet of A4, three across and four down, each with `bleed` of picture
// round it for the cut to go into, the crop marks in the margin left over.
export const CARD = { w: 62, h: 67, bleed: 2 };
export const SHEET = { w: 210, h: 297, cols: 3, rows: 4 };
// CSS px per mm the pictures are taken at (the map at its own scale; drawn
// twice as fine, about 300 dpi)
export const PX = 8;

export const BACK = {
  ink: '#2b2925',
  paper: '#ebe7dd', // the game's paper, round the names on the fronts
  text: 'Malá černobílá hra o stavění vesnice, celá kreslená perem. Vyveď cestu, postav chalupy, kostel a hospodu – a dívej se, jak se ve vsi žije.',
  link: 'dedina.itch.io',
  // under it, small: which village is on the front
  from: (card) => `Na obrázku: ${card.name}`,
};
