"""Crisp shapes for build_kart.py: pure geometry, no materials and no spec globals.

These are modelled at the triangle count that ships, so their edges reach the game as drawn. (Parts built with
subdivision are decimated afterwards, which softens and dents crisp edges.)
"""
import math

import bmesh
from mathutils import Matrix, Vector

import kart_openings


def resolve_anchors(value, anchors, within=()):
    """Replace "@name" and ["@name", dx, dy, dz] anywhere in a spec with that anchor's point (plus the offset). A list
    that starts with an anchor but goes on with anything other than three numbers is a list of points. An anchor may be
    set from another; within names the ones being worked out, to catch one set from itself."""
    if isinstance(value, dict):
        return {k: v if k == "anchors" else resolve_anchors(v, anchors, within) for k, v in value.items()}
    if isinstance(value, str) and value.startswith("@"):
        name = value[1:]
        if name not in anchors:
            raise ValueError(f"no anchor called {value}")
        if name in within:
            raise ValueError(f"anchor {value} is set from itself")
        return list(resolve_anchors(anchors[name], anchors, (*within, name)))
    if isinstance(value, list):
        offset = value[1:]
        if value and isinstance(value[0], str) and value[0].startswith("@") and (
                not offset or len(offset) == 3 and all(isinstance(d, (int, float)) for d in offset)):
            return [a + b for a, b in zip(resolve_anchors(value[0], anchors, within), offset or [0, 0, 0], strict=True)]
        return [resolve_anchors(v, anchors, within) for v in value]
    return value


def fillet(points, radius, steps=6):
    """A polyline with each inner corner rounded to an arc of (at most) the given radius, in so many steps; none leaves the
    corners as they are."""
    pts = [Vector(p) for p in points]
    pts = pts[:1] + [b for a, b in zip(pts, pts[1:]) if (b - a).length > 1e-6]  # a repeated point is no corner
    if steps < 1:
        return [tuple(p) for p in pts]
    out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        u, v = (a - b).normalized(), (c - b).normalized()
        half = u.angle(v) / 2
        if not math.radians(0.5) < half < math.radians(89.5):  # straight on, or straight back: no arc fits
            out.append(b)
            continue
        cut = min(radius / math.tan(half), (a - b).length * 0.49, (c - b).length * 0.49)
        r = cut * math.tan(half)
        centre = b + (u + v).normalized() * (r / math.sin(half))
        start, end = b + u * cut - centre, b + v * cut - centre
        turn = start.rotation_difference(end)
        for k in range(steps + 1):
            q = turn.copy()
            q.angle = turn.angle * k / steps
            out.append(centre + q @ start)
    return [tuple(p) for p in out + [pts[-1]]]


