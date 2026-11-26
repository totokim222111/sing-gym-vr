"""Rotoscope the generated full busts using quarter-scale artist guides.

An inner/outer trimap confines graph cut to the arm boundary. Registered
neutral pixels seed ambiguous spaces between fingers. Keep the original
subpixel transparency wherever the generated arm meets the clear background.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
SIZE = (1086, 1448)
GUIDE = np.array([272, 362])


def trace_edge(gradient, points, first, last, radius=22):
    """Find the continuous ink stroke closest to a hand-traced forearm edge."""
    ys = np.arange(first, last + 1)
    guide = np.interp(ys, points[:, 1], points[:, 0])
    offsets = np.arange(-radius, radius + 1)
    xs = np.clip(np.rint(guide[:, None] + offsets).astype(int), 0, gradient.shape[1] - 1)
    cost = .022 * np.abs(offsets)[None, :] - gradient[ys[:, None], xs]
    previous = cost[0].copy()
    links = []
    travel = np.abs(offsets[:, None] - offsets[None, :])
    for i in range(1, len(ys)):
        total = previous[:, None] + .22 * travel + 10 * (travel > 3)
        link = np.argmin(total, axis=0)
        links.append(link)
        previous = cost[i] + total[link, np.arange(len(offsets))]
    index = int(np.argmin(previous))
    path = [xs[-1, index]]
    for i in range(len(links) - 1, -1, -1):
        index = links[i][index]
        path.append(xs[i, index])
    return np.array(path[::-1])


def extract(path, entry, neutral):
    rgba = np.array(Image.open(path).convert("RGBA").resize(SIZE, Image.Resampling.LANCZOS))
    scale = np.array(SIZE) / GUIDE
    outline = np.int32(np.array(entry["outline"]) * scale)
    lo = np.maximum(outline.min(0) - 32, 0)
    hi = np.minimum(outline.max(0) + 32, SIZE)
    x, y = lo
    right, bottom = hi
    local = rgba[y:bottom, x:right]
    rgb = local[:, :, :3].copy()
    alpha = local[:, :, 3]
    ref = neutral[y:bottom, x:right]
    # Compare premultiplied color and coverage so transparent RGB is irrelevant.
    diff = np.max(np.abs(local.astype(float) * local[:, :, 3:4] / 255 -
                         ref.astype(float) * ref[:, :, 3:4] / 255), axis=2)
    rough = np.zeros(alpha.shape, np.uint8)
    cv2.fillPoly(rough, [outline - lo], 1)
    inside = cv2.distanceTransform(rough, cv2.DIST_L2, 5)
    outside = cv2.distanceTransform(1 - rough, cv2.DIST_L2, 5)
    labels = np.full(alpha.shape, cv2.GC_PR_BGD, np.uint8)
    labels[(rough > 0) | ((outside < 8) & (diff > 36))] = cv2.GC_PR_FGD
    labels[(inside < 9) & (diff < 13)] = cv2.GC_PR_BGD
    labels[inside > 14] = cv2.GC_FGD
    labels[(outside > 15) | (alpha < 12)] = cv2.GC_BGD
    cv2.setRNGSeed(8)
    cv2.grabCut(rgb, labels, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    mask = (labels & 1).astype(np.uint8)
    edits = entry.get("edges", [])
    if edits or entry.get("bands"):
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
        edge = np.maximum(abs(cv2.Sobel(gray, -1, 1, 0)),
                          abs(cv2.Sobel(alpha.astype(np.float32), -1, 1, 0)))
        edge = np.minimum(edge / 150, 1.8)
        for side, path_points in edits:
            points = np.array(path_points) * scale - lo
            a = max(0, round(points[0, 1]))
            b = min(mask.shape[0] - 1, round(points[-1, 1]))
            if a > b:
                continue
            for row, col in enumerate(trace_edge(edge, points, a, b), a):
                if side == "left":
                    mask[row, :col] = 0
                else:
                    mask[row, col + 1:] = 0
        for operation, rows in entry.get("bands", []):
            marks = np.array(rows)
            left_edge = marks[:, [1, 0]] * scale - lo
            right_edge = marks[:, [2, 0]] * scale - lo
            a = max(0, round(left_edge[0, 1]))
            b = min(mask.shape[0] - 1, round(left_edge[-1, 1]))
            if a > b:
                continue
            starts = trace_edge(edge, left_edge, a, b, radius=7)
            ends = trace_edge(edge, right_edge, a, b, radius=7)
            for row, (start, end) in enumerate(zip(starts, ends), a):
                if operation == "silhouette":
                    mask[row] = 0
                mask[row, start + 1:end] = int(operation != "cut")
    for polygon in entry.get("erase", []):
        cv2.fillPoly(mask, [np.int32(np.array(polygon) * scale - lo)], 0)
    if path.parent.name == "chatjip":
        # Silver locks seen through the fingers have a cooler hue than the fingertips.
        red, _, blue = rgb.astype(np.int16).transpose(2, 0, 1)
        distal = np.arange(mask.shape[0])[:, None] + y < entry["middle"][0][1] * scale[1] - 24
        mask[distal & (red > 115) & (blue > red + 4)] = 0
    if path.parent.name != "chatjip" or path.stem == "cheer":
        # Below the gloves, trim stray jersey and hair while retaining the ink
        # line immediately adjacent to the skin-tone region.
        red, green, blue = rgb.astype(np.int16).transpose(2, 0, 1)
        skin = (red > 105) & (red > green + 3) & (red > blue + 5)
        distance = cv2.distanceTransform(np.uint8(~skin), cv2.DIST_L2, 5)
        lower = np.arange(mask.shape[0])[:, None] + y > (entry["middle"][0][1] + 43) * scale[1]
        mask[lower & (distance > 2.5)] = 0
    count, ids, stats, _ = cv2.connectedComponentsWithStats(mask)
    if count < 2:
        raise ValueError(f"Empty arm in {path}")
    mask = np.uint8(ids == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    # Small, symmetric reconstruction filter at the working 1448-pixel height.
    smooth = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 1.25)
    coverage = np.uint8(np.clip((smooth - .27) / .46, 0, 1) * 255)
    # Generated opaque paint decodes at 253 on several plates.
    local[:, :, 3] = np.minimum(coverage, np.where(alpha >= 248, 255, alpha))
    result = np.zeros_like(rgba)
    result[y:bottom, x:right] = local
    result[result[:, :, 3] == 0] = 0
    return Image.fromarray(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("coaches", nargs="*")
    args = parser.parse_args()
    for manifest in sorted(HERE.glob("*/guides.json")):
        coach = manifest.parent.name
        if args.coaches and coach not in args.coaches:
            continue
        neutral = HERE.parent / ("" if coach == "chatjip" else coach) / "neutral.png"
        ref = np.array(Image.open(neutral).convert("RGBA"))
        for name, entry in json.loads(manifest.read_text()).items():
            source = manifest.parent / (name + ".png")
            sprite = extract(source, entry, ref)
            sprite.save(manifest.parent / (name + "-arm.webp"), lossless=True, exact=True)
