"""A continuous angular cut through cap skin and lamellae. R pigment, G gills, B speckling."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image

n,m=768,384
rng=np.random.default_rng(518)
y,x=np.mgrid[:m,:n]
theta=x/n*2*np.pi
depth=1-y/(m-1)
def noise(sigma):
    z=gaussian_filter(rng.normal(size=(m,n)),sigma,mode=('reflect','wrap'))
    return z/max(.001,z.std())

field=noise((22,12))*.21+noise((7,4))*.12+noise((2,1.4))*.07+noise(.65)*.030
pigment=np.clip(.48+field,0,1)
# Unequal radial gills: long primary folds with occasional shorter lamellulae.
gills=np.zeros_like(depth)
angle=0.
for i in range(35):
    angle+=2*np.pi/35
    center=angle+rng.uniform(-.048,.048)+rng.uniform(.02,.09)*np.sin(depth*6+rng.uniform(0,6.28))
    delta=np.abs((theta-center+np.pi)%(2*np.pi)-np.pi)
    gills=np.maximum(gills,np.exp(-(delta/rng.uniform(.016,.041))**2))
    if rng.random()>.24:
        delta=np.abs((theta-center-.078+.032*np.sin(depth*13)+np.pi)%(2*np.pi)-np.pi)
        gills=np.maximum(gills,np.exp(-(delta/.014)**2)*np.clip((depth-.11)*4.6,0,.78))
# Scattered embedded hyphal flecks, laid down in patches of different densities.
flecks=np.clip((noise((1.9,1.15))+.50*noise(9)-1.40)*.75,0,1)
data=np.stack([pigment,gills,flecks],axis=-1)
out=Path(__file__).resolve().parents[4]/'public/environments/dreamwood/cap-tissue.webp'
Image.fromarray(np.uint8(data*255)).save(out,lossless=True)

