"""Build the plates and the grain of the great geode from the painted sources.

panorama.webp  linear in azimuth and elevation (-4..56 degrees): the hall ahead and the hall behind.
ceiling.webp   the vault overhead in the stereographic chart of kit/zenith.ts.
stone.webp     tiling rock grain, druse.webp tiling crystal points: R tone, G and B slope.
Run from any directory: python tools/gen/env/geode/prepare.py
Then: python tools/gen/env/budget-textures.py geode
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = ROOT / 'public/environments/geode'
BAND = json.loads((ROOT / 'src/environments/zenithBands.json').read_text())['geode']
WIDTH, LOW, HIGH, ROWS = 5760, -4., 56., 864
COVER, SCALE = 190., 190. / 3   # degrees across one painting, degrees up one painting
# Turn of each painting, painted height of its waterline, and the elevation where that line belongs.
# plan.json repeats where the two openings of the crack end up; move them together.
FRONT, FRONT_LINE, FRONT_AT = -10., .082, -1.2
REAR, REAR_LINE, REAR_AT = 170., .121, -1.2


def read(name):
    return np.asarray(Image.open(HERE / name).convert('RGB'), np.float32) / 255


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def save(name, rgb, quality=93):
    Image.fromarray(np.uint8(np.clip(rgb * 255 + .5, 0, 255))).save(OUT / name, quality=quality, method=6)


def warp(image, azimuth, elevation, centre, line, at):
    h, w = image.shape[:2]
    u = ((azimuth - centre + 180) % 360 - 180) / COVER + .5
    y = (1 - line - (elevation - at) / SCALE) * h - .5
    return cv2.remap(image, (u * w - .5).astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT), u


def panorama():
    front, rear = read('source-front.webp'), read('source-rear.webp')
    # A house-sized fern hangs from the crack and shrinks the hall around it. Rock takes its place; the roots stay.
    top, left = 500, 2472
    part = front[top:680, left:2672]
    leaf = np.uint8((part[..., 1] - part[..., 2] > .05) & (part[..., 1] > part[..., 0] - .055)) * 255
    leaf = cv2.dilate(cv2.morphologyEx(leaf, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)), np.ones((9, 9), np.uint8))
    rock = cv2.inpaint(np.uint8(part * 255 + .5), leaf, 5, cv2.INPAINT_TELEA).astype('f') / 255
    donor = front[top + 60:top + 240, left + 240:left + 440]
    grain = donor - cv2.GaussianBlur(donor, (0, 0), 5)
    soft = cv2.GaussianBlur(leaf.astype('f') / 255, (0, 0), 1.6)[..., None]
    light = np.array([.3, .6, .1], 'f')
    tint = donor.mean((0, 1)) / (donor.mean((0, 1)) @ light)
    front[top:680, left:2672] = part + ((rock @ light)[..., None] * tint * .92 + grain * .9 - part) * soft
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180,
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))
    one, ua = warp(front, azimuth, elevation, FRONT, FRONT_LINE, FRONT_AT)
    two, _ = warp(rear, azimuth, elevation, REAR, REAR_LINE, REAR_AT)
    # Bring both paintings to one tone, row by row, before they meet.
    for side in (FRONT - 90, FRONT + 90):
        off = np.abs((azimuth[0] - side + 180) % 360 - 180)
        rows = [cv2.GaussianBlur(np.repeat(np.median(im[:, off < 6], axis=1)[:, None], 3, 1), (1, 161), 40)[:, 0] for im in (one, two)]
        ratio = np.clip((rows[0] + .03) / (rows[1] + .03), .5, 2.)[:, None]
        reach = (1 - smooth(0, 60, off))[None, :, None]
        one, two = one * ratio ** (-.5 * reach), two * ratio ** (.5 * reach)
    # Meet along the path of least difference inside the overlap.
    inside = np.minimum(ua, 1 - ua) * COVER
    weight = np.zeros_like(inside)
    weight[(inside > 8.5)] = 1
    seams = (FRONT - 90, FRONT + 90)
    px = WIDTH / 360
    for side, sign in zip(seams, (1, -1)):
        half = int(4.2 * px)
        centre = int(round((side + 180) / 360 * WIDTH)) % WIDTH
        cols = (centre + np.arange(-half, half)) % WIDTH
        # Follow ledges that are already there: a join along a strong edge reads as one thing in front of another.
        gap, across = np.abs(one[:, cols] - two[:, cols]).mean(2), np.arange(-half, half) / half
        ledge = np.maximum(*[np.abs(cv2.Sobel(cv2.GaussianBlur(im[:, cols].mean(2).astype("f"), (0, 0), 3), cv2.CV_32F, 1, 1, ksize=3)) for im in (one, two)])
        cost = cv2.GaussianBlur(gap, (0, 0), 3) + .10 - .10 * np.clip(ledge / np.percentile(ledge, 95), 0, 1) + .10 * across ** 4
        score, back = cost[0].copy(), np.zeros(cost.shape, np.int16)
        for y in range(1, ROWS):
            pad = np.pad(score, 2, constant_values=9)
            moves = np.stack([pad[2 + d:len(pad) - 2 + d] + .001 * abs(d) for d in range(-2, 3)])
            back[y] = moves.argmin(0) - 2
            score = moves.min(0) + cost[y]
        cut = np.zeros(ROWS, int)
        cut[-1] = score.argmin()
        for y in range(ROWS - 1, 0, -1):
            cut[y - 1] = np.clip(cut[y] + back[y, cut[y]], 0, 2 * half - 1)
        weight[:, cols] = ((np.arange(2 * half)[None] - cut[:, None]) * sign > 0)
    # Fine grain changes over within a few pixels, broad tone over several degrees.
    plate, a, b = np.zeros_like(one), one, two
    blur = lambda im, s: cv2.GaussianBlur(np.concatenate([im[:, -400:], im, im[:, :400]], 1), (0, 0), s)[:, 400:-400]
    for s in (3, 10, 32, 90):
        m = blur(weight.astype('f'), s * .8)[..., None]
        low_a, low_b = (blur(a, s), blur(b, s)) if s < 90 else (0, 0)
        plate += (a - low_a) * m + (b - low_b) * (1 - m)
        a, b = low_a, low_b
    plate = np.clip(plate, 0, 1)

    # Where the targets come from the hall stays quiet; the painted waterline dissolves into the lake's own.
    lane = np.exp(-((azimuth / 17) ** 2)) * np.exp(-(((elevation - 1) / 9) ** 2))
    plate *= (1 - .22 * lane)[..., None]
    plate = plate ** 1.06
    plate += np.random.default_rng(5).normal(0, .35 / 255, plate.shape)
    save('panorama.webp', plate)
    return plate


def ceiling(plate, size=896):
    start, end = BAND
    source = read('source-ceiling.webp')
    n = (np.arange(size) + .5) / size - .5
    scale = .5 / np.tan(np.radians(90 - start) / 2)
    u, v = np.meshgrid(n, -n)          # v grows with +Z, which is up in the picture's texture space
    r = np.hypot(u, v) / scale
    elevation = 90 - 2 * np.degrees(np.arctan(r))
    azimuth = np.degrees(np.arctan2(u, -v))
    # The vault is a plane 70 m up near the middle and bends over outside it.
    flat = np.tan(np.radians(np.clip(90 - elevation, 0, 60))) * .34
    a = np.radians(azimuth)
    x, z = np.sin(a) * flat, -np.cos(a) * flat
    h = source.shape[0]
    # The warm corner of the painting looks towards the crack.
    turn = np.radians(10.)
    sx, sz = x * np.cos(turn) - z * np.sin(turn), x * np.sin(turn) + z * np.cos(turn)
    inner = cv2.remap(source, ((.5 + sx) * h - .5).astype('f'), ((.5 + sz) * h - .5).astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    rim = cv2.remap(np.concatenate([plate, plate[:, :8]], 1).astype('f'), ((azimuth + 180) / 360 * WIDTH - .5).astype('f'),
                    ((HIGH - np.minimum(elevation, HIGH - .2)) / (HIGH - LOW) * ROWS - .5).astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    # Carry the broad tone of the plate up into the vault.
    soft = lambda im, s: cv2.GaussianBlur(im, (0, 0), size * s)
    ratio = np.clip((soft(rim, .06) + .03) / (soft(inner, .06) + .03), .4, 1.7)
    inner = inner * (1 + (ratio - 1) * (1 - .55 * smooth(end, 82, elevation))[..., None])
    mix = smooth(start + 1, end + 1, elevation)[..., None]
    save('ceiling.webp', rim * (1 - mix) + inner * mix, 87)


def tile(name, out, size, tone_gain, fine, wide, slope_gain, flatten=70):
    tone = read(name).mean(2)
    tone -= cv2.GaussianBlur(tone, (0, 0), flatten, borderType=cv2.BORDER_REFLECT)
    edge = 128
    for axis in (0, 1):  # Overlap the far border onto the near one, then return to full size.
        s = np.moveaxis(tone, axis, 0)
        t = smooth(0, 1, np.arange(edge) / (edge - 1))[:, None]
        a, b = s[:edge], s[-edge:]
        join = (a * t + b * (1 - t)) / np.sqrt(t * t + (1 - t) ** 2)
        tone = np.moveaxis(np.concatenate([join, s[edge:-edge]]), 0, axis)
    tone = cv2.resize(tone, (size, size), interpolation=cv2.INTER_AREA)
    tone = (tone - tone.mean()) / tone.std()
    wrap = np.pad(tone, 24, mode='wrap')
    height = cv2.GaussianBlur(wrap, (0, 0), 1.4) * fine + cv2.GaussianBlur(wrap, (0, 0), 5) * wide
    dx, dy = (np.gradient(height, axis=a)[24:-24, 24:-24] for a in (1, 0))
    slope = max(dx.std(), dy.std())
    save(out, np.stack([.5 + tone * tone_gain, .5 - dx / slope * slope_gain, .5 + dy / slope * slope_gain], -1), 84)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    ceiling(panorama())
    tile('source-stone.webp', 'stone.webp', 1024, .135, .55, 1.3, .13)
    tile('source-druse.webp', 'druse.webp', 896, .17, 1., .5, .15)
