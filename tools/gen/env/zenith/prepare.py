"""Bake the lake's stereographic sky plate. Run from any directory with Python, NumPy, Pillow and OpenCV."""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
PUBLIC = ROOT / "public/environments"
ART = ROOT / "tools/gen/env"
RADIUS = np.tan(np.radians(22.5))  # 45-degree elevation at the inscribed circle


BANDS = json.loads((ROOT / "src/environments/zenithBands.json").read_text())


def coordinates(size, place="default"):
    start = BANDS.get(place, BANDS["default"])[0]
    radius = np.tan(np.radians((90-start)/2))
    axis = (np.arange(size, dtype=np.float32) + 0.5) * (2 / size) - 1
    x, z = np.meshgrid(axis, -axis)  # WebGL flips image rows on upload
    elevation = np.pi / 2 - 2 * np.arctan(radius * np.hypot(x, z))
    return x, z, elevation


def read(path):
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)


def sample(image, u, v):
    height, width = image.shape[:2]
    return cv2.remap(image, ((u % 1) * width - 0.5).astype("f"),
                     np.clip((1 - v) * height - 0.5, 0, height - 1).astype("f"),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def smooth(value):
    t = np.clip(value, 0, 1)
    return t * t * (3 - 2 * t)


def save(id, name, rgb):
    im = Image.fromarray(np.clip(rgb.round(), 0, 255).astype(np.uint8))
    im.save(PUBLIC / id / (name + ".webp"), quality=95, method=6)


def lake():
    size = 512
    x, z, elevation = coordinates(size)
    cloud = read(ART / "lake/zenith-source.png")
    # Transfer a flat cloud layer (dir.xz / dir.y) onto the same stereographic
    # storage used by the painted vaults. Match clear air to the actual dome.
    scale = RADIUS / (1 - RADIUS**2 * (x*x + z*z))
    u, v = np.clip(0.5 + scale*x, 0.001, 0.999), np.clip(0.5 + scale*z, 0.001, 0.999)
    paint = sample(cloud, u, v)
    blue = np.array([98, 181, 245])
    clear = np.median(cloud[:150, :300], axis=(0, 1))
    paint += (blue - clear) * (1 - smooth((paint[..., 0] - clear[0]) / 150))[..., None]
    edge = smooth((np.degrees(elevation) - 45) / 13)[..., None]
    save("lake", "zenith", blue + (paint - blue) * edge)


if __name__ == "__main__":
    lake()
