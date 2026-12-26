// The items that find their own way along the course, in a race on the county's roads: the tomato, the mud pie and
// the hornet nest; what stops them, what whoever they are after is told, and races in which the rivals use everything.
// The rules alone are tests/chase_rules.ts.
import { BALE, EGG, HONK, ITEMS, NEST, PIE, RULES, TOMATO } from "../data/items";
import { courseAt } from "../data/courses";
import { KARTS } from "./driver";
import { MINE, away, button, drive, driveToFinish, give, goTo, has, heading, kart, pullIn, race, say, tap } from "./race_driver";
import { put } from "./hazard_steps";
import { LET_GO, overHeld } from "./holding";

const NAMES = { [TOMATO]: "Item: rotten tomato", [PIE]: "Item: mud pie", [NEST]: "Item: hornet nest" };
/** The Milk Run from its start to its finish, in metres. */
const COURSE = courseAt(1).finish - courseAt(1).start;
const thing = (game, kind) => game.object(NAMES[kind]);
const hits = (game) => KARTS.map((name) => has(game, "hits", name));
const inPlace = (game, place) => KARTS.find((name) => game.object(name).get("kart", "place") === place);
/** On the grid of the Milk Run, its lights just gone green: seven karts ahead. */
function off(game) {
  pullIn(game, "The Milk Run start");
  say(game, "start");
  while (kart(game, "clock") < kart(game, "startDelay")) game.run(1);
}
/** Alone and in the lead, going down the road. */
function leading(game) {
  away(game);
  for (let i = 0; i < 900 && kart(game, "place") !== 1; i++) drive(game, [0, 1], 1);
  expect(kart(game, "place")).toBe(1);
  drive(game, [0, 0], 120);
}
/** A nest that nobody here sent, put down in front of the kart: it goes for the leader. */
function sendNest(game) {
  game.say(1, "dev", { what: "spawn", place: NAMES[NEST] });
  game.run(2);
}

test("a tomato goes for the next kart ahead, warns it, and hits it", (game) => {
  off(game);
  // Out along the road first, so that the next kart ahead is some way off.
  game.run(120);
  give(game, TOMATO);
  const next = inPlace(game, kart(game, "place") - 1);
  tap(game);
  let warned = 0, got = [];
  for (let i = 0; i < RULES.tomatoLasts * 60 && race(game, "loose") > 0; i++) {
    game.run(1);
    if (has(game, "chaser", next) === TOMATO) warned = Math.max(warned, has(game, "chaserIn", next));
    got = KARTS.filter((name) => has(game, "hits", name) > 0);
  }
  console.log(`${next}: warned ${warned.toFixed(1)} s before, hit ${got.join(", ")}`);
  expect(warned).toBeGreaterThan(0);
  expect(got.includes(next)).toBe(true);
  game.run(2);
  expect(has(game, "chaser", next)).toBe(0);
  expect(has(game, "hits")).toBe(0);
});

test("a mud pie muddies those it passes, spins nobody, and leaves its thrower clean", (game) => {
  off(game);
  give(game, PIE);
  const along = (name) => game.object(name).get("kart", "progress") * COURSE;
  const gaps = KARTS.map((name) => along(name) - along(MINE));
  tap(game);
  game.run(120);
  const muddy = KARTS.map((name) => has(game, "splat", name) > 0);
  console.log(gaps.map((gap, i) => `${gap.toFixed(1)}m ${muddy[i] ? "muddy" : "clean"}`).join(", "));
  // It starts a couple of metres ahead: those beside its thrower stay clean, and all those further on don't.
  KARTS.forEach((name, i) => {
    if (gaps[i] > 4) expect(muddy[i]).toBe(true);
    if (gaps[i] <= 0) expect(muddy[i]).toBe(false);
  });
  expect(gaps.filter((gap) => gap > 4).length).toBeGreaterThan(2);
  expect(hits(game).reduce((a, b) => a + b, 0)).toBe(0);
  // The pie is gone before the rivals reach their first sacks and put things of their own on the road.
  game.run(RULES.pieLasts * 60 - 120);
  expect(race(game, "loose")).toBe(0);
  game.run(RULES.splat * 60);
  expect(KARTS.filter((name) => has(game, "splat", name) > 0)).toEqual([]);
});

