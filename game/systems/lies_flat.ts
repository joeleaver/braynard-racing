// Plants lie down under a kart and spring back up (components/lies_flat.ts). Each plant a moving kart is over
// is told when, from where and which way; the bending is the material's (materials/plant.material.wgsl), and who
// is told what is systems/lies_flat_rules.ts's.
// Visual only: a plant never slows or turns a kart, and it rewinds with the game.
//
// A field is asked about its plants only once a kart is at its Curve, the line down its middle. The first time a
// Scatter is asked, the engine grows all its plants there and then: asking a county's fields at once takes seconds,
// and a system that takes two is stopped, and the game with it.
//
// Runs in `react`, after the karts have moved.
import type { Vec3 } from "../data/shapes";
import { driveOver, forget, moverOf } from "./lies_flat_rules";
import type { Hit, Mover } from "./lies_flat_rules";

const reachOf = pw.field("lies_flat", "reach");
const widthOf = pw.field("lies_flat", "width");
const fieldOf = pw.field("lies_flat", "field");
const position = pw.vec3("transform", "position");
const scaleX = pw.field("transform", "scale.x");

/** The game's own clock, in seconds, which every plant times its fall and rise by (shared shader value `play_time`). */
let now = 0;
/** This tick's moving karts. */
let moving: Mover[] = [];
/**
 * Each field's middle, how far from it a kart can still be in the field, and what is down in it, by the number
 * on its card, from 1. A scene that starts again brings its fields back with no number and their plants upright,
 * so each gets a new, empty entry.
 */
let fields: { middle: Vec3; within: number; hits: Map<number, Hit> }[] = [];

pw.registerSystem("karts among plants", { phase: "react", includeComponents: ["kart", "rigid_body"] }, ({ objects }) => {
  moving = [];
  for (const kart of objects) {
    const velocity = kart.rigidBody.velocity;
    const mover = velocity === null ? null : moverOf(kart.get(position), velocity);
    if (mover !== null) moving.push(mover);
  }
});

pw.registerSystem("plants lie flat", { phase: "react", includeComponents: ["lies_flat", "scatter", "curve"] }, ({ objects }) => {
  now += objects.dt;
  pw.shaderValues.set("play_time", now);
  // Every field without its number: the scene is new, and what was known is of fields that are gone.
  const all = [...objects];
  if (all.length > 0 && all.every((field) => field.get(fieldOf) === 0)) fields = [];
  for (const field of all) {
    let n = field.get(fieldOf);
    if (n === 0) {
      const within = field.curve.length / 2 + field.get(scaleX) / 2 + field.get(reachOf);
      n = fields.push({ middle: field.curve.at(0.5), within, hits: new Map() });
      field.set(fieldOf, n);
    }
    const { middle, within, hits } = fields[n - 1];
    if (hits.size > 0) forget(hits, now);
    for (const kart of moving) {
      const { at } = kart;
      if (Math.hypot(at[0] - middle[0], at[2] - middle[2]) > within) continue;
      const reach = field.get(reachOf);
      const { point } = field.curve.closest(at);
      if (Math.hypot(at[0] - point[0], at[2] - point[2]) > field.get(scaleX) / 2 + reach) continue;
      for (const { plants, from, way } of driveOver(hits, field.scatter.near(at, reach), kart, now, reach, field.get(widthOf))) {
        field.scatter.set(plants, "hit_time", now);
        if (from !== undefined) field.scatter.set(plants, "hit_from", from);
        if (way !== undefined) field.scatter.set(plants, "hit_way", way);
      }
    }
  }
});
