// The items let go of in a race: eggs, hay bales and slicks lie on the road until they are hit or their time is up;
// rockets run along it (systems/loose_rocket.ts); tomatoes, pies and nests follow the course (systems/road_flight.ts).
// A kart one touches is hit (systems/being_hit.ts), unless what trails behind it takes the blow. Slicks hit nobody:
// each is a real patch of mud or ice (its Surface Layer), so the tyres and the physics do the rest. A thing let go of
// with a wall close by lands on the kart that let it go, so it can't hit that one until the two have been apart. A
// Honk knocks away whatever is loose about its kart, but for slicks and its own. All of them go when the race is
// over, or starts again.
//
// Runs in `act`, after the sacks and before systems/items.ts carries out what happened.
import type { FieldKart } from "../data/shapes";
import type { Flight } from "./road_flight";
import { BALE, EGG, HONK, ICE, MUD, NEST, PIE, ROCKET, RULES, TOMATO } from "../data/items";
import { nearest, touches } from "./item_rules";
import { awayFrom, honkOf } from "./chase_rules";
import { MISSED, TAKEN, hitKart } from "./being_hit";
import { RACE, field } from "./items_field";
import { ROCKET_SIZE, flyRocket, knock, tumble } from "./loose_rocket";
import { fliesCourse, flyCourse } from "./road_flight";

const L = pw.component("loose_item");
const l: Record<string, PwField> = Object.fromEntries(["kind", "age", "by", "apart", "knocked", "chases"].map((n) => [n, L.property(n)]));
const position = pw.vec3("transform", "position");
const scale = pw.vec3("transform", "scale");

const LASTS: Record<number, number> = {
  [EGG]: RULES.eggLasts, [ROCKET]: RULES.rocketLasts, [MUD]: RULES.mudLasts, [BALE]: RULES.baleLasts, [ICE]: RULES.iceLasts,
  [HONK]: RULES.honkLasts, [TOMATO]: RULES.tomatoLasts, [PIE]: RULES.pieLasts, [NEST]: RULES.nestLasts,
};
/** What can touch a kart: how big each is, and how far over its foot its middle is, in metres. A bale is too tall to hop. */
const TOUCHES: Record<number, { size: number; up: number }> = {
  [EGG]: { size: 0.28, up: 0 }, [ROCKET]: { size: ROCKET_SIZE, up: 0 }, [BALE]: { size: 0.45, up: 0.4 },
  [TOMATO]: { size: 0.3, up: 0 }, [NEST]: { size: 0.6, up: 0 },
};
/** What a Honk leaves where it is: the slicks, which are part of the road, and other Honks. */
const STAYS = [MUD, ICE, HONK];

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The ring a Honk sends out, over the kart that honked, as wide as the Honk has reached. */
function ring(o: PwObject, age: number) {
  const kart = field.karts.find((k) => k.number > 0 && k.number === o.get(l.by));
  if (kart === undefined) return;
  const wide = honkOf(kart.racer).reach * Math.min(1, 0.2 + (0.8 * age) / RULES.honkLasts);
  o.set(position, [kart.at[0], kart.at[1] + 0.3, kart.at[2]]);
  o.set(scale, [wide, wide, wide]);
}

/** One loose item over one tick; false once it is gone. */
function step(o: PwObject, kind: number, dt: number, physics: PwPhysics): boolean {
  const age = o.get(l.age);
  if (age >= (LASTS[kind] ?? 0)) return false;
  const from = o.get(position);
  // Whose it is, by where it was let go of: a kart says where that is, as no object can be passed between systems.
  if (age === 0) o.set(l.by, field.karts.find((k) => k.own !== null && k.own.every((v, c) => v === from[c]))?.number ?? 0);
  const by = o.get(l.by);
  o.set(l.age, age + dt);
  if (o.get(l.knocked) > 0) return tumble(o, dt);
  if (kind === HONK) ring(o, age);
  if (!STAYS.includes(kind)) {
    const honker = field.karts.find((k) => k.honks && k.number !== by && distance(k.at, from) <= honkOf(k.racer).reach);
    if (honker !== undefined) {
      knock(o, awayFrom(honker.at, from, honker.forward));
      return true;
    }
  }

  let flight: Flight | null = null;
  if (kind === ROCKET && !flyRocket(o, age, dt, physics)) return false;
  if (fliesCourse(kind)) {
    flight = flyCourse(o, kind, dt, physics);
    if (flight === null) return false;
  }
  // A nest comes down on the leader: a hay bale takes it, and is all that does.
  if (flight !== null && flight.strikes >= 0) return hitKart(flight.strikes, from, true) !== TAKEN;
  // Hornets are heard coming.
  if (kind === NEST && Math.floor(age * 2) !== Math.floor((age - dt) * 2)) o.play(pw.sound("Hornets"));
  const touch = TOUCHES[kind];
  if (touch === undefined || flight?.over === true) return true;

  const to = o.get(position), at = [to[0], to[1] + touch.up, to[2]];
  const meets = (k: FieldKart) => touches(at, touch.size, k, [0, 1, 2].map((c) => to[c] - from[c] - k.velocity[c] * dt));
  const owner = by > 0 ? field.karts.findIndex((k) => k.number === by) : -1;
  if (owner >= 0 && o.get(l.apart) === 0 && !meets(field.karts[owner])) o.set(l.apart, 1);
  // A nest never turns on the one who sent it, nor strikes the leader on its way in: it hangs over them first.
  const spares = (i: number) => (i === owner && (kind === NEST || o.get(l.apart) === 0)) || (kind === NEST && field.karts[i].number === o.get(l.chases));
  const hit = nearest(at, field.karts, (k, i) => k.on && !k.safe && !spares(i) && meets(k));
  if (hit < 0) return true;
  const became = hitKart(hit, from, kind === NEST);
  // A nest goes on through whoever is in its way; the rest are spent.
  return became === MISSED || (kind === NEST && became !== TAKEN);
}

pw.registerSystem("loose items", { includeComponents: ["loose_item"] }, ({ objects, physics }) => {
  field.loose = 0;
  for (const o of objects) {
    // Before a race is on, what lies about is the last one's.
    if (field.stage < RACE || !step(o, o.get(l.kind), objects.dt, physics)) o.despawn();
    else field.loose += 1;
  }
});
