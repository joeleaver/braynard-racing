"""Plain things painted flat on the billboards in our own hand: a turnip, a hazard border."""
import numpy as np
from PIL import ImageDraw

CREAM, INK = "#fbf3de", "#2a211c"


def hexed(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


def turnip(board, cx, cy, wide):
    """A white turnip with a purple crown and three leaves, `wide` a share of the board's width."""
    w, h = board.size
    x, y, r, line = cx * w, cy * h, wide * w / 2, max(2, round(h * .014))
    ink, d = hexed(INK) + (255,), ImageDraw.Draw(board)
    for lean, tall in ((-.62, .95), (.62, .95), (0, 1.2)):
        top, side = np.array((np.sin(lean), -np.cos(lean))), np.array((np.cos(lean), np.sin(lean)))
        t = np.linspace(0, 1, 30)
        half = np.sin(np.pi * t ** .8) * .22 * r
        spine = np.array((x, y - .62 * r)) + np.outer(t * tall * r, top)
        leaf = np.concatenate([spine + half[:, None] * side, (spine - half[:, None] * side)[::-1]])
        d.polygon([tuple(p) for p in leaf], fill=(78, 150, 62, 255), outline=ink, width=line)
        d.line([tuple(spine[0]), tuple(spine[-4])], fill=(48, 104, 44, 255), width=line)
    # Round at the shoulder, drawn in to a thin root.
    a = np.linspace(-np.pi / 2, np.pi / 2, 60)
    down = np.where(a > 0, np.sin(a) ** 1.0 + .45 * np.clip(np.sin(a), 0, 1) ** 8, np.sin(a) * .74)
    across = np.where(a > 0, np.cos(a) ** 1.25, np.cos(a) ** .8)
    right = np.stack([x + across * r, y + down * r * .8], 1)
    whole = np.concatenate([right, (right * (-1, 1) + (2 * x, 0))[::-1]])
    d.polygon([tuple(p) for p in whole], fill=(248, 240, 232, 255))
    crown = whole[whole[:, 1] < y - .12 * r]
    d.polygon([tuple(p) for p in crown], fill=(164, 72, 142, 255))
    d.line([tuple(p) for p in whole] + [tuple(whole[0])], fill=ink, width=line, joint="curve")


def stripes(board):
    """Black slants along the head and foot, as on a barrier."""
    w, h = board.size
    d, deep, step = ImageDraw.Draw(board), round(h * .10), round(h * .22)
    for top in (0, h - deep):
        for x in range(-step, w + step, step):
            d.polygon([(x, top + deep), (x + step // 2, top + deep), (x + step // 2 + deep, top), (x + deep, top)], fill=hexed(INK) + (255,))


DRAWINGS = {"turnip": turnip, "stripes": stripes}
