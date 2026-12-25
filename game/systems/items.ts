// Items in a race on the county's roads (Design, "Items"): what each kart holds, draws, uses and is hit by. A sack
// gives a kart an item drawn by how far it is behind the leader, after a short reel; the item button uses it, or
// holds an egg or a carrot behind the kart to take one hit; a hit spins the kart round, and nothing hits it again
// for a moment. Players and rivals go by the same rules: a rival only presses the button itself.
//
// Everything here is the game's own state, stepped alike on every machine and settled by the host, the draw too:
// `Math.random` is the run's shared stream.
//
// Runs in `act`, after the drivers ask and the sacks and the loose items have said what became of them
// (systems/items_field.ts), and before the kart drives.
import { CARROT, EGG, MUD, ROCKET, RULES, drawn } from "../data/items";
import { dev } from "./state";
import { clearAhead, pressed, rivalAsks } from "./item_rules";
import { field, isKart } from "./items_field";

const fieldsOf = (component, names) => Object.fromEntries(names.map((n) => [n, component.property(n)]));
const k = fieldsOf(pw.component("kart"), ["finished", "racer", "boost", "topSpeed", "penalty", "driftDir"]);
const i = fieldsOf(pw.component("kart_items"), ["item", "reel", "had", "wait", "held", "row", "spun", "spinYaw", "safe", "hits", "used", "ask", "back"]);
const trail = pw.object("kart_items", "trail");
const letGo = pw.object("kart_items", "letGo");
const wanted = pw.field("rival", "wanted");
const pace = pw.field("rival", "pace");

/** Where a thing is let go of and held, in metres from the kart's middle along its nose: clear of the kart that lets it go. */
const AHEAD = 1.9;
const BEHIND = 1.6;
const MUD_BEHIND = 3.2;
/** How high over the road a rocket starts, and a wall in the way of any of them is looked for, in metres: where rockets run. */
const OVER = 0.4;
/** The most a rival waits before it uses what it got, and the least, in seconds. */
const PATIENCE = [0.5, 3];

const BLUEPRINTS = { [EGG]: "Item: egg", [ROCKET]: "Item: corn-cob rocket", [MUD]: "Item: mud slick" };
const TRAILED = { [EGG]: "Held egg", [CARROT]: "Held carrot" };
const headingOf = (nose) => Math.atan2(-nose[0], -nose[2]);

/** How far kart `me` is behind the leader of its race, in metres. */
export const behindLeader = (karts, me) => Math.max(0, ...karts.filter((o) => o.course === me.course).map((o) => o.along - me.along));

/** The karts about `me`, as a rival sees them: [metres ahead, metres to the right]. */
function about(me) {
  const out = [];
  for (const o of field.karts) {
    if (o === me || !o.on || o.course !== me.course) continue;
    const d = [0, 1, 2].map((c) => o.at[c] - me.at[c]);
    if (Math.abs(d[1]) < 4) out.push([0, 1].map((way) => { const a = way ? me.right : me.forward; return d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; }));
  }
  return out;
}

/** Lets go of `item`: a carrot is eaten, the rest are put in the world. */
function use(kart, me, item, back, physics) {
  kart.play(pw.sound(`Item: ${["egg", "rocket", "carrot", "mud"][item - 1]}`));
  if (item === CARROT) {
    kart.set(k.boost, Math.max(kart.get(k.boost), RULES.carrot));
    return;
  }
  const heading = headingOf(me.forward) + (item === ROCKET && back ? Math.PI : 0);
  let reach = item === ROCKET ? (back ? -BEHIND : AHEAD) : item === MUD ? -MUD_BEHIND : -BEHIND;
  // Not through a wall the kart stands against, looked for above the road: a line along the ground runs under one.
  const way = Math.sign(reach);
  const from = me.at.map((v, c) => v + me.up[c] * OVER);
  const wall = physics.ray(from, me.forward.map((v) => v * way), Math.abs(reach) + 0.3, { exclude: kart });
  if (wall !== null && Math.abs(wall.normal[1]) < 0.6 && !isKart(wall.object)) reach = way * Math.max(0, Math.hypot(...[0, 1, 2].map((c) => wall.point[c] - from[c])) - 0.3);
  // The kart goes on for a tick before the thing lands in the world.
  const at = [0, 1, 2].map((c) => from[c] + me.forward[c] * reach + (item === ROCKET ? me.velocity[c] / 60 : 0));
  const ground = physics.ray([at[0], at[1] + 0.6, at[2]], [0, -1, 0], 6, { exclude: kart });
  const y = item === ROCKET ? at[1] : ground !== null ? ground.point[1] : at[1];
  const thing = pw.spawn(pw.blueprint(BLUEPRINTS[item]), { position: { x: at[0], y, z: at[2] }, rotation: pw.axisAngle([0, 1, 0], heading) });
  if (item !== MUD) kart.set(letGo, thing);
}

