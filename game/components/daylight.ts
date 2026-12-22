// The time of day, on the scene's sun (a directional light). systems/world.ts runs the clock and turns
// the sun across the sky from the hour; systems/exposure.ts opens the cameras up as the light goes, and
// systems/moon.ts lights the night. The sky darkens on its own once the sun is down.
pw.defineComponent("daylight", {
  hour: pw.float(16.5, { unit: "h", doc: "The time of day, 0 to 24. 16.5 is the warm late afternoon the look is built on." }),
  speed: pw.float(0.5, { unit: "h/min", doc: "Game hours that pass each real minute by day; 0 holds the time. 0.5 with the night rush of 2 makes a whole day about 38 real minutes (Joe, 2026-12-21)." }),
  nightRush: pw.float(2, { doc: "How much faster the clock runs from half an hour after sunset to half an hour before sunrise, so the night is shorter to play through." }),
  sunrise: pw.float(6, { unit: "h", doc: "When the sun comes up." }),
  sunset: pw.float(20, { unit: "h", doc: "When it goes down." }),
  noonHeight: pw.float(58, { unit: "°", doc: "How high the sun climbs at midday." }),
  facing: pw.float(200, { unit: "°", doc: "The compass direction of the midday sun, clockwise from north (−Z)." }),
  lux: pw.float(100000, { unit: "lx", doc: "The sun's light at midday on a clear day." }),
  nightLux: pw.float(400, { unit: "lx", doc: "The least the sun ever gives, all through the night: enough for the ring, which it meets at a glancing angle, to keep its look. It is for the moon and the ring: the ground hides a sun that is down from everything else, but for a trace of glow in the sky." }),
  width: pw.float(1.2, { unit: "°", doc: "How wide the sun looks on a clear day, softening its shadows' edges with distance (the light's source angle). Cloud widens it (systems/weathers.ts)." }),

  dayEV: pw.float(15, { group: "Exposure", unit: "EV", doc: "The cameras' exposure in full daylight (EV100; 15 is a sunny day)." }),
  nightEV: pw.float(3.5, { group: "Exposure", unit: "EV", doc: "Their exposure at the dead of night: low enough that the moonlit county is drivable, high enough that it still reads as night." }),
  nightSky: pw.float(0.004, { group: "Exposure", unit: "cd/m²", doc: "The sky's own glow once the sun is down (starlight and the towns), before the moon adds its light." }),
});
