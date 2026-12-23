"""Render each kart for the lobby's racer cards: three-quarters from the front, on a transparent ground.

blender -b --factory-startup --python tools/kart_cards.py [-- <name or path/to/kart.glb> ...]   (every kart unless named)
   ->   art/karts/<name>/card.png (480 × 320), imported into the game as "<Name> kart".
        A path draws card.png beside that file instead, for a kart still being built.
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
KARTS = ["hettie", "max", "puddles", "the-major", "mabel", "scraps", "marmalade", "duvet"]
WIDTH, HEIGHT = 480, 320
MARGIN = 16  # pixels left clear round a kart that has to be refitted

named = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []


def frame(points, centre, size, turn):
    """Where to aim, and how many metres wide the picture is.

    A kart is framed by its box, so that every card shows its kart alike. One with a part that would leave the picture
    (a tall sign, a long pole) is framed by what the camera sees of it instead, with a margin all round.
    """
    right, up = turn @ Vector((1, 0, 0)), turn @ Vector((0, 1, 0))
    across = [(p - centre) @ right for p in points]
    along = [(p - centre) @ up for p in points]
    width = size * 1.85
    height = width * HEIGHT / WIDTH
    if max(map(abs, across)) < width / 2 and max(map(abs, along)) < height / 2:
        return centre, width
    metre = min(
        (WIDTH - 2 * MARGIN) / (max(across) - min(across)),
        (HEIGHT - 2 * MARGIN) / (max(along) - min(along)),
    )
    aim = centre + right * (max(across) + min(across)) / 2 + up * (max(along) + min(along)) / 2
    return aim, WIDTH / metre


for name in named or KARTS:
    kart = Path(name).resolve() if name.endswith(".glb") else ROOT / "art" / "karts" / name / "kart.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(kart))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    lo = Vector((min(min((o.matrix_world @ Vector(c))[i] for c in o.bound_box) for o in meshes) for i in range(3)))
    hi = Vector((max(max((o.matrix_world @ Vector(c))[i] for c in o.bound_box) for o in meshes) for i in range(3)))
    centre = (lo + hi) / 2
    size = max((hi - lo).x, (hi - lo).y, (hi - lo).z)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items} else "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.2
    scene.world = world

    # The kart faces -Y in Blender (its nose is +Z in the game's turned axes): look from front-left, a little above.
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = "ORTHO"
    d = size * 4
    yaw = math.radians(-35)
    back = Vector((math.sin(yaw) * d, -math.cos(yaw) * d, d * 0.42))
    turn = (-back).to_track_quat("-Z", "Y")
    points = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    aim, cam.data.ortho_scale = frame(points, centre, size, turn)
    cam.location = aim + back
    cam.rotation_euler = turn.to_euler()

    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
    scene.collection.objects.link(sun)

    scene.render.filepath = str(kart.with_name("card.png"))
    bpy.ops.render.render(write_still=True)
    print("card", name)
