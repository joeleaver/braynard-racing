// The hazards along a course while it is raced on the county's roads (systems/hazards.ts): that they go by the race's
// clock and are gone with it, what they do to a kart, and that the rivals get by them and home. The rules themselves
// are tests/hazard_rules.ts.
import { COWS, HOIST } from "../data/hazards";
import { RULES } from "../data/items";
import { COURSES, courseNumber } from "../data/courses";
import { baleAt } from "../systems/hazard_rules";
import { DRIVERS } from "./hazard_drivers";
import { KARTS, NAMES } from "./driver";
import { MINE, drive, driveToFinish, goTo, has, heading, kart, pullIn, race, say } from "./race_driver";

const FRAME = "Hay hoist: The Barnyard Loop";
const SHED = "Milking shed: The Milk Run, right";
const clock = (game) => race(game, "hazardClock");
const nothing = (game) => expect([race(game, "cows"), clock(game), game.object(FRAME).get("hay_hoist", "working")]).toEqual([0, 0, 0]);
/** On the grid with the race begun, the rivals in it or held off the road, and the lights green. */
function begin(game, place, alone = true) {
  pullIn(game, place);
  nothing(game);
  say(game, "start");
  if (alone) game.say(1, "dev", { what: "solo", n: 1 });
}
/** Until the hazards have been going for `seconds`. */
function until(game, seconds) {
  for (let i = 0; i < 1200 && clock(game) < seconds; i++) game.run(1);
  expect(clock(game)).toBeGreaterThanOrEqual(seconds);
}
/** Race along behind the others to within `gap` metres of a hazard's piece, then have them off the road. */
function upTo(game, name, gap) {
  const [x, , z] = game.object(name).position;
  const left = () => { const [a, , b] = game.object(MINE).position; return Math.hypot(x - a, z - b); };
  driveToFinish(game, () => left() < gap);
  expect(left()).toBeLessThan(gap);
  game.say(1, "dev", { what: "solo", n: 1 });
  game.run(1);
}
/** Drive the player's kart to a spot, and stop on it. */
function park(game, [x, , z], fast = 12) {
  for (let i = 0; i < 1800; i++) {
    const [px, , pz] = game.object(MINE).position, left = Math.hypot(x - px, z - pz), speed = kart(game, "speed");
    if (left < 0.6 && Math.abs(speed) < 0.6) break;
    const off = Math.atan2(-(x - px), -(z - pz)) - heading(game);
    const wrong = -Math.atan2(Math.sin(off), Math.cos(off));
    const want = Math.min(fast, left * 1.2);
    drive(game, [Math.max(-1, Math.min(1, wrong * 2.5)), left < 0.5 ? 0 : speed < want ? 0.6 : speed > want + 1 ? -0.6 : 0], 1);
  }
  drive(game, [0, 0], 1);
}
/** The place on the ground a hazard's piece stands, moved `right` and `on` in metres, as it faces. */
function by(game, name, right, on) {
  const o = game.object(name), [x, y, z] = o.position, [qx, qy, qz, qw] = o.rotation;
  const a = Math.atan2(2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy));
  return [x + Math.cos(a) * right - Math.sin(a) * on, y, z - Math.sin(a) * right - Math.cos(a) * on];
}

test("the racers' numbers the rules are tried with are the ones on their karts", (game) => {
  begin(game, "The Milk Run start", false);
  KARTS.forEach((name, i) => {
    const driver = DRIVERS[i], card = (f) => game.object(name).get("rival", f);
    expect(NAMES[i].includes(driver.name)).toBe(true);
    for (const f of ["lane", "pace", "braking"]) expect(card(f)).toBeCloseTo(driver[f], 4);
  });
});

test("the cows cross for a race only, from the start of it, and start over with it", (game) => {
  begin(game, "The Milk Run start");
  game.run(30);
  expect(race(game, "cows")).toBe(COWS.count);
  until(game, 9);
  const was = clock(game);
  expect(was).toBeGreaterThan(9);
  say(game, "again");
  game.run(30);
  expect(race(game, "cows")).toBe(COWS.count);
  expect(clock(game)).toBeLessThan(was - 8);
  say(game, "leave");
  nothing(game);
  // And again after that, as good as new.
  goTo(game, "The Milk Run start");
  say(game, "start");
  game.run(30);
  expect(race(game, "cows")).toBe(COWS.count);
  say(game, "leave");
  nothing(game);
});