/** What is held behind the kart, put there or taken away. */
function hold(kart, item) {
  const now = kart.get(trail);
  const there = now !== null && now.exists;
  if (item > 0 && !there) kart.set(trail, pw.spawn(pw.blueprint(TRAILED[item]), { parent: kart, position: { x: 0, y: 0, z: BEHIND } }));
  else if (item === 0 && there) {
    now.despawn();
    kart.set(trail, null);
  }
}

pw.registerSystem("items", { includeComponents: ["kart", "kart_items", "rigid_body"] }, ({ objects, physics }) => {
  const dt = objects.dt;
  let index = -1;
  for (const kart of objects) {
    const me = field.karts[++index];
    if (!me.on) {
      // Out of the race, or done with it: nothing in the slot.
      for (const name of ["item", "reel", "had", "held", "row", "safe", "ask", "back"]) if (kart.get(i[name]) !== 0) kart.set(i[name], 0);
      if (kart.get(letGo) !== null) kart.set(letGo, null);
      // One that crosses the finish in a spin finishes that too, and drives on the way it was going.
      const left = me.course > 0 && kart.get(k.finished) > 0 ? Math.max(0, kart.get(i.spun) - dt) : 0;
      if (kart.get(i.spun) !== left) kart.set(i.spun, left);
      // A new race counts from nothing; the results still show this one's.
      if (me.course === 0 || kart.get(k.finished) === 0) for (const name of ["hits", "used"]) if (kart.get(i[name]) !== 0) kart.set(i[name], 0);
      hold(kart, 0);
      continue;
    }

    if (field.apart.has(index)) kart.set(letGo, null);
    kart.set(i.row, field.rows[index] ?? 0);
    let item = kart.get(i.item);
    let reel = Math.max(0, kart.get(i.reel) - dt);
    if (field.taken.has(index)) {
      kart.play(pw.sound("Feed sack taken"));
      if (item === 0) {
        item = drawn(behindLeader(field.karts, me), Math.random());
        reel = RULES.reel;
        kart.set(i.had, 0);
        kart.set(i.wait, PATIENCE[0] + Math.random() * (PATIENCE[1] - PATIENCE[0]));
      }
    }

    // Hit, and nothing has hit it lately. Its spin starts from the way it faces, and it keeps what is in its slot.
    let spun = Math.max(0, kart.get(i.spun) - dt);
    let safe = Math.max(0, kart.get(i.safe) - dt);
    if (field.hit.has(index)) {
      spun = RULES.spin;
      safe = RULES.spin + RULES.safe;
      kart.set(i.spinYaw, headingOf(me.forward));
      kart.set(i.hits, kart.get(i.hits) + 1);
      kart.play(pw.sound(`Hit: ${kart.get(k.racer)}`));
    }
    let held = kart.get(i.held);
    // The dev menu's item, there at once.
    if (me.human > 0 && dev.items.has(me.human)) {
      item = dev.items.get(me.human);
      reel = 0;
    }
    if (field.blocked.has(index)) {
      item = 0;
      held = -1;
      kart.play(pw.sound("Item blocked"));
    }

    const ready = reel === 0 && spun === 0 && kart.get(k.penalty) === 0 ? item : 0;
    if (me.human === 0) {
      const asks = ready === 0 ? { ask: false, back: false }
        : rivalAsks({ item: ready, had: kart.get(i.had), held, wait: kart.get(i.wait), others: about(me), place: me.place, fast: clearAhead({ wanted: kart.get(wanted), topSpeed: kart.get(k.topSpeed), pace: kart.get(pace), drifting: kart.get(k.driftDir) !== 0 }) });
      kart.set(i.ask, asks.ask ? 1 : 0);
      if (asks.ask) kart.set(i.back, asks.back ? 1 : 0);
    }
    const p = pressed({ item: ready, ask: kart.get(i.ask) === 1, held }, dt);
    if (p.uses) {
      use(kart, me, ready, kart.get(i.back) === 1, physics);
      kart.set(i.used, kart.get(i.used) + 1);
      item = 0;
    }
    hold(kart, p.trails ? ready : 0);
    kart.set(i.item, item);
    kart.set(i.reel, reel);
    kart.set(i.held, p.held);
    kart.set(i.had, ready > 0 ? kart.get(i.had) + dt : 0);
    kart.set(i.spun, spun);
    kart.set(i.safe, safe);
  }
});
