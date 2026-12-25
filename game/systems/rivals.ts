// The rivals' driving: each tick a rival looks along the track's centre line from where it is, aims at
// a point ahead (further at speed), a lane to its side, and steers for it. It reads the corners coming
// up and takes the speed it can carry through the tightest of them, braking in time; a long corner it
// drifts and lets go as the road straightens, for the mini-turbo. Its asks go to the kart like a
// player's, so a rival drives the same kart by the same rules. A kart a player picked is theirs; every
// other kart in the race is a rival.
//
// With nothing in its item slot it moves over for a feed sack ahead (systems/items.ts has the rest of what it does
// with items). It is not a perfect driver. Its hands wander off the aim a little (a slow random drift, not a
// jitter), and now and then it makes a mistake: it brakes late for a corner, or lets a drift go before
// the sparks were worth it. Its style is its own: how far it cuts into a corner, how keen it is to
// drift, and whether it swerves into a kart alongside. `Math.random` is the run's own seeded stream,
// so every machine in a shared game sees the same mistakes.
//
// Runs in `act`, before the kart reads its asks.
import { dev, FIELD } from "./state";
import { colourOf, rivalsObey, stopLines } from "./signals";
import { turnOf } from "./course_line";
import { placeOn } from "./race_line";
import { field } from "./items_field";
import { handsOf, laneForSack } from "./item_rules";
import { hazards } from "./hazards";
import { laneClear, metresTo } from "./hazard_rules";

const K = pw.component("kart");
const V = pw.component("rival");
const k = Object.fromEntries(
  ["steerAsk", "gasAsk", "brakeAsk", "driftAsk", "respawnAsk", "laps", "human", "topSpeed", "driftMinSpeed", "driftDir", "speed", "clock", "startDelay", "tierBlue", "course", "finished", "place", "parked", "progress", "boost", "boostSpeed"].map((n) => [n, K.property(n)]),
);
const r = Object.fromEntries(
  ["lane", "pace", "cornerGrip", "braking", "aim", "aimPerSpeed", "steering", "driftTurn", "stuckAfter", "stuck", "wanted",
    "cutCorners", "barge", "wobble", "mistakes", "shake", "lapse"].map((n) => [n, V.property(n)]),
);
const slot = pw.field("kart_items", "item");
const spun = pw.field("kart_items", "spun");
const splat = pw.field("kart_items", "splat");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const flat = (d) => {
  const n = Math.hypot(d[0], d[2]) || 1;
  return [d[0] / n, d[2] / n];
};

/** How far a corner turns, signed, over `metres` of the line from `d`, and the tightest speed in it. */
function lookAlong(line, d, metres, step, grip) {
  let heading = line.headingAt(d);
  let turned = 0;
  let tightest = Infinity;
  let at = 0;
  for (let s = step; s <= metres; s += step) {
    const next = line.headingAt(d + s);
    const bend = turnOf(heading, next);
    turned += bend;
    // A bend of `bend` radians over `step` metres is a circle of radius step / |bend|.
    const radius = step / Math.max(Math.abs(bend), 1e-4);
    const carry = Math.sqrt(grip * radius);
    if (carry < tightest) {
      tightest = carry;
      at = s;
    }
    heading = next;
  }
  return { turned, tightest, at };
}

/**
 * The corner from `d` metres on, up to `most` metres: how far along it ends and how far it turns, signed. It
 * starts where the road first bends tighter than a 50 m circle and runs while it keeps bending that way;
 * 8 m of straighter road, or a bend the other way, ends it.
 */
function cornerFrom(line, d, most) {
  let heading = line.headingAt(d);
  let turned = 0;
  let ends = 0;
  let way = 0;
  let calm = 0;
  for (let s = 2; s <= most; s += 2) {
    const next = line.headingAt(d + s);
    const bend = turnOf(heading, next);
    heading = next;
    if (Math.abs(bend) > 2 / 50 && (way === 0 || Math.sign(bend) === way)) {
      way = Math.sign(bend);
      turned += bend;
      ends = s;
      calm = 0;
    } else if (way !== 0) {
      calm += 2;
      if (calm >= 8 || Math.sign(bend) === -way && Math.abs(bend) > 2 / 50) break;
      turned += bend;
    }
  }
  return { turned, ends };
}

/** How far the road turns against `way` over `metres` from `d`: a bend the other way coming. */
function against(line, d, metres, way) {
  let heading = line.headingAt(d);
  let turned = 0;
  for (let s = 2; s <= metres; s += 2) {
    const next = line.headingAt(d + s);
    const bend = turnOf(heading, next) * way;
    if (bend < 0) turned -= bend;
    heading = next;
  }
  return turned;
}

