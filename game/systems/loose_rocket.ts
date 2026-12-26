// How a corn-cob rocket flies: along the ground the way it was let go of, faster and faster, bouncing off whatever
// stands up from it; and how a thing a Honk has knocked away tumbles off. systems/loose_items.ts calls these once a
// tick for each.
import { RULES } from "../data/items";
import { bounced } from "./item_rules";
import { isKart } from "./items_field";

const L = pw.component("loose_item");
const l: Record<string, PwField> = Object.fromEntries(["goingX", "goingZ", "falling", "bounces", "knocked"].map((n) => [n, L.property(n)]));
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

/** How big a rocket is to touch, and how high over the road it runs, in metres. */
export const ROCKET_SIZE = 0.28;
const RUNS = 0.4;
/** A surface at least this upright is a wall: the share of its facing that is up. */
const WALL = 0.6;
const GRAVITY = 18;

/** Moves a rocket let go of `age` seconds ago on over one tick; false once it has bounced its last. */
export function flyRocket(o: PwObject, age: number, dt: number, physics: PwPhysics): boolean {
  let going: number[] = [o.get(l.goingX), o.get(l.goingZ)];
  if (age === 0) {
    const nose = pw.rotateVector([0, 0, -1], o.get(rotation));
    const flat = Math.hypot(nose[0], nose[2]) || 1;
    going = [(nose[0] / flat) * RULES.rocketStart, (nose[2] / flat) * RULES.rocketStart];
  }
  const was = Math.hypot(...going);
  const speed = Math.min(RULES.rocketTop, was + RULES.rocketGain * dt);
  going = going.map((v) => (v / was) * speed);

  const at = o.get(position);
  const step = speed * dt;
  const wall = physics.ray(at, [going[0] / speed, 0, going[1] / speed], step + ROCKET_SIZE, { exclude: o });
  if (wall !== null && Math.abs(wall.normal[1]) < WALL && !isKart(wall.object)) {
    const n = o.get(l.bounces) + 1;
    if (n > RULES.rocketBounces) return false;
    o.set(l.bounces, n);
    going = bounced(going, wall.normal);
    // It turns where it is, and goes on from there next tick.
  } else {
    at[0] += going[0] * dt;
    at[2] += going[1] * dt;
  }
  // Along the ground, or falling to it where it drops away.
  const ground = physics.ray([at[0], at[1] + 0.6, at[2]], [0, -1, 0], 40, { exclude: o });
  let falling = o.get(l.falling) + GRAVITY * dt;
  let y = at[1] - falling * dt;
  if (ground !== null && !isKart(ground.object) && y <= ground.point[1] + RUNS) {
    y = ground.point[1] + RUNS;
    falling = 0;
  }
  o.set(position, [at[0], y, at[2]]);
  o.set(rotation, pw.axisAngle([0, 1, 0], Math.atan2(-going[0], -going[1])));
  o.set(l.goingX, going[0]);
  o.set(l.goingZ, going[1]);
  o.set(l.falling, falling);
  return true;
}

/** How fast a thing knocked away goes, along the ground and up, in m/s, and how fast it tumbles, in radians a second. */
const OFF = 14;
const UP = 6;
const TUMBLES = 14;

/** Knocks a thing away along `way` ([x, y, z], one long). */
export function knock(o: PwObject, way: readonly number[]) {
  o.set(l.knocked, RULES.knocked);
  o.set(l.goingX, way[0] * OFF);
  o.set(l.goingZ, way[2] * OFF);
  o.set(l.falling, -UP);
  o.play(pw.sound("Knocked away"));
}

/** A thing knocked away over one tick, through whatever is there: it is out of the race. False once its tumble is over. */
export function tumble(o: PwObject, dt: number): boolean {
  const left = o.get(l.knocked) - dt;
  if (left <= 0) return false;
  const falling = o.get(l.falling) + GRAVITY * dt;
  const at = o.get(position), going = [o.get(l.goingX), o.get(l.goingZ)];
  o.set(position, [at[0] + going[0] * dt, at[1] - falling * dt, at[2] + going[1] * dt]);
  // Head over heels, about the level line across its way.
  const flat = Math.hypot(...going) || 1;
  o.set(rotation, pw.axisAngle([going[1] / flat, 0, -going[0] / flat], (RULES.knocked - left) * TUMBLES));
  o.set(l.falling, falling);
  o.set(l.knocked, left);
  return true;
}
