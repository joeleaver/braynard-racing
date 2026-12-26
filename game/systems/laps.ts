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
const arrowOf = (angle: number) => Math.sign(angle) * (Math.abs(angle) < 0.87 ? 1 : Math.abs(angle) < 2.2 ? 2 : 3);

pw.registerSystem("laps", { phase: "react", includeComponents: ["kart", "rigid_body"] }, ({ objects }) => {
  const dt = objects.dt;
  // Every kart with what it is placed by: { kart, course, finished, progress, place }, the numbers as its card keeps
  // them (32 bits), so that two karts as good as level are placed as the card says.
  const field: { kart: PwObject; course: number; finished: number; progress: number; place: number }[] = [];
  for (const kart of objects) {
    // The race clock runs only in a race; the lobby and the results hold it.
    const racing = kart.get(R.phase) === RACING;
    const clock = kart.get(R.clock) + (racing ? dt : 0);
    kart.set(R.clock, clock);
    const at = kart.get(position);
    const near = placeOn(kart, at);
    let progress = kart.get(R.progress);
    const finished = kart.get(R.finished);
    const placed = { kart, course: kart.get(R.course), finished, progress, place: kart.get(R.place) };
    field.push(placed);
    if (near === null) continue;
    const { line, start, lap: lapLong, course } = near;

    const last = kart.get(R.lastT);
    const laps = kart.get(R.laps);
    const time = kart.get(R.raceTime);
    // Off a course's road, it goes no further round until it is back on it.
    const off = course !== null && last >= 0 && finished === 0 && near.off > line.halfAt(near.d) + VERGE;
    // Most of what follows seldom changes, and a look costs less than a write.
    const wasLost = kart.get(R.lost);
    const lost = off && racing ? wasLost + dt : 0;
    if (lost !== wasLost) kart.set(R.lost, lost);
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
      if (lapsDone >= laps) {
        kart.set(R.finished, time);
        placed.finished = Math.fround(time);
      }
    }
    kart.set(R.progress, progress);
    placed.progress = Math.fround(progress);
    kart.set(R.lastT, d / line.length);
    if (racing && finished === 0 && clock >= kart.get(R.startDelay)) kart.set(R.raceTime, time + dt);
    if (course !== null) {
      const along = (progress - lapsDone) * lapLong + start;
      let checks = 0;
      for (const c of course.checkpoints) if (lapsDone >= laps || c <= along) checks += 1;
      if (kart.get(R.checks) !== checks) kart.set(R.checks, checks);
      const turn = line.turnAhead(d, TURN_SHOWS);
      const arrow = turn === null ? 0 : arrowOf(turn.angle);
      const turnIn = turn === null ? 0 : turn.in;
      if (kart.get(R.turn) !== arrow) kart.set(R.turn, arrow);
      if (kart.get(R.turnIn) !== turnIn) kart.set(R.turnIn, turnIn);
    }

    // Rolled: how far the kart's own up has tipped from the world's.
    const q = kart.get(rotation);
    const upright = 1 - 2 * (q[0] * q[0] + q[2] * q[2]);
    const rolled = upright < Math.cos((kart.get(R.rollTilt) * Math.PI) / 180);
    const wasPenalty = kart.get(R.penalty), wasRolledFor = kart.get(R.rolledFor);
    let penalty = wasPenalty;
    let rolledFor = wasRolledFor;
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
    if (penalty !== wasPenalty) kart.set(R.penalty, penalty);
    if (rolledFor !== wasRolledFor) kart.set(R.rolledFor, rolledFor);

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
  for (const on of new Set(field.map((f) => f.course))) {
    const racers = field.filter((f) => f.course === on);
    racers.sort((a, b) => {
      if (a.finished > 0 || b.finished > 0) return a.finished > 0 && b.finished > 0 ? a.finished - b.finished : a.finished > 0 ? -1 : 1;
      return b.progress - a.progress;
    });
    racers.forEach((f, i) => {
      if (f.place !== i + 1) f.kart.set(R.place, i + 1);
    });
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
