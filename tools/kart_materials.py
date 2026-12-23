"""The procedural materials build_kart.py bakes from: one per kind of surface (clay, wood, metal, rust ...)."""
import bpy

import kart_grain
from kart_spec import fast, lin, spec


def node(nt, kind, **kw):
    n = nt.nodes.new(kind)
    for k, v in kw.items(): setattr(n, k, v)
    return n


def ramp(nt, src, stops):
    r = node(nt, "ShaderNodeValToRGB"); el = r.color_ramp.elements
    el[0].position, el[0].color = stops[0][0], (*[stops[0][1]] * 3, 1)
    el[1].position, el[1].color = stops[-1][0], (*[stops[-1][1]] * 3, 1)
    for pos, v in stops[1:-1]:
        e = el.new(pos); e.color = (v, v, v, 1)
    nt.links.new(src, r.inputs[0])
    return r.outputs[0]


def make_material(kind, dirt=0.0, dirt_rgb=None, rust=0.0, rough=None, spangle=0.0, brushed=0.0, sky=0.0, worn=0.0, rubbed=0.0, beaten=None):
    """A procedural material for baking: the part's tint (vertex colour Col) shaded with grain for its kind."""
    m = bpy.data.materials.new(kind); m.use_nodes = True
    nt = m.node_tree; L = nt.links.new
    b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough if rough is not None else \
        {"metal": 0.4, "rubber": 0.85, "rust": 0.88, "wood": 0.7, "carved": 0.7}.get(kind, 0.75)
    col = node(nt, "ShaderNodeVertexColor", layer_name="Col").outputs["Color"]
    geo = node(nt, "ShaderNodeNewGeometry").outputs["Position"]
    # every kind: a slow mottle in colour and a fine sandy grain in the surface, like soft modelling clay
    mot = node(nt, "ShaderNodeTexNoise"); mot.inputs["Scale"].default_value = 7; mot.inputs["Detail"].default_value = 3
    L(geo, mot.inputs["Vector"])
    mot_k = ramp(nt, mot.outputs["Fac"], [(0.3, 0.9), (0.7, 1.07)])
    sand = node(nt, "ShaderNodeTexNoise"); sand.inputs["Scale"].default_value = 170
    sand.inputs["Detail"].default_value = 3; L(geo, sand.inputs["Vector"])
    height = sand.outputs["Fac"]; strength = 0.32
    tint = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); tint.inputs["Factor"].default_value = 1
    L(col, tint.inputs[6]); L(mot_k, tint.inputs[7]); out = tint.outputs[2]
    grit = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); grit.inputs["Factor"].default_value = 1
    L(out, grit.inputs[6]); L(ramp(nt, sand.outputs["Fac"], [(0.35, 0.9), (0.65, 1.06)]), grit.inputs[7])
    out = grit.outputs[2]  # the sandy grain shows a little in the colour too, as on a clay model
    if spangle:  # zinc crystals: patches a few centimetres across, each a slightly different grey, melting together
        warp = node(nt, "ShaderNodeTexNoise"); warp.inputs["Scale"].default_value = 14; warp.inputs["Detail"].default_value = 2
        L(geo, warp.inputs["Vector"])
        push = node(nt, "ShaderNodeVectorMath", operation="SCALE"); push.inputs["Scale"].default_value = 0.03
        L(warp.outputs["Color"], push.inputs[0])
        at = node(nt, "ShaderNodeVectorMath", operation="ADD"); L(geo, at.inputs[0]); L(push.outputs[0], at.inputs[1])
        for scale, k in ((19, 1.0), (43, 0.5)):
            cell = node(nt, "ShaderNodeTexVoronoi", feature="SMOOTH_F1"); cell.inputs["Scale"].default_value = scale
            cell.inputs["Smoothness"].default_value = 0.35; L(at.outputs[0], cell.inputs["Vector"])
            one = node(nt, "ShaderNodeSeparateColor"); L(cell.outputs["Color"], one.inputs["Color"])
            tone = ramp(nt, one.outputs["Red"], [(0.1, 1 - 0.2 * k * spangle), (0.9, 1 + 0.12 * k * spangle)])
            mm = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); mm.inputs["Factor"].default_value = 1
            L(out, mm.inputs[6]); L(tone, mm.inputs[7]); out = mm.outputs[2]
    beaten = dict(beaten) if beaten else None
    if beaten:
        col, cool = kart_grain.stained(nt, col, {**beaten, "cool": lin(beaten["cool"]), "warm": lin(beaten["warm"])})
        L(col, tint.inputs[6])
    if brushed or sky or worn:  # polished metal has none of the clay's mottle
        out, height = kart_grain.polished(nt, col, b, brushed, sky, worn); strength = 0.06 * brushed
    if kind == "wood":
        rest = node(nt, "ShaderNodeAttribute", attribute_name="rest").outputs["Vector"]
        sq = node(nt, "ShaderNodeVectorMath", operation="MULTIPLY"); sq.inputs[1].default_value = (0.12, 1, 1)
        L(rest, sq.inputs[0])
        wave = node(nt, "ShaderNodeTexWave", wave_type="BANDS", bands_direction="Y")
        wave.inputs["Scale"].default_value = 4.5; wave.inputs["Distortion"].default_value = 3
        wave.inputs["Detail"].default_value = 2; wave.inputs["Detail Scale"].default_value = 1.5
        L(sq.outputs[0], wave.inputs["Vector"])
        groove = ramp(nt, wave.outputs["Fac"], [(0.0, 0.0), (0.07, 0.0), (0.16, 1.0), (1.0, 1.0)])  # dark cut lines
        streak = node(nt, "ShaderNodeTexNoise"); streak.inputs["Scale"].default_value = 3
        streak.inputs["Detail"].default_value = 4
        st = node(nt, "ShaderNodeVectorMath", operation="MULTIPLY"); st.inputs[1].default_value = (4, 90, 90)
        L(rest, st.inputs[0]); L(st.outputs[0], streak.inputs["Vector"])
        streak_k = ramp(nt, streak.outputs["Fac"], [(0.35, 0.86), (0.65, 1.06)])
        gk = ramp(nt, groove, [(0.0, 0.55), (1.0, 1.0)])
        for k in (streak_k, gk):
            mm = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); mm.inputs["Factor"].default_value = 1
            L(out, mm.inputs[6]); L(k, mm.inputs[7]); out = mm.outputs[2]
        h = node(nt, "ShaderNodeMath", operation="MULTIPLY_ADD"); h.inputs[1].default_value = 0.15
        L(sand.outputs["Fac"], h.inputs[0]); L(groove, h.inputs[2]); height = h.outputs[0]; strength = 0.45
    if kind == "carved":
        out, face = kart_grain.carved(nt, out, spec.get("grain_spacing", 0.045), spec.get("grain_shade", 0.7))
        h = node(nt, "ShaderNodeMath", operation="MULTIPLY_ADD"); h.inputs[1].default_value = 0.07
        L(sand.outputs["Fac"], h.inputs[0]); height = h.outputs[0]; strength = 0.9
        deep = node(nt, "ShaderNodeMath", operation="MULTIPLY"); deep.inputs[1].default_value = 1.0  # cuts 2 mm deep
        L(face, deep.inputs[0]); L(deep.outputs[0], h.inputs[2])
    if kind == "rubber":
        strength = 0.25
    if kind == "rope":
        out, height = kart_grain.strands(nt, out, sand.outputs["Fac"]); strength = 0.75
    if rubbed: out = kart_grain.rubbed(nt, out, rubbed)
    if kind == "clinker":  # overlapping planks: a dark lap line and a lip at each strake edge, faint grain
        rest = node(nt, "ShaderNodeAttribute", attribute_name="rest").outputs["Vector"]
        sxyz = node(nt, "ShaderNodeSeparateXYZ"); L(rest, sxyz.inputs[0])
        fr = node(nt, "ShaderNodeMath", operation="FRACT"); L(sxyz.outputs["Y"], fr.inputs[0])
        lap = ramp(nt, fr.outputs[0], [(0.0, 0.3), (0.08, 0.55), (0.17, 1.0), (0.85, 1.0), (1.0, 1.08)])
        streak = node(nt, "ShaderNodeTexNoise"); streak.inputs["Scale"].default_value = 2.5; streak.inputs["Detail"].default_value = 5
        st = node(nt, "ShaderNodeCombineXYZ"); L(sxyz.outputs["X"], st.inputs["X"])
        sy = node(nt, "ShaderNodeMath", operation="MULTIPLY"); sy.inputs[1].default_value = 6
        L(sxyz.outputs["Y"], sy.inputs[0]); L(sy.outputs[0], st.inputs["Y"])
        L(st.outputs[0], streak.inputs["Vector"])
        streak_k = ramp(nt, streak.outputs["Fac"], [(0.35, 0.9), (0.65, 1.07)])
        for k_ in (lap, streak_k):
            mm = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); mm.inputs["Factor"].default_value = 1
            L(out, mm.inputs[6]); L(k_, mm.inputs[7]); out = mm.outputs[2]
        lip = ramp(nt, fr.outputs[0], [(0.0, 0.0), (0.05, 0.0), (0.12, 1.0), (1.0, 0.75)])
        h = node(nt, "ShaderNodeMath", operation="MULTIPLY_ADD"); h.inputs[1].default_value = 0.15
        L(sand.outputs["Fac"], h.inputs[0]); L(lip, h.inputs[2]); height = h.outputs[0]; strength = 0.5
    if rough is not None and rough < 0.35:
        strength = 0.03  # polished: only a faint grain
    if kind == "rust":
        pat = node(nt, "ShaderNodeTexNoise"); pat.inputs["Scale"].default_value = 5.5
        pat.inputs["Detail"].default_value = 9; pat.inputs["Roughness"].default_value = 0.62
        L(geo, pat.inputs["Vector"])
        rr = node(nt, "ShaderNodeValToRGB"); el = rr.color_ramp.elements
        stops = spec.get("rust_stops", [(0.0, (0.17, 0.13, 0.11)), (0.36, (0.33, 0.2, 0.13)), (0.47, (0.6, 0.3, 0.12)),
                                         (0.56, (0.44, 0.26, 0.15)), (0.66, (0.36, 0.34, 0.33)), (1.0, (0.2, 0.16, 0.14))])
        el[0].position, el[0].color = stops[0][0], (*lin(stops[0][1]), 1)
        el[1].position, el[1].color = stops[-1][0], (*lin(stops[-1][1]), 1)
        for pos, cc in stops[1:-1]:
            el.new(pos).color = (*lin(cc), 1)
        L(pat.outputs["Fac"], rr.inputs[0])
        fine = node(nt, "ShaderNodeTexNoise"); fine.inputs["Scale"].default_value = 30; fine.inputs["Detail"].default_value = 6
        L(geo, fine.inputs["Vector"])
        fine_k = ramp(nt, fine.outputs["Fac"], [(0.3, 0.72), (0.5, 1.0), (0.7, 1.22)])
        mm = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); mm.inputs["Factor"].default_value = 1
        L(rr.outputs[0], mm.inputs[6]); L(fine_k, mm.inputs[7]); out = mm.outputs[2]
        pit = node(nt, "ShaderNodeTexNoise"); pit.inputs["Scale"].default_value = 90; pit.inputs["Detail"].default_value = 4
        L(geo, pit.inputs["Vector"])
        h = node(nt, "ShaderNodeMath", operation="MULTIPLY_ADD"); h.inputs[1].default_value = 0.6
        L(pit.outputs["Fac"], h.inputs[0]); L(sand.outputs["Fac"], h.inputs[2]); height = h.outputs[0]; strength = 0.6
    if rust:  # rust eating into metal: ragged patches, crusty and pitted, dull where it has taken hold
        big = node(nt, "ShaderNodeTexNoise"); big.inputs["Scale"].default_value = 3.2
        big.inputs["Detail"].default_value = 12; big.inputs["Roughness"].default_value = 0.72
        big.inputs["Distortion"].default_value = 0.6; L(geo, big.inputs["Vector"])
        lo = 0.6 - 0.25 * rust
        mask = ramp(nt, big.outputs["Fac"], [(lo, 0.0), (lo + 0.05, 1.0)])
        mnode = node(nt, "ShaderNodeMath", operation="MULTIPLY"); mnode.name = "rustmask"
        mnode.inputs[1].default_value = 1.0; L(mask, mnode.inputs[0]); mask = mnode.outputs[0]
        tone = node(nt, "ShaderNodeTexNoise"); tone.inputs["Scale"].default_value = 16; tone.inputs["Detail"].default_value = 8
        L(geo, tone.inputs["Vector"])
        rc = node(nt, "ShaderNodeValToRGB"); el = rc.color_ramp.elements
        stops = [(0.0, (0.2, 0.11, 0.07)), (0.38, (0.36, 0.17, 0.08)), (0.5, (0.62, 0.3, 0.1)), (0.6, (0.5, 0.25, 0.1)),
                 (1.0, (0.24, 0.13, 0.08))]
        el[0].position, el[0].color = stops[0][0], (*lin(stops[0][1]), 1)
        el[1].position, el[1].color = stops[-1][0], (*lin(stops[-1][1]), 1)
        for pos, cc in stops[1:-1]: el.new(pos).color = (*lin(cc), 1)
        L(tone.outputs["Fac"], rc.inputs[0])
        mx = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MIX")
        L(mask, mx.inputs["Factor"]); L(out, mx.inputs[6]); L(rc.outputs[0], mx.inputs[7]); out = mx.outputs[2]
        crust = node(nt, "ShaderNodeTexNoise"); crust.inputs["Scale"].default_value = 110; crust.inputs["Detail"].default_value = 5
        L(geo, crust.inputs["Vector"])
        cm = node(nt, "ShaderNodeMath", operation="MULTIPLY_ADD"); L(crust.outputs["Fac"], cm.inputs[0])
        cm.inputs[1].default_value = 0.9; cm.inputs[2].default_value = 0.35
        cmm = node(nt, "ShaderNodeMath", operation="MULTIPLY"); L(cm.outputs[0], cmm.inputs[0]); L(mask, cmm.inputs[1])
        hh = node(nt, "ShaderNodeMath", operation="ADD"); L(height, hh.inputs[0]); L(cmm.outputs[0], hh.inputs[1])
        height = hh.outputs[0]; strength = max(strength, 0.5)
        rg = node(nt, "ShaderNodeMath", operation="MULTIPLY_ADD"); L(mask, rg.inputs[0])
        base_r = b.inputs["Roughness"].default_value; rg.inputs[1].default_value = 0.92 - base_r
        rg.inputs[2].default_value = base_r; L(rg.outputs[0], b.inputs["Roughness"])
    if beaten:  # duller where it is warm, shinier where it is cool
        r = b.inputs["Roughness"]; was = r.links[0].from_socket if r.links else r.default_value
        L(kart_grain.math_node(nt, "MULTIPLY_ADD", kart_grain.math_node(nt, "SUBTRACT", 0.5, cool), beaten["shine"], was), r)
    if dirt:  # dried mud and dust in patches, more of it the higher dirt is (0-1)
        mud = node(nt, "ShaderNodeTexNoise"); mud.inputs["Scale"].default_value = 4.5 if dirt_rgb else 9
        mud.inputs["Detail"].default_value = 7; mud.inputs["Roughness"].default_value = 0.7; L(geo, mud.inputs["Vector"])
        lo = 0.62 - 0.3 * dirt
        if dirt_rgb:
            # scraps of label or paint: blocky cells (some kept, some torn away), with ragged edges from noise
            warp = node(nt, "ShaderNodeVectorMath", operation="ADD"); L(geo, warp.inputs[0])
            wsc = node(nt, "ShaderNodeVectorMath", operation="SCALE"); wsc.inputs["Scale"].default_value = 0.035
            L(mud.outputs["Color"], wsc.inputs[0]); L(wsc.outputs[0], warp.inputs[1])
            vor = node(nt, "ShaderNodeTexVoronoi", distance="CHEBYCHEV"); vor.inputs["Scale"].default_value = 7
            L(warp.outputs[0], vor.inputs["Vector"])
            sep = node(nt, "ShaderNodeSeparateColor"); L(vor.outputs["Color"], sep.inputs["Color"])
            keep = 1 - 0.75 * dirt
            mask = ramp(nt, sep.outputs["Red"], [(keep, 0.0), (keep + 0.005, 1.0)])
        else:
            mask = ramp(nt, mud.outputs["Fac"], [(lo, 0.0), (lo + 0.12, 0.9), (1.0, 1.0)])
        mm = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MIX")
        L(mask, mm.inputs["Factor"]); L(out, mm.inputs[6])
        mudc = lin(dirt_rgb or spec.get("mud", [0.4, 0.31, 0.22])); mm.inputs[7].default_value = (*mudc, 1)
        gr = node(nt, "ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); gr.inputs["Factor"].default_value = 1
        L(mm.outputs[2], gr.inputs[6]); L(ramp(nt, sand.outputs["Fac"], [(0.3, 0.85), (0.7, 1.1)]), gr.inputs[7])
        out = gr.outputs[2]
    L(out, b.inputs["Base Color"])
    bump = node(nt, "ShaderNodeBump"); bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.002
    L(height, bump.inputs["Height"]); L(bump.outputs["Normal"], b.inputs["Normal"])
    if beaten and beaten["depth"]: L(kart_grain.pressed(nt, None, beaten), bump.inputs["Normal"])
    return m


def metal_share(kind, rough, metallic):
    """How much of a mirror a colour is: its own "metallic", or by its kind; polished metal is fully metal."""
    if metallic is not None: return metallic
    return (1.0 if rough is not None and rough < 0.3 else 0.85) if kind == "metal" else 0.0


MATS = {}
def material(kind, dirt=0.0, dirt_rgb=None, rust=0.0, rough=None, metallic=None, spangle=0.0, brushed=0.0, sky=0.0, worn=0.0, rubbed=0.0, beaten=None, art=None):
    """The material for a colour, made once. art: marks drawn on one part (kart_marks), which then has a material of its own."""
    key = (kind, dirt, tuple(dirt_rgb) if dirt_rgb else None, rust, rough, metallic, spangle, brushed, sky, worn, rubbed, beaten, art["images"][0].name if art else None)
    if key not in MATS:
        MATS[key] = m = make_material(kind, dirt, dirt_rgb, rust, rough, spangle, brushed, sky, worn, rubbed, beaten)
        if fast and kind == "metal":  # nothing is baked: show it as it will ship (a bake needs it unmetallic, or it is black)
            m.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = metal_share(kind, rough, metallic)
        if art:
            import kart_marks  # it needs this module first
            kart_marks.over_material(m, art)
    return MATS[key]
