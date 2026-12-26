// Driving a kart: its driver's asks (systems/driver.ts for a player, systems/rivals.ts for the AI) turn
// into the Vehicle's engine force, brake and steer, and the arcade
// layer goes on top — a drift (hop in, the wheels turned into the corner, the tail swung out, sparks
// building through three tiers) and the mini-turbo when it is let go. The grip itself is the tyres'
// (systems/tyres.ts lowers the rear tyres' sideways grip while drifting), so the slide is physics.
//
// Runs in `act`, before physics, reading the world the last step left.

import { RACING, ROAM } from "./state";
import { RULES } from "../data/items";
import { spinFrom } from "./item_rules";
import { axesOf } from "./axes";

const K = pw.component("kart");
const R = Object.fromEntries(
  ["laps", "engineForce", "topSpeed", "reverseForce", "brakeForce", "steerSlow", "steerFast", "grassSpeed", "padBoost", "hop",
    "driftMinSpeed", "driftSteer", "driftRange", "driftTurn", "driftTurnRange", "driftAngle", "driftHold", "driftCarve", "driftSwing", "driftSwingMost", "driftSwingHeld", "driftKeep", "driftDrive",
    "tierBlue", "tierOrange", "tierPurple", "boostForce", "boostSpeed", "boostBlue", "boostOrange", "boostPurple",
    "stability", "wheelbase", "turnGrip", "airLevel", "airDamp", "groundLevel", "groundDamp",
    "driftDir", "charge", "tier", "boost", "held", "airborne", "speed", "steerAsk", "gasAsk", "brakeAsk", "driftAsk", "clock", "startDelay", "phase", "parked"].map((n) => [n, K.property(n)]),
);
const spun = pw.field("kart_items", "spun");
const spinYaw = pw.field("kart_items", "spinYaw");
/** The fastest a spin turns a kart, in radians a second. */
const SPIN_MOST = 16;
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

