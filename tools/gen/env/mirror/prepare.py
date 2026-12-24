"""Build the salt lake's sky, clouds and surface textures.

panorama.webp, night.webp       linear in azimuth and elevation (-2..50 degrees), dawn and night.
zenith.webp, zenith-night.webp  the same two skies seen straight up (stereographic, see kit/zenith.ts).
bank.webp    four fog banks, 2 x 2: R cover, G light, B warm light.
salt.webp    tiling salt crust, 8 m: R and G slope, B height.
stone.webp   tiling limestone, 2.2 m: R tone, G and B slope, A stain.
relief.webp  carved band, 4 x 1 m: R height, G and B slope.
Run from any directory: python tools/gen/env/mirror/prepare.py [sky|bank|salt|stone|relief ...]
Then: python tools/gen/env/budget-textures.py mirror, and bake the lobby picture again after it
(bake-venue.mjs), because that step also rewrites ambient-hires.webp from the small one.
"""
from pathlib import Path
import json
import sys

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = ROOT / 'public/environments/mirror'
WIDTH, LOW, HIGH, ROWS = 5120, -2., 50., 832
BAND = json.loads((ROOT / 'src/environments/zenithBands.json').read_text()).get('mirror', [34, 49])
CAP = 1024
TURN = 11.5          # the paintings are turned to the left, so the break in the clouds stands over the last gate
RISE = 1.36          # and drawn taller: one painted degree of height is this many of ours


def read(name):
    return np.asarray(Image.open(HERE / name).convert('RGB'), np.float32) / 255


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def save(array, name, **kw):
    Image.fromarray(np.uint8(np.clip(array * 255 + .5, 0, 255))).save(OUT / name, method=6, **kw)


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)


def encode(c):
    c = np.maximum(c, 0)
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-7) ** (1 / 2.4) - .055)


