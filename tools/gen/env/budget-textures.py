"""Create runtime-sized copies. Archived source paintings retain their full resolution."""
from pathlib import Path
from PIL import Image
import numpy as np
src=Path(__file__).resolve().parent
env=src.parents[2]/'public/environments'
for name,widths in {
    'lake':{'panorama':3072},'coast':{'panorama':3072},
    'isles':{'panorama':2368,'left':768,'right':832,'far':768,'cloud-bank-v2':960,'tufts-v2':768}
}.items():
    for item,w in widths.items():
        image=Image.open(env/name/(item+'.webp'))
        image=image.resize((w,round(w*image.height/image.width)),Image.Resampling.LANCZOS)
        image.save(env/name/(item+'-quest.webp'),quality=95,method=5)
# Encode modulation around middle gray. Preserve mineral flecks and growth rings,
# while the model supplies pigment, shading, occlusion, and material response.
im=Image.open(src/'surfaces/source.png').convert('RGB').resize((1024,1024),Image.Resampling.LANCZOS)
for y in (0,512):
    for x in (0,512):
        tile=np.asarray(im.crop((x,y,x+512,y+512)),dtype=float)
        tone=np.clip(128*(tile+3)/(np.mean(tile,axis=(0,1))+3),36,237)
        im.paste(Image.fromarray(np.uint8(tone)),(x,y))
(env/'kit').mkdir(exist_ok=True)
im.save(env/'kit/surface-atlas.webp',quality=88)
