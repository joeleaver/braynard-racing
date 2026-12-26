// Switching a part of the county off and back on in a testing run (systems/test_parts.ts), seen by a hawk
// that no system moves while the birds are off.

const HAWK = "Hawk: Home Farm lane";

/** How far the hawk gets in half a second. */
function flown(game) {
  const [x, , z] = game.object(HAWK).position;
  game.run(30);
  const [x2, , z2] = game.object(HAWK).position;
  return Math.hypot(x2 - x, z2 - z);
}

test("a part of the county goes off and comes back, and only that part", (game) => {
  game.run(10);
  expect(flown(game)).toBeGreaterThan(0.5);
  game.say(1, "dev", { what: "part", place: "farmland", n: 0 });
  game.run(2);
  expect(flown(game)).toBeGreaterThan(0.5);
  game.say(1, "dev", { what: "part", place: "birds", n: 0 });
  game.run(2);
  expect(flown(game)).toBe(0);
  game.say(1, "dev", { what: "part", place: "farmland", n: 1 });
  game.run(2);
  expect(flown(game)).toBe(0);
  game.say(1, "dev", { what: "part", place: "birds", n: 1 });
  game.run(2);
  expect(flown(game)).toBeGreaterThan(0.5);
});
