"""ImageGen originals -> bounded game textures. No external assets or inference."""
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter
import json

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
OUT=ROOT/'public/environments/coast'
OUT.mkdir(parents=True,exist_ok=True)

sky=Image.open(HERE/'panorama-v2-original.png').convert('RGB').resize((4096,1024),Image.Resampling.LANCZOS)
# Join the rear view in a broad symmetric cross-fade, no bright vertical seam.
w,h=sky.size
band=320
for x in range(band):
    amount=(1-x/band)**2*.5
    for y in range(h):
        a=sky.getpixel((x,y));b=sky.getpixel((w-1-x,y))
        # Original, unmodified paired pixels; both boundaries meet in one color.
        c=tuple(round(a[k]*(1-amount)+b[k]*amount) for k in range(3))
        d=tuple(round(b[k]*(1-amount)+a[k]*amount) for k in range(3))
        sky.putpixel((x,y),c);sky.putpixel((w-1-x,y),d)
sky.save(OUT/'panorama.webp',quality=92,method=6)

atlas=Image.open(HERE/'cards-original.png').convert('RGBA')
# Deliberately trim the generated semitransparent color halos. The actual painted
# cliff silhouette remains opaque; MSAA alpha-to-coverage handles the final edge.
rects={
    'left-coast':(0,0,1335,386),
    'right-cape':(80,392,1536,783),
    'rear-hills':(0,842,1536,1024),
}
manifest=[]
for name,rect in rects.items():
    image=Image.open(HERE/'left-coast-original.png').convert('RGBA') if name=='left-coast' else atlas.crop(rect)
    alpha=image.getchannel('A').point(lambda a:255 if a>=235 else 0).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    image.putalpha(alpha)
    bbox=alpha.getbbox()
    if bbox: image=image.crop(bbox)
    if name=='right-cape':
        # Resample the existing rock painting below a fixed upper anchor. This
        # brings each receding cove's foot to sea level without extruded stripes.
        adjusted=Image.new('RGBA',image.size)
        anchor=100
        for x in range(image.width):
            ys=[y for y in range(image.height) if image.getpixel((x,y))[3]>200]
            if not ys: continue
            end=max(ys)
            adjusted.paste(image.crop((x,0,x+1,anchor)),(x,0))
            if end>anchor:
                strip=image.crop((x,anchor,x+1,end+1)).resize((1,image.height-anchor),Image.Resampling.BICUBIC)
                adjusted.paste(strip,(x,anchor))
        image=adjusted
    image.thumbnail((2040,2040),Image.Resampling.LANCZOS)
    # Transparent padding gives safe sampling around all card silhouettes.
    framed=Image.new('RGBA',(image.width+8,image.height+8))
    framed.paste(image,(4,4))
    framed.save(OUT/f'{name}.webp',quality=94,method=6,exact=True)
    manifest.append({'file':f'{name}.webp','width':framed.width,'height':framed.height})
manifest.insert(0,{'file':'panorama.webp','width':4096,'height':1024})
meadow=Image.open(HERE/'meadow-v2-original.png').convert('RGB').resize((1024,1024),Image.Resampling.LANCZOS)
# Match both tile borders using the original paired colors, preserving brushwork.
for horizontal in (True,False):
    for k in range(40):
        mix=(1-k/40)**2*.5
        for j in range(1024):
            p=(k,j) if horizontal else (j,k)
            q=(1023-k,j) if horizontal else (j,1023-k)
            a=meadow.getpixel(p);b=meadow.getpixel(q)
            meadow.putpixel(p,tuple(round(a[c]*(1-mix)+b[c]*mix) for c in range(3)))
            meadow.putpixel(q,tuple(round(b[c]*(1-mix)+a[c]*mix) for c in range(3)))
meadow.save(OUT/'meadow-paint.webp',quality=94,method=6)
manifest.append({'file':'meadow-paint.webp','width':1024,'height':1024})
rear=Image.open(HERE/'rear-v2-original.png').convert('RGBA')
alpha=rear.getchannel('A').point(lambda a:255 if a>=225 else 0).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
rear.putalpha(alpha);rear=rear.crop(alpha.getbbox());rear.thumbnail((2040,2040),Image.Resampling.LANCZOS)
framed=Image.new('RGBA',(rear.width+8,rear.height+8));framed.paste(rear,(4,4));framed.save(OUT/'rear-hamlet.webp',quality=94,method=6,exact=True)
manifest.append({'file':'rear-hamlet.webp','width':framed.width,'height':framed.height})
for item in manifest:item['gpuBytesRGBA8WithMips']=round(item['width']*item['height']*4*4/3)
(HERE/'assets.json').write_text(json.dumps({'generationCalls':6,'revisionGenerationCalls':3,'textures':manifest,'gpuBytes':sum(x['gpuBytesRGBA8WithMips'] for x in manifest)},indent=2)+'\n')
print(json.dumps(manifest,indent=2))
