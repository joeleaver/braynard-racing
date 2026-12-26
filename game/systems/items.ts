// Items in a race on the county's roads (Design, "Items"): what each kart holds, draws, uses and is hit by. A sack
// gives a kart an item drawn by how far it is behind the leader, after a short reel; the item button uses it, or
// holds an egg, a carrot or a hay bale behind the kart to take one hit; a carton, a bunch or a crate has three, used
// one at a time, and what is left of it trails behind; a Honk pushes the karts about it away; a hit spins the kart
// round (systems/being_hit.ts), and nothing hits it again for a moment. Players and rivals go by the same rules: a rival only presses the button itself.
//
// Everything here is the game's own state, stepped alike on every machine and settled by the host, the draw too:
// `Math.random` is the run's shared stream.
//
// Runs in `act`, after the drivers ask and the sacks and the loose items have said what became of them
// (systems/items_field.ts), and before the kart drives.
import { BALE, CARROT, EGG, GOOSE, HONK, ICE, MUD, NEST, PIE, ROCKET, RULES, TOMATO, countOf, drawn, itemAt, oneOf } from "../data/items";
import { dev } from "./state";
import { clearAhead, pressed, rivalAsks } from "./item_rules";
import { awayFrom, honkOf } from "./chase_rules";
import { spinOut } from "./being_hit";
import { put } from "./put";
import { field, isKart } from "./items_field";
import type { Chaser, FieldKart } from "../data/shapes";

const fieldsOf = (component: PwComponent, names: string[]): Record<string, PwField> => Object.fromEntries(names.map((n) => [n, component.property(n)]));
const k = fieldsOf(pw.component("kart"), ["finished", "boost", "topSpeed", "penalty", "driftDir"]);
const i = fieldsOf(pw.component("kart_items"), ["item", "left", "reel", "had", "wait", "held", "trailKind", "trailCount", "row", "spun", "safe", "honk", "splat", "after", "chaser", "chaserIn", "chaserYaw", "hits", "used", "ask", "back"]);
const trail = pw.object("kart_items", "trail");
const letGo = pw.object("kart_items", "letGo");
const wanted = pw.field("rival", "wanted");
const pace = pw.field("rival", "pace");

/** Where a thing is let go of and held, in metres from the kart's middle along its nose: clear of the kart that lets it go. */
const AHEAD = 1.9;
const BEHIND = 1.6;
const SLICK_BEHIND = 3.2;
/** A bale is held further back, and put down there. */
const BALE_BEHIND = 1.9;
/** How high over the road a rocket starts, and a wall in the way of any of them is looked for, in metres: where rockets run. */
const OVER = 0.4;
/** The most a rival waits before it uses what it got, and the least, in seconds. */
const PATIENCE = [0.5, 3];
const patience = () => PATIENCE[0] + Math.random() * (PATIENCE[1] - PATIENCE[0]);

const BLUEPRINTS: Record<number, string> = {
  [EGG]: "Item: egg", [ROCKET]: "Item: corn-cob rocket", [MUD]: "Item: mud slick", [BALE]: "Item: hay bale", [ICE]: "Item: ice slick",
  [HONK]: "Item: honk", [TOMATO]: "Item: rotten tomato", [PIE]: "Item: mud pie", [NEST]: "Item: hornet nest",
};
/** What trails behind a kart: one of an item, two and three. */
const TRAILED: Record<number, string[]> = {
  [EGG]: ["Held egg", "Held 2 eggs", "Held 3 eggs"], [CARROT]: ["Held carrot", "Held 2 carrots", "Held 3 carrots"],
  [TOMATO]: ["Held tomato", "Held 2 tomatoes", "Held 3 tomatoes"], [BALE]: ["Held hay bale"],
};
/** What is thrown ahead, or behind with the stick held back; the rest are put down behind. */
const THROWN = [ROCKET, TOMATO, PIE, NEST];
const headingOf = (nose: readonly number[]) => Math.atan2(-nose[0], -nose[2]);

/** How far kart `me` is behind the leader of its race, in metres. */
export const behindLeader = (karts: readonly FieldKart[], me: FieldKart) => Math.max(0, ...karts.filter((o) => o.course === me.course).map((o) => o.along - me.along));

/** The karts about `me`, as a rival sees them: [metres ahead, metres to the right]. */
function about(me: FieldKart): number[][] {
  const out: number[][] = [];
  for (const o of field.karts) {
    if (o === me || !o.on || o.course !== me.course) continue;
    const d = [0, 1, 2].map((c) => o.at[c] - me.at[c]);
    if (Math.abs(d[1]) < 4) out.push([0, 1].map((way) => { const a = way ? me.right : me.forward; return d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; }));
  }
  return out;
}

