"""Prepare the rooftop and blossom landscape strips and locally authored surface atlases."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from scipy.ndimage import distance_transform_edt

root = Path(__file__).resolve().parents[4]
for env in ('rooftop','blossom'):
    src = root/'tools/gen/env'/env
    dest = root/'public/environments'/env
    size = (2560,768) if env=='blossom' else (3072,896)
    image = np.asarray(Image.open(src/(env+'-original.png')).convert('RGB').resize(size, Image.Resampling.LANCZOS)).copy()
    # Both boundaries converge to the same colour. The small transition stays behind the viewer.
    for i in range(64):
        left, right = image[:,i].copy(), image[:,-1-i].copy()
        weight = .5*(1-i/63)**2
        image[:,i] = left*(1-weight)+right*weight
        image[:,-1-i] = right*(1-weight)+left*weight
    Image.fromarray(image).save(dest/'distance.webp',quality=91,method=6)
    if (src/'stone-original.png').exists():
        stone = ImageOps.fit(Image.open(src/'stone-original.png').convert('RGB'),(768,768))
        stone.save(dest/'stone.webp',quality=88,method=6)
    if env=='blossom':
        tree = Image.new('RGBA',(2048,768))
        for i,kind in enumerate(['tree','weeping']):
            im = np.asarray(Image.open(src/(kind+'-original.png')).convert('RGB'),dtype=float)
            excess = im[:,:,1]-np.maximum(im[:,:,0],im[:,:,2])
            alpha = np.clip((74-excess)/60,0,1)
            im[:,:,1] = np.minimum(im[:,:,1],np.maximum(im[:,:,0],im[:,:,2])+2)
            indices = distance_transform_edt(alpha<.28,return_distances=False,return_indices=True)
            rgb = im[tuple(indices)]
            sprite=Image.fromarray(np.uint8(np.dstack([rgb,255*alpha]))).resize((1024,768),Image.Resampling.LANCZOS)
            tree.paste(sprite,(i*1024,0))
        levels = Image.new('RGBA',(2048,1540))
        offset=0
        coverage=np.mean(np.asarray(tree)[:,:,3]>96)
        while True:
            a=np.asarray(tree).copy()
            level=np.percentile(a[:,:,3],(1-coverage)*100)
            a[:,:,3]=np.clip(a[:,:,3].astype(float)*96/max(48,level),0,255) if tree.height<768 else a[:,:,3]
            levels.paste(Image.fromarray(a),(0,offset))
            offset+=tree.height
            if tree.size==(1,1): break
            tree=tree.resize((max(1,tree.width//2),max(1,tree.height//2)),Image.Resampling.LANCZOS)
        levels.save(dest/'cherry.webp',quality=93,method=6,exact=True)
