// A kart's lamps: the card on the kart itself, linking the lamps built into it and keeping whether they are lit, and the
// card on its beam, the light it throws on the road. systems/headlights.ts runs them by systems/headlight_rules.ts.
const lamp = (doc: string) => pw.object({ group: "Lamps", doc });

pw.defineComponent("kart_lights", {
  beam: lamp("The light it throws on the road: an object with a Light card and a Kart Beam card."),
  lens1: lamp("A lamp's glowing glass, wearing a Lamp Glow material."),
  lens2: lamp("Another; empty where there are fewer."),
  halo1: lamp("The soft glow round a lamp, wearing a Lamp Halo material."),
  halo2: lamp("Another."),
  tail1: lamp("A red lamp at the back, brighter as the kart brakes."),
  tail2: lamp("Another."),
  lit: pw.int(0, { group: "Doing", doc: "1 while the lamps are lit." }),
  by: pw.int(0, { group: "Doing", doc: "Who has them so: 0 the dusk and the weather, 1 the player has them on, 2 the player has them off. It goes back to 0 once the two agree." }),
  whose: pw.int(0, { group: "Doing", doc: "The seat that drove it when its lamps were last seen to: another's word on them doesn't hold." }),
  held: pw.int(0, { group: "Doing", doc: "1 while the player holds the lamps' button, so one press switches once." }),
  shows: pw.int(-1, { group: "Doing", doc: "What the glass was last told to show, as one number; -1 before it has been told." }),
  beat: pw.int(0, { group: "Doing", doc: "Which tick of its round the lamps' work is on: counted on the first kart, for all of them." }),
});

pw.defineComponent("kart_beam", {
  kart: pw.object({ doc: "The kart it belongs to." }),
  lumens: pw.float(700000, { unit: "lm", doc: "How bright it is at full. Lumens are spread all round and only the cone is let out, so this is far more than a real lamp's." }),
});
