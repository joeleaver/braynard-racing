"""The finer surfaces for build_kart.py's materials: hand-carved wood (a few long, soft, gently wandering cut lines on each
board) and polished metal."""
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


# The tone "sky" gives a surface by how far up it faces (-1 straight down, 1 straight up).
SKY = [(-1.0, (0.26, 0.205, 0.17)), (-0.5, (0.38, 0.32, 0.285)), (-0.1, (0.6, 0.555, 0.53)), (0.3, (0.86, 0.845, 0.845)),
       (0.65, (1.0, 1.0, 1.0)), (1.0, (0.86, 0.86, 0.88))]


def polished(nt, colour, shader, brushed, sky, worn):
    """Polished metal: one even colour with fine streaks that follow the shape (brushed), a soft tone from where the
    surface faces (sky), and edges rubbed bright (worn), each 0-1. There is nothing broad and cloudy in it, which would
    read as marble. Returns (colour socket, height socket); makes the shader's roughness follow the streaks."""
    link = nt.links.new

    def math_(op, a, b, c=0.0):
        n = nt.nodes.new("ShaderNodeMath"); n.operation = op
        for k, v in enumerate((a, b, c)):
            if isinstance(v, bpy.types.NodeSocket): link(v, n.inputs[k])
            else: n.inputs[k].default_value = v
        return n.outputs[0]

    def attribute(name, out):
        n = nt.nodes.new("ShaderNodeAttribute"); n.attribute_name = name
        return n.outputs[out]

    def times(a, b):
        n = nt.nodes.new("ShaderNodeMix"); n.data_type = "RGBA"; n.blend_type = "MULTIPLY"
        n.inputs["Factor"].default_value = 1; link(a, n.inputs[6]); link(b, n.inputs[7])
        return n.outputs[2]

    rest, lengthwise = attribute("rest", "Vector"), attribute("lengthwise", "Fac")

    def streaks(fine, slow):
        """Noise drawn out into lines: round a turned part (tight along x), or along a tube (tight across it)."""
        scale = nt.nodes.new("ShaderNodeMix"); scale.data_type = "VECTOR"; link(lengthwise, scale.inputs["Factor"])
        scale.inputs[4].default_value = (fine, slow, slow); scale.inputs[5].default_value = (slow, fine, fine)
        at = nt.nodes.new("ShaderNodeVectorMath"); at.operation = "MULTIPLY"
        link(rest, at.inputs[0]); link(scale.outputs[1], at.inputs[1])
        n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 1; n.inputs["Detail"].default_value = 1
        link(at.outputs[0], n.inputs["Vector"])
        return n.outputs["Fac"]

    line = math_("MULTIPLY_ADD", streaks(420, 14), 0.6, math_("MULTIPLY", streaks(150, 7), 0.4))  # 0-1, middle 0.5
    level = math_("MULTIPLY_ADD", math_("SUBTRACT", line, 0.5), 0.9 * brushed, 0.98)
    grey = nt.nodes.new("ShaderNodeCombineColor")
    for k in range(3): link(level, grey.inputs[k])
    colour = times(colour, grey.outputs[0])
    if sky:
        facing = nt.nodes.new("ShaderNodeSeparateXYZ")
        link(nt.nodes.new("ShaderNodeNewGeometry").outputs["Normal"], facing.inputs[0])
        tone = nt.nodes.new("ShaderNodeValToRGB"); stops = tone.color_ramp.elements
        tone.color_ramp.interpolation = "EASE"
        for k, (z, rgb) in enumerate(SKY):  # a ramp starts with a stop at each end
            stop = stops[0] if k == 0 else stops[-1] if k == len(SKY) - 1 else stops.new((z + 1) / 2)
            stop.color = (*(1 - sky * (1 - c) for c in rgb), 1)
        link(math_("MULTIPLY_ADD", facing.outputs["Z"], 0.5, 0.5), tone.inputs[0])
        colour = times(colour, tone.outputs[0])
    rough = math_("MULTIPLY_ADD", line, -0.25 * brushed, shader.inputs["Roughness"].default_value + 0.125 * brushed)
    if worn:  # an edge is where the surface, rounded off by a few millimetres, would face another way
        soft = nt.nodes.new("ShaderNodeBevel"); soft.samples = 8; soft.inputs["Radius"].default_value = 0.004
        turn = nt.nodes.new("ShaderNodeVectorMath"); turn.operation = "DOT_PRODUCT"
        link(soft.outputs[0], turn.inputs[0]); link(nt.nodes.new("ShaderNodeNewGeometry").outputs["Normal"], turn.inputs[1])
        edge = nt.nodes.new("ShaderNodeMapRange"); edge.interpolation_type = "SMOOTHSTEP"
        for name, v in (("From Min", 0.99), ("From Max", 0.9), ("To Min", 0.0), ("To Max", worn)):
            edge.inputs[name].default_value = v
        link(turn.outputs["Value"], edge.inputs["Value"])
        bare = nt.nodes.new("ShaderNodeMix"); bare.data_type = "RGBA"; link(edge.outputs[0], bare.inputs["Factor"])
        link(colour, bare.inputs[6]); bare.inputs[7].default_value = (0.9, 0.9, 0.9, 1); colour = bare.outputs[2]
        rough = math_("MULTIPLY_ADD", edge.outputs[0], -0.08, rough)
    link(rough, shader.inputs["Roughness"])
    return colour, line