# ---- Sky -----------------------------------------------------------------------------
class Sky:
    """Both skies as functions of azimuth and elevation in degrees."""
    def __init__(self):
        self.front, self.rear, self.milky = read('source-front.webp'), read('source-rear.webp'), read('source-milky.webp')
        # Tops of both paintings meet in one zenith colour.
        self.top = np.array([.225, .335, .520], 'f')

    def painting(self, image, horizon, centre, azimuth, elevation):
        h, w = image.shape[:2]
        x = (((azimuth - centre + 180) % 360 - 180) / 194 + .5) * w - .5
        e = np.maximum(elevation, 0) + .06 * np.minimum(elevation, 0)
        low = e / (RISE * (1 + .30 * (1 - smooth(2, 9, e))))          # the mountains grow a little more than the sky
        y = horizon - np.minimum(low, 52.6) * h / 60
        return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    def level(self):
        """Row by row colour of both paintings at the two joins."""
        self.rows = {}
        e = np.linspace(-4, 90, 471)
        for side in (80, 260):
            a = side - TURN + np.linspace(-5, 5, 41) + (10 if side == 80 else 10)
            A, E = np.meshgrid(a, e)
            self.rows[side] = [cv2.GaussianBlur(np.median(self.painting(i, h, c, A, E), axis=1)[:, None], (1, 61), 14)[:, 0]
                               for i, h, c in ((self.front, 1146, -TURN), (self.rear, 1113, 180 - TURN))]
        self.e = e

    def day(self, azimuth, elevation):
        if not hasattr(self, 'rows'):
            self.level()
        one = self.painting(self.front, 1146, -TURN, azimuth, elevation)
        two = self.painting(self.rear, 1113, 180 - TURN, azimuth, elevation)
        for side in (80, 260):
            seam = side - TURN + 10
            away = np.abs((azimuth - seam + 180) % 360 - 180)
            pick = lambda r: np.stack([np.interp(elevation, self.e, r[:, c]) for c in range(3)], -1)
            f, r = (pick(v) for v in self.rows[side])
            ratio = np.clip((f + .02) / (r + .02), .35, 2.8)
            reach = (1 - smooth(0, 66, away))[..., None]
            # Drawn cloud thins out towards the join, where both paintings have one colour a row.
            thin = ((1 - smooth(3, 30, away)) * .88 * smooth(7, 13, elevation))[..., None]
            one, two = one + (f - one) * thin, two + (r - two) * thin
            one = one * ratio ** (-.5 * reach)
            two = two * ratio ** (.5 * reach)
        off = np.abs((azimuth + TURN + 180) % 360 - 180)
        wave = 1.6 * np.sin(np.radians(elevation * 9)) + 1.1 * np.sin(np.radians(elevation * 23 + 40))
        c = two + (one - two) * smooth(-4.4, 4.4, 90 - off + wave)[..., None]
        # The strong colour stays left and high. What stands behind the targets is pale gold and grey-blue.
        turn = (azimuth + 180) % 360 - 180
        luma = (c @ np.array([.30, .59, .11], 'f'))[..., None]
        calm = (np.exp(-(turn / 21.) ** 4) * (1 - smooth(10, 19, elevation)))[..., None]
        quiet = np.array([.99, .95, .90], 'f') * (1 - smooth(1, 11, elevation))[..., None] + np.array([.90, .95, 1.04], 'f') * smooth(1, 11, elevation)[..., None]
        c = c + (luma * quiet * .93 - c) * (calm * .74)
        # Pink belts away from the sun turn towards lilac grey.
        pink = np.clip((c[..., 0] - c[..., 1]) * 4, 0, 1) * smooth(30, 80, np.abs((turn + 68 + 180) % 360 - 180))
        c = c + ((luma * np.array([1.02, .96, 1.06], 'f')) - c) * (.42 * pink)[..., None]
        # Nothing burns out at the sun: hold the brightest orange a little below white.
        peak = c.max(-1, keepdims=True)
        c = c * np.where(peak > .80, (.80 + .17 * np.tanh((peak - .80) / .17)) / np.maximum(peak, 1e-3), 1)
        high = smooth(44, 74, elevation)[..., None]
        return c + (self.top - c) * high

    def night(self, azimuth, elevation, day=None):
        a, e = np.radians(azimuth), np.radians(elevation)
        d = np.stack([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)], -1)
        up = np.clip(elevation, 0, 90)
        sky = np.array([.0165, .0315, .0740]) * np.exp(-up / 13)[..., None] + np.array([.0040, .0098, .0290]) * (1 - .45 * smooth(20, 90, up))[..., None]
        # The galaxy follows a great circle: up from the left horizon, over the road, down to the right.
        tilt, node = np.radians(35), np.radians(-83)
        n = np.array([np.sin(node), 0, -np.cos(node)])                     # where it rises
        q = np.array([np.sin(node + np.pi / 2), 0, -np.cos(node + np.pi / 2)])
        across = np.cos(tilt) * q + np.sin(tilt) * np.array([0, 1, 0])
        pole = np.cross(n, across)
        along, side = np.degrees(np.arctan2(d @ across, d @ n)), np.degrees(np.arcsin(np.clip(d @ pole, -1, 1)))
        h, w = self.milky.shape[:2]
        x, y = (.285 + (along - 42) / 172) * w, (.5 + side / 57) * h
        band = cv2.remap(self.milky, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        band = np.maximum(linear(band) - linear(self.milky[:60].reshape(-1, 3).mean(0)), 0)
        band = band * (smooth(0, .10, x / w) * (1 - smooth(.90, 1, x / w)) * (1 - smooth(23, 28, np.abs(side))))[..., None]
        glow = band @ np.array([.30, .55, .15])
        # Its centre must not outshine the targets; the silver arm gets a little more.
        band = band / (1 + 1.5 * glow)[..., None] * (.40 + .62 * smooth(56, 92, along))[..., None] * np.array([.90, .88, 1.0])
        band *= (.10 + .90 * smooth(1, 17, elevation))[..., None]
        sky = sky + band
        if day is not None:                                               # the same mountains, as snow under starlight
            l = day @ np.array([.30, .59, .11], 'f')
            ground = cv2.GaussianBlur(np.concatenate([l[:, -400:], l, l[:, :400]], 1), (0, 0), 44)[:, 400:-400]
            relief = np.clip(l / np.maximum(ground, .05), .4, 1.9)
            turn = (azimuth + 180) % 360 - 180
            land = (1 - smooth(3.4, 6.2, elevation)) * smooth(14, 26, np.abs(turn + 60))
            dark = np.exp(-np.maximum(elevation, 0) / 2.2)
            sky = sky * (1 + land * (relief ** 2.6 - 1) * 1.0)[..., None] * (1 - .30 * land * dark)[..., None]
        return sky


def sky():
    s = Sky()
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180, HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))
    rng = np.random.default_rng(5)
    day = s.day(azimuth, elevation)
    save(day + rng.normal(0, .35 / 255, day.shape), 'panorama.webp', quality=93)
    night = encode(s.night(azimuth, elevation, day))
    save(night + rng.normal(0, .5 / 255, night.shape), 'night.webp', quality=93)
    # Caps: u right is +X, v up is +Z.
    scale = .5 / np.tan(np.radians(90 - BAND[0]) / 2)
    u, v = np.meshgrid(((np.arange(CAP) + .5) / CAP - .5) / scale, (.5 - (np.arange(CAP) + .5) / CAP) / scale)
    r = np.hypot(u, v)
    e = 90 - 2 * np.degrees(np.arctan(r))
    a = np.degrees(np.arctan2(u, -v))
    cap = s.day(a, e)
    save(cap + rng.normal(0, .35 / 255, cap.shape), 'zenith.webp', quality=92)
    cap = encode(s.night(a, e))
    save(cap + rng.normal(0, .5 / 255, cap.shape), 'zenith-night.webp', quality=92)