/** Lets go of one `item`: a carrot is eaten, the rest are put in the world. */
function use(kart: PwObject, me: FieldKart, item: number, back: boolean, physics: PwPhysics) {
  kart.play(pw.sound(item === HONK && me.racer === GOOSE ? "Item: honk, The Major" : `Item: ${itemAt(item).id}`));
  if (item === CARROT) {
    kart.set(k.boost, Math.max(kart.get(k.boost), RULES.carrot));
    return;
  }
  if (item === HONK) {
    // The ring goes with the kart (systems/loose_items.ts); what it does to things and karts about starts next tick.
    kart.set(i.honk, RULES.honkLasts);
    kart.set(letGo, pw.spawn(pw.blueprint(BLUEPRINTS[HONK]), { position: { x: me.at[0], y: me.at[1], z: me.at[2] } }));
    return;
  }
  const thrown = THROWN.includes(item);
  // A nest finds its own way to the leader, whichever way it is let go.
  const backwards = thrown && back && item !== NEST;
  const heading = headingOf(me.forward) + (backwards ? Math.PI : 0);
  let reach = thrown ? (backwards ? -BEHIND : AHEAD) : item === MUD || item === ICE ? -SLICK_BEHIND : item === BALE ? -BALE_BEHIND : -BEHIND;
  // Not through a wall the kart stands against, looked for above the road: a line along the ground runs under one.
  const way = Math.sign(reach);
  const from = me.at.map((v, c) => v + me.up[c] * OVER);
  const wall = physics.ray(from, me.forward.map((v) => v * way), Math.abs(reach) + 0.3, { exclude: kart });
  if (wall !== null && Math.abs(wall.normal[1]) < 0.6 && !isKart(wall.object)) reach = way * Math.max(0, Math.hypot(...[0, 1, 2].map((c) => wall.point[c] - from[c])) - 0.3);
  // The kart goes on for a tick before the thing lands in the world.
  const at = [0, 1, 2].map((c) => from[c] + me.forward[c] * reach + (thrown ? me.velocity[c] / 60 : 0));
  const ground = physics.ray([at[0], at[1] + 0.6, at[2]], [0, -1, 0], 6, { exclude: kart });
  const y = thrown ? at[1] : ground !== null ? ground.point[1] : at[1];
  const thing = pw.spawn(pw.blueprint(BLUEPRINTS[item]), { position: { x: at[0], y, z: at[2] }, rotation: pw.axisAngle([0, 1, 0], heading) });
  kart.set(letGo, thing);
}

/** What trails behind the kart: `count` of `item`, put there or taken away; 0 for nothing. */
function hold(kart: PwObject, item: number, count = 1) {
  const now = kart.get(trail);
  const there = now !== null && now.exists;
  if (item > 0 ? there && kart.get(i.trailKind) === item && kart.get(i.trailCount) === count : !there) return;
  if (there) now.despawn();
  kart.set(trail, item === 0 ? null : pw.spawn(pw.blueprint(TRAILED[item][count - 1]), { parent: kart, position: { x: 0, y: 0, z: item === BALE ? BALE_BEHIND : BEHIND } }));
  kart.set(i.trailKind, item);
  kart.set(i.trailCount, item === 0 ? 0 : count);
}

/** A clock on the kart's card, `dt` nearer to nothing left. */
function runDown(kart: PwObject, clock: PwField, dt: number) {
  const left = kart.get(clock);
  if (left > 0) kart.set(clock, Math.max(0, left - dt));
}

/** The push the Honks of the karts about give this one, as they start: how much it adds to its velocity. */
function pushed(me: FieldKart): number[] {
  const push = [0, 0, 0];
  for (const o of field.karts) {
    if (o === me || !o.honked || !o.on || o.course !== me.course) continue;
    const { reach, push: hard } = honkOf(o.racer);
    if (Math.hypot(...[0, 1, 2].map((c) => me.at[c] - o.at[c])) > reach) continue;
    const way = awayFrom(o.at, me.at, o.right);
    for (const c of [0, 2]) push[c] += way[c] * hard;
  }
  return push;
}

/** What is after the kart, for its driver's eyes and ears: shown once it is nearly here, with a beep twice a second. */
function warn(kart: PwObject, me: FieldKart, chaser: Chaser | undefined) {
  const near = chaser !== undefined && chaser.in < RULES.warned;
  const was = kart.get(i.chaser) > 0 ? kart.get(i.chaserIn) : Infinity;
  const now = near ? chaser.in : 0;
  if (near && me.human > 0 && Math.ceil(now * 2) < Math.ceil(was * 2)) kart.play(pw.sound("Chased"));
  if (kart.get(i.chaser) !== (near ? chaser.kind : 0)) kart.set(i.chaser, near ? chaser.kind : 0);
  if (kart.get(i.chaserIn) !== now) kart.set(i.chaserIn, now);
  if (near) kart.set(i.chaserYaw, headingOf(me.forward));
}

