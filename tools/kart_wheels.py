"""Wheels for build_kart.py: balloon, drum and lugged tyres, and the crisp ribbed or tractor ones."""
import json
import math

import bmesh
from mathutils import Matrix

import kart_marks
import kart_shapes
import kart_unroll
from kart_mesh import crisp, cylinder, finish, join, lathe, new_obj, rounded_box, set_rest
from kart_spec import LUMPS


def crafted_wheel(p):
    """A wheel at shipping detail: a smooth, ribbed or tractor tyre on a hub dished and bossed on both sides, or with a
    cap of its own colour in a stepped dish."""
    if p["tread"] not in kart_shapes.TREADS:
        raise ValueError(f'{p["name"]}: tread is {" or ".join(map(json.dumps, kart_shapes.TREADS))}, not "{p["tread"]}"')
    if extra := [k for k in ("stub", "style") if k in p]:
        raise ValueError(f'{p["name"]}: a wheel with a tread takes no {" or ".join(extra)}')
    r, w = p["radius"], p["width"]; side = 1 if p["pos"][0] > 0 else -1
    count = p.get("lugs", 12); tractor = p["tread"] == "tractor"
    tall = p.get("lug_height", r * 0.09) if tractor and count else 0.0; carcass = r - tall
    if "shoulder" in p and p["tread"] != "smooth":
        raise ValueError(f'{p["name"]}: "shoulder" redraws the section of a "smooth" tread only; it would lose the grooves of another')
    if "shoulder" in p and (type(p["shoulder"]) is not int or p["shoulder"] < 3):
        raise ValueError(f'{p["name"]}: "shoulder" is a whole number of points, at least 3, not {json.dumps(p["shoulder"])}')
    rim = carcass * p.get("hub_size", 0.54); segs = p.get("segments", 44)  # one count for both, so they meet in a true ring
    if p.get("trim") and p.get("cap") and segs < 20:
        raise ValueError(f'{p["name"]}: "trim" on a wheel with a cap needs at least 20 "segments": with {segs}, gaps show round the cap')
    tyre = lathe(p["name"], kart_shapes.tyre_profile(carcass, w, p["tread"], rim, p.get("shoulder")), segs)
    parts = [finish(tyre, p["colour"], 0, lumps=0)]  # a true circle: a wobble would show as it spins
    if tractor and count:
        lugs = new_obj("lugs", kart_shapes.tractor_lugs(carcass, w, count, tall, p.get("lug_width", 0.46),
                                                        p.get("lug_sweep", 27)))
        set_rest(lugs, Matrix()); parts.append(finish(lugs, p["colour"], 0, lumps=0))
    if p.get("paint") or p.get("hub_paint"): kart_marks.tag_tyre(parts)
    if p.get("cap"):
        hub, cap = kart_shapes.capped_hub_profiles(rim, w, side, p.get("dish", 1.0), p.get("cap_top"))
        dome = lathe(p["name"] + "_cap", cap, segs // 2)  # small: half the sides still look round
        foot = lathe(p["name"] + "_hub", hub, segs)
        drop_barrel(foot)
        if p.get("trim"):
            drop_rings(dome, lambda x, r: r > cap[-1][1] - 1e-5)  # its skirt, sunk into the rim
            drop_rings(foot, lambda x, r: x * side > 0 and r < hub[1][1] + 1e-5)  # the rim under the cap
            drop_boss_end(foot, hub, side)
        parts += [crisp(dome, p["cap"]), crisp(foot, p["hub"])]
    else:
        profile = kart_shapes.hub_profile(rim, w, side); hub = lathe(p["name"] + "_hub", profile, segs)
        if p.get("trim"): drop_boss_end(hub, profile, side)
        parts.append(finish(hub, p["hub"], 0, lumps=0))
    o = join(parts, p["name"]); o.location = p["pos"]
    if "inner_texels" in p:  # the side that faces the kart is seldom seen close: spend less of the atlas on it
        kart_unroll.weigh(o, lambda c: p["inner_texels"] if c.x * side < -0.2 * w else 1.0)
    o.data.transform(Matrix.Translation((side * p.get("outset", 0.0), 0, 0)))
    return o


def drop_barrel(o):
    """Leave out the hub's barrel, the one band that runs from side to side: the tyre covers it all round."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    across = [f for f in bm.faces if min(v.co.x for v in f.verts) < 0 < max(v.co.x for v in f.verts)]
    bmesh.ops.delete(bm, geom=across, context="FACES_ONLY"); bm.to_mesh(o.data); bm.free()


def drop_rings(o, unseen):
    """Leave out the faces of a wheel's part whose every corner is unseen(x, distance from the axle)."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    gone = [f for f in bm.faces if all(unseen(v.co.x, v.co.yz.length) for v in f.verts)]
    bmesh.ops.delete(bm, geom=gone, context="FACES"); bm.to_mesh(o.data); bm.free()


def drop_boss_end(hub, profile, side):
    """Leave out the flat end of the boss on a hub's inner side, which the axle covers."""
    drop_rings(hub, lambda x, r: x * side < 0 and r < profile[-2][1] + 1e-5)


def part_wheel(p, i):
    if p.get("tread"): return crafted_wheel(p)
    if extra := [k for k in ("shoulder", "trim") if k in p]:
        raise ValueError(f'{p["name"]}: a wheel without a tread takes no {" or ".join(extra)}')
    r, w = p["radius"], p["width"]; h = w / 2
    side = 1 if p["pos"][0] > 0 else -1  # hub faces outward
    n = p.get("lugs", 0)
    body_r = r * (0.9 if n else 1.0)  # lugs stand proud of a lugged tyre's carcass
    # balloon tyre: a fat rounded section, with a groove round the middle on a smooth tyre
    sec = []
    for k in range(25):
        t = -math.pi / 2 + math.pi * k / 24
        x = h * math.sin(t); rr = body_r * (0.62 + 0.38 * math.cos(t) ** 0.6)
        if not n and abs(x) < h * 0.12: rr -= r * 0.025 * (1 - abs(x) / (h * 0.12))
        sec.append((x, rr))
    sec = [(-h * 0.92, r * 0.5)] + sec + [(h * 0.92, r * 0.5)] + [(-h * 0.92, r * 0.5)]
    if p.get("style") == "drum":  # a tall drum with soft shoulders, like a wooden cart wheel
        sec = []
        for k in range(13):
            t = math.pi / 2 * k / 12; sh = h * 0.42
            sec.append((-h + sh - sh * math.cos(t), r - sh + sh * math.sin(t)))
        sec = [(-h * 0.92, r * 0.5), (-h, r - h * 0.42)] + sec + [(x, rr) for x, rr in reversed([(-x, rr) for x, rr in sec])] + \
              [(h, r - h * 0.42), (h * 0.92, r * 0.5)]
        sec = sec + [sec[0]]
    tyre = lathe(p["name"], sec[:-1] + [sec[0]], 48)
    finish(tyre, p["colour"], 1, lumps=LUMPS * 0.6)
    parts = [tyre]
    for k in range(n):  # chunky tread: two rows of slanted lugs, making chevrons like a tractor tyre
        for row in (-1, 1):
            a = 2 * math.pi * (k + (0.5 if row > 0 else 0)) / n
            lug = rounded_box("lug", (row * h * 0.42, 0, 0), (h * 1.05, r * 0.26, r * 0.12), r * 0.06, (0, 0, row * 30), segments=4)
            lug.data.transform(Matrix.Rotation(a, 4, "X") @ Matrix.Translation((0, 0, body_r * 0.97)))
            parts.append(finish(lug, p["colour"], 2, lumps=0))
    # dished hub: rim ring, a dip, and a domed centre cap
    R = r * p.get("hub_size", 0.56)
    prof = [(-h * 0.6, 0), (-h * 0.6, R * 0.95), (h * 0.55, R * 0.95), (h * 0.72, R * 0.9), (h * 0.78, R * 0.78),
            (h * 0.66, R * 0.66), (h * 0.52, R * 0.55), (h * 0.5, R * 0.36), (h * 0.7, R * 0.32), (h * 0.9, R * 0.22),
            (h * 0.96, R * 0.1), (h * 0.97, 0)]
    if p.get("cap"):  # a plain disc hub with a separate centre cap in its own colour
        prof = [(-h * 0.6, 0), (-h * 0.6, R * 0.95), (h * 0.55, R * 0.95), (h * 0.7, R * 0.85), (h * 0.72, 0)]
    hub = lathe(p["name"] + "_hub", [(side * x, rr) for x, rr in prof], 40)
    finish(hub, p["hub"], 1, lumps=0)
    parts.append(hub)
    if p.get("cap"):
        cap = cylinder(p["name"] + "_cap", R * 0.38, h * 0.5, R * 0.15, 24)
        cap.data.transform(Matrix.Translation((side * h * 0.82, 0, 0)))
        parts.append(finish(cap, p["cap"], 1, lumps=0))
    if p.get("stub"):  # a short axle inside the wheel, so it turns with a steered wheel and stays connected
        st = cylinder(p["name"] + "_stub", p.get("stub_radius", 0.018), p["stub"], 0.004, 16)
        st.data.transform(Matrix.Translation((-side * (p["stub"] / 2 + h * 0.3), 0, 0)))
        parts.append(finish(st, p.get("stub_colour", p["hub"]), 0, lumps=0))
    o = join(parts, p["name"])
    o.location = p["pos"]
    return o
