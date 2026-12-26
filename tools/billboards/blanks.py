"""The blank boards the country signs are painted on: each a few planks, sheets or slats, as outlines in metres.

One list serves both sides: the painter (hand_signs.py) paints wood plank by plank from it, and the modeller
(models.py) cuts the same planks in 3D, so the paint always lies on the plank it was painted for.

An outline runs clockwise from its top left, x to the right and y down, from the board's top-left corner.
"""


def _r(x0, y0, x1, y1, wob=(0, 0, 0, 0, 0, 0, 0, 0)):
    """A plank from (x0, y0) to (x1, y1), its corners off square by `wob` (dx, dy for each)."""
    a, b, c, d, e, f, g, h = wob
    return [(x0 + a, y0 + b), (x1 + c, y0 + d), (x1 + e, y1 + f), (x0 + g, y1 + h)]


# name: size in metres, planks (outline, grain direction, wood), and how far each stands proud of the back.
BLANKS = {
    # Three scrap planks, their ends sawn anyhow.
    "planks": dict(size=(1.5, 0.84), thick=0.03, planks=[
        (_r(0.05, 0.02, 1.46, 0.27, (0, 0, 0, .01, .02, 0, -.02, .0)), "x", "grey"),
        (_r(0.01, 0.285, 1.49, 0.55, (0, 0, -.03, 0, 0, 0, .02, 0)), "x", "tan"),
        (_r(0.07, 0.565, 1.42, 0.82, (-.02, 0, .03, 0, 0, .01, 0, 0)), "x", "grey"),
    ]),
    # Two long planks: a gate or fence sign.
    "long": dict(size=(1.8, 0.56), thick=0.03, planks=[
        (_r(0.02, 0.01, 1.77, 0.27, (0, .01, 0, 0, .02, 0, 0, 0)), "x", "tan"),
        (_r(0.06, 0.285, 1.79, 0.55, (0, 0, 0, 0, -.03, 0, -.03, 0)), "x", "brown"),
    ]),
    # An old door on its side, two sunk panels and most of its paint.
    "door": dict(size=(1.9, 0.8), thick=0.045, planks=[
        (_r(0.0, 0.0, 1.9, 0.8), "x", "door"),
    ]),
    # A shipping pallet stood on end: five slats with gaps between.
    "pallet": dict(size=(1.2, 1.1), thick=0.022, planks=[
        (_r(0.0, 0.225 * i, 1.2, 0.225 * i + 0.195, (.004 * i, 0, -.005 * (i % 3), 0, 0, 0, 0, 0)), "x", ("tan", "grey", "brown")[i % 3]) for i in range(5)
    ]),
    # An offcut of plywood, painted one colour first.
    "ply": dict(size=(1.3, 0.9), thick=0.018, planks=[(_r(0.01, 0.01, 1.29, 0.89, (0, .015, -.02, 0, 0, -.01, 0, 0)), "x", "ply")]),
    # A plank with one end sawn to a point (it points right; the paint turns it round).
    "arrow": dict(size=(1.4, 0.4), thick=0.03, planks=[
        ([(0.0, 0.03), (1.14, 0.0), (1.4, 0.2), (1.14, 0.4), (0.02, 0.37), (0.07, 0.2)], "x", "tan"),
    ]),
    # Braynardshave: one neat red board, all alike.
    "shave": dict(size=(1.3, 0.64), thick=0.028, planks=[(_r(0.0, 0.0, 1.3, 0.64), "x", "shave")]),
    # The last of each rhyme, wide enough for its one long word to be read from as far off as the others.
    "shave_last": dict(size=(2.3, 0.64), thick=0.028, planks=[(_r(0.0, 0.0, 2.3, 0.64), "x", "shave")]),
}
