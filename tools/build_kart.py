"""Build a game kart from modelled parts, in the claymation look, with baked textures.

blender -b --factory-startup --python tools/build_kart.py -- <spec.json> [--render <prefix>] [--fast]
        [--save <file.blend>]

Generated meshes make good shape guides but poor game meshes (baked paint, fused wheels, triangle soup), so
karts are modelled from parts instead. Units are metres; the kart faces -Y, +X is its left, Z is up, and the
ground is z = 0. --fast skips the texture bake (for checking shapes and clashes).
--save writes the built scene to a .blend, to look at from other cameras, and prints the triangles in every part.

Spec (paths relative to the spec file):
  anchors   {name: [x, y, z]}: points that parts share. Write "@name", or ["@name", dx, dy, dz] for a point off it,
            in place of any [x, y, z] below; moving the anchor moves everything hung on it.
  colours   {name: {"rgb": [r, g, b] sRGB 0-1, "kind": "clay" | "wood" | "carved" | "rubber" | "metal" | "rust" | "clinker" | "rope"}}
            rope is clay with the soft strands of a twisted cord, for a tube with "strands"
            "rubbed": 0-1 wears clay or leather pale along its rounded edges, most where they face up
            clinker draws overlapping-plank lap lines on a hull
            carved is wood with a few long, soft, hand-cut grain lines (for crisp boxes; the spec's "grain_spacing" in metres,
            and "grain_shade", how much of the colour is left in a cut, 0-1)
            "roughness": overrides the kind's roughness (0.2 is polished chrome)
            "metallic": 0-1 overrides how much of a mirror a metal is (0.85, or 1 when polished). A mirror takes its
            brightness from what is around it and goes black under a dull sky; painted, zinc or worn metal wants 0.3-0.5
            "spangle": 0-1 draws the soft frost-flower crystals of galvanised steel, pale and close in tone
            "brushed": 0-1 swaps the clay mottle for polished metal's fine streaks, which follow the shape: round a turned
            part, along a tube with "sides" or a strap
            "sky": 0-1 bakes in a soft tone from where a surface faces: bright toward the sky, dark and warm toward the
            ground, so metal reads as shiny where there is little to reflect. Not for anything that spins or turns over
            "worn": 0-1 rubs the edges bright and bare
            "beaten": {"size", "depth", "patch", "tone", "cool", "warm", "shine"} makes metal look worked and handled: broad
            shallow hollows about size metres across (0.055) and depth deep (0.003) in the normal map, the outline unchanged, and
            patches about patch metres across (0.09) of a cool rgb, most where it faces up, and a warm rgb, most where it faces
            down, mixed in by tone (0-1, default 0.7); shine (0.15) is how much duller warm is than cool. {"tone": 0.6} is
            enough to turn it on. Use it in place of "brushed", not for anything that spins
            "rust": 0-1 lets rust eat into the surface in ragged, crusty, dull patches (for tin and steel)
            "dirt": 0-1 adds patches of dried mud and dust (mud: [r, g, b] sets their colour for the whole kart;
            "dirt_rgb" on a colour sets it for that colour alone, e.g. scraps of red label on a tin)
            rust ignores rgb and paints patchy orange, brown and iron grey (rust_stops overrides the patches)
  parts     list of parts, each {"type": ..., "colour": ..., "id": label} plus:
    wheel   pos [x, y, z] hub centre, radius, width, hub (colour), name (wheel_FL/FR/RL/RR/F/R), lugs (count of
            chevron tread lugs; 0 gives a smooth balloon tyre with a groove round the middle)
            Each wheel is its own object with its origin at the hub, so the game spins it about X.
            "steer": false keeps a front wheel from steering, for a wheel held fixed in a fork (a wheelbarrow);
            "steer_limit" (default 25) is how far a front wheel steers; "tilt" (degrees) lets a wheel lean into
            turns about the kart's forward axis. Every moving part is checked at the ends of its travel.
            "tread": "smooth" (a fat slick), "ribbed" (two grooves) or "tractor" (chevron bars wrapped over the
            shoulders: lugs, lug_height, lug_width, lug_sweep) gives a crisp wheel at shipping detail, its hub dished
            and bossed on both sides, so an axle can end in the boss (hub_size: the hub's share of the tyre's radius,
            default 0.54). With "cap": a colour, such a hub has a flat rolled lip, a step down to a recessed ring and a
            raised middle on the outside, with a low domed cap in that colour. "segments" round it: default 44.
            "shoulder": n draws each half of a "smooth" tyre's section with n points, set where it turns, so that a big
            tyre's outline has no corners from behind (default: its own 6 points). "trim": true leaves out the faces nobody
            can see: under the cap, and the end of the inner boss, so an axle at least 0.2 of the hub's radius must end there;
            with a cap it needs at least 20 segments
            "stub" and "style" (below) are for the plain wheels only, and refused here
            "dish": how many times deeper than usual the dish of a hub with a cap is, "cap_top": how far below the tyre's side the
            cap ends, in hub radii (default 0.06; less than 0 stands out of it)
            "hub_paint": marks on such a hub's outside, as "paint" (below), "at" [degrees round, metres from the axle].
            Like "paint", it keeps the whole wheel, tyre and all, out of the decimation
            "inner_texels": the share of the wheel's texture detail its inner side gets (with "uv_rolled")
            "outset": metres its middle sits outward of pos, to widen a wheel away from the body
    tube    points [[x, y, z], ...], radius; "smooth": true bends through the points instead of jointing at them,
            "bend": radius rounds each corner to that radius, like a bent pipe; "ends": "flat" leaves off the
            rounded ends where both are buried in other parts; "lumps": 0 (also on turned) keeps it a true circle
            "sides": n models it at shipping detail instead: n sides round it, every section a true circle, each bend
            (or each point, if "smooth") in "steps" pieces (default 6; 0 leaves the corners sharp). With "closed" and "bend"
            that makes one bent loop, like a chassis. It takes "smooth" or "bend", not both
            "strands": n twists it like cord, n strands making a whole turn in "lay" metres (default 0.05): in the baked maps
            only, and with a colour of kind "rope". It needs "sides". In a "closed" loop "lay" gives way a little, so the twist meets itself
            "open_end": true leaves the last end for a pipe_end to finish; with "sides" there is no cap there at all
    seat    stations [[y, z, half-width, thickness], ...] from the cushion's front edge to the top of the back,
            measured from centre, dish, corner and top_corner ([across, along]: its corners at the front and the top);
            a fifth number in a station curves the sides toward the sitter by that much: one smooth swept bucket seat
            "openings": [{"at": [y, z] (the nearest place along the stations), "size": [width, height]}, ...] makes slots
            right through it with rolled rims, for a tail or a harness; leave about 7 cm between two. Each may have x (off the middle line), corner
            (rounding, more than 0; default the most there is), rim (radius of the roll), lip ([front, back]: how far the
            rim stands proud, less than rim), recess ([depth, reach]: hollows the back round the slot, so a short tail gets
            out; reach is measured from the slot's wall and must clear the rim's foot), drop (how much lower the slot
            comes out at the back) and steps (whole pieces in each rounded corner). One that cannot be built stops the build
    steering  centre, tilt, radius, thickness, spokes [degrees, ...], spoke_width, boss, segments: a whole steering
            wheel; its pivot and axis are its own centre and facing unless given
    box     centre, size [x, y, z], bevel (rounding in metres), tilt [rx, ry, rz] degrees (optional)
            "crisp": true keeps its edges exact at a low triangle count; "loops" cuts it across so it can bow a
            little; "vary" is its tint spread
    planks  centre, size, count, axis ("z" stacks planks upward; "x"/"y" lays them side by side), gap, bevel,
            jitter (small random tilt per plank, degrees), vary (tint spread, default 0.08)
    torus   centre, radius, thickness, tilt [rx, ry, rz] degrees
    disc    centre, radius, depth, tilt (a rounded cylinder along X before the tilt)
    ball    centre, radius, scale [x, y, z] (optional)
    tub     rings [[z, half-length, half-width, centre y], ...] from the bottom up, power (outline squareness,
            default 2.6), thickness (wall, default 0.03), offset_x: a hollow open-topped shell such as a bathtub
    pipe_end  centre (the tube's end), radius (the tube's), lean (degrees about X), flare, wall, depth: the open
            mouth of an exhaust; give its tube "open_end": true
    can     centre, axis, length, radius, ridges, ridge_depth (fraction of radius), open (the +axis end is open
            and hollow, depth as a fraction of length): a tin can with beaded rims and dished lids
    hull    tables y, beam, keel, sheer as [[s, value], ...] from stern (s 0) to bow (s 1), strakes, lap,
            bilge, thickness: a clinker-built boat hull with a transom stern and a pointed bow
    slab    centre, axis, size [length, width, thickness], roll: a flat rounded slab, e.g. an oar blade
    leaf    base, along (the way it sets off), up, length, width, droop (degrees bent over by its tip), fold, outline
            "leaf" | "blade" (grass) | "petal". With "path" [[x, y, z], ...] in place of base, along and length it is a limp
            strand lying along those points, such as seaweed: side (the way its width runs), width, ruffle (degrees its
            edges rock), fold, steps (default 14); bloom  centre, axis, rings [{count, inner, length, width, rise,
            droop, lift}, ...]: a flower head. Both are crisp, thin and closed; give them "keep": true
    turned  centre, axis, profile [[t, r], ...] (t along the axis): a lathe-turned shape such as a churn or bell
            "segments" round it (default 40). "crisp": true ships it as drawn, unsmoothed, its flat faces flat.
            "cut": {band, depth, colour, holes [{angle, at (0-1 across the band), radius, length, steps}, ...]} sinks round
            holes, or slots if length is given, into the strip between profile points band and band + 1 (crisp too), into
            the part whichever way the profile runs, a bore's wall included: the vents of a flywheel cover, a muffler's outlets
    strap   points, side [x, y, z] (the way its width runs), width, thickness, bevel, bend, steps: a flat bar bent along points
    fins    centre, tilt, stacks [[z of the lowest fin, count, pitch, half-width x, half-width y], ...] from the bottom up,
            inset (how deep the gaps go), tip (the share of the pitch a fin fills), corner, corner_steps (0: square
            corners): a finned engine block in one skin
    coil    centre, axis, radius, turns, pitch, wire, messy (0-1): wire wound round something
    plate   points [[x, y], ...] (a convex outline in its own plane), thickness, centre, tilt (its face is local
            +Z), corner (rounding); layers [{points, colour, raise}], marks [{points | ball, radius, colour}] and
            bites [[x, y, r]] for a sign's face, artwork and teeth marks
            "drawn": true takes points as the finished outline, notches and all, and rolls its edges over by "rounding" in
            "steps" (at least 1; for square edges "rounding": 0): crisp, at shipping detail. Its picture then comes from "paint", not layers and marks
  tube      "closed": true makes a loop (a rolled rim round a tub)
  wheel     "style": "drum" gives a tall drum tyre with soft shoulders instead of a balloon
            "stub": length of a short axle reaching inward from the hub, part of the wheel (it steers with it)
            "cap": a colour gives a plain disc hub with a separate centre cap in that colour
  Parts that share a "fuse" label are melted into one soft piece (voxel remesh and smoothing), the way a clay
  seat is one lump rather than glued blocks.
  Every part must also connect to the rest of the kart: anything joined to nothing (an axle stopping short of
  its wheel) is reported as FLOATING.
  Parts may list "touches": ids they are meant to meet. Every other overlap between parts is reported as a CLASH,
  so a steering column through a board shows up before anyone sees a render.
  A part may be laid on another's surface with "drape": the id (or fuse label) of what it lies on, "drape_axis"
  the way it faces (default its own axis or tilt, or through its thickness if it is a box, planks or slab, out
  from the side it was placed on; tubes, balls and the like have no face, so they need it) and
  "drape_centre" (default its centre): heights are then measured from that surface, so a number follows the
  cowl's curve. "flatten" scales the heights (0.25 makes a tube a low ridge).
  "land": id slides a part back along its own facing from its centre until it stands on that part, "sink" metres deep:
  a collar centred on the steering wheel's anchor stays in line with the column and on the surface behind it,
  wherever the wheel goes. The facing is the one "drape" uses (a part with no front goes to the nearer side);
  "land_axis" gives another, and tubes, balls and the like need it. With "drape" too, which must name the same part,
  it lands first and is then bent to the surface there: heights are measured from where it landed, and "sink" still counts (scaled by "flatten" too).
  "keep": true ships a part exactly as modelled, outside the decimation, for round outlines and thin fins.
            Parts with "paint" are always kept, since cutting their triangles would smear the picture; for that reason
            too they cannot have a "fuse" label, which remakes the surface. Nor can parts with "strands" or "texels".
  "paint": marks drawn on a part and baked into its maps: torn labels, scratches, cracks, stitches, a sign's picture. A list,
  later ones on top, of {"colour", "points": [[x, y], ...] (an outline to fill) or "line": [[x, y], ...] with "width" and
  "taper" (0-1: how much it thins toward its ends) or "ring": width (all the way round a turned part or a wheel, "at" the
  middle of the band)}, in metres, plus: "at" where its [0, 0] goes, "turn" degrees,
  "raise" metres it stands proud (a label) or, below 0, lies sunk (a crack), "torn" metres an outline is ragged by,
  "edge": {"colour", "width"} a dark, uneven line round an outline (torn paper, lifted tin), "soft" metres it fades over at
  its edge, "strength" 0-1 how much of it covers (default 1), "patchy" 0-1 how far it is worn away in blotches ("grain"
  metres across, default 0.03), "uneven" 0-1 how far a line pinches and swells along its way (a tear, not a pen stroke). Soft, weak, patchy marks make grime, rubbed metal and dust; crisp ones make cracks and labels.
  On a turned part "at" is [degrees round its axis, metres along its profile]; on a wheel with a smooth or ribbed tread
  [degrees round (0 back, 90 top), metres across from the middle of the tread, + outward]; on a plate [x, y]. Around a turned
  part, metres are true where it is widest. A mark brings its colour's roughness and shine.
  "dents": [{"at": as for paint on a turned part, "size": [round, along], "depth"}, ...] knocks soft dents into a turned part.
  Any non-wheel part may carry "name" and "pivot" [x, y, z]: parts sharing a name become one moving object with
  its origin at the pivot (e.g. "steering_wheel", which the game turns with the steering). "axis" [x, y, z] says
  which way it turns (spec frame) and goes into the GLB as an extra, in the GLB's Y-up frame. "joint":
  "pendulum" with "swing" (degrees) marks something that hangs from its pivot and swings, such as a bell, for
  the game to animate or drive with physics; "joint": "oar" sweeps about "axis" by up to "swing" degrees
  (default 30); "joint": "steer" marks a part that turns with the steering in place of a steering wheel; "joint": "squash" marks something the game squeezes, such as a horn bulb; "stops" lists parts it is meant to come to rest against at the
  end of its swing (a bell meeting a bumper). "parent" names another moving part this one rides on, such as a
  clapper inside a swinging bell.
  Wheels carry extras too, in the GLB's frame: spin_axis [1, 0, 0] and, for front wheels (name ending F, FL or
  FR), steer_axis [0, 1, 0].
  view      camera angle for the 3/4 render, to match the concept (default 140: front to the left)
  lumps     clay lumpiness in metres (default 0.0025): a soft hand-made wobble on every surface
  texture   atlas size (default 2048); loose copies of the maps go to workspace/karts/<folder>/ unless
            texture_dir says otherwise
  uv        "cells" gives the body most of the atlas and each moving part a square of its own, so split_kart.py can
            crop a wheel's textures without losing detail (default: everything packed together). "uv_grid": cells
            along each side of the atlas (default: just enough); 4 leaves the body 3/4. "texels" on a part: its share
            of the body's detail (default 1; 2 gives it twice the pixels per metre of a plain part)
  uv_rolled true lays round and swept shapes (turned parts, crisp wheels, tubes with sides, straps) out as plain strips and
            rings in place of a general unwrap, which cuts them into scraps: far more of the atlas is used, so all is sharper
  hidden    "drop" leaves out every face nobody can see from anywhere outside the object it belongs to (buried pipe ends, a
            can's wall under a strap): those triangles are free for what does show
  bake_samples  samples for the colour and normal maps (default 4; 16 keeps fine lines smooth)
  crease    {"strength": 0-1 (default 0.55), "reach": metres, "apart": true}: how the shading in creases is baked.
            "soften": n blurs the baked shading n times by about a texel, against stair steps where parts pass through
            each other (default 0). "patina": {"rgb", "reach", "gain", "spread", "strength"} tarnishes metal: rgb multiplies
            its colour in the joins (within reach metres, times gain) and more faintly in all the creases (spread)
            apart shades each moving part by itself, so no wheel carries a neighbour's shadow round as it spins
  budget    triangle budgets for the shipped mesh {"body", "wheel_F", "wheel_R", "other"}: the modelled parts are
            decimated to these and their full detail is baked into the colour and normal maps
  out       GLB to write: a "kart" root with "body" and the moving objects, all sharing one material whose colour
            (wood grain, clay grain, crease shading) and normal maps are baked into one atlas

The code, beside this file:
  kart_spec       command line, spec and anchors, the empty scene
  kart_materials  the procedural materials that get baked (kart_grain: carved wood, polished metal)
  kart_mesh       building blocks: lathes, rounded boxes, finishing, tint, join and fuse
  kart_parts      most part types; kart_shells: plate, hull, tub; kart_wheels: wheel
                  (kart_shapes and kart_plants: the crisp geometry, leaves and blooms)
  kart_openings   slots with rolled rims through a seat
  kart_marks      drawn marks and dents
  kart_unroll     flat layouts for round and swept shapes; kart_hidden: leaves out faces nobody can see
  kart_sweeps     tubes with "sides", straps and fins; kart_cutouts: holes sunk into turned parts
  kart_surface    drape, land, keep, decimation and UV overlaps
  kart_checks     CLASH, FLOATING and limits
  kart_bake       the game mesh and its textures
  kart_preview    the --render views
This file builds the parts, assembles the moving objects and writes the GLB.
"""
import json
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kart_hidden
import kart_marks
import kart_surface
from kart_spec import fast, here, render, scene, spec, spec_path  # reads the arguments and empties Blender: first
from kart_bake import bake_game_mesh
from kart_checks import bvh, clash_check, connectivity, limits_check
from kart_mesh import fuse, join
from kart_parts import (part_ball, part_box, part_can, part_coil, part_disc, part_pipe_end, part_plant,
                        part_planks, part_fins, part_seat, part_slab, part_steering, part_strap, part_torus, part_tube,
                        part_turned)
