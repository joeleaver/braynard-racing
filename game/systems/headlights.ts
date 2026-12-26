// The karts' lamps (components/kart_lights.ts): lit at dusk, in fog and in rain, or as their player says with the lamps'
// button. Every lit kart's lamps glow and throw a real light on the road. Only the players' own cast shadows: the engine
// gives them to the four spots nearest the camera, and one that gains or loses its place jumps, as can still happen with
// more than four players close together. Anyone's beam dips for a
// kart close in front (systems/headlight_rules.ts).
//
// Runs in `act`, after the sky and the karts' asks. It rewinds with the game.
import { headingOf } from "./axes";
import { clearEV } from "./exposure";
import { dev } from "./state";
import { put } from "./put";
import { RIVAL, against, dip, heard, switched, tail, wanted } from "./headlight_rules";
import { sky } from "./world";

const L = pw.component("kart_lights");
const state = { lit: L.property("lit"), by: L.property("by"), whose: L.property("whose"), held: L.property("held"), shows: L.property("shows"), beat: L.property("beat") };
const beamOf = pw.object("kart_lights", "beam");
const FRONT = ["lens1", "lens2", "halo1", "halo2"].map((n) => pw.object("kart_lights", n));
const BACK = ["tail1", "tail2"].map((n) => pw.object("kart_lights", n));
const button = pw.action("drive", "lamps");
const racer = pw.field("kart", "racer");
const human = pw.field("kart", "human");
const brakeAsk = pw.field("kart", "brakeAsk");
const speed = pw.field("kart", "speed");
const position = pw.vec3("transform", "position");

type Place = [number, number, number];

/** Where every kart is, as last looked at. */
let karts: Place[] = [];

/** How bright a beam is for the light about this tick (`against`). */
const inThisLight = (): number => (sky.hour < 0 ? 0 : against(sky.sunHeight, clearEV() - sky.nightEV));

function glow(lamp: PwObject | null, on: number): void {
  if (lamp !== null && lamp.exists) lamp.material.set("on", on);
}

/** Everything here but the players' switches is worked out once in this many ticks: nobody can see a lamp be a fifteenth of
 * a second late, and it costs a quarter as much. */
const EVERY = 4;
/** What a lamp's glass was given can't be read back, so a player who joins, or a game that rewinds, could be left with the
 * wrong glow: each kart's lamps are told again, a kart at a time, once in this many ticks (ROUND / EVERY karts at most). */
const ROUND = 64;
let due = false;
/** Whether a player pressed their switch this tick: a beam it puts out is seen to then as well. */
let switchedNow = false;

/** Whether the player of this kart, on `seat`, has just pressed the lamps' button. */
function pressed(kart: PwObject, seat: number): boolean {
  // Typing in a menu is not reaching for the switch.
  const down = !dev.inMenu.has(seat) && kart.get(button) === true;
  const fresh = down && kart.get(state.held) === 0;
  put(kart, state.held, down ? 1 : 0);
  return fresh;
}

/** One kart's lamps, lit or not, as this tick has them; `seat` is its player, 0 for a rival. `again` tells the glass whatever it was told. */
function see(kart: PwObject, seat: number, press: boolean, again: boolean, dark: number): void {
  const was = kart.get(state.lit) === 1;
  const now = switched(wanted(sky, kart.get(racer), was), heard(kart.get(state.by), seat, kart.get(state.whose)), was, press);
  put(kart, state.whose, seat);
  put(kart, state.lit, now.lit ? 1 : 0);
  put(kart, state.by, now.by);

  const beam = kart.get(beamOf);
  if (beam !== null && beam.exists) {
    const throws = now.lit && dark > 0;
    if (beam.active !== throws) beam.active = throws;
  }

  const braking = kart.get(brakeAsk) > 0.1 && kart.get(speed) > 0.5;
  const shows = (now.lit ? 1 : 0) + (braking ? 2 : 0);
  if (!again && kart.get(state.shows) === shows) return;
  for (const lamp of FRONT) glow(kart.get(lamp), now.lit ? 1 : 0);
  for (const lamp of BACK) glow(kart.get(lamp), tail(now.lit, braking));
  put(kart, state.shows, shows);
}

pw.registerSystem("lamps", { includeComponents: ["kart", "kart_lights", "controls"] }, ({ objects }) => {
  // Counted on the first kart's card, so every machine is on the same beat.
  let beat = -1;
  for (const kart of objects) {
    beat = kart.get(state.beat);
    kart.set(state.beat, (beat + 1) % ROUND);
    break;
  }
  due = beat % EVERY === 0;
  switchedNow = false;
  const dark = inThisLight();
  let n = 0;
  for (const kart of objects) {
    const seat = kart.get(human);
    const press = seat !== 0 && pressed(kart, seat);
    if (due || press) see(kart, seat, press, n * EVERY === beat, dark);
    if (press) switchedNow = true;
    n++;
  }
});

// Every kart, whether or not it has lamps of its own: a beam dips for any of them.
pw.registerSystem("lamps_ahead", { includeComponents: ["kart"] }, ({ objects }) => {
  if (!due) return;
  karts = [];
  for (const kart of objects) karts.push(kart.get(position));
});

const rotation = pw.quat("transform", "rotation");

/** How far the lamps of the kart at `from`, heading `heading`, are dipped for whoever is nearest in front, 0 to 1. */
function dipped(from: Place, heading: number): number {
  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  let least = 1;
  for (const at of karts) {
    const x = at[0] - from[0];
    const z = at[2] - from[2];
    // Itself is 0 ahead, which dips nothing.
    least = Math.min(least, dip(x * fx + z * fz, x * fz - z * fx));
  }
  return least;
}

const kartOf = pw.object("kart_beam", "kart");
const lumens = pw.field("kart_beam", "lumens");
const intensity = pw.field("light", "intensity");
const shadows = pw.field("light", "shadows");

// A beam that is off is left out from the tick after it is switched off, and one just lit comes in the tick after.
pw.registerSystem("beams", { includeComponents: ["kart_beam", "light"] }, ({ objects }) => {
  // Both are this tick's own: the lamps above have just set them.
  if (!due && !switchedNow) return;
  const dark = inThisLight();
  for (const beam of objects) {
    if (!beam.active) {
      // Just switched off. Left dark, so when it is next lit it can't show for a moment as bright as it was in another light.
      put(beam, intensity, 0);
      continue;
    }
    // Between times, a press is only for the beam it puts out: where the karts are was last looked at some ticks ago.
    if (!due) continue;
    const kart = beam.get(kartOf);
    if (kart === null || !kart.exists) continue;
    const own = kart.get(human) !== 0;
    const at: Place = kart.get(position);
    const share = dark * (own ? 1 : RIVAL) * dipped(at, headingOf(kart.get(rotation)));
    // In steps too small to see: a write costs more than a look, and a parted pack changes a little every tick.
    put(beam, intensity, (Math.round(share * 64) / 64) * beam.get(lumens));
    // The engine tells a switch as true or false, or as the number it was last set to, and takes only a number.
    if (Boolean(beam.get(shadows)) !== own) beam.set(shadows, own ? 1 : 0);
  }
});