def crisp_box(size, bevel, segments=3, loops=0):
    """A box on the origin with rounded edges; loops cuts it across its longest side so it can bow a little."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) / 2 - 1e-4), segments=segments,
                    profile=0.5, affect="EDGES")
    if bevel <= 1e-6:
        for e in bm.edges: e.smooth = False  # square edges stay hard, not shaded round
    long = max(range(3), key=lambda a: size[a])
    axis = Vector([float(a == long) for a in range(3)])
    inner = size[long] - 2 * bevel
    for k in range(loops):
        at = axis * (inner * ((k + 1) / (loops + 1) - 0.5))
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=at, plane_no=axis)
    return bm


def grain_coords(co, toward, size, bevel, order):
    """Where a point of a crisp box lies for the carved grain: (along the board, round its girth, how far over its
    rounded sawn end: 0 where the rounding starts, 1 on the flat end), and the whole girth. toward is the
    middle of the face it is a corner of: it tells the sides apart where they meet, at the flat end. All run evenly over
    each face, so lines stay clean across the long edges. The girth starts in the middle of the narrow -width side."""
    u, v, w = (co[a] + (toward[a] - co[a]) * 1e-3 * (a != order[0]) for a in order)
    hv, hw = size[order[1]] / 2, size[order[2]] / 2
    r = min(bevel, hv, hw)
    fv, fw, arc = 2 * (hv - r), 2 * (hw - r), math.pi * r / 2
    cv, cw = min(max(v, r - hv), hv - r), min(max(w, r - hw), hw - r)
    dv, dw = v - cv, w - cw
    # in order: up the -width side, over the +thickness face, down the +width side, back over the -thickness face
    half = size[order[0]] / 2
    square = bevel <= 1e-6  # nothing rounded: every corner lies on an edge, so only the face tells the end from a side
    at_end = abs(toward[order[0]]) > half - 1e-6 if square else abs(dv) < 1e-7 and abs(dw) < 1e-7
    if at_end:
        girth = 0.0  # on the flat end, which has no lines
    elif cw >= hw - r - 1e-7 and dw >= -1e-7 and w > 0:  # the +w face and its two rounded edges
        girth = fw / 2 + arc + (cv + fv / 2) + math.atan2(dv, max(dw, 0)) * r
    elif cw <= r - hw + 1e-7 and dw <= 1e-7 and w < 0:
        girth = fw * 1.5 + 3 * arc + fv + (fv / 2 - cv) - math.atan2(dv, max(-dw, 0)) * r
    elif v > 0:
        girth = fw / 2 + 2 * arc + fv + (fw / 2 - cw)
    else:
        girth = cw if cw >= 0 else 2 * (fw + fv) + 4 * arc + cw
    sawn = float(at_end) if square else (abs(u) - half) / bevel + 1
    return u, girth, sawn, 2 * (fw + fv) + 4 * arc


# ---------------------------------------------------------------- wheels
# Half sections of a tyre from the middle of the tread to the sidewall: (x as a fraction of the half width, r as a
# fraction of the carcass radius).
RIBBED = [(0.0, 1.0), (0.17, 1.0), (0.215, 0.962), (0.275, 0.96), (0.32, 0.992), (0.55, 0.965), (0.76, 0.905),
          (0.91, 0.81), (0.985, 0.7)]
TRACTOR = [(0.0, 1.0), (0.4, 0.997), (0.64, 0.982), (0.81, 0.94), (0.93, 0.865), (0.99, 0.77), (0.985, 0.69)]
# A fat slick: a broad, barely crowned tread, round shoulders and a full sidewall that tucks in to the rim.
SMOOTH = [(0.44, 1.0), (0.72, 0.967), (0.87, 0.912), (0.965, 0.825), (1.0, 0.725), (0.98, 0.62)]
TREADS = {"ribbed": RIBBED, "tractor": TRACTOR, "smooth": SMOOTH}
# The tyre's bead, r as a fraction of the hub's radius: it rolls in over the rim's lip and ends inside the metal. The
# tyre has no bore of its own, so nothing of it can show through the rim.
BEAD = [(0.93, 1.06), (0.76, 0.95)]
# The hub, from its outer face to its inner: a raised rim, a dish, and a domed boss on each side. The inner dish
# leaves room for the axle to end in the boss, so a steered wheel turns round it without touching its rim.
HUB = [(0.95, 0), (0.92, 0.15), (0.8, 0.29), (0.52, 0.355), (0.42, 0.48), (0.46, 0.7), (0.82, 0.79), (0.925, 0.88),
       (0.9, 0.98), (0.78, 1.03), (-0.8, 1.02), (-0.87, 0.95), (-0.82, 0.87), (-0.42, 0.79), (-0.32, 0.62),
       (-0.34, 0.42), (-0.5, 0.2), (-0.52, 0)]
# The outer half of a hub with a cap of its own colour, from the cap's foot out to the bead: (metres below the tyre's side,
# r), both as fractions of the hub's radius, so a wide wheel's dish is no deeper than a narrow one's. A gently raised
# middle, a recessed ring, a clear sloped step up and a broad rolled lip, the corners held tight by a narrow ring each.
# The step is no deeper and the cap no taller than this because of their shadows in a low sun: on a deep, steep wall the
# cap's crosses the lip's and leaves sharp bright notches.
CAPPED_HUB = [(0.145, 0.31), (0.142, 0.38), (0.176, 0.47), (0.18, 0.69), (0.162, 0.714), (0.03, 0.784), (0.003, 0.808),
              (0.0, 0.91), (0.02, 0.975), (0.085, 1.03)]
CAP_TOP = 0.06  # how far below the tyre's side the middle of the cap comes
# Its inner half: as HUB's, with fewer rings.
CAPPED_HUB_BACK = [(-0.8, 1.02), (-0.87, 0.95), (-0.82, 0.87), (-0.42, 0.79), (-0.34, 0.45), (-0.52, 0.2), (-0.52, 0)]


def tyre_profile(radius, width, tread, hub_radius, shoulder=None):
    """The outline to spin for a tyre, bead to bead: rounded, with the section of the given tread. Spin it with
    as many segments as its hub, so the line where the bead meets the rim is a true ring. shoulder: how many points to
    draw each half of the section with, instead of the tread's own."""
    half = [(x * width / 2, r * radius) for x, r in TREADS[tread]]
    if shoulder is not None: half = even_turns(half, shoulder)
    half += [(x * width / 2, r * hub_radius) for x, r in BEAD]
    return [(-x, r) for x, r in reversed(half) if x > 0] + half