from kart_preview import render_views
from kart_shells import part_hull, part_plate, part_tub
from kart_wheels import part_wheel


# ---------------------------------------------------------------- build
BUILD = {"box": part_box, "planks": part_planks, "tube": part_tube, "torus": part_torus, "disc": part_disc,
         "ball": part_ball, "wheel": part_wheel, "tub": part_tub, "pipe_end": part_pipe_end,
         "can": part_can, "coil": part_coil, "plate": part_plate,
         "turned": part_turned, "hull": part_hull, "slab": part_slab,
         "seat": part_seat, "steering": part_steering, "leaf": part_plant, "bloom": part_plant,
         "strap": part_strap, "fins": part_fins}
if spec.get("hidden") not in (None, "drop"):
    raise ValueError(f'the spec\'s "hidden" is {json.dumps(spec["hidden"])}; write "drop", or leave it out to keep every face')
for p in spec["parts"]:
    if p.get("fuse") and (lost := [k for k in ("paint", "hub_paint", "strands", "texels") if p.get(k)]):
        raise ValueError(f'{p.get("id", p.get("name", p["type"]))}: "{lost[0]}" would be lost, as "fuse" melts the part into a new surface; '
                         'take out one of the two')
    if p.get("strands") and p["type"] != "tube":
        raise ValueError(f'{p.get("id", p.get("name", p["type"]))}: "strands" twists a "tube" into a cord; a "{p["type"]}" can\'t take it')
    if p.get("strands") and not p.get("lay", 0.05):
        raise ValueError(f'{p.get("id", p.get("name", p["type"]))}: "lay" is the length one whole turn of the strands takes; it can\'t be 0')
