// Karts and the testing tools: a kart whose player has the dev menu open, or is flying their free
// camera, waits (no throttle, no steering); a kart sent somewhere — by the dev menu, or by the save
// on arrival (systems/save.ts) — is put there, facing the way it should, at rest; and a blueprint
// picked on the dev menu's Spawn page is placed on the ground in front of that player's kart.
//
// Runs in `act`, after the drivers ask and before the kart turns the asks into driving.
import { dev } from "./state";

const K = pw.component("kart");
const ask = Object.fromEntries(["steerAsk", "gasAsk", "brakeAsk", "driftAsk", "respawnAsk"].map((n) => [n, K.property(n)]));
const itemAsk = pw.field("kart_items", "ask");
const itemHeld = pw.field("kart_items", "held");
const spun = pw.field("kart_items", "spun");
const human = K.property("human");
const speed = K.property("speed");
const reset = ["boost", "driftDir", "charge", "held", "penalty", "rolledFor"].map((n) => K.property(n));
const player = pw.field("controls", "player");
const inMenu = pw.field("kart", "inMenu");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

/** How high above the ground a sent kart is dropped, so its wheels settle onto it, if the order doesn't say (`lift`). */
const LIFT = 0.6;
/** How far in front of the kart a spawned blueprint stands, in metres. */
const AHEAD = 7;

pw.registerSystem("dev hold", { includeComponents: ["kart", "controls", "rigid_body"] }, ({ objects, physics }) => {
  // Where each seat's kart is now, for a player arriving beside another.
  const at = new Map();
  for (const kart of objects) {
    at.set(kart.get(player), kart.get(position));
    const nose = pw.rotateVector([0, 0, -1], kart.get(rotation));
    dev.kartAt.set(kart.get(player), { at: kart.get(position), heading: Math.atan2(-nose[0], -nose[2]) });
  }

  // The Spawn page: on the ground a few metres ahead of the kart (a blueprint stands where it is placed,
  // turned as it was saved).
  for (const s of dev.spawns) {
    const kart = dev.kartAt.get(s.seat);
    if (kart === undefined) continue;
    const ahead = [kart.at[0] - Math.sin(kart.heading) * AHEAD, kart.at[2] - Math.cos(kart.heading) * AHEAD];
    const hit = physics.ray([ahead[0], kart.at[1] + 5, ahead[1]], [0, -1, 0], 20);
    const y = hit !== null ? hit.point[1] : kart.at[1];
    pw.spawn(pw.blueprint(s.name), { position: { x: ahead[0], y, z: ahead[1] } });
  }

  for (const kart of objects) {
    const seat = kart.get(player);
    if (seat === 0) continue;
    kart.set(inMenu, dev.inMenu.has(seat) ? 1 : 0);
    if (dev.holding.has(seat) && kart.get(human) === seat) {
      kart.set(ask.steerAsk, 0);
      kart.set(ask.gasAsk, 0);
      // Brake to a stop, then let go: held on, the brake would start reversing.
      kart.set(ask.brakeAsk, kart.get(speed) > 0.3 ? 1 : 0);
      kart.set(ask.driftAsk, 0);
      kart.set(ask.respawnAsk, 0);
    }
    const send = dev.sends.get(seat);
    if (send === undefined) continue;
    let to = send.to;
    let heading = send.heading ?? 0;
    if (send.beside !== undefined) {
      // Beside another player's kart, facing the same way: `offset` metres to its right and behind it
      // (four to the right if not given).
      const there = at.get(send.beside);
      if (there === undefined) continue;
      const other = [...objects].find((o) => o.get(player) === send.beside);
      const q = other === undefined ? [0, 0, 0, 1] : other.get(rotation);
      const right = pw.rotateVector([1, 0, 0], q);
      const back = pw.rotateVector([0, 0, 1], q);
      const [r, b] = send.offset ?? [4, 0];
      to = [there[0] + right[0] * r + back[0] * b, there[1], there[2] + right[2] * r + back[2] * b];
      const nose = pw.rotateVector([0, 0, -1], q);
      heading = Math.atan2(-nose[0], -nose[2]);
    }
    // Onto whatever is under the spot (a free camera's spot is usually in the air).
    const hit = physics.ray([to[0], to[1] + (send.drop ? 0 : 2), to[2]], [0, -1, 0], send.drop ? 500 : 10, { exclude: kart });
    const y = hit !== null ? hit.point[1] : to[1];
    kart.rigidBody.teleport([to[0], y + (send.lift ?? LIFT), to[2]]);
    kart.rigidBody.velocity = [0, 0, 0];
    kart.rigidBody.angularVelocity = [0, 0, 0];
    kart.set(rotation, pw.axisAngle([0, 1, 0], heading));
    for (const r of reset) kart.set(r, 0);
  }
});

// The same for what a kart holds, apart: a kart in a scene of its own may hold no items.
pw.registerSystem("dev hold: items", { includeComponents: ["kart", "kart_items", "controls"] }, ({ objects }) => {
  for (const kart of objects) {
    const seat = kart.get(player);
    if (seat === 0) continue;
    // An item held behind the kart stays there, and nothing is used.
    if (dev.holding.has(seat) && kart.get(human) === seat) kart.set(itemAsk, kart.get(itemHeld) > 0 ? 1 : 0);
    // Sent somewhere in the middle of a hit's spin, it is done spinning.
    if (dev.sends.has(seat)) kart.set(spun, 0);
  }
});
