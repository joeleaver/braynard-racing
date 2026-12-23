"""The solid and swept parts of a build_kart.py spec: boxes, planks, tubes, turned shapes, seats and so on."""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

import kart_cutouts
import kart_plants
import kart_shapes
import kart_sweeps
import kart_unroll
from kart_mesh import (axis_matrix, crisp, cylinder, finish, lathe, new_obj, rounded_box, set_rest, shift_rest, tiltM)
from kart_spec import LUMPS, colour, scene, spec


def crisp_box(p, i):
    size, bevel = p["size"], p.get("bevel", 0.01)
    o = new_obj(f"box{i}", kart_shapes.crisp_box(size, bevel, p.get("segments", 3), p.get("loops", 0)))
    order = sorted(range(3), key=lambda a: -size[a])
    set_rest(o, Matrix(), order)
    if colour(p["colour"])[1] == "carved":
        me = o.data; grain = me.attributes.new("grain", "FLOAT_VECTOR", "CORNER")
        shift = me.attributes["rest"].data[0].vector - Vector([me.vertices[0].co[a] for a in order])  # this board's own grain
        for f in me.polygons:
            first = None  # the first corner's girth
            for k in f.loop_indices:
                u, girth, sawn, whole = kart_shapes.grain_coords(me.vertices[me.loops[k].vertex_index].co, f.center, size, bevel, order)
                if first is None: first = girth
                girth -= whole * round((girth - first) / whole)  # the face where the girth closes: carry on past the seam
                grain.data[k].vector = (u + shift[0], girth + shift[1] + 4, sawn)
    o.data.transform(tiltM(p)); o.data.update()
    return crisp(o, p["colour"], p.get("vary", 0.0), LUMPS)


def part_seat(p, i):
    o = new_obj(f"seat{i}", kart_shapes.bucket_seat(p["stations"], p.get("dish", 0.02), p.get("corner", (0.08, 0.08)),
                                                   p.get("top_corner", (0.12, 0.1)), openings=p.get("openings", ())))
    o.data.transform(Matrix.Translation(Vector(p.get("centre", (0, 0, 0))))); set_rest(o, Matrix())
    return finish(o, p["colour"], 0, lumps=LUMPS)


def part_plant(p, i):
    o = new_obj(f"{p['type']}{i}", getattr(kart_plants, p["type"])(p)); set_rest(o, Matrix())
    return crisp(o, p["colour"], p.get("vary", 0.06))


def part_steering(p, i):
    o = new_obj(f"steering{i}", kart_shapes.steering_wheel(p["radius"], p["thickness"], p.get("spokes", (45, 135, 225, 315)),
                                                           p.get("spoke_width", 0.02), p.get("boss", 0.045), p.get("segments", 60)))
    M = tiltM(p); o.data.transform(M); set_rest(o, Matrix())
    p.setdefault("pivot", p["centre"]); p.setdefault("axis", list(M.to_3x3() @ Vector((0, 0, 1))))
    return finish(o, p["colour"], 0, lumps=0)


def part_box(p, i):
    if p.get("crisp"): return crisp_box(p, i)
    return finish(rounded_box(f"box{i}", p["centre"], p["size"], p.get("bevel", 0.01), p.get("tilt", (0, 0, 0))),
                  p["colour"], p.get("subdiv", 2))


def part_planks(p, i):
    c, s, n = Vector(p["centre"]), Vector(p["size"]), p["count"]
    ax = "xyz".index(p.get("axis", "z")); gap = p.get("gap", 0.008); jit = p.get("jitter", 1.5)
    step = (s[ax] - gap * (n - 1)) / n
    out = []
    for k in range(n):
        ps = s.copy(); ps[ax] = step * random.uniform(0.94, 1.0)
        pc = c.copy(); pc[ax] = c[ax] - s[ax] / 2 + step / 2 + k * (step + gap)
        tilt = [random.uniform(-jit, jit) for _ in range(3)]; tilt[ax] = 0
        long = max(range(3), key=lambda a: ps[a] if a != ax else -1)
        ps[long] *= random.uniform(0.98, 1.015)  # hand-cut: boards differ a little
        o = rounded_box(f"plank{i}_{k}", pc, ps, p.get("bevel", 0.012), tilt)
        out.append(finish(o, p["colour"], p.get("subdiv", 2), p.get("vary", 0.08)))
    return out


