"""The spec build_kart.py is building: the command line, the parsed spec and the empty Blender scene.

Importing this reads the arguments after "--" (see build_kart.py), seeds the random numbers and empties Blender,
so it comes before anything that makes data in the file.
"""
import json
import os
import random
import sys

import bpy

import kart_shapes


argv = sys.argv[sys.argv.index("--") + 1:]
spec_path = os.path.abspath(argv[0])
spec = json.load(open(spec_path))
spec = kart_shapes.resolve_anchors(spec, spec.get("anchors", {}))
here = os.path.dirname(spec_path)
render = argv[argv.index("--render") + 1] if "--render" in argv else None
fast = "--fast" in argv
random.seed(spec.get("seed", 1))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
LUMPS = spec.get("lumps", 0.0025)


def lin(c):  # sRGB -> linear
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def colour(name):
    c = spec["colours"][name]
    return (c, "clay") if isinstance(c, list) else (c["rgb"], c.get("kind", "clay"))