def strands(nt, colour, sand):
    """Twisted cord: soft strands lying round it, their crests a little paler and the grooves between them darker. Reads
    the "strand" attribute, which counts strands round and along a tube. Returns (colour socket, height socket)."""
    link = nt.links.new
    at = nt.nodes.new("ShaderNodeAttribute"); at.attribute_name = "strand"

    def math_(op, a, b, c=0.0):
        n = nt.nodes.new("ShaderNodeMath"); n.operation = op
        for k, v in enumerate((a, b, c)):
            if isinstance(v, bpy.types.NodeSocket): link(v, n.inputs[k])
            else: n.inputs[k].default_value = v
        return n.outputs[0]

    half = math_("MULTIPLY_ADD", math_("FRACT", at.outputs["Fac"], 0), 2, -1)  # -1 to 1 across a strand
    crest = math_("SQRT", math_("SUBTRACT", 1.02, math_("MULTIPLY", half, half)), 0)  # a round back
    tone = nt.nodes.new("ShaderNodeMapRange"); link(crest, tone.inputs["Value"])
    for name, v in (("From Min", 0.15), ("From Max", 1.0), ("To Min", 0.66), ("To Max", 1.1)): tone.inputs[name].default_value = v
    hue = nt.nodes.new("ShaderNodeVectorMath"); hue.operation = "SCALE"
    link(colour, hue.inputs[0]); link(tone.outputs[0], hue.inputs["Scale"])
    return hue.outputs[0], math_("MULTIPLY_ADD", sand, 0.12, crest)


def rubbed(nt, colour, much):
    """Clay or leather worn pale where it is handled: its rounded edges, most of all those that face up."""
    link = nt.links.new
    soft = nt.nodes.new("ShaderNodeBevel"); soft.samples = 12; soft.inputs["Radius"].default_value = 0.03
    face = nt.nodes.new("ShaderNodeNewGeometry")
    turn = nt.nodes.new("ShaderNodeVectorMath"); turn.operation = "DOT_PRODUCT"
    link(soft.outputs[0], turn.inputs[0]); link(face.outputs["Normal"], turn.inputs[1])
    edge = nt.nodes.new("ShaderNodeMapRange"); edge.interpolation_type = "SMOOTHSTEP"; link(turn.outputs["Value"], edge.inputs["Value"])
    up = nt.nodes.new("ShaderNodeSeparateXYZ"); link(face.outputs["Normal"], up.inputs[0])
    high = nt.nodes.new("ShaderNodeMapRange"); link(up.outputs["Z"], high.inputs["Value"])
    cloud = nt.nodes.new("ShaderNodeTexNoise"); cloud.inputs["Scale"].default_value = 26; cloud.inputs["Detail"].default_value = 4
    link(face.outputs["Position"], cloud.inputs["Vector"])
    patch = nt.nodes.new("ShaderNodeMapRange"); link(cloud.outputs["Fac"], patch.inputs["Value"])
    for n, (a, b, c, d) in ((edge, (0.998, 0.93, 0, much)), (high, (-0.6, 0.6, 0.25, 1)), (patch, (0.35, 0.6, 0.55, 1))):
        for name, v in zip(("From Min", "From Max", "To Min", "To Max"), (a, b, c, d)): n.inputs[name].default_value = v
    share = edge.outputs[0]
    for n in (high, patch):
        m = nt.nodes.new("ShaderNodeMath"); m.operation = "MULTIPLY"; link(share, m.inputs[0]); link(n.outputs[0], m.inputs[1]); share = m.outputs[0]
    pale = nt.nodes.new("ShaderNodeMix"); pale.data_type = "RGBA"; pale.blend_type = "SCREEN"
    link(share, pale.inputs["Factor"]); link(colour, pale.inputs[6]); pale.inputs[7].default_value = (0.42, 0.3, 0.2, 1)
    return pale.outputs[2]