def swept_tube(p, i):
    """A tube modelled at shipping detail: "sides" round it, "steps" to a bend."""
    closed, steps, caps = p.get("closed", False), p.get("steps", 6), [p.get("ends", "round")] * 2
    if p.get("open_end"):  # a pipe_end part finishes the last end instead
        if closed: raise ValueError(f'{p.get("id", "tube")}: a closed loop has no end to leave open; drop closed or open_end')
        caps[1] = "open"
    pts = p["points"]
    if p.get("smooth"):
        if p.get("bend"): raise ValueError(f'{p.get("id", "tube")}: give smooth or bend, not both: each says how it turns')
        pts = kart_sweeps.smooth(pts, closed, steps)
    elif closed:  # round the corner the loop starts at as well: begin it halfway along its first side
        a, b = Vector(p["points"][0]), Vector(p["points"][1]); start = list((a + b) / 2)
        pts = kart_shapes.fillet([start, *p["points"][1:], p["points"][0], start], p.get("bend", 0.05), steps)
    elif p.get("bend"):
        pts = kart_shapes.fillet(pts, p["bend"], steps)
    o = new_obj(f"tube{i}", kart_sweeps.tube(pts, p["radius"], p["sides"], closed, caps))
    if kart_unroll.ON or p.get("strands"):
        path = kart_sweeps.path_of(pts, closed); domes = [] if closed else [k for k in (0, 1) if caps[k] == "round"]
        if p.get("strands"): kart_sweeps.count_strands(o, path, p["sides"], p["strands"], p.get("lay", 0.05), closed, domes,
                                                      p["radius"])
        if kart_unroll.ON: kart_unroll.tube(o, path, p["radius"], p["sides"], closed, domes)
    shift_rest(o)
    o.data.attributes.new("lengthwise", "FLOAT", "POINT").data.foreach_set("value", [1.0] * len(o.data.vertices))
    return finish(o, p["colour"], 0, lumps=p.get("lumps", 0))


def part_strap(p, i):
    pts = kart_shapes.fillet(p["points"], p["bend"], p.get("steps", 5)) if p.get("bend") else p["points"]
    o = new_obj(f"strap{i}", kart_sweeps.strap(pts, p["side"], p["width"], p["thickness"], p.get("bevel")))
    if kart_unroll.ON:
        path = kart_sweeps.tidy(pts); far = kart_sweeps.lengths(path); around = [0.0]
        ring = [v.co for v in o.data.vertices[:8]]
        for a, b in zip(ring, ring[1:] + ring[:1]): around.append(around[-1] + (b - a).length)
        kart_unroll.sweep(o, {v.index: divmod(v.index, 8) for v in o.data.vertices}, around, far)
    shift_rest(o)
    return crisp(o, p["colour"])


def part_fins(p, i):
    o = new_obj(f"fins{i}", kart_sweeps.fins(p["stacks"], p.get("inset", 0.012), p.get("tip", 0.45), p.get("corner", 0.02),
                                             p.get("corner_steps", 4)))
    o.data.transform(tiltM(p)); set_rest(o, Matrix())
    return crisp(o, p["colour"])


def part_tube(p, i):
    if p.get("sides"): return swept_tube(p, i)
    if p.get("strands"):
        raise ValueError(f'{p.get("id", "tube")}: "strands" needs "sides", the number of sides round the tube: add for example "sides": 8')
    cu = bpy.data.curves.new(f"tube{i}", "CURVE"); cu.dimensions = "3D"
    cu.bevel_depth = p["radius"]; cu.bevel_resolution = 4; cu.use_fill_caps = True
    pts = kart_shapes.fillet(p["points"], p["bend"]) if p.get("bend") else p["points"]; closed = p.get("closed", False); smooth = p.get("smooth", False) or closed
    sp = cu.splines.new("NURBS" if smooth else "POLY")
    sp.points.add(len(pts) - 1)
    for q, v in zip(sp.points, pts): q.co = (*v, 1)
    if smooth: sp.use_endpoint_u = not closed; sp.order_u = 3; sp.resolution_u = 10
    if closed: sp.use_cyclic_u = True
    o = bpy.data.objects.new(f"tube{i}", cu); scene.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target="MESH"); o.select_set(False)
    o = bpy.context.view_layer.objects.active
    span = [max(v[a] for v in pts) - min(v[a] for v in pts) for a in range(3)]
    set_rest(o, Matrix(), tuple(sorted(range(3), key=lambda a: -span[a])))  # wood grain runs along the tube
    parts = [o]
    ends = [] if closed else [pts[0], pts[-1]] if smooth or p.get("bend") else pts  # rounded ends; balls at jointed bends
    if p.get("ends") == "flat": ends = []  # both ends are buried in other parts
    if p.get("open_end") and ends: ends = ends[:-1]  # a pipe_end part finishes this end instead
    for v in ends:
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=p["radius"] * 1.0)
        bmesh.ops.translate(bm, vec=Vector(v), verts=bm.verts); b = new_obj(f"joint{i}", bm); set_rest(b, Matrix())
        parts.append(b)
    for e in parts: finish(e, p["colour"], 0, lumps=p.get("lumps", LUMPS * 0.5))
    return parts