def even_turns(half, count):
    """A tyre's half section redrawn with count points, on the smooth curve through the ones it has and with the same ends,
    so placed that it turns by about the same angle at each, for a round shoulder. A narrow tyre keeps a slight corner at its
    widest point, where the curve itself has one. count is a whole number, at least 3."""
    fine = 32
    curve = spline([(-half[0][0], half[0][1]), *half], fine)[fine:]  # from its mirror image on, so it leaves the tread level
    wide, tall = (max(q[a] for q in half) for a in (0, 1))
    curve = [(min(q.x, wide), min(q.y, tall)) for q in curve]  # no wider or taller than drawn
    ways = [math.atan2(a[1] - b[1], b[0] - a[0]) for a, b in zip(curve, curve[1:])]
    turned = [0.0]  # how far it has turned by each point of the curve
    for a, b in zip(ways, ways[1:]):
        turned.append(turned[-1] + abs(b - a))
    turned.append(turned[-1])
    picks = [next(k for k, t in enumerate(turned) if t >= turned[-1] * j / (count - 1) - 1e-9) for j in range(1, count - 1)]
    return [half[0], *(curve[k] for k in sorted(set(picks))), half[-1]]


def hub_profile(radius, width, side):
    return [(side * x * width / 2, r * radius) for x, r in HUB]


def capped_hub_profiles(radius, width, side, dish=1.0, cap_top=None):
    """The hub with a stepped dish on its outside, and the round cap that sits in the middle in a colour of its own.
    The cap's foot goes a little way in, so nothing shows between them. dish: how many times deeper than drawn the dish is;
    cap_top: how far below the tyre's side the cap comes, in place of CAP_TOP (less than 0 stands out of it)."""
    front = [(d * dish if r < 0.8 else d, r) for d, r in CAPPED_HUB]
    top = CAP_TOP if cap_top is None else cap_top
    face = 0.99 * width / 2
    at = lambda deep, r: (side * (face - deep * radius), r * radius)
    foot = front[0]
    outer = [at(foot[0] + 0.03, foot[1] - 0.02)] + [at(*q) for q in front]
    inner = [(side * x * width / 2, r * radius) for x, r in CAPPED_HUB_BACK]
    dome = [at(foot[0] + (top - foot[0]) * math.cos(a), (foot[1] + 0.02) * math.sin(a))
            for a in (math.radians(d) for d in (0, 22, 45, 68, 90))]
    dome[0] = (dome[0][0], 0.0)
    return outer + inner, dome + [at(foot[0] + 0.03, foot[1] + 0.02)]


def tractor_lugs(radius, width, count, height, lug_width=0.46, sweep=27.0, reach=0.9):
    """Chevron bars laid on a tyre's carcass: two interlocking rows of `count`, each bar running from just past the
    middle down over the shoulder, sinking into it. lug_width is a fraction of the spacing; sweep the degrees a bar
    leans round; reach how far down the section it goes. Every point is measured off the carcass itself, so a broad
    bar curves round with the tyre."""
    sec = [Vector((x * width / 2, r * radius)) for x, r in TRACTOR]
    lengths = [(b - a).length for a, b in zip(sec, sec[1:])]
    whole = sum(lengths)

    def normal(j):
        before = sec[j - 1] if j else Vector((-sec[1].x, sec[1].y))
        u = (sec[min(j + 1, len(sec) - 1)] - before).normalized()
        return Vector((-u.y, u.x))

    def surface(s):  # point and outward normal at s metres along the section from the middle, either way
        d, k = abs(s), 0
        while k < len(lengths) - 1 and d > lengths[k]:
            d -= lengths[k]
            k += 1
        f = min(d / lengths[k], 1.0)
        q, n = sec[k].lerp(sec[k + 1], f), normal(k).lerp(normal(k + 1), f).normalized()
        return (q, n) if s >= 0 else (Vector((-q.x, q.y)), Vector((-n.x, n.y)))

    across = [(-0.5, -0.4), (-0.42, 0.62), (-0.26, 1.0), (0.26, 1.0), (0.42, 0.62), (0.5, -0.4)]
    # (how far along, height, width) - rounded off at both ends
    along = [(-0.07, -0.4, 0.78), (-0.035, 0.7, 0.92), (0.04, 1.0, 1.0), (0.3, 1.0, 1.0), (0.52, 1.0, 1.0),
             (0.72, 0.92, 1.0), (0.93, 0.62, 0.92), (1.0, -0.5, 0.78)]
    bar = 2 * math.pi * radius / count * lug_width
    bm = bmesh.new()
    for row in (-1, 1):
        for n in range(count):
            start = 2 * math.pi * (n + (0.5 if row > 0 else 0)) / count
            rings = []
            for f, tall, wide in along:
                s, a = f * reach * whole, start + math.radians(sweep) * f
                r = surface(s)[0].y
                lean = Vector((reach * whole, math.radians(sweep) * r)).normalized()  # the bar's way: across, round
                ring = []
                for o, z in across[::row]:  # the second row is a mirror image: wind it the other way
                    o *= bar * wide
                    q, normal_ = surface(s - o * lean.y)
                    q = q + normal_ * height * (z * tall if z > 0 and tall > 0 else min(z, tall))
                    ring.append(bm.verts.new(Matrix.Rotation(a + o * lean.x / r, 3, "X") @ Vector((row * q.x, 0, q.y))))
                rings.append(ring)
            for A, B in zip(rings, rings[1:]):
                for j in range(len(across) - 1):
                    bm.faces.new((A[j], A[j + 1], B[j + 1], B[j]))
    bm.normal_update()
    # every bar is wound alike, so one top face tells whether they all face outward
    top = max(bm.faces, key=lambda f: Vector(f.calc_center_median()).yz.length)
    if top.normal.yz.dot(top.calc_center_median().yz) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return bm


