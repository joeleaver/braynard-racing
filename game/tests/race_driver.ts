// Getting into a race on the county's roads and driving it, for the tests that need one (tests/road_race.ts,
// tests/items.ts, tests/item_hits.ts), and using items in it. No test here.
import { KARTS } from "./driver";

/** The player's kart, for a new save. */
export const MINE = KARTS[0];

export const kart = (game, field) => game.object(MINE).get("kart", field);
export const race = (game, field) => game.object("Race").get("road_race", field);
export const say = (game, what) => { game.say(1, "race", { what }); game.run(12); };

/** Put the kart at one of the county's places, standing. */
export function goTo(game, place) {
  game.say(1, "dev", { what: "goto", place });
  game.run(90);
}
/** Into the county, and stopped at one of its places. */
export function pullIn(game, place) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: "Braynard County" });
  game.run(10);
  // Off the front gate card, into the county.
  game.say(1, "menu", { what: "continue" });
  game.run(3);
  goTo(game, place);
}

/**
 * Drive the race to its finish, following the way the leading rival went: its place is noted as it goes, and
 * aimed at from behind at the speed it had there. Ends on the very tick the finish is crossed, or sooner, on
 * the tick `enough` says so. Stopped with its nose to something, such as the end of a tyre wall a rival held it out
 * to, it backs off and goes on, as a player would, and says so; one that can't get free never finishes.
 */
export function driveToFinish(game, enough = () => false) {
  const others = KARTS.filter((name) => name !== MINE);
  const trail = [];
  let on = 0, stuck = 0, back = 0;
  for (let t = 0; t < 18000; t++) {
    if (kart(game, "finished") > 0 || enough()) {
      game.hold(1, "drive", "stick", [0, 0]);
      return true;
    }
    if (t % 5 === 0) {
      const leader = others.map((name) => game.object(name)).sort((a, b) => a.get("kart", "place") - b.get("kart", "place"))[0];
      const [x, , z] = leader.position;
      const last = trail[trail.length - 1];
      if (last === undefined || Math.hypot(x - last.x, z - last.z) > 1.5) trail.push({ x, z, speed: leader.get("kart", "speed") });
      const me = game.object(MINE);
      const [px, , pz] = me.position;
      const away = (p) => Math.hypot(p.x - px, p.z - pz);
      while (on + 1 < trail.length && away(trail[on + 1]) <= away(trail[on])) on++;
      const speed = me.get("kart", "speed");
      let ahead = on;
      while (ahead + 1 < trail.length && away(trail[ahead]) < 5 + speed * 0.4) ahead++;
      const aim = trail[ahead];
      const [qx, qy, qz, qw] = me.rotation;
      const have = Math.atan2(-2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy));
      const turn = Math.atan2(aim.x - px, -(aim.z - pz)) - have;
      const wrong = Math.atan2(Math.sin(turn), Math.cos(turn));
      const gas = away(aim) < 4 ? 0 : speed < aim.speed + 1 ? 1 : speed > aim.speed + 3 ? -1 : 0;
      // A second against it, once off the grid, then a second and a half back.
      stuck = gas === 1 && Math.abs(speed) < 0.3 && kart(game, "clock") > kart(game, "startDelay") + 3 ? stuck + 5 : 0;
      if (stuck >= 60) {
        back = t + 90;
        stuck = 0;
        console.log(`stopped at ${(t / 60).toFixed(0)} s at [${px.toFixed(0)}, ${pz.toFixed(0)}], and backed off`);
      }
      game.hold(1, "drive", "stick", t < back ? [0, -1] : [Math.max(-1, Math.min(1, wrong * 2.5)), gas]);
    }
    game.run(1);
  }
  return false;
}

export const has = (game, field, who = MINE) => game.object(who).get("kart_items", field);
export const give = (game, item, seat = 1) => { game.say(seat, "dev", { what: "item", n: item }); game.run(2); };
export const button = (game, down) => { game.hold(1, "drive", "item", down); game.run(1); };
export const tap = (game) => { button(game, true); game.run(1); button(game, false); game.run(1); };
export const drive = (game, stick, ticks) => { game.hold(1, "drive", "stick", stick); game.run(ticks); };
/** On the grid of the Milk Run, the lights gone green, and the rivals held off the road: every sack and item is this kart's. */
export function away(game) {
  pullIn(game, "The Milk Run start");
  say(game, "start");
  game.say(1, "dev", { what: "solo", n: 1 });
  game.run(6 * 60);
  expect(kart(game, "clock")).toBeGreaterThan(kart(game, "startDelay"));
}
/** A kart's nose on the ground, as a heading. */
export function heading(game) {
  const [x, y, z, w] = game.object(MINE).rotation;
  return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
}
export const turned = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
