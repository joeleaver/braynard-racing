"""Cuts the game's own racers out of photographs of them.

Each is photographed in the editor twice, alike but for the colour behind: green (_a), then magenta (_b). What changes
between the two is background. The edges are hard: boards.py softens them as it shrinks the pictures.
Run: python3 -m billboards.photos <folder of pairs>; writes art/billboards/racers/<name>.png.
"""
import glob
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import label

from .brush import ROOT

OUT = os.path.join(ROOT, "art/billboards/racers")
# How the colour goes from the green picture to the magenta one: more red, less green, more blue.
TURN = np.array((1, -1, 1), np.float32)


def cut(green, magenta):
    a, b = (np.asarray(im.convert("RGB")).astype(np.float32) for im in (green, magenta))
    change = ((b - a) * TURN).sum(-1)
    plate = np.median(change[: len(change) // 20])    # the top edge is always bare background
    # The backdrop also lights whoever stands before it, by up to a fifth of its own change; the floor, and shadows on
    # it, change by four fifths or more. Halfway between tells them apart.
    solid = change < plate / 2
    blobs, n = label(solid)
    if not n:
        raise ValueError("nobody in the picture")
    main = np.bincount(blobs.ravel())[1:].argmax() + 1
    loose = solid & (blobs != main)
    if loose.sum() > 50:
        print(f"  dropped {loose.sum()} pixels standing apart from the rest")
    # Green's light and magenta's average to grey, so the colour between the two pictures is untinted.
    colour, alpha = (a + b) / 2, (blobs == main) * 255
    im = Image.fromarray(np.dstack([colour, alpha]).astype(np.uint8), "RGBA")
    return im.crop(Image.fromarray(((blobs == main) * 255).astype(np.uint8)).getbbox())


def main(folder):
    os.makedirs(OUT, exist_ok=True)
    for path in sorted(glob.glob(os.path.join(folder, "*_a.png"))):
        name = os.path.basename(path)[:-6]
        im = cut(Image.open(path), Image.open(path[:-6] + "_b.png"))
        im.save(os.path.join(OUT, name + ".png"))
        print(name, im.size)


if __name__ == "__main__":
    main(sys.argv[1])
