"""The thin-walled parts of a build_kart.py spec: sign plates, boat hulls and open tubs."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from kart_mesh import crisp, finish, new_obj, set_rest, tiltM
from kart_parts import part_ball, part_tube
from kart_spec import LUMPS


def rounded_polygon(pts, r, seg=6):
    """Round each corner of a convex 2D polygon with an arc of radius r."""
    out = []; n = len(pts)
    for k in range(n):
        a, b, c = Vector(pts[k - 1]), Vector(pts[k]), Vector(pts[(k + 1) % n])
        d1 = (a - b).normalized(); d2 = (c - b).normalized()
        ang = d1.angle(d2); t = r / math.tan(ang / 2)
        p1 = b + d1 * t; p2 = b + d2 * t
        bis = (d1 + d2).normalized(); cen = b + bis * (r / math.sin(ang / 2))
        a1 = math.atan2(*(p1 - cen).yx); a2 = math.atan2(*(p2 - cen).yx)
        da = (a2 - a1 + math.pi) % (2 * math.pi) - math.pi
        for s_ in range(seg + 1):
            aa = a1 + da * s_ / seg; out.append(cen + Vector((math.cos(aa), math.sin(aa))) * r)
    return out


def drawn_plate(p, i):
    """A crisp plate whose outline is exactly as given, notches and all, its edges rolled over by "rounding"."""
    pts = [Vector(q) for q in p["points"]]; n = len(pts); th = p["thickness"]; r = min(p.get("rounding", th * 0.35), th * 0.49)
    square, steps = r <= 1e-6, p.get("steps", 3)
    if steps < 1 and not square:
        raise ValueError(f'{p.get("id", "plate")}: "steps", the pieces its rounded edge is made in, is at least 1, not {steps}; '
                         'for square edges write "rounding": 0')
    if sum(a.x * b.y - b.x * a.y for a, b in zip(pts, pts[1:] + pts[:1])) < 0: pts.reverse()
    inward = []
    for a, b, c in ((pts[k - 1], pts[k], pts[(k + 1) % n]) for k in range(n)):
        d, e = (b - a).normalized(), (c - b).normalized(); m = Vector((-d.y - e.y, d.x + e.x)).normalized()
        inward.append(m / max(0.6, m.dot(Vector((-d.y, d.x)))))
    for _ in range(40):  # where a notch is too tight for the full rounding, round it less, or its edges would fold over
        folded = {j for k in range(n) for j in (k, (k + 1) % n)
                  if (pts[(k + 1) % n] + inward[(k + 1) % n] * r - pts[k] - inward[k] * r).dot(pts[(k + 1) % n] - pts[k])
                  < 0.35 * (pts[(k + 1) % n] - pts[k]).length_squared}
        if not folded: break
        for k in folded: inward[k] = inward[k] * 0.8
    # nothing to round: one outline for each face, not several in the same place
    quarter = [math.pi / 2] if square else [math.radians(90 * k / steps) for k in range(steps + 1)]
    rows = [(r * (1 - math.cos(a)), th / 2 - r + r * math.sin(a)) for a in quarter]
    bm = bmesh.new(); rings = []
    for inset, z in [(q, -z) for q, z in reversed(rows)] + rows:
        rings.append([bm.verts.new((*(v + m * inset), z)) for v, m in zip(pts, inward)])
    for A, B in zip(rings, rings[1:]):
        for k in range(n): bm.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
    for ring in (rings[0], rings[-1]):
        rim = bm.faces.new(ring).edges
        for e in rim: e.smooth = not square  # square edges stay hard, not shaded round
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])  # a notched face: settle how it is cut here
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_obj(f"plate{i}", bm); o.data.transform(tiltM(p)); set_rest(o, Matrix())
    return [crisp(o, p["colour"])]


def part_plate(p, i):
    """A flat plate (a sign): a rounded polygon [[x, y], ...] in its own plane, thickness thick, set at centre and
    turned by tilt (its face, local +Z, points along tilt applied to +Z). layers: smaller polygons raised on the
    face in other colours; marks: tubes and balls on the face ([[x, y], ...] in the plate's frame); bites:
    [[x, y, r], ...] taken out of the edge like teeth marks."""
    if p.get("drawn"):
        if extra := [k for k in ("corner", "layers", "marks", "bites") if k in p]:
            raise ValueError(f'{p.get("id", "plate")}: a "drawn" plate takes no {" or ".join(extra)}; draw its picture with "paint"')
        return drawn_plate(p, i)
    M = tiltM(p); th = p["thickness"]
    def slab(poly, z0, z1, round_r, name):
        bm = bmesh.new()
        ring = rounded_polygon(poly, round_r)
        vs = [bm.verts.new((q.x, q.y, z0)) for q in ring]
        f = bm.faces.new(vs)
        ext = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, vec=(0, 0, z1 - z0), verts=[e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        rims = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
        bmesh.ops.bevel(bm, geom=rims, offset=min(0.4 * (z1 - z0), 0.012), segments=3, profile=0.5, affect="EDGES")
        return new_obj(name, bm)
    o = slab(p["points"], -th / 2, th / 2, p.get("corner", 0.04), f"plate{i}")
    for k, (bx, by, br) in enumerate(p.get("bites", [])):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=br)
        bmesh.ops.scale(bm, vec=(1, 1, th * 3 / br), verts=bm.verts)
        bmesh.ops.translate(bm, vec=(bx, by, 0), verts=bm.verts); cutter = new_obj("bite", bm)
        bo = o.modifiers.new("bite", "BOOLEAN"); bo.operation = "DIFFERENCE"; bo.object = cutter; bo.solver = "EXACT"
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=bo.name)
        bpy.data.objects.remove(cutter)
    o.data.transform(M); set_rest(o, Matrix())
    out = [finish(o, p["colour"], 0, lumps=0)]
    z = th / 2
    for k, lay in enumerate(p.get("layers", [])):
        lo = slab(lay["points"], z - 0.002, z + lay.get("raise", 0.006), lay.get("corner", 0.025), f"layer{i}_{k}")
        lo.data.transform(M); set_rest(lo, Matrix()); out.append(finish(lo, lay["colour"], 0, lumps=0))
    for k, mk in enumerate(p.get("marks", [])):
        mz = z + mk.get("raise", 0.008)
        if "ball" in mk:
            q = {"centre": list(M @ Vector((*mk["ball"], mz))), "radius": mk["radius"], "colour": mk["colour"],
                 "scale": [1, 1, 1]}
            out.append(part_ball(q, i))
        else:
            q = {"points": [list(M @ Vector((x, y, mz))) for x, y in mk["points"]], "radius": mk["radius"],
                 "colour": mk["colour"], "smooth": mk.get("smooth", False)}
            out.extend(part_tube(q, i))
    return out


def interp(table, s):
    """Linear interpolation in [[s, value], ...]."""
    for (s0, v0), (s1, v1) in zip(table, table[1:]):
        if s0 <= s <= s1: return v0 + (v1 - v0) * (s - s0) / (s1 - s0)
    return table[0][1] if s < table[0][0] else table[-1][1]


def part_hull(p, i):
    """A boat hull lofted from stern (s = 0) to bow (s = 1): tables of [s, value] give y (along the kart), beam
    (half-width at the sheer), keel (bottom z) and sheer (top edge z). strakes overlapping planks give the
    clinker steps; the stern is closed by a flat transom, the bow runs to a point. Walls are thickness thick."""
    ns, nper = p.get("sections", 48), p.get("per_strake", 4)
    N = p.get("strakes", 5); step = p.get("lap", 0.008); bilge = p.get("bilge", 0.8)
    bm = bmesh.new(); rows = []
    for k in range(ns + 1):
        s_ = k / ns
        y, b = interp(p["y"], s_), max(interp(p["beam"], s_), 1e-4)
        zk, zs = interp(p["keel"], s_), interp(p["sheer"], s_)
        half = []
        for j in range(N * nper + 1):
            f = j / (N * nper); phi = f * math.pi / 2
            x = b * math.sin(phi) ** bilge; z = zk + (zs - zk) * (1 - math.cos(phi)) ** 1.15
            # clinker: each strake's lower edge stands proud of the strake below, easing to flush at its top
            u = (j % nper) / nper if j < N * nper else 1.0
            lap = step * (1 - u) if j > 0 else 0.0
            dx, dz = math.cos(phi), math.sin(phi)  # roughly the outward normal on this side
            half.append((x + lap * dx * min(1, b / 0.05), z - lap * dz * 0.3))
        prof = [(-x, z) for x, z in reversed(half[1:])] + half
        rows.append([bm.verts.new((x, y, z)) for x, z in prof])
    for A, B in zip(rows, rows[1:]):
        for j in range(len(A) - 1):
            bm.faces.new((A[j], A[j + 1], B[j + 1], B[j]))
    bm.faces.new(list(reversed(rows[0])))  # transom
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_obj(f"hull{i}", bm)
    sd = o.modifiers.new("solid", "SOLIDIFY"); sd.thickness = p.get("thickness", 0.025); sd.offset = -1
    sd.use_even_offset = True
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=sd.name)
    # rest = (along the boat, strake number up the side, across): the "clinker" material draws a lap line at
    # each whole strake number, which survives any decimation where the geometric laps would not
    a = o.data.attributes.new("rest", "FLOAT_VECTOR", "POINT")
    y0, y1 = p["y"][0][1], p["y"][-1][1]
    for v, d in zip(o.data.vertices, a.data):
        s_ = min(1, max(0, (v.co.y - y0) / (y1 - y0)))
        zk, zs = interp(p["keel"], s_), interp(p["sheer"], s_)
        t = min(1, max(0, (v.co.z - zk) / max(zs - zk, 1e-4)))
        phi = math.acos(max(-1, min(1, 1 - t ** (1 / 1.15))))
        d.vector = (v.co.y, phi / (math.pi / 2) * N, v.co.x)
    return finish(o, p["colour"], p.get("subdiv", 1), lumps=LUMPS * 0.6)


def part_tub(p, i):
    """A hollow tub: rounded outlines (superellipses) stacked from the bottom up, closed at the bottom, open at the
    top, with walls of the given thickness. rings: [[z, half-length (y), half-width (x), centre y], ...]."""
    n_pow = p.get("power", 2.6); segs = p.get("segments", 64); e = 2.0 / n_pow
    ox = p.get("offset_x", 0.0)
    bm = bmesh.new(); rings = []
    for z, a, b, cy in p["rings"]:
        ring = []
        for k in range(segs):
            t = 2 * math.pi * k / segs; ct, st = math.cos(t), math.sin(t)
            ring.append(bm.verts.new((ox + b * math.copysign(abs(ct) ** e, ct), cy + a * math.copysign(abs(st) ** e, st), z)))
        rings.append(ring)
    for A, B in zip(rings, rings[1:]):
        for k in range(segs):
            bm.faces.new((A[k], A[(k + 1) % segs], B[(k + 1) % segs], B[k]))
    z0, _, _, cy0 = p["rings"][0]
    c = bm.verts.new((ox, cy0, z0 - p.get("sag", 0.01)))
    for k in range(segs):
        bm.faces.new((c, rings[0][(k + 1) % segs], rings[0][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_obj(f"tub{i}", bm); set_rest(o, Matrix())
    sd = o.modifiers.new("solid", "SOLIDIFY"); sd.thickness = p.get("thickness", 0.03); sd.offset = -1
    sd.use_even_offset = True
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=sd.name)
    return finish(o, p["colour"], p.get("subdiv", 2))
