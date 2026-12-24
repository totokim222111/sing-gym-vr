"""Pictures of the undersea station.

surface.webp   1024 px tile. Red: rock and crust relief, green: coral polyps, blue: their mean, which keeps the
               colour subsampling of WebP from mixing the two.
caustic.webp   512 px tile, grey. Light focused by the waves, stored as a square root.
panorama.webp  what stands beyond the modelled reef, as brightness against the open water (grey .5 = plain water).
               The colour of the water itself comes from light.ts, so the plate and every modelled thing sink into
               exactly the same blue. Linear in azimuth and elevation (LOW..HIGH degrees), two paintings joined.
Run from any directory: python tools/gen/env/abyss/prepare.py [surface|panorama]
Then: python tools/gen/env/budget-textures.py abyss
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/abyss'
SIZE = 1024
WIDTH, LOW, HIGH, ROWS = 4096, -12., 48., 640
COVER = 200.


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cloud(size, beta, seed, low=1, high=400):
    """Periodic noise with a power-law spectrum, unit variance."""
    rng = np.random.default_rng(seed)
    f = np.fft.fftfreq(size) * size
    r = np.hypot(*np.meshgrid(f, f))
    gain = np.where((r >= low) & (r <= high), np.maximum(r, 1) ** -beta, 0)
    field = np.fft.ifft2(np.fft.fft2(rng.normal(size=(size, size))) * gain).real
    return field / field.std()


def cells(size, count, seed, jitter=.9):
    """Distances to the nearest and second nearest of a jittered lattice of points, periodic."""
    rng = np.random.default_rng(seed)
    gy, gx = np.mgrid[0:count, 0:count]
    px = (gx + .5 + (rng.random((count, count)) - .5) * jitter + .5 * (gy % 2)) % count
    py = gy + .5 + (rng.random((count, count)) - .5) * jitter
    y, x = np.mgrid[0:size, 0:size] / size * count
    one, two = np.full((size, size), 9.), np.full((size, size), 9.)
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            i, j = (np.floor(y).astype(int) + dy) % count, (np.floor(x).astype(int) + dx) % count
            ex = (px[i, j] - x + count / 2) % count - count / 2
            ey = (py[i, j] - y + count / 2) % count - count / 2
            d = np.hypot(ex, ey)
            two = np.where(d < one, one, np.minimum(two, d))
            one = np.minimum(one, d)
    return one, two


def caustics(size, seed):
    """Send light down through a periodic swell and count where it lands."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size] / size
    sx, sy = np.zeros((size, size)), np.zeros((size, size))
    for _ in range(46):
        k = np.array([0, 0])
        while not 4 <= np.hypot(*k) <= 13:
            k = rng.integers(-13, 14, 2)
        q = np.hypot(*k)
        phase = 2 * np.pi * (k[0] * x + k[1] * y + rng.random())
        slope = np.cos(phase) * q ** -1.15
        sx += slope * k[0] / q
        sy += slope * k[1] / q
    # The slopes are smooth, so a finer set of rays can be read between them.
    deep, times = .0270, 7
    n = size * times

    def finer(field):
        pad = cv2.copyMakeBorder(field.astype('f'), 4, 4, 4, 4, cv2.BORDER_WRAP)
        return cv2.resize(pad, None, fx=times, fy=times, interpolation=cv2.INTER_CUBIC)[4 * times:-4 * times, 4 * times:-4 * times]

    line = (np.arange(n) + .5) / times
    u, v = (line[None] + finer(sx) * deep * size) % size, (line[:, None] + finer(sy) * deep * size) % size
    land = np.zeros(size * size)
    iu, iv = np.floor(u).astype(int) % size, np.floor(v).astype(int) % size
    fu, fv = u - iu, v - iv
    for a in (0, 1):
        for b in (0, 1):
            w = (fu if a else 1 - fu) * (fv if b else 1 - fv)
            land += np.bincount((((iv + b) % size) * size + (iu + a) % size).ravel(), w.ravel(), size * size)
    land = land.reshape(size, size) / (n / size) ** 2
    pad = cv2.copyMakeBorder(land.astype('f'), 16, 16, 16, 16, cv2.BORDER_WRAP)
    land = cv2.GaussianBlur(pad, (0, 0), 1.5)[16:-16, 16:-16]
    # Square root keeps the fine threads inside eight bits; the shader squares it again.
    return np.sqrt(np.clip(land / 5.5, 0, 1))


def surface():
    broad, fine = cloud(SIZE, 1.25, 3, 2, 60), cloud(SIZE, .75, 9, 24, 420)
    one, two = cells(SIZE, 13, 21)
    crack = np.clip((two - one) * 3.2, 0, 1)
    pits, _ = cells(SIZE, 46, 5)
    rock = broad * .42 + fine * .34 + (crack - .7) * 1.1 - 1.2 * np.exp(-(pits / .24) ** 2)
    rock = np.clip(.5 + (rock - rock.mean()) / rock.std() * .19, 0, 1)
    a, b = cells(SIZE, 34, 77, .62)
    wall = 1 - smooth(.0, .30, b - a)
    mouth = np.exp(-(a / .17) ** 2)
    polyp = np.clip(.62 + .30 * wall - .55 * mouth + .06 * cloud(SIZE, .6, 31, 60, 420), 0, 1)
    pack = np.stack([rock, polyp, (rock + polyp) / 2], -1)
    Image.fromarray(np.uint8(pack * 255 + .5)).save(OUT / 'surface.webp', quality=88, method=6)
    light = cv2.resize(caustics(SIZE, 12).astype('f'), (512, 512), interpolation=cv2.INTER_AREA)
    Image.fromarray(np.uint8(light * 255 + .5)).convert('RGB').save(OUT / 'caustic.webp', quality=93, method=6)


def panorama():
    front, rear = (np.asarray(Image.open(HERE / f'source-{n}.webp').convert('RGB'), np.float32) / 255 for n in ('front', 'rear'))
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180,
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))

    def layer(image, centre):
        """Paint divided by its own water: only the shapes stay."""
        h, w = image.shape[:2]
        luma = (image ** 2.2) @ np.array([.2126, .7152, .0722], 'f')
        water = np.exp(cv2.GaussianBlur(np.log(luma + .002), (0, 0), h * .30, borderType=cv2.BORDER_REPLICATE))
        shape = np.log((luma + .002) / water)
        x = (((azimuth - centre + 180) % 360 - 180) / COVER + .5) * w - .5
        y = (1 - (elevation - LOW) / 66.) * h - .5
        return cv2.remap(shape, x.astype('f'), y.astype('f'), cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE), x / w

    one, xa = layer(front, 0)
    two, _ = layer(rear, 180)
    inside = np.minimum(xa, 1 - xa) * COVER
    plate = two + (one - two) * smooth(3, 17, inside)
    plate *= 1 - smooth(34, 46, elevation)
    value = np.clip(.5 + plate * .28, 0, 1)
    value += np.random.default_rng(5).normal(0, .4 / 255, value.shape)
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.uint8(np.clip(value, 0, 1) * 255 + .5)).convert('RGB').save(OUT / 'panorama.webp', quality=92, method=6)


if __name__ == '__main__':
    what = sys.argv[1:] or ['surface', 'panorama']
    if 'surface' in what:
        surface()
    if 'panorama' in what:
        panorama()
