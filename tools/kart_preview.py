"""build_kart.py's --render pictures: the kart on a grey floor under a sun, from seven angles (EEVEE)."""
import math

import bpy
from mathutils import Vector

from kart_spec import scene, spec


def render_views(render):
    sc = scene; sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = 700
    wd = bpy.data.worlds.new("w"); wd.use_nodes = True
    # a bright sky over a darker ground, so metal has something to reflect (previews only)
    wn = wd.node_tree; bg = wn.nodes["Background"]; bg.inputs[1].default_value = 1.0
    tc = wn.nodes.new("ShaderNodeTexCoord"); sx = wn.nodes.new("ShaderNodeSeparateXYZ")
    wn.links.new(tc.outputs["Generated"], sx.inputs[0])
    sky = wn.nodes.new("ShaderNodeValToRGB"); el = sky.color_ramp.elements
    el[0].position, el[0].color = 0.45, (0.42, 0.41, 0.4, 1); el[1].position, el[1].color = 0.62, (1.0, 1.0, 1.0, 1)
    el.new(0.5).color = (0.08, 0.08, 0.08, 1)  # a dark horizon band: what makes chrome read as chrome
    el.new(0.53).color = (0.75, 0.75, 0.77, 1)
    wn.links.new(sx.outputs["Z"], sky.inputs[0]); wn.links.new(sky.outputs[0], bg.inputs[0]); sc.world = wd
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 3.2
    sun.data.angle = math.radians(15); sc.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=20); fl = bpy.context.active_object
    fm = bpy.data.materials.new("floor"); fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.75, 0.75, 0.75, 1); fl.data.materials.append(fm)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.data.lens = 85
    sc.collection.objects.link(cam); sc.camera = cam
    ctr = Vector((0, 0, 0.33))
    for n, a, el in (("q", spec.get("view", 140), 14), ("side", 270, 3), ("left", 90, 3), ("front", 180, 5), ("rear", 0, 5), ("back", 40, 22), ("top", 180, 75)):
        r = math.radians(a); e = math.radians(el); d = 5.2
        cam.location = ctr + Vector((d * math.sin(r) * math.cos(e), d * math.cos(r) * math.cos(e), d * math.sin(e)))
        cam.rotation_euler = (math.radians(90) - e, 0, math.radians(180) - r)
        sun.rotation_euler = (math.radians(50), 0, math.radians(200) - r)
        sc.render.filepath = f"{render}_{n}.png"; bpy.ops.render.render(write_still=True)
