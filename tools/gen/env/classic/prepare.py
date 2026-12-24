"""Pictures of the balloon station: far plates, cloud banks, cloud sea tile and surface tile.

panorama.webp / night.webp  linear in azimuth and elevation (-7..44 degrees), two 190 degree paintings joined.
banks.webp    five cumulus clouds cut from a green sheet, packed with alpha (cells are printed and kept in banks.json).
sea.webp      tiling cloud tops: R height, G sunlight, B moonlight, self shadow included.
surface.webp  tiling: R stains, G fibre and grit, B crumpled cloth. Mid grey is neutral.
Run from any directory: python tools/gen/env/classic/prepare.py [plates] [banks] [sea] [surface]
Then: python tools/gen/env/budget-textures.py classic
"""
from pathlib import Path
import json
import sys

import cv2
import numpy as np
from numba import njit, prange
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/classic'
WIDTH, LOW, HIGH, ROWS = 4608, -7., 44., 728


def bearing(azimuth, elevation):   # Same as plan.ts.
    a, e = np.radians(azimuth), np.radians(elevation)
    return np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])


SUN, MOON = bearing(-56, 32), bearing(35, 24)
SPAN = 150.    # Metres of the sea tile, plan.ts SEA.span.


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(n, cells, seed, octaves=4, gain=.5):
    """Periodic value noise, 0..1."""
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


def sea(n=1024):
    big = n * 2    # Work at twice the size; the reduction keeps the billow edges clean.
    px = big / SPAN
    cover = noise(big, 5, 7, 4, .46)
    level = np.quantile(cover, .12)
    mass = np.clip((cover - level) / (cover.max() - level), 0, 1)
    height = ((9.5 * mass ** .8 + 1.6 * noise(big, 9, 8, 4, .5)) * px).astype('f')
    rng = np.random.default_rng(12)
    for radius, count, sink in ((15., 34, .5), (9., 130, .45), (5.2, 460, .42), (3., 1500, .42), (1.7, 3600, .5), (.95, 5000, .62)):
        xs, ys = rng.random(count) * big, rng.random(count) * big
        keep = mass[ys.astype(int), xs.astype(int)] > .004 * radius - .01
        xs, ys = xs[keep], ys[keep]
        rs = radius * px * (.62 + .6 * rng.random(len(xs))) * (.5 + .5 * mass[ys.astype(int), xs.astype(int)] ** .4)
        puff(height, xs, ys, rs, sink, .82)
    height = cv2.GaussianBlur(np.pad(height, 16, mode='wrap'), (0, 0), 1.6)[16:-16, 16:-16]
    top = height.max()
    print('cloud top', round(top / px, 2), 'm')
    wrapped = np.pad(height, 1, mode='wrap')
    gx, gz = (wrapped[1:-1, 2:] - wrapped[1:-1, :-2]) / 2, (wrapped[2:, 1:-1] - wrapped[:-2, 1:-1]) / 2
    normal = np.stack([-gx, np.ones_like(gx) * 1.05, -gz], -1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)

    def wide(field, sigma):
        pad = int(sigma * 4)
        return cv2.GaussianBlur(np.pad(field, pad, mode='wrap').astype('f'), (0, 0), sigma)[pad:-pad, pad:-pad]
    open_sky = np.clip(1 + (height - wide(height, 5 * px)) / (9 * px), .25, 1.5) / 1.5
    creases = np.clip(1 + (height - wide(height, .8 * px)) / (1.5 * px), .45, 1.25)

    def light(d):
        lit = np.clip((normal @ d + .30) / 1.30, 0, 1) * smooth(.0, 1., shade(height, d.astype('f'), 40, 2.0))
        spread = wide(lit, .8 * px) * .55 + wide(lit, 3 * px) * .45    # Light scatters inside the cloud.
        return np.clip((lit * .46 + spread * .54) * (.40 + .78 * open_sky) * (.55 + .45 * creases), 0, 1)

    data = np.stack([height / top, light(SUN), light(MOON)], -1).astype('f')
    data = cv2.resize(np.pad(data, ((8, 8), (8, 8), (0, 0)), mode='wrap'), (n + 8, n + 8), interpolation=cv2.INTER_AREA)[4:-4, 4:-4]
    Image.fromarray(np.uint8(np.clip(data * 255 + .5, 0, 255))).save(OUT / 'sea.webp', quality=88, method=6)

COVER = 190.    # Degrees across one painting; pixels are square.
HORIZON = {'front': 983., 'rear': 931., 'front-night': 1001., 'rear-night': 966.}    # Row where the painted sea ends.


