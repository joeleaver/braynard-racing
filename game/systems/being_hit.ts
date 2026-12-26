// Being hit: the one way anything in a race spins a kart out, whatever it is. A system that finds something striking
// a kart (systems/loose_items.ts, systems/hazards.ts) calls `hitKart`, in `act` before
// systems/items.ts, which carries it out with `spinOut` in the same tick: a one-second spin that costs most of the
// speed (systems/kart.ts turns it), then a moment in which nothing hits it again.
import { BALE, RULES } from "../data/items";
import { fromBehind } from "./item_rules";
import { takesBlow } from "./chase_rules";
import { field } from "./items_field";

/** What became of a blow: nothing (the kart is out of the race, or safe for now), taken by what it trails, or a hit. */
export const MISSED = 0, TAKEN = 1, HIT = 2;

/**
 * Something strikes kart `index` (its place in field.karts) from `from` ([x, y, z]): from the kart's own place for what
 * falls on it, which nothing it trails takes or is used up by. `nest` for a hornet nest, which only a hay bale takes.
 * What a kart trails takes one blow: a second in the same tick gets through. Gives what became of it.
 */
export function hitKart(index: number, from: readonly number[], nest = false): number {
  const kart = field.karts[index];
  if (kart === undefined || !kart.on || kart.safe || field.hit.has(index)) return MISSED;
  const trails = kart.trails > 0 && !field.blocked.has(index);
  if (takesBlow({ trails, bale: kart.trails === BALE, behind: fromBehind(from, kart), nest })) {
    field.blocked.add(index);
    return TAKEN;
  }
  field.hit.add(index);
  return HIT;
}

const fields: Record<string, PwField> = Object.fromEntries(["spun", "safe", "spinYaw", "hits"].map((n) => [n, pw.component("kart_items").property(n)]));
const racer = pw.field("kart", "racer");

/** Starts a hit kart's spin from the way it faces (`heading`, in radians), and the time in which nothing hits it. */
export function spinOut(kart: PwObject, heading: number) {
  kart.set(fields.spun, RULES.spin);
  kart.set(fields.safe, RULES.spin + RULES.safe);
  kart.set(fields.spinYaw, heading);
  kart.set(fields.hits, kart.get(fields.hits) + 1);
  kart.play(pw.sound(`Hit: ${kart.get(racer)}`));
}
