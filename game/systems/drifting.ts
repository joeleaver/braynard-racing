// What drifts in the air round each player (components/drifting.ts, data/air.ts): pollen in the sun, fireflies at dusk,
// leaves on the wind. Each emitter is moved to a new place ahead of its camera each time it gives any off, so they fill
// the air rather than stream from a point, and stay in the world as the player drives through them. An empty seat's
// emitters do nothing. Where each is born comes from a clock kept here, not Math.random: that one is the game's, and
// drawing from it here would change who starts where on the grid.
//
// Nothing here needs doing 60 times a second, so the emitters take turns: each has one tick in TURNS, and gives off then
// what it would have in all of them.
//
// The wind is the scene's Wind card, the one the plants bend to; a light breeze from the north-west without one.
//
// Runs in `react`, after the chase cameras have moved and the regions are read (script.ts imports it after them).
import { sky } from "./world";
import { weatherOf } from "./weathers";
import { axesOf } from "./axes";
import { followed } from "./chase_camera";
import { regionAt } from "./regions";
import { KINDS } from "../data/air";
import { bornIn, busier, gustAt, luckFrom, placeFor, shareOf, upTo } from "./drifting_rules";
import { put } from "./put";
import type { Air } from "./drifting_rules";
import type { Vec2, Vec3 } from "../data/shapes";

const D = pw.component("drifting");
const kindOf = D.text("kind");
const share = D.property("share");
const clock = D.property("clock");
const turnOf = D.property("turn");
const cameraOf = pw.object("drifting", "camera");
const seatOf = pw.object("drifting", "seat");
const here = pw.field("seat", "here");
const speedOf = pw.field("kart", "speed");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");
const windSpeed = pw.field("wind", "speed");
const windGusts = pw.field("wind", "gusts");

/** How quickly it eases to what the air calls for, a second: most of the way in five. */
const EASE = 0.4;
/** How many ticks from one turn of an emitter to its next. */
const TURNS = 6;
/** The ground is looked for from this far over the camera to this far under it, in metres, and SLOPE further both ways for each metre off, for hills. */
const OVER = 4;
const UNDER = 8;
const SLOPE = 0.2;

const breeze: { speed: number; gusts: number; way: Vec2 } = { speed: 3, gusts: 0.5, way: [0.707, 0.707] };
const wind = { ...breeze };

pw.registerSystem("wind", { phase: "react", includeComponents: ["wind"] }, ({ objects }) => {
  Object.assign(wind, breeze);
  for (const o of objects) {
    const [x, , z] = axesOf(o.get(rotation)).forward;
    const flat = Math.hypot(x, z);
    Object.assign(wind, { speed: Math.max(0, o.get(windSpeed)), gusts: Math.max(0, Math.min(1, o.get(windGusts))) });
    if (flat > 1e-3) wind.way = [x / flat, z / flat];
    break;
  }
});

/** The region last looked up this tick, and where: a player's emitters are side by side and ask for the same place. */
const looked = { x: NaN, z: NaN, region: "" };
function regionRound(x: number, z: number): string {
  if (x !== looked.x || z !== looked.z) Object.assign(looked, { x, z, region: regionAt(x, z) });
  return looked.region;
}

/** What the air is like round an emitter's camera this tick; null while nobody looks through it. */
function roundCamera(o: PwObject): { eye: Vec3; forward: Vec2; kart: PwObject; speed: number; air: Air } | null {
  const seat = o.get(seatOf);
  if (seat !== null && !(seat.exists && seat.get(here) === 1)) return null;
  const cam = o.get(cameraOf);
  if (cam === null || !cam.exists) return null;
  const kart = followed(cam);
  if (kart === null) return null;
  const eye = cam.get(position);
  const [x, , z] = axesOf(cam.get(rotation)).forward;
  const flat = Math.hypot(x, z);
  return {
    eye,
    forward: flat > 1e-3 ? [x / flat, z / flat] : [0, -1],
    kart,
    speed: kart.get(speedOf),
    air: { region: regionRound(eye[0], eye[2]), sun: sky.hour < 0 ? 45 : sky.sunHeight, weather: weatherOf(sky.weather).name, wind: wind.speed },
  };
}

pw.registerSystem("drifting", { phase: "react", includeComponents: ["drifting", "particles"] }, ({ objects, physics }) => {
  if (objects.dt <= 0) return;
  const dt = objects.dt * TURNS;
  looked.x = NaN;
  let i = -1, t = 0, turn = 0;
  for (const o of objects) {
    i++;
    if (i === 0) {
      // The first one's clock and turn are everyone's. Turns go by ticks, not the clock: time can run fast or slow.
      t = o.get(clock) + objects.dt;
      o.set(clock, t);
      turn = (o.get(turnOf) + 1) % TURNS;
      o.set(turnOf, turn);
    }
    if (i % TURNS !== turn) continue;
    const around = roundCamera(o);
    if (around === null) {
      put(o, share, 0);
      continue;
    }
    const kind = o.get(kindOf);
    const k = KINDS[kind];
    if (k === undefined) continue;
    const wanted = shareOf(kind, around.air);
    const was = o.get(share);
    const now = Math.abs(wanted - was) < 0.002 ? wanted : was + (wanted - was) * (1 - Math.exp(-EASE * dt));
    put(o, share, now);
    if (now === 0) continue;
    const luck = luckFrom(t, kind + i);
    const gust = gustAt(t, wind.gusts);
    const n = bornIn(k.rate * now * busier(around.speed) * (1 + k.gusty * (gust - 1)), dt, luck());
    if (n < 1) continue;
    const [x, z] = placeFor(kind, around.eye, around.forward, around.speed, luck(), luck());
    const hill = SLOPE * Math.hypot(x - around.eye[0], z - around.eye[2]);
    const from = around.eye[1] + OVER + hill;
    const ground = physics.ray([x, from, z], [0, -1, 0], OVER + UNDER + 2 * hill, { exclude: around.kart, solidOnly: true });
    if (ground === null || (k.over !== undefined && !k.over.includes(ground.surface))) continue;
    o.set(position, [x, ground.point[1] + k.low + luck() * (k.high - k.low) - (k.under ?? 0), z]);
    const long = Math.hypot(1, k.rise);
    o.set(rotation, upTo([wind.way[0] / long, k.rise / long, wind.way[1] / long]));
    o.particles.burst(n);
  }
});
