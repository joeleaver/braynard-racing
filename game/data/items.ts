// The items a feed sack gives, as data (Design, "Items"): what each is, how likely the draw is to give it to a
// kart so far behind the leader, and every timing and speed the rules use. Tuning items means editing here.
import type { Item } from "./shapes";

/** What a kart's `item` and a loose item's `kind` say; 0 is an empty slot. */
export const EGG = 1, ROCKET = 2, CARROT = 3, MUD = 4, CARTON = 5, BUNCH = 6, BALE = 7, ICE = 8, HONK = 9, TOMATO = 10, CRATE = 11, PIE = 12, NEST = 13;

/** Metres behind the leader each column of the weights below is for; between two, the weight is between theirs. */
export const BEHIND = [0, 30, 90, 200];
//   id        what the HUD and the sounds call it
//   weights   how likely it is, against the others in the same column
//   held      whether holding the button trails it behind the kart, where it takes one hit from behind
//   of        for several of an item in one: which item, and in `count` how many. They are used one at a time, and
//             those not used yet trail behind the kart
export const ITEMS: Item[] = [
  { id: "egg", weights: [40, 18, 4, 0], held: true },
  { id: "rocket", weights: [4, 34, 24, 8], held: false },
  { id: "carrot", weights: [4, 6, 20, 30], held: true },
  { id: "mud", weights: [18, 8, 8, 0], held: false },
  { id: "carton", weights: [16, 8, 4, 0], held: false, of: EGG, count: 3 },
  { id: "bunch", weights: [0, 0, 12, 46], held: false, of: CARROT, count: 3 },
  { id: "bale", weights: [30, 12, 4, 0], held: true },
  { id: "ice", weights: [14, 8, 8, 0], held: false },
  { id: "honk", weights: [12, 12, 10, 4], held: false },
  { id: "tomato", weights: [0, 24, 22, 8], held: false },
  { id: "crate", weights: [0, 4, 18, 18], held: false, of: TOMATO, count: 3 },
  { id: "pie", weights: [0, 12, 16, 10], held: false },
  { id: "nest", weights: [0, 0, 6, 24], held: false },
];
/** Item `n`, counted from 1; undefined for an empty slot. */
export const itemAt = (n: number) => ITEMS[n - 1];
/** The item one use of item `n` is: an egg for a carton of them; and how many uses it has. */
export const oneOf = (n: number) => itemAt(n)?.of ?? n;
export const countOf = (n: number) => itemAt(n)?.count ?? 1;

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
  baleLasts: 20,
  mudLasts: 10,
  iceLasts: 10,
  rocketLasts: 4,
  rocketBounces: 5, // walls it bounces off before it breaks (a count)
  rocketStart: 26, // m/s; faster than a kart in a boost
  rocketTop: 38, // m/s
  rocketGain: 14, // m/s²
  tomatoSpeed: 30, // m/s: a kart that keeps its speed up has some seconds to answer it
  tomatoTurn: 7, // m/s; how fast it moves over toward the kart it chases, so one that swerves late can shake it off
  tomatoLasts: 9,
  pieSpeed: 36, // m/s
  pieLasts: 6,
  splat: 4, // mud on the screen of whoever a pie passes
  nestSpeed: 42, // m/s
  nestLasts: 40,
  nestHovers: 0.9, // it hangs over the leader this long before it comes down: the moment for a Honk
  nestSwarms: 1.4, // and is about them this long after
  honkLasts: 0.3, // a Honk knocks things away for this long
  honkReach: 6, // m
  honkPush: 5, // m/s, what it adds to a kart's speed, away from the one that honked
  goose: 1.5, // The Major's Honk reaches and pushes this many times as far and as hard (no unit)
  knocked: 0.7, // a thing knocked away tumbles off for this long
  warned: 3, // whoever is chased sees the warning when it is this far off or less
};
/** The racer whose Honk is the loudest: The Major, a goose (data/racers.ts). */
export const GOOSE = 4;

/** Each item's weight for a kart `behind` metres behind the leader, in the order of ITEMS. */
export function weightsAt(behind: number): number[] {
  const at = Math.min(Math.max(behind, BEHIND[0]), BEHIND[BEHIND.length - 1]);
  let i = 0;
  while (i < BEHIND.length - 2 && at > BEHIND[i + 1]) i++;
  const t = (at - BEHIND[i]) / (BEHIND[i + 1] - BEHIND[i]);
  return ITEMS.map(({ weights }) => weights[i] + (weights[i + 1] - weights[i]) * t);
}

/** The item drawn `behind` metres behind the leader by `chance`, from 0 up to 1. */
export function drawn(behind: number, chance: number): number {
  const weights = weightsAt(behind);
  let left = chance * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < weights.length; i++) {
    left -= weights[i];
    if (left < 0) return i + 1;
  }
  // Rounding can leave a hair over: the last item that can be drawn at all.
  return weights.reduce((last, w, i) => (w > 0 ? i + 1 : last), 1);
}
