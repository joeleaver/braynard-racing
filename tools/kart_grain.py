"""Hand-carved wood grain for build_kart.py: a few long, soft, gently wandering cut lines on each board."""
import bpy


def carved(nt, colour, spacing=0.045, groove=0.7):
    """Add the grain to a node tree. Reads the "grain" attribute (kart_shapes.grain_coords): metres along the board,
    metres round its girth, and how far over a sawn end. Returns (colour socket, height socket); height is 0 in a cut,
    1 on the face. spacing is metres between lines; groove is how much of the colour is left at the bottom of a cut."""
    link = nt.links.new

    def add(kind, inputs=(), **props):
        n = nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for key, v in inputs:
            if isinstance(v, bpy.types.NodeSocket):
                link(v, n.inputs[key])
            else:
                n.inputs[key].default_value = v
        return n

    def math_(op, a, b=0.0, c=0.0):
        return add("ShaderNodeMath", [(0, a), (1, b), (2, c)], operation=op).outputs[0]

    def noise(x, y, z, detail=1.0):
        at = add("ShaderNodeCombineXYZ", [(0, x), (1, y), (2, z)]).outputs[0]
        return add("ShaderNodeTexNoise", [("Vector", at), ("Scale", 1.0), ("Detail", detail)]).outputs["Fac"]

    def smooth(value, lo, hi, to_lo=0.0, to_hi=1.0):
        return add("ShaderNodeMapRange", [("Value", value), ("From Min", lo), ("From Max", hi), ("To Min", to_lo),
                                          ("To Max", to_hi)], interpolation_type="SMOOTHSTEP").outputs[0]

    at = add("ShaderNodeSeparateXYZ", [(0, add("ShaderNodeAttribute", attribute_name="grain").outputs["Vector"])])
    u, girth, sawn = at.outputs
    # Lines are the contours of one height field over the board, so they never cross. The wander is gentle enough that
    # the field only ever climbs round the girth: a line can bend and crowd its neighbour, but not double back or close.
    wander = noise(math_("MULTIPLY", u, 3.2), math_("MULTIPLY", girth, 7.0), 0.0, 0.0)
    ripple = noise(math_("MULTIPLY", u, 11.0), math_("MULTIPLY", girth, 9.0), 7.3, 0.0)
    field = math_("MULTIPLY_ADD", wander, 2.2, math_("DIVIDE", girth, spacing))
    field = math_("MULTIPLY_ADD", ripple, 0.45, field)
    # A cut is a narrow band round each contour. Along its length it swells, thins, and here and there runs out to
    # nothing and starts again. It runs off a sawn end over the rounding, and leaves the flat end clean.
    off = math_("ABSOLUTE", math_("SUBTRACT", math_("FRACT", field), 0.5))
    line = math_("FLOOR", field)
    alive = noise(math_("MULTIPLY", u, 2.6), math_("MULTIPLY", line, 3.7), 0.0, 0.0)
    # (kept a few pixels of the atlas wide even where it is thinnest: a finer line bakes as stair steps)
    width = smooth(alive, 0.32, 0.6, 0.08, 0.12)
    depth = math_("MULTIPLY", smooth(alive, 0.32, 0.44), smooth(sawn, 0.5, 0.92, 1.0, 0.0))
    face = math_("SUBTRACT", 1.0, math_("MULTIPLY", depth, smooth(math_("DIVIDE", off, width), 0.0, 1.0, 1.0, 0.0)))
    # Between the cuts: broad soft bands of warmer and paler wood, along the board.
    band = smooth(noise(math_("MULTIPLY", u, 3.0), math_("MULTIPLY", field, 0.8), 0.0, 2.0), 0.3, 0.7, 0.93, 1.05)
    cut = smooth(face, 0.0, 1.0, groove, 1.0)
    shade = add("ShaderNodeCombineColor", [(0, math_("MULTIPLY", band, math_("POWER", cut, 0.75))),
                                           (1, math_("MULTIPLY", band, cut)), (2, math_("MULTIPLY", band, math_("POWER", cut, 1.2)))])
    mix = add("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
    mix.inputs["Factor"].default_value = 1
    link(colour, mix.inputs[6])
    link(shade.outputs[0], mix.inputs[7])
    return mix.outputs[2], face
