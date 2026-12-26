// The second lot of items in a race on the county's roads, played as a player would: cartons used one by one, the
// hay bale, ice, the Honk, and that nothing of them is left behind. What homes in on karts is tests/chases.ts; the
// first four items are tests/items.ts, and the rules alone tests/chase_rules.ts.
import { BALE, BUNCH, CARTON, CRATE, EGG, GOOSE, HONK, ICE, RULES, TOMATO } from "../data/items";
import { KARTS } from "./driver";
import { MINE, away, button, drive, give, goTo, has, kart, pullIn, race, say, tap } from "./race_driver";

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const spawn = (game, place) => { game.say(1, "dev", { what: "spawn", place }); game.run(2); };

test("a carton is three eggs: used one by one, the rest trailing, and each of them takes a hit", (game) => {
  away(game);
  give(game, CARTON);
  const slot = () => [has(game, "item"), has(game, "left"), has(game, "trailCount")];
  // All three behind the kart at once, with no button held.
  game.run(2);
  expect(slot()).toEqual([CARTON, 3, 3]);
  expect(has(game, "trailKind")).toBe(EGG);
  drive(game, [0, 1], 60);
  tap(game);
  expect([...slot(), race(game, "loose")]).toEqual([CARTON, 2, 2, 1]);
  // The button held down uses one, not all.
  button(game, true);
  game.run(60);
  button(game, false);
  expect([...slot(), race(game, "loose")]).toEqual([CARTON, 1, 1, 2]);
  expect(has(game, "used")).toBe(2);
  // Backed into the eggs it dropped: the last one trailing takes the first, and then nothing is left to.
  for (let i = 0; i < 600 && has(game, "left") > 0; i++) drive(game, [0, -1], 1);
  game.run(1);
  expect([...slot(), race(game, "loose"), has(game, "hits")]).toEqual([0, 0, 0, 1, 0]);
  for (let i = 0; i < 600 && has(game, "hits") === 0; i++) drive(game, [0, -1], 1);
  expect([race(game, "loose"), has(game, "hits")]).toEqual([0, 1]);
});

test("a bunch is three boosts, and a crate three tomatoes", (game) => {
  away(game);
  give(game, BUNCH);
  for (const left of [2, 1, 0]) {
    drive(game, [0, 1], RULES.carrot * 60 + 10);
    expect(kart(game, "boost")).toBe(0);
    tap(game);
    expect([has(game, "left"), has(game, "trailCount")]).toEqual([left, left]);
    expect(kart(game, "boost")).toBeGreaterThan(RULES.carrot - 0.2);
  }
  expect([has(game, "item"), has(game, "trailKind")]).toEqual([0, 0]);
  give(game, CRATE);
  game.run(2);
  expect([has(game, "trailKind"), has(game, "trailCount")]).toEqual([TOMATO, 3]);
  tap(game); tap(game); tap(game);
  game.run(2);
  expect([has(game, "item"), has(game, "left"), race(game, "loose")]).toEqual([0, 0, 3]);
  expect(has(game, "hits")).toBe(0);
});

test("a hay bale held behind takes a hit; let go of, it stands on the road and is hit once", (game) => {
  away(game);
  give(game, EGG);
  tap(game);
  give(game, BALE);
  button(game, true);
  game.run(20);
  expect([has(game, "trailKind"), has(game, "item")]).toEqual([BALE, BALE]);
  for (let i = 0; i < 200 && race(game, "loose") > 0; i++) drive(game, [0, -1], 1);
  expect([race(game, "loose"), has(game, "item"), has(game, "hits")]).toEqual([0, 0, 0]);
  button(game, false);
  // Standing still, so that it isn't backed into at once.
  drive(game, [0, 0], 150);
  give(game, BALE);
  tap(game);
  expect([has(game, "item"), race(game, "loose")]).toEqual([0, 1]);
  // Not into its own kart; then backed into, once.
  game.run(30);
  expect(has(game, "hits")).toBe(0);
  drive(game, [0, 1], 60);
  for (let i = 0; i < 300 && has(game, "hits") === 0; i++) drive(game, [0, -1], 1);
  expect([has(game, "hits"), race(game, "loose")]).toEqual([1, 0]);
});

