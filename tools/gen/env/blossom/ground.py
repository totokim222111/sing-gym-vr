"""Bake a periodic ground tile with loam, small leaves, moss and rounded gravel."""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

root = Path(__file__).resolve().parents[4]
rng = np.random.default_rng(43166)
size = 768
y, x = np.mgrid[0:size, 0:size].astype(float) / size


def noise(nx, ny):
    return map_coordinates(rng.random((ny, nx)), [y * ny, x * nx],
                           order=3, mode='grid-wrap')


medium = noise(18, 14)
fine = noise(94, 90)
detail = noise(202, 189)
patch = np.clip((noise(7, 6) + .36 * medium - .49) * 2.6, 0, 1)
soil = np.array([.36, .31, .25]) * (1. + (fine - .5)[..., None] * .47)
moss = np.array([.40, .433, .315]) * (1. + (detail - .5)[..., None] * .54)
c = soil * (1. - patch[..., None]) + moss * patch[..., None]
c *= (.77 + .40 * medium + .18 * detail)[..., None]

for j in range(3000):
    cx, cy = rng.integers(0, size, 2)
    r = rng.uniform(1.2, 6.3) ** 1.12
    k = int(np.ceil(r * 1.4)) + 2
    dy, dx = np.mgrid[-k:k+1, -k:k+1] / r
    a = rng.uniform(0, 2 * np.pi)
    u, v = dx*np.cos(a)+dy*np.sin(a), -dx*np.sin(a)+dy*np.cos(a)
    dist = u*u + v*v*rng.uniform(1.1, 3.)
    coverage = np.clip((1.1 - dist) * 4, 0, 1)[..., None] * rng.uniform(.4, 1.)
    shade = np.clip(.80 + .23 * np.sqrt(np.maximum(0, 1 - dist)) - .27 * dy - .10 * dx, 0, 1.35)
    pigment = np.array([.52, .48, .407]) * rng.uniform(.62, 1.22)
    if j % 8 == 0:
        pigment = np.array([.54, .44, .33]) * rng.uniform(.60, 1.1)
    iy, ix = (cy + np.arange(-k, k+1)) % size, (cx + np.arange(-k, k+1)) % size
    prev = c[np.ix_(iy, ix)]
    c[np.ix_(iy, ix)] = prev * (1 - coverage) + pigment * shade[..., None] * coverage

c += rng.normal(0, .018, (size, size, 1))
dest = root / 'public/environments/blossom/ground.webp'
Image.fromarray(np.uint8(np.clip(c * 255 + .5, 0, 255))).save(dest, quality=92, method=6)
