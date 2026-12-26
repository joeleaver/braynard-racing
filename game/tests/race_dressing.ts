// The race-day pieces in the county itself (systems/race_dressing.ts): what goes up on each course, what a track's
// own fixtures keep out, and that it all comes down again. The rules they come from are tested in
// tests/course_edges.ts and tests/course_line.ts.

const pieces = (game) => game.object("Race").get("road_race", "pieces");
/** Into the county, and stopped at a course's start area. */
function pullIn(game, place) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Braynard County" });
  game.run(10);
  game.say(1, "menu", { what: "continue" });
  game.run(3);
  game.say(1, "dev", { what: "goto", place });
  game.run(90);
}
/** How many of the track's own pieces are known for what they are. */
const own = (game) => game.object("Race").get("road_race", "own");
const say = (game, what) => { game.say(1, "race", { what }); game.run(12); };

test("open roads are dressed all along for a race, and left as they were", (game) => {
  pullIn(game, "The Milk Run start");
  expect(pieces(game)).toBe(0);
  say(game, "start");
  // 14 of closed roads, 2 arrow boards, the arch, 11 barriers, 15 kerbs, 5 braking boards and the cows' warning sign: all of them, so a kind
  // that is missing shows. Another number is right only if the course, its roads or the rules were meant to change.
  const open = pieces(game);
  expect(open).toBe(49);
  // Nothing goes up twice, or comes down, while the race runs.
  game.run(300);
  expect(pieces(game)).toBe(open);
  say(game, "leave");
  expect(pieces(game)).toBe(0);
});

test("a track with its own walls and kerbs is only dressed where it has none, and its own stay", (game) => {
  pullIn(game, "The Barnyard Loop start");
  expect(pieces(game)).toBe(0);
  // Its walls and kerbs each keep their whole corner. Read wrongly they'd keep none, and no piece less would show it:
  // where the track's own stand end to end there is no room for another anyway.
  expect(own(game)).toBeGreaterThan(0);
  const arch = game.object("Fixture: start and finish arch").position;
  say(game, "start");
  // 3 closed roads, and 17 barriers, 6 kerbs and 2 braking boards where the track has none of its own, and the mud's and the hoist's warning signs.
  expect(pieces(game)).toBe(30);
  say(game, "leave");
  expect(pieces(game)).toBe(0);
  // The track's own stay.
  expect(game.object("Fixture: start and finish arch").position).toEqual(arch);
});
