"""Prepare the painted distance, the ice detail tile and the planet map of the ice moon.

panorama.webp  linear in azimuth and elevation (-2..15 degrees), alpha = land. Two 190 degree
               paintings joined on both sides; the sky, planet and stars are drawn by the shader.
surface.webp   one tile, three heights: R old ice (cracks, bubbles), G wind-packed grain, B frost and wear.
planet.webp    the hemisphere of clouds.png that faces the walk.
Run: python tools/gen/env/ringworld/prepare.py ; python tools/gen/env/budget-textures.py ringworld
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/ringworld'
WIDTH, LOW, HIGH, ROWS = 5760, -2., 15., 420
COVER, SCALE = 190., 27.                 # degrees across one painting, painted pixels per degree up
HORIZON = {'front': .6515, 'rear': .7265}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cut(name):
    """Land with its own colours carried up past the skyline, and the row of that skyline."""
    image = np.asarray(Image.open(HERE / f'source-{name}.webp').convert('RGB'), np.float32)
    h, w = image.shape[:2]
    sky = np.median(image[:int(h * .2)], axis=(0, 1))
    away = np.abs(cv2.GaussianBlur(image, (0, 0), .8) - sky).max(axis=2) > 13
    away[int(h * HORIZON[name]):] = True
    # Three rows in a row differ from the sky: that is land, not paint noise.
    solid = away[:-3] & away[1:-2] & away[2:-1]
    row = np.argmax(solid, axis=0).astype(np.float32)
    row = np.median(np.stack([np.roll(row, s) for s in (-1, 0, 1)]), axis=0)
    y = np.arange(h)[:, None]
    source = np.maximum(y, row[None] + 2.5)
    filled = cv2.remap(image, np.broadcast_to(np.arange(w, dtype='f'), (h, w)).copy(), source.astype('f'), cv2.INTER_LINEAR)
    alpha = np.clip(y - row[None] + .5, 0, 1).astype('f')
    return filled / 255, alpha, (HORIZON[name] * h - row) / SCALE


def panorama():
    azimuth = (np.arange(WIDTH) + .5) / WIDTH * 360 - 180
    elevation = (HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))[:, None]
    parts = []
    for name, centre in (('front', 0.), ('rear', 180.)):
        image, alpha, crest = cut(name)
        h, w = alpha.shape
        x = (((azimuth - centre + 180) % 360 - 180) / COVER + .5) * w - .5
        parts.append((image, alpha, HORIZON[name] * h, x, np.interp(x, np.arange(w), cv2.GaussianBlur(crest[None], (0, 0), 14)[0]), np.minimum(x, w - x) / w * COVER))
    weight = smooth(1., 9., parts[0][5])
    weight = np.where(parts[1][5] < 1, 1, np.where(parts[0][5] < 1, 0, weight))
    crest = parts[1][4] + (parts[0][4] - parts[1][4]) * weight
    total = []
    for image, alpha, base, x, own, _ in parts:
        # Both skylines bend to one height inside the overlap, so the join never shows a step.
        lift = np.where(elevation > 0, elevation * np.clip(own / np.maximum(crest, .3), .4, 2.5), elevation)
        y = np.broadcast_to(base - lift * SCALE, (ROWS, WIDTH)).astype('f')
        mx = np.broadcast_to(x, (ROWS, WIDTH)).astype('f')
        # Enlarge the source first where the chart is coarser, which keeps fine ridges from breaking up.
        total.append((cv2.remap(cv2.GaussianBlur(image, (0, 0), .45), mx, y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE),
                      cv2.remap(cv2.GaussianBlur(alpha, (0, 0), .5), mx, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)))
    m = weight[None, :, None]
    colour = total[1][0] + (total[0][0] - total[1][0]) * m
    alpha = total[1][1] + (total[0][1] - total[1][1]) * m[..., 0]
    out = np.dstack([np.clip(colour, 0, 1), np.clip(alpha, 0, 1)])
    Image.fromarray(np.uint8(out * 255 + .5), 'RGBA').save(OUT / 'panorama.webp', quality=93, method=6, exact=True)


def tile(image, margin):
    """Fold the margins over with a soft cut so the square repeats."""
    for axis in (0, 1):
        a = np.moveaxis(image, axis, 0)
        n = a.shape[0] - margin
        t = smooth(0, 1, np.arange(margin) / (margin - 1)).reshape(-1, *[1] * (a.ndim - 1))
        head = a[:margin] * t + a[n:] * (1 - t)
        image = np.moveaxis(np.concatenate([head, a[margin:n]]), 0, axis)
    return image


def field(size, beta, seed, stretch=1.):
    """Tiling noise with a power spectrum, unit variance."""
    rng = np.random.default_rng(seed)
    fy, fx = np.meshgrid(np.fft.fftfreq(size) * size, np.fft.fftfreq(size) * size, indexing='ij')
    f = np.hypot(fx * stretch, fy)
    f[0, 0] = 1
    spectrum = np.fft.fft2(rng.normal(size=(size, size))) * f ** (-beta / 2) * (f > 2)
    v = np.fft.ifft2(spectrum).real
    return v / v.std()


def surface():
    ice = np.asarray(Image.open(HERE / 'source-ice.webp').convert('RGB'), np.float32) / 255
    ice = tile(ice @ np.array([.30, .45, .25], 'f'), 128)
    ice = cv2.resize(ice, (1024, 1024), interpolation=cv2.INTER_AREA if ice.shape[0] > 1024 else cv2.INTER_CUBIC)
    broad = cv2.GaussianBlur(np.pad(ice, 200, 'wrap'), (0, 0), 90)[200:-200, 200:-200]
    ice = np.clip(.42 + (ice - broad) * 1.15 + (broad - broad.mean()) * .45, 0, 1)
    grain = field(1024, 1.5, 3) * .6 + field(1024, 2.6, 4, 2.2) * .6
    # Frost grows as needles from the joints: ridged noise, thresholded softly.
    ridged = 1 - np.abs(field(1024, 2.7, 9)) * .9
    frost = np.clip(.45 * ridged + .28 * field(1024, 1.7, 12) * .5 + .30, 0, 1)
    out = np.dstack([ice, np.clip(.5 + grain * .16, 0, 1), frost])
    Image.fromarray(np.uint8(out * 255 + .5)).save(OUT / 'surface.webp', quality=90, method=6)


def planet():
    source = np.asarray(Image.open(HERE / 'clouds.png').convert('RGB'), np.float32)
    h, w = source.shape[:2]
    left = int(w * .47)
    half = np.take(source, np.arange(left, left + w // 2) % w, axis=1)
    half = cv2.resize(half, (1024, 704), interpolation=cv2.INTER_AREA)
    luma = half @ np.array([.21, .72, .07], 'f')
    half = luma[..., None] + (half - luma[..., None]) * .92
    Image.fromarray(np.uint8(np.clip(half, 0, 255))).save(OUT / 'planet.webp', quality=92, method=6)


if __name__ == '__main__':
    panorama()
    surface()
    planet()
