// Laps, counted along the line being raced (systems/race_line.ts: a track's closed curve, or a course over
// the county's roads): each tick the kart's place along it (0 to 1) is compared with the last, and the
// difference added to how far round it has gone, so driving the wrong way takes that back (never a lap already
// done) and a shortcut across the infield counts only what it covers. The race
// clock runs until the last lap is done. A kart that falls off the world, or whose driver asks, is put
// back on the centre line where it left it, facing the way round. So is one that has rolled — tipped past
// `rollTilt` for `rollAfter` seconds — once it has sat out `rollPenalty` seconds where it lies; one that
// rights itself while it waits drives on. Then every kart is given its place: the finished in the order
// they finished, then the rest by how far round they are; a race on the county's roads places its own karts.
//
// On a course a kart must keep to the road: off it, what it covers doesn't count, and after a few seconds it
// is put back where it left, so a cut across the fields gains nothing. Its checkpoints are counted off as it
// passes them, and the corner coming up is worked out for the HUD.
//
// Runs in `react`, after physics, so it reads where the kart ended up this tick.
import { RACING } from "./state";
import { placeOn } from "./race_line";

const K = pw.component("kart");
const R = Object.fromEntries(
  ["laps", "progress", "lastT", "raceTime", "lapStart", "lastLap", "bestLap", "finished", "boost", "driftDir", "charge", "clock", "startDelay", "place", "respawnAsk", "lapsDone",
    "rollTilt", "rollAfter", "rollPenalty", "rolledFor", "penalty", "phase", "course", "checks", "lost", "turn", "turnIn", "putBack"].map((n) => [n, K.property(n)]),
);
const spun = pw.field("kart_items", "spun");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

/** Further than this past the road's edge a kart on a course is off it, in metres. */
const VERGE = 8;
/** How long it may be off it before it is put back, in seconds. */
const LOST_FOR = 3;
/** This far below the road, it has fallen off it, in metres. */
const FALLEN = 12;
/** The corner coming up shows from this far off, in metres. */
const TURN_SHOWS = 160;

/** Which way a corner goes, as the HUD's arrows count: 1 a bear, 2 a turn, 3 a sharp one, negative left. */
const arrowOf = (angle) => Math.sign(angle) * (Math.abs(angle) < 0.87 ? 1 : Math.abs(angle) < 2.2 ? 2 : 3);

