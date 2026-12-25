// Getting to a hazard on the county's roads and standing at it, for the tests of the hazards in a race (tests/hazards.ts,
// tests/hazards_together.ts); and getting to the last straight of The Milk Run (tests/item_hits.ts). No test here.
import { COWS } from "../data/hazards";
import { MINE, kart, pullIn, race, say } from "./race_driver";

export const FRAME = "Hay hoist: The Barnyard Loop";
export const SHED = "Milking shed: The Milk Run, right";
/** 57 m short of The Milk Run's finish, facing it. */
export const LAST_STRAIGHT = "The Milk Run's last straight";
export const clock = (game) => race(game, "hazardClock");
export const nothing = (game) => expect([race(game, "cows"), clock(game), game.object(FRAME).get("hay_hoist", "working")]).toEqual([0, 0, 0]);
/** On the grid with the race begun, the rivals in it or held off the road, and the lights green. */
export function begin(game, place, alone = true) {
  pullIn(game, place);
  nothing(game);
  say(game, "start");
  if (alone) game.say(1, "dev", { what: "solo", n: 1 });
}
/** Until the hazards have been going for `seconds`. */
export function until(game, seconds) {
  for (let i = 0; i < 1200 && clock(game) < seconds; i++) game.run(1);
  expect(clock(game)).toBeGreaterThanOrEqual(seconds);
}
/** Set the player's kart down at rest at x and z, facing `turn` degrees right of the county's north. */
export function put(game, x, z, turn) {
  game.say(1, "dev", { what: "put", place: [x, z, turn].map((v) => v.toFixed(2)).join(",") });
  game.run(2);
}
const TO_SHED = [[513, -174], [447, -152], [381, -130], [315, -110], [248, -90], [181, -71], [152, -63], [142, -43], [143.7, -23], [146.7, 6.8], [148.9, 36.6], [139.4, 53.9], [109, 93.5], [72.5, 141], [36, 188.5], [15, 216.3]];
/** The way to each place from the grid, by the road, as [x, z]: racing all the way there would take most of a test's time. */
const WAYS = {
  [SHED]: TO_SHED,
  [LAST_STRAIGHT]: [...TO_SHED, [-43.7, 293.8], [-102.5, 375.9], [-117, 390], [-136, 396.8], [-155.6, 402], [-193, 416.9], [-228.5, 436.1], [-280.8, 467.3], [-316.4, 485.5], [-353.8, 500], [-392.8, 510.6], [-432.3, 518.5], [-492.6, 525.6], [-543.4, 527.9], [-563.9, 530.1], [-583.2, 536.2], [-632.8, 545.8]],
  // Back round the end of the lap.
  [FRAME]: [[-35.7, 88], [-16.3, 92.5], [-7.4, 96.9], [5.5, 111.8], [9.2, 131.1], [1.2, 159.8], [-4.7, 178.8], [-13.1, 196.7], [-29.6, 207.3]],
};
/** A racing kart is looked for this far along its course from where it last was, and no further (systems/course_line.ts, `closest`): 40 m, and less to be sure. */
const HOP = 30;
/** Once the lights are green, with the rivals off the road, set the player's kart down along the road to one of those places, a hop at a time. The way it faces there, in degrees. */
export function getTo(game, name) {
  for (let i = 0; i < 1200 && kart(game, "clock") < kart(game, "startDelay"); i++) game.run(1);
  game.say(1, "dev", { what: "solo", n: 1 });
  let turn = 0;
  WAYS[name].forEach(([x, z], i, all) => {
    const [fx, fz] = i === 0 ? [x, z] : all[i - 1], hops = Math.max(1, Math.ceil(Math.hypot(x - fx, z - fz) / HOP));
    turn = (Math.atan2(x - fx, -(z - fz)) * 180) / Math.PI;
    for (let h = 1; h <= hops; h++) put(game, fx + ((x - fx) * h) / hops, fz + ((z - fz) * h) / hops, turn);
  });
  game.run(30);
  const [x, , z] = game.object(MINE).position, [wx, wz] = WAYS[name].at(-1);
  expect(Math.hypot(x - wx, z - wz)).toBeLessThan(3);
  return turn;
}
/** The place on the ground a hazard's piece stands, moved `right` and `on` in metres, as it faces. */
export function by(game, name, right, on) {
  const o = game.object(name), [x, y, z] = o.position, [qx, qy, qz, qw] = o.rotation;
  const a = Math.atan2(2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy));
  return [x + Math.cos(a) * right - Math.sin(a) * on, y, z - Math.sin(a) * right - Math.cos(a) * on];
}

/** The lane the player's kart is in at the cows' crossing, in metres right of the road's middle, and how far along the road it is from their line. */
export function atCrossing(game) {
  const [ax, , az] = by(game, SHED, 0, 0), [bx, , bz] = by(game, SHED, 0, 1), [x, , z] = game.object(MINE).position;
  const on = (x - ax) * (bx - ax) + (z - az) * (bz - az), side = (x - ax) * (bz - az) - (z - az) * (bx - ax);
  return { lane: COWS.shed - on, off: Math.abs(side) };
}
