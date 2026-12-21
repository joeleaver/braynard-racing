// Rain and snow (components/precipitation.ts): each emitter keeps over its camera, and plays while the
// weather lets fall what it is and someone looks through that camera; when the weather turns, or the
// player leaves, it stops and the drops already falling finish. The Player blueprint carries a pair for
// each player's chase camera, so the eight players' emitters cost nothing while their seats are empty.
// Particles are visual and rewind with the game, so every machine shows the same weather from the same
// Weather card.
//
// Runs in `react`, after the chase and free cameras have moved (script.ts imports it after them).
import { sky } from "./world";

const P = pw.component("precipitation");
const falls = pw.text("precipitation", "falls");
const high = P.property("high");
const ahead = P.property("ahead");
const cameraOf = pw.object("precipitation", "camera");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");
const seatOf = pw.object("precipitation", "seat");
const here = pw.field("seat", "here");

/** Whether anyone looks through the emitter's camera: with a seat named, only while a player is on it;
 * with none, always (a scene's one camera). */
function watched(o) {
  const seat = o.get(seatOf);
  if (seat === null) return true;
  return seat.exists && seat.get(here) === 1;
}

pw.registerSystem("precipitation", { phase: "react", includeComponents: ["precipitation", "particles"] }, ({ objects }) => {
  const now = sky.air.falls;
  for (const o of objects) {
    const ref = o.get(cameraOf);
    const cam = ref !== null && ref.exists ? ref : null;
    const used = cam !== null && watched(o);
    if (used) {
      // Ahead along the way it faces, levelled, so looking up or down doesn't swing the patch about.
      const [fx, , fz] = pw.rotateVector([0, 0, -1], cam.get(rotation));
      const flat = Math.hypot(fx, fz);
      const d = flat > 1e-3 ? o.get(ahead) / flat : 0;
      const [x, y, z] = cam.get(position);
      o.set(position, [x + fx * d, y + o.get(high), z + fz * d]);
    }
    if (used && now !== "" && o.get(falls) === now) o.particles.start();
    else o.particles.stop();
  }
});
