// A cow of the file that crosses a course while it is raced (systems/hazards.ts): touched, it shoves the kart aside,
// leaps the other way and takes no harm. On the root of the "Crossing cow" blueprint. The cows that graze by the lane don't have it.
pw.defineComponent("crossing_cow", {
  look: pw.object({ doc: "The part that is seen, switched off while the cow is in a shed." }),
  number: pw.int(0, { doc: "Which of the file it is, counted from 1; 0 until it has been told." }),
  leaptAt: pw.float(0, { unit: "s", doc: "When it last leapt out of a kart's way, by the hazards' clock; 0 for not in this race." }),
  leaptFrom: pw.float(0, { unit: "m", doc: "How far right of its place in the file it leapt from." }),
  leaptTo: pw.float(0, { unit: "m", doc: "How far right of its place in the file it came down." }),
});