test("a pie from in front muddies you too, for its few seconds", (game) => {
  leading(game);
  // One put down on the road ahead, which flies back over the kart (it stands as it was made, whichever way the road goes).
  game.say(1, "dev", { what: "spawn", place: NAMES[PIE] });
  game.run(40);
  expect(has(game, "splat")).toBeGreaterThan(RULES.splat - 1);
  game.run(RULES.splat * 60);
  expect([has(game, "splat"), has(game, "hits")]).toEqual([0, 0]);
});

test("a nest flies to the leader, hangs over them, and swarms them", (game) => {
  leading(game);
  sendNest(game);
  let first = -1, warned = 0, at = -1;
  for (let i = 0; i < 300 && at < 0; i++) {
    game.run(1);
    if (has(game, "chaser") === NEST) { if (first < 0) first = i; warned = Math.max(warned, has(game, "chaserIn")); }
    if (has(game, "hits") > 0) at = i;
  }
  console.log(`warned ${((at - first) / 60).toFixed(2)} s before it struck`);
  expect(at - first).toBeGreaterThan(RULES.nestHovers * 60 - 5);
  expect(has(game, "hits")).toBe(1);
  // It swarms a moment, and is gone; whoever it struck isn't struck again.
  game.run(RULES.nestSwarms * 60 + 5);
  expect([race(game, "loose"), has(game, "hits"), has(game, "chaser")]).toEqual([0, 1, 0]);
});

test("a nest hangs over a leader who stands still, too, however near it was when it came", (game) => {
  leading(game);
  const [x, , z] = game.object(MINE).position, turn = -heading(game);
  const early = [];
  // It flies 0.7 m a tick: over so much of the road, in steps, the last of its way in comes out every length.
  for (let step = 0; step < 6; step++) {
    const on = step * 0.13;
    put(game, x + Math.sin(turn) * on, z - Math.cos(turn) * on, (turn * 180) / Math.PI);
    game.run(20);
    const before = has(game, "hits");
    sendNest(game);
    let hung = 0;
    for (let i = 0; i < 200 && has(game, "hits") === before; i++) {
      game.run(1);
      hung = Math.max(hung, thing(game, NEST).get("loose_item", "over"));
    }
    expect(has(game, "hits")).toBe(before + 1);
    if (hung < RULES.nestHovers - 0.05) early.push(`${on.toFixed(2)} m: after ${hung.toFixed(2)} s`);
    game.run((RULES.spin + RULES.safe) * 60 + 30);
  }
  expect(early).toEqual([]);
});

test("a held hay bale takes a nest; a held egg doesn't", (game) => {
  leading(game);
  for (const item of [BALE, EGG]) {
    const before = has(game, "hits");
    give(game, item);
    button(game, true);
    game.run(20);
    expect(has(game, "trailKind")).toBe(item);
    sendNest(game);
    for (let i = 0; i < 400 && race(game, "loose") > 0; i++) game.run(1);
    expect([race(game, "loose"), has(game, "hits") - before]).toEqual([0, item === BALE ? 0 : 1]);
    expect(has(game, "item")).toBe(item === BALE ? 0 : EGG);
    button(game, false);
    game.run((RULES.spin + RULES.safe) * 60);
  }
});

test("a Honk at the right moment sends a nest off; one too early doesn't", (game) => {
  leading(game);
  for (const early of [false, true]) {
    const before = has(game, "hits");
    give(game, HONK);
    if (early) tap(game);
    // The Honk is over before the nest is anywhere near.
    if (early) game.run(RULES.honkLasts * 60 + 2);
    sendNest(game);
    if (!early) {
      for (let i = 0; i < 300 && !(has(game, "chaser") === NEST && has(game, "chaserIn") < 0.4); i++) game.run(1);
      tap(game);
    }
    for (let i = 0; i < 400 && race(game, "loose") > 0; i++) game.run(1);
    expect([race(game, "loose"), has(game, "hits") - before]).toEqual([0, early ? 1 : 0]);
  }
});

test("a nest leaves its sender alone, reaches the leader, and goes when the race does", (game) => {
  off(game);
  game.run(600);
  give(game, NEST);
  tap(game);
  let swarmed = "", farOff = 0;
  for (let i = 0; i < RULES.nestLasts * 60 && race(game, "loose") > 0 && swarmed === ""; i++) {
    const first = inPlace(game, 1), before = has(game, "hits", first);
    game.run(1);
    if (has(game, "after", first) === NEST && has(game, "chaser", first) === 0) farOff++;
    if (thing(game, NEST).get("loose_item", "over") >= RULES.nestHovers && has(game, "hits", first) > before) swarmed = first;
  }
  // The leader's card says what is after it well before its driver is warned.
  expect(farOff).toBeGreaterThan(30);
  expect(swarmed).not.toBe("");
  expect(swarmed).not.toBe(MINE);
  expect(has(game, "hits")).toBe(0);
  give(game, NEST);
  tap(game);
  say(game, "leave");
  expect(race(game, "loose")).toBe(0);
});

