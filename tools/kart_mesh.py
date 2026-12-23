"""Making and finishing build_kart.py's objects: lathes and rounded boxes, clay finish and tint, joining."""
import json
import math
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

import kart_unroll
from kart_materials import material
from kart_spec import LUMPS, colour, lin, scene, spec


# ---------------------------------------------------------------- geometry helpers
def new_obj(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    return o


def set_rest(o, inv, order=(0, 1, 2)):
    """Store each vertex's position in the part's own frame (long axis first) for the wood grain.

    Each part gets its own random offset, so no two boards share a grain (otherwise every board's pattern starts
    at its own centre and the same line runs through the middle of all of them)."""
    a = o.data.attributes.get("rest") or o.data.attributes.new("rest", "FLOAT_VECTOR", "POINT")
    off = [random.uniform(-3, 3) for _ in range(3)]
    for v, d in zip(o.data.vertices, a.data):
        q = inv @ v.co; d.vector = (q[order[0]] + off[0], q[order[1]] + off[1], q[order[2]] + off[2])


def shift_rest(o):
    """Give a part that came with its own "rest" coordinates a random place in the pattern, as set_rest does."""
    off = Vector([random.uniform(-3, 3) for _ in range(3)])
    for d in o.data.attributes["rest"].data: d.vector = Vector(d.vector) + off


CLOUDS = bpy.data.textures.new("lumps", "CLOUDS"); CLOUDS.noise_scale = 0.09


def colour_look(name):
    """A colour's rgb, its kind, and the rest of what material() takes, in its order: dirt, dirt_rgb, rust, roughness,
    metallic, spangle, brushed, sky, worn, rubbed, beaten (a tuple of pairs, so that it can be a key)."""
    rgb, kind = colour(name); c = spec["colours"][name]; c = c if isinstance(c, dict) else {}
    return rgb, kind, (c.get("dirt", 0.0), c.get("dirt_rgb"), c.get("rust", 0.0), c.get("roughness"), c.get("metallic"),
                       c.get("spangle", 0.0), c.get("brushed", 0.0), c.get("sky", 0.0), c.get("worn", 0.0), c.get("rubbed", 0.0),
                       beaten(name, c["beaten"]) if c.get("beaten") is not None else None)


BEATEN = {"size": 0.055, "depth": 0.003, "patch": 0.09, "tone": 0.7, "cool": (0.62, 0.66, 0.74), "warm": (0.62, 0.52, 0.42), "shine": 0.15}


def beaten(name, given):
    """A colour's "beaten" with its defaults filled in, as sorted pairs."""
    if not given or not isinstance(given, dict):
        raise ValueError(f'colour {name}: "beaten" says how it is worked, such as {{"tone": 0.6}}, not {json.dumps(given)}; '
                         'leave it out for a colour that is not beaten')
    if extra := sorted(set(given) - set(BEATEN)): raise ValueError(f'colour {name}: "beaten" takes no {", ".join(extra)}')
    return tuple(sorted((k, tuple(v) if isinstance(v, (list, tuple)) else v) for k, v in {**BEATEN, **given}.items()))


def finish(o, colour_name, subdiv=2, vary=0.0, lumps=None):
    rgb, kind, look = colour_look(colour_name)
    o.data.materials.clear(); o.data.materials.append(material(kind, *look))
    if subdiv:
        s = o.modifiers.new("subd", "SUBSURF"); s.levels = s.render_levels = subdiv
    lumps = LUMPS if lumps is None else lumps
    if lumps:
        d = o.modifiers.new("lumps", "DISPLACE"); d.texture = CLOUDS; d.strength = lumps; d.mid_level = 0.5
        d.texture_coords = "GLOBAL"
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
    for p in o.data.polygons: p.use_smooth = True
    paint(o, rgb, vary)
    return o


def paint(o, rgb, vary=0.0):
    c = list(rgb)
    if vary:
        k = random.uniform(1 - vary, 1 + vary); c = [min(1, x * k) for x in c]
    c = lin(c); me = o.data
    if "Col" in me.color_attributes: me.color_attributes.remove(me.color_attributes["Col"])
    me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for d in me.color_attributes["Col"].data: d.color = (*c, 1)


def rounded_box(name, centre, size, bevel, tilt=(0, 0, 0), segments=3):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    b = min(bevel, min(size) / 2 - 1e-4)
    if b > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=segments, profile=0.5, affect="EDGES")
    M = Matrix.Translation(Vector(centre)) @ Euler([math.radians(a) for a in tilt]).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    o = new_obj(name, bm)
    order = sorted(range(3), key=lambda a: -size[a])  # grain runs along the longest side
    set_rest(o, M.inverted(), order)
    return o


