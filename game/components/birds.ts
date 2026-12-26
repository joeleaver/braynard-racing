// The birds in the sky. Each card is on one mesh, which is one bird or a whole flock (materials/bird.material.wgsl beats
// the wings, and materials/starlings.material.wgsl swirls the starlings), and that object's parent is the birds' home: they fly about it. Move the home and they go with it.
// data/birds.ts says how each kind flies, and systems/birds.ts flies them.
pw.defineComponent("birds", {
  kind: pw.oneOf("hawk", "geese", "test hawk", "test geese", "starlings", "test starlings", { doc: "Which of the birds in data/birds.ts it is." }),
  phase: pw.float(0, { doc: "For one that circles: where on its circle it starts, 0 to 1, and how it drifts. Give two birds near each other different ones." }),
  first: pw.float(20, { unit: "s", doc: "For a flock: how far into its first crossing, or its first time up and down, it is when the scene starts." }),
  clock: pw.float(-1, { group: "Kept", unit: "s", doc: "How long it has been flying (kept by systems/birds.ts; −1 before the first tick)." }),
  crossing: pw.int(-1, { group: "Kept", doc: "The crossing or swarming a flock is on, −1 for none." }),
});
