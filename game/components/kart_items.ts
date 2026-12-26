// What a kart holds and what has hit it, in a race with items (systems/items.ts). On every kart beside its Kart
// card, and all of it cleared as a race starts or ends.
const doing = (value, doc, unit) => pw.float(value, { ...(unit ? { unit } : {}), group: "Doing", doc });

pw.defineComponent("kart_items", {
  item: pw.int(0, { group: "Doing", doc: "The item in its slot, counted from 1 in data/items.ts; 0 for none." }),
  left: pw.int(0, { group: "Doing", doc: "How many uses are left in it: 3 in a new egg carton, 1 in an egg." }),
  reel: doing(0, "Seconds the reel still spins before the item can be used.", "s"),
  had: doing(0, "How long the item has been ready.", "s"),
  wait: doing(0, "How long a rival keeps this item before it thinks of using it.", "s"),
  held: doing(0, "How long the item button has been down; -1 once this press has done its work.", "s"),
  trail: pw.object({ group: "Doing", doc: "What trails behind it, which takes one hit from behind." }),
  trailKind: pw.int(0, { group: "Doing", doc: "Which item that is, counted from 1 in data/items.ts; 0 for none." }),
  trailCount: pw.int(0, { group: "Doing", doc: "How many of them." }),
  letGo: pw.object({ group: "Doing", doc: "What it let go of on the last tick, which learns from this whose it is." }),
  number: pw.int(0, { group: "Doing", doc: "Which kart of its race it is, counted from 1, for what it lets go of and what chases it; 0 out of a race." }),
  row: pw.int(0, { group: "Doing", doc: "The row of sacks it took one from, counted from 1, until it has driven off; 0 for none." }),
  spun: doing(0, "Seconds left of a hit's spin.", "s"),
  spinYaw: doing(0, "The heading a spin started from, and ends on.", "rad"),
  safe: doing(0, "Seconds left in which nothing hits it.", "s"),
  honk: doing(0, "Seconds left in which its Honk knocks things away.", "s"),
  splat: doing(0, "Seconds of mud left on its screen; a rival drives worse for it.", "s"),
  after: pw.int(0, { group: "Doing", doc: "What is after it, however far off, counted from 1 in data/items.ts; 0 for nothing. A rival keeps some items for as long as something is." }),
  chaser: pw.int(0, { group: "Doing", doc: "What is after it and nearly here, counted from 1 in data/items.ts; 0 for nothing." }),
  chaserIn: doing(0, "Seconds until that arrives.", "s"),
  chaserYaw: doing(0, "The kart's own heading while it is warned, for the sign behind it: a screen can't read which way a thing faces.", "rad"),
  hits: pw.int(0, { group: "Doing", doc: "How many times it has been hit this race." }),
  used: pw.int(0, { group: "Doing", doc: "How many items it has used this race." }),
  ask: pw.int(0, { group: "Asks", doc: "1 while its driver has the item button down." }),
  back: pw.int(0, { group: "Asks", doc: "1 while its driver asks for a throw behind." }),
});
