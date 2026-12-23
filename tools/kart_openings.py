"""Slots right through a bucket seat, with rolled rims: somewhere for a tail or a harness to go.

Nothing is cut with booleans. The seat leaves a block of its grid out on both faces, and the hole left in each face is
closed by loops that run from the grid's own edge in to the slot, over the rim and through to the other side."""
import math

import bmesh
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

FOOT = 1.25  # how much further out than its circle a proud rim runs into the seat, so it swells rather than starts
MARGIN = 0.006  # the least of the seat's own face, or of a recess's slope, between a rim's foot and the seat's grid
FINEST = 0.0001  # the shortest piece a rounded corner may be made of
SHARPEST = math.radians(120)  # the most one face of an opening may turn from the next
LONGEST = 0.08  # the longest piece a slot's straight side may be made of


def measures(hole):
    """An opening's width, height, corner, steps, rim, lips, and recess depth and reach, or a ValueError saying which
    one cannot be built."""
    width, height = hole["size"]
    rim = hole.get("rim", 0.014)
    lips = hole.get("lip", (0.0, 0.006))
    depth, reach = hole.get("recess", (0.0, 0.0))
    corner = hole.get("corner", 1.0)
    steps = hole.get("steps", 5)
    for name, value in (("width", width), ("height", height), ("corner", corner), ("rim", rim)):
        if not value > 0: raise ValueError(f"a seat opening's {name} must be more than 0, not {value}")
    if type(steps) is not int or steps < 1:
        raise ValueError(f"a seat opening's steps must be a whole number, 1 or more, not {steps}")
    for lip in lips:
        if not 0 <= lip < rim: raise ValueError(f"a seat opening's lip must be 0 or more and less than its rim {rim}, not {lip}")
    if not depth >= 0: raise ValueError(f"a seat opening's recess depth must be 0 or more, not {depth}")
    least = rim_foot(rim, lips[1]) + MARGIN
    if depth and not reach >= least:
        raise ValueError(f"a seat opening's recess must reach at least {math.ceil(least * 1e4) / 1e4} (past the foot of its rim), not {reach}")
    corner = min(corner, width / 2, height / 2)
    if 2 * corner * math.sin(math.pi / 4 / steps) < FINEST:
        raise ValueError(f"a seat opening's corner {corner} is too small to round in {steps} steps")
    return width, height, corner, steps, rim, lips, depth, reach


def rim_foot(rim, lip):
    """How far out from the slot's wall a rim of this radius and lip meets the seat."""
    return rim * (1 + FOOT * math.sin(math.acos(1 - lip / rim)))


def outline(width, height, corner, steps):
    """A rounded rectangle about the origin as [(core point, outward way), ...], anticlockwise. Every point moved
    out by d along its way is the same outline d bigger all round. Long straights are cut into pieces no longer than
    LONGEST, so that a wide slot follows the seat's curve instead of bridging it."""
    a, b = (q if q > FINEST / 2 else 0.0 for q in (width / 2 - corner, height / 2 - corner))  # no slivers of a straight
    out = []
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for j in range(steps + 1):
            t = math.pi / 2 * (k + j / steps)
            q = (round(sx * a, 9), round(sy * b, 9), round(math.cos(t), 9), round(math.sin(t), 9))
            if q not in out: out.append(q)  # a corner of half the width or height leaves no straight between two arcs
    full = []
    for (x, y, c, s), (x1, y1, c1, s1) in zip(out, out[1:] + out[:1]):
        pieces = math.ceil(math.hypot(x1 - x, y1 - y) / LONGEST) if (c, s) == (c1, s1) else 1
        full += [(x + (x1 - x) * k / pieces, y + (y1 - y) * k / pieces, c, s) for k in range(pieces)]
    return [((x + corner * c, y + corner * s), (c, s)) for x, y, c, s in full]


def section(rim, lip, depth, reach):
    """One face's rim, [(distance out from the slot's wall, height above the seat's face), ...], from the seat inward:
    the hollow's slope, the swell of the lip, then a quarter circle over into the slot."""
    turn = math.acos(1 - lip / rim)
    foot = rim_foot(rim, lip)
    out = []
    if depth:
        for f in (0.7, 0.35):  # an S from the seat's face down to the bottom of the hollow
            out.append((foot + (reach - foot) * f, -depth * (1 - f * f * (3 - 2 * f))))
    elif reach > foot:
        out.append(((foot + reach) / 2, 0.0))
    if lip:
        out.append((foot, -depth))
        out.append((rim * (1 + math.sin(turn / 2)), lip - rim * (1 - math.cos(turn / 2)) - depth))
    for a in (90, 60, 30, 0):
        out.append((rim * (1 - math.cos(math.radians(a))), lip - rim * (1 - math.sin(math.radians(a))) - depth))
    return out


