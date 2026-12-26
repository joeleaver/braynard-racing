// Racers who live while they drive (components/racer_life.ts): they steer, lean and look into the corner, more in a
// drift, and react when they pass somebody, are passed or are spun out. The rules are systems/racer_rules.ts.
//
// - It only reads the karts and only sets the animators of the racer and of the kart's body (whose steering wheel turns by
//   the same number, so the hands stay on it): it never changes how a kart drives.
// - Only racers who have the card count: nobody reacts to one who has none.
// - Everything it goes by is on the cards, so every machine shows the same. A card is read once and only what changed is
//   written, as there are eight of them every tick.
// - `begin` is the one place a reaction starts: a voice line goes there, or watches `count` on the card.
//
// Runs in `act`, after the karts have been asked to steer and hits have been dealt (script.ts), so the pose is this tick's.
import { NOTHING, PASS, PASSED, QUIET, SAME, SPIN, cutShort, ease, passesFor, reacts, sideOf, toward, turnFor, wasPut } from "./racer_rules";
import { waits } from "./kart";
import type { RacerKart } from "./racer_rules";

/** A racer's card as it was read: each number by its name in FIELDS. */
type Card = Record<string, number>;
/** What `look` tells of a kart: `moved`, whether it was put somewhere else. */
type Seen = RacerKart & { moved: boolean };

const L = pw.component("racer_life");
const FIELDS = ["passFor", "passedFor", "spinFor", "turn", "tail", "nod", "reaction", "side", "about", "count", "at", "quiet", "aboutFor", "act", "spinning", "front", "back", "known", "x", "y", "z", "speed", "spun"].map((n): [string, PwField] => [n, L.property(n)]);
const kartOf = pw.object("racer_life", "kart");
const bodyOf = pw.object("racer_life", "body");
const k = Object.fromEntries(["racer", "human", "steerAsk", "driftDir", "speed", "parked"].map((n): [string, PwField] => [n, pw.field("kart", n)]));
const spun = pw.field("kart_items", "spun");
const position = pw.vec3("transform", "position");
const rotation = pw.quat("transform", "rotation");

/** How quickly the hands follow the stick, the tail follows them, and the head settles; shares of the way in a second. */
const HANDS = 9, TAIL = 4, HEAD = 7;
/** The change of speed that throws the head all the way, in m/s². */
const THROWN = 14;
/** Seconds a reaction takes to come in over the driving and to go again. */
const IN = 0.12, OUT = 0.3;
const NAMES: Record<number, string> = { [PASS]: "pass", [PASSED]: "passed" };
const LASTS: Record<number, string> = { [PASS]: "passFor", [PASSED]: "passedFor", [SPIN]: "spinFor" };
/** The numbers the racer's animator is given, each by its name on the card. */
const SHOWN = ["turn", "tail", "nod", "act", "spinning"];
/** Slower than this a kart goes the way it faces, in m/s. */
const STILL = 1;

/** What the rules know of a racer's kart this tick; `card` is the racer's card as it was. */
function look(kart: PwObject, card: Card): Seen {
  const at = kart.get(position);
  const v = kart.rigidBody.velocity;
  const go = Math.hypot(v[0], v[2]) > STILL ? v : pw.rotateVector([0, 0, -1], kart.get(rotation));
  const long = Math.hypot(go[0], go[2]) || 1;
  const moved = card.known === 0 || wasPut([card.x, card.y, card.z], at);
  const human = kart.get(k.human);
  return {
    // The game's own racers are all different; two players may drive the same one.
    who: human > 0 ? 8 + human : kart.get(k.racer),
    at, way: [go[0] / long, go[2] / long], moved,
    speed: kart.get(k.speed), spinning: kart.get(spun) > 0, out: moved || kart.get(k.parked) > 0,
  };
}

/** A reaction starts, to `kind`; the other kart, if there is one, is on `side`. */
function begin(me: PwObject, card: Card, kind: number, side: number) {
  card.reaction = kind;
  card.at = 0;
  card.side = side;
  card.count += 1;
  me.animator.fire(kind === SPIN ? "spin" : `${NAMES[kind]}_${side < 0 ? "l" : "r"}`);
}

