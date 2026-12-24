"""Pictures of the hanging city: far plate, zenith, cloud tile and surface tile.

panorama.webp, night.webp    elevation -9..45 degrees; the front gets more columns than the rear (plan.json, sky.ts undoes it)
zenith.webp, zenith-night    everything above, projected on a plane around the vertical (kit/zenith.ts)
clouds.webp                  tiling 120 m of cloud tops: R height, G sunlight, B glow of the city at night
detail.webp                  tiling grain: R concrete, G brushed streaks and grime, B leaves. Mid grey is neutral.
Run after city.py: python tools/gen/env/inverted/prepare.py [plates] [clouds] [detail]
"""
from pathlib import Path
import json
import sys

import cv2
import numpy as np
from numba import njit, prange
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = ROOT / 'public/environments/inverted'
PLAN = json.loads((ROOT / 'src/environments/inverted/plan.json').read_text())
sys.path.insert(0, str(HERE))
SUN, MOON = (np.array(PLAN[k]) / np.linalg.norm(PLAN[k]) for k in ('sun', 'moon'))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4).astype('f')


def encode(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)


def shoulder(c, knee=.62):
    """Leave the lower tones alone and bend the rest below white."""
    over = np.maximum(0, c - knee)
    return np.minimum(c, knee) + over / (1 + over / (1 - knee))


def haze(d, night):
    """Air in front of the city. The same law runs in light.ts."""
    y = np.clip(d[..., 1], 0, 1)
    flat = np.maximum(1e-5, np.hypot(d[..., 0], d[..., 2]))
    s = (d[..., 0] * SUN[0] + d[..., 2] * SUN[2]) / flat / np.hypot(SUN[0], SUN[2])
    warm = (np.maximum(0, .5 + .5 * s) ** 5)[..., None]
    high = smooth(.02, .62, y)[..., None]
    if night:
        low = np.array([.022, .036, .078]) + warm * 0
        return (low + (np.array([.018, .025, .050]) - low) * high).astype('f')
    low = np.array([.300, .500, .765]) + (np.array([.985, .770, .500]) - np.array([.300, .500, .765])) * warm
    top = np.array([.120, .245, .480]) + (np.array([.330, .360, .440]) - np.array([.120, .245, .480])) * warm
    return (low + (top - low) * high).astype('f')


def sky(d, night):
    """The painted morning below the city's edge."""
    front, rear = (linear(np.asarray(Image.open(HERE / f'source-{n}.webp').convert('RGB'), np.float32) / 255) for n in ('front', 'rear'))
    az, el = np.degrees(np.arctan2(d[..., 0], -d[..., 2])), np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1)))
    centre = np.degrees(np.arctan2(SUN[0], -SUN[2])) + 26

    def warp(image, c, horizon):
        h, w = image.shape[:2]
        x = (((az - c + 180) % 360 - 180) / 192 + .5) * w - .5
        y = (horizon - el / 62) * h - .5
        return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    one, two = warp(front, 0, .690), warp(rear, centre, .712)
    # Both paintings meet in one tone, row by row, at the sides.
    seams = (-94.3, 85.8)
    for side in seams:
        near = np.exp(-((((az - side + 180) % 360) - 180) / 3.5) ** 2)
        def tone(im):
            total = (im * near[..., None]).sum(1) / np.maximum(1e-6, near.sum(1))[:, None]
            return cv2.GaussianBlur(np.repeat(total[:, None].astype('f'), 3, 1), (1, 61), 12)
        ratio = np.clip((tone(one)[:, :1] + .01) / (tone(two)[:, :1] + .01), .35, 2.8)
        reach = (1 - smooth(0, 62, np.abs(((az - side + 180) % 360) - 180)))[..., None]
        one, two = one * ratio ** (-.5 * reach), two * ratio ** (.5 * reach)
    inside = smooth(seams[0] - 1.4, seams[0] + 1.4, az) * (1 - smooth(seams[1] - 1.4, seams[1] + 1.4, az))
    image = two + (one - two) * inside[..., None]
    luma = (image @ np.array([.2126, .7152, .0722], 'f'))[..., None]
    if night:
        # Cloud is what holds red. Above it stays deep air; the city's lamps warm the tops from overhead.
        cloud = smooth(.10, .62, image[..., :1] / np.maximum(.03, image[..., 2:]) * .8) * smooth(.04, .5, luma)
        toward = np.clip(d @ MOON.astype('f'), -1, 1)[..., None]
        shape = np.clip(luma / 0.8, 0, 1.1) ** 1.5
        silver = np.array([.115, .150, .235]) * shape * (.45 + 1.5 * np.maximum(0, toward) ** 5)
        glow = np.array([.105, .070, .040]) * shape * .55
        deep = np.array([.012, .021, .048]) + np.array([.030, .044, .078]) * np.exp((toward - 1) * 9)
        below = smooth(1.2, -.4, el)[..., None]
        return (deep + (silver + glow) * (cloud * (1 - below) + below)).astype('f')
    image = luma + (image - luma) * .90
    return image.astype('f')


