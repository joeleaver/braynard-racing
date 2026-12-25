// The hazards along a course while it is raced on the county's roads (systems/hazards.ts): that they go by the race's
// clock and are gone with it, what they do to a kart, and that the rivals get by them and home. The rules themselves
// are tests/hazard_rules.ts, and players on machines of their own tests/hazards_together.ts.
import { COWS, HOIST } from "../data/hazards";
import { RULES } from "../data/items";
import { baleAt, cowAt, fileAt, leapFrom } from "../systems/hazard_rules";
import { DRIVERS } from "./hazard_drivers";
import { KARTS, NAMES } from "./driver";
import { FRAME, SHED, atCrossing, begin, by, clock, getTo, nothing, put, until } from "./hazard_steps";
import { MINE, drive, driveToFinish, goTo, has, kart, race, say } from "./race_driver";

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
  const turn = getTo(game, FRAME), [x, , z] = by(game, FRAME, HOIST.aside, 0);
  const before = has(game, "hits");
  put(game, x, z, turn);
  let hit = null;
  for (let i = 0; i < 60 * 9 && hit === null; i++) { game.run(1); if (has(game, "hits") > before) hit = clock(game); }
  expect(hit === null).toBe(false);
  // It was the bale, on its way down.
  expect(baleAt(1, hit).up).toBeLessThan(HOIST.clears + 0.3);
  // Seen to go up off the kart at once, when it would have lain there a second; the kart is safe all the while.
  const height = () => game.object("right bale").position[1];
  expect(height()).toBeLessThan(HOIST.clears + 0.3);
  game.run(HOIST.springs * 60 + 3);
  expect(baleAt(1, clock(game)).up).toBeLessThan(0.5);
  expect(height()).toBeCloseTo(HOIST.top, 2);
  game.run((RULES.spin + RULES.safe - HOIST.springs) * 60 - 8);
  expect(has(game, "hits")).toBe(before + 1);
  expect(bale("right") === null).toBe(false);
  say(game, "leave");
  nothing(game);
});

