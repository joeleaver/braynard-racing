"""Paint and wood for the hand-made signs: planks with grain, knots and nails, and lettering laid on with a brush."""
import os
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HAND = os.path.join(ROOT, "art/fonts/hand")
FONTS = {
    "caveat": "caveatbrush/CaveatBrush-Regular.ttf", "chilanka": "chilanka/Chilanka-Regular.ttf",
    "grace": "coveredbyyourgrace/CoveredByYourGrace.ttf", "dokdo": "dokdo/Dokdo-Regular.ttf",
    "eastsea": "eastseadokdo/EastSeaDokdo-Regular.ttf", "finger": "fingerpaint/FingerPaint-Regular.ttf",
    "gaegu": "gaegu/Gaegu-Bold.ttf", "gochi": "gochihand/GochiHand-Regular.ttf", "knewave": "knewave/Knewave-Regular.ttf",
    "sister": "loveyalikeasister/LoveYaLikeASister.ttf", "mansalva": "mansalva/Mansalva-Regular.ttf",
    "marker": "permanentmarker/PermanentMarker-Regular.ttf", "rocksalt": "rocksalt/RockSalt-Regular.ttf",
    "turncoat": "walterturncoat/WalterTurncoat-Regular.ttf",
}
WOODS = {  # light, dark
    "tan": ((201, 152, 98), (150, 101, 58)), "grey": ((172, 158, 138), (118, 104, 88)),
    "brown": ((158, 106, 64), (105, 66, 38)), "ply": ((214, 178, 126), (184, 144, 94)),
    "door": ((190, 150, 104), (140, 100, 62)), "shave": ((186, 140, 92), (140, 98, 60)),
}


def seed_of(*parts):
    return zlib.crc32("|".join(map(str, parts)).encode())


def rgb(c):
    if isinstance(c, str):
        c = c.lstrip("#")
        c = tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
    return np.array(c, np.float32)


def noise(rng, h, w, sy, sx):
    """Smooth noise about 0, spread about 1, its blobs sy × sx pixels."""
    n = gaussian_filter(rng.standard_normal((h, w)).astype(np.float32), (sy, sx), mode="wrap")
    return n / (n.std() + 1e-6)


def wood(h, w, kind, seed, px):
    """Bare wood, h × w pixels at `px` a metre, its grain running across."""
    rng = np.random.default_rng(seed)
    light, dark = map(rgb, WOODS[kind])
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    bend = noise(rng, h, w, 0.09 * px, 0.35 * px) * 0.012 * px
    knots = np.zeros((h, w), np.float32)
    for _ in range(rng.poisson(1.1 * w / px)):
        kx, ky, r = rng.uniform(0, w), rng.uniform(.2, .8) * h, rng.uniform(.012, .024) * px
        d = np.hypot((x - kx) * .6, y - ky)
        bend += np.sign(y - ky) * r * 1.6 * np.exp(-(d / (2.6 * r)) ** 2)
        knots = np.maximum(knots, np.exp(-(d / r) ** 2))
    lines = noise(rng, h, w, 0.006 * px, 0.6 * px)
    lines = map_coordinates(lines, [y + bend, x], order=1, mode="wrap")
    broad = map_coordinates(noise(rng, h, w, 0.03 * px, 0.8 * px), [y + bend, x], order=1, mode="wrap")
    t = np.clip(0.45 + 0.2 * lines + 0.18 * broad + 0.75 * knots, 0, 1)[..., None]
    out = light * (1 - t) + dark * t
    crack = np.clip((lines - 1.9) * 1.2, 0, 1)[..., None]
    return out * (1 - 0.45 * crack), lines


def outline_mask(poly, h, w, px):
    im = Image.new("L", (w * 2, h * 2), 0)
    ImageDraw.Draw(im).polygon([(p[0] * px * 2, p[1] * px * 2) for p in poly], fill=255)
    return np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255


def lay(base, colour, cover):
    c = np.clip(cover, 0, 1)[..., None]
    return base * (1 - c) + rgb(colour) * c