made_parts = []  # (spec part, [objects])
for i, p in enumerate(spec["parts"]):
    made = BUILD[p["type"]](p, i)
    made = made if isinstance(made, list) else [made]
    if p.get("paint") or p.get("hub_paint"): kart_marks.paint(p, made)
    if p.get("dents"): kart_marks.dent(p, made)
    if "texels" in p:
        if "inner_texels" in p: raise ValueError(f'{p["name"]}: a wheel fills a cell of its own; give it inner_texels only')
        for o in made:
            share = o.data.attributes.new("texels", "FLOAT", "FACE").data
            share.foreach_set("value", [p["texels"]] * len(share))
    made_parts.append((p, made))

fused = {}
for p, objs in made_parts:
    if p.get("fuse"): fused.setdefault(p["fuse"], []).append((p, objs))
groups = [(p, objs) for p, objs in made_parts if not p.get("fuse")]
for label, members in fused.items():
    p0 = dict(members[0][0]); allobjs = [o for _, objs in members for o in objs]
    p0["touches"] = sorted({t for p, _ in members for t in p.get("touches", [])})
    p0["id"] = label
    groups.append((p0, [fuse(allobjs, label, p0["colour"], p0.get("voxel", 0.009))]))
for p, objs in groups:
    if p.get("keep") or p.get("paint") or p.get("hub_paint"): kart_surface.mark_keep(objs)


