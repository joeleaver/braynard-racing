// The item slot on the race HUD (Design, "The HUD"), top left: a polished metal rim round a dark, glossy well,
// with a drawing of the item in it and no words. While the reel spins the drawings run past; an item held behind
// the kart sits in a lit rim. Drawn by screens/race.ts.
import { box, circle, ellipse, label, path, svg } from "@pw/ui";
import { BALE, BUNCH, CARROT, CARTON, CRATE, EGG, HONK, ICE, ITEMS, MUD, NEST, PIE, ROCKET, TOMATO, countOf } from "./items";

const INK = "#3A1E08";
const line = { stroke: INK, strokeWidth: 1.3, strokeLinejoin: "round", strokeLinecap: "round" };
const shine = (d) => path({ d, fill: "none", stroke: "#FFFFFFB8", strokeWidth: 1.3, strokeLinecap: "round" });

/** Each item's drawing, in a 24 by 24 square. */
const DRAWN = {
  [EGG]: [
    path({ d: "M12 2.500c4 0 7 5.700 7 10.800a7 7.700 0 0 1-14 0C5 8.200 8 2.500 12 2.500z", fill: "#FFF6E2", ...line }),
    shine("M8 12c.3-2.500 1.300-4.600 2.600-5.700"),
  ],
  [ROCKET]: [
    path({ d: "M6.500 14.500L2.500 18l4 .3.8 3.700 3.200-4z", fill: "#FF7A2E", ...line }),
    path({ d: "M9 11l-5.500 1.500 3 3zM13 15l-1.500 5.500-3-3z", fill: "#5FA83A", ...line }),
    path({ d: "M21.500 2.500c-5.500-.3-10 2.500-13.300 8.200a3.600 3.600 0 0 0 5.100 5.100c5.700-3.300 8.500-7.800 8.200-13.300z", fill: "#FFC531", ...line }),
    path({ d: "M18 4.500l1.500 1.500M14.500 6.500l3 3M11.500 9l3.500 3.500M17.500 6.500L11 13", fill: "none", stroke: "#C9820F", strokeWidth: 1, strokeLinecap: "round" }),
  ],
  [CARROT]: [
    path({ d: "M15 9c-.5-3 .3-5.500 2-7 .6 1.600.6 2.900.2 4.300C18.600 5 20.300 4.300 22 4.500c-.6 2.500-2.700 4.500-7 4.500z", fill: "#5FA83A", ...line }),
    path({ d: "M16.500 7.500c2 2 1.600 4.700-.6 6.400C12 17 7 20 2.500 21.500 4 17 7 12 10.100 8.100c1.700-2.200 4.400-2.600 6.400-.6z", fill: "#FF8A2B", ...line }),
    path({ d: "M9 11.500l2 1.500M12.500 14.500l1.500 1M7 16l1.500 1", fill: "none", stroke: "#C9560F", strokeWidth: 1.200, strokeLinecap: "round" }),
  ],
  [MUD]: [
    path({ d: "M3 15.500c-1.500-2.500.5-4.500 3-4.200C6 7.500 9.500 6.500 11.500 8.500c1.500-3 6-2.500 6 1 3-.3 5 2 4 4.500 1 3-2 5-5 4.200-2 2.300-6 2.300-7.500.3C6 20 3 18.500 3 15.500z", fill: "#7A4A24", ...line }),
    path({ d: "M7 13.500c1-1 2.500-1 3.500-.3M14 12c1-.7 2-.6 3 0", fill: "none", stroke: "#B98253", strokeWidth: 1.300, strokeLinecap: "round" }),
  ],
  [CARTON]: [
    path({ d: "M4 12c0-4 1.500-6 3.200-6s3.200 2 3.200 6zM8.800 11c0-4.500 1.500-7 3.200-7s3.200 2.500 3.200 7zM13.600 12c0-4 1.500-6 3.200-6S20 8 20 12z", fill: "#FFF6E2", ...line }),
    path({ d: "M2 12c1.700-1.500 3.300-1.500 5 0 1.700-1.500 3.300-1.500 5 0 1.700-1.500 3.300-1.500 5 0 1.700-1.500 3.300-1.500 5 0l-1.500 7.500h-17z", fill: "#B48A5A", ...line }),
    path({ d: "M7 14.500v3M12 14.500v3M17 14.500v3", fill: "none", stroke: "#8A6238", strokeWidth: 1.200, strokeLinecap: "round" }),
  ],
  [BUNCH]: [
    path({ d: "M12 8C10 6.500 9.500 4 10 2c1.200.7 1.800 1.500 2 2.500.2-1 .8-1.800 2-2.500.5 2 0 4.500-2 6zM10 8.500C7.500 8.500 5.500 7 5 5c2 0 4 .8 5 3.500zM14 8.500c2.500 0 4.500-1.500 5-3.500-2 0-4 .8-5 3.500z", fill: "#5FA83A", ...line }),
    path({ d: "M8.500 8.500c1.800.3 2.500 1.800 2 3.800C9.500 16 7 19 3.500 21c-.3-4 .5-8 2-10.800.6-1.200 1.700-1.900 3-1.700zM15.500 8.500c-1.800.3-2.500 1.800-2 3.800 1 3.700 3.500 6.700 7 8.700.3-4-.5-8-2-10.800-.6-1.200-1.700-1.900-3-1.700z", fill: "#E8701A", ...line }),
    path({ d: "M12 8c2 0 3 1.300 3 3.300 0 4-1 7.700-3 11.200-2-3.500-3-7.200-3-11.200C9 9.300 10 8 12 8z", fill: "#FF8A2B", ...line }),
  ],
  [BALE]: [
    path({ d: "M2.500 9L7 5h14.500v10L17 19H2.500z", fill: "#E2B84A", ...line }),
    path({ d: "M2.500 9H17v10M17 9l4.500-4", fill: "none", ...line }),
    path({ d: "M6.500 9v10M13 9v10M6.500 9L11 5M13 9l4.500-4", fill: "none", stroke: "#B8321F", strokeWidth: 1.300, strokeLinejoin: "round" }),
    path({ d: "M9 12.500h2M8.500 16h1.500M15 14v1.500M4 12.500h1M4 16h1", fill: "none", stroke: "#9A7029", strokeWidth: 1.200, strokeLinecap: "round" }),
  ],
  [ICE]: [
    path({ d: "M4 8l8-4.500L20 8v8.500L12 21l-8-4.500z", fill: "#BFE6F7", ...line }),
    path({ d: "M4 8l8 4.500L20 8M12 12.500V21", fill: "none", ...line }),
    path({ d: "M6.500 12l2.500 1.500M6.500 15l1.200.7M14.500 15.500l3-1.700", fill: "none", stroke: "#FFFFFF", strokeWidth: 1.400, strokeLinecap: "round" }),
  ],
  [HONK]: [
    path({ d: "M8.500 12.500c3-.2 5-2.500 6.500-7l5 9.500c-4.500-.6-8-.4-10.200 1.500z", fill: "#FFC531", ...line }),
    ellipse({ cx: 17.500, cy: 10.200, rx: 1.900, ry: 5.600, transform: "rotate(-28 17.5 10.2)", fill: "#E09A1E", ...line }),
    circle({ cx: 6, cy: 16, r: 4.200, fill: "#D63B2F", ...line }),
    shine("M4 15.500c.2-1 .8-1.600 1.700-1.800"),
  ],
  [TOMATO]: [
    path({ d: "M12 7c5-2.500 9.500 0 9.500 5.500 0 5-4 8.500-9.500 8.500s-9.500-3.500-9.500-8.500C2.500 7 7 4.500 12 7z", fill: "#D8452E", ...line }),
    path({ d: "M12 7.500c-2 0-4 .7-5-.8 1.800-.7 3-.9 4-.9L10.500 2.500h2.200l.3 3.300c1.300 0 2.800.2 4.200 1C16 8.200 14 7.500 12 7.500z", fill: "#5F8F3A", ...line }),
    circle({ cx: 16.500, cy: 14, r: 2.300, fill: "#7A5A24" }),
    circle({ cx: 9.500, cy: 17.200, r: 1.400, fill: "#7A5A24" }),
    shine("M5.500 13c0-1.500.6-2.700 1.600-3.300"),
  ],
  [CRATE]: [
    circle({ cx: 7, cy: 8.500, r: 4, fill: "#D8452E", ...line }),
    circle({ cx: 17, cy: 8.500, r: 4, fill: "#D8452E", ...line }),
    circle({ cx: 12, cy: 7, r: 4.300, fill: "#E8553A", ...line }),
    path({ d: "M12 4.500l-2-1.500M12 4.500l2-1.500M12 4.500V2.500", fill: "none", stroke: "#5F8F3A", strokeWidth: 1.700, strokeLinecap: "round" }),
    path({ d: "M2.500 11h19v10h-19z", fill: "#C48A4A", ...line }),
    path({ d: "M2.500 14.300h19M2.500 17.700h19M6 11v10M18 11v10", fill: "none", stroke: "#7A4A24", strokeWidth: 1.200 }),
  ],
  [PIE]: [
    path({ d: "M3 13h18l-2.500 6.500h-13z", fill: "#B9C4C9", ...line }),
    path({ d: "M2 13c-.5-2 1-3 2.500-3C5 6.500 8 5 10.500 6c2-2.500 6-1.500 6.500 1.500 2.500-.3 4 1.200 3.500 3 1.500.3 2 1.500 1.500 2.500-1 1.500-3 .5-4 1.500s-1 2.500-2.300 2.500-1.200-2-2.700-2-1.500 1-3 .8S8 14 6.500 14.200 3 14.500 2 13z", fill: "#7A4A24", ...line }),
    path({ d: "M8 9.500c1-1 2.200-1.200 3.500-.8M15 10c.8-.4 1.500-.4 2.200 0", fill: "none", stroke: "#B98253", strokeWidth: 1.300, strokeLinecap: "round" }),
  ],
  [NEST]: [
    path({ d: "M10 2.500h4v2.500h-4z", fill: "#8A5A2B", ...line }),
    path({ d: "M12 4.500c5 0 8 3.700 8 8.500s-3.500 8.500-8 8.500S4 17.800 4 13s3-8.500 8-8.500z", fill: "#E0A848", ...line }),
    path({ d: "M5.500 9c4 1.700 9 1.700 13 0M4 13.200c5 2 11 2 16 0M5.500 17.500c4 1.700 9 1.700 13 0", fill: "none", stroke: "#A8742A", strokeWidth: 1.200, strokeLinecap: "round" }),
    ellipse({ cx: 12, cy: 14.500, rx: 2.300, ry: 2.700, fill: INK }),
    path({ d: "M19 5.500c1-1.700 3-1.200 3.200.2.100 1.200-1.500 1.900-3.200-.2zM19 5.500c-1.500-.8-1.200-2.700.2-2.900 1.300-.1 1.500 1.700-.2 2.900z", fill: "#FFC531", stroke: INK, strokeWidth: 0.900 }),
  ],
};
/** The drawings as the reel runs through them: every item there is. */
const ORDER = ITEMS.map((_, i) => i + 1);