def paint_coat(base, lines, colour, rng, px, worn=0.35, mask=None):
    """A coat of old paint: thinner along the grain, flaked away in patches where it is `worn`."""
    h, w = lines.shape
    flake = noise(rng, h, w, 0.02 * px, 0.07 * px) + 0.5 * lines + 0.4 * noise(rng, h, w, 0.004 * px, 0.012 * px)
    cover = np.clip((flake + 2.4 - 3.0 * worn) * 1.6, 0, 1) * 0.96
    if mask is not None:
        cover = cover * mask
    shade = 1 + 0.035 * noise(rng, h, w, 0.004 * px, 0.12 * px)[..., None]
    return base * (1 - cover[..., None]) + np.clip(rgb(colour) * shade, 0, 255) * cover[..., None]


def nail(img, x, y, px, rng):
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    r = 0.0075 * px
    d = np.hypot(xx - x, yy - y)
    rust = np.exp(-((xx - x) / (r * 1.3)) ** 2) * np.exp(-np.clip(yy - y, 0, None) / (0.05 * px)) * (yy > y) * 0.4
    img[:] = lay(img, (120, 66, 34), rust)
    img[:] = lay(img, (92, 88, 84), np.clip(r + .7 - d, 0, 1))
    img[:] = lay(img, (196, 192, 186), np.clip(r * .45 + .5 - np.hypot(xx - x + r * .3, yy - y + r * .3), 0, 1))


def board(spec, seed, px, coat=None, worn=0.35):
    """The blank's face: bare or painted wood on every plank. Answers the picture and where there is wood."""
    W, H = spec["size"]
    w, h = round(W * px), round(H * px)
    img = np.zeros((h, w, 3), np.float32) + rgb((70, 52, 38))
    solid = np.zeros((h, w), np.float32)
    grain = np.zeros((h, w), np.float32)
    rng = np.random.default_rng(seed)
    for i, (poly, _, kind) in enumerate(spec["planks"]):
        m = outline_mask(poly, h, w, px)
        face, lines = wood(h, w, kind, seed + 17 * i + 1, px)
        face *= rng.uniform(0.93, 1.06)
        if kind == "door":
            face = door_panels(face, px)
        # A soft darker rim, as handled wood has.
        rim = np.clip(gaussian_filter(m, 0.012 * px) * 2 - 1, 0, 1)[..., None]
        face *= 0.8 + 0.2 * rim
        img = img * (1 - m[..., None]) + face * m[..., None]
        grain = np.where(m > .5, lines, grain)
        solid = np.maximum(solid, m)
    if coat:
        img = paint_coat(img, grain, coat, rng, px, worn, solid)
    for poly, _, kind in spec["planks"]:
        if kind in ("door", "ply"):
            continue
        xs, ys = [p[0] for p in poly], [p[1] for p in poly]
        for nx in (min(xs) + .11, max(xs) - (.36 if len(poly) > 4 else .11)):
            for t in (.28, .72):
                nail(img, nx * px, (min(ys) + (max(ys) - min(ys)) * t) * px, px, rng)
    return img, solid, grain


def door_panels(face, px):
    h, w = face.shape[:2]
    for x0, x1 in ((.1, .84), (.96, 1.78)):
        a, b, c, d = int(.13 * px), int(h - .13 * px), int(x0 * px), int(x1 * px)
        e = max(2, int(.014 * px))
        face[a:b, c:d] *= .95
        face[a:a + e, c:d] *= .62; face[a:b, c:c + e] *= .7
        face[b - e:b, c:d] = np.clip(face[b - e:b, c:d] * 1.2, 0, 255)
        face[a:b, d - e:d] = np.clip(face[a:b, d - e:d] * 1.12, 0, 255)
    return face