def surface(key, p, name):
    """What part p lies on: the parts with the id its "land" or "drape" gives."""
    found = [o for q, os_ in groups if q.get("id") == p[key] for o in os_]
    if not found: raise ValueError(f'{name}: {key} names "{p[key]}", but no part has that id')
    return bvh(found)


bpy.context.view_layer.update()
for p, objs in groups:
    if not (p.get("land") or p.get("drape")): continue
    name = p.get("id", p["type"]); at = Vector(p.get("centre") or kart_surface.middle(objs))
    face, slid = p.get("drape_axis"), Vector()
    if p.get("land"):
        if p.get("drape", p["land"]) != p["land"]:
            raise ValueError(f'{name}: it lands on "{p["land"]}" but is draped on "{p["drape"]}"; both must be the same part')
        way = p.get("land_axis") or face
        n, slid = kart_surface.land(objs, surface("land", p, name), at, [way] if way else kart_surface.ways(p, name),
                                    p.get("sink", 0.0), name)
        face = face or n
    if p.get("drape"):  # after landing, heights are measured from where it landed
        under = surface("drape", p, name)
        kart_surface.drape(objs, under, Vector(p.get("drape_centre") or at) + slid,
                           face or kart_surface.outward(p, objs, under, name), p.get("flatten", 1.0), name)

