"""Bake wrap-safe materials, the canopy projection, and foliage coverage mip levels."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates

src = Path(__file__).resolve().parent
out = src.parents[3] / 'public/environments/autumn'
rng = np.random.default_rng(816)


def seamless(image, margin=100):
    tile = np.asarray(image, dtype=np.float32)
    for axis in (0, 1):
        tile = np.swapaxes(tile, 0, axis)
        cross = (1 - np.linspace(0, 1, margin))[:, None, None] ** 2 * .5
        tile[:margin], tile[-margin:] = (
            tile[:margin] * (1 - cross) + tile[:-margin-1:-1] * cross,
            tile[-margin:] * (1 - cross[::-1]) + tile[margin-1::-1] * cross[::-1],
        )
        tile = np.swapaxes(tile, 0, axis)
    return Image.fromarray(tile.round().astype('uint8'))


soil = Image.open(src / 'soil.png').convert('RGB').resize((1024, 1024), Image.Resampling.LANCZOS)
seamless(soil).save(out / 'soil-tile.webp', quality=92)

forest = Image.open(src / 'forest.png').convert('RGB').resize((2048, 680), Image.Resampling.LANCZOS)
forest = np.asarray(ImageEnhance.Color(forest).enhance(.81), dtype=np.float32)
y = np.arange(680)[:, None] / 680
sky = np.clip((.52 - y) * 2.45, 0, 1)
forest = forest * (1 - sky[:, :, None] * .14) + sky[:, :, None] * np.array([37, 27, 15])
Image.fromarray(np.uint8(np.clip(forest, 0, 255))).save(out / 'valley.webp', quality=92)

size = 512
y, x = np.mgrid[:size, :size] / size


def noise(cells, stretch=1):
    field = rng.random((cells, max(2, round(cells * stretch))))
    return map_coordinates(field, [y * field.shape[0], x * field.shape[1]], order=3, mode='grid-wrap')


# Overlapping canopy masses open onto irregular patches of direct light. Fine
# holes sit mostly along the penumbrae, so the floor reads in metre-scale patches.
broad = .59 * noise(6, 1.5) + .27 * noise(17, 1.4) + .14 * noise(42, 1.4)
breakup = .68 * noise(86, 1.5) + .32 * noise(156, 1.7)
exposure = np.clip((broad + .13 * breakup - .46) / .22, 0, 1)
exposure = gaussian_filter(exposure * exposure * (3 - 2 * exposure), .68, mode='wrap')
Image.fromarray(np.uint8(exposure*255)).save(out / 'canopy-light.webp', lossless=True)

for species in ('maple', 'ginkgo'):
    # Preserve the source framing and scale as the crown morphs in the vertex shader.
    tree = Image.open(out / (species + '.webp')).convert('RGBA').resize((1024, 1024), Image.Resampling.LANCZOS)
    tree = tree.filter(ImageFilter.UnsharpMask(radius=1.2, percent=120, threshold=4))
    threshold = 83
    target = np.mean(np.asarray(tree.getchannel('A')) >= threshold)
    packed = Image.new('RGBA', (1024, 2047))
    offset = 0
    for i in range(11):
        side = 1024 >> i
        mip = tree.resize((side, side), Image.Resampling.LANCZOS)
        if i and side >= 8:
            alpha = np.asarray(mip.getchannel('A'), dtype=np.float32)
            level = np.quantile(alpha, 1-target)
            gain = np.clip(threshold / max(level, 1), .75, 2.2)
            mip.putalpha(Image.fromarray(np.uint8(np.minimum(255, alpha * gain))))
        packed.paste(mip, (0, offset))
        offset += side
    packed.save(out / (species + '-coverage.webp'), lossless=True, method=6)
