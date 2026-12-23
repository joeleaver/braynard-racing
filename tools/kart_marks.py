"""Marks on build_kart.py's parts: drawn ones ("paint": labels, scratches, cracks, a sign's picture) and dents ("dents").

Marks are drawn as outlines and lines in the part's own flat coordinates, so they are as sharp as the atlas allows, cost no
triangles, and lie true round a curve:
  turned   degrees round its axis, metres along its profile from the profile's first point
  wheel    degrees round the tyre (0 at the back, 90 on top), metres across the tyre from the middle of its tread, + outward
  plate    x and y in the plate's own plane, metres; they show on its face and over its edge, not on its back
Each part's marks become two small images (colour; cover, height, roughness and metal) that its material reads through the
"paint" attribute, which holds those coordinates, and that are baked with the rest of it.
"""
import math
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector

import kart_shapes
from kart_materials import material, metal_share
from kart_mesh import axis_matrix, colour_look, tiltM
from kart_spec import fast, spec

PITCH = 0.0007  # metres to a pixel of a part's own images: finer than any atlas we ship
NOWHERE = (-1e3, -1e3, 0.0)  # coordinates for faces that carry no marks
KEYS = {"at", "points", "line", "ring", "width", "taper", "torn", "colour", "raise", "turn", "edge", "soft", "strength", "patchy",
        "grain", "uneven"}


# ---------------------------------------------------------------- where a point of a part is on its flat drawing
def along(profile):
    """The length along a profile [(t, r), ...] at each of its points."""
    far = [0.0]
    for a, b in zip(profile, profile[1:]): far.append(far[-1] + math.dist(a, b))
    return far


def unroll(profile, x, r):
    """How far along the profile the point nearest to (x, r) lies."""
    best = (9.0, 0.0)
    far = along(profile)
    for (a, b), s in zip(zip(profile, profile[1:]), far):
        d = (b[0] - a[0], b[1] - a[1]); size = math.hypot(*d)
        if size < 1e-9: continue
        f = min(1.0, max(0.0, ((x - a[0]) * d[0] + (r - a[1]) * d[1]) / size ** 2))
        off = math.hypot(a[0] + d[0] * f - x, a[1] + d[1] * f - r)
        if off < best[0] - 1e-7: best = (off, s + f * size)
    return best[1]


def degrees(co):
    return math.degrees(math.atan2(co.z, co.y)) % 360


def lay_round(me, faces, inverse, profile, start=0.0, sign=1):
    """Write the coordinates of a turned shape's faces: degrees round it, metres along its profile less start."""
    at = me.attributes.get("paint") or me.attributes.new("paint", "FLOAT_VECTOR", "CORNER")
    flat = {}
    for f in faces:
        ways = []
        for v in f.vertices:
            if v not in flat:
                q = inverse @ me.vertices[v].co; r = q.yz.length
                flat[v] = (degrees(q) if r > 1e-6 else None, (unroll(profile, q.x, r) - start) * sign)
            if flat[v][0] is not None: ways.append(flat[v][0])
        first = ways[0]
        near = [first + (w - first + 180) % 360 - 180 for w in ways]  # the face that closes the round: carry on past the seam
        middle = sum(near) / len(near)
        if middle < 0: near = [w + 360 for w in near]; middle += 360
        if middle >= 360: near = [w - 360 for w in near]; middle -= 360
        turn = iter(near)
        for k, v in zip(f.loop_indices, f.vertices):
            a, s = flat[v]
            at.data[k].vector = (middle if a is None else next(turn), s, 0.0)


# ---------------------------------------------------------------- drawing
def tear(pts, size, rnd):
    """An outline torn by hand: each side broken into short, uneven steps in and out."""
    out = []
    for a, b in zip(pts, pts[1:] + pts[:1]):
        a, b = Vector(a), Vector(b); way = b - a; n = max(1, round(way.length / (size * 2.4)))
        side = Vector((way.y, -way.x)).normalized() if way.length else way
        for k in range(n):
            f = (k + (rnd.uniform(-0.38, 0.38) if k else 0)) / n
            out.append(a + way * f + side * size * rnd.uniform(-1, 1))
    return [tuple(p) for p in out]


