// The items a feed sack gives, as data (Design, "Items"): what each is, how likely the draw is to give it to a
// kart so far behind the leader, and every timing and speed the rules use. Tuning items means editing here.

/** What a kart's `item` and a loose item's `kind` say; 0 is an empty slot. */
export const EGG = 1, ROCKET = 2, CARROT = 3, MUD = 4;

/** Metres behind the leader each column of the weights below is for; between two, the weight is between theirs. */
export const BEHIND = [0, 30, 90, 200];
//   id        what the HUD and the sounds call it
//   weights   how likely it is, against the others in the same column
//   held      whether holding the button trails it behind the kart, where it takes one hit from behind
export const ITEMS = [
  { id: "egg", weights: [55, 30, 10, 0], held: true },
  { id: "rocket", weights: [10, 40, 35, 20], held: false },
  { id: "carrot", weights: [5, 10, 35, 80], held: true },
  { id: "mud", weights: [30, 20, 20, 0], held: false },
];
/** Item `n`, counted from 1; undefined for an empty slot. */
export const itemAt = (n) => ITEMS[n - 1];

/** Seconds, unless a line says otherwise. */
export const RULES = {
  reel: 1.2, // the draw spins this long before the item is in the slot
  regrow: 1.5, // a taken sack is back after this long: soon enough that the back of a pack finds some
  hold: 0.2, // the button held this long trails the item instead of using it at once
  spin: 1, // a hit spins a kart round for this long
  safe: 2, // and after the spin nothing hits it for this long
  slowed: 0.35, // the share of its speed a hit leaves it (no unit)
  carrot: 2, // a carrot's boost
  eggLasts: 45, // a dropped egg nobody hits is gone after this
  mudLasts: 10,
  rocketLasts: 4,
  rocketBounces: 5, // walls it bounces off before it breaks (a count)
  rocketStart: 26, // m/s; faster than a kart in a boost
  rocketTop: 38, // m/s
  rocketGain: 14, // m/s²
};

/** Each item's weight for a kart `behind` metres behind the leader, in the order of ITEMS. */
export function weightsAt(behind) {
  const at = Math.min(Math.max(behind, BEHIND[0]), BEHIND[BEHIND.length - 1]);
  let i = 0;
  while (i < BEHIND.length - 2 && at > BEHIND[i + 1]) i++;
  const t = (at - BEHIND[i]) / (BEHIND[i + 1] - BEHIND[i]);
  return ITEMS.map(({ weights }) => weights[i] + (weights[i + 1] - weights[i]) * t);
}

/** The item drawn `behind` metres behind the leader by `chance`, from 0 up to 1. */
export function drawn(behind, chance) {
  const weights = weightsAt(behind);
  let left = chance * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < weights.length; i++) {
    left -= weights[i];
    if (left < 0) return i + 1;
  }
  // Rounding can leave a hair over: the last item that can be drawn at all.
  return weights.reduce((last, w, i) => (w > 0 ? i + 1 : last), 1);
}
