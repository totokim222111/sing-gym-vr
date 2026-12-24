"""Pictures of the garden where time stopped.

panorama.webp / night.webp  linear in azimuth and elevation (-14..46 degrees); two 190 degree paintings
               are joined over the cloud banks at the sides.
surface.webp   tileable: R rain stains and patina, G limestone grain, B worn hollows.
plants.webp    tileable: R clipped box leaves, G mown grass, B clumps. Mid grey is neutral.
Run from any directory: python tools/gen/env/clockwork/prepare.py [plates] [surface] [plants]
Then: python tools/gen/env/budget-textures.py clockwork
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/clockwork'
WIDTH, LOW, HIGH, ROWS = 4800, -14., 46., 832
COVER, SCALE = 190., 63.33     # degrees across and up one painting
FRONT, REAR = 4.5, 180.        # bearings of the two paintings; the sun lands at -27
HORIZON = {'front': .7586, 'rear': .8047, 'front-night': .7750, 'rear-night': .8047}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def plate(suffix, target):
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180,
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))

    def warp(name, centre):
        image = np.asarray(Image.open(HERE / f'source-{name}{suffix}.webp').convert('RGB'), np.float32) / 255
        h, w = image.shape[:2]
        x = (((azimuth - centre + 180) % 360 - 180) / COVER + .5) * w - .5
        y = (HORIZON[name + suffix] - elevation / SCALE) * h - .5
        return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)

    a, b = warp('front', FRONT), warp('rear', REAR)
    turn = (azimuth[0] - FRONT / 2 + 180) % 360 - 180
    for side in (-90, 90):  # The same sky on both paintings, row by row, before they meet.
        column = np.abs(turn - side) < 5
        rows = [cv2.GaussianBlur(np.repeat(np.median(im[:, column], axis=1)[:, None], 3, 1), (1, 151), 34)[:, 0] for im in (a, b)]
        ratio = np.clip((rows[0] + .02) / (rows[1] + .02), .55, 1.8)[:, None]
        reach = (1 - smooth(0, 75, np.abs((turn - side + 180) % 360 - 180)))[None, :, None]
        a = a * ratio ** (-.5 * reach)
        b = b * ratio ** (.5 * reach)
    seam = 90 - np.abs((azimuth - FRONT / 2 + 180) % 360 - 180)
    wave = 1.3 * np.sin(elevation * .55) + .8 * np.sin(elevation * 1.3 + 1)
    image = np.clip(b + (a - b) * smooth(-2.6, 2.6, seam + wave)[..., None], 0, 1)

    # The middle of the front stays plain: the notes come out of it.
    calm = np.exp(-(azimuth / 15) ** 2) * smooth(-9, -1, elevation) * (1 - smooth(14, 30, elevation))
    soft = cv2.GaussianBlur(image, (0, 0), 42)
    image += (soft * (.86 if not suffix else .92) - image) * (.72 * calm)[..., None]
    top = np.median(image[:10].reshape(-1, 3), axis=0)
    image += (top - image) * smooth(38, 45.5, elevation)[..., None]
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


def surface(n=1024):
    stone = np.asarray(Image.open(HERE.parent / 'palace/source-granite.png').convert('L').resize((n, n), Image.Resampling.LANCZOS), 'f') / 255
    stone -= cv2.GaussianBlur(stone, (0, 0), 70, borderType=cv2.BORDER_REFLECT)
    edge = 80
    for axis in (0, 1):  # Overlap the far border onto the near one, then return to full size.
        s = np.moveaxis(stone, axis, 0)
        t = smooth(0, 1, np.arange(edge) / (edge - 1))[:, None]
        stone = np.moveaxis(np.concatenate([s[:edge] * t + s[-edge:] * (1 - t), s[edge:-edge]]), 0, axis)
    stone = cv2.resize(stone, (n, n), interpolation=cv2.INTER_CUBIC)
    # Limestone: finer and softer than the scan, with fossil pits and long tool strokes.
    stone = cv2.GaussianBlur(np.pad(stone, 8, mode='wrap'), (0, 0), 1.6)[8:-8, 8:-8]
    pits = np.maximum(0, noise(n, 30, 150, .5, 3) - 1.7) * .5
    stone = .52 + (stone - stone.mean()) / stone.std() * .066 + noise(n, 5, 48, 1.1, 9) * .060 - pits * .20
    stain = .5 + noise(n, 1, 34, 1.5, 11) * .17
    worn = .5 + noise(n, 3, 70, 1.25, 17) * .17
    out = np.stack([stain, stone, worn], -1)
    Image.fromarray(np.uint8(np.clip(out * 255, 0, 255))).save(OUT / 'surface.webp', quality=88, method=6)


def level(x, contrast):
    """Same mean everywhere, so the tile does not show from afar."""
    wide = cv2.GaussianBlur(np.pad(x, 128, mode='wrap').astype('f'), (0, 0), 36)[128:-128, 128:-128]
    x = x - wide
    return np.clip(.5 + x / (x.std() * 2) * contrast, 0, 1)


def plants(n=512, up=2):
    m = n * up
    rng = np.random.default_rng(7)

    def wrapped(draw, x, y, r):
        for ox in (0, m if x < r else -m if x > m - r else 0):
            for oy in (0, m if y < r else -m if y > m - r else 0):
                draw(x + ox, y + oy)
                if oy == 0:
                    break
            if ox == 0 and not (x < r or x > m - r):
                break

    # Box: small oval leaves in layers. Deep ones are dark, the last ones catch the light on one half.
    box = np.full((m, m), .16, 'f')
    layers = 9000
    for i in range(layers):
        depth = i / layers
        x, y, a = rng.random() * m, rng.random() * m, rng.random() * 180
        l, w = (15 + 7 * rng.random()) * up / 2, (8 + 3 * rng.random()) * up / 2
        tone = .20 + .52 * depth ** 1.4 + rng.normal() * .07

        def leaf(px, py, l=l, w=w, a=a, tone=tone):
            cv2.ellipse(box, ((px, py), (l + 2.5, w + 2.5), a), float(tone * .55), -1, cv2.LINE_AA)
            cv2.ellipse(box, ((px, py), (l, w), a), float(tone), -1, cv2.LINE_AA)
            dx, dy = np.cos(np.radians(a + 90)) * w * .2, np.sin(np.radians(a + 90)) * w * .2
            if dy > 0:
                dx, dy = -dx, -dy
            cv2.ellipse(box, ((px + dx, py + dy), (l * .72, w * .42), a), float(tone * 1.24), -1, cv2.LINE_AA)
        wrapped(leaf, x, y, l)
    # Lawn: short blades seen from above, leaning a little with the mower.
    grass = np.full((m, m), .25, 'f')
    blades = 26000
    for i in range(blades):
        x, y, a = rng.random() * m, rng.random() * m, rng.normal(90, 42)
        l = (9 + 12 * rng.random()) * up / 2
        tone = .22 + .50 * (i / blades) ** 1.2 + rng.normal() * .10
        dx, dy = np.cos(np.radians(a)) * l, np.sin(np.radians(a)) * l

        def blade(px, py, dx=dx, dy=dy, tone=tone):
            cv2.line(grass, (int(px * 16), int(py * 16)), (int((px + dx) * 16), int((py + dy) * 16)), float(tone), up, cv2.LINE_AA, 4)
        wrapped(blade, x, y, l + 2)
    small = [cv2.resize(x, (n, n), interpolation=cv2.INTER_AREA) for x in (box, grass)]
    clumps = .5 + noise(n, 3, 40, 1.0, 5) * .17
    out = np.stack([level(small[0], .46), level(small[1], .42), clumps], -1)
    Image.fromarray(np.uint8(np.clip(out * 255 + .5, 0, 255))).save(OUT / 'plants.webp', quality=88, method=6)


if __name__ == '__main__':
    wanted = sys.argv[1:] or ['plates', 'surface', 'plants']
    OUT.mkdir(parents=True, exist_ok=True)
    if 'plates' in wanted:
        plate('', 'panorama.webp')
        if (HERE / 'source-rear-night.webp').exists():
            plate('-night', 'night.webp')
    if 'surface' in wanted:
        surface()
    if 'plants' in wanted:
        plants()
