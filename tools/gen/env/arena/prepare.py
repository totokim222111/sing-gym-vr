"""Build the arena's far plate from the two painted sources.

panorama.webp  linear in azimuth and elevation (3..47 degrees). Two 190 degree
               paintings are joined on both sides, over the last modelled rows.
Run from any directory: python tools/gen/env/arena/prepare.py
Then: python tools/gen/env/budget-textures.py arena
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'public/environments/arena'
WIDTH, LOW, HIGH, ROWS = 5760, 3., 47., 832
COVER, SCALE = 190., 58.      # degrees across one painting, degrees up one painting
# Top edge of the modelled bowl (bowl.ts): outline offset 20.15 m, 2 m of wall over the last row.
HALF, FRONT, BACK, CORNER, OUTER, EDGE = 14.5, -108., 25., 12., 20.15, 22.14 - 1.6


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rim(azimuth):
    """Elevation of the bowl's top edge along each bearing, by marching out from the player."""
    a = np.radians(azimuth)
    dx, dz = np.sin(a), -np.cos(a)
    r = np.linspace(10, 180, 6801)[:, None]
    x, z = np.abs(r * dx), r * dz
    qx = x - (HALF - CORNER)
    qz = np.maximum(z - (BACK - CORNER), (FRONT + CORNER) - z)
    outside = np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - CORNER
    hit = np.argmax(outside > OUTER, axis=0)
    return np.degrees(np.arctan2(EDGE, r[hit, 0]))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    front, rear = (np.asarray(Image.open(HERE / f'source-{n}.png').convert('RGB'), np.float32) / 255 for n in ('front', 'rear'))
    azimuth, elevation = np.meshgrid((np.arange(WIDTH) + .5) / WIDTH * 360 - 180,
                                     HIGH - (np.arange(ROWS) + .5) / ROWS * (HIGH - LOW))
    top = rim(azimuth[0])
    pad = np.concatenate([top[-200:], top, top[:200]])
    top = cv2.GaussianBlur(pad[None].astype('f'), (0, 0), 22)[0, 200:-200]
    # The painted people are the size of people 45 m away. At the far end they stay under the real rows.
    a = np.abs(azimuth[0])
    under = 11.6 - 7.6 * smooth(16, 44, a)
    foot = (top - under)[None]

    def warp(image, centre):
        h, w = image.shape[:2]
        x = (((azimuth - centre + 180) % 360 - 180) / COVER + .5) * w - .5
        y = (1 - (elevation - foot) / SCALE) * h - .5
        return cv2.remap(image, x.astype('f'), y.astype('f'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), x / w

    one, xa = warp(front, 0)
    two, xb = warp(rear, 180)
    # Same haze on both paintings, row by row, before they meet.
    for side in (-90, 90):
        column = np.abs(azimuth[0] - side) < 4
        rows = [cv2.GaussianBlur(np.repeat(np.median(im[:, column], axis=1)[:, None], 3, 1), (1, 121), 26)[:, 0] for im in (one, two)]
        ratio = np.clip((rows[0] + .008) / (rows[1] + .008), .5, 2.)[:, None]
        reach = (1 - smooth(0, 60, np.abs(azimuth[0] - side)))[None, :, None]
        one = one * ratio ** (-.5 * reach)
        two = two * ratio ** (.5 * reach)
    inside = np.minimum(xa, 1 - xa) * COVER
    above = elevation - top[None]
    width = 1.2 + 6 * smooth(4, 12, above)
    weight = smooth(5 - width / 2, 5 + width / 2, inside)[..., None]
    plate = two + (one - two) * weight

    # Open the shadows a little, hold the saturation, and quiet the paint towards the roof sheeting.
    plate = np.clip(plate, 0, 1) ** .86 * 1.10
    luma = plate @ np.array([.2126, .7152, .0722], 'f')
    plate = luma[..., None] + (plate - luma[..., None]) * .78
    plate = plate * np.array([.92, .90, 1.0], 'f') * .84
    # The painted glow over the ring leans brown; keep it as light, with half its colour.
    warm = np.clip((plate[..., :1] - plate[..., 2:]) * 9, 0, 1) * smooth(top + 2, top + 5, elevation)[..., None]
    plate += (plate.mean(2, keepdims=True) * np.array([1.02, .98, 1.05], 'f') - plate) * warm * .55
    head = np.array([11, 19, 32], 'f') / 255
    plate += (head - plate) * smooth(32, 45, elevation)[..., None]
    plate += np.random.default_rng(5).normal(0, .30 / 255, plate.shape)
    Image.fromarray(np.uint8(np.clip(plate * 255 + .5, 0, 255))).save(OUT / 'panorama.webp', quality=94, method=6)


if __name__ == '__main__':
    main()