def distance(x, y, pts, closed):
    """Distance to an outline (less than 0 inside) or, if not closed, to a line and how far along the line, 0-1."""
    best = np.full(x.shape, 1e9); far = np.zeros(x.shape); inside = np.zeros(x.shape, bool)
    lens = [math.dist(a, b) for a, b in zip(pts, pts[1:])]; whole = sum(lens) or 1; gone = 0.0
    for a, b in zip(pts, pts[1:] + (pts[:1] if closed else [])):
        dx, dy = b[0] - a[0], b[1] - a[1]; size = dx * dx + dy * dy
        if size < 1e-14: continue
        f = np.clip(((x - a[0]) * dx + (y - a[1]) * dy) / size, 0, 1)
        d = np.hypot(a[0] + f * dx - x, a[1] + f * dy - y); near = d < best
        best = np.where(near, d, best); far = np.where(near, (gone + f * math.sqrt(size)) / whole, far)
        gone += math.sqrt(size)
        if closed and a[1] != b[1]:
            inside ^= ((a[1] > y) != (b[1] > y)) & (x < dx * (y - a[1]) / (b[1] - a[1]) + a[0])
    return np.where(inside, -best, best), far


def blotches(x, y, size, around=None):
    """Smooth cloudy noise, 0-1, its blots about size metres across; it meets itself after "around" metres in x."""
    out = np.zeros(x.shape)
    for k, share in ((1, 0.55), (2.3, 0.28), (5.1, 0.17)):
        n = max(3, round((around or 4.0) * k / size)); step = (around or 4.0) / n
        grid = np.random.RandomState(int(k * 100)).rand(n, 257)
        u, v = x / step, y * k / size; i, j = np.floor(u).astype(int), np.floor(v).astype(int); f, g = u - i, v - j
        f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g); at = lambda a, b: grid[(i + a) % n, (j + b) % 257]
        out += share * ((at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g)
    return out


def flat_shapes(marks, name, per_degree):
    """Each mark as (outline in metres, closed, mark), round a part's seam as often as it shows."""
    out = []
    for n, m in enumerate(marks):
        if extra := sorted(set(m) - KEYS): raise ValueError(f'{name}: a mark takes no {", ".join(extra)}')
        if sum(k in m for k in ("points", "line", "ring")) != 1:
            raise ValueError(f"{name}: a mark has either points (an outline), a line or a ring")
        if "edge" in m and "points" not in m: raise ValueError(f'{name}: only an outline ("points") takes an "edge"')
        if "uneven" in m and "line" not in m: raise ValueError(f'{name}: only a line can be "uneven"')
        if m.get("raise", 0) and abs(m["raise"]) > 0.01: raise ValueError(f"{name}: a mark's raise is in metres, 0.01 at most")
        if "line" in m and not m.get("width"):
            raise ValueError(f'{name}: mark {n + 1} is a "line" without a "width"; give it one in metres, such as "width": 0.004')
        for kind, least in (("points", 3), ("line", 2)):
            if kind in m and len(m[kind]) < least:
                raise ValueError(f'{name}: mark {n + 1} has {len(m[kind])} points in its "{kind}"; give at least {least}, each [x, y] in metres, '
                                 'or leave the mark out')
        if "ring" in m:
            if not per_degree: raise ValueError(f"{name}: a ring goes round a turned part or a wheel; this has no round")
            y = m.get("at", (0, 0))[1]; m = {**m, "width": m["ring"]}
            out.append(([(-60 * per_degree, y), (420 * per_degree, y)], False, m)); continue
        pts = [tuple(q) for q in m.get("points") or m["line"]]
        if m.get("torn"): pts = tear(pts, m["torn"], random.Random(spec.get("seed", 1) * 977 + n))
        c, s = math.cos(math.radians(m.get("turn", 0))), math.sin(math.radians(m.get("turn", 0)))
        ax, ay = m.get("at", (0, 0)); ax *= per_degree or 1
        pts = [(ax + x * c - y * s, ay + x * s + y * c) for x, y in pts]
        edge = m.get("edge")  # drawn first, so that it shows only round the outline
        under = [{"colour": edge["colour"], "raise": min(m.get("raise", 0.0), 0.0) - 0.0008, "grow": edge["width"]}] if edge else []
        for lap in (-360, 0, 360) if per_degree else (0,):
            for u in under: out.append(([(x + lap * (per_degree or 0), y) for x, y in pts], True, u))
            out.append(([(x + lap * (per_degree or 0), y) for x, y in pts], "points" in m, m))
    return out


def draw(marks, name, per_degree=None):
    """The marks as two images and the box they cover. per_degree: metres to a degree, for a part that goes round."""
    shapes = flat_shapes(marks, name, per_degree)
    pad = 8 * PITCH; wide = lambda m: m.get("width", 0) / 2 + m.get("soft", 0) / 2 + 1.6 * m.get("grow", 0)
    xs = [x + d for pts, _, m in shapes for x, _ in pts for d in (-wide(m), wide(m))]
    ys = [y + d for pts, _, m in shapes for _, y in pts for d in (-wide(m), wide(m))]
    lo, hi = [min(xs) - pad, min(ys) - pad], [max(xs) + pad, max(ys) + pad]
    if per_degree: lo[0], hi[0] = max(lo[0], -30 * per_degree), min(hi[0], 390 * per_degree)
    W, H = (max(4, math.ceil((b - a) / PITCH)) for a, b in zip(lo, hi))
    if W * H > 3e7: raise ValueError(f"{name}: its marks cover {W * H / 1e6:.0f} million pixels; draw them on a smaller part")
    rgb = np.zeros((H, W, 3), np.float32); cover, height, rough, metal = (np.zeros((H, W), np.float32) for _ in range(4))
    for pts, closed, m in shapes:
        reach = wide(m) + 4 * PITCH
        box = [int((f(q[a] for q in pts) + e * reach - lo[a]) / PITCH) for a in (0, 1) for f, e in ((min, -1), (max, 1))]
        x0, x1, y0, y1 = max(0, box[0]), min(W, box[1] + 1), max(0, box[2]), min(H, box[3] + 1)
        if x0 >= x1 or y0 >= y1: continue
        part = (slice(y0, y1), slice(x0, x1))
        X, Y = np.meshgrid(lo[0] + (np.arange(x0, x1) + 0.5) * PITCH, lo[1] + (np.arange(y0, y1) + 0.5) * PITCH)
        d, far = distance(X, Y, pts, closed); around = per_degree and 360 * per_degree
        if not closed:
            thin = m.get("taper", 0)  # how much of its width a line has lost by its ends
            half = m["width"] / 2 * (1 - thin * np.abs(2 * far - 1) ** 2.5)
            if m.get("uneven"):  # it swells and pinches along its way, so it looks torn open, not ruled
                half = half * (1 - m["uneven"] * np.clip(blotches(X, Y, 2.4 * m["width"], around) * 2.4 - 0.7, 0, 1))
            d = d - half
        if m.get("grow"): d = d - m["grow"] * 1.6 * np.clip(blotches(X, Y, 0.012, around) * 2.2 - 0.6, 0.12, 1)
        blur = max(PITCH, m.get("soft", 0)); a = np.clip(0.5 - d / blur, 0, 1).astype(np.float32)
        if m.get("soft"): a = a * a * (3 - 2 * a)
        if m.get("patchy"):
            a = a * (1 - m["patchy"] * (1 - np.clip((blotches(X, Y, m.get("grain", 0.03), around) - 0.36) / 0.22, 0, 1)))
        a = (a * m.get("strength", 1.0)).astype(np.float32)
        tint, kind, look = colour_look(m["colour"])
        fresh = (cover[part] == 0) & (d < blur / 2 + 3.5 * PITCH)  # the colour runs on past the edge, so none of the blank shows in it
        total = a + cover[part] * (1 - a); mix = np.where(total > 0, a / np.maximum(total, 1e-6), 0)
        mix = np.where(fresh, 1, mix)
        rgb[part] += (np.array(tint, np.float32) - rgb[part]) * mix[..., None]
        for layer, v in ((rough, look[3] if look[3] is not None else {"metal": 0.4, "rubber": 0.85}.get(kind, 0.75)),
                         (metal, metal_share(kind, look[3], look[4]))):
            layer[part] += (v - layer[part]) * mix
        if m.get("raise") or not (m.get("soft") or m.get("strength", 1) < 1):  # a stain lies on what is there; it does not level it
            height[part] += (m.get("raise", 0.0) - height[part]) * np.clip(0.5 - d / max(3 * PITCH, m.get("soft", 0)), 0, 1)
        cover[part] = total
    low, high = min(0.0, float(height.min())), max(0.0, float(height.max())); step = high - low
    data = [np.concatenate([rgb, np.ones((H, W, 1), np.float32)], 2),
            np.stack([cover, (height - low) / step if step else height, rough, metal], 2)]
    imgs = []
    for k, d in enumerate(data):
        im = bpy.data.images.new(f"marks_{name}_{k}", W, H, alpha=True, is_data=k == 1); im.alpha_mode = "CHANNEL_PACKED"
        im.pixels.foreach_set(d.ravel()); im.update(); im.pack(); imgs.append(im)
    return {"images": imgs, "low": lo, "size": (W * PITCH, H * PITCH), "step": step, "per_degree": per_degree or 1.0}


# ---------------------------------------------------------------- in the material
def mixed(nt, socket, cover, over, colour=False):
    """Lay a value over whatever feeds a shader's input."""
    n = nt.nodes.new("ShaderNodeMix"); n.data_type = "RGBA" if colour else "FLOAT"
    a, b, out = (6, 7, 2) if colour else (2, 3, 0)
    nt.links.new(cover, n.inputs["Factor"]); nt.links.new(over, n.inputs[b])
    if socket.links: nt.links.new(socket.links[0].from_socket, n.inputs[a])
    else: n.inputs[a].default_value = socket.default_value
    nt.links.new(n.outputs[out], socket)


def over_material(m, art):
    """Put drawn marks over a finished material: their colour, their thickness, and how they shine."""
    nt = m.node_tree; L = nt.links.new; b = nt.nodes["Principled BSDF"]

    def add(kind, **kw):
        n = nt.nodes.new(kind)
        for k, v in kw.items(): setattr(n, k, v)
        return n
    at = add("ShaderNodeAttribute", attribute_name="paint")
    fit = add("ShaderNodeVectorMath", operation="MULTIPLY_ADD"); L(at.outputs["Vector"], fit.inputs[0])
    fit.inputs[1].default_value = (art["per_degree"] / art["size"][0], 1 / art["size"][1], 0)
    fit.inputs[2].default_value = (-art["low"][0] / art["size"][0], -art["low"][1] / art["size"][1], 0)
    tex = []
    for im in art["images"]:
        t = add("ShaderNodeTexImage", extension="EXTEND"); t.image = im; L(fit.outputs[0], t.inputs[0]); tex.append(t)
    sep = add("ShaderNodeSeparateColor"); L(tex[1].outputs["Color"], sep.inputs[0])
    cover = sep.outputs["Red"]
    # the clay's own grain shows through the paint, softly
    geo = add("ShaderNodeNewGeometry").outputs["Position"]; tone = None
    for scale, lo, hi in ((170, 0.95, 1.04), (12, 0.93, 1.05)):
        n = add("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 3; L(geo, n.inputs[0])
        r = add("ShaderNodeMapRange"); L(n.outputs["Fac"], r.inputs["Value"])
        for k, v in (("From Min", 0.35), ("From Max", 0.65), ("To Min", lo), ("To Max", hi)): r.inputs[k].default_value = v
        if tone is None: tone = r.outputs[0]
        else:
            t = add("ShaderNodeMath", operation="MULTIPLY"); L(tone, t.inputs[0]); L(r.outputs[0], t.inputs[1]); tone = t.outputs[0]
    hue = add("ShaderNodeVectorMath", operation="SCALE"); L(tex[0].outputs["Color"], hue.inputs[0]); L(tone, hue.inputs["Scale"])
    mixed(nt, b.inputs["Base Color"], cover, hue.outputs[0], True)
    mixed(nt, b.inputs["Roughness"], cover, sep.outputs["Blue"])
    if art["step"]:
        bump = add("ShaderNodeBump"); bump.inputs["Strength"].default_value = 1; bump.inputs["Distance"].default_value = art["step"]
        L(sep.outputs["Green"], bump.inputs["Height"]); L(b.inputs["Normal"].links[0].from_socket, bump.inputs["Normal"])
        L(bump.outputs[0], b.inputs["Normal"])
    cover.node.name = "paint_cover"; tex[1].name = "paint_metal"
    if fast: metal_over(m, "Metallic")


def metal_over(m, socket):
    """Where a material carries marks, lay how metallic they are over a shader's input."""
    nt = m.node_tree; sep = nt.nodes.get("paint_cover")
    if sep: mixed(nt, nt.nodes["Principled BSDF"].inputs[socket], sep.outputs["Red"], nt.nodes["paint_metal"].outputs["Alpha"],
                  socket == "Emission Color")


def turned_frame(p):
    return axis_matrix(p["centre"], p.get("axis", [0, 0, 1])).inverted(), [tuple(q) for q in p["profile"]]


def tag_tyre(objs):
    """Mark every face of a wheel's tyre, before it is joined to the hub: the two may well be of one material."""
    for o in objs:
        on = o.data.attributes.new("tyre", "BOOLEAN", "FACE").data; on.foreach_set("value", [True] * len(on))


def take_tags(me):
    """The numbers of the faces tag_tyre marked; the marks are cleared."""
    tags = me.attributes.get("tyre")
    if not tags: return set()
    found = {k for k, d in enumerate(tags.data) if d.value}; me.attributes.remove(tags)
    return found


def over_faces(me, faces, slot, m):
    """Give faces, which have the material in this slot, the material m instead; any others in the slot keep theirs."""
    if len(faces) == sum(f.material_index == slot for f in me.polygons): me.materials[slot] = m; return
    me.materials.append(m)
    for f in faces: f.material_index = len(me.materials) - 1


def paint(p, objs):
    """Draw part p's "paint" on it."""
    name = p.get("id", p.get("name", p["type"])); me = objs[0].data; tyre = take_tags(me)
    if p.get("hub_paint"): paint_hub(p, me, name, tyre)
    _, kind, look = colour_look(p["colour"]); slot, round_ = 0, None  # which of its materials it is drawn over; its radius
    faces = list(me.polygons)
    if not p.get("paint"): return
    if p["type"] == "turned":
        inverse, profile = turned_frame(p); lay_round(me, faces, inverse, profile); round_ = max(r for _, r in profile)
    elif p["type"] == "wheel" and p.get("tread") in ("smooth", "ribbed"):
        rim = p["radius"] * p.get("hub_size", 0.54); side = 1 if p["pos"][0] > 0 else -1
        profile = kart_shapes.tyre_profile(p["radius"], p["width"], p["tread"], rim, p.get("shoulder"))
        slot = list(me.materials).index(material(kind, *look))  # the tyre's, not the hub's
        faces = [f for f in faces if f.index in tyre]
        shift = Matrix.Translation((-side * p.get("outset", 0.0), 0, 0))
        lay_round(me, faces, shift, profile, along(profile)[-1] / 2, side); round_ = p["radius"]
    elif p["type"] == "plate":
        inverse = tiltM(p).inverted(); at = me.attributes.new("paint", "FLOAT_VECTOR", "CORNER")
        turn = inverse.to_3x3()
        for f in faces:
            back = (turn @ f.normal).z < -0.3
            for k, v in zip(f.loop_indices, f.vertices):
                q = inverse @ me.vertices[v].co; at.data[k].vector = NOWHERE if back else (q.x, q.y, 0.0)
    else:
        raise ValueError(f'{name}: "paint" goes on a turned part, a plate, or a wheel with a smooth or ribbed tread, not on this {p["type"]}')
    art = draw(p["paint"], f'{name}: "paint"', round_ and math.radians(1) * round_)
    over_faces(me, faces, slot, material(kind, *look, art=art))


def paint_hub(p, me, name, tyre):
    """Draw a wheel's "hub_paint" on the outside of its hub: degrees round, metres from the axle."""
    if not (p["type"] == "wheel" and p.get("tread") and p.get("cap")):
        raise ValueError(f'{name}: "hub_paint" goes on a wheel with a tread and a cap')
    _, kind, look = colour_look(p["hub"]); slot = list(me.materials).index(material(kind, *look))
    side = 1 if p["pos"][0] > 0 else -1; at = me.attributes.get("paint") or me.attributes.new("paint", "FLOAT_VECTOR", "CORNER")
    faces = [f for f in me.polygons if f.material_index == slot and f.index not in tyre]
    for f in faces:
        ways = [degrees(me.vertices[v].co) for v in f.vertices]
        ways = [ways[0] + (w - ways[0] + 180) % 360 - 180 for w in ways]
        lap = -360 * math.floor(sum(ways) / len(ways) / 360)
        outside = f.center.x * side > 0
        for k, v, w in zip(f.loop_indices, f.vertices, ways):
            at.data[k].vector = (w + lap, me.vertices[v].co.yz.length, 0.0) if outside else NOWHERE
    rim = p["radius"] * p.get("hub_size", 0.54)
    art = draw(p["hub_paint"], f'{name}: "hub_paint"', math.radians(1) * rim)
    over_faces(me, faces, slot, material(kind, *look, art=art))


# ---------------------------------------------------------------- dents
def dent(p, objs):
    """Knock dents into a turned part: [{"at": [degrees, metres along the profile], "size": [round, along], "depth"}, ...]."""
    name = p.get("id", p["type"])
    if p["type"] != "turned" or p.get("cut"): raise ValueError(f'{name}: "dents" go in a turned part without a cut')
    inverse, profile = turned_frame(p); me = objs[0].data
    normals = [v.normal.copy() for v in me.vertices]
    for d in p["dents"]:
        a0, s0 = d["at"]; hit = 0
        for v, n in zip(me.vertices, normals):
            q = inverse @ v.co; r = q.yz.length
            round_ = math.radians((degrees(q) - a0 + 180) % 360 - 180) * r if r > 1e-6 else 0.0
            far = (round_ / (d["size"][0] / 2)) ** 2 + ((unroll(profile, q.x, r) - s0) / (d["size"][1] / 2)) ** 2
            if far < 1: v.co -= n * d["depth"] * (1 - far) ** 2; hit += 1
        if hit < 4: raise ValueError(f'{name}: the dent at {d["at"]} moves only {hit} points; make it bigger, or give the part more segments')
    me.update()
