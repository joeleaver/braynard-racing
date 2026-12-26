"""Paints every sign, packs them on their sheets and writes the game's table of them.

    cd tools && python3 -m billboards.make <folder>

A racer who has changed is photographed and cut out again first (photos.py).
A new sign is a new row in boards.py or hand_signs.py, this, and `importFile` of the changed sheet as its new version.
The pictures and models it writes go in the asset library, not in git; game/data/signboard_faces.ts is the table.
"""
import os
import sys

from . import boards, hand_signs, kit, models
from .blanks import BLANKS
from .brush import ROOT
from .sheet import pack

# Each sheet's side, in pixels.
SIDES = {"ring": 4096, "hand": 2048}
TABLE = os.path.join(ROOT, "game/data/signboard_faces.ts")


def rows(sheet, boxes, model_of):
    for name in boxes:
        x, y, w, h = (round(v / SIDES[sheet], 6) for v in boxes[name])
        yield f'  {name}: {{ sheet: "{sheet}", model: "{model_of(name)}", rect: [{x}, {y}, {w}, {h}] }},'


def make(folder):
    os.makedirs(folder, exist_ok=True)
    ring = {n: boards.paint(n) for n in boards.BOARDS}
    sheet, ring_boxes = pack(ring, SIDES["ring"])
    sheet.save(os.path.join(folder, "ring.png"))
    hand = {n: hand_signs.paint(n) for n in hand_signs.SIGNS}
    sheet, hand_boxes = pack(hand, SIDES["hand"])
    sheet.save(os.path.join(folder, "hand.png"))
    kit.paint().save(os.path.join(folder, "kit.png"))
    models.write(os.path.join(folder, "models"))
    ring_model = lambda n: "bitten" if "bites" in boards.BOARDS[n] else boards.BOARDS[n]["shape"]
    out = [
        "// Every painted signboard: the sheet its picture is on, where, and the model it is painted for.",
        "// Written by tools/billboards/make.py from its boards.py and hand_signs.py: change those, never this.",
        'import type { Face, Blank } from "./signboards";', "",
        "/** The Ring's billboards. */", "export const BILLBOARDS = {",
        *rows("ring", {n: ring_boxes[n] for n in boards.BOARDS}, ring_model), "} satisfies Record<string, Face>;", "",
        "/** The hand-painted country signs. */", "export const HAND_SIGNS = {",
        *rows("hand", {n: hand_boxes[n] for n in hand_signs.SIGNS}, lambda n: hand_signs.SIGNS[n]["on"]), "} satisfies Record<string, Face>;", "",
        "/** Each country board's size, in metres. */", "export const BLANK_SIZES: Record<Blank, [number, number]> = {",
        *(f"  {n}: [{b['size'][0]}, {b['size'][1]}]," for n, b in BLANKS.items()), "};", ""]
    with open(TABLE, "w") as f:
        f.write("\n".join(out))


if __name__ == "__main__":
    make(sys.argv[1])
