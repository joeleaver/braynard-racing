// Items at awkward moments in a race on the county's roads: a rocket into a kart and off a wall, one let go of with a
// wall close by, a hit cut short by being put back on the road or by the finish, and a race begun again with a thing
// on its way. What items do otherwise is tests/items.ts.
import { ROCKET, EGG, RULES } from "../data/items";
import { courseAt } from "../data/courses";
import { KARTS } from "./driver";
import { LAST_STRAIGHT, getTo } from "./hazard_steps";
import { MINE, away, button, drive, give, has, heading, kart, pullIn, race, say, tap, turned } from "./race_driver";

const BALES = "Fixture: hay bales";
const cob = (game) => game.object("Item: corn-cob rocket");

test("a rocket hits the kart ahead, and is gone", (game) => {
  pullIn(game, "The Milk Run start");
  say(game, "start");
  while (kart(game, "clock") < kart(game, "startDelay")) game.run(1);
  // The lights have just gone green: the grid is still ahead.
  give(game, ROCKET);
  tap(game);
  const hit = () => KARTS.filter((name) => has(game, "hits", name) > 0);
  for (let i = 0; i < 60 && hit().length === 0; i++) game.run(1);
  game.run(1);
  expect(hit().length).toBe(1);
  expect(hit()[0]).not.toBe(MINE);
  expect(has(game, "spun", hit()[0])).toBeGreaterThan(0);
  expect(race(game, "loose")).toBe(0);
});

test("a rocket comes back off a wall", (game) => {
  away(game);
  game.say(1, "dev", { what: "spawn", place: BALES });
  game.run(30);
  give(game, ROCKET);
  tap(game);
  const first = cob(game);
  const going = (o) => [o.get("loose_item", "goingX"), o.get("loose_item", "goingZ")];
  const out = going(first);
  for (let i = 0; i < 40 && cob(game).get("loose_item", "bounces") === 0; i++) game.run(1);
  expect(cob(game).get("loose_item", "bounces")).toBe(1);
  const back = going(cob(game));
  // The bales stand across its way: it comes back, as fast as it went.
  expect(out[0] * back[0] + out[1] * back[1]).toBeLessThan(0);
  expect(Math.hypot(...back)).toBeGreaterThan(Math.hypot(...out) - 0.01);
});

test("a rocket let go of with its kart's nose against a wall comes back past that kart and doesn't hit it", (game) => {
  away(game);
  game.say(1, "dev", { what: "spawn", place: BALES });
  drive(game, [0, 0.4], 240);
  // Stopped by them.
  expect(Math.abs(kart(game, "speed"))).toBeLessThan(0.5);
  give(game, ROCKET);
  button(game, true);
  button(game, false);
  expect(has(game, "used")).toBe(1);
  // On the kart itself, with no room in front of it; off the wall, not through it.
  const gap = () => { const a = cob(game).position, b = game.object(MINE).position; return Math.hypot(a[0] - b[0], a[2] - b[2]); };
  expect(gap()).toBeLessThan(1.2);
  game.run(30);
  expect(cob(game).get("loose_item", "bounces")).toBeGreaterThan(0);
  expect(gap()).toBeGreaterThan(5);
  expect(has(game, "hits")).toBe(0);
});

test("a kart put back on the road in the middle of a spin is done spinning, and still safe", (game) => {
  away(game);
  const ahead = heading(game);
  give(game, EGG);
  tap(game);
  for (let i = 0; i < 120 && has(game, "hits") === 0; i++) drive(game, [0, -1], 1);
  drive(game, [0, 0], 12);
  expect(has(game, "spun")).toBeGreaterThan(0.5);
  game.press(1, "drive", "respawn");
  game.run(1);
  expect(has(game, "spun")).toBe(0);
  let furthest = 0;
  for (let i = 0; i < RULES.spin * 60; i++) { game.run(1); furthest = Math.max(furthest, turned(heading(game), ahead)); }
  expect(furthest).toBeLessThan(0.3);
  expect(has(game, "safe")).toBeGreaterThan(0);
});

test("a kart that crosses the finish backwards in a spin finishes it and drives on out of the way", (game) => {
  pullIn(game, "The Milk Run start");
  say(game, "start");
  const course = courseAt(1), long = course.finish - course.start;
  const past = () => (kart(game, "progress") - 1) * long;
  // Alone, and set down near the end: a kart a rival has just hit is safe, and an egg can't spin it.
  getTo(game, LAST_STRAIGHT);
  game.hold(1, "drive", "stick", [0, 1]);
  for (let i = 0; i < 600 && past() < -12.5; i++) game.run(1);
  expect(past()).toBeGreaterThanOrEqual(-12.5);
  expect(has(game, "safe")).toBe(0);
  // An egg put 7 m ahead of the kart, a few metres short of the line.
  game.say(1, "dev", { what: "spawn", place: "Item: egg" });
  for (let i = 0; i < 300 && kart(game, "finished") === 0; i++) game.run(1);
  game.hold(1, "drive", "stick", [0, 0]);
  console.log(`over the line at ${kart(game, "speed").toFixed(1)} m/s along its nose, ${has(game, "spun").toFixed(2)} s of its spin left`);
  expect(kart(game, "finished")).toBeGreaterThan(0);
  expect(kart(game, "speed")).toBeLessThan(-1);
  expect(has(game, "spun")).toBeGreaterThan(0);
  game.run(RULES.spin * 60);
  expect(kart(game, "parked")).toBe(0);
  expect(has(game, "spun")).toBe(0);
  for (let i = 0; i < 10 && past() < 20; i++) game.run(60);
  expect(past()).toBeGreaterThan(20);
});

test("a thing let go of on the very tick a race is begun again isn't in the new one", (game) => {
  away(game);
  give(game, ROCKET);
  game.hold(1, "drive", "item", true);
  game.say(1, "race", { what: "again" });
  game.run(1);
  button(game, false);
  for (let i = 0; i < 30; i++) { game.run(1); expect(race(game, "loose")).toBe(0); }
  expect([has(game, "item"), has(game, "used")]).toEqual([0, 0]);
});