def part_torus(p, i):
    bm = bmesh.new()
    R, r = p["radius"], p["thickness"]
    segs, ring = 40, 12
    verts = []
    for a in range(segs):
        ta = 2 * math.pi * a / segs
        verts.append([bm.verts.new(((R + r * math.cos(2 * math.pi * b / ring)) * math.cos(ta),
                                    (R + r * math.cos(2 * math.pi * b / ring)) * math.sin(ta),
                                    r * math.sin(2 * math.pi * b / ring))) for b in range(ring)])
    for a in range(segs):
        for b in range(ring):
            bm.faces.new((verts[a][b], verts[(a + 1) % segs][b], verts[(a + 1) % segs][(b + 1) % ring], verts[a][(b + 1) % ring]))
    bmesh.ops.transform(bm, matrix=tiltM(p), verts=bm.verts)
    o = new_obj(f"torus{i}", bm); set_rest(o, Matrix())
    return finish(o, p["colour"], 0)


def part_disc(p, i):
    o = cylinder(f"disc{i}", p["radius"], p["depth"], p.get("bevel", p["depth"] / 3))
    o.data.transform(tiltM(p))
    return finish(o, p["colour"], 0)


def part_ball(p, i):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=p["radius"])
    bmesh.ops.scale(bm, vec=Vector(p.get("scale", (1, 1, 1))), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=tiltM(p), verts=bm.verts)
    o = new_obj(f"ball{i}", bm); set_rest(o, Matrix())
    return finish(o, p["colour"], 0)


def part_pipe_end(p, i):
    """The open mouth of a pipe: a flared lip round a hollow, set on the end of a tube. centre is the tube's end,
    radius the tube's, lean tips it forward/back about X (degrees from upright), flare widens the lip."""
    r = p["radius"]; f = p.get("flare", 1.25); t = p.get("wall", 0.22) * r; d = p.get("depth", 1.0) * r
    R = r * f; ri = r - t
    prof = [(-0.9 * r, 0), (-0.9 * r, r * 1.02), (0.1 * r, r * 1.05), (0.3 * r, R * 0.96), (0.45 * r, R),
            (0.58 * r, R * 0.95), (0.62 * r, (R + ri) / 2), (0.55 * r, ri * 1.05), (0.4 * r, ri), (-d, ri), (-d, 0)]
    o = lathe(f"pipe_end{i}", prof, 40)
    M = Matrix.Translation(Vector(p["centre"])) @ Matrix.Rotation(math.radians(p.get("lean", 0)), 4, "X") \
        @ Matrix.Rotation(math.radians(-90), 4, "Y")
    o.data.transform(M)
    return finish(o, p["colour"], 1, lumps=LUMPS * 0.5)


def part_can(p, i):
    """A tin can: ridged sides, beaded rims and dished lids with rings. centre, axis, length, radius, ridges."""
    L, R = p["length"], p["radius"]; h = L / 2; n = p.get("ridges", 4); bead = R * 0.06
    lid = [(-h + 0.016, 0), (-h + 0.012, R * 0.3), (-h + 0.018, R * 0.42), (-h + 0.01, R * 0.58), (-h + 0.016, R * 0.72),
           (-h + 0.008, R * 0.86), (-h - 0.004, R * 0.96), (-h, R + bead), (-h + 0.014, R + bead * 1.2), (-h + 0.028, R)]
    body = []
    if n:
        a, b = -h + 0.06, h - 0.06
        dep = p.get("ridge_depth", 0.035)
        for k in range(n * 6 + 1):  # rounded corrugations: a cosine bump per ridge
            x = a + (b - a) * k / (n * 6)
            body.append((x, R * (1 + dep * (0.5 - 0.5 * math.cos(2 * math.pi * k / 6)))))
    if p.get("open"):  # open top (the +axis end): a rolled lip and a hollow inside, like an exhaust
        ri = R * 0.9; dep = p.get("depth", 0.8) * L
        top = [(h - 0.028, R), (h - 0.014, R + bead * 1.2), (h, R + bead), (h + 0.006, (R + ri) / 2 + bead * 0.4),
               (h, ri), (h - 0.02, ri * 0.98), (h - dep, ri * 0.97), (h - dep, 0)]
    else:
        top = [(-x, r) for x, r in reversed(lid)]
    prof = lid + body + top
    o = lathe(f"can{i}", prof, 40)
    o.data.transform(axis_matrix(p["centre"], p["axis"]))
    return finish(o, p["colour"], 1, lumps=LUMPS * 0.5)


