// The results: every kart in the order it finished (the rest by how far round they got), a county
// fair's ribbons for the first three, who drove each, and its time. The host takes everyone back to
// the lobby for the next race; a race on the county's roads ends with screens/road_results.ts instead.
import { box, label, button, image } from "@pw/ui";
import { RACERS, ordinal, clock } from "../data/racers";

const K = pw.component("kart");
const [racerOf, human, place, finished, phase, courseOf] = ["racer", "human", "place", "finished", "phase", "course"].map((n) => K.property(n));
const driver = K.text("driver");
const heads = RACERS.map((r) => pw.image(`${r.name} headshot`));
const RIBBONS = ["r1", "r2", "r3"];

pw.screen("results", { includeComponents: [K] }, ({ seat, objects }) => {
  const on = seat.objects[0]?.get(courseOf) ?? 0;
  if (on > 0 && seat.objects[0].get(phase) !== 2) return [];
  // On a course the rivals drive on to the finish while the results are up, and their times come in as they do.
  const field = objects.filter((k) => k.get(courseOf) === on && (on > 0 || k.get(phase) === 2));
  if (field.length === 0) return [];
  const order = field.sort((a, b) => a.get(place) - b.get(place));
  const lines = order.map((kart, i) => {
    const who = kart.get(human);
    const mine = who === seat.player;
    const n = kart.get(racerOf);
    return box({ class: mine ? "line mine" : "line" }, [
      label({ class: `ribbon ${RIBBONS[i] ?? "rn"}` }, ordinal(i + 1)),
      image(heads[n - 1], { class: "face" }),
      // A player's own name where they gave one, the racer's otherwise; beside it, who drove.
      label({ class: "lname" }, kart.get(driver) || RACERS[n - 1].name),
      label({ class: "ldriver" }, kart.get(driver) ? (mine ? `You · ${RACERS[n - 1].name}` : RACERS[n - 1].name) : mine ? "You" : who > 0 ? `Player ${who}` : "Bot"),
      label({ class: "ltime" }, kart.get(finished) > 0 ? clock(kart.get(finished)) : on > 0 && who > 0 ? "Didn't finish" : "Still racing"),
    ]);
  });
  return box({ class: "full dim center" }, [box({ class: "board results" }, [label({ class: "boardtitle" }, "Results"), ...lines])]);
});

// The host's button, from the seats (a kart does not know who the host is).
const S = pw.component("seat");
const hostOf = S.property("host");
const seatPhase = S.property("phase");
const raceCourse = S.property("raceCourse");
const player = pw.field("controls", "player");

pw.screen("results button", { includeComponents: [S] }, ({ seat, objects }) => {
  const me = objects.find((o) => o.get(player) === seat.player);
  if (me === undefined || me.get(seatPhase) !== 2 || me.get(raceCourse) > 0) return [];
  const host = me.get(hostOf);
  return box({ class: "resultsgo" }, [
    host === seat.player ? button({ class: "go", onclick: pw.emit("again"), focus: "first" }, "Back to the lobby") : label({ class: "bannerchip" }, `Waiting for Player ${host} to go back to the lobby`),
  ]);
});
