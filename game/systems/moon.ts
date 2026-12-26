// The moon, the ring and the stars (components/moon.ts). The moon crosses the sky from its own rise to its own
// set; its light is on the same object, so it always comes from where the moon is. The stars turn once a day
// about the ring's pole.
//
// The sun lights the moon and the ring (Playweft's sky does that, phases and the ground's shadow on the ring
// included), so world.ts keeps a little sun on all night. But at dusk the sun's light and the cameras' exposure
// fall at different rates, and left alone both would burn out white just after sunset. `far lit` darkens their
// colour by as much as the sun outshines the exposure, so they hold one steady look from day to night. Two things still change it, as they
// should: cloud dims them both, and before dawn the sun passes to the ring's far side, so the ring fades into the
// dawn sky and is faint until mid-morning.
//
// Runs in `act`, after systems/world.ts and systems/exposure.ts.
import type { Vec3 } from "../data/shapes";
import { clearEV } from "./exposure";
import { linear, screen } from "./light_colour";
import { lightFrom, mul, sky } from "./world";

const M = pw.component("moon");
const m: Record<string, PwField> = Object.fromEntries(["rise", "set", "facing", "height", "lux"].map((n) => [n, M.property(n)]));
const intensity = pw.field("light", "intensity");
const rotation = pw.quat("transform", "rotation");
const RAD = Math.PI / 180;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

pw.registerSystem("moon", { includeComponents: ["moon", "light"] }, ({ objects }) => {
  if (sky.hour < 0) return;
  for (const o of objects) {
    // Over the sky from rise to set, then on round under the ground and back, never standing still. Its path is a
    // great circle, as the plane of the ring is, and meets the horizon where that does.
    const up = Math.max(1, Math.min(23, (((o.get(m.set) - o.get(m.rise)) % 24) + 24) % 24));
    const since = (((sky.hour - o.get(m.rise)) % 24) + 24) % 24;
    const t = since <= up ? since / up : 1 + (since - up) / (24 - up);
    const height = Math.atan(Math.tan(Math.min(85, o.get(m.height)) * RAD) * Math.sin(Math.PI * t)) / RAD;
    o.set(rotation, lightFrom(o.get(m.facing) - 90 + 180 * t, height));
    // Its light comes up as the sun goes and fades as the moon nears the horizon, so neither ever snaps on.
    const share = clamp01(Math.sin(height * RAD) * 6) * clamp01(-sky.sunHeight / 4);
    o.set(intensity, o.get(m.lux) * share * sky.air.sun);
  }
});

const F = pw.component("farLit");
const f = { tint: pw.text("farLit", "tint"), night: F.property("night"), day: F.property("day") };
const bodyColour = pw.text("sky_body", "color");
const ringColour = pw.text("sky_ring", "color");
const latitude = pw.field("sky_ring", "latitude");

/** The share of a colour that keeps a far thing at its card's look, with `light` lux of sun falling on it. */
function share(o: PwObject, light: number) {
  const dark = clamp01(-sky.sunHeight / 8);
  const look = o.get(f.day) + (o.get(f.night) - o.get(f.day)) * dark;
  // What sunlight would look as bright, at this exposure, as the noon sun does at the day's.
  const wanted = look * sky.noonLux * 2 ** (clearEV() - sky.dayEV);
  return Math.min(1, wanted / Math.max(1, light));
}
const tinted = (o: PwObject, by: number) => screen(linear(o.get(f.tint)).map((c) => c * by));

pw.registerSystem("far lit moon", { includeComponents: ["farLit", "sky_body"] }, ({ objects }) => {
  if (sky.hour < 0) return;
  for (const o of objects) o.set(bodyColour, tinted(o, share(o, sky.sunLux)));
});

pw.registerSystem("far lit ring", { includeComponents: ["farLit", "sky_ring"] }, ({ objects }) => {
  if (sky.hour < 0) return;
  for (const o of objects) {
    // The ring is flat, so it takes the sun by how squarely it meets it: near nothing when the sun is in its
    // plane. Even that out too, down to a glancing 0.1.
    const front = pw.rotateVector([0, 0, -1], o.get(rotation));
    const flat = Math.hypot(front[0], front[2]) || 1;
    const lat = o.get(latitude) * RAD;
    const pole = [(-front[0] / flat) * Math.cos(lat), Math.sin(lat), (-front[2] / flat) * Math.cos(lat)];
    const [az, h] = [sky.sunCompass * RAD, sky.sunHeight * RAD];
    const facing = pole[0] * Math.sin(az) * Math.cos(h) + pole[1] * Math.sin(h) - pole[2] * Math.cos(az) * Math.cos(h);
    o.set(ringColour, tinted(o, share(o, sky.sunLux * Math.max(0.1, Math.abs(facing)))));
  }
});

const S = pw.component("starTurn");
const s = { facing: S.property("facing"), pole: S.property("pole") };
pw.registerSystem("stars", { includeComponents: ["starTurn", "star_field"] }, ({ objects }) => {
  if (sky.hour < 0) return;
  for (const o of objects) {
    // The field's −Z laid along the pole, then turned about it, westward as the sun goes.
    const spin = (sky.hour / 24) * Math.PI;
    o.set(rotation, mul(lightFrom(o.get(s.facing) + 180, -o.get(s.pole)), [0, 0, Math.sin(spin), Math.cos(spin)]));
  }
});
