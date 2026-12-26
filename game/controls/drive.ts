// Driving a kart. The stick (WASD, the arrows or a gamepad's left stick) steers with x; pushed forward
// it is the throttle and pulled back the brake, then reverse. A gamepad's triggers are the throttle and
// the brake too. Hold drift with a direction to hop into a drift; let go for the mini-turbo. The last five
// are testing tools: the dev menu's button, and the free camera's look, rise and sink.
pw.defineControls("drive", {
  stick: pw.stick(["wasd", "arrows", "pad:left-stick"]),
  gas: pw.axis(["pad:right-trigger"]),
  brake: pw.axis(["pad:left-trigger"]),
  drift: pw.button(["key:space", "key:shift", "pad:right-bumper", "pad:b"]),
  // Uses the item in the slot; held, an egg or a carrot trails behind (systems/items.ts). E and the left bumper are the
  // free camera's and the map's too: both have the kart's controls while they are open.
  item: pw.button(["key:e", "key:f", "pad:x", "pad:left-bumper"]),
  respawn: pw.button(["key:r", "pad:back"]),
  // The pause menu (systems/menu.ts).
  menu: pw.button(["key:escape", "key:p", "pad:start"]),
  // The county map (systems/map.ts): opens and closes it (M, or a gamepad's top button); while it's open the stick pans, rise and sink
  // zoom, drift sets the waypoint and respawn clears it.
  map: pw.button(["key:m", "pad:y"]),
  // The radio (systems/radio.ts). Shift, which drifts, makes some keys another character: both are named.
  stationNext: pw.button(["key:.", "key:>", "pad:dpad-right"]),
  stationBack: pw.button(["key:,", "key:<", "pad:dpad-left"]),
  radioUp: pw.button(["key:=", "key:+", "pad:dpad-up"]),
  radioDown: pw.button(["key:-", "key:_", "pad:dpad-down"]),
  // The kart's lamps, on or off (systems/headlights.ts); left alone they see to themselves.
  lamps: pw.button(["key:l", "pad:left-stick-press"]),
  // Testing: the dev menu, and the free camera it flies (systems/dev.ts).
  dev: pw.button(["key:`", "key:f1", "pad:right-stick-press"]),
  look: pw.stick(["pad:right-stick"]),
  mouse: pw.delta(["mouse:delta"]),
  rise: pw.button(["key:e", "pad:right-bumper"]),
  sink: pw.button(["key:q", "pad:left-bumper"]),
});