test("a bale spins out a kart on its mark, once, and the hoist rests when the race is over", (game) => {
  begin(game, "The Barnyard Loop start", false);
  const bale = (side) => game.object(FRAME).get("hay_hoist", side);
  until(game, 1);
  expect(game.object(FRAME).get("hay_hoist", "working")).toBe(1);
  upTo(game, FRAME, 25);
  const before = has(game, "hits");
  park(game, by(game, FRAME, HOIST.aside, 0));
  let hit = null;
  for (let i = 0; i < 60 * 9 && hit === null; i++) { game.run(1); if (has(game, "hits") > before) hit = clock(game); }
  expect(hit === null).toBe(false);
  // It was the bale, on its way down.
  expect(baleAt(1, hit).up).toBeLessThan(HOIST.clears + 0.3);
  // It lies there, and goes up again: safe all the while.
  game.run((RULES.spin + RULES.safe) * 60 - 5);
  expect(has(game, "hits")).toBe(before + 1);
  expect(bale("right") === null).toBe(false);
  say(game, "leave");
  nothing(game);
});

test("a cow shoves a kart aside and slows it, spins nobody, and lets it go on", (game) => {
  begin(game, "The Milk Run start", false);
  upTo(game, SHED, 30);
  // Half way across, between the sheds.
  park(game, by(game, SHED, 0, COWS.shed));
  // A rival's egg may have caught it on the way here: only what happens from now on is the cow's doing.
  const before = has(game, "hits");
  let shoved = 0, most = 0;
  for (let i = 0; i < 60 * 12; i++) {
    game.run(1);
    if (kart(game, "shoved") > 0.95) { shoved++; break; }
  }
  expect(shoved).toBe(1);
  const [x, , z] = game.object(MINE).position;
  for (let i = 0; i < 60; i++) { game.run(1); const [a, , b] = game.object(MINE).position; most = Math.max(most, Math.hypot(a - x, b - z)); }
  expect(most).toBeGreaterThan(0.5);
  expect([has(game, "hits"), has(game, "spun"), race(game, "cows")]).toEqual([before, 0, COWS.count]);
  drive(game, [0, 1], 180);
  expect(kart(game, "speed")).toBeGreaterThan(8);
});

/** A whole race with everyone in it: each one's time, and how often each hazard got a rival. */
function whole(game, place) {
  begin(game, place, false);
  // Looked up afresh each time: an object is as it was when it was asked for.
  const others = KARTS.filter((name) => name !== MINE), field = () => KARTS.map((name) => game.object(name));
  const [fx, , fz] = game.object(FRAME).position;
  const hits = others.map((name) => has(game, "hits", name));
  let cows = 0, bales = 0, was = others.map(() => 0);
  const look = () => {
    others.forEach((name, i) => {
      const o = game.object(name);
      const now = o.get("kart", "shoved"), h = o.get("kart_items", "hits"), [x, , z] = o.position;
      if (now > was[i]) cows++;
      if (h > hits[i] && Math.hypot(x - fx, z - fz) < 3.5) bales++;
      was[i] = now;
      hits[i] = h;
    });
    return false;
  };
  expect(driveToFinish(game, look)).toBe(true);
  for (let i = 0; i < 60 && field().some((o) => o.get("kart", "finished") === 0); i++) game.run(30);
  const times = field().map((o) => o.get("kart", "finished"));
  console.log(`${place}: ${times.map((t) => t.toFixed(1)).join(" ")}; rivals shoved by cows ${cows}, under a bale ${bales}`);
  expect(times.filter((t) => t > 0).length).toBe(8);
  return { times, cows, bales };
}

test("all eight get home on the Milk Run, and the rivals get by the cows", (game) => {
  const { cows, times } = whole(game, "The Milk Run start");
  // One may have been looking elsewhere, or been knocked into one.
  expect(cows).toBeLessThanOrEqual(2);
  expect(Math.max(...times)).toBeLessThan(100);
  // Through the results they are still there, and then not.
  expect(race(game, "cows")).toBe(COWS.count);
  say(game, "leave");
  nothing(game);
});

test("all eight get home on the Barnyard Loop, and the rivals get by the bales", (game) => {
  const { bales, times } = whole(game, "The Barnyard Loop start");
  // 21 passes among them.
  expect(bales).toBeLessThanOrEqual(3);
  expect(Math.max(...times)).toBeLessThan(240);
  say(game, "leave");
  nothing(game);
});

test("two players on their own machines agree on the hazards", (game) => {
  game.network({ seats: 2, latencyMs: 60, jitterMs: 6, loss: 0.01 });
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Braynard County" });
  game.run(10);
  for (const seat of [1, 2]) game.say(seat, "menu", { what: "continue" });
  game.say(2, "dev", { what: "unlock" });
  game.run(3);
  game.say(2, "menu", { what: "racer", n: 2 });
  game.run(3);
  goTo(game, "The Barnyard Loop start");
  say(game, "start");
  game.run(60 * 12);
  expect(clock(game)).toBeGreaterThan(5);
  for (const seat of game.networkReport().seats) expect(seat.hashesAgree).toBe(true);
});
