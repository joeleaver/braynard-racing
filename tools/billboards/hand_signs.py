"""The hand-painted country signs: who painted each, on what, and what it says.

The misspellings are the joke (CRON, PUNKINS, CHIKINS, DELISHUS): never correct them.
Words with a share, as ("ask first", 0.6), are set that much smaller than a full line.
"""
import numpy as np
from PIL import Image, ImageDraw

from .blanks import BLANKS
from .brush import board, brushed, letters, seed_of

PX = 256  # pixels to a metre of board

CREAM, BLACK, RED, WHITE = "#f6ecd2", "#1f1c1a", "#b3261b", "#f7f2e6"

# Each painter keeps to their own lettering and habits, so no two signs by different people match.
PAINTERS = {
    "stand": dict(font="marker", drips=6, jitter=1.0),
    "cron": dict(font="knewave", jitter=1.2, shrink=0.3),
    "hettie": dict(font="chilanka", weight=0.045, jitter=.6),
    "bees": dict(font="turncoat", weight=0.03, jitter=.6),
    "punkin": dict(font="finger", weight=0.02, jitter=1.6, drips=4),
    "muck": dict(font="dokdo", weight=0.03, dry=.7, jitter=1.2),
    "keepout": dict(font="sister", weight=0.03, jitter=.8, drips=3),
    "cow": dict(font="gaegu", weight=0.05, jitter=2.0, drips=9),
    "chicken": dict(font="rocksalt", weight=0.075, jitter=1.2, dry=.12),
    "max": dict(font="caveat", weight=0.03, jitter=.5, slope=.35),
    "major": dict(font="mansalva", weight=0.03, jitter=.25, dry=.2),
    "scraps": dict(font="dokdo", weight=0.05, jitter=2.4, drips=5),
    "nobody": dict(font="gochi", weight=0.012, jitter=.8, dry=.4),
    "open": dict(font="grace", weight=0.008, jitter=.8),
    "shut": dict(font="marker", jitter=.6),
    "lower": dict(font="eastsea", weight=0.03, jitter=1.0),
    "hump": dict(font="gaegu", weight=0.04, jitter=1.0),
    "shave": dict(font="caveat", jitter=.18, dry=.12, weight=0.012),
}

