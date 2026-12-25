// Items in a race on the county's roads (systems/items.ts), played as a player would: the sacks across a course,
// the item button, what a hit does and that another can't follow at once, that nothing is left behind, and that a
// race in which the rivals use them still gets everyone home. Rockets, walls and hits at awkward moments are
// tests/item_hits.ts; the rules themselves are tests/item_rules.ts.
import { CARROT, EGG, MUD, ROCKET, RULES } from "../data/items";
import { KARTS } from "./driver";
import { MINE, away, button, drive, driveToFinish, give, goTo, has, heading, kart, pullIn, race, say, tap, turned } from "./race_driver";

test("sacks stand across the course for a race only, are taken by driving through and grow back", (game) => {
  pullIn(game, "The Milk Run start");
  expect([race(game, "sacks"), race(game, "loose")]).toEqual([0, 0]);
  say(game, "start");
  game.run(30);
  // Six rows. Another number is right only if the course or the rule for its rows was meant to change.
  expect(race(game, "sacks")).toBe(18);
  expect(race(game, "empty")).toBe(0);
  // The rivals come to the first row.
  let most = 0;
  for (let i = 0; i < 100 && most === 0; i++) { game.run(10); most = race(game, "empty"); }
  expect(most).toBeGreaterThan(0);
  let holding = 0;
  for (let i = 0; i < 30 && holding === 0; i++) { game.run(2); holding = KARTS.filter((name) => has(game, "item", name) > 0).length; }
  expect(holding).toBeGreaterThan(0);
  // Started again while some are gone: all there.
  say(game, "again");
  game.run(30);
  expect([race(game, "sacks"), race(game, "empty"), race(game, "loose")]).toEqual([18, 0, 0]);
  expect(KARTS.filter((name) => has(game, "item", name) > 0).length).toBe(0);
  // Some gone, then nobody about to take more: all back.
  for (let i = 0; i < 1000 && race(game, "empty") === 0; i++) game.run(1);
  expect(race(game, "empty")).toBeGreaterThan(0);
  game.say(1, "dev", { what: "solo", n: 1 });
  game.run(RULES.regrow * 60 + 30);
  expect([race(game, "sacks"), race(game, "empty")]).toEqual([18, 0]);
  say(game, "leave");
  expect([race(game, "sacks"), race(game, "loose")]).toEqual([0, 0]);
});

test("an egg is dropped behind, spins whoever backs into it, and nothing hits them again for a moment", (game) => {
  away(game);
  give(game, EGG);
  expect(has(game, "item")).toBe(EGG);
  tap(game);
  expect([has(game, "item"), race(game, "loose")]).toEqual([0, 1]);
  // It doesn't touch the kart that let it go.
  game.run(30);
  expect(has(game, "hits")).toBe(0);
  const faced = heading(game);
  for (let i = 0; i < 120 && has(game, "hits") === 0; i++) drive(game, [0, -1], 1);
  drive(game, [0, 0], 1);
  expect([has(game, "hits"), race(game, "loose")]).toEqual([1, 0]);
  expect(has(game, "spun")).toBeGreaterThan(0);
  // Round it goes, and ends about the way it faced.
  let furthest = 0;
  for (let i = 0; i < RULES.spin * 60 + 2; i++) { game.run(1); furthest = Math.max(furthest, turned(heading(game), faced)); }
  expect(furthest).toBeGreaterThan(2.8);
  expect(has(game, "spun")).toBe(0);
  expect(turned(heading(game), faced)).toBeLessThan(0.5);
  // Backed into another at once: safe. Later on: hit.
  give(game, EGG);
  tap(game);
  drive(game, [0, -1], 45);
  drive(game, [0, 0], 1);
  expect(has(game, "safe")).toBeGreaterThan(0);
  expect(has(game, "hits")).toBe(1);
  game.run(RULES.safe * 60);
  give(game, EGG);
  tap(game);
  for (let i = 0; i < 120 && has(game, "hits") === 1; i++) drive(game, [0, -1], 1);
  expect(has(game, "hits")).toBe(2);
});

