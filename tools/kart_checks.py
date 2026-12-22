"""build_kart.py's checks: parts that clash, parts joined to nothing, and moving parts at the ends of their travel.

groups is [(spec part, [objects])]; trees, from clash_check, is [(id, ids it may touch, BVHTree)] in the same order.
"""
import math

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from kart_spec import spec


def bvh(objs):
    vs, fs = [], []
    for o in objs:
        M = o.matrix_world; base = len(vs)
        vs += [M @ v.co for v in o.data.vertices]; fs += [[base + j for j in f.vertices] for f in o.data.polygons]
    return BVHTree.FromPolygons(vs, fs)


def clash_check(groups):
    TOUCH = {}  # parts sharing an id share what they may touch
    for k, (p, objs) in enumerate(groups): TOUCH.setdefault(p.get("id", p["type"] + str(k)), set()).update(p.get("touches", []))
    trees = [(p.get("id", p["type"] + str(k)), TOUCH[p.get("id", p["type"] + str(k))], bvh(objs)) for k, (p, objs) in enumerate(groups)]
    clashes = 0
    for a in range(len(trees)):
        for b in range(a + 1, len(trees)):
            ia, ta, A = trees[a]; ib, tb, B = trees[b]
            if ia == ib or ib in ta or ia in tb: continue
            hits = A.overlap(B)
            if hits:
                clashes += 1; print(f"CLASH {ia} x {ib}: {len(hits)} face pairs")
    print(f"CLASHES {clashes}")
    return trees


def connectivity(groups, trees, tol=0.004):
    """Parts that touch (or come within tol) are joined; every part must join up with the rest of the kart.
    Reports each group of parts that is connected to nothing else: an axle that stops short of its wheel,
    a bracket hanging in the air."""
    info = []
    for k, (p, objs) in enumerate(groups):
        pid = p.get("id", p.get("name", p["type"] + str(k)))
        vs = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
        lo = Vector([min(v[a] for v in vs) for a in range(3)]); hi = Vector([max(v[a] for v in vs) for a in range(3)])
        step = max(1, len(vs) // 700)
        info.append((pid, vs[::step], lo, hi, trees[k][2]))
    n = len(info); parent = list(range(n))
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for a in range(n):
        for b in range(a + 1, n):
            if find(a) == find(b): continue
            _, va, la, ha, Ta = info[a]; _, vb, lb, hb, Tb = info[b]
            if any(la[i] > hb[i] + tol or lb[i] > ha[i] + tol for i in range(3)): continue
            if Ta.overlap(Tb) or any(Tb.find_nearest(v, tol)[0] is not None for v in va) \
                    or any(Ta.find_nearest(v, tol)[0] is not None for v in vb):
                parent[find(a)] = find(b)
    comps = {}
    for k in range(n): comps.setdefault(find(k), []).append(info[k][0])
    main = max(comps.values(), key=len)
    loose = [sorted(set(c)) for c in comps.values() if c is not main]
    for c in loose: print("FLOATING " + ", ".join(c))
    print(f"FLOATING GROUPS {len(loose)}")


def limits_check(groups, trees, meshes, body):
    """Turn each moving part to the ends of its travel (steer, tilt, swing) and report any part it then runs
    into harder than at rest. Counted part by part, so an axle that always passes through a hub can't hide a
    fork the wheel swings into. Extras are in the GLB frame; turn them back to Blender's."""
    bl = lambda v: Vector((v[0], -v[2], v[1]))
    own = {}  # moving object name -> the part ids it is made of
    for p, objs in groups:
        nm = p.get("name") or (p["type"] == "wheel" and p.get("name"))
        if nm: own.setdefault(nm, set()).add(p.get("id", nm))
    def hits(o):
        A = bvh([o]); mine = own.get(o.name, {o.name}); out = {}
        for pid, _, T in trees:  # static parts, as built
            if pid in mine: continue
            n = len(A.overlap(T))
            if n: out[pid] = out.get(pid, 0) + n
        for m in meshes:  # other moving parts where they are now
            if m is o or m is body or m.parent is o or o.parent is m or m.name in own.get(o.name, ()): continue
            n = len(A.overlap(bvh([m])))
            if n: out[m.name] = out.get(m.name, 0) + n
        return out
    bad = 0
    for o in meshes:
        moves = []
        if "steer_axis" in o: moves += [(bl(o["steer_axis"]), o["steer_limit"])]
        if "tilt_axis" in o: moves += [(bl(o["tilt_axis"]), o["tilt_limit"])]
        if o.get("joint") == "pendulum": moves += [(Vector((1, 0, 0)), o["swing_limit"]), (Vector((0, 1, 0)), o["swing_limit"])]
        if o.get("joint") in ("oar", "steer"): moves += [(bl(o["axis"]), o.get("swing_limit", 30))]
        if not moves: continue
        rest = hits(o); mw = o.matrix_world.copy(); t = mw.translation.copy()
        stops = {}
        for q in spec["parts"]:
            if q.get("name"): stops.setdefault(q["name"], set()).update(q.get("stops", []))
        kids = [c for c in meshes if c.parent is o]
        for ax, lim in moves:
            for sgn in (1, -1):
                o.matrix_world = Matrix.Translation(t) @ Matrix.Rotation(math.radians(sgn * lim), 4, ax) @ Matrix.Translation(-t) @ mw
                bpy.context.view_layer.update()
                for pid, n in hits(o).items():
                    r = rest.get(pid, 0)
                    if n > r * 1.3 + 8 and pid not in stops.get(o.name, ()):
                        bad += 1
                        print(f"CLASH AT LIMIT {o.name} turned {sgn * lim} about {tuple(round(c, 2) for c in ax)} into {pid}: {n} face pairs (at rest {r})")
        o.matrix_world = mw; bpy.context.view_layer.update()
    print(f"LIMIT CLASHES {bad}")
