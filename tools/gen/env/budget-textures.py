"""Bake the headset plates without changing their angular registration.

Input WebPs are the authored, graded charts. The legacy charts stay available
for ?sky=old. Only the sampling grid changes in the new WebPs.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
ENV = ROOT / 'public/environments'
LAYOUTS = json.loads((ROOT / 'src/environments/backgroundLayouts.json').read_text())
WIDTH = 5504
# Rows, front, horizon, span, width, peak rows per degree. The last two are optional.
AMBIENT = (704, .5, .5, 180, 2880, 8)
CARDS = {'coast/right-cape': (1940, 390), 'coast/rear-hills': (2520, 180), 'isles/cloud-bank-v2': (2048, 648)}
DETAIL = {
    'horizon/accretion': ('horizon/accretion.png', (1800, 600)),
    'ringworld/planet-clouds': ('ringworld/clouds.png', (1536, 768)),
}
CAPS = {'clockwork': 1440, 'geode': 1440, 'inverted': 1536, 'lake': 1152, 'mirror': 1152}


def area(distance, inside, transition):
    t = np.clip((distance - inside) / transition, 0, 1)
    return np.minimum(distance, inside) + transition * (t - t**3 * (1 - .5 * t))


def output_centers(size):
    return (np.arange(size) + .5) / size


def sample_axis(source, indices, axis, wrap=False):
    """Monotone cubic using only values inside each segment's endpoint range."""
    low = np.floor(indices).astype(int)
    fraction = indices - low
    shape = [1] * source.ndim
    shape[axis] = len(low)
    t = fraction.reshape(shape).astype(np.float32)
    length = source.shape[axis]

    def at(delta):
        index = (low + delta) % length if wrap else np.clip(low + delta, 0, length - 1)
        return np.take(source, index, axis=axis).astype(np.float32)

    previous, a, b, following = (at(i) for i in (-1, 0, 1, 2))
    delta = b - a

    def slope(other):
        return np.divide(2 * delta * other, delta + other,
                         out=np.zeros_like(delta), where=delta * other > 0)

    left, right = slope(a - previous), slope(following - b)
    return a + t * (left + t * (3 * delta - 2 * left - right
                               + t * (left + right - 2 * delta)))


def restore_lake_front(graded_chart, u, y):
    """Read the full PNG through the lake's authored front registration."""
    original = Image.open(HERE / 'lake/original.png').convert('RGB')
    original = ImageEnhance.Color(original).enhance(.79)
    # Match the mean sampling position of the old 1600px nearest-column
    # bake (env7-sky.py), keeping the original image's continuous coordinates.
    phase = u - .5 - .5/2560
    front = (.5 + phase/.389) * 1599
    x = np.clip(front/1600, 0, 1) * original.width - .5
    row = sample_axis(np.asarray(original), y*original.height-.5, 0)
    native = sample_axis(row, x, 1)
    t = np.clip((.178-abs(phase))/.028, 0, 1)
    weight = (t*t*(3-2*t))[None,:,None]
    return graded_chart + (native-graded_chart)*weight


def bake_plate(source, target, layout):
    height, front, center, span, *grid = layout
    width, peak = grid or (WIDTH, 20)
    image = Image.open(source)
    image = image.convert('RGBa' if image.mode == 'RGBA' else 'RGB')
    lookup = np.linspace(-.5, .5, 36001)
    warped = (lookup * 12 + np.sign(lookup) * 8.3 * area(abs(lookup), 1/6, 1/24)) / 15.1125 + .5
    u = (np.interp(output_centers(width), warped, lookup) + front) % 1
    inner = (4 if height <= 480 else 5) / span
    falloff = (4 if height <= 480 else 8) / span
    bottom_area = area(center, inner, falloff)
    total_area = bottom_area + area(1-center, inner, falloff)
    density = max(1, min(peak * span / height, .7 / total_area))
    boost = (density - 1) / (1 - density * total_area)
    v = np.linspace(0, 1, 18001)
    offset = v - center
    rows = (v + boost * (bottom_area + np.sign(offset) * area(abs(offset), inner, falloff)))
    rows /= 1 + boost * total_area
    y = 1 - np.interp(1 - output_centers(height), rows, v)

    # Low-pass only where the new elevation grid has fewer samples than the old.
    # This avoids narrow features aliasing as the upper chart is compressed.
    reduced = height / (1 + boost * total_area)
    ratio = image.height / reduced
    soft = image.filter(ImageFilter.GaussianBlur(max(0, (ratio-1) * .42))) if image.mode == 'RGB' else image
    src = np.asarray(image)
    indices = y * image.height - .5
    result = sample_axis(src, indices, 0)
    if soft is not image:
        distance = abs(1-y-center)
        t = np.clip((distance-inner)/falloff, 0, 1)
        slope = (1+boost*(1-t*t*(3-2*t))) / (1+boost*total_area)
        mix = np.clip((image.height/(height*slope)-1)/max(.01,ratio-1),0,1)[:,None,None]
        filtered = sample_axis(np.asarray(soft), indices, 0)
        result += (filtered-result)*mix
    result = sample_axis(result, u * image.width - .5, 1, wrap=True)
    if source == ENV / 'lake/daylight.webp':
        result = restore_lake_front(result, u, y)
    out = Image.fromarray(np.uint8(np.rint(np.clip(result, 0, 255))), image.mode)
    if image.mode == 'RGBa':
        out = out.convert('RGBA')
    out.save(target, quality=95, method=5)


def bake_surface_atlas():
    image = Image.open(HERE / 'surfaces/source.png').convert('RGB').resize((1024, 1024), Image.Resampling.LANCZOS)
    for y in (0, 512):
        for x in (0, 512):
            tile = np.asarray(image.crop((x, y, x+512, y+512)), dtype=float)
            tone = np.clip(128 * (tile+3) / (np.mean(tile, axis=(0,1))+3), 36, 237)
            image.paste(Image.fromarray(np.uint8(tone)), (x,y))
    image.save(ENV / 'kit/surface-atlas.webp', quality=88)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('places', nargs='*', help='Limit the bake to these venue IDs')
    parser.add_argument('--surface-atlas', action='store_true')
    args = parser.parse_args()
    selected = set(args.places)
    plates = {ENV / (key+'.webp'): layout for key, layout in LAYOUTS.items()}
    plates.update({source: AMBIENT for source in ENV.glob('*/ambient.webp')})
    for source, layout in plates.items():
        if selected and source.parent.name not in selected:
            continue
        print(source.relative_to(ENV), flush=True)
        bake_plate(source, source.with_stem(source.stem+'-hires'), layout)
    for key, size in CARDS.items():
        if selected and key.split('/')[0] not in selected:
            continue
        source = ENV / (key+'.webp')
        image = Image.open(source).resize(size, Image.Resampling.BICUBIC)
        image.save(source.with_stem(source.stem+'-hires'), quality=95, method=5)
    for key, (original, size) in DETAIL.items():
        if selected and key.split('/')[0] not in selected:
            continue
        detail = Image.open(HERE / original).convert('RGB').resize(size, Image.Resampling.LANCZOS)
        detail.save(ENV / (key+'-hires.webp'), quality=94, method=6)
    for venue, size in CAPS.items():
        if selected and venue not in selected:
            continue
        for path in (ENV / venue).glob('zenith*.webp'):
            if path.stem.endswith('-hires'):
                continue
            image = Image.open(path).resize((size,size), Image.Resampling.BICUBIC)
            image.save(path.with_stem(path.stem+'-hires'), quality=95, method=5)
    if args.surface_atlas:
        bake_surface_atlas()


if __name__ == '__main__':
    main()