def part_turned(p, i):
    """A shape turned on a lathe: profile [[t, r], ...] runs along axis from centre (t = 0) outward; start and end
    the profile on the axis (r = 0) to close it. For churns, bells, knobs."""
    M = axis_matrix(p["centre"], p.get("axis", [0, 0, 1])); rows = [tuple(q) for q in p["profile"]]; segs = p.get("segments", 40)
    if p.get("cut"): return cut_turned(p, i, rows, segs, M)
    o = lathe(f"turned{i}", rows, segs)
    o.data.transform(M)
    if p.get("crisp"): return crisp(o, p["colour"])
    return finish(o, p["colour"], p.get("subdiv", 1), lumps=p.get("lumps", LUMPS * 0.5))


def cut_turned(p, i, rows, segs, M):
    """A crisp turned part with holes or slots sunk into one band of its profile."""
    cut = p["cut"]; k = cut["band"]
    if not 0 <= k < len(rows) - 1: raise ValueError(f'{p.get("id", "turned")}: its profile has bands 0 to {len(rows) - 2}, not {k}')
    whole = lathe(f"turned{i}", rows, segs)
    bm = bmesh.new(); bm.from_mesh(whole.data)
    # take the plain band out of the lathe: its faces have a corner on both of the profile's points
    near = lambda v, q: abs(v.co.x - q[0]) < 1e-5 and abs(v.co.yz.length - q[1]) < 1e-5
    band = [f for f in bm.faces if all(near(v, rows[k]) or near(v, rows[k + 1]) for v in f.verts) and
            any(near(v, rows[k]) for v in f.verts) and any(near(v, rows[k + 1]) for v in f.verts)]
    bmesh.ops.delete(bm, geom=band, context="FACES_ONLY")
    skin, pits = kart_cutouts.cut_band(rows, k, segs, cut["holes"], cut["depth"])
    tmp = bpy.data.meshes.new("band"); skin.to_mesh(tmp); skin.free(); bm.from_mesh(tmp)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-6)
    for e in [e for e in bm.edges if not e.link_faces]: bm.edges.remove(e)  # the plain band's, where a hole crosses them
    bpy.data.objects.remove(whole)
    o, holes = new_obj(f"turned{i}", bm), new_obj(f"holes{i}", pits)
    out = []
    for ob, col in ((o, p["colour"]), (holes, cut["colour"])):
        set_rest(ob, Matrix()); ob.data.transform(M); out.append(crisp(ob, col))
    return out


def part_coil(p, i):
    """Wire wound round something: turns about axis, radius out, pitch apart, as a tube. messy (0-1) makes it
    look wound in a hurry: uneven spacing, bunched and crossing turns, varying slack and loose ends."""
    ax = Vector(p["axis"]).normalized(); c = Vector(p["centre"])
    u = ax.orthogonal().normalized(); v = ax.cross(u)
    turns, pitch, rad = p["turns"], p["pitch"], p["radius"]; mess = p.get("messy", 0.0)
    rnd = random.Random(spec.get("seed", 1) * 1000 + i)
    per = 16; steps = int(turns * per); pts = []; along = -pitch * turns / 2
    slack = [1 + mess * rnd.uniform(0.0, 0.35) for _ in range(int(turns) + 2)]
    for k in range(steps + 1):
        t = 2 * math.pi * k / per; turn = k // per
        # spacing wanders: some turns bunch up, one may cross back over the last
        along += pitch / per * (1 + mess * rnd.uniform(-1.4, 1.6))
        sl = slack[turn] + (slack[turn + 1] - slack[turn]) * (k % per) / per
        wob = 1 + 0.06 * math.sin(t * 1.7 + i) + mess * 0.05 * math.sin(t * 3.1 + 2 * i)
        pt = c + ax * along + (u * math.cos(t) + v * math.sin(t)) * rad * sl * wob
        pts.append(list(pt))
    if mess:  # loose ends: the last bit sticks out and kinks, the first trails off
        end = Vector(pts[-1]); out_dir = (end - (c + ax * along)).normalized()
        for k, (o_, a_) in enumerate(((0.035, 0.01), (0.07, 0.03), (0.09, 0.06))):
            pts.append(list(end + out_dir * o_ * (1 + mess) + ax * a_ + u.cross(out_dir) * 0.012 * (-1) ** k))
        st = Vector(pts[0]); out0 = (st - (c - ax * pitch * turns / 2)).normalized()
        pts.insert(0, list(st + out0 * 0.03 - ax * 0.02))
    q = dict(p); q.update({"points": pts, "smooth": True, "radius": p["wire"]})
    return part_tube(q, i)


def part_slab(p, i):
    """A flat rounded slab pointed along axis: size [length, width, thickness], roll about the axis in degrees.
    For oar blades and the like."""
    L, W, T = p["size"]
    o = rounded_box(f"slab{i}", (0, 0, 0), (L, W, T), p.get("bevel", min(W, T) * 0.45))
    o.data.transform(axis_matrix(p["centre"], p["axis"]) @ Matrix.Rotation(math.radians(p.get("roll", 0)), 4, "X"))
    return finish(o, p["colour"], p.get("subdiv", 2))
