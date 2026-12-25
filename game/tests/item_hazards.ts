// The items and a course's hazards in one race on the county's roads: a bale from above that nothing trailed is any
// help against, one safe time for a hit of either kind, and what is thrown going by the cows. The rules alone are
// tests/item_hazard_rules.ts; the hazards by themselves tests/hazards.ts.
import { BALE, CARTON, NEST, ROCKET, RULES, TOMATO, countOf } from "../data/items";
import { COWS, HOIST } from "../data/hazards";
import { baleAt, cowAt } from "../systems/hazard_rules";
import { DRIVERS } from "./hazard_drivers";
import { KARTS } from "./driver";
import { FRAME, SHED, begin, by, clock, getTo, put, until } from "./hazard_steps";
import { button, give, has, kart, race, tap } from "./race_driver";

/** Alone on the Barnyard Loop: gives what sets the kart down on the right bale's mark, or `back` metres before it, as soon as the bale is up again, or `now`. */
function onTheMark(game) {
  begin(game, "The Barnyard Loop start", false);
  until(game, 1);
  const turn = getTo(game, FRAME), [x, , z] = by(game, FRAME, HOIST.aside, 0), a = (turn * Math.PI) / 180;
  return (back = 0, now = false) => {
    for (let i = 0; !now && i < 60 * HOIST.every && !(baleAt(1, clock(game)).up === HOIST.top && baleAt(1, clock(game) - 0.1).up < HOIST.top); i++) game.run(1);
    put(game, x - Math.sin(a) * back, z + Math.cos(a) * back, turn);
  };
}
/** Until the kart is hit, `seconds` at most: whether it was. */
function hitWithin(game, seconds) {
  const before = has(game, "hits");
  for (let i = 0; i < seconds * 60 && has(game, "hits") === before; i++) game.run(1);
  return has(game, "hits") > before;
}

test("a bale from above hits a kart whatever it trails, and doesn't use that up", (game) => {
  const set = onTheMark(game);
  DRIVERS.forEach(({ wobble }, i) => expect(game.object(KARTS[i]).get("rival", "wobble")).toBeCloseTo(wobble, 4));
  for (const item of [BALE, CARTON]) {
    set();
    give(game, item);
    // A carton's eggs trail by themselves.
    if (item === BALE) button(game, true);
    game.run(20);
    expect([has(game, "trailKind") > 0, has(game, "left")]).toEqual([true, countOf(item)]);
    expect(hitWithin(game, HOIST.every)).toBe(true);
    expect(baleAt(1, clock(game)).up).toBeLessThan(HOIST.clears + 0.3);
    // The same spin and safe time as an item's hit gives.
    expect(has(game, "spun")).toBeCloseTo(RULES.spin, 1);
    expect(has(game, "safe")).toBeCloseTo(RULES.spin + RULES.safe, 1);
    button(game, false);
    game.run((RULES.spin + RULES.safe) * 60 + 5);
    expect([has(game, "item"), has(game, "left")]).toEqual([item, countOf(item)]);
  }
});

test("a kart an item has just hit is safe from a bale too", (game) => {
  const set = onTheMark(game), before = has(game, "hits");
  // An egg on the mark, put there from as far back as the dev menu puts a thing ahead of a kart.
  set(7);
  game.say(1, "dev", { what: "spawn", place: "Item: egg" });
  game.run(2);
  set();
  expect(hitWithin(game, 0.5)).toBe(true);
  // By the egg: the bale is still up, and falls in a second and a half.
  expect(baleAt(1, clock(game)).up).toBe(HOIST.top);
  let under = 0;
  for (let i = 0; i < (RULES.spin + RULES.safe) * 60 - 5; i++) {
    game.run(1);
    // The spin throws it off the mark a little: back on it.
    if (i === 20) set(0, true);
    if (baleAt(1, clock(game)).up < HOIST.clears) under++;
    expect(has(game, "hits")).toBe(before + 1);
  }
  expect(under).toBeGreaterThan(10);
});

/** Whether a cow's body is across the lane `lane` now, by the rules: they share a name, so none can be asked. */
const across = (game, lane) => Array.from({ length: COWS.count }, (_, i) => cowAt(i, clock(game))).some((cow) => cow.out && Math.abs(cow.lane - lane) < COWS.long - 0.2);

test("a rocket, a tomato and a nest pass through a cow", (game) => {
  begin(game, "The Milk Run start", false);
  const turn = getTo(game, SHED), [ax, , az] = by(game, SHED, 0, COWS.shed), [bx, , bz] = by(game, SHED, 1, COWS.shed);
  // Which way is on along the road, by the way the kart got there.
  const [fx, fz] = [Math.sin((turn * Math.PI) / 180), -Math.cos((turn * Math.PI) / 180)], way = (bx - ax) * fx + (bz - az) * fz > 0 ? 1 : -1;
  const past = ([x, , z]) => (x - ax) * fx + (z - az) * fz;
  const NAMES = { [ROCKET]: "Item: corn-cob rocket", [TOMATO]: "Item: rotten tomato", [NEST]: "Item: hornet nest" };
  for (const item of [ROCKET, TOMATO, NEST]) {
    // A nest is put down 7 m ahead, beyond the cows, and turns back for the kart; the others are thrown from before them.
    const [x, , z] = by(game, SHED, way * (item === NEST ? -3.5 : -6), COWS.shed);
    put(game, x, z, turn);
    for (let i = 0; i < 60 * 10 && !(across(game, 0.6) && across(game, -0.2)); i++) game.run(1);
    const hits = has(game, "hits");
    if (item === NEST) { game.say(1, "dev", { what: "spawn", place: NAMES[item] }); game.run(2); } else { give(game, item); tap(game); }
    const side = Math.sign(past(game.object(NAMES[item]).position));
    let through = false, cow = false;
    for (let i = 0; i < 120 && !through && race(game, "loose") > 0; i++) {
      game.run(1);
      if (race(game, "loose") === 0) break;
      const at = past(game.object(NAMES[item]).position);
      if (Math.abs(at) < 1) cow = across(game, 0);
      through = at * side < -1;
    }
    expect([item, cow, through]).toEqual([item, true, true]);
    // Not a cow has leapt, nor the kart been shoved, and what flew flies on.
    expect([race(game, "cows"), kart(game, "shoved"), has(game, "hits")]).toEqual([COWS.count, 0, hits]);
    for (let i = 0; i < 60 * 12 && race(game, "loose") > 0; i++) game.run(1);
    game.run((RULES.spin + RULES.safe) * 60);
  }
});
