// Being hit: the one way anything in a race spins a kart out, whatever it is. A system that finds something striking a
// kart calls `hitKart`, in `act` before systems/items.ts, which carries it out in the same tick.
import { fromBehind } from "./item_rules";
import { field } from "./items_field";

/** What became of a blow: nothing (the kart is out of the race, or safe for now), taken by what it trails, or a hit. */
export const MISSED = 0, TAKEN = 1, HIT = 2;

/** Something strikes kart `index` (its place in field.karts) from `from` ([x, y, z]). What a kart trails takes one blow from behind. */
export function hitKart(index, from) {
  const kart = field.karts[index];
  if (kart === undefined || !kart.on || kart.safe || field.hit.has(index)) return MISSED;
  if (kart.trails && !field.blocked.has(index) && fromBehind(from, kart)) {
    field.blocked.add(index);
    return TAKEN;
  }
  field.hit.add(index);
  return HIT;
}
