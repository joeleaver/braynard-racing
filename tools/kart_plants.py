"""Leaves and flower heads for karts that carry plants, as bmeshes for build_kart.py (types "leaf" and "bloom").

They are modelled at shipping detail: closed, thin shapes with a real fold down the middle, so they stay crisp
in the game and need no transparent textures.
"""
import math

import bmesh
from mathutils import Matrix, Vector

OUTLINES = {  # half-width along the length, as a share of the leaf's widest
    "blade": [(0, 0.62), (0.3, 0.95), (0.6, 1.0), (0.84, 0.62), (1, 0.0)],
    "leaf": [(0, 0.16), (0.16, 0.62), (0.38, 1.0), (0.62, 0.86), (0.84, 0.44), (1, 0.0)],
    "petal": [(0, 0.34), (0.35, 0.72), (0.7, 1.0), (0.9, 0.78), (1, 0.34)],
}


def add_leaf(bm, base, along, up, length, width, droop=0.0, fold=0.3, thickness=0.003, outline="leaf"):
    """Add one leaf from base, setting off along `along` with its upper face toward `up`; droop is how far (degrees)
    it has bent over by its tip, fold how deep the middle sits below the edges as a share of the width."""
    d = Vector(along).normalized()
    side = d.cross(Vector(up)).normalized()
    rows, at, last = [], Vector(base), 0.0
    for t, share in OUTLINES[outline]:
        turned = Matrix.Rotation(-math.radians(droop) * t, 3, side) @ d
        at = at + turned * (length * (t - last))
        last = t
        face = side.cross(turned).normalized()
        half = width / 2 * share
        thick = thickness * (1 - 0.6 * t)
        if half < 1e-5:
            rows.append([bm.verts.new(at)])
            continue
        lift = face * (half * 2 * fold)
        rows.append([bm.verts.new(at - side * half + lift), bm.verts.new(at + face * thick / 2),
                     bm.verts.new(at + side * half + lift), bm.verts.new(at - face * thick)])
    for a, b in zip(rows, rows[1:]):
        for k in range(4):
            n = (k + 1) % 4
            bm.faces.new([a[k], a[n], b[0]] if len(b) == 1 else [a[k], a[n], b[n], b[k]])
    bm.faces.new(rows[0][::-1])
    if len(rows[-1]) > 1:
        bm.faces.new(rows[-1])


def leaf(p):
    bm = bmesh.new()
    add_leaf(bm, p["base"], p["along"], p.get("up", (0, 0, 1)), p["length"], p["width"], p.get("droop", 0.0),
             p.get("fold", 0.3), p.get("thickness", 0.003), p.get("outline", "leaf"))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bloom(p):
    """A flower head: rings of petals round `axis` at `centre`. rings: [{count, inner, length, width, rise, droop}],
    rise in degrees above flat."""
    axis = Vector(p.get("axis", (0, 0, 1))).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    bm = bmesh.new()
    for r, ring in enumerate(p["rings"]):
        for k in range(ring["count"]):
            a = 2 * math.pi * (k + 0.5 * (r % 2)) / ring["count"] + p.get("turn", 0.0)
            out = u * math.cos(a) + v * math.sin(a)
            rise = math.radians(ring.get("rise", 10))
            base = Vector(p["centre"]) + out * ring.get("inner", 0.0) + axis * ring.get("lift", 0.0)
            add_leaf(bm, base, out * math.cos(rise) + axis * math.sin(rise), axis, ring["length"], ring["width"],
                     ring.get("droop", 0.0), ring.get("fold", 0.12), p.get("thickness", 0.004), "petal")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm
