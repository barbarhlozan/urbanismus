// One build tool per structure family (BUILD_FAMILIES, created in main.js):
// the sizes of the same thing (park / large park…) share a tool, S switches
// between them. The pointer grabs the middle of the footprint; Tab rotates,
// Space goes to the next kind of it (def.kinds, in their order; a
// structure of one kind just gets another look). The preview shows exactly the variant that will
// be built.

import { footprintCenter, newSeed, categoryOf, kindsOf, kindShown } from '../../structures/index.js';
import { keyOf } from '../ui/keys.js';
import { UNLOCKS } from '../story/unlocks.js';
import { t, reasonText } from '../core/text.js';
import { nameOf, blurbOf, sizeOf } from '../ui/names.js';


export function createBuildTool(ctx, defs) {
  const { world, camera } = ctx;
  let variant = 0;
  // quarter turns from facing the viewer (Tab): buildings come facing
  // whoever's looking, whichever way the view is turned
  let rotation = 0;
  const placed = () => (rotation + camera.facingViewer()) % 4;
  let seed = newSeed();
  // the kind stepped to with Space (null: the seed picks, so buildings
  // placed one after another differ until the player chooses)
  let kind = null;
  const def = () => defs[variant];
  // single-dot buildings turn relative to their road (s.data.turn), except
  // those that always face it (def.facesRoad: no turning at all)
  const single = () => (def().footprint ?? [[0, 0]]).length === 1;
  const turnable = () => !def().facesRoad;
  // turned smoothly (not parks and squares: they keep to quarter turns)
  const smooth = () => turnable() && !def().site;
  const turn = () => (single() && turnable() ? rotation : 0);
  // placed freely (World.freePlacement, README, Free placement):
  // everything without a rule of its own (stations stay on the dots);
  // parks and squares turn only by quarters (World.freePlacement)
  const free = () => !def().canPlace;
  let point = null; // the pointer's world position (snap)
  // The building just put down, while the pointer is still on it: no
  // preview over it (it would only say the ground is taken – by what was
  // just built), until the pointer has left it once.
  let justBuilt = null;
  const onJustBuilt = () => {
    if (justBuilt == null) return false;
    if (point && world.structureAtPoint(...point)?.id === justBuilt) return true;
    justBuilt = null;
    return false;
  };
  const built = (s) => {
    if (!s) return;
    justBuilt = s.id;
    seed = newSeed();
  };
  // A building placed freely faces its road (or, with none near, the
  // viewer) and is turned from there by `twist` (radians): the scroll
  // wheel turns it smoothly, Tab or the Turn button by TURN_STEP.
  let twist = 0;
  const TURN_STEP = Math.PI / 12;
  const WHEEL_TURN = 0.004; // radians per wheel pixel
  const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const freeAt = () => point && (smooth()
    ? world.freePlacement(def().id, point[0], point[1], { rotation: placed(), seed, twist })
    : world.freePlacement(def().id, point[0], point[1], { rotation: placed(), turn: turn(), seed }));
  const rotate = () => {
    if (!turnable()) return;
    if (free() && smooth()) twist = norm(twist + TURN_STEP);
    else rotation = (rotation + 1) % 4;
  };
  // what's kept with a building placed freely: the quarter turns away from
  // its road its twist comes to (joined walls skip turned houses)
  const freeData = () => {
    if (!smooth()) return data();
    const q = Math.round(twist / (Math.PI / 2)) & 3;
    return { ...(q ? { turn: q } : {}), ...(kind ? { kind } : {}) };
  };
  const data = () => ({ ...(turn() ? { turn: turn() } : {}), ...(kind ? { kind } : {}) });
  const reroll = () => {
    const kinds = kindsOf(def());
    if (kinds.length > 1) {
      const now = kindShown(def(), { seed, data: data() });
      kind = kinds[(kinds.indexOf(now) + 1) % kinds.length];
    }
    seed = newSeed();
  };
  // sizes that may be built (src/story/unlocks.js); the Size button skips the rest
  const open = () => defs.filter((d) => UNLOCKS.allows(d.id));
  const resize = () => {
    for (let k = 1; k <= defs.length; k++) {
      const i = (variant + k) % defs.length;
      if (UNLOCKS.allows(defs[i].id)) { variant = i; kind = null; return; }
    }
  };

  return {
    id: `build:${defs[0].id}`,
    label: nameOf(defs[0]),
    blurb: blurbOf(defs[0]),
    defs,
    group: categoryOf(defs[0]),
    touchConfirm: true,
    // the type in hand (the size picked with Shift)
    get type() { return def().id; },

    // params: { type, rotation } picks up a copy of a built structure
    // (right-click on it)
    enter(params) {
      justBuilt = null;
      const i = defs.findIndex((d) => d.id === params.type && UNLOCKS.allows(d.id));
      if (i >= 0) variant = i;
      else if (!UNLOCKS.allows(def().id)) resize();
      if (params.rotation != null) rotation = (params.rotation - camera.facingViewer() + 4) % 4;
      if (params.turn != null && single()) rotation = params.turn;
      kind = kindsOf(def()).includes(params.kind) ? params.kind : null;
    },

    snap(x, y) {
      point = [x, y];
      if (free()) return world.grid.nodeAt(x, y);
      const [cx, cy] = footprintCenter(def(), placed());
      return world.grid.nodeAt(x - cx, y - cy);
    },

    click(node) {
      if (!UNLOCKS.allows(def().id) || UNLOCKS.left(def().id) <= 0) return;
      if (free()) {
        const p = freeAt();
        if (p?.check.ok) built(world.placeStructureAt(def().id, p.x, p.y, p.angle, { seed, data: freeData() }));
        return;
      }
      const at = world.placementFor(def().id, node, placed());
      built(world.placeStructure(def().id, at.node, { rotation: at.rotation, seed, data: data() }));
    },

    // the scroll wheel turns a building placed freely (else the map zooms)
    wheel(e) {
      if (!free() || !smooth()) return false;
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      twist = norm(twist + (e.deltaY + e.deltaX) * px * WHEEL_TURN);
      return true;
    },

    key(e) {
      if (e.key === 'Tab') rotate();
      else if (keyOf(e) === ' ') reroll();
      else if (e.key === 'Shift' && !e.repeat && open().length > 1) resize();
      else return false;
      return true;
    },

    actions: () => [
      ...(open().length > 1 ? [{ label: `${t('size')}: ${sizeOf(def())}`, key: 'Shift', run: resize }] : []),
      ...(turnable() ? [{ label: t('rotate'), icon: 'rotate', key: 'Tab', run: rotate }] : []),
      { label: t('another-look'), icon: 'another-look', key: 'Space', run: reroll },
    ],

    overlay(kit, hover) {
      if (hover < 0 || onJustBuilt()) return '';
      const d = def();
      if (free()) {
        const p = freeAt();
        if (!p) return '';
        // the story allows no more of it (UNLOCKS.left): faded, crossed,
        // wherever it's held
        if (UNLOCKS.left(d.id) <= 0) return kit.ghostAt(d, p.x, p.y, p.angle, seed, { blocked: true, data: freeData() }) + kit.crossAt(p.x, p.y) + kit.noteAt(p.x, p.y, reasonText('None left'));
        // where it can't stand: faded, with a cross – or the steep-hill sign
        // (and why, by the cross)
        const mark = p.check.ok ? '' : p.check.reason === 'Too steep' ? kit.steepAt(p.x, p.y) : kit.crossAt(p.x, p.y) + kit.noteAt(p.x, p.y, reasonText(p.check.reason));
        // across a way: the bend it will take round the building, sketched
        const bends = (p.check.detours ?? []).map(({ edge, pts }) => kit.sketchPath(pts, `preview ${world.ways.edges.get(edge)?.kind ?? 'path'}`)).join('');
        return bends + kit.ghostAt(d, p.x, p.y, p.angle, seed, { blocked: !p.check.ok, data: freeData() }) + mark;
      }
      const at = world.placementFor(d.id, hover, placed());
      if (at.check.ok) {
        let out = kit.ghost(d, at.node, world.facingRotation(d.id, at.node, at.rotation, turn()), seed, { data: data() });
        // the track a station will lay
        if (at.check.lay) out += kit.path(at.check.lay.map((f) => world.networks.rail.dot(f)), 'preview rail', null);
        return out;
      }
      // it can't go here: still show it where it would stand, faded, with
      // a cross on each of its dots – or, where the ground is too steep to
      // build on, a steep-hill sign
      const nodes = world.footprintNodes(d.id, hover, placed());
      const ghost = nodes.includes(-1) ? '' : kit.ghost(d, hover, world.facingRotation(d.id, hover, placed(), turn()), seed, { blocked: true, data: data() });
      return ghost + nodes.map((n) => (n >= 0 && world.tooSteepToBuild(n, d.id) ? kit.steep(n) : kit.cross(n))).join('');
    },
  };
}