def ring(bm, outer, inner):
    """Triangles between two loops of [(vertex, (x, y)), ...], the inner one convex and wholly inside the outer one.

    x and y are flat coordinates of the surface they both lie on. The triangles are the constrained Delaunay ones of
    those flat points, so there none can overlap or turn over, whatever the two loops' shapes and spacing."""
    verts = [v for v, _ in outer + inner]
    n, total = len(outer), len(verts)
    edges = [(k, (k + 1) % n) for k in range(n)] + [(k, k + 1 if k + 1 < total else n) for k in range(n, total)]
    flat, _, faces, came, _, _ = delaunay_2d_cdt([Vector(p) for _, p in outer + inner], edges, [], 1, 1e-7)
    if len(flat) != total or any(len(c) != 1 for c in came):
        raise ValueError("a seat opening's rim touches the edge of the seat's grid round it, or itself")
    for face in faces:
        face = [came[k][0] for k in face]
        if min(face) < n: bm.faces.new([verts[k] for k in face])  # one all of inner points lies in the slot


def pierce(bm, rings, where, face, s0, hole):
    """Build one slot into a seat whose grid (rings of vertices, at distances where along it) has no faces yet.

    face(s, x, up) gives a point of the seat's surface and the way out of it. Returns the grid's cells, (row, column),
    that the seat must now leave empty."""
    width, height, corner, steps, rim, lips, depth, reach = measures(hole)
    x0 = hole.get("x", 0.0)
    drop = hole.get("drop", 0.0)
    shape = outline(width, height, corner, steps)
    around = len(rings[0])
    gone, ends = set(), []
    for up, lip, hollow, s in ((1, lips[0], 0.0, s0 + drop / 2), (-1, lips[1], depth, s0 - drop / 2)):
        far = max(reach if hollow else 0.0, rim_foot(rim, lip) + MARGIN)
        # the block of grid that goes: the fewest whole cells that hold the slot and all its rim
        r0 = max((i for i, v in enumerate(where) if v <= s - height / 2 - far), default=None)
        r1 = min((i for i, v in enumerate(where) if v >= s + height / 2 + far), default=None)
        if r0 is None or r1 is None: raise ValueError("a seat opening runs off the end of the seat")
        half = range(around // 2 + 1)  # column 0 is her left edge, half way round is her right one
        col = (lambda j: j) if up > 0 else (lambda j: (around - j) % around)
        xs = [[rings[i][col(j)].co.x for i in range(r0, r1 + 1)] for j in half]
        c0 = max((j for j in half if min(xs[j]) >= x0 + width / 2 + far), default=0)
        c1 = min((j for j in half if max(xs[j]) <= x0 - width / 2 - far), default=0)
        if not 0 < c0 < c1 < around // 2: raise ValueError("a seat opening runs off the side of the seat")
        for i in range(r0, r1):
            gone |= {(i, col(j) if up > 0 else col(j + 1)) for j in range(c0, c1)}
        edge = [(r0, j) for j in range(c0, c1)] + [(i, c1) for i in range(r0, r1)] + \
               [(r1, j) for j in range(c1, c0, -1)] + [(i, c0) for i in range(r1, r0, -1)]
        outer = [(rings[i][col(j)], (rings[i][col(j)].co.x - x0, where[i] - s)) for i, j in edge]
        loops = []
        for d, h in section(rim, lip, hollow, far):
            loop = []
            for (x, y), (nx, ny) in shape:
                p, out = face(s + y + ny * d, x0 + x + nx * d, up)
                loop.append(bm.verts.new(p + out * h))
            loops.append(loop)
        d = section(rim, lip, hollow, far)[0][0]
        ring(bm, outer, [(v, (x + nx * d, y + ny * d)) for v, ((x, y), (nx, ny)) in zip(loops[0], shape)])
        for A, B in zip(loops, loops[1:]): skirt(bm, A, B)
        ends.append(loops[-1])
    front, back = ends
    for a, b in zip(front, back):
        if (a.co - b.co).dot(face(s0, x0, 1)[1]) <= 0:
            raise ValueError("a seat opening's rims meet inside the seat: it needs a smaller rim or recess, or a thicker seat")
    skirt(bm, front, back)
    return gone


def skirt(bm, A, B):
    """Quads between two loops with the same number of points."""
    for k in range(len(A)):
        n = (k + 1) % len(A)
        bm.faces.new((A[k], A[n], B[n], B[k]))


def refuse_folds(bm, count):
    """A ValueError if an opening turns back on itself. The openings' faces are the mesh's first count ones, and all
    normals already agree. Judged as triangles, since that is how a bent quad ends up."""
    tris = bm.copy()
    tris.faces.ensure_lookup_table()
    rest = set(tris.faces[count:])
    bmesh.ops.triangulate(tris, faces=tris.faces[:count])
    tris.normal_update()
    worst = max(e.calc_face_angle() for f in tris.faces if f not in rest for e in f.edges)
    tris.free()
    if worst > SHARPEST:
        raise ValueError("a seat opening folds back on itself: it needs less drop, recess or lip, a wider reach, or more steps")