def lathe(name, profile, segs=40):
    """Spin a closed 2D profile [(x, r), ...] round the X axis."""
    if segs < 3: raise ValueError(f"{name}: it needs at least 3 segments round it, not {segs}")
    bm = bmesh.new()
    rings = []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        rings.append([bm.verts.new((x, r * math.cos(a), r * math.sin(a))) for x, r in profile])
    n = len(profile)
    for k in range(segs):
        A, B = rings[k], rings[(k + 1) % segs]
        for j in range(n - 1):
            if profile[j][1] == 0 and profile[j + 1][1] == 0: continue
            vs = [A[j], B[j], B[j + 1], A[j + 1]]
            if profile[j][1] == 0: vs = [A[j], B[j + 1], A[j + 1]]
            elif profile[j + 1][1] == 0: vs = [A[j], B[j], A[j + 1]]
            try: bm.faces.new(vs)
            except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = new_obj(name, bm); set_rest(o, Matrix())
    if kart_unroll.ON: kart_unroll.lathe(o, profile, segs)
    return o


def cylinder(name, radius, depth, bevel, segs=32):
    """A cylinder along X, centred on the origin, with rounded rims."""
    h = depth / 2; b = min(bevel, h * 0.95, radius * 0.95)
    prof = [(-h, 0), (-h, radius - b)]
    for k in range(1, 5):
        t = k / 5 * math.pi / 2
        prof.append((-h + b - b * math.cos(t), radius - b + b * math.sin(t)))
    prof += [(-h + b, radius), (h - b, radius)]
    for k in range(1, 5):
        t = k / 5 * math.pi / 2
        prof.append((h - b + b * math.sin(t), radius - b + b * math.cos(t)))
    prof += [(h, radius - b), (h, 0)]
    return lathe(name, prof, segs)


def tiltM(p):
    return Matrix.Translation(Vector(p["centre"])) @ Euler([math.radians(t) for t in p.get("tilt", (0, 0, 0))]).to_matrix().to_4x4()


def crisp(o, colour_name, vary=0.0, lumps=0.0):
    """Finish a part modelled at shipping detail: no subdivision, and normals that keep its flat faces flat."""
    finish(o, colour_name, 0, vary, lumps)
    o.modifiers.new("wn", "WEIGHTED_NORMAL").keep_sharp = True
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier="wn")
    return o


def axis_matrix(centre, axis):
    """Place something built along X so that X runs along axis, centred on centre."""
    q = Vector((1, 0, 0)).rotation_difference(Vector(axis).normalized())
    return Matrix.Translation(Vector(centre)) @ q.to_matrix().to_4x4()


def facing(p):
    """The line a part faces along when it is laid on another, or None if its shape has no flat side to lie on: a box,
    planks or slab through its thickness, a turned part, can or pipe along its axis, the rest by their tilt."""
    kind = p["type"]
    if kind in ("box", "planks", "slab"):
        thin = min((2, 1, 0), key=lambda a: p["size"][a])
        n = Vector([float(a == thin) for a in range(3)])
        if kind == "planks": return n
        if kind == "box": return tiltM(p).to_3x3() @ n
        return (axis_matrix(p["centre"], p["axis"]) @ Matrix.Rotation(math.radians(p.get("roll", 0)), 4, "X")).to_3x3() @ n
    if kind in ("turned", "can"): return Vector(p.get("axis", (0, 0, 1)))
    if kind == "disc": return tiltM(p).to_3x3() @ Vector((1, 0, 0))
    if kind in ("plate", "torus", "steering"): return tiltM(p).to_3x3() @ Vector((0, 0, 1))
    return None


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    return o


def fuse(objs, name, colour_name, voxel=0.009, faces=6000):
    """Melt several parts into one soft lump: a voxel union, smoothed, then cut to budget."""
    o = join(objs, name)
    rm = o.modifiers.new("rm", "REMESH"); rm.mode = "VOXEL"; rm.voxel_size = voxel
    sm = o.modifiers.new("sm", "SMOOTH"); sm.factor = 0.9; sm.iterations = 30
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
    tris = sum(len(f.vertices) - 2 for f in o.data.polygons)
    if tris > faces:
        d = o.modifiers.new("dec", "DECIMATE"); d.ratio = faces / tris; bpy.ops.object.modifier_apply(modifier=d.name)
    for p in o.data.polygons: p.use_smooth = True
    set_rest(o, Matrix())
    paint(o, colour(colour_name)[0])
    return o
