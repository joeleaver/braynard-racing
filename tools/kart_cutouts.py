"""Holes and slots cut into a turned part (build_kart.py's "cut" option): real recesses with clean edges, in a surface that
stays truly round.

The holes go into one band of the lathe: the flat or curved strip between two neighbouring points of its profile, such as
the face of a disc or the side of a can. The strip is unrolled, the holes are drawn on it, it is cut into triangles along
the lathe's own segments, and rolled up again, so every new point lies on the true circle.
"""
import math

import bmesh
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt


def outline(hole, steps=16):
    """A hole's outline round its middle, [(across, along)] in metres: round, or a slot with round ends if length is given."""
    if steps < 3:
        raise ValueError(f"a hole needs at least 3 steps round it, not {steps}")
    r = hole["radius"]
    reach = max(0.0, hole.get("length", 2 * r) / 2 - r)
    pts = []
    for k in range(steps):
        a = 2 * math.pi * (k + 0.5) / steps
        s = math.sin(a)
        pts.append((r * math.cos(a), r * s + math.copysign(reach, s)))
    return pts


def metal_side(profile):
    """Which side of a profile [(t, r), ...] the part's own body lies on, walking along it: 1 left, -1 right. The profile is
    closed along the axis, so either order works, and so do the walls of a bore."""
    ring = [*profile, (profile[-1][0], 0.0), (profile[0][0], 0.0)]
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) / 2
    return 1 if area > 1e-12 else -1


def cut_band(profile, band, segments, holes, depth):
    """The band of a turned profile [(t along the axis, r), ...] from point a, number band, to the next, b, axis along X,
    with holes sunk depth deep. holes:
    [{"angle" degrees, "at" how far from a to b (0-1), "radius", "length" (along the band, for a slot)}, ...].
    Returns (the surface, the recesses) as two bmeshes."""
    a, b = Vector(profile[band]), Vector(profile[band + 1])
    slope = (b - a).normalized()
    size = (b - a).length
    inward = Vector((-slope.y, slope.x)) * metal_side(profile)  # square to the band, into the part
    flat = abs(slope.x) < abs(slope.y)
    if flat:  # a face: straight in along the axis
        inward = Vector((math.copysign(1.0, inward.x), 0.0))
    seam = seam_angle([math.radians(h["angle"]) for h in holes], segments)
    middle = (a.y + b.y) / 2  # angles are measured in metres at this radius, so the triangles come out even

    def place(u, v, deep=0.0):
        p = a + slope * v + inward * deep
        ang = u / middle
        return Vector((p.x, p.y * math.cos(ang), p.y * math.sin(ang)))

    step = 2 * math.pi * middle / segments
    co, edges = [], []
    for k in range(segments + 1):  # one ruling at every segment of the lathe
        u = seam * middle + k * step
        co += [Vector((u, 0.0)), Vector((u, size))]
        edges.append((2 * k, 2 * k + 1))
        if k:
            edges += [(2 * k - 2, 2 * k), (2 * k - 1, 2 * k + 1)]
    rims = []
    for h in holes:
        ang = math.radians(h["angle"])
        while ang < seam:
            ang += 2 * math.pi
        while ang > seam + 2 * math.pi:
            ang -= 2 * math.pi
        v0 = h.get("at", 0.5) * size
        r0 = a.y + slope.y * v0
        rim = []
        for x, y in outline(h, h.get("steps", 16)):
            if flat:  # on a face the hole is drawn in the face's own plane, so it comes out round
                rx, ry = r0 + y * slope.y, x
                rim.append(Vector(((ang + math.atan2(ry, rx)) * middle, (math.hypot(rx, ry) - a.y) / slope.y)))
            else:
                rim.append(Vector((ang * middle + x * middle / r0, v0 + y)))
        first = len(co)
        co += rim
        edges += [(first + k, first + (k + 1) % len(rim)) for k in range(len(rim))]
        rims.append(rim)
    verts, _, faces, *_ = delaunay_2d_cdt(co, edges, [], 1, 1e-6)

    skin, pits = bmesh.new(), bmesh.new()
    top = [skin.verts.new(place(*v)) for v in verts]
    low, high = {}, {}
    inside = []
    for f in faces:
        c = sum((verts[i] for i in f), Vector((0, 0))) / len(f)
        if any(within(c, rim) for rim in rims):
            inside.append(f)
        else:
            skin.faces.new([top[i] for i in f])
    count = {}
    for f in inside:
        for i in f:
            if i not in low:
                low[i] = pits.verts.new(place(*verts[i], depth))
        pits.faces.new([low[i] for i in f])
        for i, j in zip(f, f[1:] + f[:1]):
            count[(min(i, j), max(i, j))] = count.get((min(i, j), max(i, j)), 0) + 1
    for (i, j), n in count.items():
        if n == 1:  # an edge of the hole: a wall down to its floor
            for k in (i, j):
                if k not in high:
                    high[k] = pits.verts.new(place(*verts[k]))
            pits.faces.new((high[i], high[j], low[j], low[i]))
    bmesh.ops.delete(skin, geom=[v for v in skin.verts if not v.link_faces], context="VERTS")
    bmesh.ops.remove_doubles(skin, verts=skin.verts, dist=1e-6)
    out = lambda c: -direction(c, inward, flat)
    face_out(skin, out)
    face_out_pits(pits, out)
    return skin, pits


def seam_angle(angles, segments):
    """The segment line farthest from every hole: where the band is slit to unroll it."""
    lines = [2 * math.pi * k / segments for k in range(segments)]
    apart = lambda x, y: abs((x - y + math.pi) % (2 * math.pi) - math.pi)
    return max(lines, key=lambda s: min((apart(s, a) for a in angles), default=0))


def within(p, poly):
    hit = False
    for a, b in zip(poly, poly[1:] + poly[:1]):
        if (a.y > p.y) != (b.y > p.y) and p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x:
            hit = not hit
    return hit


def direction(c, inward, flat):
    """Into the part at point c: along the axis from a face, toward the axis from the outside, away from it from a bore."""
    if flat: return Vector((inward.x, 0, 0))
    return Vector((0, c.y, c.z)).normalized() * math.copysign(1.0, inward.y)


def face_out(bm, out):
    bm.normal_update()
    bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.dot(out(f.calc_center_median())) < 0])


def face_out_pits(bm, out):
    """Turn a recess's floor and walls to face the opening."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    seen = set()
    for start in list(bm.faces):
        if start in seen:
            continue
        group, todo = [], [start]
        while todo:
            f = todo.pop()
            if f in seen:
                continue
            seen.add(f)
            group.append(f)
            todo += [g for e in f.edges for g in e.link_faces if g not in seen]
        floor = max(group, key=lambda f: abs(f.normal.dot(out(f.calc_center_median()))))
        if floor.normal.dot(out(floor.calc_center_median())) < 0:
            bmesh.ops.reverse_faces(bm, faces=group)
