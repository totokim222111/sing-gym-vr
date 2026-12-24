"""Build the desert city's far plates and its three carving textures.

panorama.webp  linear in azimuth and elevation (-5..47 degrees). Two 190 degree paintings,
               joined over the right-hand canyon and the left-hand mesas.
night.webp     the same land relit by the moon under a drawn night sky.
stone.webp     tileable sandstone: R tone, G and B slope, A iron stain. One tile is 2.2 m.
sand.webp      tileable wind ripples: R and G slope, B height. One tile is 3.2 m.
relief.webp    carved band: R height, G and B slope. One tile is 4 x 1 m.
Run from any directory: python tools/gen/env/ruins/prepare.py [plates|stone|sand|relief ...]
Then: python tools/gen/env/budget-textures.py ruins
"""
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/ruins'
WIDTH, LOW, HIGH, ROWS = 5760, -5., 47., 832
COVER, SCALE, HORIZON = 190., 63.33, .225   # degrees across and up one painting, painted horizon height
LIFT = 1.4                                  # raises the land so that dunes only cover its foot
MOON = np.array([-34., 25.])                # azimuth and elevation of the lunar disk (light.ts)


def read(name):
    return np.asarray(Image.open(HERE / name).convert('RGB'), np.float32) / 255


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def save(array, name, **kw):
    Image.fromarray(np.uint8(np.clip(array * 255 + .5, 0, 255))).save(OUT / name, method=6, **kw)


def land_mask(image):
    """Everything under the skyline, in the painting's own frame."""
    h, w = image.shape[:2]
    small = cv2.resize(np.uint8(image * 255), (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    H, W = small.shape[:2]
    mask = np.full((H, W), cv2.GC_PR_FGD, np.uint8)
    detail = cv2.Laplacian(cv2.cvtColor(small, cv2.COLOR_RGB2GRAY).astype('f'), cv2.CV_32F, ksize=3)
    rough = cv2.GaussianBlur(np.abs(detail), (0, 0), 3)
    top = np.zeros(W, int)
    for x in range(W):                       # climb from the horizon while the paint stays rough
        y = int(H * (1 - HORIZON)) - 2
        while y > 0 and rough[max(0, y - 9):y + 1, x].max() > 5.2:
            y -= 1
        top[x] = y
    top = cv2.medianBlur(top.astype(np.float32)[None], 5)[0]
    rows = np.arange(H)[:, None]
    mask[rows < top[None] + 7] = cv2.GC_PR_BGD
    mask[rows < top[None] - 9] = cv2.GC_BGD
    mask[rows > top[None] + 64] = cv2.GC_FGD
    mask[int(H * (1 - HORIZON)):] = cv2.GC_FGD
    cv2.grabCut(small, mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 3, cv2.GC_INIT_WITH_MASK)
    fg = np.float32((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD))
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((3, 3)))
    guide = cv2.cvtColor(np.uint8(image * 255), cv2.COLOR_RGB2GRAY).astype('f') / 255
    fg = cv2.resize(fg, (w, h), interpolation=cv2.INTER_CUBIC)
    r = 9                                    # guided filter: snap the coarse mask to the painted edge
    box = lambda v: cv2.blur(v, (2 * r + 1, 2 * r + 1))
    mi, mp = box(guide), box(fg)
    a = (box(guide * fg) - mi * mp) / (box(guide * guide) - mi * mi + 2e-4)
    return np.clip((box(a) * guide + box(mp - a * mi) - .5) * 1.6 + .5, 0, 1)


def plates():
    front, rear = read('source-front.webp'), read('source-rear.webp')
    # Two alcoves sit like eyes in the cliff over the gate; fill them from the rock around.
    hole = np.zeros(front.shape[:2], np.uint8)
    for x, y, a, b in ((1712, 738, 72, 36), (2398, 784, 84, 36)):
        cv2.ellipse(hole, (x, y), (a, b), 0, 0, 360, 255, -1)
    patch = np.uint8(front * 255)
    for x, y, a, b, dx, dy in ((1712, 738, 84, 48, 300, 6), (2398, 784, 96, 48, -260, -4)):
        src = patch[y + dy - b:y + dy + b, x + dx - a:x + dx + a].copy()
        m = np.zeros(src.shape[:2], np.uint8)
        cv2.ellipse(m, (a, b), (a - 4, b - 4), 0, 0, 360, 255, -1)
        patch = cv2.seamlessClone(src, patch, m, (x, y), cv2.NORMAL_CLONE)
    front = patch.astype('f') / 255

    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180,
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))

    # Skylines are stretched to one height where the paintings meet, then relax to their own.
    turn = np.abs(azimuth)
    left, right = azimuth < 0, azimuth >= 0
    fs = np.where(left, 1 - .46 * smooth(60, 88, turn), 1 + .20 * smooth(66, 90, turn))
    rs = np.where(right, 1 - .12 * smooth(125, 92, turn), 1.)

    def warp(image, centre):
        h, w = image.shape[:2]
        x = (((azimuth - centre + 180) % 360 - 180) / COVER + .5) * w - .5
        rise = elevation - LIFT
        stretch = rs if centre else fs
        rise = np.where(rise > 0, np.where(rise < 22 * stretch, rise / stretch, rise + 22 * (1 - stretch)), rise)
        y = (1 - HORIZON - rise / SCALE) * h - .5
        return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), x / w

    a, xa = warp(front, 0)
    b, xb = warp(rear, 180)
    ma, _ = warp(land_mask(front), 0)
    mb, _ = warp(land_mask(rear), 180)
    # Sky rows meet in colour before the join, and relax back to each painting away from it.
    for side in (-90, 90):
        column = np.abs(azimuth[0] - side) < 5
        rows = [cv2.GaussianBlur(np.repeat(np.median(im[:, column], axis=1)[:, None], 3, 1), (1, 121), 26)[:, 0] for im in (a, b)]
        ratio = np.clip((rows[0] + .01) / (rows[1] + .01), .4, 2.4)[:, None]
        reach = (1 - smooth(0, 62, np.abs(azimuth[0] - side)))[None, :, None]
        a = a * ratio ** (-.5 * reach)
        b = b * ratio ** (.5 * reach)
        # Rock and sand have their own exposure in each painting.
        tone = [np.stack([np.average(im[:, column, c], weights=m[:, column] * (elevation[:, column] > 2.5) + 1e-6) for c in range(3)])
                for im, m in ((a, ma), (b, mb))]
        foot = [np.mean(im[(elevation < 0) & (np.abs(azimuth - side) < 5)], axis=0) for im in (a, b)]
        reach = (1 - smooth(0, 44, np.abs(azimuth - side)))[..., None]
        for (p, q), where in ((tone, elevation > 1.6), (foot, elevation <= 1.6)):
            gain = np.clip(p / q, .4, 2.4)
            a = np.where((where & (ma > .5))[..., None], a * gain ** (-.5 * reach), a)
            b = np.where((where & (mb > .5))[..., None], b * gain ** (.5 * reach), b)
    inside = np.minimum(xa, 1 - xa) * COVER
    width = 7.5 + 1.5 * smooth(8, 20, elevation)
    weight = smooth(5 - width / 2, 5 + width / 2, inside)
    day = b + (a - b) * weight[..., None]
    land = mb + (ma - mb) * weight


    top = np.median(day[:10].reshape(-1, 3), axis=0)
    # Drawn cloud and paint grain fade before the shader's smooth zenith takes over.
    out = day.copy()
    calm = cv2.GaussianBlur(np.concatenate([out[:, -96:], out, out[:, :96]], 1), (0, 0), 9)[:, 96:-96]
    out += (calm - out) * (smooth(30, 40, elevation) * (1 - land))[..., None]
    out += (top - out) * smooth(36, 46, elevation)[..., None]
    # The lane looks at the cliff's middle: hold it a little deeper and quieter than its ends.
    middle = np.exp(-(azimuth / 13.) ** 2) * smooth(24, 14, elevation) * land
    soft = cv2.GaussianBlur(out, (0, 0), 5)
    out += (soft * .84 - out) * (middle * .55)[..., None]
    print('zenith colour (sRGB):', '#' + ''.join(f'{round(float(c) * 255):02x}' for c in top))
    rng = np.random.default_rng(5)
    save(out + rng.normal(0, .35 / 255, out.shape), 'panorama.webp', quality=93)

    # Night: moonlight comes from the same side as the sun did, so the painted planes stay true.
    linear = np.where(day <= .04045, day / 12.92, ((day + .055) / 1.055) ** 2.4)
    luma = linear @ np.array([.34, .46, .20], 'f')
    sun = np.hypot(azimuth + 48.4, elevation - 2.2) < 3.2        # no trace of the painted sun
    luma = np.where(sun, np.median(luma[(np.abs(azimuth + 40) < 2) & (np.abs(elevation - 1) < .6)]), luma)
    land = np.where(sun & (elevation < 2.1), 1, np.where(sun, 0, land))
    near = cv2.GaussianBlur(luma * land, (0, 0), 60) / np.maximum(cv2.GaussianBlur(land, (0, 0), 60), .02)
    rock = np.clip(luma / np.maximum(near, .012), 0, 4)          # planes, without the painted exposure
    level = .040 + .022 * smooth(0, 12, elevation)
    moonlit = (level * rock ** 1.7)[..., None] * np.array([.50, .72, 1.16], 'f')
    warm = np.clip((linear[..., 0] - linear[..., 2]) * 3, 0, 1)[..., None]
    moonlit *= 1 + warm * np.array([.16, .0, -.14], 'f')
    d = np.hypot((azimuth - MOON[0]) * np.cos(np.radians(elevation)), elevation - MOON[1])
    up = smooth(-2, 44, elevation)[..., None]
    sky = np.array([.0125, .0290, .0720], 'f') * (1 - up) + np.array([.0050, .0135, .0420], 'f') * up
    sky = sky + np.array([.020, .034, .060], 'f') * np.exp(-d / 15)[..., None]
    veil = cv2.GaussianBlur(day, (0, 0), 1.2) - cv2.GaussianBlur(day, (0, 0), 38)
    veil = np.clip(veil[..., 0] * 1.7, 0, .4) * (1 - land) * smooth(9, 14, elevation) * smooth(44, 32, elevation)
    sky = sky + veil[..., None] * np.array([.12, .16, .22], 'f') * (.5 + 1.2 * np.exp(-d / 26))[..., None]
    count = 5200                                                 # stars below the procedural field
    sx, sy, mag = rng.uniform(0, WIDTH, count), rng.uniform(0, ROWS * .84, count), rng.pareto(1.9, count)
    stars = np.zeros((ROWS, WIDTH), 'f')
    for x, y, m in zip(sx, sy, mag):
        i, j = int(x), int(y)
        if j < ROWS - 2 and i < WIDTH - 2:
            v = min(.55, .020 + .040 * m)
            stars[j, i] += v
            if v > .12:
                stars[j, i + 1] += v * .6; stars[j + 1, i] += v * .6; stars[j + 1, i + 1] += v * .4
    stars *= smooth(2, 12, elevation) * smooth(36, 29, elevation) * smooth(3, 9, d)
    sky += stars[..., None] * np.array([.80, .90, 1.05], 'f')
    mist = np.exp(-np.maximum(elevation - 1, 0) / 3.2)[..., None] * .55
    moonlit = moonlit * (1 - mist) + np.array([.017, .034, .074], 'f') * mist
    night = moonlit * land[..., None] + sky * (1 - land[..., None])
    top = np.array([.0050, .0135, .0420], 'f')
    night += (top - night) * smooth(38, 46, elevation)[..., None]
    night = np.where(night <= .0031308, night * 12.92, 1.055 * np.maximum(night, 1e-6) ** (1 / 2.4) - .055)
    save(night + rng.normal(0, .5 / 255, night.shape), 'night.webp', quality=93)


