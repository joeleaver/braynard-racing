// Places you pull up to (Design, "Other game UI"; systems/pull_ups.ts). Near one, a small prompt at the
// bottom says where you are and to stop; stopped, its board opens over the live county. Each kind's own
// board (the notice board's side quests, the Post Office's jobs, a shop's shelves) is built with its feature;
// until then the board says what will be there. A race-start area's offers its course's race
// (data/courses.ts, systems/road_race.ts).
import { box, label, button, styles } from "@pw/ui";
import { courseAt, lapOf } from "../data/courses";
import { coin, egg, NUMERAL_CSS } from "../data/hud";
import { clock } from "../data/racers";

styles(`
${NUMERAL_CSS}
.startfacts { display: flex; flex-direction: row; gap: 10px; margin: 12px 0; }
.startfact { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 10px 6px; border-radius: 12px; background: #24552E; font-size: 14px; color: #B9D6B4; }
.startbig { display: flex; flex-direction: row; align-items: center; gap: 10px; height: 40px; font-family: ${pw.font("Lilita One")}; font-size: 24px; color: #FFFBF2; }
.pullrow .go.second { margin-right: 12px; }
.pullprompt { display: flex; flex-direction: row; align-items: center; gap: 12px; padding: 10px 22px; border-radius: 999px; background: linear-gradient(180deg, #243027E6, #0E1510E6); box-shadow: inset 0 0 0 2px #FFFFFF33, 0 5px 0 #0007; font-size: 22px; color: #FFF8E7; margin-bottom: 130px; }
.pullicon { width: 30px; height: 30px; border-radius: 15px; background: #FFC531; box-shadow: 0 0 0 3px #3A1E08; }
.pullname { display: block; font-family: ${pw.font("Lilita One")}; color: #FFC531; }
.pullboard { width: min(640px, 92vw); }
.pullkind { display: block; font-size: 13px; letter-spacing: 1.5px; color: #B9D6B4; margin: 0 0 2px 4px; }
.pulltext { display: block; font-size: 17px; color: #FFFBF2; margin: 6px 4px; }
.pullwarn { color: #FFC531; }
.pullrow { display: flex; flex-direction: row; justify-content: flex-end; margin-top: 14px; }
.pullrow .go { padding: 10px 26px; font-size: 22px; margin-top: 0; }
`);

const S = pw.component("seat");
const f = Object.fromEntries(["placeNear", "placeOpen", "placeKind", "placeDone", "placeCourse", "placeMedal", "placeBest", "raceBlocked", "phase", "menuOpen"].map((n) => [n, S.property(n)]));
const placeName = S.text("placeName");
const player = pw.field("controls", "player");
const ROAM = 3;

/** Each kind's heading and, until its own board is built, what it will hold. */
const KINDS = [
  ["NOTICE BOARD", "Side quests from the neighbors: odd jobs, favors and dares, each with what it pays."],
  ["POST OFFICE", "Deliveries and odd jobs, with their cargo, distance, time and pay, and letters from the clubs."],
  ["SHOP", "What's for sale here: small attachments, paint or hats, tried on the kart before you buy."],
  ["RACE OFFICE", "The season board and the county's leaderboards."],
  ["TEA ROOM", "Have a word with the racers."],
  ["YOUR BARN", "Your kart parts, paint and trophies."],
  ["RACE START", "A race will start from here."],
];

/** The kind that is a race-start area (systems/road_race.ts). */
const START_AREA = 6;

const fact = (what, says) => box({ class: "startfact" }, [box({ class: "startbig" }, what), label(says)]);

/** Why a race can't start now (the seat's raceBlocked). */
const BLOCKED = ["", "Another race is on. You can start this one as soon as it's over.", "The road for this race isn't open."];

/** A course's race: how far, the prize, the time for each medal egg, your best, and Start. */
function startBoard(me, course) {
  const best = me.get(f.placeBest);
  const blocked = me.get(f.raceBlocked);
  const long = course.closed ? `${course.laps} laps` : `${(lapOf(course) / 1000).toFixed(1)} km`;
  return box({ class: "board pullboard" }, [
    label({ class: "pullkind" }, "RACE START"),
    label({ class: "boardtitle" }, course.name),
    label({ class: "pulltext" }, course.says),
    box({ class: "startfacts" }, [
      fact([label(long)], `${course.field} racers`),
      fact([coin(26), label(`${course.prize[0]}`)], "For winning"),
      fact([egg(me.get(f.placeMedal), 34), label(best > 0 ? clock(best) : "None yet")], "Your best"),
    ]),
    box({ class: "startfacts" }, [[3, "gold"], [2, "silver"], [1, "bronze"]].map(([medal, name]) => fact([egg(medal, 34), label(clock(course.medals[name]))], `${name[0].toUpperCase()}${name.slice(1)} egg`))),
    ...(blocked > 0 ? [label({ class: "pulltext pullwarn" }, BLOCKED[blocked])] : []),
    box({ class: "pullrow" }, [
      button({ class: "go second", onclick: pw.emit("pullup", { what: "leave" }), focus: "back" }, "Leave"),
      ...(blocked > 0 ? [] : [button({ class: "go", onclick: pw.emit("race", { what: "start" }), focus: "first" }, "Start")]),
    ]),
  ]);
}

const mine = (seat, objects) => objects.find((o) => o.get(player) === seat.player);

pw.screen("pull-up prompt", { includeComponents: [S], anchor: "bottom" }, ({ seat, objects }) => {
  const me = mine(seat, objects);
  if (me === undefined || me.get(f.phase) !== ROAM || me.get(f.placeNear) !== 1) return [];
  if (me.get(f.placeOpen) === 1 || me.get(f.placeDone) === 1 || me.get(f.menuOpen) === 1) return [];
  return box({ class: "pullprompt" }, [box({ class: "pullicon" }, []), label({ class: "pullname" }, me.get(placeName) ?? ""), label("Stop here")]);
});

pw.screen("pull-up board", { includeComponents: [S], anchor: "center" }, ({ seat, objects }) => {
  const me = mine(seat, objects);
  if (me === undefined || me.get(f.phase) !== ROAM || me.get(f.placeOpen) !== 1 || me.get(f.menuOpen) === 1) return [];
  const course = courseAt(me.get(f.placeCourse));
  if (me.get(f.placeKind) === START_AREA && course !== undefined) return startBoard(me, course);
  const [kind, holds] = KINDS[me.get(f.placeKind)] ?? KINDS[0];
  return box({ class: "board pullboard" }, [
    label({ class: "pullkind" }, kind),
    label({ class: "boardtitle" }, me.get(placeName) ?? ""),
    label({ class: "pulltext" }, holds),
    label({ class: "pulltext" }, "Coming soon."),
    box({ class: "pullrow" }, [button({ class: "go", onclick: pw.emit("pullup", { what: "leave" }), focus: "back" }, "Leave")]),
  ]);
});
