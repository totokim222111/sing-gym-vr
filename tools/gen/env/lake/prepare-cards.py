"""Preserve generated alpha; remove the generator's faint exterior glow.
No downloaded images. Run after copying the four built-in ImageGen originals.
"""
from pathlib import Path
from PIL import Image, ImageFilter, ImageOps, ImageDraw
import numpy as np

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
OUT=ROOT/'public/environments/lake'
records=[]
for name in ['cliff','snow','islet','cloud']:
    source=HERE/f'{name}-original.png'
    if not source.exists():
        continue
    im=Image.open(source).convert('RGBA')
    a=np.asarray(im.getchannel('A')).astype(float)
    # Keep the opaque painted body. This also removes colored matte bloom.
    matte=np.uint8(np.clip((a-240)/12,0,1)*255)
    im.putalpha(Image.fromarray(matte))
    bbox=Image.fromarray(np.uint8(matte>128)*255).getbbox()
    im=im.crop(bbox)
    # Flat rock/foothill waterlines, rather than the generated soft oval base.
    if name=='snow':
        im=im.crop((0,0,im.width,im.height-25))
    if name=='cliff':
        im=im.crop((0,0,im.width,im.height-2))
    im.thumbnail((1536,1024) if name in ['cliff','snow'] else (1024,768),Image.Resampling.LANCZOS)
    # A 2px transparent gutter avoids clamp sampling the silhouette at edges.
    im=ImageOps.expand(im,border=2,fill=(0,0,0,0))
    im.save(OUT/f'{name}.webp',quality=94,alpha_quality=100,method=6)
    records.append({'name':name,'size':im.size,'rgba8MipBytes':round(im.width*im.height*4*4/3)})
    preview=Image.new('RGBA',im.size,'#a0d4ee');preview.alpha_composite(im)
    preview.convert('RGB').save(HERE/f'{name}-matte-check.jpg',quality=90)
import json
(HERE/'assets.json').write_text(json.dumps(records,indent=2)+'\n')
print(json.dumps(records))