/** A random number from -1 to 1. */
const noise = () => Math.random() * 2 - 1;

const nearby = pw.sphere(3.5);

/** Past a course's finish each kart pulls up: the last this far on, each place better a gap further, braking gently. */
const PARK_FIRST = 35;
const PARK_GAP = 8;
const PARK_BRAKING = 4;
/** The ground kept loaded about each kart this drives in a race, in metres. */
const KEPT = 150;
/** How hard a rival brakes for being over its pace, of 1: well under what ends a boost (systems/kart.ts). */
const EASE = 0.15;

/**
 * The stop line a rival is coming up to on its side of the road, if it must stop or slow for it: the
 * speed it may carry from here (braking at `brakeRate` to stop 2 m short of the line, or to a crawl over a
 * stop or give-way line), and whether a red light holds it there (so it isn't "stuck").
 */
function lineAhead(at, forward, speed, brakeRate) {
  const reach = 20 + (speed * speed) / (2 * Math.max(brakeRate, 1));
  let best = null;
  for (const s of stopLines) {
    if (s.rule === "priority" || s.rule === "") continue;
    // The line runs from the road's middle to its incoming edge, on the right of traffic coming in (Braynard
    // drives on the right); the arm runs out of the junction along u, a quarter turn from it.
    const e = [s.edge[0] - s.middle[0], s.edge[2] - s.middle[2]];
    const half = Math.hypot(e[0], e[1]);
    if (half < 0.1) continue;
    const across = [e[0] / half, e[1] / half];
    const u = [-across[1], across[0]];
    // Coming in: heading against u.
    if (forward[0] * u[0] + forward[2] * u[1] > -0.5) continue;
    const p = [at[0] - s.middle[0], at[2] - s.middle[2]];
    const before = p[0] * u[0] + p[1] * u[1];
    const side = p[0] * across[0] + p[1] * across[1];
    if (before < 0.5 || before > reach || side < -1 || side > half + 1.5) continue;
    let cap = Infinity, held = false;
    if (s.rule === "lights") {
      const c = colourOf(s.key, s.group);
      const canStop = (speed * speed) / (2 * Math.max(brakeRate, 1)) < before - 2;
      if (c === "red" || (c === "amber" && canStop)) {
        cap = Math.sqrt(2 * brakeRate * Math.max(0, before - 2));
        held = c === "red";
      }
    } else {
      cap = Math.sqrt(16 + 2 * brakeRate * Math.max(0, before - 2));
    }
    if (cap < Infinity && (best === null || cap < best.cap)) best = { cap, held };
  }
  return best;
}