/** Item `item`'s drawing alone, `size` px wide. */
export const itemDrawing = (item, size) => svg({ width: size, height: size, viewBox: "0 0 24 24" }, DRAWN[item]);
/** How many drawings run past in a second while the reel spins. */
const RUN = 12;

export const ITEM_SLOT_CSS = `
.itemslot { position: absolute; left: 36px; top: 30px; width: 108px; height: 108px; border-radius: 30px; padding: 8px; background: linear-gradient(160deg, #FFFFFF 0%, #B9C4C9 30%, #6E7B82 62%, #DCE4E8 100%); box-shadow: 0 0 0 3px ${INK}, 0 6px 0 3px #0008; }
.itemslot.lit { background: linear-gradient(160deg, #FFF6B8 0%, #FFC531 40%, #D98A12 70%, #FFE48A 100%); }
.itemwell { position: relative; width: 92px; height: 92px; border-radius: 23px; overflow: hidden; background: linear-gradient(180deg, #0E1510, #2C3A31); box-shadow: inset 0 4px 8px #000C; display: flex; align-items: center; justify-content: center; }
.itemcount { position: absolute; right: -8px; bottom: -8px; min-width: 40px; height: 40px; border-radius: 20px; background: #D63B2F; box-shadow: 0 0 0 3px ${INK}; display: flex; align-items: center; justify-content: center; font-size: 26px; color: #FFF8E7; }
.itemgloss { position: absolute; left: 0; top: 0; width: 92px; height: 38px; background: linear-gradient(180deg, #FFFFFF40, #FFFFFF08); }
`;

/**
 * The slot holding `item` (0 for nothing), its reel spinning for `reel` more seconds, `lit` while it is held behind
 * the kart, and with how many are `left` of one that came as several.
 */
export function itemSlot(item, reel, lit, left) {
  // It slows onto the item: the drawings run past by how much of the spin is left, squared.
  const shown = item === 0 ? 0 : reel > 0 ? ORDER[(ORDER.indexOf(item) + Math.floor(reel * reel * RUN)) % ORDER.length] : item;
  return box({ class: lit ? "itemslot lit" : "itemslot" }, [
    box({ class: "itemwell" }, [
      ...(shown > 0 ? [itemDrawing(shown, 68)] : []),
      box({ class: "itemgloss" }, []),
    ]),
    ...(reel === 0 && countOf(item) > 1 ? [box({ class: "itemcount" }, [label(`${left}`)])] : []),
  ]);
}