def slopes(height, scale):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * scale
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * scale   # v runs up
    return .5 + .5 * np.tanh(dx), .5 + .5 * np.tanh(dy)


def stone():
    image = read('source-stone.webp')
    n, edge = len(image), 96
    for axis in (0, 1):
        s = np.moveaxis(image, axis, 0)
        t = smooth(0, 1, np.arange(edge) / (edge - 1))[:, None, None]
        s = np.concatenate([s[:edge] * t + s[-edge:] * (1 - t), s[edge:-edge]])
        image = np.moveaxis(s, 0, axis)
    image = cv2.resize(image, (n, n), interpolation=cv2.INTER_CUBIC)
    blur = lambda v, s: cv2.GaussianBlur(np.tile(v, (3, 3) + (1,) * (v.ndim - 2)), (0, 0), s)[n:2 * n, n:2 * n]
    luma = image @ np.array([.30, .55, .15], 'f')
    luma = luma - blur(luma, 150)
    luma /= luma.std()
    # Painted light says how deep the rock is: wide beds, then pits, then grain.
    height = blur(luma, 7) * 1.5 + blur(luma, 2.2) * .9 + blur(luma, .9) * .45
    du, dv = slopes(height, 1.05)
    stain = image[..., 0] - image[..., 1] * 1.28
    stain = blur(stain, 5)
    stain = np.clip(.5 + (stain - stain.mean()) / stain.std() * .19, .12, 1)
    tone = np.clip(.52 + .155 * luma, 0, 1)
    save(np.stack([tone, du, dv, stain], -1), 'stone.webp', quality=78, alpha_quality=45, exact=True)