test("a nest that turned back for a kart flies on again once its sender has the lead back", (game) => {
  leading(game);
  const [x, , z] = game.object(MINE).position, turn = -heading(game);
  const on = (m) => put(game, x + Math.sin(turn) * m, z - Math.cos(turn) * m, (turn * 180) / Math.PI);
  const way = () => thing(game, NEST).get("loose_item", "way");
  give(game, NEST);
  tap(game);
  game.run(60);
  expect(way()).toBe(1);
  // Behind the others: the nest, well ahead of them all, turns back for whoever leads now.
  on(-35);
  game.run(20);
  expect(kart(game, "place")).toBeGreaterThan(1);
  expect(way()).toBe(-1);
  on(0);
  game.run(20);
  expect(kart(game, "place")).toBe(1);
  expect(way()).toBe(1);
  const was = thing(game, NEST).get("loose_item", "d");
  game.run(30);
  expect(thing(game, NEST).get("loose_item", "d")).toBeGreaterThan(was);
});

for (const [name, place] of [["the Milk Run", "The Milk Run start"], ["the Barnyard Loop", "The Barnyard Loop start"]]) {
  test(`rivals use everything they are given on ${name}, and everyone gets home`, (game) => {
    pullIn(game, place);
    say(game, "start");
    const seen = new Set();
    const before = {};
    const over = Object.fromEntries(KARTS.map((n) => [n, overHeld()]));
    let sat = 0, longest = 0;
    const watch = () => {
      for (const kartName of KARTS) {
        const used = has(game, "used", kartName);
        if (used > (before[kartName]?.used ?? 0) && kartName !== MINE) seen.add(before[kartName].item);
        if (kartName !== MINE) {
          const had = has(game, "had", kartName);
          longest = Math.max(longest, had);
          sat = Math.max(sat, over[kartName]({ item: has(game, "item", kartName), had, chaser: has(game, "after", kartName), dt: 1 / 60 }));
        }
        before[kartName] = { used, item: has(game, "item", kartName) };
      }
      return false;
    };
    expect(driveToFinish(game, watch)).toBe(true);
    for (let i = 0; i < 90 && KARTS.some((n) => game.object(n).get("kart", "finished") === 0); i++) game.run(30);
    const field = KARTS.map((n) => game.object(n));
    console.log(`${name}: used ${[...seen].map((i) => ITEMS[i - 1]?.id).join(" ")}; hits ${hits(game).join(" ")}; times ${field.map((o) => o.get("kart", "finished").toFixed(1)).join(" ")}`);
    expect(seen.size).toBeGreaterThan(5);
    // Nobody sits on a thing: it goes after 24 seconds and a moment, or, when it is kept against something that
    // is after its kart, a moment after that has gone (tests/holding.ts).
    console.log(`longest held ${longest.toFixed(1)} s, for no reason ${sat.toFixed(1)} s`);
    expect(sat).toBeLessThan(LET_GO);
    expect(field.filter((o) => o.get("kart", "finished") > 0).length).toBe(8);
    say(game, "leave");
    expect([race(game, "loose"), race(game, "karts")]).toEqual([0, 0]);
  });
}

test("two players on their own machines agree on what flies, warns, muddies and pushes", (game) => {
  game.network({ seats: 2, latencyMs: 60, jitterMs: 6, loss: 0.01 });
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Braynard County" });
  game.run(10);
  for (const seat of [1, 2]) game.say(seat, "menu", { what: "continue" });
  game.say(2, "dev", { what: "unlock" });
  game.run(3);
  game.say(2, "menu", { what: "racer", n: 2 });
  game.run(3);
  goTo(game, "The Milk Run start");
  say(game, "start");
  while (kart(game, "clock") < kart(game, "startDelay")) game.run(1);
  for (const item of [TOMATO, PIE, NEST, HONK, BALE]) {
    give(game, item);
    tap(game);
    drive(game, [0, 1], 150);
  }
  expect(has(game, "used")).toBe(5);
  for (const seat of game.networkReport().seats) expect(seat.hashesAgree).toBe(true);
});
