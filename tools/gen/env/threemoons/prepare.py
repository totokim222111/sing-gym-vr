"""Build the plates of the three-moons plateau from the painted sources.

panorama.webp  linear in azimuth and elevation (-14..46 degrees). The basin ahead and the canyon
               behind are joined at both sides; the top fades into the shader's own sky ramp.
moons.webp     three lunar disks, each turned so that its lit side faces the sunset.
basalt.webp    tiling grain: R tone, G and B slope of the surface.
Run from any directory: python tools/gen/env/threemoons/prepare.py
Then: python tools/gen/env/budget-textures.py threemoons
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = ROOT / 'public/environments/threemoons'
PLAN = json.loads((ROOT / 'src/environments/threemoons/plan.json').read_text())
WIDTH, LOW, HIGH, ROWS = 5760, -14., 46., 864
COVER, SCALE = 190., 190. / 3   # degrees across one painting, degrees up one painting
# Horizontal turn of each painting, the painted height of its reference line and where that line goes.
FRONT, FRONT_LINE, FRONT_AT = 9., .197, -.4
REAR, REAR_LINE, REAR_AT = 189., .522, 7.2


def read(name):
    return np.asarray(Image.open(HERE / name).convert('RGB'), np.float32) / 255


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def srgb(c):
    return np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)


def direction(azimuth, elevation):
    a, e = np.radians(azimuth), np.radians(elevation)
    return np.stack([np.sin(a) * np.cos(e), np.sin(e) * np.ones_like(a), -np.cos(a) * np.cos(e)], -1)


def upper_sky(azimuth, elevation):
    """The same ramp as upperSky() in light.ts, in display values."""
    ray = direction(azimuth, elevation)
    glow = np.radians(PLAN['sun']['azimuth'])
    s = (ray[..., 0] * np.sin(glow) - ray[..., 2] * np.cos(glow))[..., None]
    t = smooth(.50, .98, ray[..., 1])[..., None]
    c = np.array([.0165, .0880, .1290]) * (1 - t) + np.array([.0062, .0290, .0560]) * t
    return srgb(c * (1 + .42 * s) + np.array([.020, .012, .002]) * np.maximum(0, s)).astype('f')


def panorama():
    front, rear = read('source-front.webp'), read('source-rear.webp')
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180,
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))

    def warp(image, centre, line, at):
        h, w = image.shape[:2]
        u = ((azimuth - centre + 180) % 360 - 180) / COVER + .5
        y = (1 - line - (elevation - at) / SCALE) * h - .5
        return cv2.remap(image, (u * w - .5).astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), u

    one, ua = warp(front, FRONT, FRONT_LINE, FRONT_AT)
    two, ub = warp(rear, REAR, REAR_LINE, REAR_AT)
    # Bring the air of both paintings to one colour, row by row, before they meet.
    for side in (FRONT - 90, FRONT + 90):
        column = np.abs((azimuth[0] - side + 180) % 360 - 180) < 4
        rows = [cv2.GaussianBlur(np.repeat(np.median(im[:, column], axis=1)[:, None], 3, 1), (1, 161), 34)[:, 0] for im in (one, two)]
        ratio = np.clip((rows[0] + .02) / (rows[1] + .02), .55, 1.8)[:, None]
        reach = (1 - smooth(0, 55, np.abs((azimuth[0] - side + 180) % 360 - 180)))[None, :, None]
        one, two = one * ratio ** (-.5 * reach), two * ratio ** (.5 * reach)
    inside = np.minimum(ua, 1 - ua) * COVER
    width = 1.5 + 7.5 * smooth(7, 15, elevation)
    weight = smooth(5 - width / 2, 5 + width / 2, inside)[..., None]
    plate = two + (one - two) * weight

    # The very middle stays quiet and a little darker: targets arrive out of it.
    lane = np.exp(-(((azimuth + 1) / 15) ** 2)) * np.exp(-(((elevation - 2) / 8) ** 2))
    luma = plate @ np.array([.2126, .7152, .0722], 'f')
    plate = luma[..., None] + (plate - luma[..., None]) * .92
    plate *= (1 - .16 * lane)[..., None]
    # Paint grain in the open sky would crawl in a headset.
    calm = cv2.GaussianBlur(np.concatenate([plate[:, -96:], plate, plate[:, :96]], 1), (0, 0), 9)[:, 96:-96]
    plate += (calm - plate) * (smooth(15, 20, elevation) * .9)[..., None]
    plate += (upper_sky(azimuth, elevation) - plate) * smooth(20, 40, elevation)[..., None]
    plate += np.random.default_rng(5).normal(0, .35 / 255, plate.shape)
    Image.fromarray(np.uint8(np.clip(plate * 255 + .5, 0, 255))).save(OUT / 'panorama.webp', quality=93, method=6)


def moons():
    sheet = read('source-moons.webp')
    grey = sheet.max(2)
    h, w = grey.shape
    atlas = np.zeros((512, 1024, 3), np.float32)
    cells = [(0, 0, 512), (512, 0, 256), (512, 256, 256)]
    sunset = direction(np.float64(PLAN['sun']['azimuth']), -4.)
    for i, (x0, y0, size) in enumerate(cells):
        third = sheet[:, w * i // 3:w * (i + 1) // 3]
        mask = np.uint8(cv2.GaussianBlur(third.max(2), (0, 0), 3) > .035) * 255
        contour = max(cv2.findContours(cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((41, 41), np.uint8)), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
        (cx, cy), radius = cv2.minEnclosingCircle(contour)
        gy, gx = np.mgrid[:h, :third.shape[1]]
        light = cv2.GaussianBlur(third.mean(2), (0, 0), 12)
        lit = np.array([((gx - cx) * light).sum(), -((gy - cy) * light).sum()])
        m = direction(np.float64(PLAN['moons'][i]['azimuth']), np.float64(PLAN['moons'][i]['elevation']))
        east = np.cross(m, [0, 1, 0]); east /= np.linalg.norm(east)
        north = np.cross(east, m)
        aim = np.arctan2(sunset @ north, sunset @ east) - np.arctan2(lit[1], lit[0])
        print('moon', i, 'centre', round(cx), round(cy), 'radius', round(radius), 'turn', round(np.degrees(aim)))
        q = (np.arange(size) + .5) / size * 2 - 1
        u, v = np.meshgrid(q / .96, -q / .96)
        sx, sy = u * np.cos(-aim) - v * np.sin(-aim), u * np.sin(-aim) + v * np.cos(-aim)
        scale = radius * .992
        big = cv2.GaussianBlur(third, (0, 0), max(.1, scale / size * .55))
        disk = cv2.remap(big, (cx + sx * scale).astype('f'), (cy - sy * scale).astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        # The rim is carried outward, so filtering never pulls in the black around it.
        d = np.hypot(sx, sy)
        k = np.minimum(1, .985 / np.maximum(d, 1e-3))
        edge = cv2.remap(big, (cx + sx * k * scale).astype('f'), (cy - sy * k * scale).astype('f'), cv2.INTER_LINEAR)
        disk = np.where((d > .985)[..., None], edge, disk)
        atlas[y0:y0 + size, x0:x0 + size] = disk
    Image.fromarray(np.uint8(np.clip(atlas * 255 + .5, 0, 255))).save(OUT / 'moons.webp', quality=93, method=6)


def basalt():
    tone = read('source-basalt.webp').mean(2)
    tone -= cv2.GaussianBlur(tone, (0, 0), 70, borderType=cv2.BORDER_REFLECT)
    n, edge = len(tone), 128
    for axis in (0, 1):  # Overlap the far border onto the near one, then return to full size.
        s = np.moveaxis(tone, axis, 0)
        t = smooth(0, 1, np.arange(edge) / (edge - 1))[:, None]
        a, b = s[:edge], s[-edge:]
        mix = (a * t + b * (1 - t)) / np.sqrt(t * t + (1 - t) ** 2)
        tone = np.moveaxis(np.concatenate([mix, s[edge:-edge]]), 0, axis)
    tone = cv2.resize(tone, (n, n), interpolation=cv2.INTER_CUBIC)
    tone = (tone - tone.mean()) / tone.std()
    wrap = np.pad(tone, 24, mode='wrap')
    height = cv2.GaussianBlur(wrap, (0, 0), 1.4) * .55 + cv2.GaussianBlur(wrap, (0, 0), 5) * 1.3
    dx, dy = (np.gradient(height, axis=a)[24:-24, 24:-24] for a in (1, 0))
    slope = max(dx.std(), dy.std())
    rgb = np.stack([.5 + tone * .135, .5 - dx / slope * .13, .5 + dy / slope * .13], -1)
    Image.fromarray(np.uint8(np.clip(rgb * 255 + .5, 0, 255))).save(OUT / 'basalt.webp', quality=90, method=6)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    panorama()
    moons()
    basalt()