pw.registerSystem("items", { includeComponents: ["kart", "kart_items", "rigid_body"] }, ({ objects, physics }) => {
  const dt = objects.dt;
  let index = -1;
  for (const kart of objects) {
    const me = field.karts[++index];
    if (!me.on) {
      // Out of the race, or done with it: nothing in the slot.
      for (const name of ["item", "left", "reel", "had", "held", "row", "safe", "honk", "splat", "after", "chaser", "chaserIn", "chaserYaw", "ask", "back"]) if (kart.get(i[name]) !== 0) kart.set(i[name], 0);
      if (kart.get(letGo) !== null) kart.set(letGo, null);
      // One that crosses the finish in a spin finishes that too, and drives on the way it was going.
      const left = me.course > 0 && kart.get(k.finished) > 0 ? Math.max(0, kart.get(i.spun) - dt) : 0;
      if (kart.get(i.spun) !== left) kart.set(i.spun, left);
      // A new race counts from nothing; the results still show this one's.
      if (me.course === 0 || kart.get(k.finished) === 0) for (const name of ["hits", "used"]) if (kart.get(i[name]) !== 0) kart.set(i[name], 0);
      hold(kart, 0);
      continue;
    }

    if (kart.get(letGo) !== null) kart.set(letGo, null);
    put(kart, i.row, field.rows[index] ?? 0);
    let item = kart.get(i.item);
    let left = kart.get(i.left);
    let reel = Math.max(0, kart.get(i.reel) - dt);
    if (field.taken.has(index)) {
      kart.play(pw.sound("Feed sack taken"));
      if (item === 0) {
        item = drawn(behindLeader(field.karts, me), Math.random());
        left = countOf(item);
        reel = RULES.reel;
        kart.set(i.had, 0);
        kart.set(i.wait, patience());
      }
    }

    // Hit, and nothing has hit it lately. Its spin starts from the way it faces, and it keeps what is in its slot.
    runDown(kart, i.spun, dt);
    runDown(kart, i.safe, dt);
    if (field.hit.has(index)) spinOut(kart, headingOf(me.forward));
    // A Honk beside it isn't a hit: it is shoved, and drives on.
    const push = pushed(me);
    // From how it goes by now, which a cow may have changed this tick (systems/hazards.ts).
    if (push.some((v) => v !== 0)) kart.rigidBody.velocity = kart.rigidBody.velocity.map((v, c) => v + push[c]);
    runDown(kart, i.honk, dt);
    if (field.splatted.has(index)) {
      if (kart.get(i.splat) < RULES.splat - 1) kart.play(pw.sound("Splat"));
      kart.set(i.splat, RULES.splat);
    } else runDown(kart, i.splat, dt);
    const chaser = field.chasers.get(index);
    put(kart, i.after, chaser?.kind ?? 0);
    warn(kart, me, chaser);
    let held = kart.get(i.held);
    // The dev menu's item, there at once.
    const given = me.human > 0 ? dev.items.get(me.human) : undefined;
    if (given !== undefined) {
      item = given;
      left = countOf(item);
      reel = 0;
    }
    if (field.blocked.has(index)) {
      left -= 1;
      if (left <= 0) item = 0;
      held = -1;
      kart.play(pw.sound("Item blocked"));
    }

    const ready = reel === 0 && kart.get(i.spun) === 0 && kart.get(k.penalty) === 0 ? item : 0;
    if (me.human === 0) {
      const asks = ready === 0 ? { ask: false, back: false }
        : rivalAsks({ item: ready, had: kart.get(i.had), held, wait: kart.get(i.wait), others: about(me), place: me.place, chased: chaser ?? null, fast: clearAhead({ wanted: kart.get(wanted), topSpeed: kart.get(k.topSpeed), pace: kart.get(pace), drifting: kart.get(k.driftDir) !== 0 }) });
      put(kart, i.ask, asks.ask ? 1 : 0);
      if (asks.ask) kart.set(i.back, asks.back ? 1 : 0);
    }
    const p = pressed({ item: ready, ask: kart.get(i.ask) === 1, held }, dt);
    let had = ready > 0 ? kart.get(i.had) + dt : 0;
    if (p.uses) {
      use(kart, me, oneOf(ready), kart.get(i.back) === 1, physics);
      kart.set(i.used, kart.get(i.used) + 1);
      left -= 1;
      if (left <= 0) item = 0;
      // A rival thinks again before the next of them.
      had = 0;
      kart.set(i.wait, patience());
    }
    // One is trailed while the button is held; what is left of several trails by itself.
    const several = ready > 0 && item > 0 && countOf(item) > 1;
    if (several) hold(kart, oneOf(item), left);
    else hold(kart, p.trails ? ready : 0);
    put(kart, i.item, item);
    put(kart, i.left, item > 0 ? left : 0);
    put(kart, i.reel, reel);
    put(kart, i.held, p.held);
    put(kart, i.had, had);
  }
});
