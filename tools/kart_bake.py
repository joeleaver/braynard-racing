"""The game mesh for build_kart.py: decimate each object to its budget, unwrap, bake the maps into one atlas and give
everything the one game material."""
import math
import os

import bpy

import kart_marks
import kart_surface
import kart_unroll
from kart_materials import MATS, metal_share
from kart_spec import here, scene, spec


def budget(name):
    B = {"body": 18000, "wheel_F": 2600, "wheel_R": 5000, "other": 1500}; B.update(spec.get("budget", {}))
    for k in ("wheel_F", "wheel_R"):
        if name.startswith(k): return B[k]
    return B.get(name, B["other"])


MARGIN = 8  # pixels each baked piece is spread past its edge
GAP = MARGIN + 2  # pixels between one object's pieces and another's, so the margin round one never paints over the other


KEEP_SQUARE = {"rotate_method": "CARDINAL"} if kart_unroll.ON else {}  # rolled strips stay square to the pixels


def pack_cells(objs):
    """Give the body most of the atlas, and each moving part a square cell of its own along two edges."""
    grid = max(spec.get("uv_grid", 2), 2)  # one cell would leave the body no room
    while 2 * grid - 1 < len(objs) - 1: grid += 1
    cells = [(grid - 1, k) for k in range(grid)] + [(k, grid - 1) for k in range(grid - 1)]
    for o in objs:
        big = o.name == "body"
        x, y, side = (0, 0, grid - 1) if big else (*cells.pop(0), 1)
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
        if "texels" in o.data.attributes:  # parts that ask for more or less detail than the rest
            uv = o.data.uv_layers.active.data; share = o.data.attributes["texels"].data
            for f in o.data.polygons:
                for k in f.loop_indices: uv[k].uv *= share[f.index].value or 1.0
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.pack_islands(margin=0.004 if big else 0.008, **KEEP_SQUARE)
        bpy.ops.object.mode_set(mode="OBJECT")
        pad = max(0.003, GAP / 2 * grid / spec.get("texture", 2048))
        for d in o.data.uv_layers.active.data:
            d.uv = [(at + pad + c * (side - 2 * pad)) / grid for at, c in zip((x, y), d.uv)]


