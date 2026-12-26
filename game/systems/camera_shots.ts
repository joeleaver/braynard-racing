// Films a list of shots: the camera with a Camera Shots card (components/camera_shots.ts) follows its list in
// data/shots.ts, timed to the list's clock. Where the camera is depends on the clock alone, so it can't drift away from
// what else follows that clock, and a clock that starts over starts the shots over.
//
// Runs in `react`, after the systems that move the clocks on in `act`, so a tick's picture is of that tick's clock.
import { LISTS } from "../data/shots";
import type { Film } from "./shot_rules";
import { facing, prepare, viewAt } from "./shot_rules";

const S = pw.component("camera_shots");
const listName = S.text("list");
const still = S.property("still");
const clockNow = S.property("clock");
const shotNow = S.text("shot");
const lens = pw.field("camera", "field_of_view");
const exposure = pw.field("camera", "exposure");
const darker = pw.field("daylit", "offset");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

const brightness = pw.field("light", "intensity");

const films: Record<string, Film> = Object.fromEntries(Object.entries(LISTS).map(([name, list]) => [name, prepare(list)]));
/** Where each list's clock is this tick; a list whose clock isn't in the scene has none. */
const clocks = new Map<string, number>();
/** What this tick's shot asks of the lamps beside the cameras, in lumens. */
let lamp = 0;

for (const [name, { clock }] of Object.entries(LISTS)) {
  if (clock === undefined) continue;
  const [card, value] = clock;
  const reading = pw.field(card, value);
  pw.registerSystem(`camera shots: ${name}'s clock`, { phase: "react", includeComponents: [card] }, ({ objects }) => {
    clocks.delete(name);
    for (const o of objects) if (!clocks.has(name)) clocks.set(name, o.get(reading));
  });
}

pw.registerSystem("camera shots", { phase: "react", includeComponents: ["camera_shots", "camera"] }, ({ objects }) => {
  lamp = 0;
  for (const cam of objects) {
    const name = cam.get(listName);
    if (cam.get(still) === 1 || films[name] === undefined) continue;
    // A list with no clock of its own counts seconds from the start of the scene.
    const clock = LISTS[name].clock === undefined ? cam.get(clockNow) + objects.dt : clocks.get(name);
    if (clock === undefined) continue;
    const view = viewAt(films[name], clock);
    cam.set(position, view.eye);
    cam.set(rotation, facing(view.eye, view.look));
    cam.set(lens, view.lens);
    // Its exposure follows the daylight, worked out in `act` (systems/exposure.ts): what this shot adds is on the card from
    // the next tick, and put on this tick's by hand, so a cut is right from its first picture.
    const was = cam.get(darker);
    if (was !== null && was !== -view.open) {
      cam.set(darker, -view.open);
      cam.set(exposure, cam.get(exposure) - was - view.open);
    }
    lamp = Math.max(lamp, view.lamp);
    cam.set(clockNow, clock);
    if (cam.get(shotNow) !== view.shot) cam.set(shotNow, view.shot);
  }
});

pw.registerSystem("camera lamps", { phase: "react", includeComponents: ["camera_lamp", "light"] }, ({ objects }) => {
  for (const o of objects) if (o.get(brightness) !== lamp) o.set(brightness, lamp);
});
