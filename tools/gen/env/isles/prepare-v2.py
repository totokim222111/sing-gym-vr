"""Three v2 built-in imagegen assets. Offline Pillow only; old art is preserved."""
from pathlib import Path
from PIL import Image, ImageFilter
import json

HERE=Path(__file__).resolve().parent
OUT=HERE.parents[3]/'public/environments/isles'
NAMES = ('cloud-bank-v2', 'meadow-v2', 'tufts-v2')
manifest=[]
for name in NAMES:
    original=HERE/f'{name}-original.png'
    im=Image.open(original)
    if name=='meadow-v2':
        im=im.convert('RGB').resize((768,768),Image.Resampling.LANCZOS)
    elif name=='cloud-bank-v2':
        im=im.convert('RGBA')
        # Generated semi-transparent fringes have bright RGB. Erode into the
        # painted interior, then add real padding: no white rim or cropped quad.
        a=im.getchannel('A').point(lambda v:max(0,min(255,int((v-30)*255/170))))
        # Round off the short portions that touched the generation frame.
        ap=a.load()
        for y in range(im.height):
            inset=16+45*((y/im.height-.60)/.42)**2
            for x in range(min(im.width//2,int(inset+40))):
                weight=max(0,min(1,(x-inset)/40))
                ap[x,y]=int(ap[x,y]*weight);ap[im.width-1-x,y]=int(ap[im.width-1-x,y]*weight)
        a=a.filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(.55));im.putalpha(a)
        # Color bleed into zero-alpha texels prevents white RGB from leaking
        # back through mip filtering at oblique cloud-bank silhouettes.
        rgb=Image.composite(im.convert('RGB'),Image.new('RGB',im.size,'#b6cdec'),a)
        im=rgb.convert('RGBA');im.putalpha(a)
        im=im.crop(a.point(lambda v:255 if v>40 else 0).getbbox())
        im.thumbnail((1408,672),Image.Resampling.LANCZOS)
        padded=Image.new('RGBA',(1536,768),(182,205,236,0));padded.paste(im,((1536-im.width)//2,(768-im.height)//2));im=padded
    else:
        source=im.convert('RGBA');im=Image.new('RGBA',(1024,1024))
        for i in range(4):
            x=i%2;y=i//2
            cell=source.crop((x*source.width//2,y*source.height//2,(x+1)*source.width//2,(y+1)*source.height//2))
            box=cell.getchannel('A').point(lambda v:255 if v>85 else 0).getbbox()
            cell=cell.crop(box)
            a=cell.getchannel('A').point(lambda v:max(0,min(255,int((v-25)*255/170))))
            cell.putalpha(a);cell.thumbnail((444,410),Image.Resampling.LANCZOS)
            im.paste(cell,(x*512+(512-cell.width)//2,y*512+504-cell.height))
    im.save(OUT/f'{name}.webp',quality=95,method=6,exact=True)
    manifest.append({'name':name,'width':im.width,'height':im.height,'gpuBytesRGBA8Mipmaps':im.width*im.height*4*4/3})
(OUT/'manifest-v2.json').write_text(json.dumps(manifest,indent=2)+'\n')
existing=json.loads((OUT/'manifest.json').read_text())
runtime=[item for item in existing if item['name'] in {'panorama','left','right','far','cloud-floor'}]+manifest
for item in runtime:
    item['gpuBytesRGBA8Mipmaps']=item['width']*item['height']*4*4/3
(OUT/'manifest.json').write_text(json.dumps(runtime,indent=2)+'\n')
print(json.dumps(manifest,indent=2))
