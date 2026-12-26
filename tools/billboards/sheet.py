"""Packs faces on one square sheet, each with its edges carried on outwards so small mips don't pick up a neighbour."""
import numpy as np
from PIL import Image


def pack(faces, side, pad=8):
    """Lays `faces` (name to RGBA picture) out in shelves on a `side`-pixel sheet. Answers the sheet and each face's box in pixels (x, y, width, height)."""
    sheet = np.zeros((side, side, 4), np.uint8)
    boxes, x, y, shelf = {}, 0, 0, 0
    for name, im in sorted(faces.items(), key=lambda f: (-f[1].height, f[0])):
        w, h = im.width + 2 * pad, im.height + 2 * pad
        if x + w > side:
            x, y, shelf = 0, y + shelf, 0
        if y + h > side or w > side:
            raise ValueError(f"no room on the sheet for {name}")
        sheet[y:y + h, x:x + w] = np.pad(np.asarray(im), ((pad, pad), (pad, pad), (0, 0)), "edge")
        boxes[name] = (x + pad, y + pad, im.width, im.height)
        x, shelf = x + w, max(shelf, h)
    return Image.fromarray(sheet, "RGBA"), boxes
