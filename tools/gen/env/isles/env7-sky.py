"""Wrap the original cloud panorama once and grade the rear join into cloud haze."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance
from scipy.interpolate import PchipInterpolator

here = Path(__file__).resolve().parent
w, h = 2048, 680
original = Image.open(here / 'panorama-original.png').convert('RGB')
# Keep one sunward opening and carry the taller bank around the other side.
window = np.linspace(0, 1, w)
longitude = PchipInterpolator(
    [0, .16, .32, .46, .50, .56, .65, .74, .88, 1],
    [0, .10, .28, .43, .50, .61, .79, .90, .95, 1],
)(window)
sky = np.asarray(original.resize((w, h), Image.Resampling.LANCZOS), dtype=float)[:, np.rint(longitude * (w - 1)).astype(int)]
edge = np.minimum(window, 1 - window)
blend = np.clip(edge / .09, 0, 1)
blend = (blend ** 2 * (3 - 2 * blend))[None, :, None]
stops = [0, .28, .52, .74, 1]
colors = [[52, 142, 208], [113, 182, 226], [203, 223, 237], [231, 239, 248], [131, 190, 223]]
vert = np.linspace(0, 1, h)
rear = np.stack([np.interp(vert, stops, np.array(colors)[:, i]) for i in range(3)], axis=1)[:, None, :]
sky = rear * (1 - blend) + sky * blend
result = Image.fromarray(np.uint8(np.clip(sky, 0, 255)))
ImageEnhance.Color(result).enhance(.88).save(here.parents[3] / 'public/environments/isles/daylight.webp', quality=94, method=6)