def pack_together(objs):
    """Pack every object's islands into the one atlas, a full gap between them: the objects are baked in turn, and each
    one's margin would paint over whatever of the others lay inside it."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin_method="FRACTION", margin=GAP / 2 / spec.get("texture", 2048), **KEEP_SQUARE)  # each side of an island
    bpy.ops.object.mode_set(mode="OBJECT")


def soften(a, passes):
    """A small blur, about a texel wide for each pass: keep it well inside the margin baked round each island."""
    for _ in range(passes):
        for axis in (0, 1):
            p = a.take([0, *range(a.shape[axis]), a.shape[axis] - 1], axis)
            n = a.shape[axis]; a = (p.take(range(n), axis) + 2 * p.take(range(1, n + 1), axis) + p.take(range(2, n + 2), axis)) / 4
    return a


def copy_obj(o, name):
    c = o.copy(); c.data = o.data.copy(); c.name = name; scene.collection.objects.link(c); return c


def bake_game_mesh(meshes):
    """Bake and decimate the moving objects and body; returns the light copies, which replace meshes."""
    highs, lows = [], []
    for o in meshes:  # the modelled part stays as the bake source; a lighter copy ships
        name = o.name; o.name = name + "_hi"; lo = copy_obj(o, name); lo.data.name = name
        kart_surface.decimate(lo, budget(name))
        highs.append(o); lows.append(lo)
    low_of = {h: l for h, l in zip(highs, lows)}
    for l in lows:  # a copy still hangs from the original's parent: move it onto the parent's copy
        if l.parent in low_of:
            mw = l.matrix_world.copy(); l.parent = low_of[l.parent]; l.matrix_world = mw
    bpy.ops.object.select_all(action="DESELECT")
    for o in lows: o.select_set(True)
    bpy.context.view_layer.objects.active = lows[0]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003)
    if kart_unroll.ON:  # the round and swept parts have layouts of their own: put those in, then unwrap only the rest
        kart_unroll.lay_out(lows); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003)
        bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.003)
    kart_surface.part_overlaps(lows)
    bpy.ops.object.mode_set(mode="OBJECT")
    if spec.get("uv") == "cells": pack_cells(lows)
    else: pack_together(lows)
    # bake straight onto the shipped mesh: it keeps each part's tint and grain coordinates through the
    # decimation, so its own procedural material paints it with no rays cast between two meshes
    size = spec.get("texture", 2048)
    imgs = {k: bpy.data.images.new(f"kart_{k}", size, size, is_data=(k in ("normal", "rough"))) for k in ("color", "normal", "ao", "rough")}
    def target(img):
        for m in MATS.values():
            t = m.node_tree.nodes.get("bake") or m.node_tree.nodes.new("ShaderNodeTexImage")
            t.name = "bake"; t.image = img; m.node_tree.nodes.active = t
    for o in highs: o.hide_render = True  # the source parts must not shade the bake
    scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"
    bk = scene.render.bake; bk.margin = MARGIN; bk.use_selected_to_active = False
    bpy.ops.object.select_all(action="DESELECT")
    for o in lows: o.select_set(True)
    bpy.context.view_layer.objects.active = lows[0]
    crease = spec.get("crease", {})
    if crease.get("reach"):
        scene.world = bpy.data.worlds.new("bake"); scene.world.light_settings.distance = crease["reach"]
    for k, kind, samples, extra in (("color", "DIFFUSE", spec.get("bake_samples", 4), {"pass_filter": {"COLOR"}}),
                                    ("normal", "NORMAL", spec.get("bake_samples", 4), {}),
                                    ("rough", "ROUGHNESS", 1, {}), ("ao", "AO", 64, {})):
        scene.cycles.samples = samples; target(imgs[k])
        if k == "ao" and crease.get("apart"):
            for n, l in enumerate(lows):  # one part at a time, the others out of the light's way
                for o in lows: o.hide_render = o is not l; o.select_set(o is l)
                bpy.context.view_layer.objects.active = l
                bpy.ops.object.bake(type=kind, use_selected_to_active=False, use_clear=n == 0, **extra)
            for o in lows: o.hide_render = False; o.select_set(True)
        else:
            bpy.ops.object.bake(type=kind, use_selected_to_active=False, **extra)
        print("BAKED", k, flush=True)
    patina = crease.get("patina")
    if patina:  # a second, short-sighted look at the creases: only the joins themselves
        scene.world = scene.world or bpy.data.worlds.new("bake"); scene.world.light_settings.distance = patina.get("reach", 0.03)
        imgs["join"] = bpy.data.images.new("kart_join", size, size, is_data=True); target(imgs["join"])
        for n, l in enumerate(lows):
            for o in lows: o.hide_render = o is not l; o.select_set(o is l)
            bpy.context.view_layer.objects.active = l
            bpy.ops.object.bake(type="AO", use_selected_to_active=False, use_clear=n == 0)
        for o in lows: o.hide_render = False; o.select_set(True)
        print("BAKED join", flush=True)
    # metal map: bake each material's metalness as light, then pack it beside roughness (glTF: G rough, B metal)
    imgs["metal"] = bpy.data.images.new("kart_metal", size, size, is_data=True)
    for (kind, *_), m in MATS.items():
        bs_ = m.node_tree.nodes["Principled BSDF"]
        rough_, metallic_ = _[3], _[4]  # (dirt, dirt_rgb, rust, rough, metallic, spangle, brushed, sky, worn, rubbed, beaten, marks)
        mv = metal_share(kind, rough_, metallic_)
        bs_.inputs["Emission Color"].default_value = (mv, mv, mv, 1); bs_.inputs["Emission Strength"].default_value = 1
        rm = m.node_tree.nodes.get("rustmask")
        if rm and mv:  # rusted patches are no longer bare metal
            inv = m.node_tree.nodes.new("ShaderNodeMath"); inv.operation = "MULTIPLY_ADD"
            m.node_tree.links.new(rm.outputs[0], inv.inputs[0]); inv.inputs[1].default_value = -mv; inv.inputs[2].default_value = mv
            m.node_tree.links.new(inv.outputs[0], bs_.inputs["Emission Color"])
        kart_marks.metal_over(m, "Emission Color")
    target(imgs["metal"]); scene.cycles.samples = 1
    bpy.ops.object.bake(type="EMIT", use_selected_to_active=False); print("BAKED metal", flush=True)
    import numpy as np
    for k in ("ao", "join") if crease.get("soften") else ():  # buried texels are black: melt the stair steps at their edge
        if k in imgs:
            soft = soften(np.array(imgs[k].pixels[:]).reshape(size, size, 4), crease["soften"])
            imgs[k].pixels.foreach_set(soft.ravel().astype(np.float32))
    rgh = np.array(imgs["rough"].pixels[:]).reshape(-1, 4); met = np.array(imgs["metal"].pixels[:]).reshape(-1, 4)
    rgh[:, 0] = 1.0; rgh[:, 2] = met[:, 0]
    if patina:  # tarnish gathers in metal's joins, brown and dull
        near = 1 - np.array(imgs["join"].pixels[:]).reshape(-1, 4)[:, 0]; wide = 1 - np.array(imgs["ao"].pixels[:]).reshape(-1, 4)[:, 0]
        grime = np.clip(near * patina.get("gain", 1.6) + wide * patina.get("spread", 0.35), 0, 1) * np.clip(met[:, 0] * 2.5, 0, 1)
        grime = (grime * patina.get("strength", 0.8))[:, None]
        rgh[:, 1] = np.clip(rgh[:, 1] + 0.3 * grime[:, 0], 0, 1)
    imgs["rough"].pixels.foreach_set(rgh.ravel().astype(np.float32))
    # crease shading: darken the colour where light can't reach, as clay photographs
    c = np.array(imgs["color"].pixels[:]).reshape(-1, 4); a = np.array(imgs["ao"].pixels[:]).reshape(-1, 4)[:, :1]
    dark = crease.get("strength", 0.55); c[:, :3] *= 1 - dark + dark * a
    if patina: c[:, :3] *= 1 - grime * (1 - np.array(patina["rgb"]))
    imgs["color"].pixels.foreach_set(c.ravel().astype(np.float32))
    # loose copies of the maps, for inspection (the GLB carries its own): git-ignored workspace by default
    repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    tex_dir = os.path.join(here, spec["texture_dir"]) if "texture_dir" in spec else \
        os.path.join(repo, "workspace", "karts", os.path.basename(here))
    os.makedirs(tex_dir, exist_ok=True)
    for k in ("color", "normal", "rough", "ao"):
        im = imgs[k]; im.filepath_raw = os.path.join(tex_dir, f"kart_{k}.png"); im.file_format = "PNG"; im.save()
    # the game material: baked colour and normal, nothing procedural
    km = bpy.data.materials.new("kart"); km.use_nodes = True; nt = km.node_tree
    bs = nt.nodes["Principled BSDF"]; bs.inputs["Roughness"].default_value = 0.78
    ci = nt.nodes.new("ShaderNodeTexImage"); ci.image = imgs["color"]
    ni = nt.nodes.new("ShaderNodeTexImage"); ni.image = imgs["normal"]; ni.image.colorspace_settings.name = "Non-Color"
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(ci.outputs["Color"], bs.inputs["Base Color"]); nt.links.new(ni.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"])
    # roughness from its own map, so tin shines a little and clay stays matte (glTF reads it from green)
    ri = nt.nodes.new("ShaderNodeTexImage"); ri.image = imgs["rough"]; ri.image.colorspace_settings.name = "Non-Color"
    sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(ri.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bs.inputs["Roughness"]); nt.links.new(sep.outputs["Blue"], bs.inputs["Metallic"])
    for o in lows:
        o.data.materials.clear(); o.data.materials.append(km)
        if "Col" in o.data.color_attributes: o.data.color_attributes.remove(o.data.color_attributes["Col"])
        for extra in ("rest", "lengthwise", "grain", "texels", "paint", "rolled", "strand"):
            if extra in o.data.attributes: o.data.attributes.remove(o.data.attributes[extra])
    for o in highs: bpy.data.objects.remove(o)
    meshes = lows
    tris = sum(len(f.vertices) - 2 for o in meshes for f in o.data.polygons)
    print(f"GAME MESH {tris} triangles: " + ", ".join(f"{o.name} {sum(len(f.vertices) - 2 for f in o.data.polygons)}" for o in meshes))
    return meshes
