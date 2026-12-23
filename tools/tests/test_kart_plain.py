"""Tests for the parts of the kart builder (tools/build_kart.py) that are plain Python. No Blender needed:

    python3 -m unittest discover -s tools/tests

It needs numpy. Blender's own modules are stood in for, as nothing tested here uses them. KART_TOOLS=<folder> tests another
copy of the tools. The rest of the builder is tested inside Blender: see test_kart_blender.py.
"""
import os
import sys
import types
import unittest
from unittest import mock

sys.path.insert(0, os.environ.get("KART_TOOLS") or os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC = {"colours": {"tin": {"rgb": [0.5, 0.5, 0.5], "kind": "metal"}}, "parts": []}


def colour(name):
    c = SPEC["colours"][name]
    return c["rgb"], c["kind"]


stand_ins = {name: mock.MagicMock() for name in ("bpy", "bmesh", "mathutils", "mathutils.bvhtree", "mathutils.geometry")}
stand_ins["kart_spec"] = types.SimpleNamespace(spec=SPEC, colour=colour, fast=True, scene=None, LUMPS=0.0, lin=list, here="")
with mock.patch.dict(sys.modules, stand_ins):
    import kart_marks
    import kart_mesh
    import kart_unroll


class Runs(unittest.TestCase):
    """kart_unroll.runs cuts a lathe's profile into strips and rings."""

    def test_profile_that_returns_along_its_axis(self):
        there = [(0, 0), (0, 0.1), (0.2, 0.1), (0.2, 0)]
        self.assertEqual(kart_unroll.runs([*there, (0, 0)]), kart_unroll.runs(there))
        self.assertEqual(kart_unroll.runs(there), [(0, 1, "ring"), (1, 2, "strip"), (2, 3, "ring")])

    def test_two_shapes_with_the_axis_between_them(self):
        profile = [(0, 0), (0, 0.1), (0.2, 0.1), (0.2, 0), (0.5, 0), (0.5, 0.1), (0.7, 0.1), (0.7, 0)]
        self.assertEqual(kart_unroll.runs(profile), [(0, 1, "ring"), (1, 2, "strip"), (2, 3, "ring"),
                                                     (4, 5, "ring"), (5, 6, "strip"), (6, 7, "ring")])


class Marks(unittest.TestCase):
    """kart_marks.flat_shapes checks the marks and lays them out."""

    def refused(self, mark, words):
        with self.assertRaisesRegex(ValueError, "sign.*" + words):
            kart_marks.flat_shapes([{"colour": "tin", **mark}], "sign", None)

    def test_line_needs_a_width(self):
        self.refused({"line": [[0, 0], [1, 0]]}, '"line".*"width"')
        self.refused({"line": [[0, 0], [1, 0]], "width": 0}, '"line".*"width"')

    def test_too_few_points(self):
        for few in ([], [[0, 0]], [[0, 0], [1, 0]]):
            self.refused({"points": few}, '"points".*at least 3')
        for few in ([], [[0, 0]]):
            self.refused({"line": few, "width": 0.01}, '"line".*at least 2')

    def test_sound_marks_are_taken(self):
        marks = [{"colour": "tin", "line": [[0, 0], [1, 0]], "width": 0.01}, {"colour": "tin", "points": [[0, 0], [1, 0], [0, 1]]}]
        self.assertEqual([closed for _, closed, _ in kart_marks.flat_shapes(marks, "sign", None)], [False, True])


class Beaten(unittest.TestCase):
    """A colour's "beaten"."""

    def look(self, given):
        with mock.patch.dict(SPEC["colours"]["tin"], beaten=given):
            return kart_mesh.colour_look("tin")[2][-1]

    def test_empty_or_not_a_table_is_refused(self):
        for given in ({}, True, False, 0.6):
            with self.subTest(given=given), self.assertRaisesRegex(ValueError, 'colour tin.*"beaten".*"tone": 0.6'):
                self.look(given)

    def test_one_value_turns_it_on(self):
        self.assertEqual(dict(self.look({"tone": 0.6}))["tone"], 0.6)


if __name__ == "__main__":
    unittest.main()
