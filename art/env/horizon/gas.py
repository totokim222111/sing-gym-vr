"""Gas of the accretion disc, unrolled: once around the hole across, ln(radius) upwards.

Blobs are sheared into trailing spirals the way an orbiting disc shears them, so every streak
bends inwards. Red holds fine filaments, green broad clouds and gaps, blue sparse hot knots.

    python art/env/horizon/gas.py             # writes public/environments/horizon/gas.webp
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

W,H=1536,384
rng=np.random.default_rng(4021)
turn,rise=np.meshgrid(np.arange(W)/W,np.arange(H)/H)


def noise(around,out,shear,swirl=0.):
    """Smooth noise with `around` cells in a turn and `out` cells across the disc, sheared."""
    grid=rng.random((out+4,around));x=(turn+shear*rise+swirl)*around;y=rise*out+1.5
    return np.clip(map_coordinates(grid,[y,np.mod(x,around)],order=3,mode='grid-wrap'),0,1)


warp=(noise(5,3,-1.1)-.5)*.10
fine=np.zeros((H,W));total=0
for around,out,shear,weight in [(9,16,-1.5,1.),(16,30,-1.9,.8),(29,56,-2.3,.62),(52,104,-2.7,.44),(90,180,-3.1,.27)]:
    n=noise(around,out,shear,warp);fine+=weight*(1-np.abs(2*n-1))**1.6;total+=weight
fine/=total
cloud=.52*noise(4,5,-1.,warp)+.30*noise(9,9,-1.3,warp)+.18*noise(18,16,-1.6,warp)
# Dark lanes where the gas has thinned out, kept at whole radii.
lane=noise(3,17,-.10);cloud*=1-.62*np.clip((lane-.60)/.16,0,1)
knot=np.clip((noise(36,64,-1.9,warp)-.70)/.22,0,1)**1.4*np.clip((noise(7,9,-1.2)-.36)/.3,0,1)


def level(a,low,high):
    lo,hi=np.percentile(a,[low,high]);return np.clip((a-lo)/(hi-lo),0,1)


out=np.stack([level(fine,2,99.6),level(cloud,2,99.5),np.clip(knot,0,1)],-1)
path=Path(__file__).resolve().parents[3]/'public/environments/horizon/gas.webp'
Image.fromarray(np.uint8(out*255+.5)).save(path,quality=90,method=6)
print(path.name,path.stat().st_size//1024,'KB',out.reshape(-1,3).mean(0).round(2))
