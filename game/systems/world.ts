// The time of day and the weather. The clock (a Daylight card on the sun, a directional light) runs
// from the game's own time, faster through the night; the sun is turned across the sky from the hour
// and dimmed toward sunrise and sunset, and under cloud, and the sky darkens on its own once it is
// down. The Weather card sets the fog and the haze, and the hour shapes them: a low mist at dawn, a
// warm dusty air at golden hour. The dev menu sets the hour, how fast it passes, the weather and the
// game's time scale, and in a shared game only the host's word counts: the world is everybody's.
// Every machine runs the same clock from the same cards, so a shared county shares its hour.
//
// The rest of the sky reads `sky` below: systems/exposure.ts, moon.ts, clouds.ts, cloud_light.ts and
// precipitation.ts. A change of weather eases in (`sky.air`), so the whole sky turns together.
//
// Runs in `act`.
import type { Quat } from "../data/shapes";
import { dev, host } from "./state";
import { sunColour } from "./light_colour";
import type { Weather } from "./weathers";
import { NO_WEATHER, TURN, WEATHERS, blend, weatherOf } from "./weathers";

/** This tick's sky, for the systems after this one. `hour` is −1 in a scene with no Daylight card. */
export const sky = {
  hour: -1,
  /** The sun's height above the horizon, in degrees: negative through the night. */
  sunHeight: 0,
  /** Its compass direction, clockwise from north (−Z). */
  sunCompass: 0,
  /** How far through the night it is, 0 at sunset to 1 at sunrise; 0 by day. */
  nightT: 0,
  /** When the sun comes up and goes down, in hours. */
  sunrise: 6,
  sunset: 20,
  /** The weather asked for, a row of systems/weathers.ts; −1 with no Weather card. */
  weather: -1,
  /** The sky as it is this tick, eased from the last weather to this one (weathers.ts `blend`). */
  air: NO_WEATHER,
  /** The Weather card's flat cloud light at midday, in cd/m². */
  fill: 0,
  /** The sun's light this tick before the weather dims it, and at midday, in lux. */
  sunLux: 0,
  noonLux: 100000,
  /** The sun card's exposure and night-sky values (components/daylight.ts). */
  dayEV: 15,
  nightEV: 3.5,
  nightSky: 0.004,
};

const W = pw.component("weather");
const w: Record<string, PwField> = Object.fromEntries(
  ["kind", "was", "turn", "fill", "clearView", "overcastView", "fogView", "rainView", "snowView", "thins", "fogThins"].map((n) => [n, W.property(n)]),
);
const visibility = pw.field("fog", "visibility");
const thins = pw.field("fog", "thins");
const haze = pw.field("sky", "haze");

const said = (events: readonly PwHeard[], what: string) => events.filter((e) => e.what === what && e.seat === host());

/**
 * How much of the day's light there is with the sun `height` degrees up: all of it once the sun is about
 * 20° up. Below the horizon it keeps some, fading out by 12° down: the planet already hides the sun from
 * the ground, and that light is what the sky's twilight glow is scattered from.
 */
function daylightShare(height: number) {
  if (height > 0) return Math.max(0.25, Math.min(1, Math.sin((height * Math.PI) / 180) * 3));
  return 0.25 * Math.max(0, 1 + height / 12) ** 2;
}

// A new kind of weather turns in over TURN's time. Asked for another before it has turned, it turns on
// from whichever of the two the sky was nearer, so the sky jumps by at most half a turn.
pw.registerSystem("weather", { includeComponents: ["weather", "fog"], events: ["dev"] }, ({ objects, events }) => {
  sky.weather = -1;
  sky.air = NO_WEATHER;
  for (const o of objects) {
    for (const e of said(events, "weather")) {
      const next = Math.max(0, Math.min(WEATHERS.length - 1, Math.round(e.n)));
      const kind = o.get(w.kind);
      if (next === kind) continue;
      if (o.get(w.turn) >= 0.5) o.set(w.was, kind);
      o.set(w.kind, next);
      o.set(w.turn, o.get(w.was) === next ? 1 : 0);
    }
    const turn = Math.min(1, Math.max(0, o.get(w.turn)) + TURN * objects.dt);
    o.set(w.turn, turn);
    sky.weather = o.get(w.kind);
    sky.fill = o.get(w.fill);
    sky.air = blend(weatherOf(o.get(w.was)), weatherOf(sky.weather), turn, (name) => o.get(w[name]));
    dev.weather = sky.weather;
  }
});

const D = pw.component("daylight");
const d: Record<string, PwField> = Object.fromEntries(
  ["hour", "speed", "nightRush", "sunrise", "sunset", "noonHeight", "facing", "lux", "nightLux", "width", "dayEV", "nightEV", "nightSky"].map((n) => [n, D.property(n)]),
);
const intensity = pw.field("light", "intensity");
const sourceAngle = pw.field("light", "source_angle");
const colour = pw.text("light", "color");
const rotation = pw.quat("transform", "rotation");
const RAD = Math.PI / 180;
/** How the sun's unseen way round through the night is eased: above 1 it stays longer on the sunset side. */
const NIGHT_LAG = 1.4;

