// The Build menu's drawings of buildings are the map's own drawings, whole:
// thousands of pen strokes in a group, each a live SVG element that the page
// styles, lays out and paints again every time the drawer opens – frames of
// 100 ms and more in a big town. So each is drawn once into a picture (an
// <img> of the same drawing, its styles written into it), which the browser
// rasterizes once and after that only shows; drawn again when the colours
// change (theme.js sets them on <html>).
//
//   pictureIcons(boxes)    the drawings in these boxes (.bm-icon) as pictures

// the computed styles written onto each stroke (a picture doesn't see the
// page's CSS), as ui/prints.js does for a photo – not whether it's visible:
// a drawer folded away is hidden, the drawing in it isn't
const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'vector-effect'];

const drawings = new WeakMap(); // box -> its drawing's markup, to draw again
const urls = new WeakMap(); // box -> its picture's URL, let go when drawn again

// How the page looks now: what theme.js changes on <html>.
const look = () => `${document.documentElement.className}|${document.documentElement.style.cssText}`;

export function pictureIcons(boxes) {
  const now = look();
  for (const box of boxes) {
    if (box.dataset.drawnFor === now) continue;
    if (drawings.has(box)) box.innerHTML = drawings.get(box); // (the colours changed: from the drawing again)
    const svg = box.querySelector('svg');
    if (!svg) continue;
    drawings.set(box, box.innerHTML);
    const cs = getComputedStyle(box);
    const w = parseFloat(cs.width) || 48, h = parseFloat(cs.height) || w;
    const copy = svg.cloneNode(true);
    const from = [...svg.querySelectorAll('*')], to = [...copy.querySelectorAll('*')];
    from.forEach((el, i) => {
      const s = getComputedStyle(el);
      if (s.display === 'none') return to[i].remove();
      to[i].setAttribute('style', PROPS.map((p) => `${p}:${s.getPropertyValue(p)}`).join(';'));
    });
    // (the size it's shown at: its strokes keep their width on screen,
    // vector-effect, as they did in the page)
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', w);
    copy.setAttribute('height', h);
    copy.removeAttribute('class');
    copy.setAttribute('style', 'overflow:visible');
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
    if (urls.has(box)) URL.revokeObjectURL(urls.get(box));
    urls.set(box, url);
    const img = new Image();
    img.className = 'icon-picture';
    img.alt = '';
    img.decoding = 'async';
    img.src = url;
    box.replaceChildren(img);
    box.dataset.drawnFor = now;
  }
}

// Whenever the colours change, `redraw` (the boxes drawn again as they come in sight).
export function onLookChange(redraw) {
  let was = look();
  new MutationObserver(() => {
    const now = look();
    if (now !== was) { was = now; redraw(); }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
}
