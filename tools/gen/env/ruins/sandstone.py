"""Bake a seamless sandstone tile. RGB is pigment, alpha is surface height."""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

SIZE = 768
Y, X = np.mgrid[0:SIZE, 0:SIZE] / SIZE
rng = np.random.default_rng(449126)


def noise(nx, ny):
    return map_coordinates(rng.random((ny, nx)), [Y * ny, X * nx],
                           order=3, mode="grid-wrap")


contacts = np.array([0, .067, .192, .328, .371, .523, .622, .808, .888])
pigments = np.array([
    [180, 139, 113], [202, 171, 137], [188, 154, 122],
    [166, 124, 103], [193, 155, 123], [211, 182, 149],
    [185, 146, 118], [197, 159, 124], [176, 132, 108],
], dtype=float)
resistance = np.array([.29, .63, .55, .25, .47, .69, .45, .56, .36])
warp = (noise(5, 4) - .5) * .050 + (noise(15, 10) - .5) * .011
stratum = (Y + warp) % 1.
wash = noise(13, 15)
grit = (noise(120, 119) - .5) * .58 + (noise(258, 251) - .5) * .42
pit_field = .64 * noise(47, 51) + .36 * noise(101, 97)
pits = np.clip((pit_field - .65) * 2.3, 0, 1) ** 1.55

color = np.broadcast_to(pigments[-1], (SIZE, SIZE, 3)).copy()
height = np.full((SIZE, SIZE), resistance[-1])
for i, boundary in enumerate(contacts):
    # Blend on a narrow, broken contact with a wider shelf in the harder beds.
    distance = (stratum - boundary + .5) % 1. - .5
    span = (contacts[(i + 1) % len(contacts)] - boundary) % 1.
    blend = .012 + .022 * wash
    lower = np.clip(.5 + distance / blend, 0, 1)
    upper = np.clip(.5 + (span - distance) / blend, 0, 1)
    weight = lower * upper
    color += (pigments[i] - pigments[-1]) * weight[..., None]
    height += (resistance[i] - resistance[-1]) * weight
    eaten = np.exp(-(distance / (.007 + .005 * wash)) ** 2) * np.clip(wash - .24, 0, 1)
    height -= .24 * eaten

color += (19 * (wash - .5) + 12 * grit - 15 * pits)[..., None]
height += .13 * (wash - .5) + .034 * grit - .32 * pits
rgba = np.dstack((color, 255 * height))
out = Path(__file__).resolve().parents[4] / "public/environments/ruins/sandstone.webp"
Image.fromarray(np.uint8(np.clip(rgba + .5, 0, 255))).save(out, lossless=True, method=6)
