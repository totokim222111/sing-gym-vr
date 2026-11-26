"""Keep the forward lake painting and build a quieter, asymmetric rear shore."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance

here = Path(__file__).resolve().parent
w, h = 2560, 640
original = Image.open(here / 'original.png').convert('RGB')
source = np.asarray(original.resize((1600, h), Image.Resampling.LANCZOS), dtype=float)
v, u = np.mgrid[0:h, 0:w]
longitude = u / w - .5
rear_axis = (u / w + .5) % 1 - .5

# The front already reads well from the pier. Take the lower, gentler ranges
# on the left of the painting for the rear and shift their shoreline in depth.
front_x = np.clip((.5 + longitude / .389) * 1599, 0, 1599).astype(int)
back_x = np.clip((.43 + .62 * rear_axis + .051 * np.sin(6 * np.pi * rear_axis + .7)) * 1599, 0, 1599).astype(int)
shoreline = .742
fold = .008 * np.sin(rear_axis * 13.8 + 2.0) + .017 * np.sin(rear_axis * 21.7 - .8)
back_y = np.clip(((v / (h-1) - shoreline) * 1.16 + shoreline + fold) * (h-1), 0, h-1).astype(int)
rear = source[back_y, back_x]
mist = np.exp(-((v / h - .635) / .16) ** 2) * .24
rear = rear * (1 - mist[..., None]) + np.array([155, 195, 214]) * mist[..., None]
fade = np.clip((np.abs(longitude) - .178) / .087, 0, 1)
fade = (fade ** 2 * (3 - 2 * fade))[..., None]
paint = source[v, front_x] * (1 - fade) + rear * fade
image = Image.fromarray(np.uint8(np.clip(paint, 0, 255)))
ImageEnhance.Color(image).enhance(.79).save(here.parents[3] / 'public/environments/lake/daylight.webp', quality=94, method=6)
