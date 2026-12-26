// The painted signboards: a Billboard for the Ring and a Country Sign for the lanes. Each is put down where it stands
// and turned so that +Z faces the driver coming; which picture it shows is a setting, and brings its own board.
//
// All of a shape draw together whatever they show: they wear one material, and each says which part of the sheet of
// pictures is its own (materials/signboard.material.wgsl). A new sign is only a new picture (tools/billboards/make.py).
//
// Later kinds, and where they fit: a board that changes sets its own `rect` by game code (`obj.material.set`), and one to
// jump through is a picture with a hole in its alpha, whose Uprights leave the gap open.
import { BILLBOARDS, BLANK_SIZES, HAND_SIGNS } from "../data/signboard_faces";
import { LAMPS, MODELS, SHEETS, UPRIGHTS } from "../data/signboards";
import type { Face } from "../data/signboards";

type Billboard = keyof typeof BILLBOARDS;
type HandSign = keyof typeof HAND_SIGNS;
const names = <T extends string>(table: Record<T, unknown>): [T, ...T[]] => Object.keys(table) as [T, ...T[]];

/** The one surface every signboard model has, which the sheet's material takes the place of. */
const SLOT = "signboard#0";

/** An object that wears a sheet's material, showing the picture at `face`. */
const worn = (model: keyof typeof MODELS, face: Face, values: Record<string, number>) => ({
  model: { asset: MODELS[model] },
  material: { slots: { [SLOT]: SHEETS[face.sheet] } },
  material_values: { rect: face.rect, ...values },
});

pw.defineComponent("billboard", {
  picture: pw.oneOf(...names<Billboard>(BILLBOARDS), { doc: "What it shows, which says whether it is wide, tall or eaten. The pictures are made by tools/billboards." }),
  fade: pw.float(0, { range: [0, 1], doc: "How bleached by the sun it is: 0 pasted up last week, 1 all but gone." }),
  lit: pw.onOff(true, { doc: "Whether the lamps along its foot come on at dusk." }),
}, {
  build(board) {
    const face = BILLBOARDS[board.picture as Billboard];
    return [
      { name: "board", components: worn(face.model, face, { lamps: board.lit ? LAMPS[face.model] : 0, fade: board.fade }) },
      ...UPRIGHTS[face.model].map(({ at, size, lean }, i) => ({
        name: `upright ${i + 1}`,
        position: at,
        rotation: [lean, 0, 0],
        components: { collider: { size }, solid: {} },
      })),
    ];
  },
});

/** How far in from a board's ends its two posts stand, as a share of its width. */
const POST_IN = 0.3;

pw.defineComponent("country_sign", {
  picture: pw.oneOf(...names<HandSign>(HAND_SIGNS), { doc: "What it says, in its painter's own hand and spelling, which says what board it is on." }),
  stand: pw.oneOf("two posts", "one post", "nothing", { doc: "What holds it up. On nothing, its middle is where the object is: nail it to a fence, a gate or a tree, which is what a kart then hits." }),
  height: pw.float(1.35, { unit: "m", range: [0.3, 3], doc: "How high the board's middle is above the ground, on its posts." }),
  lean: pw.float(0, { unit: "°", range: [-20, 20], doc: "How crooked it hangs, clockwise as the driver sees it." }),
  fade: pw.float(0, { range: [0, 1], doc: "How bleached by the sun it is." }),
}, {
  build(sign) {
    const face = HAND_SIGNS[sign.picture as HandSign];
    const [w, h] = BLANK_SIZES[face.model];
    const standing = sign.stand !== "nothing";
    const y = standing ? sign.height : 0;
    const board = { name: "board", position: [0, y, 0], rotation: [0, 0, -sign.lean], components: worn(face.model, face, { fade: sign.fade }) };
    if (!standing) return [board];
    const posts = sign.stand === "one post" ? [0] : [-POST_IN * w, POST_IN * w];
    const top = y + h / 2;
    return [
      board,
      ...posts.map((x, i) => ({ name: `post ${i + 1}`, position: [x, top + (i ? 0.04 : 0.09), -0.085], components: worn("post", face, {}) })),
      // One box for the lot: a kart hits the sign, not the daylight between its posts.
      { name: "solid", position: [0, top / 2, -0.04], components: { collider: { size: [Math.max(0.2, w * 0.85), top, 0.16] }, solid: {} } },
    ];
  },
});
