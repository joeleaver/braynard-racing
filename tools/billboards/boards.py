"""The Ring's billboards: one big picture and seven words or fewer, set in Lilita One.

A picture in art/ is either a scene, which fills one end of the board behind a slanted edge, or one of the game's own
racers, photographed in the editor and cut out (photos.py), on the board's colour. Other boards are flat paint (drawings.py)
or lettering alone.
"""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from .brush import ROOT, noise, seed_of
from .drawings import CREAM, DRAWINGS, INK, hexed
from .hand_signs import bitten

LILITA = os.path.join(ROOT, "art/fonts/lilita-one/LilitaOne-Regular.ttf")
# Shapes: metres wide and tall, and pixels to a metre.
SHAPES = {"wide": (12.0, 4.0, 84), "tall": (5.0, 8.0, 78), "barn": (10.0, 5.0, 84)}
# Only approved pictures go on a board (Joe, 2026-12-25): the DJs' approved concepts, and the racers as they are in the game.
RACERS = "art/billboards/racers/"
MABEL, MAX, SCRAPS, MAJOR, DUVET, HETTIE = (f"{RACERS}{who}.png" for who in ("mabel", "max", "scraps", "the_major", "duvet", "hettie"))
MAX_KART, PUDDLES_KART, MAJOR_KART = (f"{RACERS}kart_{who}.png" for who in ("max", "puddles", "major"))