test("a hop clears an egg on the road; driving straight at it doesn't", (game) => {
  away(game);
  drive(game, [0, 1], 120);
  for (const hops of [false, true]) {
    // The last one over and done with.
    drive(game, [0, 0], (RULES.spin + RULES.safe) * 60 + 10);
    // Hit once, it is safe for a moment: time to lay an egg, back over it and stand well behind it.
    give(game, EGG);
    tap(game);
    const before = has(game, "hits");
    for (let i = 0; i < 600 && has(game, "hits") === before; i++) drive(game, [0, -1], 1);
    drive(game, [0, 0], RULES.spin * 60 + 2);
    give(game, EGG);
    tap(game);
    const egg = game.object("Item: egg").position;
    drive(game, [0, -1], 240);
    const hits = has(game, "hits");
    expect([hits, race(game, "loose")]).toEqual([before + 1, 1]);
    // Now at it, flat out.
    let gap = Infinity, jumped = false;
    for (let i = 0; i < 600 && gap > -3 && has(game, "hits") === hits; i++) {
      const [x, , z] = game.object(MINE).position, face = heading(game);
      gap = (egg[0] - x) * -Math.sin(face) + (egg[2] - z) * -Math.cos(face);
      const off = Math.atan2(-(egg[0] - x), -(egg[2] - z)) - face;
      const steer = gap > 4 ? Math.max(-1, Math.min(1, -Math.atan2(Math.sin(off), Math.cos(off)) * 3)) : 0;
      // A hop is at its highest about 13 ticks on.
      if (hops && gap < (kart(game, "speed") * 13) / 60) jumped = true;
      game.hold(1, "drive", "drift", jumped);
      drive(game, [jumped ? 0.7 : steer, 1], 1);
    }
    game.hold(1, "drive", "drift", false);
    game.run(2);
    if (hops) expect(gap).toBeLessThan(-2);
    expect([has(game, "hits") - hits, race(game, "loose")]).toEqual(hops ? [0, 1] : [1, 0]);
  }
});

test("an egg held behind takes the hit, and is gone", (game) => {
  away(game);
  give(game, EGG);
  tap(game);
  give(game, EGG);
  button(game, true);
  game.run(20);
  // Still in the slot while it trails.
  expect([has(game, "item"), race(game, "loose")]).toEqual([EGG, 1]);
  for (let i = 0; i < 120 && race(game, "loose") > 0; i++) drive(game, [0, -1], 1);
  expect([race(game, "loose"), has(game, "item"), has(game, "hits")]).toEqual([0, 0, 0]);
  // Letting go of the button now uses nothing.
  button(game, false);
  game.run(3);
  expect(race(game, "loose")).toBe(0);
});

test("a carrot is a boost past the kart's own best", (game) => {
  away(game);
  drive(game, [0, 1], 240);
  const best = kart(game, "topSpeed");
  give(game, CARROT);
  tap(game);
  expect(kart(game, "boost")).toBeGreaterThan(RULES.carrot - 0.2);
  let top = 0;
  for (let i = 0; i < 100; i++) { drive(game, [0, 1], 1); top = Math.max(top, kart(game, "speed")); }
  expect(top).toBeGreaterThan(best);
});

test("a rocket runs ahead and burns out; stick back, it goes behind", (game) => {
  away(game);
  for (const back of [false, true]) {
    give(game, ROCKET);
    if (back) game.hold(1, "drive", "stick", [0, -0.6]);
    button(game, true);
    game.hold(1, "drive", "stick", [0, 0]);
    button(game, false);
    game.run(20);
    expect(race(game, "loose")).toBe(1);
    const at = game.object("Item: corn-cob rocket").position, me = game.object(MINE).position;
    const [x, y, z, w] = game.object(MINE).rotation;
    const nose = [-2 * (x * z + w * y), 0, -(1 - 2 * (x * x + y * y))];
    const ahead = (at[0] - me[0]) * nose[0] + (at[2] - me[2]) * nose[2];
    if (back) expect(ahead).toBeLessThan(-6);
    else expect(ahead).toBeGreaterThan(6);
    game.run(RULES.rocketLasts * 60);
    expect(race(game, "loose")).toBe(0);
  }
  expect(has(game, "hits")).toBe(0);
});

test("mud lies on the road for its time and robs a kart of its speed, then dries up", (game) => {
  away(game);
  /** Back over where mud goes and off again flat out, from the same place each time: how fast it gets. */
  const pullAway = () => {
    drive(game, [0, -1], 110);
    drive(game, [0, 1], 110);
    return kart(game, "speed");
  };
  const putBack = () => { drive(game, [0, 0], 1); game.press(1, "drive", "respawn"); game.run(90); };
  putBack();
  const clean = pullAway();
  putBack();
  give(game, MUD);
  tap(game);
  expect(race(game, "loose")).toBe(1);
  const muddy = pullAway();
  console.log(`off ${clean.toFixed(1)} m/s clean, ${muddy.toFixed(1)} from mud`);
  expect(clean).toBeGreaterThan(4);
  expect(muddy).toBeLessThan(clean * 0.8);
  drive(game, [0, 0], RULES.mudLasts * 60 - 250);
  expect(race(game, "loose")).toBe(1);
  game.run(60);
  expect(race(game, "loose")).toBe(0);
  expect(has(game, "hits")).toBe(0);
});

