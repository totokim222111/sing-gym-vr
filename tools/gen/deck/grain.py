"""Relief and tone of the player's platform, one 512px tile per material.

python tools/gen/deck/grain.py   ->   public/assets/deck/{hull,timber,stone}.webp

Red and green hold the surface slope along u and v, blue the tone around .5. The pictures come from the
shared surface atlas (granite, oak, brushed steel); steel also gets the scratches of a floor in use.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[3]
SIZE = 512
atlas = np.asarray(Image.open(ROOT / 'public/environments/kit/surface-atlas.webp').convert('RGB'), float) / 255


def quadrant(row, column):
    rgb = atlas[row * SIZE:(row + 1) * SIZE, column * SIZE:(column + 1) * SIZE]
    return rgb @ [.2126, .7152, .0722]


def wrap(tile, lap=72):
    """Lay the end of the picture over its start, keeping the contrast where both mix, and return to full size."""
    k = np.linspace(0, 1, lap)
    k = (k * k * (3 - 2 * k))[:, None]
    for _ in range(2):
        mean, head, tail = tile.mean(), tile[:lap], tile[-lap:]
        seam = mean + ((tail - mean) * (1 - k) + (head - mean) * k) / np.sqrt((1 - k) ** 2 + k ** 2)
        tile = np.concatenate([seam, tile[lap:-lap]]).T
    n = len(tile)
    at = np.arange(SIZE) * n / SIZE
    return map_coordinates(tile, np.meshgrid(at, at, indexing='ij'), order=3, mode='grid-wrap')


def level(tile, reach):
    """Remove the slow drift, then centre on .5 with a common contrast."""
    flat = tile - gaussian_filter(tile, reach, mode='wrap')
    return np.clip(.5 + flat / (flat.std() * 5.2), 0, 1)


def scratches(count, seed):
    random, layer = np.random.default_rng(seed), np.zeros((SIZE, SIZE))
    for _ in range(count):
        x, y = random.random(2) * SIZE
        heading, bend = random.normal(0, .55) + (np.pi / 2) * (random.random() < .25), random.normal(0, .004)
        depth, length = random.uniform(.25, 1), int(random.lognormal(3.9, .8))
        for i in range(min(length, 460)):
            fade = np.sin(np.pi * (i + .5) / length)
            layer[int(y) % SIZE, int(x) % SIZE] = max(layer[int(y) % SIZE, int(x) % SIZE], depth * fade)
            x += np.cos(heading); y += np.sin(heading); heading += bend
    return gaussian_filter(layer, .55, mode='wrap')


def save(name, height, tone, slope):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * .5
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * .5
    pack = np.stack([.5 - dx * slope, .5 - dy * slope, tone], -1)
    path = ROOT / f'public/assets/deck/{name}.webp'
    Image.fromarray(np.uint8(np.clip(pack, 0, 1) * 255 + .5)).save(path, quality=90, method=6)
    print(name, path.stat().st_size, 'slope spread', np.round(pack[..., :2].std((0, 1)), 3), 'tone', round(tone.std(), 3))


stone = level(wrap(quadrant(0, 0)), 46)
save('stone', gaussian_filter(stone, .8, mode='wrap'), stone, 1.5)
oak = level(wrap(quadrant(0, 1)), 60)
save('timber', gaussian_filter(oak, (.7, 1.6), mode='wrap'), oak, 1.7)
steel = level(wrap(quadrant(1, 0)), 30)
steel = gaussian_filter(steel, (.35, 2.4), mode='wrap')
marks = scratches(150, 5)
steel = np.clip(.5 + (steel - .5) * .9 + marks * .30, 0, 1)
save('hull', gaussian_filter(steel, .5, mode='wrap') - marks * .55, steel, 1.3)
