"""The boards themselves, as glbs: the wide billboard on its posts, the tall one on its single column, and the scrap
boards and post the country signs are made of. Plain stand-ins built to the measures the sculpted ones must keep.

Every surface wears one material, by its v: 0 to 1 is the picture, 2 to 3 the kit (kit.py), 4 to 5 the picture's back,
which takes only its cut edge. Models face +Z and stand on y = 0; a country board hangs from its middle.
"""
import os
import sys

import numpy as np
import trimesh

from .blanks import BLANKS
from .kit import BANDS

METRES = 2.0  # what one run across the kit covers


class Build:
    def __init__(self):
        self.p, self.n, self.uv, self.f = [], [], [], []

    def quad(self, a, b, c, d, uv):
        """Corners counter-clockwise seen from outside."""
        a, b, c, d = (np.asarray(v, float) for v in (a, b, c, d))
        n = np.cross(b - a, d - a)
        k = len(self.p)
        self.p += [a, b, c, d]
        self.n += [n / (np.linalg.norm(n) + 1e-12)] * 4
        self.uv += list(uv)
        self.f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]

    def kit(self, band, along, across, start=0.0):
        t, b = BANDS[band]
        pad = 0.012
        v0, v1 = 2 + t + pad, 2 + t + pad + min(b - t - 2 * pad, across / METRES)
        u0, u1 = start, start + along / METRES
        return [(u0, v1), (u1, v1), (u1, v0), (u0, v0)]

    def beam(self, a, b, wide, deep, band="timber", up=(0, 1, 0), ends=True):
        """A squared length from a to b."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        z = b - a
        L = np.linalg.norm(z)
        z /= L
        x = np.cross(up, z)
        if np.linalg.norm(x) < 1e-3:
            x = np.cross((0, 0, 1), z)
        x /= np.linalg.norm(x)
        y = np.cross(z, x)
        x, y = x * wide / 2, y * deep / 2
        s = (a[0] * .37 + b[1] * .21) % 1
        for p, q, w in ((x, y, deep), (y, -x, wide), (-x, -y, deep), (-y, x, wide)):
            uv = self.kit(band, L, w, s)
            self.quad(a + p - q, a + p + q, b + p + q, b + p - q, [uv[0], uv[3], uv[2], uv[1]])
        if ends:
            self.quad(b - x - y, b + x - y, b + x + y, b - x + y, self.kit(band, wide, deep))
            self.quad(a + x - y, a - x - y, a - x + y, a + x + y, self.kit(band, wide, deep))

    def tube(self, a, b, r, band="steel", sides=16, r2=None):
        a, b = np.asarray(a, float), np.asarray(b, float)
        r2 = r if r2 is None else r2
        z = (b - a) / np.linalg.norm(b - a)
        x = np.cross((0, 0, 1) if abs(z[2]) < .9 else (0, 1, 0), z)
        x /= np.linalg.norm(x)
        y = np.cross(z, x)
        L = np.linalg.norm(b - a)
        for i in range(sides):
            t0, t1 = 2 * np.pi * i / sides, 2 * np.pi * (i + 1) / sides
            d0, d1 = x * np.cos(t0) + y * np.sin(t0), x * np.cos(t1) + y * np.sin(t1)
            k = len(self.p)
            self.quad(a + d0 * r, a + d1 * r, b + d1 * r2, b + d0 * r2, self.wrap(band, L, r, i, sides))
            self.n[k:k + 4] = [d0, d1, d1, d0]

    def wrap(self, band, L, r, i, sides):
        t, b = BANDS[band]
        lo, hi = 2 + t + .012, 2 + b - .012
        # There and back across the band, so the seam doesn't show.
        at = lambda k: lo + (hi - lo) * (1 - abs(2 * k / sides - 1))
        return [(0, at(i)), (0, at(i + 1)), (L / METRES, at(i + 1)), (L / METRES, at(i))]

    def panel(self, w, h, y0, z, thick=0.1):
        """The picture and its back."""
        x = w / 2
        self.quad((-x, y0, z), (x, y0, z), (x, y0 + h, z), (-x, y0 + h, z), [(0, 1), (1, 1), (1, 0), (0, 0)])
        z -= thick
        self.quad((x, y0, z), (-x, y0, z), (-x, y0 + h, z), (x, y0 + h, z), [(1, 5), (0, 5), (0, 4), (1, 4)])

    def lamp(self, x, y, z, reach):
        """A lamp on an arm off the walkway, its shade turned up at the picture."""
        head = np.array((x, y, z + reach))
        self.beam((x, y - .1, z), head + (0, -.1, 0), .05, .05, "steel")
        aim = np.array((0, .80, -.60))
        self.tube(head - aim * .1, head + aim * .12, .09, "steel", 10, .2)
        g = head + aim * .10
        side, up = np.array((1., 0, 0)), np.cross((1., 0, 0), aim) * -1
        r = .17
        t, b = BANDS["glass"]
        v = 2 + (t + b) / 2
        self.quad(g - side * r - up * r, g + side * r - up * r, g + side * r + up * r, g - side * r + up * r, [(.5, v)] * 4)
        if np.dot(self.n[-1], aim) < 0:
            self.f[-2:] = [(a, c, b_) for a, b_, c in self.f[-2:]]
            self.n[-4:] = [aim] * 4

    def ladder(self, x, y0, y1, z):
        for s in (-.2, .2):
            self.beam((x + s, y0, z), (x + s, y1, z), .05, .05, "steel")
        for y in np.arange(y0 + .25, y1, .34):
            self.beam((x - .2, y, z), (x + .2, y, z), .035, .035, "steel", ends=False)

    def mesh(self):
        m = trimesh.Trimesh(np.array(self.p), np.array(self.f), vertex_normals=np.array(self.n), process=False)
        # trimesh's v runs up; a glb's runs down, as ours does.
        uv = np.array(self.uv, float)
        uv[:, 1] = 1 - uv[:, 1]
        m.visual = trimesh.visual.TextureVisuals(uv=uv, material=trimesh.visual.material.PBRMaterial(name="signboard", baseColorFactor=(200, 200, 200, 255), roughnessFactor=.8, metallicFactor=0.0))
        return m


def trim(b, w, h, y0, z, right=None, r=.09):
    """The frame round the picture; one that ends at `right` has no upright there."""
    x1 = w / 2 if right is None else right
    for y in (y0, y0 + h):
        b.beam((-w / 2 - r / 2, y, z), (x1 + (r / 2 if right is None else 0), y, z), .16, r, "trim")
    b.beam((-w / 2, y0, z), (-w / 2, y0 + h, z), r, .16, "trim")
    if right is None:
        b.beam((w / 2, y0, z), (w / 2, y0 + h, z), r, .16, "trim")


def walkway(b, w, y, z, lamps, deep=.75):
    for i in range(3):
        zz = z + (i + .5) * deep / 3
        b.beam((-w / 2, y, zz), (w / 2, y, zz), deep / 3 - .03, .05, "timber")
    n = max(2, round(w / 2.4))
    for i in range(n + 1):
        x = -w / 2 + .3 + i * (w - .6) / n
        b.beam((x, y - .08, z - .35), (x, y - .08, z + deep), .07, .1, "steel")
        b.beam((x, y - .75, z - .3), (x, y - .1, z + deep * .8), .05, .05, "steel")
    for i in range(lamps):
        x = (-.5 + (i + .5) / lamps) * w
        b.lamp(x, y + .05, z + deep, .65)


def wide(bitten=False):
    """12 × 4 m, on four timber posts braced behind, with a walkway, five lamps and a ladder."""
    b = Build()
    w, h, y0 = 12.0, 4.0, 3.4
    right = 2.75 if bitten else None
    b.panel(w, h, y0, .06)
    trim(b, w, h, y0, 0.01, right)
    for i, x in enumerate((-4.7, -1.6, 1.6, 4.7)):
        b.beam((x, -2.5, -.42), (x, y0 + h - (.25 if not bitten or x < 3 else .9), -.42), .32, .32)
        b.beam((x, -1.5, -3.6), (x, y0 + h * .55, -.55), .2, .2)
        b.beam((x, 1.3, -.5), (x, 1.3, -2.4), .1, .18)
    for y in (y0 + .45, y0 + 2.0, y0 + 3.5):
        b.beam((-5.9, y, -.17), (5.7 if not bitten else 5.1 + .3 * np.sin(y * 5), y, -.17), .14, .22)
    walkway(b, w, y0 - .4, .15, 5)
    b.ladder(5.2 if not bitten else -5.35, 1.2, y0 + 3.4, -.55)
    return b.mesh()


def tall():
    """5 × 8 m, high on one steel column."""
    b = Build()
    w, h, y0 = 5.0, 8.0, 5.6
    b.panel(w, h, y0, .06)
    trim(b, w, h, y0, 0.01)
    b.tube((0, -2.5, -.75), (0, y0 + h * .8, -.75), .42, "steel", 20)
    b.tube((0, -2.5, -.75), (0, .25, -.75), .62, "galvanised", 20)
    for y in (y0 + .7, y0 + 3.0, y0 + 5.6):
        b.beam((-2.3, y, -.2), (2.3, y, -.2), .2, .3, "steel")
        b.beam((0, y, -.2), (0, y, -.75), .4, .24, "steel")
    for x in (-1.6, 1.6):
        b.beam((x, y0 + .1, -.1), (x, y0 + h - .1, -.1), .12, .12, "steel")
    walkway(b, w, y0 - .4, .15, 3)
    b.ladder(.0, 2.6, y0 + 3, -1.25)
    return b.mesh()


def scrap(name):
    """One of the country signs' boards, hung from its middle, with battens behind."""
    spec = BLANKS[name]
    W, H = spec["size"]
    t = spec["thick"]
    b = Build()
    for i, (poly, _, _) in enumerate(spec["planks"]):
        proud = .004 * ((i * 7) % 3)
        pts = [(x - W / 2, H / 2 - y) for x, y in poly]
        zf, zb = t / 2 + proud, -t / 2 + proud
        k = len(b.p)
        # Fan from the middle: every outline here is all but convex.
        cx, cy = np.mean(pts, 0)
        for z, back in ((zf, False), (zb, True)):
            k = len(b.p)
            ring = [(cx, cy)] + pts
            for x, y in ring:
                b.p.append(np.array((x, y, z)))
                b.n.append(np.array((0, 0, -1. if back else 1.)))
                u, v = (x + W / 2) / W, (H / 2 - y) / H
                b.uv.append((u, v + (4 if back else 0)))
            n = len(pts)
            for j in range(n):
                q, r = k + 1 + j, k + 1 + (j + 1) % n
                b.f.append((k, q, r) if back else (k, r, q))
        for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
            # Cut edges go with the back, so they vanish where the picture has been eaten away. Read a little way in.
            ends = [(x + (cx - x) * .03, y + (cy - y) * .03) for x, y in ((x0, y0), (x1, y1))]
            u0, u1 = (((x + W / 2) / W, 4 + (H / 2 - y) / H) for x, y in ends)
            b.quad((x0, y0, zb), (x0, y0, zf), (x1, y1, zf), (x1, y1, zb), [u0, u0, u1, u1])
    if len(spec["planks"]) > 1:
        for s in (-.3, .3):
            b.beam((s * W, -H / 2 + .02, -t / 2 - .015), (s * W, H / 2 - .02, -t / 2 - .015), .08, .03)
    return b.mesh()


def post():
    """A rough post hanging from its top: 4 m, so it can be sunk to suit."""
    b = Build()
    b.beam((0, -4, 0), (.02, 0, 0), .09, .09, up=(0, 0, 1))
    return b.mesh()


MODELS = {"wide": wide, "bitten": lambda: wide(True), "tall": tall, "post": post, **{n: (lambda n=n: scrap(n)) for n in BLANKS}}


def inside_out(m):
    """How many of a model's closed pieces wind inwards, which would show their far sides and hide their near ones."""
    m = trimesh.Trimesh(m.vertices.round(5), m.faces, process=False)
    m.merge_vertices(merge_tex=True, merge_norm=True)
    return sum(piece.volume < 0 for piece in m.split(only_watertight=True))


def write(folder):
    os.makedirs(folder, exist_ok=True)
    for name, make in MODELS.items():
        m = make()
        if inside_out(m):
            raise ValueError(f"{name}: {inside_out(m)} pieces are inside out")
        m.export(os.path.join(folder, f"{name}.glb"))
        print(name, len(m.faces), "triangles", m.bounds.round(2).tolist())


if __name__ == "__main__":
    write(sys.argv[1])