def letters(size, lines, font, rng, jitter=1.0, slope=0.0, shrink=0.0, weight=0.0, margin=0.07):
    """Coverage (0 to 1) of words set letter by letter: each a little off in size, lean and height.

    `shrink`: how much smaller the last letter of a line is than the first, from running out of room.
    `slope`: how far a line climbs (up is positive) over its length, as a share of its height."""
    w, h = size
    S = 2
    out = Image.new("L", (w * S, h * S), 0)
    path = os.path.join(HAND, FONTS[font])
    rows = [(t if isinstance(t, tuple) else (t, 1.0)) for t in lines]
    room = h * S * (1 - 2 * margin)
    total = sum(r[1] for r in rows)
    y = h * S * margin
    for text, share in rows:
        rowh = room * share / total
        base = 200
        f = ImageFont.truetype(path, base)
        cap = f.getbbox("E")
        caph = max(1, cap[3] - cap[1])
        fs = base * rowh * 0.78 / caph
        glyphs, x = [], 0.0
        n = max(1, len(text) - 1)
        for i, ch in enumerate(text):
            k = (1 - shrink * (i / n) ** 1.3) * (1 + 0.07 * jitter * rng.uniform(-1, 1))
            adv = f.getlength(ch) / base * (1.0 if ch != " " else 0.9)
            glyphs.append((ch, x, k))
            x += adv * k
        fit = min(1.0, w * S * (1 - 1.6 * margin) / max(1e-6, x * fs))
        fs *= fit
        left = (w * S - x * fs) / 2
        mid = y + rowh / 2
        for ch, gx, k in glyphs:
            if ch == " ":
                continue
            fz = max(8, int(fs * k))
            g = ImageFont.truetype(path, fz)
            bb = g.getbbox(ch, stroke_width=int(weight * fz))
            pad = int(fz * .3) + 4
            t = Image.new("L", (bb[2] - bb[0] + 2 * pad, bb[3] - bb[1] + 2 * pad), 0)
            ImageDraw.Draw(t).text((pad - bb[0], pad - bb[1]), ch, font=g, fill=255, stroke_width=int(weight * fz), stroke_fill=255)
            t = t.rotate(rng.uniform(-4, 4) * jitter, Image.BICUBIC)
            capk = caph / base * fz
            top = mid + capk / 2 - (g.getbbox("E")[3] - bb[1]) - slope * rowh * (gx * fs / (x * fs) - .5) + rng.uniform(-.045, .045) * capk * jitter
            px_, py_ = int(left + gx * fs + bb[0] - pad), int(top - pad)
            region = Image.new("L", out.size, 0)
            region.paste(t, (px_, py_))
            out = Image.fromarray(np.maximum(np.asarray(out), np.asarray(region)))
        y += rowh
    return np.asarray(out.resize((w, h), Image.LANCZOS), np.float32) / 255


def brushed(img, grain, cover, colour, rng, px, dry=0.4, drips=0, solid=None):
    """Lay `cover` on in paint: broken up along the grain where the brush ran `dry`, thicker at its edge, with drips."""
    h, w = cover.shape
    cover = cover.copy()
    if drips:
        ys, xs = np.where((cover > .6) & (np.roll(cover, -2, 0) < .3))
        d = Image.new("L", (w * 2, h * 2), 0)
        dr = ImageDraw.Draw(d)
        for _ in range(drips if len(xs) else 0):
            i = rng.integers(len(xs))
            x, y = xs[i] * 2, ys[i] * 2
            n, r = rng.uniform(.025, .11) * px * 2, rng.uniform(.0035, .006) * px * 2
            dr.line([(x, y - r * 2), (x + rng.uniform(-1, 1), y + n)], fill=255, width=max(2, int(r * 1.5)))
            dr.ellipse([x - r, y + n - r, x + r, y + n + r * 1.6], fill=255)
        cover = np.maximum(cover, np.asarray(d.resize((w, h), Image.LANCZOS), np.float32) / 255)
    # The edge wavers, as a hand's does.
    wx, wy = noise(rng, h, w, .012 * px, .012 * px) * .0022 * px, noise(rng, h, w, .012 * px, .012 * px) * .0022 * px
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cover = map_coordinates(cover, [yy + wy, xx + wx], order=1, mode="nearest")
    streak = .55 * grain + .7 * noise(rng, h, w, .0025 * px, .05 * px) + .5 * noise(rng, h, w, .05 * px, .08 * px)
    thin = np.clip((streak - 2.3 + 2.0 * dry) * .8, 0, .85)
    c = np.clip(cover * (1 - thin), 0, 1)
    if solid is not None:
        c = c * solid
    col = np.broadcast_to(rgb(colour), img.shape).copy()
    col *= 1 + .05 * noise(rng, h, w, .003 * px, .06 * px)[..., None]
    soft = gaussian_filter(cover, .004 * px)
    col += (np.clip(np.gradient(soft, axis=0), -.2, .2) * 260)[..., None] * -.35
    img = img * (1 - c[..., None]) + np.clip(col, 0, 255) * c[..., None]
    return img
