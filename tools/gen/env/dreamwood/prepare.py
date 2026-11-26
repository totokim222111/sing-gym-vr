"""Prepare the four landscape paintings and metric material tiles from the ENV-3A sources."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from PIL import Image

root = Path(__file__).resolve().parents[4]
size = 512
y, x = np.indices((size, size))
rng = np.random.default_rng(31923)

def noise(sigma):
    a = gaussian_filter(rng.normal(size=(size, size)), sigma, mode="wrap")
    return a / max(a.std(), .00001)

def cells(n, warp):
    pts = rng.uniform(0, size, (n, 2))
    coords = np.stack(((x + warp) % size, (y + warp.T) % size), axis=-1)
    dist, ix = cKDTree(pts, boxsize=size).query(coords, k=2)
    return dist[:, :, 1] - dist[:, :, 0], ix[:, :, 0]

def material(name, out):
    broad, fine, dust = noise(18), noise(2.3), noise(.32)
    edge, _ = cells(90, noise(11)*2.6+fine*.8)
    stone = np.clip(edge/3.4, 0, 1)
    grit = .42*broad + .23*fine + .18*dust
    if name == 'dreamwood':
        relief = stone*.76+grit*.09
    elif name == 'threemoons':
        a = .55+grit*.19 + .13*np.sin(x*.049 + broad*2.4 + fine*.38)
        relief = a + .13*stone
    elif name == 'aurora':
        hair = np.exp(-edge/(.45+.40*np.clip(broad,0,2)))
        secondary, _ = cells(230, noise(14)*1.8)
        split = hair + .38*np.exp(-secondary/.56)*np.clip(broad+.45,0,1)
        relief = .37+split*.45 + .10*broad
    else:
        # Advected pair of seamless ridged wave fields for projected caustics.
        relief = np.exp(-np.abs(noise(13)+.27*noise(4.8))*5)
    atlas = Image.open(Path(__file__).with_name('ground-original.png')).convert('RGB')
    w,h = atlas.width//2,atlas.height//2
    i = ['dreamwood','threemoons','aurora','abyss'].index(name)
    u,v = i%2*w,i//2*h
    tile = atlas.crop((u+3,v+3,u+w-3,v+h-3)).resize((size,size),Image.Resampling.LANCZOS)
    tile.putalpha(Image.fromarray(np.uint8(np.clip(relief,0,1)*255)))
    tile.save(out/'surface.webp',quality=94,method=6)

def moon_map(out):
    # Random craters on the unit sphere avoid longitude seams and stretched polar craters.
    w,h=1024,512
    lat,lon=np.meshgrid((.5-(np.arange(h)+.5)/h)*np.pi,(np.arange(w)+.5)/w*np.pi*2,indexing='ij')
    xyz=np.stack((np.cos(lat)*np.cos(lon),np.sin(lat),np.cos(lat)*np.sin(lon)),axis=-1)
    maria=np.zeros((h,w))
    for frequency,weight in [(4,.16),(9,.12),(23,.07),(55,.035),(131,.022)]:
        for _ in range(4):
            axis=rng.normal(size=3)
            maria+=weight*np.sin(frequency*(xyz@axis)+rng.random()*6.28)/2
    albedo=.63+maria*.69+rng.normal(0,.022,(h,w))
    for _ in range(480):
        axis=rng.normal(size=3);axis/=np.linalg.norm(axis)
        radius=rng.uniform(.014,.105)**2/.105
        dist=np.sqrt(np.maximum(0,2-2*(xyz@axis)))/radius
        near=dist<1.8
        d=dist[near]
        albedo[near]+=.16*np.exp(-((d-.96)/.15)**2)-.11*np.exp(-d*d*2)
    Image.fromarray(np.uint8(np.clip(albedo,0,1)*255)).save(out/'regolith.webp',quality=92)

for name in ['dreamwood','threemoons','aurora','abyss']:
    original = Image.open(root/'tools/gen/env'/name/'original.png').convert('RGB')
    a = np.asarray(original.resize((2560,854),Image.Resampling.LANCZOS)).astype(float)
    # Overlap in the direction of travel. A reversed overlap makes mirrored mountains.
    seam = 410
    w = (.5*(1-np.cos(np.linspace(0,np.pi,seam))))[None,:,None]
    blend = a[:,-seam:]*(1-w)+a[:,:seam]*w
    a = np.concatenate((blend[:,seam//2:],a[:,seam:-seam],blend[:,:seam//2]),axis=1)
    out=root/'public/environments'/name
    out.mkdir(exist_ok=True,parents=True)
    Image.fromarray(a.astype('uint8')).save(out/'panorama.webp',quality=94,method=6)
    material(name,out)
    if name=='threemoons':
        moon_map(out)