# words: (text, size as a share of the board's height, colour). at: the words' box as shares (x0, y0, x1, y1).
# scene: (file, crop as shares of the picture, which end it fills, how much of the board).
# figures: (file, centre x and foot y as shares of the board, height as a share of it), back to front.
# drawn: (what, where...): something plain painted flat, in front of the figures (drawings.py).
BOARDS = {
    "bpm_strut": dict(shape="wide", ground=("#3a1466", "#7a1f8a"), rays=.10, scene=("art/concepts/dj-strut.png", (0, .04, 1, .86), "right", .44),
                      words=[("BPM 104.1", .40, "#ffd23c"), ("SHAKE A TAIL FEATHER", .19, CREAM)], at=(.025, .08, .495, .92)),
    "kcorn_earl": dict(shape="wide", ground=("#e9a51e", "#f7cf4c"), rays=.08, scene=("art/concepts/dj-easy-earl.png", (0, .0, 1, .84), "left", .44),
                       words=[("K-CORN 98.7", .36, "#8c1f16"), ("NO HURRY. IT'S EARL.", .19, INK)], at=(.515, .08, .98, .92)),
    "hay_gus": dict(shape="wide", ground=("#2f5a3c", "#4c7d4d"), rays=.0, scene=("art/concepts/dj-old-gus.png", (.05, 0, 1, .8), "right", .44),
                    words=[("HAY 1050", .42, "#f3dfa6"), ("OLDER THAN YOUR TRACTOR", .17, CREAM)], at=(.025, .08, .495, .92)),
    "milk_run": dict(shape="wide", ground=("#1f6fb0", "#6fb7e4"), rays=.0,
                     figures=[(MABEL, .37, 1.14, .84), (MABEL, .06, 1.14, .84), (MABEL, .215, 1.62, 1.52)],
                     words=[("THE MILK RUN", .30, CREAM), ("FORTY COWS. ONE ROAD.", .20, "#ffd95a")], at=(.47, .08, .98, .92)),
    "barnyard_loop": dict(shape="wide", ground=("#b3261b", "#d9482b"), rays=.10, figures=[(MAX_KART, .79, .98, .93)],
                          words=[("BARNYARD LOOP", .30, "#ffd95a"), ("HOLD YOUR HORSES", .21, CREAM)], at=(.02, .08, .58, .92)),
    "max": dict(shape="wide", ground=("#1f5fc0", "#a9dcf5"), rays=.22, figures=[(MAX, .79, 1.50, 1.44)],
                words=[("FASTEST IN", .29, CREAM), ("THE COUNTY", .29, CREAM), ("(SAYS MAX)", .17, "#ffd95a")], at=(.03, .07, .60, .93)),
    "bathtub": dict(shape="wide", ground=("#f6e7c4", "#f6e7c4"), rays=.0, figures=[(PUDDLES_KART, .22, .96, .90)],
                    words=[("BUCKLE UP", .40, "#c2281d"), ("EVEN IN A BATHTUB", .21, INK)], at=(.46, .08, .98, .92)),
    "scraps": dict(shape="wide", ground=("#3f8f7c", "#69b79c"), rays=.0, figures=[(SCRAPS, .64, 1.60, 1.54)],
                   words=[("I ATE", .34, CREAM), ("THE REST OF", .22, CREAM), ("THIS SIGN", .30, "#ffd95a")], at=(.03, .05, .47, .95),
                   bites=[(.99, .08, 1.5), (.90, .30, .95), (.93, .62, 1.15), (1.0, .95, 1.35), (1.03, .43, .9), (.80, -.03, .7), (.83, 1.03, .62)]),
    "cows": dict(shape="wide", ground=("#5a9a3c", "#8cc152"), rays=.0, figures=[(MABEL, .82, 1.74, 1.68)],
                 words=[("COWS HAVE", .28, CREAM), ("RIGHT OF WAY.", .28, CREAM), ("ALWAYS.", .28, "#ffe066")], at=(.03, .05, .64, .95)),
    "tea_goose": dict(shape="tall", ground=("#e8f0df", "#bcd9c4"), rays=.0, figures=[(MAJOR, .5, .98, .62)],
                      words=[("TEA ROOM", .125, "#8e2f4a"), ("MIND THE GOOSE", .085, "#2f5a4a")], at=(.05, .02, .95, .33)),
    # Each station's second board.
    "bpm_tail": dict(shape="tall", ground=("#c21d7a", "#4a1580"), rays=.12, scene=("art/concepts/dj-strut.png", (.08, .02, .92, .80), "foot", .62),
                     words=[("BPM 104.1", .12, "#ffd23c"), ("DISCO NEVER LEFT", .075, CREAM)], at=(.05, .02, .95, .36)),
    "kcorn_speeds": dict(shape="wide", ground=("#7c2418", "#a83a22"), rays=.0, scene=("art/concepts/dj-easy-earl.png", (.12, .02, .88, .66), "right", .40),
                         words=[("K-CORN 98.7", .34, "#f7cf4c"), ("TWO SPEEDS:", .18, CREAM), ("SLOW AND STOPPED", .18, CREAM)], at=(.025, .06, .535, .94)),
    "hay_when": dict(shape="wide", ground=("#ead9a8", "#d8bf80"), rays=.0, scene=("art/concepts/dj-old-gus.png", (.12, .0, .92, .62), "left", .40),
                     words=[("HAY 1050", .40, "#2f5a3c"), ("HE REMEMBERS WHEN", .20, INK)], at=(.475, .08, .98, .92)),
    # And its third.
    "bpm_sunrise": dict(shape="wide", ground=("#0f6f78", "#1fa39a"), rays=.10, scene=("art/concepts/dj-strut.png", (.12, .04, .92, .66), "left", .42),
                        words=[("BPM 104.1", .40, "#ffd23c"), ("STILL UP AT SUNRISE", .19, CREAM)], at=(.505, .08, .98, .92)),
    "kcorn_there": dict(shape="tall", ground=("#f7cf4c", "#e9a51e"), rays=.0, scene=("art/concepts/dj-easy-earl.png", (.06, 0, .94, .80), "foot", .60),
                        words=[("K-CORN 98.7", .12, "#8c1f16"), ("HE'LL GET THERE", .085, INK)], at=(.05, .02, .95, .38)),
    "hay_mono": dict(shape="tall", ground=("#2f5a3c", "#4c7d4d"), rays=.0, scene=("art/concepts/dj-old-gus.png", (.08, 0, .92, .76), "foot", .60),
                     words=[("HAY 1050", .13, "#f3dfa6"), ("NOW IN MONO", .10, CREAM)], at=(.05, .02, .95, .38)),
    "duvet": dict(shape="wide", ground=("#b9a6dc", "#e3d8f3"), rays=.0, figures=[(DUVET, .80, 1.30, 1.24)],
                  words=[("DUVET'S BEDS", .33, "#4b2f7f"), ("SLEPT IN. A LOT.", .22, INK)], at=(.03, .08, .60, .92)),
    "hettie": dict(shape="wide", ground=("#f2c230", "#f7db72"), rays=.08, figures=[(HETTIE, .20, 1.34, 1.28)],
                   words=[("HETTIE'S EGGS", .33, "#a3231c"), ("ASK HER FIRST", .23, INK)], at=(.40, .08, .98, .92)),
    "sailing": dict(shape="wide", ground=("#1d3f66", "#4f93b8"), rays=.0, figures=[(MAJOR_KART, .80, .97, .92)],
                    words=[("LEARN TO SAIL", .32, CREAM), ("ASK THE MAJOR", .24, "#ffd95a")], at=(.03, .08, .58, .92)),
    # Lettering and flat paint alone: no picture to approve.
    "hornets": dict(shape="wide", ground=("#f5c21b", "#f5c21b"), rays=.0, drawn=("stripes",),
                    words=[("HORNETS", .42, INK), ("DO NOT HONK", .26, "#a3231c")], at=(.10, .08, .90, .92)),
    "turnip_3": dict(shape="wide", ground=("#2a7f8f", "#7cc0b4"), rays=.0, drawn=("turnip", .82, .62, .27),
                     words=[("WORLD'S LARGEST", .24, CREAM), ("TURNIP", .36, "#ffd95a"), ("3 MILES", .20, CREAM)], at=(.03, .05, .64, .95)),
    "turnip_2": dict(shape="wide", ground=("#2a7f8f", "#7cc0b4"), rays=.0, drawn=("turnip", .80, .72, .40),
                     words=[("TURNIP", .44, "#ffd95a"), ("2 MILES", .28, CREAM)], at=(.03, .08, .56, .92)),
    "turnip_missed": dict(shape="wide", ground=("#2a7f8f", "#7cc0b4"), rays=.0, drawn=("turnip", 1.0, .72, .40),
                          words=[("YOU MISSED", .34, CREAM), ("THE TURNIP", .34, "#ffd95a")], at=(.03, .08, .74, .92)),
    "your_ad": dict(shape="wide", ground=("#efe9dc", "#e2d9c5"), rays=.0,
                    words=[("YOUR AD HERE.", .36, INK), ("PLEASE. ANYONE.", .22, "#a3231c")], at=(.05, .08, .95, .92)),
}