if "--save" in sys.argv:
    weight = {}
    for p, objs in groups:
        label = p.get("id", p["type"]); weight[label] = weight.get(label, 0) + sum(map(kart_surface.triangles, objs))
    print("TRIANGLES " + ", ".join(f"{k} {n}" for k, n in sorted(weight.items(), key=lambda kv: -kv[1])))

# ---------------------------------------------------------------- clash check
trees = clash_check(groups)

# ---------------------------------------------------------------- nothing floating
connectivity(groups, trees)


# ---------------------------------------------------------------- assemble moving parts
body, wheels, named = [], [], {}
for p, objs in groups:
    if p["type"] == "wheel": wheels.extend(objs)
    elif p.get("name"): named.setdefault(p["name"], [p, []])[1].extend(objs)
    else: body.extend(objs)
body = join(body, "body")
gl = lambda v: [v[0], v[2], -v[1]]  # extras are read in the GLB's own frame (Y up), not Blender's
for w in wheels:  # the game spins every wheel about its hub and steers the front ones
    w["spin_axis"] = gl([1, 0, 0])
    wp = next((q for q in spec["parts"] if q.get("name") == w.name), {})
    if w.name.split("_")[-1] in ("F", "FL", "FR") and wp.get("steer", True):
        w["steer_axis"] = gl([0, 0, 1]); w["steer_limit"] = wp.get("steer_limit", 25)
    if wp.get("tilt"):  # leans into a turn about the kart's forward axis through its hub
        w["tilt_axis"] = gl([0, 1, 0]); w["tilt_limit"] = wp["tilt"]
