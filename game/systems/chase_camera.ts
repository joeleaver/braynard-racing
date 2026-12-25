// The chase camera: behind the kart and above it, looking a little ahead of it. It swings round after
// the kart's heading rather than snapping to it, so a drift shows the kart turned across the road.
//
// Runs in `react`, after physics, so it follows where the kart ended up this tick.
const C = pw.component("chaseCamera");
const R = Object.fromEntries(["distance", "height", "lookHeight", "lookAhead", "follow", "swing", "yaw", "placed"].map((n) => [n, C.property(n)]));
const targetOf = pw.object("chaseCamera", "target");
const seatOf = pw.object("chaseCamera", "seat");
const seatKart = pw.object("seat", "kart");
const spun = pw.field("kart_items", "spun");
const spinYaw = pw.field("kart_items", "spinYaw");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

/** A kart further than this from where its camera should be, in metres, was put there, not driven. */
const JUMP = 20;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const closing = (rate, dt) => 1 - Math.exp(-rate * dt);

/** The kart a chase camera follows: its target in a race, its seat's spawned kart in the open world; null for none. */
export function followed(cam) {
  const target = cam.get(targetOf);
  if (target !== null) return target.exists ? target : null;
  const seat = cam.get(seatOf);
  if (seat === null || !seat.exists) return null;
  const kart = seat.get(seatKart);
  return kart !== null && kart.exists ? kart : null;
}

pw.registerSystem("chase camera", { phase: "react", includeComponents: ["chaseCamera"] }, ({ objects }) => {
  const dt = objects.dt;
  for (const cam of objects) {
    const kart = followed(cam);
    // No kart (an empty seat's, or one just spawned that hasn't landed) or a switched-off one needs no
    // camera; when one comes, the camera starts behind it rather than swinging in from where it last was.
    if (kart === null || !kart.active) {
      if (cam.get(R.placed) !== 0) cam.set(R.placed, 0);
      continue;
    }
    const g = (n) => cam.get(R[n]);
    const at = kart.get(position);
    const nose = pw.rotateVector([0, 0, -1], kart.get(rotation));
    // A kart spun round by an item is watched from where it was headed.
    const heading = kart.get(spun) > 0 ? kart.get(spinYaw) : Math.atan2(-nose[0], -nose[2]);
    // A kart put somewhere else (onto a race's grid, back on the road) takes the camera with it at once.
    const was = cam.get(position);
    const first = g("placed") === 0 || Math.hypot(at[0] - was[0], at[1] - was[1], at[2] - was[2]) > g("distance") + JUMP;
    const yaw = first ? heading : wrap(g("yaw") + wrap(heading - g("yaw")) * closing(g("swing"), dt));
    const back = [Math.sin(yaw) * g("distance"), 0, Math.cos(yaw) * g("distance")];
    const wanted = [at[0] + back[0], at[1] + g("height"), at[2] + back[2]];
    const k = first ? 1 : closing(g("follow"), dt);
    const eye = [was[0] + (wanted[0] - was[0]) * k, was[1] + (wanted[1] - was[1]) * k, was[2] + (wanted[2] - was[2]) * k];
    cam.set(position, eye);
    const v = kart.rigidBody.velocity;
    const ahead = g("lookAhead");
    cam.lookAt([at[0] + v[0] * ahead, at[1] + g("lookHeight"), at[2] + v[2] * ahead]);
    cam.set(R.yaw, yaw);
    cam.set(R.placed, 1);
  }
});
