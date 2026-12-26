// The karts' lamps in a running game (systems/headlights.ts), in the scene "Scratch: Headlights": Max, player 1's, at one
// end of a lane, with the other racers' karts standing along it, Duvet's 90 metres off. The rules are
// tests/headlight_rules.ts. What the glass itself was told can't be read back, so how a lamp glows is judged by eye.
import { AUTO, KEPT_OFF, KEPT_ON, RIVAL, dip } from "../systems/headlight_rules";

const KARTS = ["Hettie's Kart", "Max's Racer", "Puddles' Bathtub", "The Major's Boat", "Mabel's Churn", "Scraps' Can Kart", "Marmalade's Scoop", "Duvet's Wheelbarrow"];
const MAX = "Max's Racer";
const lamps = (game: any, kart: string, field: string): number => game.object("Kart " + kart).get("kart_lights", field);
const lit = (game: any): number => KARTS.filter((kart) => lamps(game, kart, "lit") === 1).length;
const beam = (game: any, kart: string, field = "intensity"): number => game.object("Beam: " + kart).get("light", field);
const full = (game: any): number => game.object("Beam: " + MAX).get("kart_beam", "lumens");

function begin(game: any, hour: number, weather = 0): void {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Scratch: Headlights" });
  game.run(10);
  game.say(1, "dev", { what: "clock", n: 0 });
  game.say(1, "dev", { what: "time", n: hour });
  game.say(1, "dev", { what: "weather", n: weather });
  game.run(20);
}

test("every kart's lamps are off at noon and lit at midnight, and dawn puts them off", (game) => {
  begin(game, 12);
  expect(lit(game)).toBe(0);
  expect(lamps(game, MAX, "shows")).toBe(0);
  game.say(1, "dev", { what: "time", n: 0 });
  game.run(20);
  expect(lit(game)).toBe(8);
  expect(lamps(game, MAX, "shows")).toBe(1);
  game.say(1, "dev", { what: "time", n: 12 });
  game.run(20);
  expect(lit(game)).toBe(0);
  for (const kart of KARTS) expect(beam(game, kart)).toBe(0);
});

test("at midnight every kart throws a beam, however far off, and only the player's casts shadows", (game) => {
  begin(game, 0);
  for (const kart of KARTS) {
    expect(beam(game, kart)).toBeGreaterThan(0);
    expect(Boolean(beam(game, kart, "shadows"))).toBe(kart === MAX);
    // A rival's is the smaller share, and nobody's is more than whole.
    expect(beam(game, kart)).toBeLessThan(full(game) * (kart === MAX ? 1 : RIVAL) + 1);
  }
  // Max's is dipped for Hettie, 18 metres in front; the Major, with a clear lane, is not.
  expect(beam(game, MAX) / full(game)).toBeCloseTo(dip(18, 0), 1);
  expect(beam(game, "The Major's Boat")).toBe(full(game) * RIVAL);
});

test("rain at noon lights the lamps, and their beams do not fight the daylight", (game) => {
  begin(game, 12, 3);
  for (let i = 0; i < 60 && lit(game) < 8; i++) game.run(30);
  expect(lit(game)).toBe(8);
  expect(beam(game, MAX)).toBe(0);
});

test("the player switches their own lamps once a press, and nobody else's", (game) => {
  begin(game, 0);
  game.hold(1, "drive", "lamps", true);
  game.run(30);
  expect(lamps(game, MAX, "lit")).toBe(0);
  expect(lamps(game, MAX, "by")).toBe(KEPT_OFF);
  expect(lit(game)).toBe(7);
  expect(beam(game, MAX)).toBe(0);
  expect(beam(game, "The Major's Boat")).toBeGreaterThan(0);
  game.release(1, "drive", "lamps");
  game.run(5);
  game.press(1, "drive", "lamps");
  game.run(5);
  expect(lit(game)).toBe(8);
  expect(lamps(game, MAX, "by")).toBe(AUTO);
  game.run(5);
  expect(beam(game, MAX)).toBeGreaterThan(0);
  // Whichever tick of the lamps' round the press falls on, the beam goes out with it and comes back as it was.
  const bright = beam(game, MAX);
  for (let i = 0; i < 4; i++) {
    game.press(1, "drive", "lamps");
    game.run(2);
    expect(lamps(game, MAX, "lit")).toBe(0);
    expect(beam(game, MAX)).toBe(0);
    game.press(1, "drive", "lamps");
    game.run(7);
    expect(beam(game, MAX)).toBe(bright);
  }
  // On at noon, they stay on.
  game.say(1, "dev", { what: "time", n: 12 });
  game.run(20);
  game.press(1, "drive", "lamps");
  game.run(60);
  expect(lit(game)).toBe(1);
  expect(lamps(game, MAX, "by")).toBe(KEPT_ON);
});

test("braking brightens the tail lamps, by day too", (game) => {
  begin(game, 12);
  game.hold(1, "drive", "stick", [0, 1]);
  game.run(90);
  expect(lamps(game, MAX, "shows")).toBe(0);
  game.hold(1, "drive", "stick", [0, -1]);
  game.run(4);
  expect(lamps(game, MAX, "shows")).toBe(2);
});

test("two machines agree on who has their lamps lit, through a press", (game) => {
  game.network({ seats: 2, latencyMs: 60, jitterMs: 6, loss: 0.01 });
  begin(game, 0);
  game.press(1, "drive", "lamps");
  game.run(90);
  expect(lit(game)).toBe(7);
  for (const seat of game.networkReport().seats) {
    expect(seat.hashesChecked).toBeGreaterThan(0);
    expect(seat.hashesAgree).toBe(true);
  }
});