def compose(name, dirs, night):
    data = np.load(ROOT / f'.local/inverted-city-{name}.npz')
    d = dirs / np.linalg.norm(dirs, axis=-1, keepdims=True)
    surface, seen = data['night' if night else 'day'], data['seen']
    surface = cv2.resize(surface, d.shape[1::-1], interpolation=cv2.INTER_CUBIC) if surface.shape[:2] != d.shape[:2] else surface
    seen = cv2.resize(seen, d.shape[1::-1], interpolation=cv2.INTER_CUBIC) if seen.shape[:2] != d.shape[:2] else seen
    covered, clear = seen[..., :1], seen[..., 1:]
    air = haze(d, night)
    city = surface + air * np.maximum(0, covered - clear)
    el = np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1)))[..., None]
    if name == 'panorama':
        # The picture's own sky takes over from the haze towards the horizon.
        veil = smooth(8.5, 2.0, el) * .92
        behind = sky(d, night)
        behind = air + (behind - air) * smooth(11, 4, el)
        city = city + (behind * covered - city) * veil * smooth(.03, .45, np.maximum(0, covered - clear))
    else:
        behind = air
    image = city + behind * (1 - covered)
    return shoulder(image, .55 if night else .66)


def save(name, image, quality):
    image = encode(image) + np.random.default_rng(5).normal(0, .30 / 255, image.shape)
    Image.fromarray(np.uint8(np.clip(image * 255 + .5, 0, 255))).save(OUT / (name + '.webp'), quality=quality, method=6)
    print(name, round((OUT / (name + '.webp')).stat().st_size / 1e6, 2), 'MB', flush=True)


def plates():
    from city import cap_dirs, panorama_dirs
    for name, make, files, quality in (('panorama', panorama_dirs, ('panorama', 'night'), 76), ('zenith', cap_dirs, ('zenith', 'zenith-night'), 78)):
        dirs = make(1)[0]
        for night, file in enumerate(files):
            image = compose(name, dirs, bool(night))
            if name == 'zenith':                                 # Nothing reads the corners.
                y, x = np.mgrid[0:image.shape[0], 0:image.shape[1]] / image.shape[0] - .5
                image = np.where((np.hypot(x, y) < .512)[..., None], image, image.mean((0, 1)))
            save(file, image, quality)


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


def clouds(n=768, metres=120.):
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

    above = np.clip((normal[..., 1] * .6 + .4) * open_sky * 1.25, 0, 1) * (.35 + .65 * height / top)
    data = np.stack([height / top, light(SUN + np.array([0, .10, 0])), above], -1)
    Image.fromarray(np.uint8(np.clip(data * 255 + .5, 0, 255))).save(OUT / 'clouds.webp', quality=86, method=6)


def level(x, contrast):
    """Same mean everywhere, so the tile does not show from afar."""
    wide = cv2.GaussianBlur(np.pad(x, 128, mode='wrap').astype('f'), (0, 0), 36)[128:-128, 128:-128]
    x = x - wide
    return np.clip(.5 + x / (x.std() * 2) * contrast, 0, 1)


def detail(n=512):
    rng = np.random.default_rng(8)
    concrete = noise(n, 6, 21, 5, .62) * .45 + noise(n, 64, 22, 3, .75) * .55
    pits = noise(n, 90, 31, 2, .6)
    concrete -= .30 * smooth(.72, .88, pits)
    for _ in range(26):                                          # Hairlines and scuffs
        x, y, a = rng.random() * n, rng.random() * n, rng.random() * 6.28
        points = []
        for _ in range(9):
            points.append((x, y))
            a += rng.normal() * .35
            x, y = x + np.cos(a) * 11, y + np.sin(a) * 11
        cv2.polylines(concrete, [np.int32(np.array(points) * 16)], False, float(concrete.mean() - .10), 1, cv2.LINE_AA, 4)
    streak = cv2.GaussianBlur(np.pad(rng.random((n, n)).astype('f'), 64, mode='wrap'), (0, 0), sigmaX=.8, sigmaY=22)[64:-64, 64:-64]
    streak = streak / streak.std() * .05 + noise(n, 5, 41, 4, .6) * .5
    leaf = noise(n, 24, 51, 3, .6).copy()
    for _ in range(5200):
        x, y, l, v = rng.random() * n, rng.random() * n, 5 + 8 * rng.random(), float(rng.random())
        for ox in (0, n, -n):
            for oy in (0, n, -n):
                if -14 < x + ox < n + 14 and -14 < y + oy < n + 14:
                    cv2.ellipse(leaf, ((x + ox, y + oy), (l, l * .55), rng.random() * 360), v, -1, cv2.LINE_AA)
    data = np.stack([level(concrete, .34), level(streak, .34), level(leaf, .42)], -1)
    Image.fromarray(np.uint8(data * 255 + .5)).save(OUT / 'detail.webp', quality=88, method=6)


if __name__ == '__main__':
    jobs = {'plates': plates, 'clouds': clouds, 'detail': detail}
    for name in sys.argv[1:] or jobs:
        jobs[name]()
        print(name, flush=True)