SIGNS = {
    "farm_stand": dict(by="stand", on="planks", paint=RED, lines=["FARM", "STAND"], shrink=.22, art="arrow_right", area=(0, 0, .74, 1)),
    "sweet_cron": dict(by="cron", on="door", coat="#3f7d78", worn=.45, paint="#f5d04a", lines=["SWEET CRON"]),
    "cron_arrow": dict(by="cron", on="arrow", coat="#3f7d78", worn=.45, paint="#f5d04a", lines=["CRON"], area=(.06, .05, .86, .95), margin=.05),
    "eggs": dict(by="hettie", on="pallet", paint=WHITE, lines=[("EGGS", 2), "Hettie says", ("ask first", 1.05)], margin=.02),
    "honey": dict(by="bees", on="planks", coat="#e9b430", worn=.4, paint=BLACK, lines=["HONEY"], art="bee", area=(.0, .12, .68, .88)),
    "punkins": dict(by="punkin", on="ply", coat="#f0e4c8", worn=.35, paint="#d4611a", lines=["PUNKINS"], art="punkin", area=(0, 0, 1, .55), shrink=.25),
    "free_manure": dict(by="muck", on="planks", paint="#4a2a12", lines=[("FREE MANURE", .9), "YOU LOAD"]),
    "missed_cron": dict(by="cron", on="ply", coat="#3f7d78", worn=.35, paint="#f5d04a", lines=["TURN BACK", ("YOU MISSED", .85), "THE CRON"], shrink=.12),
    "no_trespassing": dict(by="keepout", on="long", coat="#efe6d0", worn=.4, paint=RED, lines=["NO TRESPASSING"], area=(0, 0, 1, .55),
                           under=dict(font="gaegu", weight=.05, paint=BLACK, lines=["THIS MEANS YOU MAX"], area=(.12, .5, .95, 1), jitter=1.6)),
    # The ranch feud: the cows, then the chickens, then both.
    "feud_cows": dict(by="cow", on="ply", coat="#efe6d2", worn=.35, paint=BLACK, lines=["CHIKINS ARE", ("DELISHUS.", 1.2), ("SIGNED, NOT A COW", .6)]),
    "feud_chickens": dict(by="chicken", on="ply", coat="#e3ecec", worn=.2, paint="#8f1410", lines=["TRY THE BEEF.", ("SIGNED, NOT A CHIKIN", .7)]),
    "feud_truce": dict(by="cow", on="door", coat="#efe6d2", worn=.4, paint=BLACK, lines=["OK. EVERYBODY"], area=(0, 0, 1, .52), drips=5,
                       under=dict(font="rocksalt", weight=.055, paint="#a3231c", lines=["EAT CRON"], area=(.1, .48, .92, 1), jitter=1.4)),
    # The county's own silly election.
    "vote_max": dict(by="max", on="ply", coat="#2c5fa8", worn=.2, paint=WHITE, lines=[("MAX", 1.6), ("FOR MAYOR", .9), ("HE'S ALREADY WON", .7), ("(ASK HIM)", .6)]),
    "vote_major": dict(by="major", on="ply", coat="#f3ecd9", worn=.12, paint="#26364f", lines=[("THE", .55), ("MAJOR", 1.4), ("A STEADY WING", .7)]),
    "vote_scraps": dict(by="scraps", on="planks", paint="#2d6b34", lines=[("SCRAPS 4 MAYOR", 1.0), ("HE ATE THE", .8), ("OTHER SIGNS", .8)]),
    "vote_eaten": dict(by="major", on="ply", coat="#8e3b63", worn=.15, paint=CREAM, lines=["VOTE FOR", "SOMEBODY", "SENSIBLE"], bites=[(1.0, .1, .3), (.72, -.04, .23), (1.02, .55, .25), (.93, .95, .2), (.55, 1.03, .17)]),
    "vote_nobody": dict(by="nobody", on="long", coat="#e6dfca", worn=.5, paint="#2f3338", lines=[("RE-ELECT NOBODY", 1.0), ("NOBODY CARES", .85)]),
    "gate_open": dict(by="open", on="ply", paint=WHITE, coat="#3f6b30", worn=.2, lines=["KEEP THE", "GATE OPEN"]),
    "gate_shut": dict(by="shut", on="ply", paint=BLACK, coat="#e3b23b", worn=.4, lines=["SHUT", "THE GATE"]),
    "hump_lower": dict(by="lower", on="planks", paint=WHITE, coat="#7a3b2e", worn=.5, lines=["LOWER THE", ("HUMPBACK BRIDGE", .85)]),
    "hump_leave": dict(by="hump", on="ply", paint="#6b1f52", coat="#f1e3c0", worn=.3, lines=["LEAVE", "OUR HUMP", "ALONE"]),
}

NAME = "Braynardshave"
# One row a board; "|" is where its words break over two lines.
RHYMES = {
    "fleece": ["Duvet's|fleece", "grew past|their knees", "now|they race", "with twice|the breeze"],
    "cow": ["The cow|ahead", "won't move|for you", "she was|here", "at half|past two"],
    "grass": ["He passed|on grass", "he passed|on gravel", "he passed|the pond", "but not|by travel"],
    "goat": ["A whiskered|goat", "may win|the race", "but who|would kiss", "that prickly|face?"],
}
for rhyme, rows in RHYMES.items():
    for i, row in enumerate(rows):
        SIGNS[f"shave_{rhyme}_{i + 1}"] = dict(by="shave", on="shave", coat="#b3201d", worn=.1, paint=CREAM, lines=row.split("|"), margin=.06)
SIGNS["shave_name"] = dict(by="shave", on="shave_last", coat="#b3201d", worn=.1, paint=CREAM, lines=[NAME], margin=.03, font="knewave")

LETTERING = ("jitter", "slope", "shrink", "weight", "margin")


def part(size, area, lines, style, rng):
    """Lettering set inside a share (x0, y0, x1, y1) of the board."""
    w, h = size
    x0, y0, x1, y1 = (round(a * b) for a, b in zip(area, (w, h, w, h)))
    out = np.zeros((h, w), np.float32)
    out[y0:y1, x0:x1] = letters((x1 - x0, y1 - y0), lines, style["font"], rng, **{k: style[k] for k in LETTERING if k in style})
    return out


