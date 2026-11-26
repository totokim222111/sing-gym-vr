"""Reproducible, offline processing of the four built-in imagegen originals."""
from pathlib import Path
from PIL import Image
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
OUT = ROOT / 'public/environments/isles'
NAMES = ('panorama', 'left', 'right', 'far')
OUT.mkdir(parents=True, exist_ok=True)
manifest = []
for name in NAMES:
    original = HERE / f'{name}-original.png'
    im = Image.open(original)
    if name == 'panorama':
        im = im.convert('RGB').resize((3072, 1024), Image.Resampling.LANCZOS)
        # Mirror-matched rear seam without introducing an exposure stripe.
        px = im.load()
        for x in range(100):
            t = (x / 100) ** 1.5
            for y in range(im.height):
                a, b = px[x, y], px[im.width - 1 - x, y]
                mean = tuple((a[k] + b[k]) / 2 for k in range(3))
                px[x, y] = tuple(round(mean[k] * (1-t) + a[k] * t) for k in range(3))
                px[im.width-1-x, y] = tuple(round(mean[k] * (1-t) + b[k] * t) for k in range(3))
        # Match edges BEFORE duplication, so the internal side-view joins also
        # share identical boundary pixels, rather than just the rear wrap seam.
        half = im.resize((1536, 1024), Image.Resampling.LANCZOS)
        strip = Image.new('RGB', (3072,1024))
        strip.paste(half, (0,0)); strip.paste(half, (1536,0))
        im = Image.new('RGB',(3072,1024))
        im.paste(strip.crop((768,0,3072,1024)),(0,0))
        im.paste(strip.crop((0,0,768,1024)),(2304,0))
    else:
        im = im.convert('RGBA')
        # Remove generated low-alpha haze outside distant silhouettes. Alpha-test
        # then preserves a clean contour without a translucent rectangular card.
        a = im.getchannel('A')
        lo, hi = (145, 215) if name == 'far' else (20, 155)
        a = a.point(lambda v: max(0, min(255, round((v-lo)*255/(hi-lo)))))
        im.putalpha(a)
        if name == 'left':
            # The tree canopy intentionally continues off the original top/left.
            # A short edge taper removes the hard cut at the card's boundary.
            pixels = a.load()
            for y in range(22):
                for x in range(im.width):
                    pixels[x,y] = int(pixels[x,y]*y/22)
            for x in range(12):
                for y in range(im.height):
                    pixels[x,y] = int(pixels[x,y]*x/12)
            im.putalpha(a)
        im.thumbnail((1536, 1536), Image.Resampling.LANCZOS)
    im.save(OUT / f'{name}.webp', quality=94, method=6, exact=True)
    manifest.append({'name': name, 'width': im.width, 'height': im.height,
                     'gpuBytesRGBA8Mipmaps': round(im.width*im.height*4*4/3)})
# Dedicated painted cloud material avoids stretching horizon rows onto a floor.
cloud_original=HERE/'cloud-floor-original.png'
floor=Image.open(cloud_original).convert('RGB').resize((768,768),Image.Resampling.LANCZOS)
floor.save(OUT/'cloud-floor.webp',quality=92,method=6)
manifest.append({'name':'cloud-floor','width':768,'height':768,'gpuBytesRGBA8Mipmaps':3145728})
grass_original=HERE/'grass-original.png'
grass=Image.open(grass_original).convert('RGB').resize((768,768),Image.Resampling.LANCZOS)
grass.save(OUT/'grass.webp',quality=93,method=6)
manifest.append({'name':'grass','width':768,'height':768,'gpuBytesRGBA8Mipmaps':3145728})
(OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n')
print(json.dumps({'textures': manifest, 'totalMiB': sum(x['gpuBytesRGBA8Mipmaps'] for x in manifest)/1048576}, indent=2))
