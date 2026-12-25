// The hazards of a race with two players, each on a machine of their own that guesses ahead of the host
// (systems/hazards.ts): a cow's shove, a bale's hit, and somebody who comes into the county while the race is on. The
// test runner can't have a machine join late, so theirs is there all along, at the front gate until then. What the
// hazards do is tests/hazards.ts.
import { COWS, HOIST } from "../data/hazards";
import { FRAME, SHED, by, clock, getTo, put, until } from "./hazard_steps";
import { drive, goTo, has, kart, race, say } from "./race_driver";

/** Two machines, and the first player in the county. */
function two(game) {
  game.network({ seats: 2, latencyMs: 60, jitterMs: 6, loss: 0.01 });
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Braynard County" });
  game.run(10);
  game.say(1, "menu", { what: "continue" });
  game.run(3);
}
/** The second player comes in off the front gate card, as another racer than the first. */
function other(game) {
  game.say(2, "menu", { what: "continue" });
  game.say(2, "dev", { what: "unlock" });
  game.run(3);
  game.say(2, "menu", { what: "racer", n: 2 });
  game.run(30);
}
/** Both machines' runs stayed the host's up to now, and were looked at since the last time. */
function agreed(game, before = [0, 0]) {
  const seats = game.networkReport().seats, checked = seats.map((seat) => seat.hashesChecked);
  for (const seat of seats) {
    if (!seat.hashesAgree) console.log("stopped", JSON.stringify(seat.stopped).slice(0, 600));
    expect(seat.hashesAgree).toBe(true);
  }
  checked.forEach((n, i) => expect(n).toBeGreaterThan(before[i]));
  return checked;
}

test("two machines agree on the cows and a shove, for a player who comes in while they are crossing too", (game) => {
  two(game);
  goTo(game, "The Milk Run start");
  say(game, "start");
  until(game, 5);
  other(game);
  let checked = agreed(game);
  const turn = getTo(game, SHED), [x, , z] = by(game, SHED, 0, COWS.shed);
  put(game, x, z, turn);
  checked = agreed(game, checked);
  for (let i = 0; i < 60 * 12 && kart(game, "shoved") < 0.95; i++) game.run(1);
  expect(kart(game, "shoved")).toBeGreaterThan(0.95);
  expect(race(game, "cows")).toBe(COWS.count);
  game.run(180);
  agreed(game, checked);
});

test("two machines agree on the bales and a hit", (game) => {
  two(game);
  other(game);
  goTo(game, "The Barnyard Loop start");
  say(game, "start");
  until(game, 1);
  const turn = getTo(game, FRAME), [x, , z] = by(game, FRAME, HOIST.aside, 0);
  const before = has(game, "hits");
  put(game, x, z, turn);
  const checked = agreed(game);
  let struck = 0;
  for (let i = 0; i < 60 * 9 && struck === 0; i++) { game.run(1); if (has(game, "hits") > before) struck = game.object(FRAME).get("hay_hoist", "rightStruck"); }
  expect(struck).toBeGreaterThan(clock(game) - 0.2);
  // Through the spin and the bale's way up, and off again.
  game.run(90);
  drive(game, [0, 1], 180);
  agreed(game, checked);
});