pw.registerSystem("rivals", { includeComponents: ["kart", "rival", "rigid_body"] }, ({ objects, physics }) => {
  const dt = objects.dt;
  for (const kart of objects) {
    // A kart a player is driving is theirs, until it has finished a course: the game pulls it up for them.
    const done = kart.get(k.course) > 0 && kart.get(k.finished) > 0;
    if (kart.get(k.human) !== 0 && !done) continue;
    // Its road stays loaded however far off the players are: else physics stops for it 1.1 km from all of them.
    if (kart.get(k.course) > 0) pw.keepLoaded(kart, KEPT);
    const near = placeOn(kart);
    if (near === null) continue;
    const line = near.line;
    const at = kart.get(position);
    const rot = kart.get(rotation);
    const forward = pw.rotateVector([0, 0, -1], rot);
    const right = pw.rotateVector([1, 0, 0], rot);
    const speed = kart.get(k.speed);

    const grip = kart.get(r.cornerGrip);
    const corner = lookAlong(line, near.d, 20, 2, grip);

    // Where to aim: a point ahead along the centre line, its lane to the right, moved toward the inside
    // of the corner coming up by as much as it likes to cut corners.
    const ahead = kart.get(r.aim) + Math.max(0, speed) * kart.get(r.aimPerSpeed);
    const dAim = near.d + ahead;
    const p = line.at(dAim);
    const [hx, hz] = line.headingAt(dAim);
    // Never nearer the road's edge than a kart's half width and a bit.
    const wide = Math.max(0.5, line.halfAt(dAim) - 1);
    // With nothing in its slot, over to a feed sack coming up instead.
    const sack = kart.get(k.course) > 0 && !done && kart.get(slot) === 0 && kart.get(k.driftDir) === 0
      ? laneForSack(field.standing, near.d, near.offset, line.closed ? line.length : Infinity) : null;
    const liked = clamp(sack ?? kart.get(r.lane) + kart.get(r.cutCorners) * clamp(corner.turned / 1.2, -1, 1), -wide, wide);
    // But not where a hazard will be when it gets there, unless it isn't looking.
    const clear = kart.get(k.course) > 0 && !done && kart.get(r.lapse) === 0
      ? laneClear(hazards.list, hazards.clock, { d: near.d, offset: near.offset, speed, lane: liked, length: line.closed ? line.length : Infinity, half: line.halfAt })
      : { lane: liked, most: Infinity };
    const lane = clear.lane;
    const aimAt = [p[0] - hz * lane, p[1], p[2] + hx * lane];
    const to = [aimAt[0] - at[0], aimAt[1] - at[1], aimAt[2] - at[2]];
    const across = to[0] * right[0] + to[1] * right[1] + to[2] * right[2];
    const along = to[0] * forward[0] + to[1] * forward[1] + to[2] * forward[2];
    // Unsteady hands: an error that wanders slowly, pulled back toward none, and further with mud in its face.
    const muddy = kart.get(splat);
    const toHazard = muddy > 0 ? Math.min(...hazards.list.map((h) => metresTo(h, near.d, line.closed ? line.length : Infinity) ?? Infinity)) : Infinity;
    const hands = handsOf(muddy, toHazard);
    let shake = kart.get(r.shake);
    shake += -shake * 1.2 * dt + kart.get(r.wobble) * hands.wanders * 0.25 * Math.sqrt(dt) * noise();
    let angle = Math.atan2(across, along) + shake;

    // A barger leans into a kart close alongside, the nearer the harder.
    const barge = kart.get(r.barge);
    if (barge > 0) {
      for (const touch of physics.overlap(nearby, at, { exclude: kart })) {
        // Every kart races some laps; nothing else on the track does.
        const other = touch.object;
        if (other === null || other.get(k.laps) <= 0) continue;
        const there = other.get(position);
        const d = [there[0] - at[0], there[1] - at[1], there[2] - at[2]];
        const side = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
        const front = d[0] * forward[0] + d[1] * forward[1] + d[2] * forward[2];
        if (Math.abs(side) < 3.5 && Math.abs(front) < 2.5) angle += barge * 0.5 * Math.sign(side) * (1 - Math.abs(side) / 3.5);
      }
    }
    let steer = clamp(angle * kart.get(r.steering), -1, 1);

    // A mistake now and then, once the race is on: for a moment it stops reading the corners ahead
    // (and brakes late), or, in a drift, lets it go early.
    const racing = kart.get(k.clock) >= kart.get(k.startDelay);
    let lapse = Math.max(0, kart.get(r.lapse) - dt);
    let fluffDrift = false;
    if (racing && lapse === 0 && Math.random() < (kart.get(r.mistakes) / 60) * dt) {
      if (kart.get(k.driftDir) !== 0) fluffDrift = true;
      else lapse = 0.6 + Math.random() * 0.8;
    }

    // How fast to go: its pace on the straight, more in a boost, and no more than the road lets it, `limit`: the
    // slowest of what it can carry through the corners ahead, allowing for the braking it takes to get down to
    // each. It brakes hard for the road alone: over its pace on a clear straight, as when a boost has just run out,
    // it eases down to it.
    const brakeRate = kart.get(r.braking);
    // With mud in its face it eases off, though never in a boost.
    const boosts = kart.get(k.boost) > 0;
    const pace = kart.get(k.topSpeed) * kart.get(r.pace) * (boosts ? 1 : hands.eases) + (boosts ? kart.get(k.boostSpeed) : 0);
    let limit = Infinity;
    const reach = 8 + Math.max(0, speed) * 1.6;
    const step = 2;
    let heading = line.headingAt(near.d);
    for (let s = step; lapse === 0 && s <= reach; s += step) {
      const next = line.headingAt(near.d + s);
      const radius = step / Math.max(Math.abs(turnOf(heading, next)), 1e-4);
      limit = Math.min(limit, Math.sqrt(grip * radius + 2 * brakeRate * Math.max(0, s - step)));
      heading = next;
    }
    // It brakes for a hazard as it does for the road.
    limit = Math.min(Math.max(limit, kart.get(k.driftMinSpeed) + 1), clear.most);

    // Over a course's finish: on to its own place along the road beyond, the first home furthest, and stop.
    let toPark = Infinity;
    if (done) {
      const past = (kart.get(k.progress) - kart.get(k.laps)) * near.lap;
      const last = PARK_FIRST + (FIELD - 1) * PARK_GAP;
      // No further than the road goes on.
      const room = line.closed ? last : Math.min(last, line.length - near.start - near.lap - 5);
      toPark = room - (kart.get(k.place) - 1) * PARK_GAP - past;
      limit = Math.min(limit, Math.sqrt(2 * PARK_BRAKING * Math.max(0, toPark)));
    }
    // Stopped short, behind another, it stays there. How fast it really goes, whichever way it faces: hit on the
    // line, it crosses it backwards, and has its spin to finish first.
    const v = kart.rigidBody.velocity;
    if (done && (toPark < 1 || (Math.hypot(v[0], v[2]) < 0.5 && kart.get(spun) === 0))) kart.set(k.parked, 1);

    // The road's rules, where rivals obey them (systems/signals.ts: free roam, by the design's proposal):
    // stop before a red light, or an amber it can stop for; slow right down over a stop or give-way line.
    let held = false;
    if (kart.get(k.course) === 0 && rivalsObey()) {
      const line = lineAhead(at, forward, speed, brakeRate);
      if (line !== null) {
        limit = Math.min(limit, line.cap);
        held = line.held;
      }
    }

    // The drift: into a corner that turns far and lasts long enough for sparks, at speed, held while
    // the road keeps turning the same way. Only with the kart already steering into that corner and lined
    // up with the road, so a drift never starts while it is still catching the last one; and, before a bend
    // the other way, let go early enough that the mini-turbo is spent before it.
    const drifting = kart.get(k.driftDir);
    const [nx, nz] = line.headingAt(near.d);
    const lined = Math.abs(turnOf(flat(forward), [nx, nz])) < 0.3;
    let drift = 0, carve = 1;
    if (drifting !== 0) {
      const still = lookAlong(line, near.d, 16, 2, grip).turned * drifting;
      // In a drift the stick tightens or opens it: tighten when the aim point is further inside. Let go as
      // the road straightens, if it is opened all the way and still nearing the road's edge (it can only open
      // so far), or in
      // time for a bend the other way, so the mini-turbo is spent before it.
      const tighten = clamp(drifting * angle * kart.get(r.steering), -1, 1);
      const turnBack = against(line, near.d, 1.5 * Math.max(speed, 0) + 10, drifting) > 0.5;
      const giveUp = tighten < -0.95 && Math.abs(near.offset) > 4;
      drift = still > 0.3 && !giveUp && !turnBack && !fluffDrift ? 1 : 0;
      if (done) drift = 0;
      if (drift) steer = tighten * drifting;
      // A drift carves tighter than grip alone, so it can carry a little more speed.
      if (drift) carve = 1.1;
    } else if (!done && lined && Math.abs(steer) > 0.35 && speed > kart.get(k.driftMinSpeed) + 3) {
      const whole = cornerFrom(line, near.d, 150);
      const way = Math.sign(whole.turned);
      // Long enough to hold to the first sparks at least, from about where it would start to where it
      // must let go: the corner's end, or well before it if a bend the other way follows straight on.
      const next = lookAlong(line, near.d + whole.ends, 25, 2.5, grip);
      const letGo = next.turned * way < -0.5 ? whole.ends - 1.5 * speed - 10 : whole.ends;
      const lasts = Math.max(0, letGo - 4) / Math.max(speed, 1);
      if (
        Math.abs(whole.turned) > kart.get(r.driftTurn) &&
        lasts > kart.get(k.tierBlue) + 0.2 &&
        way === Math.sign(steer) &&
        corner.turned * way > 0.25 &&
        !(dev.enabled && dev.noDrift)
      ) {
        drift = 1;
        steer = way;
      }
    }

    // Throttle up to the speed it wants, brake down to what the road lets it; never both. Over its pace it only
    // touches the brake: a kart rolls so well that a boost's speed would last it to the next bend, and a hard
    // brake would stop it short in front of whoever is behind.
    limit *= carve;
    const target = Math.min(pace * carve, limit);
    const gas = speed < target ? clamp((target - speed) * 0.6, 0, 1) : 0;
    const brake = speed > limit + 1 ? clamp((speed - limit) * 0.4, 0, 1) : speed > target + 1 ? EASE : 0;

    // Lost: stopped, or a long way off the road, for too long once the race is on.
    let stuck = kart.get(r.stuck);
    stuck = racing && !held && !done && (Math.abs(speed) < 1 || near.off > 9) ? stuck + dt : 0;
    const respawn = stuck > kart.get(r.stuckAfter) ? 1 : 0;
    if (respawn) stuck = 0;

    kart.set(k.steerAsk, steer);
    kart.set(k.gasAsk, gas);
    kart.set(k.brakeAsk, brake);
    kart.set(k.driftAsk, drift);
    kart.set(k.respawnAsk, respawn);
    kart.set(r.stuck, stuck);
    kart.set(r.wanted, target);
    kart.set(r.shake, shake);
    kart.set(r.lapse, lapse);
  }
});
