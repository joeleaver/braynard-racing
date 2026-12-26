// What drifts in the air (systems/drifting.ts) in the scene "Test: things in the air": a kart on a lane at Home Farm, its
// chase camera, and an emitter for each kind. Particles aren't in the test's reach, so this is what the cards say and
// where the emitters are put; the rules are tests/drifting_rules.ts.
const KINDS = ["pollen", "seeds", "fireflies", "leaves", "straw"];
const emitter = (game, kind) => game.object("Air: " + kind);
const share = (game, kind) => emitter(game, kind).get("drifting", "share");
const out = (game) => KINDS.filter((kind) => share(game, kind) > 0.05);
const CLEAR = 0, RAIN = 3;
function begin(game, hour, weather = CLEAR) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Test: things in the air" });
  game.run(20);
  game.say(1, "dev", { what: "clock", n: 0 });
  game.say(1, "dev", { what: "time", n: hour });
  game.say(1, "dev", { what: "weather", n: weather });
  game.run(2);
}

test("by day the pollen eases in, and no fireflies", (game) => {
  begin(game, 17.5);
  const first = share(game, "pollen");
  expect(first).toBeLessThan(0.3);
  game.run(300);
  expect(share(game, "pollen")).toBeGreaterThan(first + 0.5);
  expect(out(game)).toEqual(["pollen", "seeds", "leaves", "straw"]);
});

test("at dusk the fireflies come out and the pollen eases away rather than stopping at once", (game) => {
  begin(game, 17.5);
  game.run(300);
  game.say(1, "dev", { what: "time", n: 20.6 });
  game.run(10);
  expect(share(game, "pollen")).toBeGreaterThan(0.5);
  game.run(700);
  expect(out(game)).toEqual(["fireflies"]);
  // They come up out of an emitter under the ground, as far under as its card throws them.
  const at = emitter(game, "fireflies"), up = at.position[1] + at.get("particles", "radius") - game.object("Kart").position[1];
  expect(up).toBeGreaterThan(0);
  expect(up).toBeLessThan(5);
});

test("rain clears the pollen and the fireflies", (game) => {
  begin(game, 17.5);
  game.run(300);
  game.say(1, "dev", { what: "weather", n: RAIN });
  game.run(900);
  expect(out(game)).toEqual(["leaves"]);
  game.say(1, "dev", { what: "time", n: 20.6 });
  game.run(900);
  expect(out(game)).toEqual([]);
});

test("each is born ahead of the camera and near the ground, in a new place each time", (game) => {
  begin(game, 17.5);
  const seen = new Set();
  const eye = game.object("Chase camera"), kart = game.object("Kart");
  game.run(120);
  for (let i = 0; i < 120; i++) {
    game.run(1);
    const at = emitter(game, "pollen").position;
    seen.add(at.join());
    const ahead = [0, 2].map((n) => kart.position[n] - eye.position[n]);
    expect([0, 2].reduce((sum, n, j) => sum + (at[n] - eye.position[n]) * ahead[j], 0)).toBeGreaterThan(0);
    expect(Math.abs(at[1] - kart.position[1])).toBeLessThan(6);
  }
  expect(seen.size).toBeGreaterThan(12);
  // One tick in six is its turn, so that is as often as it can move.
  expect(seen.size).toBeLessThan(23);
});

test("nothing drifts for an empty seat, looking through the same camera", (game) => {
  begin(game, 17.5);
  game.run(120);
  expect(share(game, "pollen")).toBeGreaterThan(0.3);
  const empty = "pollen, empty seat";
  expect(share(game, empty)).toBe(0);
  expect(emitter(game, empty).position).toEqual([0, 0, 0]);
});
