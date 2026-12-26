// Lets a test (tests/) or a filmed run spin the kart of the player who says so, as a hit does: `game.say(1, "dev",
// { what: "spin" })`; "end spin" ends it there and then, as being put back on the road does. Only a kart that has
// finished a course keeps a spin that nothing in the race gave it (systems/items.ts), as those of the scene "Test:
// racers while driving" have. Testing runs only; a published game never answers it. Apart from systems/test_scene.ts,
// which runs before the items this is one of.
import { headingOf } from "./axes";
import { spinOut } from "./being_hit";

const human = pw.field("kart", "human");
const spun = pw.field("kart_items", "spun");
const rotation = pw.quat("transform", "rotation");

pw.registerSystem("test spin", { includeComponents: ["kart", "kart_items"], events: ["dev"] }, ({ objects, events }) => {
  if (!pw.run.testing) return;
  for (const e of events) {
    if (e.what !== "spin" && e.what !== "end spin") continue;
    for (const kart of objects) {
      if (kart.get(human) !== e.seat) continue;
      if (e.what === "spin") spinOut(kart, headingOf(kart.get(rotation)));
      else kart.set(spun, 0);
    }
  }
});
