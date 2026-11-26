"""Compare the neutral face reconstructed from each RIG-5 and current atlas."""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
COACHES = ("chatjip", "gemhwang", "grok", "deepseek", "claude")
FACE = (265, 375, 850, 860)


def neutral_face(directory):
    definition = json.loads((directory / "rig.json").read_text(encoding="utf8"))
    portrait = Image.new("RGBA", tuple(definition["canvas"]))
    with Image.open(directory / definition["atlas"]) as image:
        atlas = image.convert("RGBA")
        for layer in definition["layers"]:
            name = layer["name"]
            if name in ("blush", "hand", "spark"):
                continue
            frame = 2 if name in ("eyeL", "eyeR") else 0
            x, y, w, h = layer["tile"]
            x += frame * layer["stride"]
            left, top, width, height = layer["rect"]
            cell = atlas.crop((x, y, x + w, y + h))
            portrait.alpha_composite(cell.resize((width, height), Image.Resampling.LANCZOS), (left, top))
    return np.asarray(portrait.crop(FACE), dtype=np.int16)


def main():
    baseline = ROOT / ".local/dist-rig5/assets/coach"
    current = ROOT / "public/assets/coach"
    results = {}
    for coach in COACHES:
        before = neutral_face(baseline / coach / "rig")
        after = neutral_face(current / coach / "rig")
        delta = np.abs(before - after)
        results[coach] = {
            "pixels": delta.shape[0] * delta.shape[1],
            "changedPixels": int(np.any(delta, axis=2).sum()),
            "maxChannelDelta": int(delta.max()),
            "meanChannelDelta": float(delta.mean()),
        }

    report = {"faceBoxLTRB": FACE, "channels": "RGBA", "coaches": results}
    output = ROOT / "tools/shots/rig7"
    output.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(report, indent=2)
    (output / "pixels.json").write_text(serialized + "\n", encoding="utf8")
    print(serialized)
    assert all(result["changedPixels"] == 0 for result in results.values())


if __name__ == "__main__":
    main()
