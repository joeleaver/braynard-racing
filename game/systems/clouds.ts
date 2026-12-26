// The clay clouds (components/clouds.ts): the wind carries the whole group (one transform a tick), each
// cloud comes back on the far side of the square when it drifts off one edge (shrunk away near the
// edges, so nothing pops), and comes out, swells and greys with the weather. A clear day shows the
// clouds whose `cover` is under the card's `clear` share; cloudy weather (systems/weathers.ts) brings
// out every one, swollen wide into a deck and greyed to the weather's grey. The sun and sky light them
// through their material (materials/cloud.material.wgsl), so dusk warms them and night darkens them by
// itself.
//
// Cheap at county scale: a cloud's own wrap, size and show/hide change slowly, so each tick only one
// in BEATS of them is looked at, in turn, stepped by BEATS ticks' worth. The turn is kept on the
// Clouds card, so every machine looks at the same clouds on the same tick.
//
// Runs in `act`, after systems/world.ts.
import type { Vec2 } from "../data/shapes";
import { hexOf } from "./light_colour";
import { sky } from "./world";

const C = pw.component("clouds");
const c: Record<string, PwField> = Object.fromEntries(["x0", "z0", "size", "fade", "wind", "heading", "clear", "grow", "beat"].map((n) => [n, C.property(n)]));
const K = pw.component("cloud");
const k: Record<string, PwField> = Object.fromEntries(["width", "height", "cover", "shown"].map((n) => [n, K.property(n)]));
const position = pw.vec3("transform", "position");
const scale = pw.vec3("transform", "scale");
const RAD = Math.PI / 180;
/** How fast a cloud comes out or goes, as a share a second. */
const EASE = 0.08;
/** How many ticks it takes to look at every cloud once. */
const BEATS = 8;

type Air = { at: Vec2; shift: Vec2; beat: number; x0: number; z0: number; size: number; fade: number; clear: number; swell: number; gloom: number; grey: number[] };
/** This tick's settings from the Clouds card, or null with none in the scene. */
let air: Air | null = null;

pw.registerSystem("cloud sky", { includeComponents: ["clouds"] }, ({ objects }) => {
  air = null;
  for (const o of objects) {
    // How far the sky has closed into a deck: systems/world.ts eases the weather from one to the next.
    const next = sky.air.cloudy;
    const h = o.get(c.heading) * RAD;
    const v = o.get(c.wind);
    const size = Math.max(1, o.get(c.size));
    // The wind moves the group. Once it has gone a whole square's width, it steps back by one and
    // every cloud steps forward by one, so nothing moves but the numbers stay small.
    const [gx, gy, gz] = o.get(position);
    let x = gx + Math.sin(h) * v * objects.dt;
    let z = gz - Math.cos(h) * v * objects.dt;
    const shift: Vec2 = [Math.abs(x) >= size ? Math.sign(x) * size : 0, Math.abs(z) >= size ? Math.sign(z) * size : 0];
    x -= shift[0];
    z -= shift[1];
    o.set(position, [x, gy, z]);
    const beat = (Math.round(o.get(c.beat)) + 1) % BEATS;
    o.set(c.beat, beat);
    air = {
      at: [x, z],
      shift,
      beat,
      x0: o.get(c.x0),
      z0: o.get(c.z0),
      size,
      fade: Math.max(1, o.get(c.fade)),
      clear: o.get(c.clear),
      swell: 1 + (o.get(c.grow) - 1) * next,
      gloom: next,
      grey: sky.air.grey,
    };
  }
});

const wrap = (v: number, lo: number, size: number) => lo + ((((v - lo) % size) + size) % size);

pw.registerSystem("clouds", { includeComponents: ["cloud"] }, ({ objects }) => {
  if (!air) return;
  // Each cloud is tinted on its own turn, with the rest of its look: a material value can't be read
  // back, so nothing remembers what it was given, and a player who joins, or a game that rewinds or
  // comes back into the county, has every cloud the weather's grey within BEATS ticks.
  const tint = hexOf(air.grey);
  const shifted = air.shift[0] !== 0 || air.shift[1] !== 0;
  const step = EASE * objects.dt * BEATS;
  let i = -1;
  for (const o of objects) {
    i++;
    if (!shifted && i % BEATS !== air.beat) continue;
    o.material.set("tint", tint);
    // Where it is in the world (the group's place plus its own), kept inside the square.
    const [px, py, pz] = o.get(position);
    const x = wrap(px + air.shift[0] + air.at[0], air.x0, air.size);
    const z = wrap(pz + air.shift[1] + air.at[1], air.z0, air.size);
    o.set(position, [x - air.at[0], py, z - air.at[1]]);

    // Out on a clear day if its cover is under the clear share; out under any cloud.
    const want = air.gloom > 0.5 || o.get(k.cover) < air.clear ? 1 : 0;
    const was = o.get(k.shown);
    const shown = was + Math.max(-step, Math.min(step, want - was));
    o.set(k.shown, shown);

    const edge = Math.min(x - air.x0, air.x0 + air.size - x, z - air.z0, air.z0 + air.size - z);
    const near = Math.max(0, Math.min(1, edge / air.fade));
    // Grown out from the middle: a smooth ease, so it swells rather than ticks up.
    const s = Math.max(0.001, shown * shown * (3 - 2 * shown) * near * air.swell);
    // A deck spreads more than it piles up: under full cloud they grow wide faster than tall.
    const up = Math.max(0.001, s / Math.sqrt(air.swell));
    o.set(scale, [o.get(k.width) * s, o.get(k.height) * up, o.get(k.width) * s]);
  }
});