test("ice on the road takes a kart's grip from it, then melts", (game) => {
  away(game);
  /** Pulling away flat out, from the same place each time: how fast it gets. */
  const pullAway = () => {
    drive(game, [0, -1], 110);
    drive(game, [0, 1], 110);
    return kart(game, "speed");
  };
  const putBack = () => { drive(game, [0, 0], 1); game.press(1, "drive", "respawn"); game.run(90); };
  putBack();
  const clean = pullAway();
  putBack();
  give(game, ICE);
  tap(game);
  expect(race(game, "loose")).toBe(1);
  const icy = pullAway();
  console.log(`off ${clean.toFixed(1)} m/s clean, ${icy.toFixed(1)} from ice`);
  expect(clean).toBeGreaterThan(4);
  expect(icy).toBeLessThan(clean * 0.9);
  drive(game, [0, 0], RULES.iceLasts * 60 - 250);
  expect(race(game, "loose")).toBe(1);
  game.run(60);
  expect([race(game, "loose"), has(game, "hits")]).toEqual([0, 0]);
});

/**
 * On the grid of the Milk Run as the lights go green, `mine` (the player's kart) honks: how far off each other kart
 * is, and the biggest jump in its velocity over the next ticks.
 */
function honkOnGrid(game, mine) {
  say(game, "start");
  while (kart(game, "clock") < kart(game, "startDelay")) game.run(1);
  const others = KARTS.filter((name) => name !== mine);
  give(game, HONK);
  const me = game.object(mine).position;
  const seen = others.map((name) => ({ name, far: flat(game.object(name).position, me), jump: 0, at: null, went: null }));
  game.hold(1, "drive", "item", true);
  for (let i = 0; i < 8; i++) {
    for (const o of seen) {
      const now = game.object(o.name).position;
      const went = o.at === null ? null : now.map((v, c) => (v - o.at[c]) * 60);
      if (o.went !== null) o.jump = Math.max(o.jump, flat(went, o.went));
      Object.assign(o, { at: now, went });
    }
    game.run(1);
  }
  button(game, false);
  console.log(seen.map((o) => `${o.far.toFixed(1)}m +${o.jump.toFixed(1)}`).join("  "));
  for (const name of KARTS) expect(has(game, "hits", name)).toBe(0);
  return seen;
}
/** Those well inside `reach` metres jump by most of `push`; those well outside, by no more than driving does in a tick. */
function expectShoved(seen, reach, push) {
  const near = seen.filter((o) => o.far < reach - 0.5), off = seen.filter((o) => o.far > reach + 0.5);
  expect(near.length).toBeGreaterThan(0);
  expect(off.length).toBeGreaterThan(0);
  for (const o of near) expect(o.jump).toBeGreaterThan(push * 0.6);
  for (const o of off) expect(o.jump).toBeLessThan(1);
}

test("a Honk shoves the karts beside it and spins nobody", (game) => {
  pullIn(game, "The Milk Run start");
  expectShoved(honkOnGrid(game, MINE), RULES.honkReach, RULES.honkPush);
});

test("The Major's Honk goes further and shoves harder", (game) => {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Braynard County" });
  game.run(10);
  game.say(1, "menu", { what: "continue" });
  game.say(1, "dev", { what: "unlock" });
  game.run(3);
  game.say(1, "menu", { what: "racer", n: GOOSE });
  game.run(3);
  goTo(game, "The Milk Run start");
  const major = KARTS[GOOSE - 1];
  const seen = honkOnGrid(game, major);
  expect(has(game, "used", major)).toBe(1);
  expectShoved(seen, RULES.honkReach * RULES.goose, RULES.honkPush * RULES.goose);
});

test("a Honk knocks away what lies near, its own ring is gone in a moment, and slicks stay", (game) => {
  away(game);
  spawn(game, "Item: egg");
  give(game, ICE);
  tap(game);
  expect(race(game, "loose")).toBe(2);
  // The egg stands 7 m ahead, out of a Honk's reach: up to it.
  for (let i = 0; i < 120 && flat(game.object("Item: egg").position, game.object(MINE).position) > RULES.honkReach - 1; i++) drive(game, [0, 0.6], 1);
  drive(game, [0, 0], 1);
  give(game, HONK);
  tap(game);
  expect(game.object("Item: egg").get("loose_item", "knocked")).toBeGreaterThan(0);
  drive(game, [0, 0], Math.round((RULES.knocked + RULES.honkLasts) * 60) + 5);
  expect([race(game, "loose"), has(game, "hits"), has(game, "honk")]).toEqual([1, 0, 0]);
});

test("nothing of a carton, a bale or a Honk is left when a race is begun again, or left", (game) => {
  away(game);
  for (const what of ["again", "leave"]) for (const item of [CARTON, CRATE, HONK]) {
    if (kart(game, "course") === 0) say(game, "start");
    while (kart(game, "clock") < kart(game, "startDelay")) game.run(1);
    give(game, item);
    game.run(2);
    tap(game);
    say(game, what);
    expect(["item", "left", "trailKind", "trailCount", "honk", "splat", "after", "chaser"].map((f) => has(game, f))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(race(game, "loose")).toBe(0);
    if (what === "leave") { goTo(game, "The Milk Run start"); }
  }
});
