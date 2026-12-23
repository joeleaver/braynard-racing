"""Swept and stacked crisp shapes for build_kart.py: round tubes, flat straps and finned blocks, at shipping detail.

Pure geometry, no materials and no spec globals. Each returns a bmesh; the swept ones carry the "rest" coordinates
(metres) that wood grain and brushed metal follow.
"""
import math

import bmesh
from mathutils import Matrix, Vector


def frames(path, closed, side=None):
    """A tangent, side and up for every point of a path, carried along without twist (or held to a given side)."""
    n = len(path)
    out = []
    for k in range(n):
        a = path[k - 1] if closed or k else path[k]
        b = path[(k + 1) % n] if closed or k < n - 1 else path[k]
        # the bisector of the two directions, so a bend keeps its section true
        into = (path[k] - a).normalized() if (path[k] - a).length > 1e-9 else (b - path[k]).normalized()
        away = (b - path[k]).normalized() if (b - path[k]).length > 1e-9 else into
        out.append((into + away).normalized())
    if side is not None:
        u = Vector(side).normalized()
        return [(t, u, t.cross(u).normalized()) for t in out]
    u = out[0].orthogonal().normalized()
    rows = []
    for k, t in enumerate(out):
        if k:
            u = out[k - 1].rotation_difference(t) @ u
        u = (u - t * u.dot(t)).normalized()
        rows.append((t, u, t.cross(u)))
    if closed:  # spread what twist is left when the loop closes evenly round it
        t, first, up = rows[0]
        last = rows[-1][0].rotation_difference(t) @ rows[-1][1]
        off = math.atan2(last.dot(up), last.dot(first))
        rows = [(t, *(Matrix.Rotation(-off * k / n, 3, t) @ v for v in (u, w))) for k, (t, u, w) in enumerate(rows)]
    return rows


def lengths(path):
    far = [0.0]
    for a, b in zip(path, path[1:]):
        far.append(far[-1] + (b - a).length)
    return far


def tidy(points):
    """The path as vectors, without points that repeat."""
    out = []
    for p in points:
        p = Vector(p)
        if not out or (p - out[-1]).length > 1e-5:
            out.append(p)
    return out


def smooth(points, closed=False, steps=6):
    """The points as the soft curve a plain "smooth" tube takes: from the middle of each stretch to the middle of the next,
    drawn toward the point between them, in so many steps to a point. An open one starts and ends at its end points."""
    pts = tidy(points)
    if closed and (pts[0] - pts[-1]).length < 1e-5:
        pts.pop()
    if len(pts) < 3 or steps < 1:
        return pts
    n = len(pts)
    out = []
    for k in range(n) if closed else range(1, n - 1):
        a, b, c = pts[k - 1], pts[k], pts[(k + 1) % n]
        start = a if not closed and k == 1 else (a + b) / 2
        end = c if not closed and k == n - 2 else (b + c) / 2
        out += [start * (1 - t) ** 2 + b * 2 * t * (1 - t) + end * t * t for t in (j / steps for j in range(steps + 1))]
    return tidy(out)


def there_and_back(far, whole):
    """Lengths along a loop, whole round, that rise to about halfway and fall back to nothing, so that a pattern following
    them meets itself where the loop closes instead of racing through its whole length there."""
    turn = min(range(len(far)), key=lambda k: abs(far[k] - whole / 2))
    top = far[turn]
    return [s if k <= turn else top * (whole - s) / (whole - top) for k, s in enumerate(far)]


def tube(points, radius, sides=16, closed=False, caps=("round", "round")):
    """A round tube along points. Every section is a true circle of the given radius, also in the bends. caps, for its first
    and last end: "round" is a dome, "flat" a disc (for an end buried in another part), "open" nothing at all."""
    if sides < 3:
        raise ValueError(f"a tube needs at least 3 sides, not {sides}")
    path = tidy(points)
    if closed and (path[0] - path[-1]).length < 1e-5:
        path.pop()
    bm = bmesh.new()
    rest = bm.verts.layers.float_vector.new("rest")
    rows = frames(path, closed)
    far = lengths(path)
    if closed:
        far = there_and_back(far, far[-1] + (path[0] - path[-1]).length)

    def ring(at, u, w, r, along):
        vs = []
        for j in range(sides):
            a = 2 * math.pi * j / sides
            v = bm.verts.new(at + (u * math.cos(a) + w * math.sin(a)) * r)
            v[rest] = (along, r * math.cos(a), r * math.sin(a))
            vs.append(v)
        return vs

    rings = [ring(p, u, w, radius, s) for p, (t, u, w), s in zip(path, rows, far)]
    if not closed:
        for end, sign in ((0, -1), (-1, 1)):
            if caps[end] != "round": continue
            t, u, w = rows[end]
            dome = [ring(path[end] + t * sign * radius * math.sin(a), u, w, radius * math.cos(a), far[end] + sign * radius * math.sin(a))
                    for a in (math.radians(d) for d in (30, 58, 80))]
            rings = dome[::-1] + rings if end == 0 else rings + dome
    loops = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for A, B in loops:
        for j in range(sides):
            bm.faces.new((A[j], A[(j + 1) % sides], B[(j + 1) % sides], B[j]))
    for end in () if closed else (0, -1):
        if caps[end] != "open": bm.faces.new(rings[end])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def path_of(points, closed):
    """The points tube() puts its sections at."""
    path = tidy(points)
    if closed and (path[0] - path[-1]).length < 1e-5: path.pop()
    return path


