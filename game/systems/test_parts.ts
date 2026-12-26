// Switches a part of the county off in a testing run, to measure what it costs without taking it out of the scene
// everyone shares: an agent in Play says the "dev" event { what: "part", place: "farmland", n: 0 }, and n: 1 has it back.
// Off, it is neither drawn nor solid and no system sees it. A part is what a Test Part card links to, or one of the kinds
// of thing below, which stay off until the scene starts again. Testing runs only; a published game never answers it.
const part = { name: pw.component("test_part").text("name"), root: pw.object("test_part", "root") };
const fills = pw.choice("race_fixture", "fills");

pw.registerSystem("test parts", { includeComponents: ["test_part"], events: ["dev"] }, ({ objects, events }) => {
  if (!pw.run.testing) return;
  for (const e of events) {
    if (e.what !== "part") continue;
    for (const o of objects) {
      const root = o.get(part.name) === e.place ? o.get(part.root) : null;
      // One deleted from the scene and made afresh leaves its card linking to nothing.
      if (root?.exists) root.active = e.n !== 0;
    }
  }
});

/** The parts that are a kind of thing rather than a place in the scene: what carries the card, and which of those count. */
const KINDS: { name: string; card: string; counts?: (o: PwObject) => boolean }[] = [
  { name: "air", card: "drifting" },
  { name: "tyre walls", card: "race_fixture", counts: (o) => o.get(fills) === "barrier" },
];
for (const { name, card, counts } of KINDS) {
  pw.registerSystem(`test parts: ${name}`, { includeComponents: [card], events: ["dev"] }, ({ objects, events }) => {
    if (!pw.run.testing) return;
    for (const e of events) {
      if (e.what !== "part" || e.place !== name || e.n !== 0) continue;
      for (const o of objects) if (counts?.(o) ?? true) o.active = false;
    }
  });
}
