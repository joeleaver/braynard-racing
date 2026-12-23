"""Leave out the faces of build_kart.py's shipped objects that nobody can ever see ("hidden": "drop" in the spec): pipe ends
inside a boss, a tin's wall under a strap, a cord's back in the groove between two turns.

A face goes only if no line from anywhere on it gets out past the object it belongs to, so what one moving object
hides on another stays. Lines are drawn from points all over the face, in directions all round it.
"""
import math

import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

WAYS = 190
LIFT = 0.00015  # metres off the face, so it does not hide itself


def sphere(n):
    turn = math.pi * (3 - math.sqrt(5)); out = []
    for k in range(n):
        z = 1 - (2 * k + 1) / n; r = math.sqrt(1 - z * z)
        out.append(Vector((r * math.cos(turn * k), r * math.sin(turn * k), z)))
    return out


def spots(f):
    """Points all over a face: its middle, near its corners and near the middle of its edges."""
    c = f.calc_center_median(); vs = [v.co for v in f.verts]
    yield c
    for a, b in zip(vs, vs[1:] + vs[:1]):
        yield c.lerp(a, 0.94)
        yield c.lerp((a + b) / 2, 0.94)
        yield c.lerp(a, 0.5)


def drop(o):
    """Take the unseen faces out of o."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
    tree = BVHTree.FromBMesh(bm); ways = sphere(WAYS); gone = []; last = ways[0]
    for f in bm.faces:
        n = f.normal
        if n.length < 0.5: continue
        out = False
        for p in spots(f):
            p = p + n * LIFT
            if last.dot(n) > 0.02 and tree.ray_cast(p, last)[0] is None: out = True; break  # the way the last one got out
            for d in ways:
                if d.dot(n) > 0.02 and tree.ray_cast(p, d)[0] is None: out = True; last = d; break
            if out: break
        if not out: gone.append(f)
    saved = sum(len(f.verts) - 2 for f in gone)
    bmesh.ops.delete(bm, geom=gone, context="FACES"); bm.to_mesh(o.data)
    left = sum(len(f.verts) - 2 for f in bm.faces); bm.free()
    print(f"HIDDEN {o.name}: {saved} triangles nobody can see left out, {left} stay")
    return left
