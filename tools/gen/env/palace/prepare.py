"""Build the palace plates from the painted sources.

panorama.webp  linear in azimuth and elevation (-5..47 degrees). Two 190 degree
               paintings are joined behind the corridor roofs on both sides.
granite.webp   tileable neutral grain shared by stone, timber and tiles.
moon.webp      lunar disk read in the moon's own tangent plane.
Run from any directory: python tools/gen/env/palace/prepare.py
Then: python tools/gen/env/budget-textures.py palace
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/palace'
WIDTH, LOW, HIGH, ROWS = 5760, -5., 47., 832
COVER, SCALE = 190., 43.      # degrees across one painting, degrees up one painting
FRONT = -11.5                 # turns the granite summit to +21 degrees, beside the hall


def read(name):
    return np.asarray(Image.open(HERE / name).convert('RGB'), np.float32) / 255


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lift(azimuth):
    """Bottom edge of the paintings. The side courts are nearer, so their hills stand higher."""
    a = abs((azimuth + 180) % 360 - 180)
    return -3.6 + 9.4 * smooth(24, 80, a) - 6.2 * smooth(108, 158, a)


def warp(image, azimuth, elevation, centre, extra=0):
    h, w = image.shape[:2]
    x = (((azimuth - centre + 180) % 360 - 180) / COVER + .5) * w - .5
    y = (1 - (elevation - lift(azimuth) - extra) / SCALE) * h - .5
    return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), x / w


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    front, rear = read('source-front.png'), read('source-rear.png')
    # The painted wall towers read as another country's wall. Let the wooded crest run through.
    mask = np.zeros(rear.shape[:2], np.uint8)
    for x0, y0, x1, y1 in ((2225, 818, 2300, 866), (2585, 862, 2655, 910)):
        mask[y0:y1, x0:x1] = 255
    rear = cv2.inpaint(np.uint8(rear * 255), mask, 9, cv2.INPAINT_TELEA).astype('f') / 255

    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180,
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))
    a, xa = warp(front, azimuth, elevation, FRONT)
    # Meet the front painting's higher eastern ridge.
    step = 1.75 * (1 - smooth(0, 48, np.abs(azimuth - FRONT - 95)))
    b, xb = warp(rear, azimuth, elevation, FRONT + 180, step)
    # Equal sky on both paintings before joining, then a tight join in the land and a wide one above.
    tone = lambda im, x: np.stack([np.median(im[(elevation > 38) & (x > .02) & (x < .98)][:, c]) for c in range(3)])
    b *= tone(a, xa) / tone(b, xb)
    # Carry each painting's sky colour across its two joins, row by row, and relax it away from them.
    shift = (azimuth[0] - FRONT + 180) % 360 - 180
    for side in (-90, 90):
        column = np.abs(shift - side) < 4
        rows = [cv2.GaussianBlur(np.median(im[:, column], axis=1), (1, 0 | 1), 0) for im in (a, b)]
        rows = [cv2.GaussianBlur(np.repeat(r[:, None], 3, 1), (1, 121), 26)[:, 0] for r in rows]
        ratio = np.clip((rows[0] + .01) / (rows[1] + .01), .62, 1.6)[:, None]
        near = np.abs((shift - side + 180) % 360 - 180)
        reach = (1 - smooth(0, 58, near))[None, :, None]
        a = a * ratio ** (-.5 * reach)
        b = b * ratio ** (.5 * reach)
    inside = np.minimum(xa, 1 - xa) * COVER      # degrees inside the front painting
    ridge = lift(azimuth) + 13.2
    width = 1. + 3 * smooth(-4, -2, elevation - ridge) + 5.5 * smooth(0, 5, elevation - ridge)
    weight = smooth(5 - width / 2, 5 + width / 2, inside)[..., None]
    plate = b + (a - b) * weight

    # Silver grade: less royal blue, quieter paint grain, one flat colour where the shader takes over.
    luma = plate @ np.array([.2126, .7152, .0722], 'f')
    plate = luma[..., None] + (plate - luma[..., None]) * .76
    sky = smooth(0, 6, elevation - ridge - 5)[..., None]
    calm = cv2.GaussianBlur(np.concatenate([plate[:, -64:], plate, plate[:, :64]], 1), (0, 0), 5)[:, 64:-64]
    plate += (calm - plate) * sky * .8
    top = np.median(plate[:12].reshape(-1, 3), axis=0)
    plate += (top - plate) * smooth(33, 45, elevation)[..., None]
    print('zenith colour (sRGB):', '#' + ''.join(f'{round(float(c) * 255):02x}' for c in top))
    rng = np.random.default_rng(5)
    plate += rng.normal(0, .35 / 255, plate.shape)
    Image.fromarray(np.uint8(np.clip(plate * 255 + .5, 0, 255))).save(OUT / 'panorama.webp', quality=93, method=6)

    stone = read('source-granite.png').mean(2)
    stone -= cv2.GaussianBlur(stone, (0, 0), 90, borderType=cv2.BORDER_REFLECT)
    n, edge = len(stone), 128
    for axis in (0, 1):  # Overlap the far border onto the near one, then return to full size.
        s = np.moveaxis(stone, axis, 0)
        t = smooth(0, 1, np.arange(edge) / (edge - 1))[:, None]
        s = np.concatenate([s[:edge] * t + s[-edge:] * (1 - t), s[edge:-edge]])
        stone = np.moveaxis(s, 0, axis)
    stone = cv2.resize(stone, (n, n), interpolation=cv2.INTER_CUBIC)
    stone = .5 + (stone - stone.mean()) / stone.std() * .135
    Image.fromarray(np.uint8(np.clip(stone * 255, 0, 255))).save(OUT / 'granite.webp', quality=90, method=6)

    moon = Image.open(HERE / 'source-moon.png').convert('RGB').resize((384, 384), Image.Resampling.LANCZOS)
    moon.save(OUT / 'moon.webp', quality=93, method=6)


if __name__ == '__main__':
    main()