def sand():
    """Stripes that fork and merge, grown from noise under a cross wind."""
    n, tiles = 512, 25
    rng = np.random.default_rng(11)
    fx, fy = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n)
    k = np.hypot(fx, fy) + 1e-6
    lean = np.degrees(np.arctan2(fy, fx))
    lean = np.minimum(np.abs(lean), 180 - np.abs(lean))
    growth = .55 - ((k / tiles) ** 2 - 1) ** 2 * 2.2 - (lean / 30) ** 2 * .55
    h = rng.normal(0, .05, (n, n))
    for _ in range(420):
        f = np.fft.fft2(h - .12 * h ** 3)
        h = np.fft.ifft2(f * np.exp(np.clip(growth, -40, 1) * .12)).real
        h = np.clip(h, -2.4, 2.4)
    h /= h.std()
    # Lee sides are steeper: slide the crests downwind by their own height.
    y, x = np.mgrid[0:n, 0:n].astype('f')
    h = cv2.remap(np.float32(np.tile(h, (3, 3))), x + n - np.float32(h) * 2.1, y + n, cv2.INTER_CUBIC)
    amp = np.fft.ifft2(np.fft.fft2(rng.normal(0, 1, (n, n))) * (k < 5)).real
    amp = 1 + .30 * amp / amp.std()
    h = h * np.clip(amp, .25, 1.7)
    grain = rng.normal(0, 1, (n, n))
    du, dv = slopes(h + grain * .035, .34)
    save(np.stack([du, dv, np.clip(.5 + .17 * h + .035 * grain, 0, 1)], -1), 'sand.webp', quality=90)


def relief():
    """An invented frieze: stepped hills, reeds, half suns and a running wave between beads."""
    W, H = 1024, 256
    y, x = np.mgrid[0:H, 0:W].astype('f')
    u, v = x / H, 1 - y / H                                    # metres; four panels to a tile
    h = np.zeros((H, W), 'f')
    edge = lambda d: np.clip(.5 - d * 70, 0, 1)                # rounded cut, about 1.5 cm wide
    def add_(d, z): np.maximum(h, edge(d) * z, out=h)
    add_(np.abs(v - .955) - .028, 1.); add_(np.abs(v - .045) - .028, 1.)
    q = (u * 8) % 1 - .5
    add_(np.hypot(q / 8, v - .875) - .034, .8)                 # beads
    t = (u * 4) % 1                                            # wave scroll along the foot
    add_(np.abs(v - (.155 + .045 * np.sin(2 * np.pi * u * 2.0))) - .017, .8)
    add_(np.abs(v - (.205 + .045 * np.sin(2 * np.pi * u * 2.0))) - .010, .6)
    p = u % 2                                                  # two panels alternate
    c = np.abs(p - .5)                                         # stepped hill
    for i in range(5):
        add_(np.maximum(c - (.40 - .08 * i), np.abs(v - (.30 + .095 * i)) - .043), .55 + .09 * i)
    r = np.hypot(p - 1.5, v - .30)                             # half sun over the horizon
    up = .28 - v
    add_(np.maximum(r - .13, up), 1.)
    add_(np.maximum(np.abs(r - .20) - .018, up), .8)
    ang = np.arctan2(v - .30, p - 1.5)
    ray = np.abs((ang / np.pi * 9) % 1 - .5) / 9 * np.pi * r
    add_(np.maximum(np.maximum(ray - .020, np.abs(r - .365) - .115), up), .7)
    for s in (0, 1, 2):                                        # reeds between the panels
        w = np.abs(((p - .03 + s * .035 + 1.) % 1) - 0)
        add_(np.maximum(np.minimum(w, 1 - w) - .010, np.abs(v - .52) - .27 + .05 * s), .7)
    worn = cv2.GaussianBlur(np.random.default_rng(3).normal(0, 1, (H, W)).astype('f'), (0, 0), 9)
    h = cv2.GaussianBlur(np.tile(h, (1, 3)), (0, 0), 1.6)[:, W:2 * W] * (1 - np.clip(worn * 14 - .5, 0, .85))
    du, dv = slopes(h, 1.9)
    save(np.stack([h * .8 + .1, du, dv], -1), 'relief.webp', quality=88)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or ('plates', 'stone', 'sand', 'relief'):
        globals()[name]()