def stroke(size, paths, width):
    """A few strokes of a full brush, as shares of the board."""
    w, h = size
    im = Image.new("L", (w * 2, h * 2), 0)
    d = ImageDraw.Draw(im)
    r = width * PX
    for path in paths:
        pts = [(x * w * 2, y * h * 2) for x, y in path]
        d.line(pts, fill=255, width=int(r * 2), joint="curve")
        for x, y in pts:
            d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255


def blob(size, x, y, rx, ry):
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.hypot((xx / w - x) * w / (rx * PX), (yy / h - y) * h / (ry * PX))
    return np.clip((1 - d) * rx * PX, 0, 1).astype(np.float32)


def art(kind, size):
    """The small pictures the painters managed: layers of (paint, coverage)."""
    if kind == "arrow_right":
        return [(RED, stroke(size, [[(.76, .5), (.93, .48)], [(.87, .3), (.94, .48), (.86, .68)]], .022))]
    if kind == "bee":
        x, y = .82, .5
        wings = np.maximum(blob(size, x - .035, y - .17, .06, .085), blob(size, x + .045, y - .16, .055, .08))
        body = blob(size, x, y + .04, .135, .09)
        stripes = np.minimum(body, stroke(size, [[(x + k, y - .1), (x + k - .01, y + .18)] for k in (-.045, .005, .055)], .013))
        more = stroke(size, [[(x - .1, y - .02), (x - .125, y - .1)], [(x + .09, y + .05), (x + .112, y + .06)]], .006)
        eye = blob(size, x - .072, y + .02, .014, .014)
        trail = stroke(size, [[(x - .09 - .02 * i, y + .3 + .03 * np.sin(i * 1.4))] * 2 for i in range(5)], .006)
        return [(WHITE, wings), ("#d9791c", body), (BLACK, np.maximum.reduce([stripes, more, eye, trail]))]
    if kind == "punkin":
        x, y = .5, .74
        body = np.maximum.reduce([blob(size, x + k, y, .11, .155) for k in (-.08, 0, .08)])
        ribs = stroke(size, [[(x + k, y - .12), (x + k * 1.35, y), (x + k, y + .12)] for k in (-.05, .05)], .006)
        return [("#e0701f", body), ("#a8430f", ribs), ("#3d6b2c", stroke(size, [[(x, y - .15), (x + .02, y - .24)]], .018))]
    raise ValueError(kind)


def paint(name):
    """The finished face as an RGBA picture. Alpha is 0 only where a sign has been bitten."""
    spec = SIGNS[name]
    style = {**PAINTERS[spec["by"]], **spec}
    blank = BLANKS[spec["on"]]
    seed = seed_of(name)
    rng = np.random.default_rng(seed)
    img, solid, grain = board(blank, seed, PX, spec.get("coat"), spec.get("worn", .35))
    size = (img.shape[1], img.shape[0])
    for paint_, cover in art(spec["art"], size) if "art" in spec else []:
        img = brushed(img, grain, cover, paint_, rng, PX, .3, 0, solid)
    for style_, area in ((style, spec.get("area", (0, 0, 1, 1))), *(((spec["under"], spec["under"]["area"]),) if "under" in spec else ())):
        cover = part(size, area, style_["lines"], style_, rng)
        img = brushed(img, grain, cover, style_["paint"], rng, PX, style_.get("dry", .35), style_.get("drips", 0), solid)
    alpha = np.ones((size[1], size[0]), np.float32)
    if "bites" in spec:
        alpha, rim = bitten(size, spec["bites"], rng)
        img = img * (1 - rim[..., None]) + np.array((222, 184, 128), np.float32) * rim[..., None]
    return Image.fromarray(np.dstack([np.clip(img, 0, 255), alpha * 255]).astype("uint8"), "RGBA")


def bitten(size, bites, rng, px=PX):
    """What is left after `bites` (x, y as shares, radius in metres), and the pale splintered rim round them."""
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    left = np.full((h, w), 1e9, np.float32)
    for bx, by, r in bites:
        a = np.arctan2(yy - by * h, xx - bx * w)
        teeth = .07 * np.abs(np.sin(a * 5.5 + bx * 9)) + .02 * np.sin(a * 23)
        left = np.minimum(left, np.hypot(xx - bx * w, yy - by * h) - r * px * (1 - teeth))
    rim = np.clip(1 - left / (.016 * px), 0, 1) * (left > 0)
    return np.clip(left + .5, 0, 1), np.clip(rim * 1.4, 0, 1)
