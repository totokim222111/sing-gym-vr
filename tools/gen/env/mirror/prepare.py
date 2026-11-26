"""Prepare the wrapped day/night plates for the three ENV-NEW-1 venues."""
from pathlib import Path
import sys

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[4]
for name in sys.argv[1:] or ['mirror', 'inverted', 'clockwork']:
    source = root / 'tools/gen/env' / name
    dest = root / 'public/environments' / name
    for src, target in [('source', 'panorama'), ('night-source', 'night')]:
        im = Image.open(source / (src + '.png')).convert('RGB')
        data = np.array(im.resize((2304, 768), Image.Resampling.LANCZOS))
        # Meet at the same colour on both ends, retaining local detail away from the seam.
        width = 50
        left = data[:, :width].astype(float)
        right = data[:, -width:][:, ::-1].astype(float)
        x = np.linspace(0, 1, width)
        blend = (.5 * (1 - x * x * (3 - 2 * x)))[None, :, None]
        data[:, :width] = np.rint(left * (1 - blend) + right * blend)
        data[:, -width:] = np.rint(right * (1 - blend) + left * blend)[:, ::-1]
        Image.fromarray(data).save(dest / (target + '.webp'), quality=91, method=6)
