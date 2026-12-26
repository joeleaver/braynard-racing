// A Scatter whose plants lie down under a kart and spring back up: corn, wheat, tall grass. Put it on the
// object with the Scatter card. That object also needs a Curve card: a straight line down the middle of the
// field, end to end (z -0.5 to 0.5 in its own space), by which the game knows where the field is. Its
// plants' material has to be materials/plant.material.wgsl, which says how they fall and rise;
// systems/lies_flat.ts tells them when. Leave it off dense turf, and make a big field of several: every plant
// of the Scatter is looked at for every kart in it.
pw.defineComponent("lies_flat", {
  width: pw.float(1.3, { doc: "How wide a lane a kart leaves, in metres: a plant goes over if its foot is in it. A kart is 1.1 over its tyres." }),
  reach: pw.float(1.5, { doc: "How far ahead of a kart's middle plants start to go over, in metres. Keep it the same as the material's reach." }),
  spread: pw.float(0, { doc: "For a plant that is a stand of several tufts: how far its tufts stand from its middle, in metres. Only the part of it in a kart's lane goes over. Leave it 0 for plants that go over whole. Above 0, keep the material's spread above 0 too, and its wide the same as width here." }),
  field: pw.int(0, { doc: "Which field this is to systems/lies_flat.ts, which numbers it when the scene starts. Leave it 0." }),
});