# ---- Fog banks -----------------------------------------------------------------------
def bank():
    image = read('source-cloud.webp')
    H, W = image.shape[:2]
    out = np.zeros((512, 1024, 3), 'f')
    # Bottom edge of each bank in the sheet, found where the paint stops.
    for j in (0, 1):
        for i in (0, 1):
            tile = image[j * H // 2:(j + 1) * H // 2, i * W // 2:(i + 1) * W // 2]
            row = tile.max(-1).mean(1)
            foot = np.where(row > .12)[0].max() - 2
            tile = tile[foot - 460:foot]
            tile = cv2.resize(tile, (512, 256), interpolation=cv2.INTER_AREA)
            luma = tile @ np.array([.30, .59, .11], 'f')
            soft = cv2.GaussianBlur(luma, (0, 0), 6)
            cover = np.clip(smooth(.015, .40, luma) * .75 + smooth(.02, .30, soft) * .35, 0, 1)
            x = np.arange(512) / 511
            y = np.arange(256) / 255
            cover *= (smooth(0, .06, x) * smooth(1, .94, x))[None] * smooth(0, .08, y)[:, None]
            light = np.clip(luma / np.maximum(cover, .12) * 1.05, 0, 1)
            warm = np.clip((tile[..., 0] - tile[..., 2]) / np.maximum(luma, .05) * 1.8, 0, 1)
            out[j * 256:(j + 1) * 256, i * 512:(i + 1) * 512] = np.stack([cover, light, warm], -1)
    save(cv2.resize(out, (512, 256), interpolation=cv2.INTER_AREA), 'bank.webp', quality=88)


# ---- Surfaces ------------------------------------------------------------------------
def slopes(height, scale):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * scale
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * scale   # v runs up
    return .5 + .5 * np.tanh(dx), .5 + .5 * np.tanh(dy)


def wrapped(n, sigma, seed):
    v = np.random.default_rng(seed).normal(0, 1, (n, n)).astype('f')
    v = cv2.GaussianBlur(np.tile(v, (3, 3)), (0, 0), sigma)[n:2 * n, n:2 * n]
    return v / v.std()


def salt(n=1024, cells=52):
    """Pressure plates with raised, broken seams, and the grain of the crystals."""
    rng = np.random.default_rng(23)
    p = rng.random((cells, 2)) * n
    y, x = np.mgrid[0:n, 0:n].astype('f')
    wx, wy = x + 6 * wrapped(n, 30, 1) + 3.4 * wrapped(n, 5, 2), y + 6 * wrapped(n, 30, 3) + 3.4 * wrapped(n, 5, 4)

    def nearest(px, py):
        best = np.full((3, n, n), 1e9, 'f')
        who = np.zeros((n, n), int)
        for k in range(cells):
            dx, dy = (px - p[k, 0] + n / 2) % n - n / 2, (py - p[k, 1] + n / 2) % n - n / 2
            d = np.hypot(dx, dy)
            who = np.where(d < best[0], k, who)
            best = np.sort(np.concatenate([best, d[None]]), axis=0)[:3]
        return best, who
    for _ in range(3):                                              # relax towards even plates
        _, who = nearest(x, y)
        for k in range(cells):
            m = who == k
            p[k] += [((x[m] - p[k, 0] + n / 2) % n - n / 2).mean() * .8, ((y[m] - p[k, 1] + n / 2) % n - n / 2).mean() * .8]
    best, who = nearest(wx, wy)
    px = n / 8.
    gap = (best[1] - best[0]) / px                                 # metres, about twice the distance to the seam
    third = (best[2] - best[1]) / px
    broken = np.clip(.72 + .30 * wrapped(n, 15, 6), .12, 1.25)
    seam = np.exp(-(gap / .060) ** 2) * broken
    lip = np.exp(-(gap / .24) ** 1.3) * .24 * np.clip(.8 + .35 * wrapped(n, 22, 7), .2, 1.5)
    crack = np.exp(-(gap / .016) ** 2) * .40
    plate = (rng.random(cells)[who] - .5) * .16 * smooth(.02, .16, gap)
    swell = .11 * wrapped(n, 60, 8) + .07 * wrapped(n, 14, 9)
    grain = .075 * wrapped(n, 2.6, 10) + .055 * wrapped(n, 1.0, 11)
    knobs = np.clip(wrapped(n, 3.6, 12) - 1.1, 0, 2) * .16 * np.clip(seam + lip + .15, 0, 1)
    h = seam * .62 + lip - crack + plate + swell * .8 + grain + knobs + .10 * np.exp(-(third / .2) ** 2) * seam
    h = cv2.GaussianBlur(np.tile(h.astype('f'), (3, 3)), (0, 0), .8)[n:2 * n, n:2 * n]
    du, dv = slopes(h, 2.6)
    lo, hi = np.percentile(h, .2), np.percentile(h, 99.8)
    print('salt height', lo, np.median(h), hi)
    save(np.stack([du, dv, (h - lo) / (hi - lo)], -1), 'salt.webp', quality=90)


def stone(size=768):
    image = read('source-stone.webp')
    n, edge = len(image), 96
    for axis in (0, 1):
        s = np.moveaxis(image, axis, 0)
        t = smooth(0, 1, np.arange(edge) / (edge - 1))[:, None, None]
        s = np.concatenate([s[:edge] * t + s[-edge:] * (1 - t), s[edge:-edge]])
        image = np.moveaxis(s, 0, axis)
    image = cv2.resize(image, (size, size), interpolation=cv2.INTER_AREA)
    n = size
    blur = lambda v, s: cv2.GaussianBlur(np.tile(v, (3, 3) + (1,) * (v.ndim - 2)), (0, 0), s)[n:2 * n, n:2 * n]
    luma = image @ np.array([.30, .55, .15], 'f')
    luma = luma - blur(luma, 90)
    luma /= luma.std()
    # Limestone: softer beds than sandstone, and the pits of old shells.
    pits = np.clip(wrapped(n, 2.6, 31) - 1.45, 0, 1.6) * np.clip(.5 + .6 * wrapped(n, 34, 32), 0, 1.4)
    height = blur(luma, 5) * 1.0 + blur(luma, 1.6) * .8 + luma * .25 - pits * 2.6
    du, dv = slopes(height, .95)
    stain = np.clip(.5 + .22 * wrapped(n, 30, 33) + .10 * wrapped(n, 9, 34), 0, 1)
    tone = np.clip(.53 + .13 * luma - .20 * pits, 0, 1)
    save(np.stack([tone, du, dv, stain], -1), 'stone.webp', quality=82, alpha_quality=50, exact=True)


def relief():
    """An invented band: a running wave, still pools and rising rings between two beads. No letters."""
    W, H = 512, 128
    y, x = np.mgrid[0:H * 2, 0:W * 2].astype('f')
    u, v = x / (H * 2), 1 - y / (H * 2)
    h = np.zeros_like(u)
    edge = lambda d: np.clip(.5 - d * 55, 0, 1)

    def put(d, z):
        np.maximum(h, edge(d) * z, out=h)
    put(np.abs(v - .945) - .034, 1.)
    put(np.abs(v - .055) - .034, 1.)
    q = (u * 6) % 1 - .5
    put(np.hypot(q / 6, v - .845) - .040, .85)
    p = u % 1 - .5                                                  # nested rings that rise out of the water line
    r = np.hypot(p, v - .24)
    for radius, wide in ((.12, .030), (.23, .026), (.34, .022), (.44, .018)):
        put(np.maximum(np.abs(r - radius) - wide, .24 - v), .95 - radius * .5)
    put(np.maximum(r - .055, .24 - v), 1.)
    p2 = (u + .5) % 1 - .5                                          # a leaf between two pools
    put(np.maximum(np.hypot(p2 + .13, (v - .50) * .62) - .175, np.hypot(p2 - .13, (v - .50) * .62) - .175), .9)
    h -= edge(np.abs(p2) - .010) * .35 * (np.abs(v - .5) < .16)
    put(np.abs(v - (.165 + .030 * np.sin(2 * np.pi * u * 2))) - .020, .75)
    worn = cv2.GaussianBlur(np.random.default_rng(3).normal(0, 1, h.shape).astype('f'), (0, 0), 14)
    worn /= worn.std()
    h = cv2.GaussianBlur(np.tile(h, (1, 3)), (0, 0), 2.6)[:, W * 2:W * 4] * np.clip(.92 - .22 * worn, .25, 1)
    h = cv2.resize(h, (W, H), interpolation=cv2.INTER_AREA)
    du, dv = slopes(h, 1.6)
    save(np.stack([h * .8 + .1, du, dv], -1), 'relief.webp', quality=88)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or ('sky', 'bank', 'salt', 'stone', 'relief'):
        globals()[name]()
        print(name, flush=True)
