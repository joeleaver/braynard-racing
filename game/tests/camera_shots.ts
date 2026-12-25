// The camera that films a list of shots (systems/camera_shots.ts), in the scene "Promo: lineup": every cut lands on the
// first beat of a bar and on the tick that beat falls in, and the camera goes round the racers and karts, not through them.
import { BEATS } from "../data/beats/kick_up_the_dust";
import { LISTS } from "../data/shots";
import { facing, prepare, viewAt } from "../systems/shot_rules";
import { KART_EDGES, LINE_UP } from "./line_up_solid";

const SCENE = "Promo: lineup", LIST = LISTS["Line-up"];
/** The beats bars start on in the last minute of "Kick Up the Dust", from its beat file and by ear; 334 to 340 is a bar and a half. */
const BARS = [262, 266, 270, 274, 278, 282, 286, 290, 294, 298, 302, 306, 310, 314, 318, 322, 326, 330, 334, 340, 344, 348, 352, 356, 360, 364, 368, 372, 376, 380, 384, 388];
/** How near the camera may come to anything solid, in metres. */
const CLEAR = 0.12;
/** The least there may be between two karts, seen from above, in metres. */
const APART = 0.4;
/** The most the camera's step may change from one tick to the next, in metres: 1.2 m/s², an eighth of what a dropped thing gains. */
const LURCH = 1.2 / 3600;

const shotNow = (game) => game.object("Camera").get("camera_shots", "shot");
const song = (game, field) => game.object("Song").get("song_player", field);

function start(game) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: SCENE });
  game.run(10);
}

/** How far `eye` is above the highest thing within CLEAR of it, seen from above. */
function room([x, y, z]) {
  const { rows, cell, up } = LINE_UP;
  const i0 = (x - LINE_UP.x) / cell, k0 = (z - LINE_UP.z) / cell, reach = CLEAR / cell;
  let top = 0;
  for (let k = Math.max(0, Math.floor(k0 - reach)); k <= Math.min(rows.length - 1, k0 + reach); k++) {
    for (let i = Math.max(0, Math.floor(i0 - reach)); i <= Math.min(rows[k].length - 1, i0 + reach); i++) {
      const away = Math.hypot(Math.max(i - i0, i0 - i - 1, 0), Math.max(k - k0, k0 - k - 1, 0));
      if (rows[k][i] !== "." && away < reach) top = Math.max(top, parseInt(rows[k][i], 36) * up);
    }
  }
  return top === 0 ? Infinity : y - top;
}

test("every shot of the line-up starts on the first beat of a bar", () => {
  LIST.shots.forEach(({ name, at, keys }, i) => {
    if (!BARS.includes(at)) throw new Error(`"${name}" cuts in on beat ${at}, which starts no bar`);
    // Its move lasts until the next cut, so the camera never stands waiting for one.
    if (i + 1 < LIST.shots.length) expect(at + keys[keys.length - 1][0]).toBe(LIST.shots[i + 1].at);
  });
});

test("as the scene plays, each cut comes on the tick its beat falls in", (game) => {
  start(game);
  const cuts = [];
  let was = shotNow(game), before = song(game, "time");
  while (cuts.length < LIST.shots.length - 1 && game.tick < 4200) {
    game.run(1);
    const now = shotNow(game), time = song(game, "time");
    if (now !== was) cuts.push({ to: now, before, time });
    [was, before] = [now, time];
  }
  expect(cuts.map((c) => c.to)).toEqual(LIST.shots.slice(1).map((s) => s.name));
  cuts.forEach(({ to, before, time }, i) => {
    const beat = BEATS[LIST.shots[i + 1].at];
    // The card holds 32-bit numbers: a time is right to a hundredth of a millisecond.
    if (!(before < beat && beat <= time + 0.00002)) throw new Error(`the cut to "${to}" came at ${time.toFixed(3)} s; its beat is at ${beat} s`);
  });
});

test("the camera is where its shot puts it, with that shot's lens", (game) => {
  start(game);
  const film = prepare(LIST);
  for (let i = 0; i < 60; i++) {
    game.run(61);
    const cam = game.object("Camera"), lamp = game.object("Lamp"), view = viewAt(film, song(game, "beat"));
    view.eye.forEach((v, k) => expect(cam.position[k]).toBeCloseTo(v, 4));
    facing(view.eye, view.look).forEach((v, k) => expect(cam.rotation[k]).toBeCloseTo(v, 4));
    expect(cam.get("camera", "field_of_view")).toBeCloseTo(view.lens, 3);
    expect(lamp.get("light", "intensity")).toBe(view.lamp);
  }
});

