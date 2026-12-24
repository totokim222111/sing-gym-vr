"""Build the aurora venue's pictures from the three painted sources.

panorama.webp  mountains with a cut-out sky, linear in azimuth and elevation (-1.5..22.5 degrees).
skyline.json   height of the crest every two degrees, so the mesh stops just above it.
river.webp     tiling black ice, colour.          (3.4 m)
glacier.webp   tiling wall ice: brightness, then its two slopes. (5.5 m)
snow.webp      tiling sastrugi: brightness, then its two slopes. (4 m)
Run from any directory: python tools/gen/env/aurora/prepare.py
Then: python tools/gen/env/budget-textures.py aurora
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = ROOT / 'public/environments/aurora'
WIDTH, LOW, HIGH, ROWS = 4608, -1.5, 22.5, 480
COVER = 190.  # degrees across one painting
# Source row of the shoreline and rows per degree of elevation.
SHORE, RISE = {'front': 1141., 'rear': 1150.}, 25.


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mountains():
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180, HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))
    layers = []
    for name, centre in (('front', 0), ('rear', 180)):
        image = np.asarray(Image.open(HERE / f'source-{name}.webp').convert('RGBA'), np.float32) / 255
        image[..., 3] = smooth(.35, .95, image[..., 3])
        image[..., :3] *= image[..., 3:]
        h, w = image.shape[:2]
        across = ((azimuth - centre + 180) % 360 - 180) / COVER + .5
        big = cv2.GaussianBlur(image, (0, 0), .55)
        warped = cv2.remap(big, (across * w - .5).astype('f'), (SHORE[name] - elevation * RISE - .5).astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        inside = np.minimum(across, 1 - across) * COVER
        layers.append((np.clip(warped, 0, 1), inside))
    (one, xa), (two, _) = layers
    # The two ranges overlap by ten degrees. The nearer silhouette wins where they cross.
    weight = smooth(0, 10, xa)[..., None]
    plate = two + (one - two) * weight
    alpha = plate[..., 3:]
    colour = plate[..., :3] / np.maximum(alpha, 1e-3)
    # Deeper than painted: black-blue silhouettes, with the snow faces a step above the rock.
    luma = colour @ np.array([.2126, .7152, .0722], 'f')
    colour = luma[..., None] * np.array([.80, .98, 1.22], 'f') * .55 + colour * .45
    colour = np.clip(colour, 0, 1) ** 1.10 * .92
    # Air gathers at the foot of the range.
    foot = np.exp(-np.maximum(elevation, 0) / 2.2)[..., None] * .55
    colour += (np.array([.085, .150, .235], 'f') - colour) * foot
    image = np.concatenate([np.clip(colour, 0, 1), np.clip(alpha, 0, 1)], -1)
    image[elevation < .2, 3] = 1
    Image.fromarray(np.uint8(image * 255 + .5), 'RGBA').save(OUT / 'panorama.webp', quality=94, alpha_quality=95, method=6, exact=True)
    crest = np.array([elevation[np.argmax(image[:, i, 3] > .02), i] for i in range(WIDTH)])
    bins = WIDTH // 180
    line = [round(float(max(crest[(i * bins + np.arange(-bins, bins)) % WIDTH].max() + .35, 1.5)), 2) for i in range(180)]
    (ROOT / 'src/environments/aurora/skyline.json').write_text(json.dumps(line) + '\n')
    print('crest', min(line), max(line))


def seam(a, b):
    """Cheapest path down the overlap of two strips, as a soft mask for b."""
    cost = ((a - b) ** 2).sum(-1); cost = cv2.GaussianBlur(cost, (0, 0), 2); h, w = cost.shape; total = cost.copy()
    for y in range(1, h):
        p = np.pad(total[y - 1], 1, constant_values=1e9)
        total[y] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
    x = int(total[-1, w // 5:-w // 5].argmin()) + w // 5; mask = np.zeros((h, w), np.float32)
    for y in range(h - 1, -1, -1):
        mask[y, x:] = 1
        if y:
            lo = max(1, x - 1); x = lo + int(total[y - 1, lo:min(w - 1, x + 2)].argmin())
    return cv2.GaussianBlur(mask, (0, 0), 5)[..., None]


def tile(image, overlap):
    for _ in range(2): # Across, then the same on the turned picture.
        w = image.shape[1] - overlap
        mask = seam(image[:, w:], image[:, :overlap])
        head = image[:, w:] * (1 - mask) + image[:, :overlap] * mask
        image = np.concatenate([head, image[:, overlap:w]], 1).swapaxes(0, 1)
    return image


def level(image, sigma):
    """Take out broad brightness changes, which would show the repeat."""
    luma = image.mean(-1); pad = 3 * sigma
    big = np.pad(luma, pad, mode='wrap'); low = cv2.GaussianBlur(big, (0, 0), sigma)[pad:-pad, pad:-pad]
    return image * (low.mean() / np.maximum(low, .02))[..., None]


def slopes(luma, size, strength, blur):
    """Brightness in red; the slopes of a height guessed from it in green and blue."""
    luma = cv2.resize(luma, (size, size), interpolation=cv2.INTER_AREA)
    wide = np.pad(luma, 32, mode='wrap')
    h = cv2.GaussianBlur(wide, (0, 0), blur) + .8 * cv2.GaussianBlur(wide, (0, 0), blur * 4)
    dx, dy = np.gradient(h, axis=1)[32:-32, 32:-32], np.gradient(h, axis=0)[32:-32, 32:-32]
    lo, hi = np.percentile(luma, [.5, 99.5])
    return np.stack([np.clip((luma - lo) / (hi - lo), 0, 1), np.clip(.5 + dx * strength, 0, 1), np.clip(.5 + dy * strength, 0, 1)], -1)


def surfaces():
    sheet = np.asarray(Image.open(HERE / 'source-surfaces.webp').convert('RGB'), np.float32) / 255
    river, snow, wall = (sheet[8:1272, 1280 * i + 8:1280 * i + 1272] for i in range(3))
    save = lambda im, name, q: Image.fromarray(np.uint8(np.clip(im, 0, 1) * 255 + .5)).save(OUT / name, quality=q, method=6)
    river = level(tile(river[:, 0:], 240), 160)
    save(cv2.resize(river, (704, 704), interpolation=cv2.INTER_AREA), 'river.webp', 88)
    wall = level(tile(wall, 260), 200)
    save(slopes(wall @ np.array([.6, .35, .05], 'f'), 1024, 5., 1.6), 'glacier.webp', 88)
    snow = level(tile(snow, 260), 120)
    save(slopes(snow.mean(-1), 512, 9., 1.0), 'snow.webp', 90)


if __name__ == '__main__':
    surfaces()
    mountains()
