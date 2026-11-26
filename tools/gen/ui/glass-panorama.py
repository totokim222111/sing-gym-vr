"""Bake the three repeatable frost maps from the published panoramas."""
from pathlib import Path
from PIL import Image, ImageFilter

public = Path(__file__).resolve().parents[3] / "public"
output = public / "ui" / "glass"
output.mkdir(parents=True, exist_ok=True)
for name in ("lake", "coast", "isles"):
    with Image.open(public / "environments" / name / "panorama.webp") as source:
        strip = source.convert("RGB").resize((256, 80), Image.Resampling.LANCZOS)
    # Copy the neighbours before blurring to preserve the horizontal wrap.
    repeated = Image.new("RGB", (768, 80))
    for x in (0, 256, 512):
        repeated.paste(strip, (x, 0))
    frost = repeated.filter(ImageFilter.GaussianBlur(3.5)).crop((256, 0, 512, 80))
    frost.save(output / f"{name}.webp", quality=82, method=6)
