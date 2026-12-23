"""Flat layouts for build_kart.py's round and swept shapes ("uv_rolled": true in the spec).

A general unwrap cuts lathes and tubes into crescents and scraps that pack badly, so most of the atlas is lost and every
piece is soft. These shapes know their own layout: a can's side, a tread or a cord rolls out into plain strips, a lid or
a sidewall into a ring. Each corner of such a face gets "rolled": its place in its piece in metres, and the piece's number
(from 1; 0 is a face with no layout, which the bake unwraps the general way). The bake packs them all together.
"""
import math

import bmesh
import bpy

from kart_spec import spec

ON = spec.get("uv_rolled", False)
LONGEST = 0.5  # metres: longer strips are cut, so that they pack
_pieces = [0]


def new_piece():
    _pieces[0] += 1
    return _pieces[0]


def layer(me):
    return me.attributes.get("rolled") or me.attributes.new("rolled", "FLOAT_VECTOR", "CORNER")


# ---------------------------------------------------------------- turned shapes
def runs(profile):
    """A lathe's profile cut where it turns from a side into a lid: [(first point, last point, "strip" | "ring"), ...]. A
    stretch along the axis makes no faces, so it is in none of them, and what lies either side of it is cut separately."""
    out = []; first = 0
    for k, (a, b) in enumerate(zip(profile, profile[1:])):
        if max(a[1], b[1]) >= 1e-6: continue
        out += cut_runs(profile, first, k); first = k + 1
    return out + cut_runs(profile, first, len(profile) - 1)


def cut_runs(profile, start, stop):
    """The runs from one of the profile's points to another, with no stretch along the axis between them."""
    size = [math.dist(a, b) for a, b in zip(profile, profile[1:])]
    out = []  # [first, last, flat?]
    for k in range(start, stop):
        a, b = profile[k], profile[k + 1]
        flat = abs(b[1] - a[1]) > abs(b[0] - a[0])
        if out and out[-1][2] == flat: out[-1][1] = k + 1
        else: out.append([k, k + 1, flat])
    length = lambda q: sum(size[q[0]:q[1]])
    while len(out) > 1:  # a rolled rim or a rib is no piece of its own: it goes with the longer of its neighbours
        k = min(range(len(out)), key=lambda k: length(out[k]) / max(r for _, r in profile[out[k][0]:out[k][1] + 1]))
        if length(out[k]) > 0.4 * max(r for _, r in profile[out[k][0]:out[k][1] + 1]): break
        near = max((j for j in (k - 1, k + 1) if 0 <= j < len(out)), key=lambda j: length(out[j]))
        lo, hi = min(k, near), max(k, near)
        out[lo:hi + 1] = [[out[lo][0], out[hi][1], out[near][2]]]
        for j in (lo, lo - 1):  # alike neighbours that now meet become one
            if 0 <= j < len(out) - 1 and out[j][2] == out[j + 1][2]: out[j:j + 2] = [[out[j][0], out[j + 1][1], out[j][2]]]
    done = []
    for a, b, flat in out:
        ra, rb = profile[a][1], profile[b][1]
        if ra < 1e-6 and rb < 1e-6 and b - a > 1:  # out from the axis and back: a ring for each half
            top = max(range(a + 1, b), key=lambda k: profile[k][1])
            done += [(a, top, "ring"), (top, b, "ring")]
        else: done.append((a, b, "ring" if flat or min(ra, rb) < 1e-6 else "strip"))
    return done


def lathe(o, profile, segs):
    """Lay out a lathe's faces, whose vertices are still as kart_mesh.lathe made them, round the X axis."""
    far = [0.0]
    for a, b in zip(profile, profile[1:]): far.append(far[-1] + math.dist(a, b))
    plans = []
    for a, b, kind in runs(profile):
        rs = [r for _, r in profile[a:b + 1]]
        wide = sum((x + y) / 2 * (t - s) for x, y, s, t in zip(rs, rs[1:], far[a:], far[a + 1:])) / max(far[b] - far[a], 1e-9)
        count = max(1, math.ceil(2 * math.pi * wide / LONGEST)) if kind == "strip" else 1
        plans.append((a, b, kind, wide, count, [new_piece() for _ in range(count)]))
    me = o.data; to = layer(me).data
    row = {}  # which of the profile's points a vertex is
    for v in me.vertices:
        r = v.co.yz.length
        row[v.index] = [k for k, q in enumerate(profile) if abs(q[0] - v.co.x) < 2e-5 and abs(q[1] - r) < 2e-5]
    for f in me.polygons:
        ways = [math.atan2(me.vertices[v].co.z, me.vertices[v].co.y) % (2 * math.pi) for v in f.vertices if me.vertices[v].co.yz.length > 1e-6]
        ways = [w - 2 * math.pi if w - ways[0] > math.pi else w + 2 * math.pi if ways[0] - w > math.pi else w for w in ways]
        middle = sum(ways) / len(ways)
        if middle < 0: ways = [w + 2 * math.pi for w in ways]; middle += 2 * math.pi
        if middle >= 2 * math.pi: ways = [w - 2 * math.pi for w in ways]; middle -= 2 * math.pi
        # the band it belongs to: two neighbouring points of the profile
        bands = [k for k in range(len(profile) - 1) if all(k in row[v] or k + 1 in row[v] for v in f.vertices)
                 and any(k in row[v] for v in f.vertices) and any(k + 1 in row[v] for v in f.vertices)]
        if not bands: continue  # not one of the lathe's own faces: left to the general unwrap
        band = bands[0]
        a, b, kind, wide, count, ids = next(q for q in plans if q[0] <= band < q[1])
        piece = ids[min(count - 1, int(middle / (2 * math.pi) * count))]
        turn = iter(ways)
        for k, v in zip(f.loop_indices, f.vertices):
            s = far[band] if band in row[v] else far[band + 1]
            w = next(turn) if me.vertices[v].co.yz.length > 1e-6 else middle
            if kind == "strip": to[k].vector = (w * wide, s - far[a], piece)
            else:
                rising = profile[b][1] >= profile[a][1]
                out = profile[a][1] + s - far[a] if rising else profile[b][1] + far[b] - s
                to[k].vector = (out * math.cos(w), out * math.sin(w), piece)