/** Which spark tier a drift of `charge` seconds has reached, given the seconds to each: 0 none, 1 blue, 2 orange, 3 purple. */
export function tierOf(charge: number, blue: number, orange: number, purple: number): number {
  return charge >= purple ? 3 : charge >= orange ? 2 : charge >= blue ? 1 : 0;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Whether a kart sits on its brakes whatever its driver asks: parked, in the lobby and the results, and until the lights go green. */
export function waits(kart: PwObject): boolean {
  const phase = kart.get(R.phase);
  return kart.get(R.parked) === 1 || (phase !== ROAM && (phase !== RACING || kart.get(R.clock) < kart.get(R.startDelay)));
}

pw.registerSystem("kart", { includeComponents: ["kart", "vehicle", "rigid_body"] }, ({ objects, physics }) => {
  const dt = objects.dt;
  for (const kart of objects) {
    // Until the lights go green, and in the lobby and the results, every kart sits on its brakes,
    // whatever its driver asks.
    const waiting = waits(kart);
    // Hit by an item, it goes round once with nobody at the wheel (systems/items.ts).
    const spin = kart.get(spun);
    const out = spin > 0;
    const sx = waiting || out ? 0 : kart.get(R.steerAsk);
    const throttle = waiting || out ? 0 : kart.get(R.gasAsk);
    const braking = waiting ? 1 : out ? 0 : kart.get(R.brakeAsk);
    const holding = !waiting && !out && kart.get(R.driftAsk) > 0;
    // What it carries over from the last tick. Most of it seldom changes, and is written only when it does.
    const wasHeld = kart.get(R.held), wasAirborne = kart.get(R.airborne), wasBoost = kart.get(R.boost), wasDir = kart.get(R.driftDir), wasCharge = kart.get(R.charge);

    const { forward, up, right } = axesOf(kart.get(rotation));
    const body = kart.rigidBody;
    const v = body.velocity;
    const speed = dot(v, forward);

    // What it stands on, straight down from its middle.
    const at = kart.get(position);
    const ground = physics.ray([at[0], at[1] + 0.5, at[2]], [-up[0], -up[1], -up[2]], 1.2, { exclude: kart });
    const onGround = ground !== null;
    const airborne = onGround ? 0 : wasAirborne + dt;
    const grass = ground !== null && ground.surface === "grass";

    // The engine runs out of push toward top speed (lower on grass, higher in a boost). A boost pad
    // (a face whose surface is `boost`) tops the boost up; how mud, sand and ice grip and drag is the
    // ground's own, in physics.
    let boost = Math.max(0, wasBoost - dt);
    // Braking ends a boost: a driver who comes out of a drift too hot and brakes loses the mini-turbo,
    // not the corner, so a clumsy drift costs little.
    if ((braking > 0.5 && !waiting) || out) boost = 0;
    if (ground !== null && ground.surface === "boost") boost = Math.max(boost, kart.get(R.padBoost));
    const top = kart.get(R.topSpeed) * (grass ? kart.get(R.grassSpeed) : 1) + (boost > 0 ? kart.get(R.boostSpeed) : 0);
    let engine = 0;
    let brakeForce = 0;
    if (throttle > 0) engine = kart.get(R.engineForce) * throttle * clamp(1 - speed / top, -1, 1);
    if (waiting) brakeForce = kart.get(R.brakeForce);
    else if (braking > 0) {
      if (speed > 0.5) brakeForce = kart.get(R.brakeForce) * braking;
      else engine = -kart.get(R.reverseForce) * braking * clamp(1 + speed / 6, 0, 1);
    }

    // Steering: less of it the faster it goes, as a real kart needs.
    const fast = clamp(Math.abs(speed) / kart.get(R.topSpeed), 0, 1);
    let steer = -sx * (kart.get(R.steerSlow) + (kart.get(R.steerFast) - kart.get(R.steerSlow)) * fast);

    // The drift: held with a direction at speed, it hops in. Held, the wheels stay turned into the
    // corner (the stick only tightens or opens it), the tail is swung out, and sparks build. Let go,
    // and the tier reached is a mini-turbo.
    let dir = out ? 0 : wasDir;
    let charge = out ? 0 : wasCharge;
    const pressed = holding && wasHeld === 0;
    if (dir === 0 && pressed && onGround && speed > kart.get(R.driftMinSpeed) && Math.abs(sx) > 0.3) {
      dir = sx > 0 ? 1 : -1;
      charge = 0;
      body.applyImpulse([up[0] * kart.get(R.hop), up[1] * kart.get(R.hop), up[2] * kart.get(R.hop)]);
    }
    if (dir !== 0) {
      // A drift lasts over a bump or a small jump (it only charges on the ground), and ends after a second in the air.
      const stillDrifting = holding && speed > kart.get(R.driftMinSpeed) && airborne < 1;
      if (stillDrifting) {
        const tighten = clamp(sx * dir, -1, 1);
        // How far the nose is swung across the kart's path, into the drift (radians).
        const swung = Math.atan2(-dot(v, right), Math.max(Math.abs(speed), 0.1)) * dir;
        // Tightening turns the drift faster rather than swinging the tail further: a tail swung past its
        // angle scrubs speed and, held back by the turn below, makes the path wider, not tighter.
        // Opened, the tail comes in too, so the drift runs wide instead of swinging round.
        const target = ((kart.get(R.driftAngle) * Math.PI) / 180) * (0.85 + (tighten > 0 ? 0.15 : 0.45) * tighten);
        // The front wheels counter-steer for the driver: they follow the kart's path, turned into the
        // corner by the drift's steer, so the slide holds instead of spinning.
        steer = clamp(dir * swung - dir * (kart.get(R.driftSteer) + kart.get(R.driftRange) * tighten), -0.7, 0.7);
        if (onGround) {
          charge += dt * (1 + 0.5 * Math.max(0, tighten));
          // Turn at the drift's rate, and swing the tail out to the drift's angle and no further.
          const rate = -dir * (kart.get(R.driftTurn) + kart.get(R.driftTurnRange) * tighten);
          // The swing out is quick but capped, so the hop in doesn't snap the kart round and scrub its speed.
          // Once the drift is in, most of it lets go: on tarmac the tail rarely reaches its angle, and a swing
          // still pushing would turn the kart as hard opened as held straight, so a long bend couldn't be held.
          // (Swung past its angle, it is still pulled back at full strength.)
          const settle = swung > target ? 0 : clamp((charge - 0.3) / 0.3, 0, 1);
          const gain = kart.get(R.driftSwing) * (1 - settle * (1 - kart.get(R.driftSwingHeld)));
          const swing = clamp(gain * (target - swung), -kart.get(R.driftSwingMost), kart.get(R.driftSwingMost));
          const wanted = rate - dir * swing;
          const yaw = kart.get(R.driftHold) * (wanted - dot(body.angularVelocity, up));
          body.applyTorque([up[0] * yaw, up[1] * yaw, up[2] * yaw]);
          // And carve: a pull toward the inside of the turn, across the kart's path.
          const flat = Math.hypot(v[0], v[2]);
          if (flat > 1) {
            // The stick works mostly here: tightened, it pulls the path round harder; opened, it lets it run
            // wide. (Measured against the ground's own top speed, so a drift on grass carves as one on the road.)
            const pull = kart.get(R.driftCarve) * (0.4 + (tighten > 0 ? 1.8 : 0.5) * tighten) * clamp(speed / (kart.get(R.topSpeed) * (grass ? kart.get(R.grassSpeed) : 1)), 0, 1);
            // The inside of a right drift is to the right of the path: (−vz, vx) turned the drift's way.
            const ix = (dir * -v[2]) / flat;
            const iz = (dir * v[0]) / flat;
            body.applyForce([ix * pull, 0, iz * pull]);
            // And drive: the sliding tyres drag, and a drift that bled its speed away would never be worth
            // holding. Below its share of top speed, a push along the path makes that drag good.
            const keep = kart.get(R.driftKeep) * kart.get(R.topSpeed) * (grass ? kart.get(R.grassSpeed) : 1);
            const drive = kart.get(R.driftDrive) * clamp((keep - speed) / 2, 0, 1);
            if (drive > 0) body.applyForce([(v[0] / flat) * drive, 0, (v[2] / flat) * drive]);
          }
        }
      } else {
        const tier = tierOf(charge, kart.get(R.tierBlue), kart.get(R.tierOrange), kart.get(R.tierPurple));
        const lasts = [0, kart.get(R.boostBlue), kart.get(R.boostOrange), kart.get(R.boostPurple)][tier];
        if (tier > 0 && holding === false) boost = Math.max(boost, lasts);
        dir = 0;
        charge = 0;
      }
    }
    // Stability, when not drifting: the kart turns as fast as its steering asks and no faster, and the
    // engine eases while the tail is sliding. A slide that starts is caught rather than growing into a
    // spin — the difference between a kart that is fun at the limit and one that is mostly backwards.
    // (Turning left is positive about the kart's up, as the steer is.)
    if (dir === 0 && !out && onGround && Math.abs(speed) > 2) {
      const yawRate = dot(body.angularVelocity, up);
      // What the steering asks for, but no more than the tyres can hold: full lock at speed asks for
      // a turn several times beyond the grip, and a kart that tried would spin. Past the grip, it
      // runs a little wide instead.
      const geometric = (speed * Math.tan(steer)) / kart.get(R.wheelbase);
      const most = kart.get(R.turnGrip) / Math.max(Math.abs(speed), 1);
      const asked = Math.max(-most, Math.min(most, geometric));
      const excess = yawRate - asked;
      const slack = 0.25;
      if (Math.abs(excess) > slack) {
        const yaw = -kart.get(R.stability) * (excess - Math.sign(excess) * slack);
        body.applyTorque([up[0] * yaw, up[1] * yaw, up[2] * yaw]);
      }
      const slip = Math.abs(Math.atan2(dot(v, right), Math.abs(speed)));
      if (slip > 0.3) engine *= 0.5;
    }
    // On the road: a kart tipped more than a little off the surface under it — rearing up on its back
    // wheels, or onto two side wheels — is brought back flat on it and its tipping damped. The
    // suspension's own movement stays inside the slack, so this touches only a kart going over.
    if (onGround) {
      const n = ground.normal;
      // up × n: about which axis, and (its length, the sine) how far, the kart has tipped.
      const c = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
      const tipped = Math.hypot(c[0], c[1], c[2]);
      const slack = Math.sin((8 * Math.PI) / 180);
      if (tipped > slack) {
        const level = (kart.get(R.groundLevel) * (tipped - slack)) / tipped;
        const w = body.angularVelocity;
        const spin = dot(w, up);
        const damp = kart.get(R.groundDamp);
        body.applyTorque([0, 1, 2].map((i) => c[i] * level - (w[i] - up[i] * spin) * damp));
      }
    }
    // In the air: the kart is turned back toward upright and its tumble damped, keeping the way it
    // faces, so it lands on its wheels. Off the kicker, a kart launched nose-first used to backflip
    // and land on its roof or its tail.
    if (!onGround) {
      // About which axis, and how far, up is from the world's up: |up × Y| is the sine of the tilt.
      const axis = [-up[2], 0, up[0]];
      const w = body.angularVelocity;
      const level = kart.get(R.airLevel);
      const damp = kart.get(R.airDamp);
      body.applyTorque([axis[0] * level - w[0] * damp, 0, axis[2] * level - w[2] * damp]);
    }
    if (boost > 0 && onGround) {
      // Along the way the kart is going, not where its nose points: a drift ends with the nose turned
      // into the corner, and a push that way would fire the kart into the inside wall.
      // It fades out as the kart nears its boosted top speed, so a long boost carries it there and holds
      // it, rather than pushing on past.
      const f = kart.get(R.boostForce) * clamp((top - speed) / 3, 0, 1);
      const going = Math.hypot(v[0], v[1], v[2]);
      const along = going > 2 ? [v[0] / going, v[1] / going, v[2] / going] : forward;
      body.applyForce([along[0] * f, along[1] * f, along[2] * f]);
    }

    if (out) {
      // Turned as far round as the spin should be by the next tick, and slowed to the share of its speed a hit leaves.
      const nose = Math.atan2(-forward[0], -forward[2]);
      const off = kart.get(spinYaw) + spinFrom(spin - dt) - nose;
      const rate = clamp(Math.atan2(Math.sin(off), Math.cos(off)) / dt, -SPIN_MOST, SPIN_MOST);
      const w = body.angularVelocity;
      const now = dot(w, up);
      body.angularVelocity = [0, 1, 2].map((c) => w[c] + up[c] * (rate - now));
      const keep = RULES.slowed ** (dt / RULES.spin);
      body.velocity = [v[0] * keep, v[1], v[2] * keep];
    }

    const vehicle = kart.vehicle;
    vehicle.engineForce = engine;
    vehicle.brake = brakeForce;
    vehicle.steer = steer;
    const tier = dir === 0 ? 0 : tierOf(charge, kart.get(R.tierBlue), kart.get(R.tierOrange), kart.get(R.tierPurple));
    const held = holding ? 1 : 0;
    if (dir !== wasDir) kart.set(R.driftDir, dir);
    if (charge !== wasCharge) kart.set(R.charge, charge);
    if (tier !== kart.get(R.tier)) kart.set(R.tier, tier);
    if (boost !== wasBoost) kart.set(R.boost, boost);
    if (held !== wasHeld) kart.set(R.held, held);
    if (airborne !== wasAirborne) kart.set(R.airborne, airborne);
    kart.set(R.speed, speed);
  }
});
