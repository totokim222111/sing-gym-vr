"""Deterministic, exterior-connected background removal. Never writes to source/pose.

python -m pip install -r tools/requirements-assets.txt
python tools/prepare-coach-assets.py [--source PATH] [--qa .local/qa]
The QA contact sheets deliberately show every output against both grey and blue.
"""
from pathlib import Path
import argparse
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

IDS = ['chatjip', 'gemhwang', 'claude', 'grok', 'deepseek']
EXPRESSIONS = ['deadpan', 'delight', 'smug', 'pout', 'angry', 'shock',
               'tears', 'sleepy', 'suspicious', 'idea', 'embarrassed', 'apology']


def cutout(image, *, illustration=False, expression=False):
    rgb = np.asarray(image.convert('RGB')).astype(np.float32)
    if illustration:
        # Some reference crops include a sheet rule passing through the last few
        # rows of the soles. Interpolate only that scanline, preserving the feet.
        for y in range(int(len(rgb)*.94), len(rgb)-1):
            if np.mean(rgb[y].min(1) < 200) > .85:
                rgb[y] = (rgb[y-1] + rgb[y+1]) * .5
    lo, hi = rgb.min(2), rgb.max(2)
    h, w = lo.shape
    # Near-white background is traversable; the ink contour encloses white hair/clothes.
    background = (lo > (237 if illustration else 232)) & (hi-lo < 22)
    if not expression:
        bottom = np.arange(h)[:, None] > h * .83
        neutral_shadow = (hi-lo < 28) & (lo > 168)
        blue_shadow = (rgb[:,:,2] > rgb[:,:,0]+5) & (lo > 165) & (hi-lo < 55)
        background |= bottom & (neutral_shadow | blue_shadow)
    seeds = np.zeros((h, w), bool)
    seeds[[0, -1], :] = True
    seeds[:, [0, -1]] = True
    exterior = ndi.binary_propagation(seeds & background, mask=background)
    mask = ~exterior
    if expression:
        # Subpixel gaps in scanned ink would otherwise flood silver hair. Close
        # one-pixel breaks before filling enclosed white regions, not color-keying.
        # Busts are cropped open at the bottom of the source sheet. A virtual
        # boundary at their last ink row prevents the flood entering white gloves.
        ys, _ = np.where(mask)
        last = ys.max()
        bottom_x = np.where(mask[max(0, last-2):last+1].any(0))[0]
        mask[last, bottom_x.min():bottom_x.max()+1] = True
        closed = ndi.binary_closing(np.pad(mask, 3), iterations=1)
        mask |= ndi.binary_fill_holes(closed)[3:-3, 3:-3]
        # The virtual boundary is not artwork: omit its scanline after filling.
        mask[last:] = False
    labels, count = ndi.label(mask)
    sizes = np.bincount(labels.ravel()); sizes[0] = 0
    largest = sizes.argmax()
    if expression:
        # Disconnected !!, bulbs, sparkles, tears and ? remain with the bust.
        keep = sizes >= 9
        keep[0] = False
        mask = keep[labels]
    else:
        mask = labels == largest
    # Remove antialiased white matte outside the contour. Recover edge alpha from
    # nearby opaque ink, then unmix the white source rather than darkening the rim.
    inside = ndi.distance_transform_edt(mask)
    core = inside > 1.5
    _, nearest = ndi.distance_transform_edt(~core, return_indices=True)
    fg = rgb[nearest[0], nearest[1]]
    denom = 255-fg
    estimate = np.clip(np.sum((255-rgb)*denom, axis=2) / np.maximum(np.sum(denom*denom, axis=2), 1), 0, 1)
    edge = mask & (inside <= 1.5)
    alpha = mask.astype(np.float32)
    alpha[edge] = estimate[edge]
    clean = rgb.copy()
    clean[edge] = np.clip(255-(255-rgb[edge])/np.maximum(alpha[edge,None], .02), 0, 255)
    # RGB bleed through fully transparent texels keeps mip levels free of white halos.
    _, nearest_visible = ndi.distance_transform_edt(~mask, return_indices=True)
    clean[~mask] = clean[nearest_visible[0][~mask], nearest_visible[1][~mask]]
    result = Image.fromarray(np.dstack([clean, alpha*255]).astype(np.uint8), 'RGBA')
    bbox = result.getbbox()
    if not bbox:
        raise ValueError('No foreground found')
    result = result.crop(bbox)
    padded = Image.new('RGBA', (result.width+16, result.height+16))
    padded.paste(result, (8, 8))
    padded_pixels = np.array(padded)
    invisible = padded_pixels[:,:,3] == 0
    _, near = ndi.distance_transform_edt(invisible, return_indices=True)
    padded_pixels[invisible, :3] = padded_pixels[near[0][invisible], near[1][invisible], :3]
    return Image.fromarray(padded_pixels)


def main():
    from stems.local_config import local_config
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=local_config().get('coachAssetsSource'))
    parser.add_argument('--output', type=Path, default=Path('public/assets/coach'))
    parser.add_argument('--qa', type=Path, default=Path('.local/qa'))
    args = parser.parse_args()
    if args.source is None:
        parser.error('--source 또는 .local/config.json의 coachAssetsSource로 코치 원본 폴더를 지정해 주세요.')
    records, previews = [], []

    def save(im, relative):
        target = args.output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        im.save(target, optimize=True)
        records.append({'path': f'assets/coach/{relative.as_posix()}', 'w': im.width, 'h': im.height})
        previews.append((str(relative), im))

    for character in IDS:
        for style in ['chibi', 'illustration']:
            source = args.source / 'comfyui/references' / character / style / 'front.png'
            save(cutout(Image.open(source), illustration=style == 'illustration'),
                 Path(character) / style / 'front.png')

    sheet = Image.open(args.source / 'chatjip/master-chibi-v03.png')
    # Crop below the labels and inside separators; the last row ends at the source edge.
    xs = [8, 284, 563, 840, 1117, 1394, 1667]
    for n, name in enumerate(EXPRESSIONS):
        col, row = n % 6, n // 6
        box = (xs[col], 542 if row == 0 else 763, xs[col+1]-6, 731 if row == 0 else 938)
        save(cutout(sheet.crop(box), expression=True), Path('chatjip/chibi/expr') / f'{name}.png')

    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / 'manifest.json').write_text(json.dumps({'version': 1, 'files': records}, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    args.qa.mkdir(parents=True, exist_ok=True)
    for group, items in [('fronts', previews[:10]), ('expressions', previews[10:])]:
        for color, bg in [('grey', '#737780'), ('blue', '#347cc1')]:
            cols = 5 if group == 'fronts' else 6
            cell_w, cell_h = (300, 640) if group == 'fronts' else (290, 240)
            canvas = Image.new('RGB', (cols*cell_w, ((len(items)+cols-1)//cols)*cell_h), bg)
            draw = ImageDraw.Draw(canvas)
            for n, (label, im) in enumerate(items):
                im = im.copy(); im.thumbnail((cell_w-20, cell_h-40), Image.Resampling.LANCZOS)
                x, y = (n%cols)*cell_w+(cell_w-im.width)//2, (n//cols)*cell_h+24
                canvas.paste(im, (x, y), im)
                draw.text(((n%cols)*cell_w+8, (n//cols)*cell_h+5), label, fill='white')
            canvas.save(args.qa / f'{group}-{color}.png')
    print(f'Prepared {len(records)} PNGs; manifest: {args.output / "manifest.json"}; QA: {args.qa}')


if __name__ == '__main__':
    main()
