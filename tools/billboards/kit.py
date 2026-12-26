"""The one small picture every signboard's timber, steel and lamps are cut from.

Four bands, each running on across the picture: bare weathered timber, galvanised steel, painted steel, and lamp glass
over cream trim. A model's kit surfaces have v from 2 to 3 (game/materials/signboard.material.wgsl).
"""
import numpy as np
from PIL import Image

from .brush import noise, wood

SIDE = 512
# Each band's top and bottom, as shares of the picture.
BANDS = {"timber": (0.0, 0.25), "galvanised": (0.25, 0.5), "steel": (0.5, 0.75), "glass": (0.75, 0.875), "trim": (0.875, 1.0)}


def paint():
    rng = np.random.default_rng(7)
    q = SIDE // 4
    out = np.zeros((SIDE, SIDE, 3), np.float32)
    timber, _ = wood(q, SIDE, "grey", 5, 256)
    out[:q] = timber * np.array((.92, .84, .74), np.float32)
    out[q:2 * q] = np.array((158, 163, 166), np.float32) + noise(rng, q, SIDE, 6, 6)[..., None] * 5 + noise(rng, q, SIDE, 1, 20)[..., None] * 3
    rust = np.clip(noise(rng, q, SIDE, 5, 9) - 1.7, 0, 1)[..., None]
    paint_ = np.array((74, 88, 84), np.float32) + noise(rng, q, SIDE, 2, 14)[..., None] * 4
    out[2 * q:3 * q] = paint_ * (1 - rust) + np.array((134, 78, 46), np.float32) * rust
    out[3 * q:3 * q + q // 2] = (255, 236, 196)
    out[3 * q + q // 2:] = np.array((238, 228, 204), np.float32) + noise(rng, q // 2, SIDE, 2, 12)[..., None] * 5
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