pw.registerSystem("laps", { phase: "react", includeComponents: ["kart", "rigid_body"] }, ({ objects }) => {
  const dt = objects.dt;
  const field = [];
  for (const kart of objects) {
    field.push(kart);
    // The race clock runs only in a race; the lobby and the results hold it.
    const racing = kart.get(R.phase) === RACING;
    const clock = kart.get(R.clock) + (racing ? dt : 0);
    kart.set(R.clock, clock);
    const near = placeOn(kart);
    if (near === null) continue;
    const { line, start, lap: lapLong, course } = near;
    const at = kart.get(position);

    let progress = kart.get(R.progress);
    const last = kart.get(R.lastT);
    const laps = kart.get(R.laps);
    const time = kart.get(R.raceTime);
    const finished = kart.get(R.finished);
    // Off a course's road, it goes no further round until it is back on it.
    const off = course !== null && last >= 0 && finished === 0 && near.off > line.halfAt(near.d) + VERGE;
    const lost = off && racing ? kart.get(R.lost) + dt : 0;
    kart.set(R.lost, lost);
    const d = off ? last * line.length : near.d;
    if (last < 0) {
      // On the grid: just behind the line counts as a little short of no way round at all.
      progress = (d - start) / lapLong;
      if (line.closed && progress > 0.5) progress -= 1;
    } else if (!off) {
      let gone = d / line.length - last;
      if (line.closed && gone < -0.5) gone += 1;
      if (line.closed && gone > 0.5) gone -= 1;
      progress += (gone * line.length) / lapLong;
    }
    // A lap is done when the kart has gone round once more than it ever had: back over the line and across it again is no lap.
    const lapsDone = Math.max(0, Math.floor(progress));
    const before = kart.get(R.lapsDone);
    // Rolling over a course's finish once its race has ended without you is no finish.
    if (finished === 0 && lapsDone > before && (racing || course === null)) {
      const lap = time - kart.get(R.lapStart);
      kart.set(R.lapsDone, lapsDone);
      kart.set(R.lastLap, lap);
      if (kart.get(R.bestLap) === 0 || lap < kart.get(R.bestLap)) kart.set(R.bestLap, lap);
      kart.set(R.lapStart, time);
      if (lapsDone >= laps) kart.set(R.finished, time);
    }
    kart.set(R.progress, progress);
    kart.set(R.lastT, d / line.length);
    if (racing && finished === 0 && clock >= kart.get(R.startDelay)) kart.set(R.raceTime, time + dt);
    if (course !== null) {
      const along = (progress - lapsDone) * lapLong + start;
      kart.set(R.checks, lapsDone >= laps ? course.checkpoints.length : course.checkpoints.filter((c) => c <= along).length);
      const turn = line.turnAhead(d, TURN_SHOWS);
      kart.set(R.turn, turn === null ? 0 : arrowOf(turn.angle));
      kart.set(R.turnIn, turn === null ? 0 : turn.in);
    }

    // Rolled: how far the kart's own up has tipped from the world's.
    const [qx, , qz] = kart.get(rotation);
    const upright = 1 - 2 * (qx * qx + qz * qz);
    const rolled = upright < Math.cos((kart.get(R.rollTilt) * Math.PI) / 180);
    let penalty = kart.get(R.penalty);
    let rolledFor = kart.get(R.rolledFor);
    let penaltyServed = false;
    if (penalty > 0) {
      if (!rolled) penalty = 0;
      else if ((penalty -= dt) <= 0) {
        penalty = 0;
        penaltyServed = true;
      }
    } else if (rolled && (rolledFor += dt) >= kart.get(R.rollAfter)) {
      penalty = kart.get(R.rollPenalty);
      rolledFor = 0;
    }
    if (!rolled) rolledFor = 0;
    kart.set(R.penalty, penalty);
    kart.set(R.rolledFor, rolledFor);

    // Back on the road: below the world (or a course's road), lost, asked for, or a rolled kart's penalty served.
    const [x, y, z] = line.at(d);
    const fallen = at[1] < -5 || (course !== null && at[1] < y - FALLEN);
    if (fallen || lost > LOST_FOR || kart.get(R.respawnAsk) > 0 || penaltyServed) {
      const [dx, dz] = line.headingAt(d);
      kart.rigidBody.teleport([x, y + 0.6, z]);
      kart.rigidBody.velocity = [0, 0, 0];
      kart.rigidBody.angularVelocity = [0, 0, 0];
      kart.set(rotation, pw.axisAngle([0, 1, 0], Math.atan2(-dx, -dz)));
      kart.set(R.boost, 0);
      kart.set(R.driftDir, 0);
      kart.set(R.charge, 0);
      kart.set(R.penalty, 0);
      kart.set(R.rolledFor, 0);
      kart.set(R.lost, 0);
      kart.set(R.putBack, 1);
    }
  }

  // Places: finished karts by when they finished, then the rest by how far round they are. A race on the
  // county's roads is placed apart from the karts roaming round it.
  for (const on of new Set(field.map((kart) => kart.get(R.course)))) {
    const racers = field.filter((kart) => kart.get(R.course) === on);
    racers.sort((a, b) => {
      const fa = a.get(R.finished);
      const fb = b.get(R.finished);
      if (fa > 0 || fb > 0) return fa > 0 && fb > 0 ? fa - fb : fa > 0 ? -1 : 1;
      return b.get(R.progress) - a.get(R.progress);
    });
    racers.forEach((kart, i) => kart.set(R.place, i + 1));
  }
});

// A kart put back on the road in the middle of a hit's spin is done spinning: it would go on round, and end on the
// heading it had before. Nothing hits it for as long as it would have been safe anyway. Straight after the laps.
pw.registerSystem("laps: spins", { phase: "react", includeComponents: ["kart", "kart_items"] }, ({ objects }) => {
  for (const kart of objects) if (kart.get(R.putBack) === 1) {
    kart.set(R.putBack, 0);
    kart.set(spun, 0);
  }
});
