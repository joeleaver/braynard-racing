// What the tests of rivals' items share: how long a rival has sat on a thing for no reason. No tests of its own.
import { BALE, EGG, HONK, TOMATO } from "../data/items";

/** A rival lets go of what it trails after this long, in seconds (TIRED twice over, systems/item_rules.ts)... */
export const ENOUGH = 24;
/** ...and has this long to do it: longer is sitting on it. */
export const LET_GO = 2;

/** Whether a rival rightly keeps `item` for as long as `chaser` is after it: a bale and a Honk against anything, an egg against a tomato. */
const guards = (item, chaser) => (item === BALE || item === HONK ? chaser > 0 : item === EGG && chaser === TOMATO);

/**
 * Watches one rival: each call says what it has (`item`, 0 for nothing), how long it has had it (`had`, seconds),
 * what is after it, however far off (`chaser`, that item's number, 0 for nothing) and how long it is since the last call (`dt`), and
 * answers how long it has kept the thing for no reason. That is the time over ENOUGH, but no more than the time
 * since the thing was last of use against what was after it (`guards`).
 */
export function overHeld() {
  let calm = Infinity;
  return ({ item, had, chaser, dt }) => {
    calm = guards(item, chaser) ? 0 : calm + dt;
    return item === 0 ? 0 : Math.max(0, Math.min(had - ENOUGH, calm));
  };
}