test("a cow shoves a kart aside and slows it, spins nobody, and lets it go on", (game) => {
  begin(game, "The Milk Run start", false);
  // Half way across, between the sheds.
  const turn = getTo(game, SHED), [sx, , sz] = by(game, SHED, 0, COWS.shed);
  put(game, sx, sz, turn);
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

test("a touched cow leaps to where the rules say, and so does one touched again before it is back", (game) => {
  begin(game, "The Milk Run start", false);
  const turn = getTo(game, SHED), leapt = [];
  const stand = (lane) => { const [x, , z] = by(game, SHED, 0, COWS.shed - lane); put(game, x, z, turn); };
  const touched = () => kart(game, "shoved") > 0.9;
  stand(1);
  for (let i = 0; i < 60 * 12 && !touched(); i++) game.run(1);
  for (let times = 1; times <= 2; times++) {
    expect(touched()).toBe(true);
    // They share a name, so none can be asked where it is: the kart finds out, by standing there.
    const { lane } = atCrossing(game), file = fileAt(clock(game), leapt), away = (cow) => Math.abs(cow.lane - lane);
    const n = file.indexOf([...file].sort((a, b) => away(a) - away(b))[0]);
    leapt[n] = leapFrom(n, clock(game), leapt, lane - file[n].lane);
    // Until a cow may shove it again.
    for (let i = 0; i < 90 && kart(game, "shoved") > 0; i++) game.run(1);
    expect(kart(game, "shoved")).toBe(0);
    // Not where it would be if it had never leapt, or only the once.
    const before = leapt.map((l, i) => (i === n ? null : l));
    stand(cowAt(n, clock(game), before).lane);
    game.run(2);
    expect(kart(game, "shoved")).toBe(0);
    stand(cowAt(n, clock(game), leapt).lane - 0.3);
  }
  expect(touched()).toBe(true);
});

/** Whether a cow that has kept its place in the file would be in a kart's body now, by the rules: they share a name, so none can be asked. */
function inACow(game) {
  const { lane, off } = atCrossing(game);
  return off < COWS.wide && Array.from({ length: COWS.count }, (_, i) => cowAt(i, clock(game))).some((cow) => cow.out && Math.abs(cow.lane - lane) < COWS.long);
}

test("a cow that meets a kart that is safe does nothing to it", (game) => {
  begin(game, "The Milk Run start", false);
  const turn = getTo(game, SHED);
  // Short of the cows' line by as much as the dev menu puts a thing ahead of a kart: the egg is on it.
  const AHEAD = 7, from = game.object(MINE).position;
  const far = ([x, , z]) => Math.hypot(x - from[0], z - from[2]);
  const [sx, , sz] = [-AHEAD, AHEAD].map((right) => by(game, SHED, right, COWS.shed)).sort((a, b) => far(a) - far(b))[0];
  put(game, sx, sz, turn);
  // Off as one cow is by and the next is a few seconds away: the egg first, then the cow.
  const next = () => Math.min(...Array.from({ length: COWS.count }, (_, i) => cowAt(i, clock(game)).lane).filter((lane) => lane > 0));
  for (let i = 0; i < 60 * 30 && !(next() > 4.4 && next() < 4.6); i++) game.run(1);
  expect(next()).toBeLessThan(4.6);
  game.say(1, "dev", { what: "spawn", place: "Item: egg" });
  const before = has(game, "hits");
  for (let i = 0; i < 240 && has(game, "hits") === before; i++) drive(game, [0, 0.7], 1);
  expect(has(game, "hits")).toBe(before + 1);
  // The hit throws it back off the cows' line: onto it again.
  const [x, , z] = by(game, SHED, 0, COWS.shed);
  put(game, x, z, turn);
  let met = 0;
  for (let i = 0; i < 400 && has(game, "safe") > 0.05; i++) {
    if (inACow(game)) met++;
    drive(game, [0, 0], 1);
    expect(kart(game, "shoved")).toBe(0);
  }
  expect(met).toBeGreaterThan(10);
  expect(has(game, "hits")).toBe(before + 1);
});

/** Counts how often a hazard has got a rival, and the times each has been by the piece called `name`; `look` every tick or two. */
function watch(game, name) {
  // Looked up afresh each time: an object is as it was when it was asked for.
  const others = KARTS.filter((kart) => kart !== MINE);
  // From the middle of the road: the shed stands beside it, and a kart keeping to the far side would go by uncounted.
  const [px, , pz] = name === SHED ? by(game, SHED, 0, COWS.shed) : game.object(name).position;
  const hits = others.map((kart) => has(game, "hits", kart)), was = others.map(() => 0), near = others.map(() => false);
  const seen = { cows: 0, bales: 0, passes: others.map(() => 0), look: () => false };
  seen.look = () => {
    others.forEach((kart, i) => {
      const o = game.object(kart), now = o.get("kart", "shoved"), h = o.get("kart_items", "hits"), [x, , z] = o.position;
      const gap = Math.hypot(x - px, z - pz);
      if (now > was[i]) seen.cows++;
      if (h > hits[i] && name === FRAME && gap < 3.5) seen.bales++;
      if (gap < 14) near[i] = true;
      else if (near[i] && gap > 25) { near[i] = false; seen.passes[i]++; }
      was[i] = now;
      hits[i] = h;
    });
    return false;
  };
  return seen;
}
/** Race again with the player's kart left on the grid, until every rival has been by the piece `times` times; what `watch` saw. */
function rivalsBy(game, name, times) {
  say(game, "again");
  const seen = watch(game, name);
  for (let t = 0; t < 60 * 170 && seen.passes.some((n) => n < times); t += 2) { game.run(2); seen.look(); }
  expect(seen.passes.filter((n) => n < times).length).toBe(0);
  return seen;
}
/** A whole race with everyone in it: each one's time, and how often each hazard got a rival. */
function whole(game, place) {
  begin(game, place, false);
  const seen = watch(game, FRAME), field = () => KARTS.map((name) => game.object(name));
  expect(driveToFinish(game, seen.look)).toBe(true);
  for (let i = 0; i < 60 && field().some((o) => o.get("kart", "finished") === 0); i++) game.run(30);
  const times = field().map((o) => o.get("kart", "finished"));
  const average = times.reduce((sum, t) => sum + t, 0) / times.length;
  console.log(`${place}: ${times.map((t) => t.toFixed(1)).join(" ")}, average ${average.toFixed(1)}; rivals shoved by cows ${seen.cows}, under a bale ${seen.bales}`);
  expect(times.filter((t) => t > 0).length).toBe(8);
  return { average, last: Math.max(...times), ...seen };
}

// How long the last one takes is luck with items: it varies by ten seconds, so its limit is over ten more than the worst seen:
// on the Milk Run even the fastest is over it when 35 s late. The average of all eight varies less: by one on the Milk Run, by seven on the longer Loop.
test("all eight get home on the Milk Run, in good time, and the cows stay through the results", (game) => {
  const { average, last } = whole(game, "The Milk Run start");
  // 85.3 s without hazards, 86.8 to 87.0 with them.
  expect(average).toBeLessThan(92);
  // 91.5 to 99.5 s.
  expect(last).toBeLessThan(110);
  // Through the results they are still there, and then not.
  expect(race(game, "cows")).toBe(COWS.count);
  say(game, "leave");
  nothing(game);
});

test("the rivals look out for the cows", (game) => {
  begin(game, "The Milk Run start", false);
  let cows = 0;
  for (let i = 0; i < 4; i++) cows += rivalsBy(game, SHED, 1).cows;
  console.log(`cows touched ${cows} times in 28 passes`);
  // Measured in 28 passes: 1 touch each of three times, and 11 and 12 by rivals that didn't look.
  expect(cows).toBeLessThanOrEqual(4);
});

test("all eight get home on the Barnyard Loop, in good time, and the rivals look out for the bales", (game) => {
  const { bales, average, last } = whole(game, "The Barnyard Loop start");
  // 211.6 s without hazards, 207.5 to 214.9 with them.
  expect(average).toBeLessThan(225);
  // 220.6 to 225.3 s.
  expect(last).toBeLessThan(240);
  let hit = bales;
  for (let i = 0; i < 3; i++) hit += rivalsBy(game, FRAME, 2).bales;
  console.log(`under a bale ${hit} times in 63 passes`);
  // Measured: 7 hits in 98 passes, and 21 in 63 on rivals that didn't look. So 4 or 5 here, and 21.
  expect(hit).toBeLessThanOrEqual(10);
  say(game, "leave");
  nothing(game);
});
