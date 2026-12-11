// One build tool per structure (created in main.js, in the order of
// STRUCTURES): a bigger size of a thing is a building of its own, with its own
// name, so the dock never says how big. The pointer grabs the middle of the footprint; Tab rotates,
// Space goes to the next kind of it (def.kinds, in their order; a
// structure of one kind just gets another look). The preview shows exactly the variant that will
// be built.

import { footprintCenter, newSeed, categoryOf, kindsOf, kindShown } from '../../structures/index.js';
import { keyOf } from '../ui/keys.js';
import { UNLOCKS } from '../story/unlocks.js';
import { t, reasonText } from '../core/text.js';
import { nameOf, blurbOf } from '../ui/names.js';
import { settler } from '../ui/motion.js';
import { ALIGN } from './align.js';

// A house taken in hand comes a little askew, up to LEAN either way, so a
// village laid out away from the roads doesn't stand in ranks; by a road it
// lines up with it all the same (World.freePlacement).
const LEAN = (10 * Math.PI) / 180;
// How much further than the pointer the building may move in one frame
// before it counts as a jump (onto a road, flush to a wall, to the next
// dot) and glides there instead (world units).
const JUMP = 0.06;


export function createBuildTool(ctx, structure) {
  const { world, camera } = ctx;
  // quarter turns from facing the viewer (Tab): buildings come facing
  // whoever's looking, whichever way the view is turned
  let rotation = 0;
  const placed = () => (rotation + camera.facingViewer()) % 4;
  let seed = newSeed();
  // the kind stepped to with Space (null: the seed picks, so buildings
  // placed one after another differ until the player chooses)
  let kind = null;
  const def = () => structure;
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
  const askew = () => (categoryOf(def()) === 'housing' && free() && smooth() ? (Math.random() * 2 - 1) * LEAN : 0);
  let lean = 0;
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
    lean = askew();
  };
  // Where the preview is shown: where it stands, except that a jump the
  // pointer didn't make (World.freePlacement turning it to a road, fitting
  // it to a wall, the next dot) and every turn glide there over a moment
  // (motion.js settler) – what's built is where it stands.
  const glide = settler();
  let was = null; // the last frame's: where it stood, its angle, the pointer
  const shown = (x, y, angle = 0) => {
    if (was && point) {
      const mx = point[0] - was.px, my = point[1] - was.py;
      const jx = x - was.x - mx, jy = y - was.y - my;
      const jumped = Math.hypot(x - was.x, y - was.y) > Math.hypot(mx, my) + JUMP;
      const ja = norm(angle - was.angle);
      if (jumped || ja) glide.jump([jumped ? jx : 0, jumped ? jy : 0, ja]);
    }
    was = point && { x, y, angle, px: point[0], py: point[1] };
    const [dx = 0, dy = 0, da = 0] = glide.left();
    return [x + dx, y + dy, angle + da];
  };
  const settled = () => {
    glide.clear();
    was = null;
  };
  // A building placed freely faces its road (or, with none near, the
  // viewer) and is turned from there by `twist` (radians): the scroll
  // wheel turns it smoothly, Tab or the Turn button by TURN_STEP.
  let twist = 0;
  const TURN_STEP = Math.PI / 12;
  const WHEEL_TURN = 0.004; // radians per wheel pixel
  const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const freeAt = () => point && (smooth()
    ? world.freePlacement(def().id, point[0], point[1], { rotation: placed(), seed, twist, lean, align: ALIGN.on })
    : world.freePlacement(def().id, point[0], point[1], { rotation: placed(), turn: turn(), seed, align: ALIGN.on }));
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
  return {
    id: `build:${structure.id}`,
    label: nameOf(structure),
    blurb: blurbOf(structure),
    def: structure,
    group: categoryOf(structure),
    touchConfirm: true,
    type: structure.id,

    // params: { type, rotation } picks up a copy of a built structure
    // (right-click on it)
    enter(params) {
      justBuilt = null;
      settled();
      lean = params.rotation == null ? askew() : 0; // (a copy picked up: as it stood)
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
      else return false;
      return true;
    },

    actions: () => [
      ...(turnable() ? [{ label: t('rotate'), icon: 'rotate', key: 'Tab', run: rotate }] : []),
      { label: t('another-look'), icon: 'another-look', key: 'Space', run: reroll },
    ],

    overlay(kit, hover) {
      if (hover < 0 || onJustBuilt()) {
        settled();
        return '';
      }
      const d = def();
      if (free()) {
        const at = freeAt();
        if (!at) return '';
        const [x, y, angle] = shown(at.x, at.y, at.angle);
        const p = { ...at, x, y, angle };
        // the story allows no more of it (UNLOCKS.left): faded, crossed,
        // wherever it's held
        if (UNLOCKS.left(d.id) <= 0) return kit.ghostAt(d, p.x, p.y, p.angle, seed, { blocked: true, data: freeData() }) + kit.crossAt(p.x, p.y) + kit.noteAt(p.x, p.y, reasonText('None left'));
        // where it can't stand: faded, with the sign for why (water, a
        // building, the steep hill) – or a cross, and why in words
        const mark = p.check.ok ? '' : kit.blockedAt(p.x, p.y, p.check.reason, reasonText(p.check.reason));
        // across a way: the bend it will take round the building, sketched
        const bends = (p.check.detours ?? []).map(({ edge, pts }) => kit.sketchPath(pts, `preview ${world.ways.edges.get(edge)?.kind ?? 'path'}`)).join('');
        return bends + kit.ghostAt(d, p.x, p.y, p.angle, seed, { blocked: !p.check.ok, data: freeData() }) + mark;
      }
      const at = world.placementFor(d.id, hover, placed());
      // on the dots: it hops from one to the next, so slid there (in the picture only)
      const slid = (svg, node) => {
        const [x, y] = world.grid.xy(node);
        const [gx, gy] = shown(x, y);
        if (gx === x && gy === y) return svg;
        const z = world.terrain.heightAt(x, y);
        const [ax, ay] = camera.project(x, y, z), [bx, by] = camera.project(gx, gy, z);
        return `<g transform="translate(${(bx - ax).toFixed(2)} ${(by - ay).toFixed(2)})">${svg}</g>`;
      };
      if (at.check.ok) {
        let out = slid(kit.ghost(d, at.node, world.facingRotation(d.id, at.node, at.rotation, turn()), seed, { data: data() }), at.node);
        // the track a station will lay
        if (at.check.lay) out += kit.path(at.check.lay.map((f) => world.networks.rail.dot(f)), 'preview rail', null);
        return out;
      }
      // it can't go here: still show it where it would stand, faded, with
      // the sign for why on each of its dots that can't have it (the words
      // once, by the first cross)
      const nodes = world.footprintNodes(d.id, hover, placed());
      const ghost = nodes.includes(-1) ? '' : slid(kit.ghost(d, hover, world.facingRotation(d.id, hover, placed(), turn()), seed, { blocked: true, data: data() }), hover);
      let said = false;
      return ghost + nodes.map((n) => {
        if (n < 0) return '';
        const why = world.dotBlocked(n, d.id);
        if (!why) return '';
        const words = said || ['Too steep', 'Water', 'Occupied'].includes(why) ? '' : reasonText(why);
        if (words) said = true;
        return kit.blockedAt(...world.grid.xy(n), why, words);
      }).join('') || nodes.map((n) => kit.cross(n)).join('') + (nodes[0] >= 0 ? kit.noteAt(...world.grid.xy(nodes[0]), reasonText(at.check.reason)) : '');
    },
  };
}
