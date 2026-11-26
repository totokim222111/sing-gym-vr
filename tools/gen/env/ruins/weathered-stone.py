"""Bake a seamless sandstone weathering mask with pores and wind-scoured pits."""
from pathlib import Path

import numpy as np
from PIL import Image


SIZE = 512
random = np.random.default_rng(4305)


def tile_noise(cells):
    grid = random.random((cells, cells))
    coord = np.arange(SIZE) / SIZE * cells
    start = coord.astype(int)
    end = (start + 1) % cells
    blend = coord - start
    blend = blend**2 * (3 - 2 * blend)
    x_blend = blend[np.newaxis, :]
    y_blend = blend[:, np.newaxis]
    top = grid[np.ix_(start, start)] * (1 - x_blend) + grid[np.ix_(start, end)] * x_blend
    bottom = grid[np.ix_(end, start)] * (1 - x_blend) + grid[np.ix_(end, end)] * x_blend
    return top * (1 - y_blend) + bottom * y_blend


mottle = tile_noise(5) * .52 + tile_noise(14) * .31 + tile_noise(32) * .17
pores = np.maximum(0, (tile_noise(57) - .68) * 2.8) * (.27 + .73 * tile_noise(23))
abrasion = np.clip((tile_noise(11) - .39) * 1.5, 0, 1)
grain = tile_noise(151)
pigment = .49 + .21 * mottle + .13 * grain - .38 * pores
relief = .58 - .62 * pores + .12 * (mottle - .5) + .052 * (grain - .5)
mask = np.stack((pigment + .027, pigment, abrasion * .72 + .14, relief), axis=-1)
out = Path(__file__).resolve().parents[4] / 'public/environments/ruins/weathered-stone.webp'
Image.fromarray(np.uint8(np.clip(mask, 0, 1) * 255 + .5)).save(out, lossless=True)
