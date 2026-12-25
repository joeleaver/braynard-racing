// The timber frame over a course that lets two round bales fall on their marks by turns while it is raced, and rests
// with both up otherwise (systems/hazards.ts). On the root of the "Hay hoist" blueprint, which stands in the county
// for good, across a course where its list in data/courses.ts says there is a hoist.
const part = (doc) => pw.object({ group: "Parts", doc });
pw.defineComponent("hay_hoist", {
  left: part("The bale over the left half of the road, its foot at the bale's."),
  right: part("The bale over the right half."),
  leftRope: part("The rope the left one hangs on, a metre long before it is stretched, its middle at its middle."),
  rightRope: part("The rope the right one hangs on."),
  working: pw.int(0, { doc: "1 while a race has it going." }),
  leftStruck: pw.float(0, { unit: "s", doc: "When the left bale last struck a kart, by the hazards' clock; 0 for not in this race." }),
  rightStruck: pw.float(0, { unit: "s", doc: "When the right one did." }),
});
