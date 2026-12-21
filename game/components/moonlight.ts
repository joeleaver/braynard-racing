// A stand-in for moonlight, on a second, dim, cool directional light ("Moonlight"). systems/moonlight.ts
// raises it opposite the sun at dusk, carries it over the night sky and sets it at dawn. It goes when
// Playweft's sky bodies land (a real moon that lights the night): delete the object, this card and
// that system together.
pw.defineComponent("moonlight", {
  lux: pw.float(6, { unit: "lx", doc: "Its light with the moon high. A real full moon is about 0.25 lx; the game's is brighter so the night is drivable." }),
  height: pw.float(50, { unit: "°", doc: "How high it climbs at midnight." }),
});
