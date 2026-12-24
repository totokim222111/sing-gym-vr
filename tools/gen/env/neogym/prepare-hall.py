"""Build the pictures of 미래 체육관 from the painted bay and from noise.

bay.webp / bay-night.webp  linear in bearing (-152..12 degrees) and elevation (-7..37 degrees).
               Only the glass wall and the end window look outside, so the chart stops there.
surface.webp   tileable: R cloudy concrete with bubbles, G rubber granulate, B oak grain along u.
Run: python tools/gen/env/neogym/prepare-hall.py [plates] [surfaces]
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/neogym'
WIDTH, ROWS = 3584, 960
LEFT, RIGHT, LOW, HIGH = -152., 12., -7., 37.
COVER, CENTRE, HORIZON = 170., -70., 978.  # The paintings: degrees across, bearing of the middle, row of the shoreline.
PYLON = -.58


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def plate(source, target):
    image = np.asarray(Image.open(HERE / source).convert('RGB'), np.float32) / 255
    h, w = image.shape[:2]
    azimuth, elevation = np.meshgrid(LEFT + (np.arange(WIDTH) + .5) / WIDTH * (RIGHT - LEFT),
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))
    # The bridge shrinks to stand whole in the end window. The empty headland beside it gives way.
    shrink = .62 * smooth(-27, -6, azimuth)
    x = ((azimuth + shrink * (azimuth - PYLON) - CENTRE) / COVER + .5) * w - .5
    y = HORIZON - elevation * (1 + shrink) / (COVER / 3) * h
    out = cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    top = np.median(out[:10].reshape(-1, 3), axis=0)
    out += (top - out) * smooth(27, 36, elevation)[..., None]
    print(target, 'top colour', np.round(np.where(top <= .04045, top / 12.92, ((top + .055) / 1.055) ** 2.4), 4))
    out += np.random.default_rng(5).normal(0, .3 / 255, out.shape)
    Image.fromarray(np.uint8(np.clip(out * 255 + .5, 0, 255))).save(OUT / target, quality=92, method=6)


def noise(n, low, high, power, seed, stretch=1.):
    """Tileable noise from a ring of the spectrum, zero mean and unit deviation."""
    f = np.fft.fftfreq(n) * n
    kx, ky = np.meshgrid(f, f)
    k = np.hypot(kx * stretch, ky)
    white = np.fft.fft2(np.random.default_rng(seed).normal(size=(n, n)))
    field = np.fft.ifft2(white * np.where((k >= low) & (k <= high), np.maximum(k, 1e-6) ** -power, 0)).real
    return (field - field.mean()) / field.std()


def dots(n, count, sizes, seed, squash=1.):
    """Soft round marks that wrap at the border."""
    rng, field = np.random.default_rng(seed), np.zeros((n, n), 'f')
    for _ in range(count):
        r = rng.uniform(*sizes)
        x, y, k = rng.uniform(0, n), rng.uniform(0, n), int(r * 2 + 3)
        gx, gy = np.meshgrid(np.arange(-k, k + 1), np.arange(-k, k + 1))
        d = np.hypot(gx - x % 1, (gy - y % 1) * squash) / r
        ix, iy = (int(x) + gx) % n, (int(y) + gy) % n
        field[iy, ix] = np.maximum(field[iy, ix], 1 - smooth(.55, 1.15, d))
    return field


def surfaces():
    n = 1024
    cloud = .52 + noise(n, 1, 60, 1.5, 11) * .13 + noise(n, 40, 300, .9, 12) * .030
    cloud -= dots(n, 900, (1., 3.4), 13) * .30 * (.6 + .4 * noise(n, 2, 9, 1, 14).clip(-1, 1))
    # Pressed granulate: chips of a few millimetres, most dark, some pale.
    rng = np.random.default_rng(21)
    points = rng.random((22000, 2)) * n
    tree = np.full((n, n), 1e9, 'f')
    owner = np.zeros((n, n), 'i')
    for i, (x, y) in enumerate(points):
        gx, gy = np.meshgrid(np.arange(-11, 12), np.arange(-11, 12))
        ix, iy = (int(x) + gx) % n, (int(y) + gy) % n
        d = np.hypot(gx - x % 1, gy - y % 1)
        near = d < tree[iy, ix]
        tree[iy, ix] = np.where(near, d, tree[iy, ix])
        owner[iy, ix] = np.where(near, i, owner[iy, ix])
    tone = rng.random(22000)[owner]
    chip = .40 + .20 * tone + .15 * (tone > .95) - .020 * np.minimum(tree, 6) + noise(n, 3, 40, 1.2, 22) * .035
    chip = cv2.GaussianBlur(np.pad(chip.astype('f'), 8, mode='wrap'), (0, 0), .9)[8:-8, 8:-8]
    # Oak: fine pores along the board over slow, bending growth rings.
    gy = np.arange(n)[:, None] / n
    bend = noise(n, 1, 9, 1.6, 31, 5.) * .055 + noise(n, 3, 30, 1.4, 32, 9.) * .012
    ring = .5 + .5 * np.sin(2 * np.pi * (gy * 9 + bend * 9))
    pores = noise(n, 30, 420, .55, 33, 34.)
    oak = .56 + .15 * (ring ** 2.2 - .4) + pores * .066 + noise(n, 2, 24, 1.1, 34, 12.) * .06 - .20 * smooth(1.7, 2.7, pores)
    out = np.stack([cloud, chip, oak], -1)
    Image.fromarray(np.uint8(np.clip(out * 255 + .5, 0, 255))).save(OUT / 'surface.webp', quality=95, method=6)


if __name__ == '__main__':
    wanted = sys.argv[1:] or ['plates', 'surfaces']
    if 'plates' in wanted:
        plate('source-bay.webp', 'bay.webp')
        plate('source-bay-night.webp', 'bay-night.webp')
    if 'surfaces' in wanted:
        surfaces()
