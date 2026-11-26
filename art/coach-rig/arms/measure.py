"""Audit decoded atlas silhouettes and anatomical guides in displayed canvas pixels."""
from pathlib import Path
import json
import warnings

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ORDER = ("wave", "warn", "praise", "cheer", "special", "bent")
GUIDE_SIZE = np.array([272, 362])


def path_length(points):
    return float(np.linalg.norm(np.diff(points, axis=0), axis=1).sum())


def width_at(mask, center, axis):
    normal = np.array([-axis[1], axis[0]]) / np.linalg.norm(axis)
    offsets = np.arange(-180, 181)
    xy = np.rint(center + offsets[:, None] * normal).astype(int)
    inside = ((xy >= 0) & (xy < mask.shape[::-1])).all(axis=1)
    samples = np.zeros(len(xy), bool)
    samples[inside] = mask[xy[inside, 1], xy[inside, 0]] >= 128
    midpoint = len(xy) // 2
    if not samples[midpoint]:
        return 0
    left = np.where(~samples[:midpoint])[0]
    right = np.where(~samples[midpoint:])[0]
    return int((midpoint + right[0] if len(right) else len(samples)) -
               (left[-1] + 1 if len(left) else 0))


def measure(tile, size, points, elbow, face_length, palm_to_hand):
    alpha = np.array(tile.resize(size, Image.Resampling.BILINEAR))
    wrist = points[0]
    folded = len(points) == 2
    if not folded:
        # Snap the exposed fingertip to the distal silhouette in a small landmark window.
        contours, _ = cv2.findContours(np.uint8(alpha >= 128), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        contour = max(contours, key=cv2.contourArea)[:, 0, :]
        nearby = contour[np.linalg.norm(contour - points[-1], axis=1) < .055 * face_length]
        if len(nearby):
            points[-1] = nearby[np.argmax((nearby - points[-1]) @ (points[-1] - points[-2]))]
    length = path_length(points) * (palm_to_hand if folded else 1)
    axis = elbow - wrist
    direction = axis / np.linalg.norm(axis)
    widths = [width_at(alpha, wrist + direction * dist * face_length, direction)
              for dist in (.015, .065, .12, .18, .25)]
    ratio = length / face_length
    continuity = max(widths) / max(1, min(widths))
    contours, _ = cv2.findContours(np.uint8(np.asarray(tile) >= 128), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    contour = max(contours, key=cv2.contourArea)
    # Count excess perimeter over a 1.5-texel polygonal simplification.
    roughness = cv2.arcLength(contour, True) / cv2.arcLength(cv2.approxPolyDP(contour, 1.5, True), True)
    issues = []
    if not .72 <= ratio <= .90:
        issues.append("hand / face outside 0.72–0.90")
    if not all(widths) or continuity > 1.48 or min(widths) < .15 * face_length:
        issues.append("wrist-to-forearm discontinuity")
    if roughness > 1.10:
        issues.append("rough alpha contour")

    return dict(handFace=round(ratio, 4), handPx=round(length, 1), facePx=round(face_length, 1),
                foldedEstimate=folded, wristToForearmPx=widths, maxWidthRatio=round(continuity, 3),
                alphaPerimeterRatio=round(roughness, 4), warnings=issues)


def legacy_chatjip(folder, face_length):
    doc = json.loads((folder / "rig.json").read_text(encoding="utf8"))
    layer = next(l for l in doc["layers"] if l["name"] == "hand")
    x, y, w, h = layer["tile"]
    # The RIG-7 shader mapped every texture cell onto .207 × .401 canvas heights.
    size = tuple(round(n * doc["canvas"][1]) for n in (.207, .401))
    unit = np.array(size) / (w, h)
    marks = [[[100, 251], [100, 140], [100, 1]], [[103, 247], [78, 135]], [[121, 244], [53, 127]]]
    palm = path_length(np.array(marks[0]) * unit) / path_length(np.array(marks[0][:2]) * unit)
    with Image.open(folder / doc["atlas"]) as atlas:
        result = {}
        for index, name in enumerate(ORDER[:3]):
            left = x + index * layer["stride"]
            tile = atlas.crop((left, y, left + w, y + h)).getchannel("A")
            result[name] = measure(tile, size, np.array(marks[index]) * unit,
                                   np.array([w / 2, h]) * unit, face_length, palm)
        return result


def compare_layers(folder, document, atlas):
    old = json.loads((folder / "rig.json").read_text(encoding="utf8"))
    changed = {}
    with Image.open(folder / old["atlas"]) as previous:
        for index, layer in enumerate(document["layers"]):
            if layer["name"] == "hand":
                continue
            source = old["layers"][index]
            assert layer["name"] == source["name"] and layer["frames"] == source["frames"]
            x, y, w, h = source["tile"]
            u, v = layer["tile"][:2]
            width = source["stride"] * source["frames"]
            before = previous.crop((x-2, y-2, x-2+width, y+h+2))
            after = atlas.crop((u-2, v-2, u-2+width, v+h+2))
            changed[layer["name"]] = int(np.any(np.array(before) != np.array(after), axis=2).sum())
    if any(changed.values()):
        raise ValueError(f"Protected artwork changed: {changed}")
    return changed


def audit(coach, document, atlas, calibration, guides):
    hand = next(l for l in document["layers"] if l["name"] == "hand")
    sx, sy, tw, th = hand["tile"]
    canvas = np.array(document["canvas"])
    unit = canvas / GUIDE_SIZE
    face = np.array(calibration["face"]).reshape(2, 2) * unit
    face_length = path_length(face)
    neutral = np.array(guides["wave"]["middle"]) * unit
    palm_to_hand = path_length(neutral) / path_length(neutral[:2])
    results = {}
    for i, name in enumerate(ORDER[:hand["frames"]]):
        guide = guides[name]
        sprite = Image.open(HERE / coach / (name + "-arm.webp"))
        bounds = sprite.getchannel("A").getbbox()
        x, y, w, h = document["armFrames"][i]["rect"]
        factor = np.array([w / (bounds[2] - bounds[0]), h / (bounds[3] - bounds[1])])
        points = (np.array(guide["middle"]) * unit - bounds[:2]) * factor
        tile_x = sx + i * hand["stride"]
        tile = atlas.crop((tile_x, sy, tile_x + tw, sy + th)).getchannel("A")
        elbow = np.array(document["armFrames"][i]["elbow"]) - [x, y]
        if "forearm" in guide:
            elbow = (np.array(guide["forearm"]) * unit - bounds[:2]) * factor
        result = measure(tile, (round(w), round(h)), points, elbow, face_length, palm_to_hand)
        if "partner" in guide:
            partner = guide["partner"]
            second = measure(tile, (round(w), round(h)),
                             (np.array(partner["middle"]) * unit - bounds[:2]) * factor,
                             (np.array(partner["forearm"]) * unit - bounds[:2]) * factor,
                             face_length, palm_to_hand)
            result["otherHand"] = second
            result["warnings"].extend("other hand: " + issue for issue in second["warnings"])
        if result["warnings"]:
            warnings.warn(f"{coach}/{name}: {', '.join(result['warnings'])}", stacklevel=2)
        results[name] = result
    return results


def write_report(report):
    target = HERE.parents[2] / "tools/shots/rig8/ratios.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