test("the camera goes through no racer, kart or ground, and never lurches", () => {
  const film = prepare(LIST), tick = 1 / 28;
  LIST.shots.forEach(({ name, at, keys }, i) => {
    const long = keys[keys.length - 1][0];
    // Through its keys, and for the last one the whole of the sway after them.
    const ends = at + long + (i + 1 < LIST.shots.length ? -0.001 : LIST.after.every);
    for (let clock = at; clock < ends; clock += 0.125) {
      const { eye } = viewAt(film, clock), near = room(eye);
      if (near < CLEAR) throw new Error(`"${name}" at beat ${clock.toFixed(1)}: ${near.toFixed(2)} m over something it should clear by ${CLEAR}`);
      expect(eye[1]).toBeGreaterThan(0.08);
      if (clock === at || clock + tick > ends) continue;
      // How much the camera's step changes from one tick to the next.
      const a = viewAt(film, clock - tick).eye, b = viewAt(film, clock + tick).eye;
      eye.forEach((v, k) => expect(Math.abs(a[k] - 2 * v + b[k])).toBeLessThan(LURCH));
    }
  });
});

test("no two karts of the line-up stand too close", (game) => {
  start(game);
  const names = { "The Major": "Boat", Puddles: "Bathtub", Max: "Racer", Hettie: "Kart", Marmalade: "Scoop", Mabel: "Churn", Scraps: "Can Kart", Duvet: "Wheelbarrow" };
  const karts = Object.entries(names).map(([who, what]) => {
    const { position, rotation } = game.object(`${who}${who.endsWith("s") ? "'" : "'s"} ${what}`);
    const turn = 2 * Math.atan2(rotation[1], rotation[3]), c = Math.cos(turn), s = Math.sin(turn);
    return { who, at: position, edge: KART_EDGES[who].map(([x, z]) => [position[0] + c * x + s * z, position[2] - s * x + c * z]) };
  });
  karts.forEach((a, i) => {
    for (const b of karts.slice(i + 1)) {
      // None reaches 1.1 m from its middle.
      if (Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]) > 2.2 + APART) continue;
      let near = Infinity;
      for (const [x, z] of a.edge) for (const [u, v] of b.edge) near = Math.min(near, Math.hypot(x - u, z - v));
      if (near < APART) throw new Error(`${a.who}'s kart and ${b.who}'s are ${near.toFixed(2)} m apart; they should be at least ${APART}`);
    }
  });
});

test("a shot lights its lamp and no other does", () => {
  const film = prepare({ shots: [{ name: "a", at: 0, lamp: 500, keys: [[0, [0, 0, 0], [0, 0, -1], 30]] }, { name: "b", at: 4, keys: [[0, [0, 0, 0], [0, 0, -1], 30]] }] });
  expect(viewAt(film, 1).lamp).toBe(500);
  expect(viewAt(film, 4).lamp).toBe(0);
});

test("a shot runs through its keys, and stands still where it rests", () => {
  const film = prepare({ shots: [{ name: "a", at: 10, rest: [true, true], keys: [[0, [0, 0, 0], [0, 0, -1], 30], [2, [1, 2, 0], [0, 0, -1], 40], [4, [4, 0, 0], [0, 0, -1], 50]] }], after: { move: [1, 0, 0], every: 8 } });
  expect(viewAt(film, 0).eye).toEqual([0, 0, 0]);
  expect(viewAt(film, 12).eye[1]).toBeCloseTo(2, 6);
  expect(viewAt(film, 14).lens).toBeCloseTo(50, 6);
  expect(Math.abs(viewAt(film, 10.01).eye[0])).toBeLessThan(0.001);
  expect(Math.abs(viewAt(film, 13.99).eye[0] - 4)).toBeLessThan(0.001);
  // Out by the whole sway half-way round, and back where it began.
  expect(viewAt(film, 18).eye[0]).toBeCloseTo(5, 6);
  expect(viewAt(film, 22).eye[0]).toBeCloseTo(4, 6);
});