test("rivals use what they get, and everyone still gets home", (game) => {
  pullIn(game, "The Milk Run start");
  say(game, "start");
  // How long each carrot a rival eats carries it (nothing else boosts for so long), and the most it does over its own best.
  const eaten = [], now = new Map();
  // And that it is the road that has a rival brake, not being over its pace: on a straight it eases down to it,
  // but for a bend further on that it can only just take faster than its pace.
  let eased = 0, braked = 0;
  const watch = () => {
    for (const name of KARTS) if (name !== MINE) {
      const o = game.object(name), boost = o.get("kart", "boost");
      if (boost > RULES.carrot - 0.05 && !now.has(name)) eaten.push(now.set(name, { ticks: 0, over: -99 }).get(name));
      if (boost === 0) now.delete(name);
      const pace = o.get("kart", "topSpeed") * o.get("rival", "pace");
      if (Math.abs(o.get("rival", "wanted") - pace) < 1e-3 && o.get("kart", "speed") > pace + 1.5) {
        const brake = o.get("kart", "brakeAsk");
        if (brake > 0.3) braked++;
        else if (brake > 0.05) eased++;
      }
      const one = now.get(name);
      if (one !== undefined) { one.ticks++; one.over = Math.max(one.over, o.get("kart", "speed") - o.get("kart", "topSpeed")); }
    }
    return false;
  };
  expect(driveToFinish(game, watch)).toBe(true);
  console.log(`carrots ${eaten.map((c) => `${(c.ticks / 60).toFixed(1)} s ${c.over.toFixed(1)}`).join(", ")}`);
  console.log(`over their pace on a straight: ${eased} ticks easing off, ${braked} braking`);
  expect(eased).toBeGreaterThan(braked * 5);
  // A rival doesn't brake its boost away: most last nearly to the end (a corner or a hit can end one), and go past its best.
  expect(eaten.length).toBeGreaterThan(2);
  expect(eaten.filter((c) => c.ticks > RULES.carrot * 45 && c.over > 1).length).toBeGreaterThan(eaten.length / 2);
  // The results come up a few seconds after the player is home; the last rivals drive on to the line behind them.
  for (let i = 0; i < 60 && KARTS.some((name) => game.object(name).get("kart", "finished") === 0); i++) game.run(30);
  const field = KARTS.map((name) => game.object(name));
  const used = field.reduce((sum, o) => sum + o.get("kart_items", "used"), 0);
  const hits = field.reduce((sum, o) => sum + o.get("kart_items", "hits"), 0);
  console.log(`used ${used}, hits ${hits}, times ${field.map((o) => o.get("kart", "finished").toFixed(1)).join(" ")}`);
  // They steer for the sacks and use what they get, every one of them: once at least, as whoever runs last finds most
  // sacks of a short course taken (six rows, seven rivals after them), and two each over the field.
  for (const o of field) if (o.name !== MINE) expect(o.get("kart_items", "used")).toBeGreaterThan(0);
  expect(used).toBeGreaterThan(14);
  // The paces tests/item_rules.ts tries are these racers'.
  for (const o of field) expect([0.9, 0.93, 0.95, 0.96, 0.97].some((p) => Math.abs(p - o.get("rival", "pace")) < 1e-6)).toBe(true);
  expect(hits).toBeGreaterThan(0);
  expect(field.filter((o) => o.get("kart", "finished") > 0).length).toBe(8);
  say(game, "leave");
  expect([race(game, "sacks"), race(game, "loose"), race(game, "karts")]).toEqual([0, 0, 0]);
});

test("two players on their own machines agree on items and hits", (game) => {
  game.network({ seats: 2, latencyMs: 60, jitterMs: 6, loss: 0.01 });
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Braynard County" });
  game.run(10);
  // The other player takes another racer, so each kart has a name of its own here.
  for (const seat of [1, 2]) game.say(seat, "menu", { what: "continue" });
  game.say(2, "dev", { what: "unlock" });
  game.run(3);
  game.say(2, "menu", { what: "racer", n: 2 });
  game.run(3);
  goTo(game, "The Milk Run start");
  say(game, "start");
  game.say(1, "dev", { what: "solo", n: 1 });
  game.run(6 * 60);
  give(game, EGG);
  tap(game);
  for (let i = 0; i < 180 && has(game, "hits") === 0; i++) drive(game, [0, -1], 1);
  expect(has(game, "hits")).toBe(1);
  drive(game, [0, 1], 300);
  for (const seat of game.networkReport().seats) expect(seat.hashesAgree).toBe(true);
});
