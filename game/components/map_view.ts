// A player's county map, compass and way there: what they see on the map, where they're heading and the
// next turn. One beside each player's Seat and Controls cards (the "Player 1" blueprint carries it), so it
// stays theirs when they change racer. systems/map.ts keeps it; screens/map.ts, compass.ts and minimap.ts
// draw it. Design: Pimble, Braynard Racing/Design → "The map".
const shown = { group: "For the screens" };

pw.defineComponent("map_view", {
  open: pw.int(0, { doc: "1 while this player has the full map open." }),
  zoom: pw.float(1, { doc: "How far in the map is: 1 shows the whole map sheet across the frame, 4 a quarter of it." }),
  cx: pw.float(0, { unit: "m", doc: "World x at the middle of the map frame (the cursor)." }),
  cz: pw.float(0, { unit: "m", doc: "World z at the middle of the map frame (the cursor)." }),
  held: pw.int(0, { doc: "The map controls held last tick, one bit each, so a press acts once." }),

  // The waypoint: one at a time, set on the map, cleared there or on arrival.
  wpOn: pw.int(0, { group: "Waypoint", doc: "1 while a waypoint is set." }),
  wpX: pw.float(0, { group: "Waypoint", unit: "m" }),
  wpZ: pw.float(0, { group: "Waypoint", unit: "m" }),
  wpName: pw.text("", { group: "Waypoint", doc: "The place it marks, or empty for a spot on the map." }),

  // Copied here each tick for the screens, which only read.
  on: pw.int(0, { ...shown, doc: "1 while this player is here with a kart in the open world." }),
  atX: pw.float(0, { ...shown, unit: "m", doc: "Where their kart is, world x." }),
  atZ: pw.float(0, { ...shown, unit: "m", doc: "Where their kart is, world z." }),
  heading: pw.float(0, { ...shown, unit: "°", doc: "Which way the kart faces, clockwise from north (−Z)." }),
  speed: pw.float(0, { ...shown, unit: "m/s", doc: "How fast it is going, for the speed readout." }),
  dist: pw.float(0, { ...shown, unit: "m", doc: "How far the waypoint is, along the route when there is one, else straight." }),
  bearing: pw.float(0, { ...shown, unit: "°", doc: "Where the waypoint lies from the kart's nose, −180 to 180, clockwise." }),
  turn: pw.int(0, { ...shown, doc: "The route's next turn: 1 bear, 2 turn, 3 turn sharply back; negative to the left; 0 for none ahead." }),
  turnDist: pw.float(0, { ...shown, unit: "m", doc: "How far that turn is, along the road." }),
  archOn: pw.int(0, { ...shown, doc: "1 while the county has a course's start arch to point at." }),
  archBearing: pw.float(0, { ...shown, unit: "°", doc: "Where the nearest start arch lies from the kart's nose, −180 to 180, clockwise." }),
  route: pw.text("", { ...shown, doc: "Breadcrumbs along the roads to the waypoint for the county map, packed four letters a crumb (data/map.ts), at most 64 of them." }),
  near: pw.text("", { ...shown, doc: "The next breadcrumbs, closer together, for the minimap; empty while it is switched off." }),
});
