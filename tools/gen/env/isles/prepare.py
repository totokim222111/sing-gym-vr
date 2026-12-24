"""Pictures of the sky islands: far plate, cloud sea tile and brushwork tile.

panorama.webp  linear in azimuth and elevation (-14..46 degrees), two 180 degree paintings joined.
clouds.webp    tiling 120 m of cloud tops: R height, G sunlight, B moonlight, self shadow included.
detail.webp    tiling brushwork: R stone, G cliff, B leaves. Mid grey is neutral.
Run from any directory: python tools/gen/env/isles/prepare.py [plate] [clouds] [detail]
Then: python tools/gen/env/budget-textures.py isles
"""
from pathlib import Path
import sys

import cv2
import numpy as np
from numba import njit, prange
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/isles'
WIDTH, LOW, HIGH, ROWS = 5120, -14., 46., 864
SUN, MOON = np.array([-.56, .62, .55]), np.array([-.5226, .4540, -.7216])   # Same as light.ts.


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def plate():
    front, rear = (np.asarray(Image.open(HERE / f'source-{n}.webp').convert('RGB'), np.float32) / 255 for n in ('front', 'rear'))
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180, HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))

    def warp(image, centre, horizon):
        h, w = image.shape[:2]
        x = (((azimuth - centre + 180) % 360 - 180) / 192 + .5) * w - .5
        y = (horizon - elevation / 60.5) * h - .5
        return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)

    one, two = warp(front, 0, .762), warp(rear, 180, .749)
    # Bring both paintings to the same sky, row by row, then dissolve between them.
    for side in (-90, 90):
        column = np.abs(azimuth[0] - side) < 6
        rows = [cv2.GaussianBlur(np.repeat(np.median(im[:, column], axis=1)[:, None], 3, 1), (1, 151), 34)[:, 0] for im in (one, two)]
        ratio = np.clip((rows[0] + .02) / (rows[1] + .02), .6, 1.7)[:, None]
        reach = (1 - smooth(0, 70, np.abs(azimuth[0] - side)))[None, :, None]
        one, two = one * ratio ** (-.5 * reach), two * ratio ** (.5 * reach)
    seam = 90 - np.abs(azimuth)
    wave = 1.4 * np.sin(elevation * .55) + .9 * np.sin(elevation * 1.3 + 1)
    weight = smooth(-3.2, 3.2, seam + wave)[..., None]
    image = np.clip(two + (one - two) * weight, 0, 1)
    # A softer, deeper sky than the raw painting; the centre of the front stays calm.
    luma = (image @ np.array([.2126, .7152, .0722], 'f'))[..., None]
    image = luma + (image - luma) * .84
    calm = np.exp(-(azimuth / 17) ** 2) * smooth(-1, 3, elevation) * (1 - smooth(16, 32, elevation))
    image += (np.array([.50, .725, .885], 'f') - image) * (.42 * calm)[..., None]
    image = image * np.array([.985, .955, .93], 'f')
    image += np.random.default_rng(5).normal(0, .35 / 255, image.shape)
    Image.fromarray(np.uint8(np.clip(image * 255 + .5, 0, 255))).save(OUT / 'panorama.webp', quality=93, method=6)


def noise(n, cells, seed, octaves=4, gain=.5):
    """Periodic gradient-free noise, 0..1."""
    rng, total, amount, norm = np.random.default_rng(seed), np.zeros((n, n), 'f'), 1., 0.
    for _ in range(octaves):
        grid = rng.random((cells, cells)).astype('f')
        big = cv2.resize(np.pad(grid, 2, mode='wrap'), None, fx=n / cells, fy=n / cells, interpolation=cv2.INTER_CUBIC)
        m = int(round(2 * n / cells))
        total += amount * big[m:m + n, m:m + n]
        norm += amount
        amount *= gain
        cells *= 2
    total /= norm
    return (total - total.min()) / (total.max() - total.min())


@njit(cache=False)
def puff(height, xs, ys, rs, sink, squash):
    n = height.shape[0]
    base = height.copy()
    for k in range(len(xs)):
        x, y, r = xs[k], ys[k], rs[k]
        c = base[int(y) % n, int(x) % n] - sink * r * squash
        for j in range(int(y - r), int(y + r) + 1):
            for i in range(int(x - r), int(x + r) + 1):
                q = 1 - ((i - x) ** 2 + (j - y) ** 2) / (r * r)
                if q > 0:
                    h = c + squash * r * q ** .5
                    a, b = j % n, i % n
                    if h > height[a, b]:
                        height[a, b] = h


@njit(parallel=True, cache=False)
def shade(height, d, steps, soft):
    """March towards the light over the tile. Heights and steps are in pixels."""
    n = height.shape[0]
    out = np.zeros((n, n), np.float32)
    flat = (d[0] ** 2 + d[2] ** 2) ** .5
    dx, dz, rise = d[0] / flat, d[2] / flat, d[1] / flat
    for j in prange(n):
        for i in range(n):
            clear, t = 1., 2.
            for _ in range(steps):
                gap = height[j, i] + rise * t - height[int(j + dz * t) % n, int(i + dx * t) % n]
                clear = min(clear, .5 + soft * gap / t)
                if clear <= 0:
                    break
                t *= 1.12
            out[j, i] = max(0., clear)
    return out


