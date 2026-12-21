// Rain and snow (components/precipitation.ts): each emitter keeps over its camera, and plays while the
// weather lets fall what it is; when the weather turns it stops and the drops already falling finish.
// Particles are visual and rewind with the game, so every machine shows the same weather from the same
// Weather card.
//
// Runs in `react`, after the chase and free cameras have moved (script.ts imports it after them).
import { sky } from "./world";

const P = pw.component("precipitation");
const falls = P.property("falls");
const high = P.property("high");
const ahead = P.property("ahead");
const cameraOf = pw.object("precipitation", "camera");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

pw.registerSystem("precipitation", { phase: "react", includeComponents: ["precipitation", "particles"] }, ({ objects }) => {
  const now = sky.air.falls;
  for (const o of objects) {
    const cam = o.get(cameraOf);
    if (cam !== null && cam.exists) {
      // Ahead along the way it faces, levelled, so looking up or down doesn't swing the patch about.
      const [fx, , fz] = pw.rotateVector([0, 0, -1], cam.get(rotation));
      const flat = Math.hypot(fx, fz);
      const d = flat > 1e-3 ? o.get(ahead) / flat : 0;
      const [x, y, z] = cam.get(position);
      o.set(position, [x + fx * d, y + o.get(high), z + fz * d]);
    }
    if (now !== "" && o.get(falls) === now) o.particles.start();
    else o.particles.stop();
  }
});
