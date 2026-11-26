"""Rebuild the eight PNGs, manifest and gray QA sheet. Requires only Pillow.

Run from anywhere: python path/to/extract_poses.py
All sprite extraction is at original 1:1 pixel scale. No resize is performed.
"""
from collections import Counter, deque
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = ROOT / "public/assets/coach/chatjip/chibi/pose"
PADDING = 8
JOBS = [
    ("idle", "source-attempt-02a.png", 0, 0),
    ("greet", "source-attempt-02a.png", 1, 0),
    ("cheer", "source-attempt-03-cheer.png", 0, 1),
    ("warn", "source-attempt-02a.png", 1, 1),
    ("praise", "source-attempt-02b.png", 0, 0),
    ("demoJab", "source-attempt-02b.png", 1, 0),
    ("demoGuard", "source-attempt-02b.png", 0, 1),
    ("finish", "source-attempt-02b.png", 1, 1),
]


def key_green(rgb):
    """Solve green/outline mixed edge pixels; remove green from RGB as well.

    The generated green plate has slight RGB noise. Alpha below 18% is
    discarded to prevent plate noise. Visible mixed pixels are unpremultiplied
    against the measured key, with green spill capped to the other channels.
    This palette contains no intentional green, so the operation is unambiguous.
    """
    plate = Counter(rgb.getdata()).most_common(1)[0][0]
    key_r, key_g, key_b = plate
    key_excess = key_g - max(key_r, key_b)
    pixels = []
    for r, g, b in rgb.getdata():
        excess = g - max(r, b)
        if excess <= 4:
            pixels.append((r, g, b, 255))
            continue
        alpha = max(0.0, min(1.0, 1.0 - excess / key_excess))
        if alpha < 0.18:
            pixels.append((0, 0, 0, 0))
            continue
        rr = round(max(0, min(255, (r - (1-alpha)*key_r) / alpha)))
        gg = round(max(0, min(255, (g - (1-alpha)*key_g) / alpha)))
        bb = round(max(0, min(255, (b - (1-alpha)*key_b) / alpha)))
        gg = min(gg, max(rr, bb))
        pixels.append((rr, gg, bb, round(alpha * 255)))
    result = Image.new("RGBA", rgb.size)
    result.putdata(pixels)
    return result


def keep_main_component(rgba):
    """Remove isolated plate noise, keeping the single connected mascot."""
    w, h = rgba.size
    alpha = rgba.getchannel("A")
    active = bytearray(1 if a else 0 for a in alpha.getdata())
    largest = []
    for start in range(w*h):
        if not active[start]:
            continue
        active[start] = 0
        queue = deque([start])
        component = []
        while queue:
            pos = queue.popleft()
            component.append(pos)
            x, y = pos % w, pos // w
            for yy in range(max(0, y-1), min(h, y+2)):
                for xx in range(max(0, x-1), min(w, x+2)):
                    nxt = yy*w+xx
                    if active[nxt]:
                        active[nxt] = 0
                        queue.append(nxt)
        if len(component) > len(largest):
            largest = component
    keep = bytearray(w*h)
    for pos in largest:
        keep[pos] = 1
    rgba.putdata([px if keep[i] else (0, 0, 0, 0)
                  for i, px in enumerate(rgba.getdata())])
    return rgba


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sprites, records = [], []
    for pose_id, source, col, row in JOBS:
        source_path = HERE / source
        with Image.open(source_path) as original:
            rgb = original.convert("RGB")
        assert rgb.size == (1024, 1536), (source, rgb.size)
        cell_box = (col*512, row*768, (col+1)*512, (row+1)*768)
        cutout = keep_main_component(key_green(rgb.crop(cell_box)))
        bbox = cutout.getbbox()
        assert bbox is not None
        assert bbox[0] > 0 and bbox[1] > 0 and bbox[2] < 512 and bbox[3] < 768, (pose_id, bbox)
        crop = cutout.crop(bbox)
        assert crop.height >= 500, (pose_id, crop.size)
        sprite = Image.new("RGBA", (crop.width+16, crop.height+16))
        sprite.paste(crop, (PADDING, PADDING))
        assert sprite.getbbox() == (8, 8, sprite.width-8, sprite.height-8)
        assert all(g <= max(r, b)+4 for r, g, b, a in sprite.getdata() if a)
        sprite.save(OUT / f"{pose_id}.png")
        sprites.append((pose_id, sprite))
        records.append({"id": pose_id, "source": source, "sourceSHA256": hashlib.sha256(source_path.read_bytes()).hexdigest(),
                        "cellBox": cell_box, "contentBoxInCell": bbox, "w": sprite.width, "h": sprite.height,
                        "nativeContentHeight": crop.height, "pixelScale": 1.0})

    idle_height = sprites[0][1].height
    manifest = {"poses": [{"id": pose_id, "file": f"{pose_id}.png", "w": sprite.width, "h": sprite.height,
                           "heightRatio": round(sprite.height/idle_height, 8)} for pose_id, sprite in sprites]}
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2)+"\n", encoding="utf-8")
    (HERE / "extraction-report.json").write_text(json.dumps({"padding": 8, "resampling": "none; native 1:1 pixels", "poses": records}, indent=2)+"\n", encoding="utf-8")

    # One horizontal row, same native pixel scale, medium gray backdrop.
    gap, header = 24, 34
    sheet_w = sum(im.width for _, im in sprites) + gap*(len(sprites)+1)
    sheet_h = max(im.height for _, im in sprites) + header + gap*2
    sheet = Image.new("RGB", (sheet_w, sheet_h), (128, 128, 128))
    draw = ImageDraw.Draw(sheet)
    x = gap
    for pose_id, im in sprites:
        y = sheet_h-gap-im.height
        sheet.paste(im, (x, y), im)
        draw.text((x+8, 12), pose_id, fill=(240, 240, 240), stroke_width=0)
        x += im.width+gap
    sheet.save(HERE / "contact-sheet.png")

    # Additional 2x4 layout for detailed visual inspection, without resizing.
    tile_w = max(im.width for _, im in sprites)+gap*2
    tile_h = max(im.height for _, im in sprites)+header+gap*2
    detail = Image.new("RGB", (tile_w*4, tile_h*2), (128, 128, 128))
    draw = ImageDraw.Draw(detail)
    for i, (pose_id, im) in enumerate(sprites):
        x = (i%4)*tile_w+(tile_w-im.width)//2
        y = (i//4)*tile_h+tile_h-gap-im.height
        detail.paste(im, (x, y), im)
        draw.text(((i%4)*tile_w+gap, (i//4)*tile_h+12), pose_id, fill=(240, 240, 240))
    detail.save(HERE / "contact-sheet-detail.png")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
