// The kinds of weather, and what each does to the sky. The Weather card's `kind` picks one (the dev
// menu's World page sets it), and systems/world.ts eases the sky from the last kind to it with
// `blend` below; exposure.ts, moon.ts, clouds.ts, cloud_light.ts and precipitation.ts read that
// blend as `sky.air`, so a new kind is one row.
//
//   sun    how much of the sun (and the moon) gets through
//   haze   the sky's haze, before the dawn mist and evening dust thicken it
//   dull   EV taken off the day exposure, so a dull day reads dull without going dark
//   view   which of the Weather card's distances you see to
//   lift   which of its heights the haze thins by
//   fill   how much of the Weather card's flat grey `fill` light it adds: the light from a cloud deck,
//          which comes from all over the sky and casts no shadow, so the dimmed sun's shadows go soft
//   spread how wide the sun looks through it, in degrees: wide under cloud, so its shadows go soft
//          (Playweft draws no wider than 10°)
//   cloudy whether every cloud comes out, swollen into a deck
//   grey   the clouds' colour under it, from white on a clear day
//   falls  what falls from it: a Precipitation card with this `falls` plays (components/precipitation.ts)
export type Weather = {
  name: string;
  sun: number;
  haze: number;
  fill: number;
  spread: number;
  dull: number;
  view: "clearView" | "overcastView" | "fogView" | "rainView" | "snowView";
  lift: "thins" | "fogThins";
  cloudy: boolean;
  grey: number[];
  falls: string;
};
export const WEATHERS: Weather[] = [
  { name: "Clear", sun: 1, haze: 1.3, fill: 0, spread: 0, dull: 0, view: "clearView", lift: "thins", cloudy: false, grey: [1, 1, 1], falls: "" },
  { name: "Overcast", sun: 0.15, haze: 8, fill: 1.2, spread: 10, dull: 1.9, view: "overcastView", lift: "thins", cloudy: true, grey: [0.62, 0.65, 0.7], falls: "" },
  { name: "Fog", sun: 0.25, haze: 8, fill: 0.9, spread: 10, dull: 1.6, view: "fogView", lift: "fogThins", cloudy: true, grey: [0.8, 0.82, 0.84], falls: "" },
  { name: "Rain", sun: 0.08, haze: 10, fill: 0.8, spread: 10, dull: 1.7, view: "rainView", lift: "thins", cloudy: true, grey: [0.46, 0.49, 0.54], falls: "rain" },
  { name: "Snow", sun: 0.15, haze: 10, fill: 1.4, spread: 10, dull: 2.2, view: "snowView", lift: "thins", cloudy: true, grey: [0.78, 0.8, 0.84], falls: "snow" },
];

/** The weather of kind `n`, clamped to the table; clear for no Weather card (−1). */
export const weatherOf = (n: number) => WEATHERS[Math.max(0, Math.min(WEATHERS.length - 1, Math.round(n)))];

/** How much of a change of weather passes in a second: about twelve seconds from one to the next. */
export const TURN = 0.08;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The sky part of the way from weather `a` to weather `b`, `t` from 0 to 1, eased in and out. `view`
 * and `lift` are the distances themselves, read from the Weather card `card` (a get by field name), and
 * blended by ratio, so fog closes in as evenly as it lifts. `fog` is how much of it is the Fog kind's
 * own air, and `cloudy` how far the clouds have closed into a deck. What falls changes half way.
 */
export function blend(a: Weather, b: Weather, t: number, card: (name: Weather["view"] | Weather["lift"]) => number) {
  const s = t * t * (3 - 2 * t);
  const view = (w: Weather) => Math.max(1, card(w.view));
  const lift = (w: Weather) => Math.max(1, card(w.lift));
  return {
    sun: lerp(a.sun, b.sun, s),
    haze: lerp(a.haze, b.haze, s),
    fill: lerp(a.fill, b.fill, s),
    spread: lerp(a.spread, b.spread, s),
    dull: lerp(a.dull, b.dull, s),
    view: view(a) * (view(b) / view(a)) ** s,
    lift: lift(a) * (lift(b) / lift(a)) ** s,
    fog: lerp(a.name === "Fog" ? 1 : 0, b.name === "Fog" ? 1 : 0, s),
    cloudy: lerp(a.cloudy ? 1 : 0, b.cloudy ? 1 : 0, s),
    grey: a.grey.map((g, i) => lerp(g, b.grey[i], s)),
    falls: t < 0.5 ? a.falls : b.falls,
  };
}

/** The sky with no Weather card: a clear day, with no fog to set. */
export const NO_WEATHER = blend(WEATHERS[0], WEATHERS[0], 1, () => 1);
