"""Generate every coach PNG and the four experimental Lake billboards."""

import argparse
import gzip
import json
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
from PIL import Image

from mesh import atomic_write, flat_mesh, svg_document
from quality import measure
from relief import make_relief
from trace import PROFILES, Trace

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public"
COACH = PUBLIC / "assets/coach"
LAKE = PUBLIC / "environments/lake"
COACH_OUT = PUBLIC / "assets/coach-vector"
LAKE_OUT = PUBLIC / "environments-vector"
CARDS = {"chatjip/chibi/front", "chatjip/chibi/pose/demoGuard", "chatjip/chibi/pose/cheer"}


def metadata(data, triangles, ms):
    return {"bytes": len(data), "gzipBytes": len(gzip.compress(data, mtime=0)),
            "triangles": triangles, "generationMs": round(ms, 1)}


def fit(trace, limit):
    tolerances = (1.06,) if trace.environment else (.42, .52, .64, .79, .88, .98, 1.10, 1.25, 1.47, 1.8, 2.2, 2.7, 3.35)
    for epsilon in tolerances:
        regions = trace.regions(epsilon)
        raw, triangles = flat_mesh(regions, trace.size, transparent=trace.environment)
        if triangles <= limit:
            return regions, raw, triangles, epsilon
    raise ValueError(f"No tolerance produced <= {limit} triangles (last count {triangles})")


def write_asset(path, source, output, scale, environment, illustration, profile, card, name):
    started = perf_counter()
    trace = Trace(source, scale, profile, environment, illustration)
    limit = 8000 if not environment and not illustration else float("inf")
    regions, flat, triangles, epsilon = fit(trace, limit)
    svg = svg_document(regions, source.size)
    variants = {"flat": metadata(flat, triangles, (perf_counter() - started) * 1000)}
    metrics = measure(source, svg)
    atomic_write(output.with_suffix(".svg"), svg)
    atomic_write(output.with_suffix(".vec"), flat)
    if card:
        for mode in ("pillow", "bevel"):
            started = perf_counter()
            raw, count = make_relief(trace, regions, bevel=mode == "bevel")
            variants[mode] = metadata(raw, count, (perf_counter() - started) * 1000)
            atomic_write(output.with_suffix(f".{mode}.vec"), raw)
    manifest = {
        "id": name, "source": path.relative_to(PUBLIC).as_posix(), "size": source.size,
        "sourceBytes": path.stat().st_size, "svgBytes": len(svg.encode("utf-8")),
        "paths": len(regions), "inkPaths": sum(region.ink for region in regions),
        "palette": len({region.rgba for region in regions}), "epsilonPx": epsilon,
        **metrics, "variants": variants,
    }
    print(f"{name}: SSIM {metrics['ssim']:.5f}, ΔE00 {metrics['deltaE00']:.3f}, {triangles} tris", flush=True)
    return manifest


def replace_eyes(source, profile):
    # Build the alternate expression in the same coordinate frame as the open
    # eyes, using the closed lid from the released sleepy expression as a stamp.
    sleepy_file = COACH / "chatjip/chibi/expr/sleepy.png"
    sleepy = Image.open(sleepy_file).convert("RGBA")
    w, h = source.size
    output = np.asarray(source).copy()
    for index, (x, y, rx, ry) in enumerate(profile["eyes"]):
        cx, cy = round(w * x), round(h * y)
        width, height = round(w * rx * 2), round(h * ry * 2)
        l, t = cx - width // 2, cy - height // 2
        area = output[t:t+height, l:l+width]
        bottom = output[min(h-1, t+height+1), l:l+width, :3]
        mask_y, mask_x = np.mgrid[-1:1:complex(0, height), -1:1:complex(0, width)]
        # Lie inside the face, retain the surrounding cheek/hair and repair
        # the iris with nearby skin before compositing the registered lid.
        feather = np.clip((1.02 - (mask_x**4 + mask_y**4)**.25) * 7, 0, 1)[..., None]
        interior = area[(mask_y > .56) & (np.abs(mask_x) < .60), :3]
        skin_candidates = interior[(interior[:, 0] > 220) & (interior[:, 1] > 161)]
        skin = np.median(skin_candidates if len(skin_candidates) else bottom, axis=0)
        box = ((.267, .694, .439, .824), (.573, .596, .752, .719))[index]
        crop = sleepy.crop(tuple(round(value * sleepy.size[i % 2]) for i, value in enumerate(box)))
        lid = np.asarray(crop.resize((width, max(1, round(height * .40))), Image.Resampling.BICUBIC))
        opacity = np.where((lid[..., 3] > 230) & (lid[..., :3].max(axis=2) < 130),
                           np.clip((150 - lid[..., :3].mean(axis=2)) / 125, 0, 1), 0)
        healed = np.broadcast_to(skin, area[..., :3].shape).copy()
        target = healed[height // 3:height // 3 + len(lid)]
        target[:] = lid[..., :3] * opacity[..., None] + target * (1 - opacity[..., None])
        area[..., :3] = np.rint(area[..., :3] * (1 - feather) + healed * feather).astype(np.uint8)
    return Image.fromarray(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--one", help="Process a single matching id for iteration; leave published manifests intact")
    parser.add_argument("--no-upscale", action="store_true", help="Trace coach masks at native resolution")
    args = parser.parse_args()
    cv2.setNumThreads(1)
    began = perf_counter()
    coaches, lake = [], []
    for path in sorted(COACH.rglob("*.png")):
        name = path.relative_to(COACH).with_suffix("").as_posix()
        if args.one and name != args.one:
            continue
        card = name in CARDS
        profile = PROFILES[path.stem] if card else None
        output = COACH_OUT / name
        source = Image.open(path).convert("RGBA")
        scale = 1 if args.no_upscale else 2
        row = write_asset(path, source, output, scale, False, "illustration/" in name, profile, card, name)
        if card and "eyes" in profile:
            start = perf_counter()
            blink = Trace(replace_eyes(source, profile), scale, profile)
            _, raw, tris, _ = fit(blink, 8000)
            row["variants"]["blink"] = metadata(raw, tris, (perf_counter() - start) * 1000)
            atomic_write(output.with_suffix(".blink.vec"), raw)
        coaches.append(row)
    for name in ("cliff", "islet", "snow", "cloud"):
        if args.one and name != args.one:
            continue
        path = LAKE / f"{name}.webp"
        lake.append(write_asset(path, Image.open(path).convert("RGBA"), LAKE_OUT / name,
                                1, True, False, None, False, name))
    if not args.one:
        for directory, rows in ((COACH_OUT, coaches), (LAKE_OUT, lake)):
            atomic_write(directory / "manifest.json", json.dumps({"version": 1, "assets": rows}, indent=2) + "\n")
    elif not (coaches or lake):
        parser.error(f"Unknown asset: {args.one}")
    print(f"Vectorized {len(coaches)} coach and {len(lake)} lake assets in {perf_counter() - began:.2f}s")


if __name__ == "__main__":
    main()