movers = []
for name, (p, objs) in named.items():
    o = join(objs, name); piv = Vector(p["pivot"])
    o.data.transform(Matrix.Translation(-piv)); o.location = piv
    if p.get("axis"): o["axis"] = gl(p["axis"])
    if p.get("joint"): o["joint"] = p["joint"]  # e.g. "pendulum": hangs from its pivot and swings freely
    if p.get("swing"): o["swing_limit"] = p["swing"]  # degrees it may swing from hanging straight down
    movers.append(o)
moving = wheels + movers
meshes = [body] + moving
root = bpy.data.objects.new("kart", None); scene.collection.objects.link(root)
for o in meshes: o.parent = root
bpy.context.view_layer.update()
for name, (p, objs) in named.items():  # a moving part can ride on another (a clapper inside a swinging bell)
    if p.get("parent"):
        o, par = bpy.data.objects[name], bpy.data.objects[p["parent"]]
        mw = o.matrix_world.copy(); o.parent = par; o.matrix_world = mw
bpy.context.view_layer.update()
tris = sum(len(f.vertices) - 2 for o in meshes for f in o.data.polygons)
print(f"KART {os.path.basename(spec_path)}: body {len(body.data.polygons)} faces, {len(moving)} moving parts, {tris} triangles")


# ---------------------------------------------------------------- moving parts at their limits
limits_check(groups, trees, meshes, body)

if spec.get("hidden") == "drop":
    print(f"SEEN {sum(map(kart_hidden.drop, meshes))} triangles")

# ---------------------------------------------------------------- game mesh: decimate, then bake the detail onto it
if not fast:
    meshes = bake_game_mesh(meshes)


if spec.get("out") and not fast:
    out = os.path.join(here, spec["out"])
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes + [root]: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_yup=True, export_extras=True)
    print("WROTE", out)

if "--save" in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(sys.argv[sys.argv.index("--save") + 1]))

if render:
    render_views(render)
