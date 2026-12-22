// The radio in free roam (systems/radio.ts): the controls, the card's timer, the songs in turn, what is
// remembered. The songs' order is tests/radio.ts. Two players with a station each need a capture: the
// county's seats share a name (the Player blueprint's), and a test finds an object only by a name of its own.
import { STATIONS, GAP, CARD_FOR, songAt } from "../data/radio";
import { startRace } from "./driver";

const TICKS = 60;
/** The race card's phase in a race (systems/state.ts). */
const RACING = 1;
/** A small free-roam scene with one seat. */
const SMALL = "Scratch: Map";

/** Go to a free-roam scene (systems/test_scene.ts); the run starts in the title's. */
function roam(game, scene = SMALL) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: scene });
  game.run(10);
}
/** A field of a player's seat card. */
const seat = (game, field, n = 1) => game.object(`Seat ${n}`).get("seat", field);
const press = (game, button, n = 1) => {
  game.press(n, "drive", button);
  game.run(2);
};

test("the d-pad steps round the stations, and the card goes three seconds after the last press", (game) => {
  roam(game);
  expect(seat(game, "radioStation")).toBe(1);
  expect(seat(game, "radioTuned")).toBe(1);
  expect(seat(game, "radioShow")).toBe(0);
  for (const to of [2, 3, 4, 1]) {
    press(game, "stationNext");
    expect(seat(game, "radioStation")).toBe(to);
    expect(seat(game, "radioTuned")).toBe(to);
  }
  press(game, "stationBack");
  expect(seat(game, "radioStation")).toBe(4);
  expect(seat(game, "radioShow")).toBeGreaterThan(CARD_FOR - 0.1);
  game.run(CARD_FOR * TICKS - 10);
  expect(seat(game, "radioShow")).toBeGreaterThan(0);
  game.run(20);
  expect(seat(game, "radioShow")).toBe(0);
});

test("a held button is one press", (game) => {
  roam(game);
  game.hold(1, "drive", "stationNext", true);
  game.run(60);
  expect(seat(game, "radioStation")).toBe(2);
});

test("the right song is on at a given time, tuned to it or not, and a new song shows no card", (game) => {
  roam(game);
  const [, first] = STATIONS[0].songs[songAt(0, 0)];
  expect(seat(game, "radioSong")).toBe(songAt(0, 0));
  game.run(Math.round((first + GAP + 2) * TICKS));
  expect(seat(game, "radioSong")).toBe(songAt(0, 1));
  expect(seat(game, "radioShow")).toBe(0);
  // K-CORN has carried on meanwhile: tuning in lands wherever it has got to.
  press(game, "stationNext");
  let n = 0;
  let t = 0;
  while (t + STATIONS[1].songs[songAt(1, n)][1] + GAP < first + GAP + 2) t += STATIONS[1].songs[songAt(1, n++)][1] + GAP;
  expect(seat(game, "radioSong")).toBe(songAt(1, n));
});

test("the pause menu takes the d-pad, and the stations play on while it freezes the game", (game) => {
  roam(game);
  press(game, "menu");
  expect(seat(game, "menuOpen")).toBe(1);
  press(game, "stationNext");
  expect(seat(game, "radioStation")).toBe(1);
  game.run(Math.round((STATIONS[0].songs[songAt(0, 0)][1] + GAP + 2) * TICKS));
  expect(seat(game, "radioSong")).toBe(songAt(0, 1));
});

// The volumes going back to full can't be read here: a test sees no player's volumes.
test("deleting the save goes back to the first station, from Settings and from the dev menu", (game) => {
  roam(game);
  press(game, "stationNext");
  press(game, "radioDown");
  expect(seat(game, "radioTuned")).toBe(2);
  for (let i = 0; i < 3; i++) {
    game.say(1, "setting", { what: "clear" });
    game.run(2);
  }
  expect(seat(game, "radioStation")).toBe(1);
  expect(seat(game, "radioTuned")).toBe(1);
  press(game, "stationBack");
  expect(seat(game, "radioTuned")).toBe(4);
  game.say(1, "dev", { what: "clear" });
  game.run(2);
  expect(seat(game, "radioStation")).toBe(1);
  expect(seat(game, "radioTuned")).toBe(1);
});

test("a race hears no station, and on the way back the radio has moved on", (game) => {
  roam(game);
  press(game, "stationNext");
  roam(game, "Main");
  startRace(game, 1);
  expect(game.object("Race").get("race", "phase")).toBe(RACING);
  expect(seat(game, "radioTuned")).toBe(0);
  press(game, "stationNext");
  expect(seat(game, "radioShow")).toBe(0);
  // Race on past the end of K-CORN's first song.
  game.run(Math.round((STATIONS[1].songs[songAt(1, 0)][1] + GAP) * TICKS));
  expect(seat(game, "radioTuned")).toBe(0);
  roam(game);
  // Every seat card is new in a new scene: the station comes from the save.
  expect(seat(game, "radioStation")).toBe(2);
  expect(seat(game, "radioTuned")).toBe(2);
  expect(seat(game, "radioSong")).toBe(songAt(1, 1));
});