# ---------------------------------------------------------------- swept shapes
def sweep(o, rows, around, far):
    """Lay out a swept shape. rows: for each vertex (its section, its place round it); around: metres round the section to
    each place, and the whole girth last; far: metres along the path to each section."""
    me = o.data; to = layer(me).data; n = len(around) - 1; whole = around[-1]
    reach = max(far) - min(far); cuts = max(1, math.ceil(reach / LONGEST)); ids = [new_piece() for _ in range(cuts)]
    for f in me.polygons:
        at = [rows.get(v) for v in f.vertices]
        if None in at or len({q[0] for q in at}) != 2: continue  # an end
        wraps = {q[1] for q in at} >= {0, n - 1} and n > 2
        s0 = min(far[q[0]] for q in at); s1 = max(far[q[0]] for q in at)
        piece = ids[min(cuts - 1, int(((s0 + s1) / 2 - min(far)) / max(reach, 1e-9) * cuts))]
        for k, (i, j) in zip(f.loop_indices, at):
            to[k].vector = (whole if wraps and j == 0 else around[j], far[i], piece)


def tube(o, points, radius, sides, closed, domes):
    """A tube from kart_sweeps.tube: sections along points first, then three small ones for each round end."""
    far = [0.0]
    for a, b in zip(points, points[1:]): far.append(far[-1] + math.dist(a, b))
    count = len(points); rows = {i: (i // sides, i % sides) for i in range(count * sides)}
    at = count * sides
    for end in domes:  # 0 the first end, 1 the last
        for d in (30, 58, 80):
            far.append(-radius * math.radians(d) if end == 0 else far[count - 1] + radius * math.radians(d))
            for j in range(sides): rows[at + j] = (len(far) - 1, j)
            at += sides
    around = [2 * math.pi * radius * j / sides for j in range(sides + 1)]
    sweep(o, rows, around, far)
    if closed:  # the stretch that closes the loop: carry on past the last section
        me = o.data; to = layer(me).data; gap = math.dist(points[-1], points[0]); piece = new_piece()
        for f in me.polygons:
            at = [rows[v] for v in f.vertices]
            if {q[0] for q in at} != {0, count - 1}: continue
            wraps = {q[1] for q in at} >= {0, sides - 1}
            for k, (i, j) in zip(f.loop_indices, at):
                to[k].vector = (around[-1] if wraps and j == 0 else around[j], gap if i == 0 else 0.0, piece)


# ---------------------------------------------------------------- at the bake
def weigh(o, seen):
    """Give whole pieces their share of the atlas: seen(middle of a piece) is its "texels"."""
    me = o.data; to = me.attributes.get("rolled")
    if not to: return
    pieces = {}
    for f in me.polygons: pieces.setdefault(round(to.data[f.loop_indices[0]].vector.z), []).append(f)
    share = me.attributes.new("texels", "FLOAT", "FACE").data
    for faces in pieces.values():
        area = sum(f.area for f in faces); v = seen(sum((f.center * f.area for f in faces), faces[0].center * 0) / area)
        for f in faces: share[f.index].value = v


def lay_out(objs):
    """Put the rolled pieces into the active UV layer, side by side, and select every other face. In edit mode, and left there."""
    left = 0
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        me = o.data; to = me.attributes.get("rolled"); uv = me.uv_layers.active.data
        for f in me.polygons:
            piece = round(to.data[f.loop_indices[0]].vector.z) if to else 0
            left += piece == 0
            if piece:
                for k in f.loop_indices:
                    x, y, _ = to.data[k].vector
                    uv[k].uv = (x + 3 + piece % 48 * 1.6, y + 3 + piece // 48 * 1.6)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)  # by corners, a face between chosen ones is chosen too
    bpy.ops.mesh.select_all(action="DESELECT")
    for o in objs:
        bm = bmesh.from_edit_mesh(o.data); at = bm.loops.layers.float_vector.get("rolled")
        for f in bm.faces:
            if not at or round(f.loops[0][at].z) == 0: f.select_set(True)
        bmesh.update_edit_mesh(o.data)
    print(f"ROLLED {_pieces[0]} pieces, {left} faces left to the general unwrap")