def plate(suffix, target):
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180, HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))

    def warp(name, centre):
        image = np.asarray(Image.open(HERE / f'source-{name}{suffix}.webp').convert('RGB'), np.float32) / 255
        h, w = image.shape[:2]
        x = (((azimuth - centre + 180) % 360 - 180) / COVER + .5) * w - .5
        y = HORIZON[name + suffix] - (elevation + .45) * w / COVER
        return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)

    one, two = warp('front', 0), warp('rear', 180)
    # Bring both paintings to the same sky, row by row, then dissolve between them.
    for side in (-90, 90):
        column = np.abs(azimuth[0] - side) < 4
        rows = [cv2.GaussianBlur(np.repeat(np.median(im[:, column], axis=1)[:, None], 3, 1), (1, 151), 34)[:, 0] for im in (one, two)]
        ratio = np.clip((rows[0] + .02) / (rows[1] + .02), .6, 1.7)
        reach = (1 - smooth(0, 70, np.abs(azimuth[0] - side)))[None, :, None]
        # Hue is matched on open sky only: tinted clouds would look ill.
        def match(im, power):
            open_air = smooth(.0, .22, im[..., 2:] - im[..., :1]) * .85 + .15
            grey = ratio.mean(1, keepdims=True)
            return im * ((grey[:, None] + open_air * (ratio[:, None] - grey[:, None])) ** (power * reach))
        one, two = match(one, -.5), match(two, .5)
    wave = .8 * np.sin(elevation * .55) + .5 * np.sin(elevation * 1.3 + 1)
    weight = smooth(-3.4, 3.4, 90 - np.abs(azimuth) + wave)[..., None]
    image = np.clip(two + (one - two) * weight, 0, 1)
    if not suffix:
        # Morning, not evening: the yellow at the edge of the painting is taken back a little.
        luma = (image @ np.array([.2126, .7152, .0722], 'f'))[..., None]
        warm = smooth(.02, .30, image[..., :1] - image[..., 2:])
        image += (luma * np.array([1.05, 1., .93], 'f') - image) * .45 * warm
    # The centre of the front stays calm, a little plainer than its surroundings.
    calm = np.exp(-(azimuth / 13) ** 2) * smooth(-2.6, .3, elevation) * (1 - smooth(10, 24, elevation))
    rows = cv2.GaussianBlur(np.median(image[:, WIDTH // 2 - 260:WIDTH // 2 + 260], axis=1)[:, None], (1, 61), 14)
    image += (rows * (.94 if not suffix else .85) - image) * (.55 * calm)[..., None]
    # One flat colour a row at the top, where the shader takes over.
    top = np.median(image[:14].reshape(-1, 3), axis=0)
    image += (top - image) * smooth(32, 42.5, elevation)[..., None]
    print(target, 'top (sRGB) #' + ''.join(f'{round(float(c) * 255):02x}' for c in top),
          'horizon #' + ''.join(f'{round(float(c) * 255):02x}' for c in np.median(image[int(44 / 51 * ROWS) - 22].reshape(-1, 3), axis=0)))
    image += np.random.default_rng(5).normal(0, .32 / 255, image.shape)
    Image.fromarray(np.uint8(np.clip(image * 255 + .5, 0, 255))).save(OUT / target, quality=93, method=6)


def plates():
    plate('', 'panorama.webp')
    plate('-night', 'night.webp')


def outline(mask, sides=12, margin=4):
    """Smallest twelve-sided figure around a cloud, x to the right and y up, 0..1: empty corners cost no blending."""
    h, w = mask.shape
    ys, xs = np.nonzero(mask)
    points = np.stack([xs + .5, h - ys - .5], 1).astype(float)
    shape = [(0., 0.), (w, 0.), (w, h), (0., h)]
    for k in range(sides):
        n = np.array([np.cos(2 * np.pi * (k + .5) / sides), np.sin(2 * np.pi * (k + .5) / sides)])
        limit, cut = (points @ n).max() + margin, []
        for i, a in enumerate(shape):
            b = shape[(i + 1) % len(shape)]
            da, db = np.dot(a, n) - limit, np.dot(b, n) - limit
            if da <= 0:
                cut.append(a)
            if da * db < 0:
                t = da / (da - db)
                cut.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        shape = cut
    return [[round(x / w, 4), round(y / h, 4)] for x, y in shape]


def banks(width=1536, height=768, keep=1280):
    sheet = np.asarray(Image.open(HERE / 'source-banks.webp').convert('RGB'), np.float32) / 255
    excess = sheet[..., 1] - np.maximum(sheet[..., 0], sheet[..., 2])
    alpha = 1 - smooth(.05, .82, excess)
    clean = sheet.copy()
    clean[..., 1] = np.minimum(sheet[..., 1], np.maximum(sheet[..., 0], sheet[..., 2]))
    # Shade is blue grey: green light of the sheet and stray violet are both taken out.
    middle = clean.mean(2, keepdims=True)
    clean = middle + (clean - middle) * .55 + middle * np.array([-.018, -.012, .030], 'f') * (1 - smooth(.55, .92, middle))
    # The colour of a half covered pixel is the cloud's own, without the sheet.
    clean = np.clip(clean / np.maximum(alpha, .35)[..., None] * np.where(alpha < .99, .98, 1)[..., None], 0, 1)
    solid = np.uint8(alpha > .5)
    count, label, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(solid, np.ones((9, 9), np.uint8)))
    boxes = sorted((s[0], s[1], s[2], s[3]) for s in stats[1:] if s[4] > 20000)
    assert len(boxes) == 5, boxes
    atlas = np.zeros((height, width, 4), 'f')
    cells = []
    for (x, y, w, h), (ax, ay, scale) in zip(boxes, ((4, 4, .755), (404, 500, .68), (404, 4, .735), (1140, 4, 1.2), (1036, 500, .52))):
        x0, y0, x1, y1 = max(0, x - 6), max(0, y - 6), min(sheet.shape[1], x + w + 6), min(sheet.shape[0], y + h + 6)
        a = alpha[y0:y1, x0:x1]
        c = clean[y0:y1, x0:x1]
        # Spread cloud colour outwards, so filtering never meets the empty sheet.
        near = cv2.GaussianBlur(a, (0, 0), 6)[..., None]
        spread = cv2.GaussianBlur(c * a[..., None], (0, 0), 6) / np.maximum(near, 1e-3)
        c = spread + (c - spread) * smooth(.5, .95, a)[..., None]
        size = (round((x1 - x0) * scale), round((y1 - y0) * scale))
        assert ax + size[0] <= width - 2 and ay + size[1] <= height - 2, (ax, ay, size)
        tile = cv2.resize(np.dstack([c, a]), size, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
        atlas[ay:ay + size[1], ax:ax + size[0]] = np.clip(tile, 0, 1)
        cells.append({'cell': [round(v, 5) for v in (ax / width, 1 - (ay + size[1]) / height, size[0] / width, size[1] / height)],
                      'outline': outline(tile[..., 3] > .012)})
    (HERE.parents[3] / 'src/environments/classic/banks.json').write_text(json.dumps(cells) + '\n')
    print([len(c['outline']) for c in cells], 'corners')
    filled = atlas[..., 3:] > .004
    atlas[..., :3] = np.where(filled, atlas[..., :3], .72)
    Image.fromarray(np.uint8(atlas * 255 + .5), 'RGBA').resize((keep, keep // 2), Image.Resampling.LANCZOS).save(OUT / 'banks.webp', quality=90, alpha_quality=92, method=6, exact=True)


def surface(n=512):
    def level(x, contrast):
        wide = cv2.GaussianBlur(np.pad(x, 256, mode='wrap').astype('f'), (0, 0), 60)[256:-256, 256:-256]
        x = x - wide
        return np.clip(.5 + x / (x.std() * 2) * contrast, 0, 1)
    stain = noise(n, 4, 21, 6, .60)
    fibre = np.zeros((n, n), 'f')
    for cells, gain, seed in ((40, .5, 31), (90, .35, 32), (170, .25, 33)):    # Long threads along v.
        grid = np.random.default_rng(seed).random((8, cells)).astype('f')
        fibre += gain * cv2.resize(np.pad(grid, 2, mode='wrap'), None, fx=n / cells, fy=n / 8, interpolation=cv2.INTER_CUBIC)[int(2 * n / 8):int(2 * n / 8) + n, int(round(2 * n / cells)):int(round(2 * n / cells)) + n]
    fibre = fibre * .7 + .3 * noise(n, 64, 34, 3, .7)
    crumple = 0
    for cells, gain, seed in ((5, 1., 41), (9, .7, 42), (17, .4, 43)):    # Creases are where the noise changes sign.
        crumple = crumple + gain * np.abs(noise(n, cells, seed, 2, .4) - .5)
    data = np.stack([level(stain, .36), level(fibre, .36), level(crumple, .36)], -1)
    Image.fromarray(np.uint8(data * 255 + .5)).save(OUT / 'surface.webp', quality=88, method=6)



if __name__ == '__main__':
    jobs = {k: globals()[k] for k in ('plates', 'banks', 'sea', 'surface') if k in globals()}
    for name in sys.argv[1:] or jobs:
        jobs[name]()
        print(name, flush=True)
