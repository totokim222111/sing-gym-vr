"""Rebuild the two Inverted zenith plates using the existing panorama and roof art."""

from pathlib import Path
from runpy import run_path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
bake = run_path(str(ROOT / "tools/gen/env/zenith/prepare.py"))
read, sample, smooth, save = (bake[name] for name in ("read", "sample", "smooth", "save"))
SIZE = 640
PLACE = "inverted"


def plate(night):
    x, z, elevation = bake["coordinates"](SIZE, PLACE)
    start = np.radians(bake["BANDS"][PLACE][0])
    u = np.arctan2(x, -z) / (2 * np.pi) + .5
    v = .371 + (elevation + 3.1 * np.maximum(0, elevation - start)) / 2.88
    panorama = read(bake["PUBLIC"] / PLACE / ("night.webp" if night else "panorama.webp"))
    rim = sample(panorama, u, np.clip(v, .002, .998))
    source = read(bake["ART"] / PLACE / "zenith-source.png")
    roof = cv2.resize(np.split(source, 2, axis=1)[int(night)], (SIZE, SIZE),
                      interpolation=cv2.INTER_AREA)

    degrees = np.degrees(elevation)
    rim_light = cv2.GaussianBlur(rim - roof, (0, 0), SIZE * .033)
    roof += rim_light * (1 - smooth((degrees - 49) / 23))[..., None]
    join = degrees - 36 + 1.6 * np.sin(6 * x + 3 * z) + 1.2 * np.cos(7 * z - 2 * x)

    # Blend broad lighting across the old join. Hand the outlines off separately
    # so two unregistered sets of spires cannot contribute detail at the same angle.
    rim_tone = cv2.GaussianBlur(rim, (0, 0), 3)
    roof_tone = cv2.GaussianBlur(roof, (0, 0), 3)
    tone = rim_tone + (roof_tone - rim_tone) * smooth(join / 7)[..., None]
    rim_detail = (rim - rim_tone) * (1 - smooth((join - 3) / .5))[..., None]
    roof_detail = (roof - roof_tone) * smooth((join - 3.5) / .5)[..., None]
    save(PLACE, "zenith-night" if night else "zenith", tone + rim_detail + roof_detail)


if __name__ == "__main__":
    for dark in (False, True):
        plate(dark)
