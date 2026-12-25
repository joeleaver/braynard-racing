// Racers dancing to a song stay on its beat (systems/dance.ts), in the scene "Test: dance to the song". Where a clip
// is comes from the animator itself. The editor's runTests loads no models, so nothing animates there: it then goes by
// where the system counts the clip to be, which `playweft-test game dance` doesn't have to.
// workspace/promo-music/notes.md measures the song as heard.
import { CLIPS, PARTS, SONGS } from "../data/songs";
import { LOOP, beatAt, lateness, round, sectionAt, sectionOf } from "../systems/dance_rules";

const SCENE = "Test: dance to the song", WHO = ["Marmalade", "Max", "Scraps"];
const SONG = SONGS["Kick Up the Dust"], BEAT = 60 / CLIPS.bpm;
/** A tick is 16.7 ms; a dance further off than this is off the beat. */
const NEAR = 1;

const song = (game, field) => game.object("Song").get("song_player", field);
const dancer = (game, who, field) => game.object(who).get("dancer", field);

function start(game) {
  game.run(2);
  game.say(1, "dev", { what: "scene", place: SCENE });
  game.run(10);
}

/** Go to `t` seconds into the song. */
const to = (game, t) => game.run(Math.max(1, Math.round((t - song(game, "time")) * 60)));

/** The beat of the song `t` seconds in, by looking it up afresh rather than with the game's own sum. */
function beatOf(t) {
  const next = SONG.beats.findIndex((b) => b > t);
  return next - 1 + (t - SONG.beats[next - 1]) / (SONG.beats[next] - SONG.beats[next - 1]);
}

/** How long each one's victory is, in seconds: the animator says how far through a clip is, not how long it is. */
const VICTORY = { Marmalade: 5.15, Max: 5.15, Scraps: 6.1 };

/** How many ms late a racer's clip is, from where the animator has it and the song's own beat times. */
function late(game, who) {
  const clip = dancer(game, who, "clip"), loops = clip !== "victory";
  const layer = game.object(who).components.animator.running?.layers?.base;
  if (layer) expect(layer.state).toBe(clip);
  const at = layer ? layer.progress * (loops ? LOOP : VICTORY[who]) : dancer(game, who, "at");
  const want = (beatOf(song(game, "time")) - dancer(game, who, "from")) * BEAT;
  return 1000 * lateness(at, loops ? round(want) : want, loops);
}

/** Every racer on the beat, tick by tick, for the next `ticks`. */
function onTheBeat(game, ticks) {
  for (let i = 0; i < ticks; i++) {
    game.run(1);
    for (const who of WHO) expect(Math.abs(late(game, who))).toBeLessThan(NEAR);
  }
}

test("they are on the song's beat at its start, middle and end", (game) => {
  start(game);
  for (const t of [1, 35, 95, 140, 175, 178]) {
    to(game, t);
    onTheBeat(game, 60);
  }
});

test("the song plays by itself, and starts over with the dance after its end", (game) => {
  start(game);
  expect(song(game, "playing")).toBe(0);
  to(game, 0.1);
  expect(song(game, "playing")).toBe(1);
  to(game, 185);
  for (const who of WHO) expect(dancer(game, who, "clip")).toBe("victory");
  game.run(Math.round(4 * 60));
  expect(song(game, "time")).toBeLessThan(2);
  expect(song(game, "playing")).toBe(1);
  onTheBeat(game, 60);
  for (const who of WHO) expect(dancer(game, who, "clip")).toBe(dancer(game, who, "verse"));
});

test("each section has its dance, on its first beat", (game) => {
  start(game);
  for (const [beat, part] of SONG.sections) {
    to(game, SONG.beats[beat] + 0.02);
    for (const who of WHO) {
      expect(dancer(game, who, "clip")).toBe(dancer(game, who, part));
      expect(dancer(game, who, "from")).toBe(beat);
    }
  }
});

test("a song's sections can be danced", () => {
  for (const s of Object.values(SONGS)) {
    for (let i = 1; i < s.beats.length; i++) expect(s.beats[i]).toBeGreaterThan(s.beats[i - 1]);
    expect(s.ends).toBeGreaterThan(s.beats[s.beats.length - 1]);
    expect(s.sections[0][0]).toBe(0);
    s.sections.forEach(([beat, part], i) => {
      expect(PARTS[part]).toBeTruthy();
      expect(s.beats[beat]).toBeGreaterThan(0);
      if (i === 0) return;
      // Half bars at the least, as the song itself has an odd one here and there; the same part twice running would jump.
      expect((beat - s.sections[i - 1][0]) % 2).toBe(0);
      expect(part === s.sections[i - 1][1]).toBe(false);
      expect(sectionAt(s.sections, beat - 1)).toBe(i);
      expect(sectionAt(s.sections, beat - 1.01)).toBe(i - 1);
    });
  }
});

test("a song that starts part-way in is on the section it starts in, before its first note too", () => {
  const cut = { sections: [[0, "verse"], [8, "big"], [16, "verse"]], beats: Array.from({ length: 24 }, (_, i) => i), starts: 7.9 };
  for (const beat of [5, 7.9, 9]) expect(sectionOf(cut, beat)).toBe(1);
  expect(sectionOf(cut, 15)).toBe(2);
  expect(sectionOf({ ...cut, starts: 0 }, -2)).toBe(0);
});

test("a beat between two of the song's falls in proportion, and before and after them at their pace", () => {
  expect(beatAt([1, 2, 4], 1.5)).toBeCloseTo(0.5);
  expect(beatAt([1, 2, 4], 3)).toBeCloseTo(1.5);
  expect(beatAt([1, 2, 4], 0)).toBeCloseTo(-1);
  expect(beatAt([1, 2, 4], 6)).toBeCloseTo(3);
  expect(round(-0.25)).toBeCloseTo(LOOP - 0.25);
});