/**
 * The reaction playing goes on, or is over: at its end, or when the kart was put somewhere else, as at a race's start. A
 * spin-out is over as well when the kart's spin is cut short (`left` of it now), as when it is put back on the road.
 */
function goOn(card: Card, moved: boolean, left: number, dt: number) {
  card.quiet = Math.max(0, card.quiet - dt);
  card.aboutFor = Math.max(0, card.aboutFor - dt);
  if (moved) card.reaction = card.quiet = card.aboutFor = 0;
  if (card.reaction === NOTHING) return;
  card.at += dt;
  const cut = card.reaction === SPIN && cutShort(card.spun, left, dt);
  if (!cut && card.at < card[LASTS[card.reaction]]) return;
  card.reaction = NOTHING;
  card.quiet = QUIET;
}

/** The passes of this tick: the nearest worth a reaction gets it, unless a hit has. One between two who just had one keeps them quiet. */
function passBy(me: PwObject, card: Card, seen: Seen[], i: number, hit: boolean) {
  const { passes, front, back } = passesFor(seen, i, card.front, card.back);
  card.front = front;
  card.back = back;
  if (hit) return;
  for (const { kind, other } of passes) {
    const { who } = seen[other];
    if (reacts(card, kind, who)) {
      begin(me, card, kind, sideOf(seen[i], seen[other]));
      card.about = who;
      card.aboutFor = SAME;
    } else if (who === card.about) card.aboutFor = SAME;
  }
}

/** What the animators are to show: the steering, what follows from it, and how much of a reaction lies over it. */
function pose(card: Card, kart: PwObject, seen: Seen, dt: number) {
  const playing = card.reaction !== NOTHING && card.at < card[LASTS[card.reaction]] - OUT;
  const weight = (now: number, on: boolean) => toward(now, on ? 1 : 0, 1 / (on ? IN : OUT), dt);
  card.act = weight(card.act, playing && card.reaction !== SPIN);
  card.spinning = weight(card.spinning, playing && card.reaction === SPIN);
  // While the kart waits, as for the lights, its wheels stay straight whatever its driver asks, and so do the hands.
  const steer = waits(kart) ? 0 : kart.get(k.steerAsk);
  card.turn = ease(card.turn, turnFor(steer, kart.get(k.driftDir), seen.spinning), HANDS, dt);
  card.tail = ease(card.tail, -card.turn / 2, TAIL, dt);
  const push = seen.moved ? 0 : (seen.speed - card.speed) / dt / THROWN;
  card.nod = ease(card.nod, Math.max(-1, Math.min(1, push)), HEAD, dt);
}

pw.registerSystem("racer life", { includeComponents: ["racer_life", "animator"] }, ({ objects }) => {
  const dt = objects.dt;
  if (dt === 0) return;
  const racers: { me: PwObject; kart: PwObject; was: Card; card: Card }[] = [];
  for (const me of objects) {
    const kart = me.get(kartOf);
    if (kart === null || !kart.exists) continue;
    const was = Object.fromEntries(FIELDS.map(([name, field]) => [name, me.get(field)]));
    racers.push({ me, kart, was, card: { ...was } });
  }
  const seen = racers.map(({ kart, card }) => look(kart, card));
  racers.forEach(({ me, kart, was, card }, i) => {
    const left = kart.get(spun), { at, speed } = seen[i];
    goOn(card, seen[i].moved, left, dt);
    const hit = left > card.spun;
    if (hit) begin(me, card, SPIN, 1);
    passBy(me, card, seen, i, hit);
    pose(card, kart, seen[i], dt);
    Object.assign(card, { known: 1, x: at[0], y: at[1], z: at[2], speed, spun: left });
    for (const [name, field] of FIELDS) if (card[name] !== was[name]) me.set(field, card[name]);
    for (const name of SHOWN) if (card[name] !== was[name]) me.animator.set(name, card[name]);
    if (card.turn !== was.turn) {
      const body = me.get(bodyOf);
      if (body !== null && body.exists) body.animator.set("turn", card.turn);
    }
  });
});
