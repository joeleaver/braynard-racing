// The birds in the sky (components/birds.ts): one transform a tick for each soaring bird or whole flock, by the rules in
// systems/bird_rules.ts. Their wings, and the starlings' swirl, are their material's
// (materials/bird.material.wgsl, materials/starlings.material.wgsl). What they are doing is kept on
// their card and in their transform, so every machine has the same birds.
//
// A look at a field or a write costs about as much as all a bird's sums, so there are as few as can be: how a kind flies
// is data/birds.ts, not the card; which way a bird goes and how fast it turns are read back from its own rotation; and a
// size is written only as it changes.
//
// Runs in `act`, after systems/world.ts, whose sky says when they are out.
import { BIRDS } from "../data/birds";
import { GONE, crossAt, crossingAt, facing, heightAt, isOut, leanOf, sizeAt, soar, startSoaring, swarmAt, turningBy } from "./bird_rules";
import { sky } from "./world";
import type { Circling, Crossing, Swarming } from "../data/birds";
import type { Soaring } from "./bird_rules";

const B = pw.component("birds");
const kind = pw.choice("birds", "kind"), phase = B.property("phase"), first = B.property("first"), clockOf = B.property("clock"), crossingOf = B.property("crossing");
const position = pw.vec3("transform", "position"), rotation = pw.quat("transform", "rotation"), scale = pw.vec3("transform", "scale");

/** How far under its home a bird waits, in metres: out of every camera's sight, so the engine draws nothing of it. A flock of
 * thousands costs as much to draw at no size as at full size. */
const UNDER = 3000;

/** Each circling card's kind and phase together, made once: a copy a tick would cost more than flying the bird. */
const cards: Record<string, Map<number, Soaring>> = {};
for (const name in BIRDS) cards[name] = new Map();
function cardOf(name: string, bird: Circling, at: number): Soaring {
  let card = cards[name].get(at);
  if (card === undefined) cards[name].set(at, (card = { ...bird, phase: at }));
  return card;
}

pw.registerSystem("birds", { includeComponents: ["birds"] }, ({ objects }) => {
  for (const o of objects) {
    const name = o.get(kind);
    const card = BIRDS[name];
    if (card.flies !== "circles") cross(o, card, objects.dt);
    else circle(o, cardOf(name, card, o.get(phase)), objects.dt);
  }
});

function circle(o: PwObject, card: Soaring, dt: number) {
  const was = o.get(clockOf), starts = was < 0, clock = starts ? 0 : was + dt;
  const out = isOut(card, sky), [x, , z] = o.get(position);
  const bird = starts ? startSoaring(card, clock, out) : soar({ x, z, ...turningBy(card, o.get(rotation)) }, card, clock, out, dt);
  o.set(clockOf, clock);
  const away = Math.hypot(bird.x, bird.z), size = sizeAt(card, away);
  // One that waits out of sight has nothing more to say, once it is there.
  if (!starts && bird.x === x && bird.z === z && size === GONE) return;
  o.set(position, [bird.x, size === GONE ? -UNDER : heightAt(card, clock, away), bird.z]);
  o.set(rotation, facing(bird.heading, leanOf(card, bird.turn)));
  if (starts || size !== sizeAt(card, Math.hypot(x, z))) o.set(scale, [size, size, size]);
}

/** A flock that comes now and then: it crosses, or goes from one place to another. */
function cross(o: PwObject, card: Crossing | Swarming, dt: number) {
  const was = o.get(clockOf), starts = was < 0, clock = starts ? Math.max(0, o.get(first)) : was + dt;
  const { crossing, since } = crossingAt(card, clock);
  // Whether one comes is settled as it sets out: one on its way goes on, and is out of sight before long.
  const setsOut = starts || crossingAt(card, was).crossing !== crossing;
  const on = setsOut ? (isOut(card, sky) ? crossing : -1) : o.get(crossingOf);
  o.set(clockOf, clock);
  if (setsOut) o.set(crossingOf, on);
  const at = on !== crossing ? null : card.flies === "swarms" ? swarmAt(card, crossing, since) : crossAt(card, crossing, since);
  if (!at) {
    // A transform holds its numbers a little rounded, so not `!== GONE`.
    if (o.get(scale)[0] > 2 * GONE) {
      o.set(scale, [GONE, GONE, GONE]);
      o.set(position, [0, -UNDER, 0]);
    }
    return;
  }
  const size = card.flies === "swarms" ? 1 : sizeAt(card, at.away);
  o.set(position, [at.x, size === GONE ? -UNDER : at.y, at.z]);
  o.set(rotation, facing(at.heading, 0));
  // It was a tick's way further along or back: the size is the same all through the middle of a crossing.
  if (setsOut || size !== 1 || (card.flies === "crosses" && at.away + card.speed * dt > card.far - card.fade)) o.set(scale, [size, size, size]);
}
