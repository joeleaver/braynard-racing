// The finish of a race on the county's roads (systems/road_race.ts): a player who crosses it is paid there and
// then, and their time and egg kept, so leaving or closing the game a tick later loses nothing. Then what the
// race has in the world is counted onto the Race object's card, from the objects themselves.
//
// Runs in `react`, after systems/laps.ts has said who finished this tick and systems/music.ts who hears the song.
import { drivenKart } from "./players";
import { RACING } from "./state";
import { field } from "./items_field";
import { courseAt, earned } from "../data/courses";
import { addMoney, keepRecord, recordOn } from "../data/save";

const fieldsOf = (component: PwComponent, names: string[]): Record<string, PwField> => Object.fromEntries(names.map((n) => [n, component.property(n)]));
const s = fieldsOf(pw.component("seat"), ["raceCourse", "racePrize", "raceMedal", "raceBest", "raceNew", "raceBlocked", "raceHeard", "phase"]);
const k = fieldsOf(pw.component("kart"), ["course", "phase", "finished", "place"]);
const r: Record<string, PwField> = fieldsOf(pw.component("road_race"), ["stage", "karts", "pieces", "sacks", "empty", "loose", "hearing", "waiting", "paid", "record"]);
const player = pw.field("controls", "player");
/** The stage of a race gathering on its grid (components/road_race.ts). */
const GATHER = 1;

/** This tick's counts, for the card. */
const now: Record<string, number> = { karts: 0, pieces: 0, sacks: 0, empty: 0, loose: 0, hearing: 0, waiting: 0, paid: 0, record: 0 };

pw.registerSystem("road race finishes", { phase: "react", includeComponents: ["seat", "controls"] }, ({ objects }) => {
  for (const key of Object.keys(now)) now[key] = 0;
  for (const rig of objects) {
    const n = rig.get(player);
    if (rig.get(s.raceHeard) === 1) now.hearing += 1;
    if (rig.get(s.raceBlocked) > 0) now.waiting += 1;
    const number = rig.get(s.raceCourse);
    if (number === 0) continue;
    const kart = drivenKart(rig);
    if (kart === null) continue;
    // Every racer's seat shows its kart's phase.
    rig.set(s.phase, kart.get(k.course) > 0 ? kart.get(k.phase) : RACING);
    if (kart.get(k.finished) <= 0 || rig.get(s.racePrize) >= 0) continue;
    const course = courseAt(number);
    const { prize, medal, kept, isNew } = earned(course, kart.get(k.place), kart.get(k.finished), recordOn(n, course));
    keepRecord(n, course, kept);
    if (prize > 0) addMoney(n, prize);
    rig.set(s.racePrize, prize);
    rig.set(s.raceMedal, medal);
    rig.set(s.raceNew, isNew ? 1 : 0);
    rig.set(s.raceBest, kept.best);
    now.paid += prize;
    now.record = recordOn(n, course).best;
  }
});

pw.registerSystem("road race karts", { phase: "react", includeComponents: ["kart", "controls"] }, ({ objects }) => {
  for (const kart of objects) if (kart.get(player) === 0) now.karts += 1;
});

pw.registerSystem("road race pieces", { phase: "react", includeComponents: ["race_piece"] }, ({ objects }) => {
  now.pieces = [...objects].length;
});

pw.registerSystem("road race tally", { phase: "react", includeComponents: ["road_race"] }, ({ objects }) => {
  for (const o of objects) {
    Object.assign(now, { sacks: field.sacks, empty: field.empty, loose: field.loose });
    for (const key of ["karts", "pieces", "sacks", "empty", "loose", "hearing", "waiting"]) if (o.get(r[key]) !== now[key]) o.set(r[key], now[key]);
    if (o.get(r.stage) === GATHER) for (const key of ["paid", "record"]) o.set(r[key], 0);
    if (now.paid > 0) o.set(r.paid, o.get(r.paid) + now.paid);
    if (now.record > 0) o.set(r.record, now.record);
  }
});
