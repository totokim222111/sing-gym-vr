"""Bake three independent spherical surveys into RGB. Pre-filter the crater relief before quantization."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

out = Path(__file__).resolve().parents[4] / 'public/environments/threemoons'
width, height = 2048, 1024
y, x = np.mgrid[:height, :width].astype(np.float32)
lon, lat = (x+.5)*np.pi*2/width, (y+.5)*np.pi/height
sine = np.sin(lat)
xyz = np.stack([sine*np.cos(lon), np.cos(lat), sine*np.sin(lon)], axis=-1).reshape(-1,3)
tree = cKDTree(xyz)

def survey(seed, maria, impacts):
    rng = np.random.default_rng(seed)
    def noise(freq):
        field = rng.random((freq, freq, freq)).astype(np.float32)
        return map_coordinates(field, (xyz.T+1)*freq*.48, order=1, mode='grid-wrap')
    continent = noise(7)*.61 + noise(15)*.29 + noise(39)*.10
    sea = np.clip((continent-.42)*6, 0, 1)
    pigment = .72 - maria*sea*sea*(3-2*sea) + .09*(noise(94)-.5) + .065*(noise(201)-.5)
    for i in range(impacts):
        axis = rng.normal(size=3)
        axis /= np.linalg.norm(axis)
        radius = rng.uniform(.055,.17) if i<38 else .004+.062*rng.random()**2.7
        ix = np.asarray(tree.query_ball_point(axis, radius*2.35), dtype=int)
        delta = xyz[ix] - axis
        d = np.linalg.norm(delta, axis=1)/radius
        east = np.cross([0.,1.,0.], axis)
        east /= np.linalg.norm(east)
        north = np.cross(axis,east)
        u, v = np.sum(delta*east,axis=1)/radius, np.sum(delta*north,axis=1)/radius
        angle = np.arctan2(v,u)
        d *= 1+.027*np.sin(3*angle+i)+.012*np.cos(7*angle)
        slope = (.82*u+.57*v)/np.maximum(.10,d)
        # Light-facing inner wall and opposing outer rim, resolved in continuous surface coordinates.
        inner = np.exp(-((d-.73)/.23)**2)
        rim = np.exp(-((d-1.01)/.13)**2)
        floor = np.maximum(0,1-(d/.89)**2)
        ejecta = np.exp(-((d-1.2)/.55)**2)
        rays = (.5+.5*np.sin(13*angle+np.sin(7*angle+i)))**9
        pigment[ix] += inner*slope*.23 + rim*(.14-.18*slope) - floor*.17 + ejecta*(.027+.052*rays)
    return np.uint8(np.clip(pigment.reshape(height,width),0,1)*255)

Image.fromarray(np.stack([survey(81,.39,2600),survey(792,.26,4100),survey(527,.45,1700)],axis=-1)).save(
    out/'moon-surveys.webp',lossless=True,method=5)

# Periodic shards, wind-scoured fissures and dust. One tile spans about one metre.
rng = np.random.default_rng(692)
n = 768
yy,xx = np.mgrid[:n,:n]
def noise(sigma):
    f = gaussian_filter(rng.standard_normal((n,n)),sigma,mode='wrap')
    return f/f.std()
warp = np.stack([xx + noise(12)*4 + noise(2)*.8, yy + noise(16)*6],axis=-1)%n
seeds = rng.uniform(0,n,(48,2))
dist = cKDTree(seeds,boxsize=n).query(warp,k=2)[0]
edge = dist[:,:,1]-dist[:,:,0]
fracture = np.exp(-(edge/1.7)**2)*np.clip(noise(36)*.6+.56,0,1)
grit = noise(.48)*.024 + noise(2)*.02 + noise(7)*.024 + noise(28)*.025
rock = np.full((n,n),.50)+grit-.31*fracture
for _ in range(2550):
    cx,cy = rng.integers(0,n,2)
    radius = rng.uniform(1,6.8)**1.12
    length = int(np.ceil(radius*1.4))
    v,u = np.mgrid[-length:length+1,-length:length+1]/radius
    a = rng.uniform(0,6.28)
    px,py = u*np.cos(a)+v*np.sin(a),(-u*np.sin(a)+v*np.cos(a))*rng.uniform(1.1,2.4)
    shape = np.maximum(np.abs(px)*.8+py*.40,np.maximum(-py*.97,np.abs(px*.60-py*.38))) 
    patch = np.clip((.8-shape)*4,0,1)
    where = np.ix_((cy+np.arange(-length,length+1))%n,(cx+np.arange(-length,length+1))%n)
    rock[where] += patch*(rng.uniform(-.11,.13)-.12*np.clip(u+v,-1,1))
Image.fromarray(np.uint8(np.clip(rock,0,1)*255)).save(out/'gravel.webp',lossless=True)

