// The rules of the karts' lamps, without a game: when they are lit, who has the last word, and how bright a beam each
// throws on the road. Pure, and worked out from what every machine has, so every player sees the same lamps lit.

/** What the lamps need of the sky (systems/world.ts's `sky`): the hour (−1 for a scene with no time of day), the sun's height in degrees, how much of the air is fog, and what falls. */
export type LampSky = { hour: number; sunHeight: number; air: { fog: number; falls: string } };

/** The lamps come on as the sun sinks past this many degrees, and go off as it climbs past DAWN: apart, so they never flicker between. */
export const DUSK = 6;
export const DAWN = 8;
/** Not every driver reaches for the switch at once: the last comes on this many degrees of sun after the first. */
export const STRAGGLE = 1.4;
/** Fog this thick brings them on, and they stay until it has thinned to FOG_OFF. */
export const FOG_ON = 0.5;
export const FOG_OFF = 0.35;

/** Whether racer `n`'s lamps want to be lit by themselves, `lit` being whether they are. */
export function wanted(sky: LampSky, n: number, lit: boolean): boolean {
  if (sky.hour < 0) return false;
  if (sky.air.falls !== "") return true;
  if (sky.air.fog >= (lit ? FOG_OFF : FOG_ON)) return true;
  // Spread over the racers, in no order anyone would notice.
  const late = (((n * 3) % 8) / 7) * STRAGGLE;
  return sky.sunHeight < (lit ? DAWN : DUSK) - late;
}

/** Who has the lamps as they are: the dusk and the weather, or the player, on or off. */
export const AUTO = 0;
export const KEPT_ON = 1;
export const KEPT_OFF = 2;

/** Whose word the lamps are still under, now `seat` drives the kart (0: the game does) and `gave` drove it when the word was given: a
 * player's word goes with them, so a kart handed to the game or to somebody else is back to the dusk and the weather. */
export const heard = (by: number, seat: number, gave: number): number => (seat !== 0 && seat === gave ? by : AUTO);

/** The lamps this tick, from what they want of themselves (`auto`), how they were, and whether their switch was just pressed.
 * A player's word holds until the dusk or the dawn comes round to it, so lamps put off at noon still come on at night. */
export function switched(auto: boolean, by: number, lit: boolean, pressed: boolean): { lit: boolean; by: number } {
  const next = pressed ? !lit : by === AUTO ? auto : by === KEPT_ON;
  return { lit: next, by: next === auto ? AUTO : next ? KEPT_ON : KEPT_OFF };
}

const smooth = (v: number): number => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

/** How much of a player's beam a rival's is: a pack at full beam would light the road like day, and it is only
 * there to be seen by. */
export const RIVAL = 0.5;

/** The most a beam is lifted, in stops, to show as it does at night. */
export const LIFT = 5;

/** How bright a beam is for the light about, 1 being the night's: none by day, when it would light nothing you could see.
 * Through dusk the cameras are still stopped down for a brighter world, by `stops` more than at night, so it is lifted to
 * match, and looks the same on the road from the dusk on. */
export const against = (sunHeight: number, stops: number): number => smooth((DAWN + 1 - sunHeight) / 7) * 2 ** Math.max(0, Math.min(LIFT, stops));

/** A kart this near in front dims the beam that falls on it; one touching the bumper leaves DIPPED of it. */
export const DIP = 24;
export const DIPPED = 0.05;

/** How much of a beam is left on for another kart `ahead` metres in front of the lamps' kart and `side` metres off its line,
 * 0 to 1: its driver dips the lamps as it closes up, since full beam would wash the kart out white. It goes as the square of the distance,
 * as light does, so the kart in front is lit about the same however near it is. */
export function dip(ahead: number, side: number): number {
  if (ahead <= 0 || ahead >= DIP) return 1;
  // The bright middle of the beam, soft at the edge: a kart in the next lane is lit by less of it. From side on it comes in gently.
  const inBeam = smooth((1.6 + 0.16 * ahead - Math.abs(side)) / (1.5 + 0.08 * ahead)) * smooth(ahead);
  const left = DIPPED + (1 - DIPPED) * (ahead / DIP) ** 2;
  return 1 - inBeam * (1 - left);
}

/** A tail lamp's glow, 0 to 1: a little while the lamps are lit, all of it while the kart brakes, by day too. */
export const tail = (lit: boolean, braking: boolean): number => (braking ? 1 : lit ? 0.3 : 0);
