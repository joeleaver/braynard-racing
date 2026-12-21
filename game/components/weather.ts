// The weather, on the object that carries the scene's Fog card. systems/world.ts sets the fog from it,
// thickens the sky's haze and dims the sun under cloud; the clouds close into a deck, and rain and snow
// fall from the cameras' Precipitation emitters. What each kind does is a row of systems/weathers.ts.
pw.defineComponent("weather", {
  kind: pw.int(0, { doc: "0 clear, 1 overcast, 2 fog, 3 rain, 4 snow." }),
  was: pw.int(0, { doc: "The kind it is turning from (kept by systems/world.ts)." }),
  turn: pw.float(1, { doc: "How far it has turned from `was` to `kind`, 0 to 1 (kept by systems/world.ts)." }),
  clearView: pw.float(20000, { unit: "m", doc: "How far you see on a clear day." }),
  overcastView: pw.float(1500, { unit: "m", doc: "How far you see under cloud." }),
  fogView: pw.float(120, { unit: "m", doc: "How far you see in fog." }),
  rainView: pw.float(1800, { unit: "m", doc: "How far you see in rain." }),
  snowView: pw.float(900, { unit: "m", doc: "How far you see in falling snow." }),
  fill: pw.float(5000, { unit: "cd/m²", doc: "The flat grey light from a full cloud deck at midday, given to the scene's Ambient Light card (a white surface under it alone shows this). Each kind of weather takes its share." }),
  thins: pw.float(54, { unit: "m", doc: "How far above the fog's object the air halves its haze, clear or overcast." }),
  fogThins: pw.float(600, { unit: "m", doc: "The same in fog, so it reaches up over the hills." }),
});