# Adverts painted straight on a barn's side, years ago: where the paint has gone, bare grey boards show, whatever colour the
# rest of the barn is (red ones looked like blood). Not on the sheet (make.py) until there is a barn to paint.
BARNS = {
    "drink_milk": dict(shape="barn", ground=("#23486b", "#23486b"), rays=.0, figures=[(MABEL, .80, 1.74, 1.64)], worn=.13,
                       words=[("DRINK MILK", .36, CREAM), ("MABEL INSISTS", .24, "#f2c94c")], at=(.035, .10, .575, .90)),
}


def cropped(path, crop):
    im = Image.open(os.path.join(ROOT, path)).convert("RGBA")
    w, h = im.size
    return im.crop(tuple(round(a * b) for a, b in zip(crop, (w, h, w, h))))


def ground(size, colours, rays, centre):
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    t = (yy / h)[..., None]
    img = np.array(hexed(colours[0]), np.float32) * (1 - t) + np.array(hexed(colours[1]), np.float32) * t
    if rays:
        a = np.arctan2(yy - centre[1] * h, xx - centre[0] * w)
        img += np.clip(np.sin(a * 22) * 6, -1, 1)[..., None] * 255 * rays * .5
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).convert("RGBA")


def scene(board, path, crop, side, share):
    """The scene over one end, its inner edge slanted, with a cream band along the slant; or across the board's foot."""
    w, h = board.size
    im = cropped(path, crop)
    if side == "foot":
        tall = round(h * share)
        k = max(w / im.width, tall / im.height)
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
        x = (im.width - w) // 2
        board.paste(im.crop((x, 0, x + w, tall)), (0, h - tall))
        ImageDraw.Draw(board).rectangle([0, h - tall - round(w * .02), w, h - tall], fill=hexed(CREAM) + (255,))
        return
    wide = round(w * share) + round(h * .16)
    k = max(wide / im.width, h / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    x, y = (im.width - wide) // 2, round((im.height - h) * .35)
    im = im.crop((x, y, x + wide, y + h))
    lean, band = round(h * .16), round(h * .035)
    mask, strip = Image.new("L", (wide, h), 0), Image.new("L", (wide, h), 0)
    edge = [(lean, 0), (wide, 0), (wide, h), (0, h)] if side == "right" else [(0, 0), (wide, 0), (wide - lean, h), (0, h)]
    ImageDraw.Draw(mask).polygon(edge, fill=255)
    ImageDraw.Draw(strip).line([edge[0], edge[3]] if side == "right" else [edge[1], edge[2]], fill=255, width=band)
    im.paste(hexed(CREAM) + (255,), (0, 0), strip)
    mask = Image.fromarray(np.maximum(np.asarray(mask), np.asarray(strip)))
    board.paste(im, (w - wide if side == "right" else 0, 0), mask)


def figure(board, path, cx, foot, tall):
    w, h = board.size
    im = Image.open(os.path.join(ROOT, path)).convert("RGBA")
    k = h * tall / im.height
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    at = (round(cx * w - im.width / 2), round(foot * h - im.height))
    shade = Image.new("RGBA", board.size)
    shade.paste((30, 20, 15, 90), (at[0] + round(h * .02), at[1] + round(h * .02)), im)
    board.alpha_composite(shade.filter(ImageFilter.GaussianBlur(h * .012)))
    top = Image.new("RGBA", board.size)
    top.paste(im, at)
    board.alpha_composite(top)


def words(board, lines, at):
    """The lines, each as big as asked or as fits, stacked in the middle of their box."""
    w, h = board.size
    x0, y0, x1, y1 = at[0] * w, at[1] * h, at[2] * w, at[3] * h
    set_ = []
    for text, share, colour in lines:
        size = int(h * share / .72)
        f = ImageFont.truetype(LILITA, size)
        wide = f.getlength(text)
        if wide > x1 - x0:
            size = int(size * (x1 - x0) / wide)
            f = ImageFont.truetype(LILITA, size)
        box = f.getbbox("H")
        set_.append((text, f, colour, box[3] - box[1], box[1]))
    room = (y1 - y0) - sum(s[3] for s in set_)
    gap = min(room / max(1, len(set_)), h * .09)
    y = y0 + ((y1 - y0) - sum(s[3] for s in set_) - gap * (len(set_) - 1)) / 2
    d = ImageDraw.Draw(board)
    for text, f, colour, cap, top in set_:
        x = (x0 + x1) / 2 - f.getlength(text) / 2
        dark = sum(hexed(colour)) > 380
        if dark:
            drop = max(2, round(cap * .06))
            d.text((x + drop, y - top + drop), text, font=f, fill=hexed(INK) + (255,), stroke_width=max(1, round(cap * .045)), stroke_fill=hexed(INK) + (255,))
        d.text((x, y - top), text, font=f, fill=hexed(colour) + (255,), stroke_width=max(1, round(cap * .03)) if dark else 0, stroke_fill=hexed(INK) + (255,))
        y += cap + gap


def weather(img, seed, px):
    """A season or two outdoors: paper joins, a little fade and rain streaks. Light, so the picture stays bright."""
    rng = np.random.default_rng(seed)
    a = np.asarray(img).astype(np.float32)
    h, w = a.shape[:2]
    a[..., :3] += noise(rng, h, w, .5 * px, .06 * px)[..., None] * 2.2
    step = w / max(1, round(w / px / 2.4))
    for i in range(1, round(w / step)):
        x = round(i * step)
        a[:, x - 1:x + 1, :3] *= .86
        a[:, x + 1:x + 2, :3] = np.minimum(255, a[:, x + 1:x + 2, :3] * 1.07)
    return a


def flaked(img, seed, px, worn):
    """Old paint on upright boards: sun-faded, gone in long flakes, most along the boards' edges and near the ground."""
    rng = np.random.default_rng(seed)
    h, w = img.shape[:2]
    board = .24 * px
    across = np.arange(w) / board
    edge = np.abs(across % 1 - .5) * 2    # 1 at a joint, 0 in a board's middle
    each = rng.normal(0, .35, int(across[-1]) + 1)[across.astype(int)]    # some boards took the paint better
    lie = noise(rng, h, w, .45 * px, .045 * px) + .6 * noise(rng, h, w, .12 * px, .02 * px)
    lie = lie / lie.std() + each + 1.3 * edge ** 6 + .8 * (np.linspace(0, 1, h)[:, None] ** 3)
    gone = lie > np.quantile(lie, 1 - worn)
    grey = img[..., :3].mean(-1, keepdims=True)
    img[..., :3] = (img[..., :3] * .72 + grey * .28) * .90 + 14
    bare = np.array((166, 156, 140), np.float32) * (1 + .10 * noise(rng, h, w, .5 * px, .008 * px) - .45 * (edge > .92))[..., None]
    img[..., :3] = np.where(gone[..., None], bare, img[..., :3] * (1 - .22 * (edge > .92))[None, :, None])
    return img


def paint(name):
    spec = BOARDS.get(name) or BARNS[name]
    W, H, px = SHAPES[spec["shape"]]
    size = (round(W * px) * 2, round(H * px) * 2)
    board = ground(size, spec["ground"], spec["rays"], (.75 if spec.get("scene", (0, 0, ""))[2] == "right" else .3, .6))
    if "scene" in spec:
        scene(board, *spec["scene"])
    for one in spec.get("figures", ()):
        figure(board, *one)
    if "drawn" in spec:
        what, *where = spec["drawn"]
        DRAWINGS[what](board, *where)
    words(board, spec["words"], spec["at"])
    board = board.resize((size[0] // 2, size[1] // 2), Image.LANCZOS)
    a = weather(board, seed_of(name), px)
    if "bites" in spec:
        left, rim = bitten(board.size, spec["bites"], np.random.default_rng(1), px * 1.0)
        a[..., :3] = a[..., :3] * (1 - rim[..., None]) + np.array((226, 190, 134), np.float32) * rim[..., None]
        a[..., 3] = left * 255
    else:
        a[..., 3] = 255
    if "worn" in spec:
        a = flaked(a, seed_of(name), px, spec["worn"])
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
