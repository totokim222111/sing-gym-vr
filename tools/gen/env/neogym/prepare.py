"""Prepare the four ENV-3B landscape strips and locally authored surface atlases."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from scipy.ndimage import distance_transform_edt

root = Path(__file__).resolve().parents[4]
for env in ('neogym','rooftop','ruins','blossom'):
    src = root/'tools/gen/env'/env
    dest = root/'public/environments'/env
    size = (2560,768) if env=='blossom' else (3072,896)
    image = np.asarray(Image.open(src/(env+'-original.png')).convert('RGB').resize(size, Image.Resampling.LANCZOS)).copy()
    if env=='ruins':
        # The two photographed horizons have different heights. Continue the same
        # contours around each shoulder and put a continuous slice of mesa at +Z.
        w=image.shape[1]
        bearing=(np.arange(w)+.5)/w
        front=(bearing>=.18)&(bearing<=.82)
        t=np.where(front,(bearing-.18)/.64,np.mod(bearing-.82,1.)/.36)
        t=np.clip(t,0,1)
        ease=t*t*(3-2*t)*.37+t*.63
        longitude=np.where(front,.035+.93*ease,.965-.93*ease)
        back=image.copy()
        # Keep a single crescent in the front hemisphere.
        box=(np.arange(w)/w>.090)&(np.arange(w)/w<.140)
        back[:int(size[1]*.27),box]=np.roll(image,round(.063*w),axis=1)[:int(size[1]*.27),box]
        columns=(longitude*(w-1)).astype(int)
        image=np.where(front[None,:,None],image[:,columns],back[:,columns])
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
        if env=='ruins':
            atlas=Image.open(root/'public/environments/kit/surface-atlas.webp').convert('RGB')
            side=atlas.width//2
            gray=np.asarray(ImageOps.grayscale(stone).resize((side,side)),dtype=float)
            # Preserve meter-scale erosion contrast after the route shader's tint and lighting.
            normalized=(gray-gray.mean())/max(gray.std(),1.)
            grain=Image.fromarray(np.uint8(np.clip(126+normalized*44,37,218))).convert('RGB')
            # routeProps selects the upper left quadrant in GL coordinates for rough stone.
            atlas.paste(grain,(0,0))
            atlas.save(dest/'masonry.webp',quality=91,method=6)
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
