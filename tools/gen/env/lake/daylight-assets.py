"""Prepare the pier's material atlas and the daylight grade from the project's painted original."""
from pathlib import Path
from PIL import Image, ImageEnhance

root = Path(__file__).resolve().parents[4] / "public/environments"
atlas = Image.open(root / "kit/surface-atlas.webp").convert("RGB")
atlas.resize((512, 512), Image.Resampling.LANCZOS).save(root/"lake/workshop.webp", quality=92)
painted = Image.open(root/"lake/panorama.webp").convert("RGB").resize((2560, 640), Image.Resampling.LANCZOS)
ImageEnhance.Color(painted).enhance(.79).save(root/"lake/daylight.webp", quality=92)