/** q · r, both [x, y, z, w]. */
export function mul(q: Quat, r: Quat): Quat {
  const [ax, ay, az, aw] = q;
  const [bx, by, bz, bw] = r;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

/** The rotation that makes a directional light (shining along its −Z) come from `compass` degrees
 * clockwise from north, `height` degrees above the horizon. */
export function lightFrom(compass: number, height: number): Quat {
  const yaw = (180 - compass) * RAD;
  const pitch = -height * RAD;
  return mul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)]);
}

pw.registerSystem("daylight", { includeComponents: ["daylight", "light"], events: ["dev"] }, ({ objects, events }) => {
  sky.hour = -1;
  for (const e of said(events, "speed")) pw.time.scale = Math.max(0, Math.min(10, e.n));
  for (const o of objects) {
    for (const e of said(events, "time")) o.set(d.hour, ((e.n % 24) + 24) % 24);
    for (const e of said(events, "clock")) o.set(d.speed, Math.max(0, e.n));
    // The day runs from sunrise to sunset, held between 1 and 23 hours: a day with no length, or no
    // night, would divide by nothing below, and the sun's turn is game state.
    const rise = ((o.get(d.sunrise) % 24) + 24) % 24;
    const day = Math.max(1, Math.min(23, (((o.get(d.sunset) - rise) % 24) + 24) % 24));
    const set = (rise + day) % 24;
    const was = o.get(d.hour);
    // The clock: game hours per real minute, of the game's own (scaled) time, and faster from half an
    // hour after sunset to half an hour before sunrise, so a night passes quicker than a day. Frozen
    // game time holds it, and the weather's turn with it.
    const dark = (was - rise + 24) % 24 > day + 0.5 && (was - rise + 24) % 24 < 23.5;
    const rate = o.get(d.speed) * (dark ? Math.max(1, o.get(d.nightRush)) : 1);
    const hour = (((was + (rate * objects.dt) / 60) % 24) + 24) % 24;
    o.set(d.hour, hour);
    dev.hour = hour;

    // Up from the sunrise side, over the midday sun's direction, down on the sunset side; below the
    // horizon through the night, on round the far side of the sky (opposite the midday sun at midnight)
    // and back to the sunrise side. It lingers under the sunset for the first half of the night (NIGHT_LAG),
    // out of sight, so it lights the moon and the ring from the side and they stay round to look at.
    const t = ((hour - rise + 24) % 24) / day;
    const up = t <= 1;
    const nightT = up ? 0 : ((hour - set + 24) % 24) / (24 - day);
    const height = up ? o.get(d.noonHeight) * Math.sin(Math.PI * t) : -20 * Math.sin(Math.PI * nightT);
    const compass = o.get(d.facing) - 90 + 180 * (up ? t : 1 + nightT ** NIGHT_LAG);
    o.set(rotation, lightFrom(compass, height));
    // A little is kept on all night for the moon and the ring, which are beyond the air and still see the sun.
    // Playweft hides a sun that is below the horizon from the ground and the clouds, so nothing else gets it but a trace in the sky's glow.
    const lux = Math.max(o.get(d.nightLux), o.get(d.lux) * daylightShare(height));
    o.set(intensity, lux * sky.air.sun);
    o.set(colour, sunColour(height));
    // Under cloud the light comes from a wide bright patch of sky, not a disc: its shadows go soft.
    o.set(sourceAngle, Math.max(o.get(d.width), sky.air.spread));

    sky.hour = hour;
    sky.sunHeight = height;
    sky.sunCompass = compass;
    sky.nightT = nightT;
    sky.sunLux = lux;
    sky.noonLux = o.get(d.lux);
    sky.sunrise = rise;
    sky.sunset = set;
    sky.dayEV = o.get(d.dayEV);
    sky.nightEV = o.get(d.nightEV);
    sky.nightSky = o.get(d.nightSky);
  }
});

/** 0 outside, rising to 1 at `peak` and back to 0, over `half` hours either side (wrapping at 24). */
function around(hour: number, peak: number, half: number) {
  const off = Math.abs(((hour - peak + 36) % 24) - 12);
  return Math.max(0, 1 - off / half) ** 2;
}

// The air: the weather's fog, a low mist round sunrise that burns off by mid-morning, and a warmer,
// dustier air through golden hour. The fog's colour is lit by the sun and sky, so it turns amber at
// dusk and dark at night by itself.
let mist = 0;
let dust = 0;
pw.registerSystem("air", { includeComponents: ["weather", "fog"] }, ({ objects }) => {
  mist = 0;
  dust = 0;
  if (sky.hour >= 0) {
    mist = around(sky.hour, sky.sunrise + 0.5, 2.5);
    dust = around(sky.hour, sky.sunset - 1.5, 2);
  }
  // Fog is its own air: the dawn mist doesn't thin it further.
  const morning = mist * (1 - sky.air.fog);
  for (const o of objects) {
    o.set(visibility, sky.air.view * (1 - 0.7 * morning));
    o.set(thins, sky.air.lift * (1 - 0.5 * morning));
  }
});

// The air thickens with the weather, and with the dawn mist and the evening dust.
pw.registerSystem("weather sky", { includeComponents: ["sky"] }, ({ objects }) => {
  if (sky.weather < 0) return;
  for (const o of objects) o.set(haze, sky.air.haze * (1 + 0.8 * mist + 0.4 * dust));
});
