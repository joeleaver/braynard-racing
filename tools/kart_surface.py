"""Two finishing steps for build_kart.py's parts: lying a part on another's surface, and shipping one as drawn.

drape    a badge, number or patch follows the curve of the panel it is on, instead of standing off it as a flat plate
keep     a part whose outline matters (a number disc, thin fins) skips the decimation that dents round edges
"""
import math

import bmesh
import bpy
from mathutils import Vector

from kart_mesh import facing

KEEP = "keep"  # point attribute: 1 on parts that ship as modelled


FRONTED = ("plate", "turned")  # parts with a front and a back; any other lies either way round
FAR = 0.15  # metres: a part that would move further than this onto its panel is heading for the wrong side of it


def middle(objs):
    """The middle of the box round some objects."""
    at = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
    return Vector([(min(q[a] for q in at) + max(q[a] for q in at)) / 2 for a in range(3)])


def outward(p, objs, target, name):
    """The way part p faces when laid on the target: along its own facing, out from the surface it was placed at."""
    n = facing(p)
    if n is None:
        raise ValueError(f'{name}: a {p["type"]} has no face to lie on; say which way it faces with drape_axis')
    n = Vector(n).normalized()
    into = target.find_nearest(middle(objs))[1].dot(n) < -1e-3
    if into and p["type"] in FRONTED:
        raise ValueError(f"{name}: it faces into what it is draped on; turn it round, or give drape_axis")
    return -n if into else n


def under(target, foot, n, reach=0.3):
    """How far along n the target's surface lies from foot, or None: of the surfaces facing out within reach either way,
    the nearest, so nothing overhanging or behind is taken for the panel."""
    found, down = [], reach
    while down > -reach:
        hit, normal = target.ray_cast(foot + n * down, -n, down + reach)[:2]
        if hit is None: break
        at = (hit - foot).dot(n)
        if normal.dot(n) > 0: found.append(at)
        down = min(at, down) - 1e-4  # carry on from just past it
    return min(found, key=abs, default=None)


def drape(objs, target, centre, axis, flatten=1.0, name="part"):
    """Move each vertex along axis so that its height over the plane through centre becomes its height over the
    target (a BVHTree). Seen along axis the outline does not change. flatten scales the heights."""
    n = Vector(axis).normalized()
    c = Vector(centre)
    u = n.orthogonal().normalized()
    w = n.cross(u)
    around = [Vector((0, 0, 0))] + [d * 0.006 for d in (u, -u, w, -w)]  # an average, so facets don't print through

    moved = 0.0
    for o in objs:
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            height = (p - c).dot(n)
            foot = p - n * height
            rise = [r for r in (under(target, foot + d, n) for d in around) if r is not None]
            if not rise:
                raise ValueError(f"{name}: nothing under it to drape on at {tuple(round(x, 3) for x in foot)}, "
                                 f"facing {tuple(round(x, 2) for x in n)}; see drape_axis")
            moved = max(moved, max(map(abs, rise)))
            v.co = o.matrix_world.inverted() @ (foot + n * (sum(rise) / len(rise) + height * flatten))
        o.data.update()
    if moved > FAR:
        raise ValueError(f"{name}: draping would move part of it {moved:.2f} m; place it at the surface it "
                         "lies on, or give drape_axis")


def mark_keep(objs):
    for o in objs:
        a = o.data.attributes.new(KEEP, "FLOAT", "POINT")
        a.data.foreach_set("value", [1.0] * len(o.data.vertices))


def triangles(o):
    return sum(len(f.vertices) - 2 for f in o.data.polygons)


def decimate(o, want):
    """Cut o to about want triangles, leaving the parts marked keep as they are."""
    if triangles(o) <= want:
        return
    a = o.data.attributes.get(KEEP)
    kept = None  # cut out, set aside whole, and joined back afterwards
    if a and any(d.value > 0.5 for d in a.data):
        kept = o.copy()
        kept.data = o.data.copy()
        bpy.context.scene.collection.objects.link(kept)
        for ob, drop in ((o, True), (kept, False)):
            bm = bmesh.new()
            bm.from_mesh(ob.data)
            layer = bm.verts.layers.float[KEEP]
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v[layer] > 0.5) == drop], context="VERTS")
            bm.to_mesh(ob.data)
            bm.free()
        want -= triangles(kept)
        print(f"KEPT {triangles(kept)} triangles of {o.name} as modelled")
        if want <= 0:
            raise ValueError(f"{o.name}: its kept parts alone use up the triangle budget")
    bpy.context.view_layer.objects.active = o
    d = o.modifiers.new("dec", "DECIMATE")
    d.ratio = min(1.0, want / triangles(o))
    bpy.ops.object.modifier_apply(modifier=d.name)
    if kept:
        bpy.ops.object.select_all(action="DESELECT")
        for ob in (o, kept):
            ob.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.join()


def part_overlaps(objs, rounds=4):
    """Lay out again, face by face, whatever the unwrap folded over itself: two pieces of surface sharing a patch of
    the atlas show each other's shading. Call in edit mode with every face selected; it leaves them selected."""
    tools = bpy.context.scene.tool_settings
    was, tools.use_uv_select_sync = tools.use_uv_select_sync, True
    for turn in range(rounds):
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_overlap()
        found = 0
        for o in objs:
            o.update_from_editmode()
            found += sum(f.select for f in o.data.polygons)
        print(f"UV OVERLAPS {found} faces")
        if not found:
            break
        bpy.ops.uv.smart_project(angle_limit=math.radians(1 if turn else 25), island_margin=0.003)
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.average_islands_scale()
        bpy.ops.uv.pack_islands(margin=0.003)
    else:
        print("UV OVERLAPS remain: look for shading in the wrong place")
    bpy.ops.mesh.select_all(action="SELECT")
    tools.use_uv_select_sync = was
