"""Pack approved portrait layers and independently authored hand cels."""
import json
import time
from pathlib import Path

import numpy as np
from PIL import Image

from arms.measure import GUIDE_SIZE, ORDER, audit, compare_layers, legacy_chatjip, write_report

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LANCZOS = Image.Resampling.LANCZOS


def publish(staged, target):
    # On Windows a live preview or scanner can briefly hold the old file open.
    for attempt in range(6):
        try:
            staged.replace(target)
            return
        except PermissionError:
            if attempt == 5:
                raise
            time.sleep(.1 * (attempt + 1))


def hand_frames(coach, document, calibration, guides):
    frames = []
    document["armFrames"] = []
    unit = np.array(document["canvas"]) / GUIDE_SIZE
    for index, name in enumerate(ORDER[:len(guides)]):
        guide = guides[name]
        with Image.open(HERE / "arms" / coach / (name + "-arm.webp")) as sprite:
            bounds = sprite.getchannel("A").getbbox()
            frames.append(sprite.crop(bounds).convert("RGBA"))
        scale = calibration["scale"][index]
        anchor = np.array(guide.get("anchor", guide["middle"][0])) * unit
        origin = anchor + scale * (np.array(bounds[:2]) - anchor)
        extent = (np.array(bounds[2:]) - bounds[:2]) * scale
        elbow = anchor + scale * (np.array(guide["elbow"]) * unit - anchor)
        document["armFrames"].append({
            "rect": np.rint(np.r_[origin, extent]).astype(int).tolist(),
            "elbow": np.rint(elbow).astype(int).tolist(),
        })
    return frames


def hand_strip(frames, layer, tile_size):
    width, height = tile_size
    stride = width + 4
    strip = Image.new("RGBA", (stride * len(frames), height + 4))
    for index, frame in enumerate(frames):
        cell = np.asarray(frame.resize(tile_size, LANCZOS))
        padded = np.pad(cell, ((2, 2), (2, 2), (0, 0)), mode="edge")
        strip.paste(Image.fromarray(padded), (index * stride, 0))
    layer.update(frames=len(frames), stride=stride, tile=[0, 0, width, height])
    return strip


def compile_rig(coach, profile, calibration):
    source = HERE / "approved" / coach
    document = json.loads((source / "rig.json").read_text(encoding="utf8"))
    layers = document["layers"]
    guides = json.loads((HERE / "arms" / coach / "guides.json").read_text())
    document.pop("handRect", None)
    document["animation"] = profile

    blocks = []
    with Image.open(source / document["atlas"]) as image:
        source_atlas = image.convert("RGBA")
        for layer in layers:
            x, y, w, h = layer["tile"]
            if layer["name"] == "hand":
                frames = hand_frames(coach, document, calibration, guides)
                tile_size = (320, 600)
                strip = hand_strip(frames, layer, tile_size)
            else:
                # Copy every frame, its gutters, and its original mesh unchanged.
                strip_width = layer["stride"] * layer["frames"]
                strip = source_atlas.crop((x - 2, y - 2, x - 2 + strip_width, y + h + 2))
            blocks.append((layer, strip))

    # Preserve RIG-7 UVs as well as its pixels so GPU mip alignment is identical.
    atlas_width, atlas_height = document["size"]
    atlas = Image.new("RGBA", (atlas_width, atlas_height))
    if coach == "chatjip":
        # The approved fringe touches the old hand strip. Its last mip-filtered
        # row samples this eight-texel guard at studio resolution.
        with Image.open(HERE / "arms/chatjip/fringe-gutter.png") as gutter:
            atlas.paste(gutter, (764, 623))
    occupied = []
    for layer, strip in blocks:
        x, y = calibration["tiles"][layer["name"]]
        left, top = x - 2, y - 2
        right, bottom = left + strip.width, top + strip.height
        if left < 0 or top < 0 or right > atlas_width or bottom > atlas_height or any(
            left < r and right > l and top < b and bottom > t for l, t, r, b in occupied
        ):
            raise ValueError(f"{coach}: invalid atlas placement for {layer['name']}")
        occupied.append((left, top, right, bottom))
        atlas.paste(strip, (left, top))
        layer["tile"][:2] = [x, y]

    out = ROOT / "public/assets/coach" / coach / "rig"
    out.mkdir(parents=True, exist_ok=True)
    texture = out / "portrait.webp.tmp"
    manifest = out / "rig.json.tmp"
    atlas.save(texture, format="WEBP", lossless=True, exact=True, method=5)
    manifest.write_text(json.dumps(document, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    with Image.open(texture) as decoded:
        poses = audit(coach, document, decoded, calibration, guides)
        backup = ROOT / ".local/rig7-backup" / coach
        baseline = backup if (backup / "rig.json").is_file() else source
        record = {"poses": poses, "baseline": str(baseline.relative_to(ROOT).as_posix()),
                  "changedPixels": compare_layers(baseline, document, decoded)}
        if coach == "chatjip" and baseline == backup:
            record["previousPoses"] = legacy_chatjip(backup, poses["wave"]["facePx"])
    publish(texture, out / document["atlas"])
    publish(manifest, out / "rig.json")
    print(coach, len(layers), "layers,", (out / document["atlas"]).stat().st_size, "WebP bytes")
    return record


def build_cast():
    profiles = json.loads((ROOT / "src/coach/rig/profiles.json").read_text(encoding="utf8"))
    cheer = json.loads((ROOT / "src/coach/rig/cheer.json").read_text(encoding="utf8"))
    for profile in profiles.values():
        profile["clips"] = {"cheer": cheer, **profile["clips"]}
    calibration = json.loads((HERE / "arms/calibration.json").read_text())
    write_report({coach: compile_rig(coach, profile, calibration[coach])
                  for coach, profile in profiles.items()})