def count_strands(o, path, sides, count, lay, closed, domes, radius):
    """Number the strands of a twisted cord round and along a tube, for the "rope" material: count of them round it, one
    whole turn in lay metres. Corners carry the number ("strand"), so the count runs on past the seam. Round a closed loop
    lay gives way a little, so that a whole number of strands goes by and the twist meets itself."""
    at = o.data.attributes.new("strand", "FLOAT", "CORNER").data
    far = lengths(path); last = len(path) - 1
    if closed:
        whole = far[-1] + (path[0] - path[-1]).length
        lay = count * whole / (round(count * whole / lay) or math.copysign(1, lay))
    rows = [k for k in range(len(path)) for _ in range(sides)]
    for end in domes:
        for d in (30, 58, 80):
            far.append((-1 if end == 0 else 1) * radius * math.radians(d) + (0 if end == 0 else far[len(path) - 1]))
            rows += [len(far) - 1] * sides
    for f in o.data.polygons:
        js = [v % sides for v in f.vertices]; wraps = {0, sides - 1} <= set(js) and len(js) == 4
        closing = closed and {rows[v] for v in f.vertices} == {0, last}  # the stretch that closes the loop: on past the last section
        for k, v, j in zip(f.loop_indices, f.vertices, js):
            along = whole if closing and rows[v] == 0 else far[rows[v]]
            at[k].value = count * ((sides if wraps and j == 0 else j) / sides + along / lay) + 1000


def strap(points, side, width, thickness, bevel=None):
    """A flat bar bent along points: width across it (along side), thickness the other way, edges softly rounded."""
    path = tidy(points)
    b = min(bevel if bevel is not None else thickness * 0.35, thickness * 0.49, width * 0.49)
    hw, ht = width / 2, thickness / 2
    section = [(hw - b, ht), (hw, ht - b), (hw, b - ht), (hw - b, -ht), (b - hw, -ht), (-hw, b - ht), (-hw, ht - b), (b - hw, ht)]
    n = len(section)
    bm = bmesh.new()
    rest = bm.verts.layers.float_vector.new("rest")
    rings = []
    rows = frames(path, False, side)
    for k, (p, (t, u, w), s) in enumerate(zip(path, rows, lengths(path))):
        a = path[k - 1] if k else None
        z = path[k + 1] if k < len(path) - 1 else None
        wide = 1.0
        if a is not None and z is not None:  # keep the thickness true through a mitred bend
            wide = 1 / max(0.5, math.cos((p - a).angle(z - p) / 2))
        ring = []
        for x, y in section:
            v = bm.verts.new(p + u * x + w * (y * wide))
            v[rest] = (x, s, y)  # brushed across its width
            ring.append(v)
        rings.append(ring)
    for A, B in zip(rings, rings[1:]):
        for j in range(n):
            bm.faces.new((A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def rounded_rectangle(half_x, half_y, corner, steps=4):
    """Its outline, each corner in so many steps; none leaves the corners square."""
    if steps < 1:
        return [(half_x, half_y), (-half_x, half_y), (-half_x, -half_y), (half_x, -half_y)]
    pts = []
    for cx, cy, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(steps + 1):
            a = math.radians(start + 90 * k / steps)
            pts.append((cx * (half_x - corner) + corner * math.cos(a), cy * (half_y - corner) + corner * math.sin(a)))
    return pts


def fins(stacks, inset=0.012, tip=0.45, corner=0.02, corner_steps=4):
    """A finned block standing on its origin: stacks of [z of the lowest fin, fins, pitch, half-width x, half-width y], bottom
    up. Between the fins it is inset by so much; tip is how much of the pitch a fin's edge fills. Fins are
    thick and square-edged, a little narrower at the tip. One closed skin."""
    rows = []  # (z, half x, half y)
    for z0, count, pitch, hx, hy in stacks:
        for k in range(count):
            z, t = z0 + k * pitch, pitch * tip
            core = (hx - inset, hy - inset)
            rows += [(z, *core), (z + t * 0.16, hx, hy), (z + t * 0.84, hx, hy), (z + t, *core)]
    bm = bmesh.new()
    rings = []
    for z, hx, hy in rows:
        c = max(0.004, corner - (max(s[3] for s in stacks) - hx))
        rings.append([bm.verts.new((x, y, z)) for x, y in rounded_rectangle(hx, hy, c, corner_steps)])
    n = len(rings[0])
    for A, B in zip(rings, rings[1:]):
        for j in range(n):
            bm.faces.new((A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm
