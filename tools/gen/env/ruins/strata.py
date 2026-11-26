"""Build seamless eroded sandstone with gently interrupted sedimentary beds."""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

root = Path(__file__).resolve().parents[4]
rng = np.random.default_rng(47019)
size = 768
y, x = np.mgrid[0:size, 0:size].astype(float) / size


def noise(nx, ny):
    return map_coordinates(rng.random((ny, nx)), [y * ny, x * nx],
                           order=3, mode='grid-wrap')


long = noise(3, 16)
cross = noise(9, 19)
grit = noise(169, 157)
height = y + .014 * (noise(3, 5) - .5) + .003 * (cross - .5)
phase = 2 * np.pi * height
beds = (.052 * np.sin(13 * phase + .7 * long)
        + .032 * np.sin(27 * phase + .7 * cross)
        + .018 * np.sin(44 * phase + 1.5 * long))
lamina = np.maximum(0, np.cos(19 * phase + long)) ** 16
lamina *= .22 + .78 * noise(9, 24)
grain = .088 * (grit - .5) + .058 * (noise(61, 57) - .5)
surface = beds - .075 * lamina + grain + .09 * (cross - .5)

# Shallow, irregular weathering pits and a bright lower edge at grazing light.
erosion = noise(42, 72) * .61 + .39 * noise(107, 118)
pits = np.clip((erosion - .66) * 4.3, 0, 1) ** 1.4
bottom = np.maximum(0, np.roll(pits, 2, axis=0) - pits)
surface += .074 * bottom - .28 * pits
shade = np.dstack([surface * 1.00, surface * .96, surface * .88])
color = np.array([.665, .586, .494]) + shade
color += rng.normal(0, .012, (size, size, 1))
dest = root / 'public/environments/ruins/stone.webp'
Image.fromarray(np.uint8(np.clip(color * 255 + .5, 0, 255))).save(dest, quality=93, method=6)
