// The hammer: a building clicked goes one step further to ruin – windows
// broken and boarded up, holes in the roof, the fence falling apart
// (render/decay.js) – and from the worst back to kept, so a few clicks go
// round all four. Only the drawing changes: who lives there stays. Like
// Erase it stands in the Build menu's box of loose things (ui/buildMenu.js),
// and ⌘Z takes a blow back. Locked with the other controls (`hammer` in
// story/unlocks.txt): the story lets its own buildings go (`decay`).

import { t } from '../core/text.js';

const WORST = 3; // (World.setDecay: 0 kept … 3 falling down)

export function createHammerTool(ctx) {
  const { world, renderer } = ctx;
  let point = null;

  // a building standing (a ruin burnt down has nothing left to break)
  const target = () => {
    const s = point && world.structureAtPoint(...point);
    return s && !s.ruin ? s : null;
  };

  return {
    id: 'hammer',
    label: t('tool.hammer'),
    blurb: t('tool.hammer.blurb'),

    snap(x, y) {
      point = [x, y];
      return world.grid.nodeAt(x, y);
    },

    click() {
      const s = target();
      if (s) world.setDecay(s.id, ((s.data.decay ?? 0) + 1) % (WORST + 1));
    },

    // the building a click would hit, in the secondary colour (as Erase shows it)
    overlay() {
      if (renderer) renderer.erasing = target() ? `s${target().id}` : null;
      return '';
    },

    exit() {
      if (renderer) renderer.erasing = null;
    },
  };
}