def math_node(nt, op, a, b=0.0, c=0.0):
    n = nt.nodes.new("ShaderNodeMath"); n.operation = op
    for k, v in enumerate((a, b, c)):
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, n.inputs[k])
        else: n.inputs[k].default_value = v
    return n.outputs[0]


def stained(nt, colour, look):
    """The tone of hand-worked metal ("beaten"): cloudy patches with soft but certain edges, most of the cool ones where the
    surface looks up and most of the warm ones where it looks down. Returns (colour socket, 0-1 socket: cool where 1)."""
    link = nt.links.new; step = lambda *a: math_node(nt, *a)
    geo = nt.nodes.new("ShaderNodeNewGeometry"); up = nt.nodes.new("ShaderNodeSeparateXYZ"); link(geo.outputs["Normal"], up.inputs[0])

    def cloud(size, aside, detail):
        at = nt.nodes.new("ShaderNodeVectorMath"); at.operation = "ADD"; at.inputs[1].default_value = (aside, aside * 2, -aside)
        link(geo.outputs["Position"], at.inputs[0])
        n = nt.nodes.new("ShaderNodeTexNoise"); link(at.outputs[0], n.inputs["Vector"])
        for name, v in (("Scale", 1 / size), ("Detail", detail), ("Distortion", 0.7)): n.inputs[name].default_value = v
        return n.outputs["Fac"]

    def patch(value, lo, hi):
        n = nt.nodes.new("ShaderNodeMapRange"); n.interpolation_type = "SMOOTHSTEP"; link(value, n.inputs["Value"])
        for name, v in (("From Min", lo), ("From Max", hi)): n.inputs[name].default_value = v
        return n.outputs[0]

    lean = step("MULTIPLY", up.outputs["Z"], 0.13)
    cool = patch(step("ADD", cloud(look["patch"], 0.0, 2.5), lean), 0.50, 0.57)
    warm = patch(step("SUBTRACT", cloud(look["patch"] * 0.8, 3.1, 2.5), lean), 0.52, 0.60)
    for rgb, share in ((look["warm"], warm), (look["cool"], cool)):
        n = nt.nodes.new("ShaderNodeMix"); n.data_type = "RGBA"; link(step("MULTIPLY", share, look["tone"]), n.inputs["Factor"])
        link(colour, n.inputs[6]); n.inputs[7].default_value = (*rgb, 1); colour = n.outputs[2]
    return colour, step("MULTIPLY_ADD", step("SUBTRACT", cool, warm), 0.5, 0.5)


def pressed(nt, normal, look):
    """Broad, shallow hollows as if pressed by thumbs, side by side and uneven, laid under a surface's own fine normal:
    returns the normal socket to feed to that one's bump."""
    link = nt.links.new; geo = nt.nodes.new("ShaderNodeNewGeometry").outputs["Position"]
    drift = nt.nodes.new("ShaderNodeTexNoise"); drift.inputs["Scale"].default_value = 0.7 / look["size"]; link(geo, drift.inputs["Vector"])
    drift.inputs["Detail"].default_value = 1
    push = nt.nodes.new("ShaderNodeVectorMath"); push.operation = "SCALE"; push.inputs["Scale"].default_value = look["size"] * 0.9
    link(drift.outputs["Color"], push.inputs[0])
    at = nt.nodes.new("ShaderNodeVectorMath"); at.operation = "ADD"; link(geo, at.inputs[0]); link(push.outputs[0], at.inputs[1])
    cell = nt.nodes.new("ShaderNodeTexVoronoi"); cell.feature = "SMOOTH_F1"; link(at.outputs[0], cell.inputs["Vector"])
    cell.inputs["Scale"].default_value = 1 / look["size"]; cell.inputs["Smoothness"].default_value = 0.4
    hollow = math_node(nt, "MULTIPLY", cell.outputs["Distance"], cell.outputs["Distance"])  # a round-bottomed cup
    bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = 1; bump.inputs["Distance"].default_value = look["depth"] * 2
    link(hollow, bump.inputs["Height"])
    if normal: link(normal, bump.inputs["Normal"])
    return bump.outputs["Normal"]
