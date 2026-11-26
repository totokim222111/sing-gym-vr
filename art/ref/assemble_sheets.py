"""Lay out unretouched imagegen panels and Blender renders for review."""

import os
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[2]
REFS = ROOT / "art/ref"
NATURE = ROOT / ".local/blender2/nature"
OUTPUT = ROOT / "tools/shots/blender2"
INK = "#202f38"
SECONDARY = "#465b64"
PAPER = "#f3f5f5"
LINE = "#cdd8d9"
GAP = 20
MARGIN = 34


def font(size, bold=False):
    filename = "segoeuib.ttf" if bold else "segoeui.ttf"
    return ImageFont.truetype(str(Path(os.environ.get("WINDIR", "")) / "Fonts" / filename), size)


def start(size, title, subtitle):
    sheet = Image.new("RGB", size, PAPER)
    draw = ImageDraw.Draw(sheet)
    draw.text((MARGIN, 21), title, font=font(39, True), fill=INK)
    draw.text((MARGIN, 76), subtitle, font=font(21), fill=SECONDARY)
    return sheet, draw


def frame(draw, x, y, width, height, footer=92):
    draw.rectangle((x, y, x + width - 1, y + height + footer - 1), fill="#ffffff", outline=LINE, width=1)
    draw.line((x, y + height, x + width, y + height), fill=LINE, width=1)


def artwork(sheet, path, x, y, width, height):
    with Image.open(path) as art:
        art = art.convert("RGB")
        art.thumbnail((width, height), Image.Resampling.LANCZOS)
        sheet.paste(art, (x + (width - art.width) // 2, y + (height - art.height) // 2))


def label(draw, x, y, number, name, detail=None):
    draw.text((x + 17, y + 9), number, font=font(50, True), fill=INK)
    indent = 91 if len(number) == 2 else 65
    if detail is None:
        draw.text((x + indent, y + 25), name, font=font(28, True), fill=INK)
    else:
        draw.text((x + indent, y + 13), name, font=font(23, True), fill=INK)
        draw.text((x + indent, y + 47), detail, font=font(19), fill=SECONDARY)


def ref_sheet(kind, title, subtitle, names, ratio, palette=False):
    width = 1000
    height = round(width / ratio)
    y = 120
    dimensions = (MARGIN * 2 + 3 * width + 2 * GAP, y + height + 92 + MARGIN)
    sheet, draw = start(dimensions, title, subtitle)
    if palette:
        for i, (name, swatch) in enumerate((("Mint", "#3FD6B0"), ("Coral", "#FF7A59"))):
            x = dimensions[0] - MARGIN - (2 - i) * 194
            draw.rounded_rectangle((x, 40, x + 30, 70), radius=5, fill=swatch, outline=LINE)
            draw.text((x + 41, 43), f"{name} {swatch}", font=font(19), fill=INK)
    for index, name in enumerate(names, 1):
        x = MARGIN + (index - 1) * (width + GAP)
        frame(draw, x, y, width, height)
        source = "pov-wrist" if kind == "pov" else kind
        artwork(sheet, REFS / f"{source}-{index}.png", x, y, width, height)
        label(draw, x, y + height, str(index), name)
    sheet.save(OUTPUT / f"ref-{kind}.png")


def nature_sheet():
    models = json.loads((NATURE / "index.json").read_text(encoding="utf-8"))
    width, height, footer = 520, 400, 84
    y = 120
    dimensions = (MARGIN * 2 + 4 * width + 3 * GAP, y + 3 * (height + footer) + 2 * GAP + MARGIN)
    sheet, draw = start(dimensions, "Lake nature shortlist",
                        "Kenney Nature Kit 2.1 / CC0  •  shared orthographic camera and dawn lighting  •  triangle counts per source mesh")
    for model in models:
        index = model["number"] - 1
        row, col = divmod(index, 4)
        x = MARGIN + col * (width + GAP)
        top = y + row * (height + footer + GAP)
        frame(draw, x, top, width, height, footer)
        artwork(sheet, NATURE / f"{index + 1:02d}.png", x, top, width, height)
        label(draw, x, top + height, f"{index + 1:02d}", model["title"],
              f'{model["triangles"]:,} tris  /  {Path(model["source"]).stem}')
    sheet.save(OUTPUT / "cc0-nature.png")


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    gloves = ("Pillow knuckle", "Scalloped crown", "Wide knuckle roll")
    ref_sheet("glove", "Boxing glove / turnaround", "Read left to right, then top to bottom: impact face, thumb side, hand-back, wrist.", gloves, 1, True)
    ref_sheet("pov", "Boxing glove / first-person guard", "Variants 1–3 match the turnaround sheet. Player’s left hand is mint and right hand is coral.", gloves, 2, True)
    ref_sheet("pad", "Focus mitt / target silhouettes", "Front and side profiles for each concept.", ("Cushioned bowl", "Wrapped shoulders", "Crescent cushion"), 1.5)
    ref_sheet("lake", "Lake / prop silhouettes", "Shoreline rocks, pine island, reed clump and lily group. Palette and light drawn from the lake panorama.", ("Broken granite", "Layered slate", "Mossy boulders"), 2)
    nature_sheet()


if __name__ == "__main__":
    main()
