// The items let go of in a race: eggs and mud lie on the road until they are hit or their time is up, and rockets
// run along it, faster and faster, bouncing off whatever stands up from it. A kart one touches is hit, unless what
// it holds behind it takes the blow. Mud hits nobody: it is a real patch of mud (its Surface Layer), so the tyres
// and the physics do the rest. A thing let go of with a wall close by lands on the kart that let it go, so it can't
// hit that one until the two have been apart. All of them go when the race is over, or starts again.
//
// Runs in `act`, after the sacks and before systems/items.ts carries out what happened.
import { MUD, ROCKET, EGG, RULES } from "../data/items";
import { bounced, fromBehind, nearest, touches } from "./item_rules";
import { RACE, field, isKart } from "./items_field";

const L = pw.component("loose_item");
const l = Object.fromEntries(["kind", "age", "goingX", "goingZ", "falling", "bounces"].map((n) => [n, L.property(n)]));
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

/** How big an egg and a rocket are to touch, and how high over the road a rocket runs, in metres. */
const SIZE = 0.28;
const RUNS = 0.4;
/** A surface at least this upright is a wall: the share of its facing that is up. */
const WALL = 0.6;
const GRAVITY = 18;

/** Moves a rocket on over one tick; false once it has bounced its last. */
function fly(o, dt, physics) {
  const age = o.get(l.age);
  let going = [o.get(l.goingX), o.get(l.goingZ)];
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
  const wall = physics.ray(at, [going[0] / speed, 0, going[1] / speed], step + SIZE, { exclude: o });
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

const LASTS = { [EGG]: RULES.eggLasts, [ROCKET]: RULES.rocketLasts, [MUD]: RULES.mudLasts };

pw.registerSystem("loose items", { includeComponents: ["loose_item"] }, ({ objects, physics }) => {
  const dt = objects.dt;
  field.loose = 0;
  for (const o of objects) {
    const kind = o.get(l.kind);
    const from = o.get(position);
    // Before a race is on, what lies about is the last one's.
    if (field.stage < RACE || o.get(l.age) >= (LASTS[kind] ?? 0) || (kind === ROCKET && !fly(o, dt, physics))) {
      o.despawn();
      continue;
    }
    field.loose += 1;
    o.set(l.age, o.get(l.age) + dt);
    if (kind === MUD) continue;
    const at = o.get(position);
    const meets = (k) => touches(at, SIZE, k, [0, 1, 2].map((c) => at[c] - from[c] - k.velocity[c] * dt));
    // Whose it is, by where it was: a kart says where its own is, as no object can be passed between systems.
    const owner = field.karts.findIndex((k) => k.own !== null && k.own.every((v, c) => v === from[c]));
    if (owner >= 0 && !meets(field.karts[owner])) field.apart.add(owner);
    const by = nearest(at, field.karts, (k, i) => k.on && !k.safe && i !== owner && meets(k));
    if (by < 0) continue;
    // The trailed item takes it, once: a second thing in the same tick gets through.
    if (field.karts[by].trails && !field.blocked.has(by) && fromBehind(from, field.karts[by])) field.blocked.add(by);
    else field.hit.add(by);
    o.despawn();
  }
});
