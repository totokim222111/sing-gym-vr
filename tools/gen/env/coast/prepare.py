"""Build the coast plates from the painted sources.

panorama.webp / night.webp  linear in azimuth and elevation (-3..45 degrees). Two 190 degree
               paintings are joined over the headland on the left and the cloud bank on the right.
surface.webp   tileable: R rain stains, G granite grain, B foam lace.
water.webp     tileable: RG wave slopes from a wind-sea spectrum, B their height.
Run from any directory: python tools/gen/env/coast/prepare.py [plates] [surfaces]
Then: python tools/gen/env/budget-textures.py coast
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/coast'
WIDTH, LOW, HIGH, ROWS = 5760, -3., 45., 800
COVER, SCALE = 190., 52.      # degrees across one painting, degrees up one painting
FRONT, REAR = -4.1, 176.      # bearings of the two paintings; the sun lands at -30
HORIZON = {'front': 1153., 'rear': 1135.}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def read(name):
    return np.asarray(Image.open(HERE / name).convert('RGB'), np.float32) / 255


def plate(suffix, target):
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180,
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))
    above = np.maximum(elevation, .16)

    def warp(name, centre):
        image = read(f'source-{name}{suffix}.webp')
        h, w = image.shape[:2]
        x = (((azimuth - centre + 180) % 360 - 180) / COVER + .5) * w - .5
        up = above
        if name == 'rear':  # The hills sink towards the headland, so both ridges meet at one height.
            up = above * (1 + .26 * smooth(-128, -100, azimuth) * smooth(-60, -90, azimuth) * (1 - smooth(9, 20, above)))
        y = HORIZON[name] - up / SCALE * h
        return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), x / w

    a, xa = warp('front', FRONT)
    b, xb = warp('rear', REAR)
    shift = (azimuth[0] - FRONT + 180) % 360 - 180
    for side in (-91, 91):  # The same sky on both paintings, row by row, before they meet.
        column = np.abs(shift - side) < 3
        rows = [cv2.GaussianBlur(np.repeat(np.median(im[:, column], axis=1)[:, None], 3, 1), (1, 151), 34)[:, 0] for im in (a, b)]
        ratio = np.clip((rows[0] + .012) / (rows[1] + .012), .6, 1.7)[:, None]
        reach = (1 - smooth(0, 62, np.abs((shift - side + 180) % 360 - 180)))[None, :, None]
        a = a * ratio ** (-.5 * reach)
        b = b * ratio ** (.5 * reach)
    inside = np.minimum(xa, 1 - xa) * COVER
    land = azimuth < 0
    width = np.where(land, 3.4 + 4.6 * smooth(7, 13, elevation), 8.6)
    weight = smooth(5 - width / 2, 5 + width / 2, inside)[..., None]
    image = np.clip(b + (a - b) * weight, 0, 1)

    # One flat colour where the shader takes over.
    top = np.median(image[:14].reshape(-1, 3), axis=0)
    image += (top - image) * smooth(30, 43, elevation)[..., None]
    # Below the horizon the far sea: the sky six degrees up, the way a rough sea returns it.
    row = lambda e: int((HIGH - e) / (HIGH - LOW) * ROWS)
    low = image[row(9):row(4)].mean(0)
    low = cv2.GaussianBlur(np.concatenate([low[-300:], low, low[:300]])[None], (0, 0), 60)[0, 300:-300]
    deep = np.array([.075, .150, .190] if not suffix else [.020, .045, .085], 'f')
    sea = np.repeat((low * .70 + deep * .30)[None], ROWS, 0)
    image += (sea - image) * smooth(.05, -.03, elevation)[..., None]
    print(target, 'zenith colour (sRGB): #' + ''.join(f'{round(float(c) * 255):02x}' for c in top))
    image += np.random.default_rng(5).normal(0, .32 / 255, image.shape)
    Image.fromarray(np.uint8(np.clip(image * 255 + .5, 0, 255))).save(OUT / target, quality=93, method=6)


def noise(n, low, high, power, seed):
    """Tileable noise from a ring of the spectrum, zero mean and unit deviation."""
    f = np.fft.fftfreq(n) * n
    k = np.hypot(*np.meshgrid(f, f))
    white = np.fft.fft2(np.random.default_rng(seed).normal(size=(n, n)))
    field = np.fft.ifft2(white * np.where((k >= low) & (k <= high), np.maximum(k, 1e-6) ** -power, 0)).real
    return (field - field.mean()) / field.std()


def surfaces():
    n = 1024
    stone = np.asarray(Image.open(HERE.parent / 'palace/source-granite.png').convert('L').resize((n, n), Image.Resampling.LANCZOS), 'f') / 255
    stone -= cv2.GaussianBlur(stone, (0, 0), 70, borderType=cv2.BORDER_REFLECT)
    edge = 80
    for axis in (0, 1):  # Overlap the far border onto the near one, then return to full size.
        s = np.moveaxis(stone, axis, 0)
        t = smooth(0, 1, np.arange(edge) / (edge - 1))[:, None]
        stone = np.moveaxis(np.concatenate([s[:edge] * t + s[-edge:] * (1 - t), s[edge:-edge]]), 0, axis)
    stone = cv2.resize(stone, (n, n), interpolation=cv2.INTER_CUBIC)
    # Worn, not freshly split: the finest crystals are softened, still wrapping at the border.
    stone = cv2.GaussianBlur(np.pad(stone, 8, mode='wrap'), (0, 0), 1.3)[8:-8, 8:-8]
    # Pits and worn hollows, which the granite scan lacks.
    pits = np.maximum(0, noise(n, 24, 130, .6, 3) - 1.75) * .5
    stone = .52 + (stone - stone.mean()) / stone.std() * .092 + noise(n, 5, 40, 1.1, 9) * .046 - pits * .16
    stain = .5 + noise(n, 1, 34, 1.55, 11) * .17
    # Foam lace: the borders of drifting cells, torn by finer noise.
    rng = np.random.default_rng(4)
    points = rng.random((230, 2)) * n
    grid = np.stack(np.meshgrid(np.arange(n), np.arange(n), indexing='ij'), -1).astype('f')
    grid[..., 0] += noise(n, 3, 26, 1.1, 21) * 11
    grid[..., 1] += noise(n, 3, 26, 1.1, 22) * 11
    near = np.full((n, n), 1e9, 'f')
    second = near.copy()
    for p in points:
        d = np.abs(grid - p)
        d = np.minimum(d, n - d)
        d = np.hypot(d[..., 0], d[..., 1])
        second = np.minimum(second, np.maximum(near, d))
        near = np.minimum(near, d)
    lace = np.exp(-(second - near) / 6.5) * .78 + .10 * noise(n, 20, 160, .7, 31) + .10 * noise(n, 2, 9, 1., 33) + .16
    out = np.stack([stain, stone, lace], -1)
    Image.fromarray(np.uint8(np.clip(out * 255, 0, 255))).save(OUT / 'surface.webp', quality=88, method=6)

    n = 512  # Wind sea over a tile a few metres wide; waves run mostly along +y of the chart.
    f = np.fft.fftfreq(n) * n
    kx, ky = np.meshgrid(f, f)
    k = np.maximum(np.hypot(kx, ky), 1e-6)
    spread = .25 + .75 * (np.abs(ky) / k) ** 2.4
    size = np.where((k >= 3) & (k <= 120), k ** -2.35 * np.exp(-(k / 95) ** 2), 0) * spread
    height = np.fft.fft2(np.random.default_rng(8).normal(size=(n, n))) * size
    slope = [np.fft.ifft2(height * 1j * axis).real for axis in (kx, ky)]
    level = np.fft.ifft2(height).real
    gain = .165 / np.sqrt(slope[0].var() + slope[1].var())
    out = np.stack([.5 + slope[0] * gain, .5 + slope[1] * gain, .5 + level / level.std() * .16], -1)
    Image.fromarray(np.uint8(np.clip(out * 255 + .5, 0, 255))).save(OUT / 'water.webp', lossless=True, quality=100, method=6)


if __name__ == '__main__':
    wanted = sys.argv[1:] or ['plates', 'surfaces']
    OUT.mkdir(parents=True, exist_ok=True)
    if 'plates' in wanted:
        plate('', 'panorama.webp')
        if (HERE / 'source-front-night.webp').exists():
            plate('-night', 'night.webp')
    if 'surfaces' in wanted:
        surfaces()
