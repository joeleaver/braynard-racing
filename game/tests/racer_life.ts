// Racers who live while they drive (systems/racer_life.ts), in the scene "Test: racers while driving": Marmalade behind
// and Max ahead, each a player's. No model is loaded here, so this is what the cards say; the rules are
// tests/racer_rules.ts.
import { NOTHING, PASS, PASSED, SPIN } from "../systems/racer_rules";
import { kart, pullIn, say } from "./race_driver";
import { put } from "./hazard_steps";

const of = (game, who, field) => game.object(who).get("racer_life", field);
const reactions = (game) => ["Marmalade", "Max"].map((who) => of(game, who, "reaction"));
const counts = (game) => ["Marmalade", "Max"].map((who) => of(game, who, "count"));
function begin(game) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Test: racers while driving" });
  game.run(20);
}
const go = (game, seat, gas) => game.hold(seat, "drive", "stick", [0, gas]);
function until(game, enough, most = 900) {
  for (let i = 0; i < most && !enough(); i++) game.run(1);
  expect(enough()).toBe(true);
}
/** Marmalade drives past Max. */
function pass(game) {
  go(game, 1, 1);
  go(game, 2, 0.35);
  until(game, () => counts(game)[0] === 1);
}

test("a racer steers with the stick, further in a drift, and straightens up", (game) => {
  begin(game);
  game.hold(1, "drive", "stick", [-1, 1]);
  game.run(60);
  expect(of(game, "Marmalade", "turn")).toBeCloseTo(-1, 1);
  expect(of(game, "Max", "turn")).toBe(0);
  game.hold(1, "drive", "stick", [0, 1]);
  game.run(120);
  expect(of(game, "Marmalade", "turn")).toBeCloseTo(0, 1);
  game.hold(1, "drive", "stick", [1, 1]);
  game.hold(1, "drive", "drift", true);
  game.run(60);
  expect(game.object("Kart").get("kart", "driftDir")).toBe(1);
  expect(of(game, "Marmalade", "turn")).toBeGreaterThan(1.8);
  expect(counts(game)).toEqual([0, 0]);
});

test("one passes and the other is passed, on the same tick, each looking to the other's side, and it ends", (game) => {
  begin(game);
  pass(game);
  expect(counts(game)).toEqual([1, 1]);
  expect(reactions(game)).toEqual([PASS, PASSED]);
  expect([of(game, "Marmalade", "side"), of(game, "Max", "side")]).toEqual([1, -1]);
  game.run(130);
  expect(reactions(game)).toEqual([NOTHING, NOTHING]);
  expect([of(game, "Marmalade", "act"), of(game, "Max", "act")]).toEqual([0, 0]);
});

test("two who swap places back and forth react once, not every time, and again after a while apart", (game) => {
  begin(game);
  pass(game);
  const lead = () => game.object("Kart 2").position[2] - game.object("Kart").position[2];
  /** One of them slows down until the other is well past. */
  const swap = (behind) => {
    go(game, behind, -1);
    go(game, 3 - behind, 1);
    until(game, () => {
      if (game.object(behind === 1 ? "Kart" : "Kart 2").get("kart", "speed") < 7) go(game, behind, 0.3);
      return behind === 1 ? lead() < -3 : lead() > 3;
    }, 1200);
  };
  const from = game.tick;
  for (const behind of [1, 2, 1, 2]) swap(behind);
  // Longer than a reaction and its quiet last, so it is the swapping that keeps them from another.
  expect(game.tick - from).toBeGreaterThan(330);
  expect(counts(game)).toEqual([1, 1]);
  // Marmalade stays ahead for as long as it takes.
  go(game, 1, 1);
  game.run(60 * 6);
  expect(of(game, "Marmalade", "aboutFor")).toBe(0);
  swap(1);
  expect(counts(game)).toEqual([2, 2]);
});

test("a spin breaks into a pass, both hands leave the driving, and it is over by itself", (game) => {
  begin(game);
  pass(game);
  game.run(20);
  expect(reactions(game)[0]).toBe(PASS);
  game.say(1, "dev", { what: "spin" });
  game.run(3);
  expect(reactions(game)).toEqual([SPIN, PASSED]);
  expect(counts(game)[0]).toBe(2);
  game.run(30);
  expect([of(game, "Marmalade", "act"), of(game, "Marmalade", "spinning")]).toEqual([0, 1]);
  // The kart stops spinning after a second. The racer is still getting over it.
  game.run(50);
  expect(game.object("Kart").get("kart_items", "spun")).toBe(0);
  expect(reactions(game)[0]).toBe(SPIN);
  game.run(80);
  expect(reactions(game)[0]).toBe(NOTHING);
  expect(of(game, "Marmalade", "spinning")).toBe(0);
  expect(counts(game)[0]).toBe(2);
});

test("a kart put somewhere else has nothing left to react to, and passed nobody on the way", (game) => {
  begin(game);
  pass(game);
  game.run(20);
  expect(reactions(game)[0]).toBe(PASS);
  // From well ahead of Max to well behind.
  const [x, , z] = game.object("Kart 2").position;
  put(game, x - 3, z + 15, 0);
  expect(reactions(game)[0]).toBe(NOTHING);
  expect(of(game, "Marmalade", "aboutFor")).toBe(0);
  game.run(5);
  expect(counts(game)).toEqual([1, 1]);
});

test("a spin ended early, with the kart where it was, ends the reaction to it", (game) => {
  begin(game);
  game.say(1, "dev", { what: "spin" });
  game.run(20);
  expect(reactions(game)[0]).toBe(SPIN);
  game.say(1, "dev", { what: "end spin" });
  game.run(2);
  expect(reactions(game)[0]).toBe(NOTHING);
  // Eased out of, well before it would have been over by itself.
  game.run(40);
  expect(of(game, "Marmalade", "spinning")).toBe(0);
});

test("in a county race the hands wait for the lights as the wheels do, then steer", (game) => {
  pullIn(game, "The Milk Run start");
  say(game, "start");
  game.hold(1, "drive", "stick", [1, 0]);
  game.run(60);
  expect(kart(game, "steerAsk")).toBe(1);
  expect(kart(game, "clock")).toBeLessThan(kart(game, "startDelay"));
  expect(of(game, "Hettie", "turn")).toBe(0);
  game.hold(1, "drive", "stick", [1, 1]);
  until(game, () => of(game, "Hettie", "turn") > 0.9);
  expect(kart(game, "clock")).toBeGreaterThan(kart(game, "startDelay"));
});

test("two machines see the same reactions", (game) => {
  game.network({ seats: 2, latencyMs: 60, jitterMs: 6, loss: 0.01 });
  begin(game);
  pass(game);
  game.run(30);
  game.say(2, "dev", { what: "spin" });
  game.run(90);
  expect(counts(game)).toEqual([1, 2]);
  for (const seat of game.networkReport().seats) {
    if (!seat.hashesAgree) console.log("stopped", JSON.stringify(seat.stopped).slice(0, 600));
    expect(seat.hashesAgree).toBe(true);
    expect(seat.hashesChecked).toBeGreaterThan(0);
  }
});
