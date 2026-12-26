// The birds in the sky (systems/birds.ts) in the scene "Test: birds in the sky": a soaring bird, a flock that
// crosses in 7 seconds, every 9, and one that swarms from place to place for 6 seconds, every 9. The rules are tests/bird_rules.ts.
/** Too small to draw: systems/bird_rules.ts GONE, as a transform holds it. */
const GONE = 0.0011;

/** One out of sight waits far under the ground, where no camera has it in view and so nothing draws it. */
const isAway = (game, who) => {
  expect(size(game, who)).toBeLessThan(GONE);
  expect(at(game, who)[1]).toBeLessThan(-2000);
};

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
  isAway(game, "Geese");
  game.run(60 * 4);
  expect(size(game, "Geese")).toBeGreaterThan(0.5);
});

test("starlings go up out of the ground, over, and down into it, wait far under, and go up again from there", (game) => {
  begin(game);
  let top = -Infinity, down = null, up = null;
  for (let i = 0, was = note(game, "Starlings"); i < 140; i++) {
    game.run(5);
    const now = note(game, "Starlings"), waits = now.at[1] < -2000, waited = was.at[1] < -2000;
    if (waits) isAway(game, "Starlings");
    else {
      expect(now.size).toBe(1);
      top = Math.max(top, now.at[1]);
      // Going out of sight and coming back, it is still under the ground.
      if (waited) { expect(now.at[1]).toBeLessThan(-45); up ??= now.at; }
      else expect(Math.hypot(...now.at.map((v, k) => v - was.at[k]))).toBeLessThan(6);
    }
    if (waits && !waited) { expect(was.at[1]).toBeLessThan(-45); down ??= was.at; }
    was = now;
  }
  expect(top).toBeGreaterThan(29);
  expect(apart(down, up)).toBeLessThan(3);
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
    isAway(game, "Hawk");
    isAway(game, "Geese");
    isAway(game, "Starlings");
    game.say(1, "dev", back);
    watch(20);
    expect(size(game, "Hawk")).toBe(1);
  });
