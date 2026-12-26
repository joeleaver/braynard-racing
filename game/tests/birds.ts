// The birds in the sky (systems/birds.ts) in the scene "Test: birds in the sky": a soaring bird, and a flock that
// crosses in 7 seconds, every 9. The rules are tests/bird_rules.ts.
/** Too small to draw: systems/bird_rules.ts GONE, as a transform holds it. */
const GONE = 0.0011;

const size = (game, who) => game.object(who).scale[0];
const at = (game, who) => game.object(who).position;
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** How far `who` got in the ticks since `was`, and how much its size changed. */
const since = (game, who, was) => [apart(at(game, who), was.at), Math.abs(size(game, who) - was.size)];
const note = (game, who) => ({ at: at(game, who), size: size(game, who) });
function begin(game) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Test: birds in the sky" });
  game.run(20);
}

test("one bird soars over its home while the flock goes by, and another flock comes", (game) => {
  begin(game);
  expect(size(game, "Hawk")).toBe(1);
  const flock = note(game, "Geese");
  for (let i = 0; i < 3; i++) {
    game.run(60);
    expect(apart(at(game, "Hawk"), [0, 0, 0])).toBeLessThan(45);
    expect(at(game, "Hawk")[1]).toBeGreaterThan(20);
  }
  const [went] = since(game, "Geese", flock);
  expect(went).toBeGreaterThan(70);
  expect(went).toBeLessThan(80);
  game.run(60 * 3);
  expect(size(game, "Geese")).toBeLessThan(GONE);
  game.run(60 * 4);
  expect(size(game, "Geese")).toBeGreaterThan(0.5);
});

for (const [when, told, back] of [["at night", { what: "time", n: 23 }, { what: "time", n: 13 }], ["in the rain", { what: "weather", n: 3 }, { what: "weather", n: 0 }]])
  test(`they fly off ${when}, none come, and the hawk is back after it, without a jump`, (game) => {
    begin(game);
    const watch = (seconds) => {
      for (let i = 0; i < seconds * 6; i++) {
        const was = note(game, "Hawk");
        game.run(10);
        const [went, grew] = since(game, "Hawk", was);
        expect(went).toBeLessThan((10.01 * 9 * 1.8) / 60);
        expect(grew).toBeLessThan(0.12);
      }
    };
    game.say(1, "dev", told);
    // Rain takes 6 seconds to come down once it is asked for.
    watch(20);
    expect(size(game, "Hawk")).toBeLessThan(GONE);
    expect(size(game, "Geese")).toBeLessThan(GONE);
    game.say(1, "dev", back);
    watch(20);
    expect(size(game, "Hawk")).toBe(1);
  });