# ---------------------------------------------------------------- seat
def spline(rows, steps):
    """Catmull-Rom through rows of numbers."""
    rows = [Vector(r) for r in rows]
    ends = [rows[0] * 2 - rows[1]] + rows + [rows[-1] * 2 - rows[-2]]
    out = []
    for a, b, c, d in zip(ends, ends[1:], ends[2:], ends[3:]):
        for k in range(steps):
            t = k / steps
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [rows[-1]]


def bucket_seat(stations, dish=0.02, corner=(0.08, 0.08), top_corner=(0.12, 0.1), rows=13, around=32, power=3.0, openings=()):
    """One smooth swept shell: a cushion that turns up into a backrest, hollowed on the sitting side.

    stations run from the cushion's front edge to the top of the back, [y, z, half-width, thickness, wrap], along the
    middle of the shell's thickness; wrap (default 0) is how far the sides curve toward the sitter. corner and
    top_corner are the elliptical corners at the front and the top, [across, along] in metres: where they start is part
    of the outline, so big ones make a curved top. Both ends are rounded over by half the thickness. openings are holes
    right through the shell with rolled rims, for a tail or a harness: kart_openings.py says what each one takes."""
    path = spline([(*s, 0.0)[:5] for s in stations], 12)
    far = [0.0]
    for a, b in zip(path, path[1:]):
        far.append(far[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    lo, hi = -path[0][3] / 2, far[-1] + path[-1][3] / 2  # the shell's two ends, past the first and last stations

    def at(s):
        k = next((k for k in range(len(far) - 2) if s < far[k + 1]), len(far) - 2)
        a, b = path[k], path[k + 1]
        f = (s - far[k]) / (far[k + 1] - far[k])
        mid = a.lerp(b, f)
        row = a.lerp(b, min(max(f, 0.0), 1.0))
        before, after = path[max(k - 1, 0)], path[min(k + 2, len(path) - 1)]
        t = Vector((b[0] - before[0], b[1] - before[1])).normalized().lerp(
            Vector((after[0] - a[0], after[1] - a[1])).normalized(), min(max(f, 0.0), 1.0)).normalized()
        return Vector((mid[0], mid[1])), t, row[2], row[3], row[4]

    turn = [math.radians(a) for a in (87, 78, 67, 55, 42, 28, 14)]
    top_turn = [math.radians(a) for a in (10, 20, 31, 41, 51, 61, 71, 80, 87)]
    start, stop = lo + corner[1], hi - top_corner[1]
    where = [start - corner[1] * math.sin(a) for a in turn] + [start + (stop - start) * k / rows for k in range(rows + 1)] + \
            [stop + top_corner[1] * math.sin(a) for a in top_turn]

    def skin(s):
        """The shell's section at s: its half-width, and point(side, up), a point of its outline from where that is
        across the width (-1 to 1) and through the thickness (1 sitting side, -1 back), and the way the sitter is."""
        c, t, w, th, wrap = at(s)
        for end, (cut, deep) in ((s - lo, corner), (hi - s, top_corner)):
            if end < deep:
                w -= cut * (1 - math.sqrt(1 - (1 - end / deep) ** 2))
            if end < th / 2:
                th *= math.sqrt(1 - (1 - end / (th / 2)) ** 2)
        full = min(1.0, (s - lo) / corner[1], (hi - s) / top_corner[1])
        sit = Vector((-t.y, t.x))  # up from the cushion, forward from the back

        def point(side, up):
            n = th / 2 * up + wrap * (w * side / row_width(stations)) ** 2
            if up > 0:
                n -= dish * full * (1 - abs(side) ** 2.2)
            p = c + sit * n
            return Vector((w * side, p.x, p.y))
        return w, point, Vector((0, sit.x, sit.y))

    def face(s, x, up):
        """The shell's surface x from its middle line, on the sitting side (up 1) or the back (up -1), and its outward way."""
        w, point, sit = skin(s)
        side = x / w
        return point(side, up * (1 - abs(side) ** power) ** (1 / power)), sit * up

    bm = bmesh.new()
    rings = []
    for s in where:
        w, point, _ = skin(s)
        ring = []
        for j in range(around):
            a = 2 * math.pi * j / around
            ca, sa = math.cos(a), math.sin(a)
            ring.append(bm.verts.new(point(math.copysign(abs(ca) ** (2 / power), ca),
                                           math.copysign(abs(sa) ** (2 / power), sa))))
        rings.append(ring)
    pierced = set()
    for hole in openings:
        k = min(range(len(path)), key=lambda k: math.hypot(path[k][0] - hole["at"][0], path[k][1] - hole["at"][1]))
        gone = kart_openings.pierce(bm, rings, where, face, far[k], hole)
        if gone & pierced: raise ValueError("a seat's openings are too close together: the seat's grid has no row or column between them")
        pierced |= gone
    count = len(bm.faces)
    for i, (A, B) in enumerate(zip(rings, rings[1:])):
        for j in range(around):
            if (i, j) in pierced: continue
            bm.faces.new((A[j], A[(j + 1) % around], B[(j + 1) % around], B[j]))
    if pierced:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if count: kart_openings.refuse_folds(bm, count)
    return bm


def row_width(stations):
    """The seat's widest half-width: wrap is measured against it."""
    return max(s[2] for s in stations)


# ---------------------------------------------------------------- steering wheel
def steering_wheel(radius, thickness, spokes, spoke_width, boss, segments=60, ring=10):
    """A steering wheel lying in the XY plane, its face toward +Z: rim, spokes (their angles in degrees) and a domed
    boss, dished so the boss sits a little behind the rim."""
    if segments < 3:
        raise ValueError(f"a steering wheel needs at least 3 segments, not {segments}")
    bm = bmesh.new()
    rim = [[bm.verts.new(((radius + thickness * math.cos(b)) * math.cos(a), (radius + thickness * math.cos(b)) * math.sin(a),
                          thickness * math.sin(b)))
            for b in (2 * math.pi * j / ring for j in range(ring))]
           for a in (2 * math.pi * k / segments for k in range(segments))]
    for k in range(segments):
        for j in range(ring):
            A, B = rim[k], rim[(k + 1) % segments]
            bm.faces.new((A[j], B[j], B[(j + 1) % ring], A[(j + 1) % ring]))
    drop = -thickness * 0.55
    sides = 10
    for angle in spokes:
        turn = Matrix.Rotation(math.radians(angle), 3, "Z")
        rings = []
        for f in (0.0, 0.25, 0.5, 0.75, 1.0):
            r = boss * 0.5 + (radius - boss * 0.5) * f
            w = spoke_width * (1.12 - 0.5 * f + 0.38 * f * f)  # waisted: wider where it meets the boss
            rings.append([bm.verts.new(turn @ Vector((r, w * math.cos(b), drop * (1 - f) + thickness * 0.62 * math.sin(b))))
                          for b in (2 * math.pi * j / sides for j in range(sides))])
        for A, B in zip(rings, rings[1:]):
            for j in range(sides):
                bm.faces.new((A[j], A[(j + 1) % sides], B[(j + 1) % sides], B[j]))
    profile = [(0.55, 0), (0.52, 0.3), (0.42, 0.58), (0.22, 0.83), (-0.1, 0.98), (-0.5, 1.0), (-0.85, 0.88), (-1.1, 0.62), (-1.15, 0)]
    turned = [[bm.verts.new((boss * r * math.cos(a), boss * r * math.sin(a), boss * z))
               for a in (2 * math.pi * k / 20 for k in range(20))] if r else [bm.verts.new((0, 0, boss * z))] for z, r in profile]
    for A, B in zip(turned, turned[1:]):
        for k in range(20):
            vs = [A[k % len(A)], A[(k + 1) % len(A)], B[(k + 1) % len(B)], B[k % len(B)]]
            bm.faces.new(list(dict.fromkeys(vs)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm
