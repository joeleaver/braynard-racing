"""Tests for the kart builder (tools/build_kart.py) that need Blender: each builds a tiny spec with --fast, all in one short run:

    blender -b --factory-startup --python tools/tests/test_kart_blender.py

It ends with exit code 1 if a test fails. KART_TOOLS=<folder> tests another copy of the tools. Plain Python skips this file;
test_kart_plain.py has the tests that run without Blender.
"""
import contextlib
import io
import json
import os
import runpy
import sys
import tempfile
import unittest

try:
    import bpy
except ImportError:
    raise unittest.SkipTest("needs Blender") from None

TOOLS = os.environ.get("KART_TOOLS") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COLOURS = {"clay": [0.6, 0.5, 0.4], "red": [0.7, 0.1, 0.1], "rubber": {"rgb": [0.1, 0.1, 0.1], "kind": "rubber"},
           "rope": {"rgb": [0.7, 0.6, 0.4], "kind": "rope"}}
BASE = {"type": "box", "id": "base", "colour": "clay", "centre": [0, 0, 0.5], "size": [0.2, 0.2, 0.2], "crisp": True}


def build(*parts, **options):
    """Run build_kart.py on these parts and a box; returns its variables ("body" and "wheels" are the objects it made)."""
    for name in [m for m in sys.modules if m.startswith("kart_")]: del sys.modules[name]  # they read the spec once, on import
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "build.json")
        with open(path, "w") as f: json.dump({"colours": COLOURS, "parts": [BASE, *parts], **options}, f)
        argv, sys.argv = sys.argv, ["blender", "--", path, "--fast"]
        try:
            with contextlib.redirect_stdout(io.StringIO()): return runpy.run_path(os.path.join(TOOLS, "build_kart.py"))
        finally: sys.argv = argv


class Strands(unittest.TestCase):
    """The twist of a cord, counted round and along a tube."""

    def cord(self, **changes):
        half = 0.25
        return {"type": "tube", "id": "cord", "colour": "rope", "radius": 0.01, "sides": 8, "strands": 3, "lay": 0.05, "bend": 0.05,
                "closed": True, "points": [[-half, -half, 0], [half, -half, 0], [half, half, 0], [-half, half, 0]], **changes}

    def check(self, part):
        """The strands must run at an even pace over every face, and meet at every corner. Returns the pace, strands a metre."""
        me = build(part)["body"].data; count = me.attributes["strand"].data; paces = []; at = {}
        rope = [k for k, m in enumerate(me.materials) if m.name.startswith("rope")]
        for f in me.polygons:
            if f.material_index not in rope or len(f.vertices) != 4: continue
            for v, k in zip(f.vertices, f.loop_indices): at.setdefault(v, []).append(count[k].value)
            (a, b, c), (i, j, k) = (me.vertices[v].co for v in f.vertices[:3]), (count[q].value for q in f.loop_indices[:3])
            if (b - a).length < 0.05: a, b, i, j = b, c, j, k  # the way that runs along the tube
            if (b - a).length > 0.1: paces.append(abs(j - i) / (b - a).length)
        self.assertEqual(len(at), len({v for f in me.polygons if f.material_index in rope for v in f.vertices}))
        self.assertLess(max(paces) / min(paces), 1.03)  # an edge on the outside of a bend is a little longer
        for values in at.values():
            off = [v - values[0] - round(v - values[0]) for v in values]  # a whole strand on is the same place in the pattern
            self.assertLess(max(map(abs, off)), 2e-3)
        return paces[0]

    def test_closed_loop_runs_on_over_its_seam(self):
        self.assertAlmostEqual(self.check(self.cord()), 3 / 0.05, delta=0.6)

    def test_closed_loop_of_an_awkward_length(self):
        self.check(self.cord(lay=0.37, strands=2))

    def test_lay_much_longer_than_the_loop_still_twists(self):
        self.assertGreater(self.check(self.cord(lay=40)), 0.1)

    def test_other_way_round(self):
        self.assertAlmostEqual(self.check(self.cord(lay=-0.05)), 3 / 0.05, delta=0.6)

    def test_strands_need_sides(self):
        part = self.cord(); del part["sides"]
        with self.assertRaisesRegex(ValueError, 'cord.*"strands".*"sides"'): build(part)

    def test_strands_need_a_tube(self):
        part = {"type": "box", "id": "crate", "colour": "rope", "centre": [0, 0, 0], "size": [1, 1, 1], "strands": 3}
        with self.assertRaisesRegex(ValueError, 'crate.*"strands".*"tube"'): build(part)

    def test_strands_need_a_lay(self):
        with self.assertRaisesRegex(ValueError, 'cord.*"lay"'): build(self.cord(lay=0))


class Rolled(unittest.TestCase):
    def test_turned_part_that_returns_along_its_axis(self):
        part = {"type": "turned", "id": "drum", "colour": "red", "centre": [0, 0, 0], "axis": [0, 0, 1], "crisp": True, "segments": 12,
                "profile": [[0, 0], [0, 0.1], [0.2, 0.1], [0.2, 0], [0, 0]]}
        me = build(part, uv_rolled=True)["body"].data; at = me.attributes["rolled"].data
        faces = [f for f in me.polygons if me.vertices[f.vertices[0]].co.z < 0.3]
        self.assertEqual(len(faces), 36)
        for f in faces:
            q = [at[k].vector for k in f.loop_indices]
            self.assertGreaterEqual(q[0].z, 1)
            flat = abs(sum(a.x * b.y - b.x * a.y for a, b in zip(q, q[1:] + q[:1]))) / 2
            self.assertAlmostEqual(flat / f.area, 1, delta=0.05)  # laid out at its true size


class Fused(unittest.TestCase):
    def test_marks_on_a_fused_part_are_refused(self):
        part = {"type": "plate", "id": "sign", "colour": "red", "centre": [0, 0, 0], "thickness": 0.02, "fuse": "lump",
                "points": [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]], "paint": [{"colour": "clay", "line": [[0, 0], [0.1, 0]], "width": 0.01}]}
        with self.assertRaisesRegex(ValueError, 'sign.*"paint".*"fuse"'): build(part)

    def test_the_rest_a_fuse_would_lose_is_refused_too(self):
        for key, value in (("strands", 3), ("texels", 0.5), ("hub_paint", [{"colour": "red", "ring": 0.01}])):
            part = {"type": "tube", "id": "cord", "colour": "rope", "radius": 0.01, "sides": 8, "fuse": "lump",
                    "points": [[0, 0, 0], [0.2, 0, 0]], key: value}
            with self.assertRaisesRegex(ValueError, f'cord.*"{key}".*"fuse"'): build(part)


class WheelMarks(unittest.TestCase):
    """Marks on the tyre and hub of a wheel whose tyre and hub are of one material."""
    TREAD = [{"colour": "red", "ring": 0.02}]
    HUB = [{"colour": "red", "ring": 0.01, "at": [0, 0.05]}]

    def wheel(self, **changes):
        """How many of the tyre's and of the hub's faces carry marks, each as (some, of all), and the wheel's mesh."""
        part = {"type": "wheel", "name": "wheel_FL", "pos": [0.5, 0, 0.2], "radius": 0.2, "width": 0.1, "tread": "smooth", "segments": 20,
                "colour": "clay", "hub": "clay", "cap": "rubber", **changes}
        me = build(part)["wheels"][0].data; found = {}
        for f in me.polygons:
            m = me.materials[f.material_index]
            if m.name.startswith("rubber"): continue
            far = min(me.vertices[v].co.yz.length for v in f.vertices)
            row = found.setdefault("tyre" if far > 0.2 * 0.54 * 1.04 else "hub" if far < 0.2 * 0.54 * 0.8 else "bead", set())
            row.add(m.name if "paint_cover" in m.node_tree.nodes else None)
        return found, me

    def test_both_marked(self):
        found, me = self.wheel(paint=self.TREAD, hub_paint=self.HUB)
        self.assertEqual((len(found["tyre"]), len(found["hub"])), (1, 1))
        self.assertNotIn(None, found["tyre"] | found["hub"])
        self.assertFalse(found["tyre"] & found["hub"])  # each has a picture of its own
        self.assertNotIn("tyre", me.attributes)

    def test_one_marked_leaves_the_other_alone(self):
        found, _ = self.wheel(paint=self.TREAD)
        self.assertEqual((None in found["tyre"], found["hub"]), (False, {None}))
        found, _ = self.wheel(hub_paint=self.HUB)
        self.assertEqual((found["tyre"], None in found["hub"]), ({None}, False))

    def test_lugs_are_the_tyres(self):
        found, _ = self.wheel(hub_paint=self.HUB, tread="tractor", lugs=8)
        self.assertEqual((found["tyre"], None in found["hub"]), ({None}, False))


class DrawnPlate(unittest.TestCase):
    def plate(self, **changes):
        part = {"type": "plate", "id": "sign", "colour": "red", "centre": [0, 0, 0], "thickness": 0.02, "drawn": True,
                "points": [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]], **changes}
        me = build(part)["body"].data
        return me, [f for f in me.polygons if f.center.z < 0.3]

    def test_no_steps(self):
        with self.assertRaisesRegex(ValueError, 'sign.*"steps".*"rounding": 0'): self.plate(steps=0)

    def test_square_edges(self):
        me, faces = self.plate(rounding=0, steps=0)
        self.assertEqual(len(faces), 6)
        self.assertGreater(min(f.area for f in faces), 1e-3)
        for f in faces:  # and they are shaded square
            if abs(f.normal.z) > 0.9:
                for k in f.loop_indices: self.assertGreater(me.corner_normals[k].vector.dot(f.normal), 0.999)

    def test_rounded_edges_keep_their_steps(self):
        self.assertEqual(len(self.plate(rounding=0.005, steps=2)[1]), 2 + 4 * 5)


class Options(unittest.TestCase):
    def test_hidden_is_drop_or_nothing(self):
        with self.assertRaisesRegex(ValueError, '"hidden".*"drop"'): build(hidden="Drop")
        build(hidden="drop")


if __name__ == "__main__":
    ran = unittest.main(argv=["test_kart_blender"], exit=False)
    sys.stdout.flush()
    sys.exit(not ran.result.wasSuccessful())