def clouds(n=1024, metres=120.):
    px = n / metres
    cover = noise(n, 4, 3, 3, .45)
    level = np.quantile(cover, .27)
    mass = np.clip((cover - level) / (cover.max() - level), 0, 1)
    height = (4.6 * mass ** .62 * px).astype('f')
    rng = np.random.default_rng(12)
    for radius, count, sink in ((8.5, 70, .55), (5.2, 260, .46), (3.1, 760, .42), (1.7, 1500, .45), (.9, 2200, .5)):
        xs, ys = rng.random(count) * n, rng.random(count) * n
        keep = mass[ys.astype(int), xs.astype(int)] > .035 + .02 * radius
        xs, ys = xs[keep], ys[keep]
        rs = radius * px * (.62 + .6 * rng.random(len(xs))) * (.55 + .45 * mass[ys.astype(int), xs.astype(int)] ** .4)
        puff(height, xs, ys, rs, sink, .80)
    height = cv2.GaussianBlur(np.pad(height, 16, mode='wrap'), (0, 0), 1.3)[16:-16, 16:-16]
    top = height.max()
    print('cloud top', round(top / px, 2), 'm')
    wrapped = np.pad(height, 1, mode='wrap')
    gx, gz = (wrapped[1:-1, 2:] - wrapped[1:-1, :-2]) / 2, (wrapped[2:, 1:-1] - wrapped[:-2, 1:-1]) / 2
    normal = np.stack([-gx, np.ones_like(gx) * 1.15, -gz], -1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    open_sky = np.clip(1 + (height - cv2.GaussianBlur(np.pad(height, 128, mode='wrap'), (0, 0), 20)[128:-128, 128:-128]) / (4.2 * px), .35, 1.5) / 1.5

    def light(d):
        d = d / np.linalg.norm(d)
        lit = np.clip((normal @ d + .35) / 1.35, 0, 1) * smooth(.0, 1., shade(height, d, 34, 2.1))
        spread = cv2.GaussianBlur(np.pad(lit, 64, mode='wrap').astype('f'), (0, 0), 7)[64:-64, 64:-64]    # Light scatters inside the cloud.
        return np.clip((lit * .72 + spread * .28) * (.45 + .72 * open_sky), 0, 1)

    data = np.stack([height / top, light(SUN), light(MOON)], -1)
    Image.fromarray(np.uint8(np.clip(data * 255 + .5, 0, 255))).save(OUT / 'clouds.webp', quality=88, method=6)


def dabs(n, count, length, width, angle, spread, tone, seed, base=None, leaf=False):
    """Overlapping brush marks on a tile. Later marks cover earlier ones."""
    rng = np.random.default_rng(seed)
    image = np.full((n, n), .5, 'f') if base is None else base.astype('f').copy()
    for _ in range(count):
        l, w = length * (.5 + rng.random()), width * (.6 + .8 * rng.random())
        a, x, y = angle + rng.normal() * spread, rng.random() * n, rng.random() * n
        value = float(np.clip(image[int(y), int(x)] + rng.normal() * tone, 0, 1))
        for ox in ((0, n) if x < l else (0, -n) if x > n - l else (0,)):
            for oy in ((0, n) if y < l else (0, -n) if y > n - l else (0,)):
                box = ((x + ox, y + oy), (l, w), np.degrees(a))
                if leaf:
                    cv2.ellipse(image, box, value, -1, cv2.LINE_AA)
                else:
                    points = cv2.boxPoints(box)
                    points += rng.normal(0, w * .16, points.shape)
                    cv2.fillConvexPoly(image, np.int32(points * 16), value, cv2.LINE_AA, 4)
    return image


def level(x, contrast):
    """Same mean everywhere, so the tile does not show from afar."""
    wide = cv2.GaussianBlur(np.pad(x, 256, mode='wrap').astype('f'), (0, 0), 70)[256:-256, 256:-256]
    x = x - wide
    return np.clip(.5 + x / (x.std() * 2) * contrast, 0, 1)


def detail(n=1024):
    stone = noise(n, 5, 21, 6, .62) * .55 + noise(n, 90, 22, 3, .7) * .45
    stone = dabs(n, 1500, 70, 30, .3, 1.6, .06, 1, stone)
    stone = stone * .7 + .3 * (noise(n, 64, 23, 4, .7))
    pits = noise(n, 128, 31, 2, .6)
    stone -= .24 * smooth(.74, .88, pits)
    cliff = noise(n, 6, 41, 4, .5)
    cliff = dabs(n, 1500, 210, 62, 1.45, .22, .16, 4, cliff)
    cliff = dabs(n, 3000, 90, 26, 1.40, .30, .13, 5, cliff)
    cliff = dabs(n, 1500, 40, 12, .1, .35, .10, 6, cliff)
    leaf = noise(n, 10, 51, 4, .6)
    leaf = dabs(n, 6500, 44, 20, .8, 1.5, .17, 7, leaf, True)
    leaf = dabs(n, 9000, 24, 11, .8, 1.5, .17, 8, leaf, True)
    data = np.stack([level(stone, .34), level(cliff, .38), level(leaf, .40)], -1)
    Image.fromarray(np.uint8(data * 255 + .5)).save(OUT / 'detail.webp', quality=88, method=6)


if __name__ == '__main__':
    jobs = {'plate': plate, 'clouds': clouds, 'detail': detail}
    for name in sys.argv[1:] or jobs:
        jobs[name]()
        print(name, flush=True)
