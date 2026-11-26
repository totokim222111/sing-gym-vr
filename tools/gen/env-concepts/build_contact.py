"""Format selected image_gen outputs and assemble the requested comparison sheet."""
import os
from pathlib import Path
import hashlib
import json
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "tools/gen/env-concepts"
DEST = ROOT / "docs/concepts"
DEST.mkdir(parents=True, exist_ok=True)
SELECTED = {"a": "env-a-02.png", "b": "env-b-01.png", "c": "env-c-01.png"}
LABELS = {"a": "A 새벽 호수", "b": "B 노을 해안", "c": "C 하늘섬"}
TARGET = (1664, 936)
results = []
for concept, filename in SELECTED.items():
    original = SOURCE / "originals" / filename
    with Image.open(original) as source:
        image = source.convert("RGB")
        width, height = image.size
        # Native tool output is 1672x941; trim only 8x5 peripheral pixels
        # to fulfill exact 16:9 without stretching the artwork.
        assert (width, height) == (1672, 941), (filename, image.size)
        left, top = (width - TARGET[0]) // 2, (height - TARGET[1]) // 2
        image = image.crop((left, top, left + TARGET[0], top + TARGET[1]))
        output = DEST / f"env-{concept}.png"
        image.save(output)
        results.append({
            "concept": concept.upper(),
            "source": str(original.relative_to(ROOT)).replace(chr(92), "/"),
            "output": str(output.relative_to(ROOT)).replace(chr(92), "/"),
            "native_size": [width, height],
            "final_size": list(image.size),
            "formatting": "center trim: 4px left/right, 2px top, 3px bottom; no resampling",
            "sha256": hashlib.sha256(output.read_bytes()).hexdigest(),
        })

tile_w, tile_h, margin, gap, label_h = 960, 540, 32, 24, 88
sheet = Image.new("RGB", (margin * 2 + tile_w * 3 + gap * 2,
                          margin * 2 + tile_h + label_h), "white")
draw = ImageDraw.Draw(sheet)
font_path = (Path(os.environ.get("WINDIR", "")) / "Fonts" / "malgunbd.ttf")
if not font_path.exists():
    font_path = (Path(os.environ.get("WINDIR", "")) / "Fonts" / "malgun.ttf")
font = ImageFont.truetype(str(font_path), 36)
for index, concept in enumerate(SELECTED):
    x = margin + index * (tile_w + gap)
    with Image.open(DEST / f"env-{concept}.png") as image:
        sheet.paste(image.resize((tile_w, tile_h), Image.Resampling.LANCZOS),
                    (x, margin))
    draw.text((x + tile_w // 2, margin + tile_h + label_h // 2),
              LABELS[concept], font=font, fill="#2b2f4a", anchor="mm")
contact = DEST / "env-contact.png"
sheet.save(contact)
with Image.open(contact) as check:
    check.verify()
for concept in SELECTED:
    with Image.open(DEST / f"env-{concept}.png") as check:
        assert check.width >= 1536
        assert check.width * 9 == check.height * 16
        check.verify()
(SOURCE / "verification.json").write_text(json.dumps({
    "tool": "built-in image_gen",
    "selected_images": results,
    "contact": {"path": "docs/concepts/env-contact.png", "size": list(sheet.size),
                "labels": list(LABELS.values()), "background": "#ffffff"},
    "checks": ["PNG decodes", "each final image >=1536px wide",
               "each final image exact 16:9", "native originals preserved"],
}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"final_size": TARGET, "contact_size": sheet.size,
                  "outputs": [r["output"] for r in results] + ["docs/concepts/env-contact.png"]},
                 ensure_ascii=False))
