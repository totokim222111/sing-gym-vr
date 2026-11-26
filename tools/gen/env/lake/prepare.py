from pathlib import Path
from PIL import Image
import numpy as np
root=Path(__file__).resolve().parents[4]
src=Image.open(Path(__file__).with_name('original.png')).convert('RGB')
# Generated front painting occupies 140 degrees; mirror continuations complete
# the rear, meeting at the same valley column. Both wrap edges crossfade identically.
w,h=4096,1024
front=1594
im=np.asarray(src.resize((front,h),Image.Resampling.LANCZOS)).astype(float)
out=np.empty((h,w,3))
start=(w-front)//2
for x in range(w):
    if x<start:
        k=round((start-x)/start*(front-1)/2)
    elif x>=start+front:
        k=round(front-1-(x-(start+front-1))/(w-1-(start+front-1))*(front-1)/2)
    else:
        k=x-start
    out[:,x]=im[:,k]
blend=96
for i in range(blend):
    t=(1-i/blend)**2*.5
    a=out[:,i].copy();b=out[:,-1-i].copy()
    out[:,i]=a*(1-t)+b*t;out[:,-1-i]=b*(1-t)+a*t
asset=root/'public/environments/lake/panorama.webp'
Image.fromarray(np.uint8(np.clip(out,0,255))).save(asset,quality=91,method=6)
print(asset,Image.open(asset).size,asset.stat().st_size)
