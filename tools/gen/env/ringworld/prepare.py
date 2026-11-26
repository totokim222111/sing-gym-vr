"""Wrap the two ice plates and pack their daylight skyline mask in alpha."""
from pathlib import Path

import numpy as np
from PIL import Image

SOURCE = Path(__file__).resolve().parent
DEST = SOURCE.parents[3] / "public/environments/ringworld"
WIDTH, HEIGHT = 2560, 864


def skyline(data):
    lo, hi = int(HEIGHT*.33), int(HEIGHT*.595)
    edge = np.max(np.abs(data[lo:hi]-data[lo-2:hi-2]), axis=-1)>6
    return np.where(edge.any(axis=0), lo+np.argmax(edge,axis=0),hi)


def wrap(data, ridge):
    # Reproject two original ridges onto one continuous crest. Sky, rock
    # and snow meet their own counterparts on both sides of the overlap.
    x = np.arange(WIDTH)
    y = np.arange(HEIGHT)[:, None]
    margin = 187
    u = np.arange(-margin,margin)
    east_x = (WIDTH*.881+u*.83).round().astype(int)
    west_x = (WIDTH*.19+u*.91).round().astype(int)
    t = (u+margin)/(2*margin-1)
    t = t*t*(3-2*t)
    # Align only the broad landform. Following needle peaks column by column
    # would pull the snow below them into vertical streaks.
    from scipy.ndimage import gaussian_filter1d
    relief=gaussian_filter1d(ridge.astype(float),19.)
    base=(1-t)*relief[east_x]+t*relief[west_x]

    def align(col):
        shift=relief[col]-base
        falloff=np.maximum(0,1-abs(y-base)/135)
        v=np.clip(y+shift*falloff,0,HEIGHT-1.001)
        low=v.astype(int)
        f=(v-low)[:,:,None]
        return data[low,col]*(1-f)+data[low+1,col]*f

    east, west = align(east_x), align(west_x)
    # A narrow winding join in relief preserves contours and texture.
    east_ridge=ridge[east_x]-relief[east_x]+base
    west_ridge=ridge[west_x]-relief[west_x]+base
    # Cut the skyline where the two pieces already meet. In the snow the
    # feather follows the relief. The illuminated sky uses a broader blend.
    mid=range(margin-58,margin+59)
    join=min(mid,key=lambda k: abs(east_ridge[k]-west_ridge[k])+.01*abs(k-margin))
    crest=np.where(np.arange(2*margin)<join,east_ridge,west_ridge)
    offset=np.clip((y-crest)/50,0,1)*19*np.sin((y-crest)*.037)
    radius=1+np.clip((y-crest)/32,0,1)*18
    terrain=np.clip((np.arange(2*margin)[None,:]-join-offset+radius)/(2*radius),0,1)
    terrain=terrain*terrain*(3-2*terrain)
    # Match the sky continuously, including the last pixel above each peak.
    # Extrapolate each plate's clear sky where its local cliff covers that ray.
    def extend_sky(col):
        row=np.minimum(y,(ridge[col]-6)[None,:]).astype(int)
        return data[row,col]
    sky=extend_sky(east_x)*(1-t[None,:,None])+extend_sky(west_x)*t[None,:,None]
    material_weight=np.where(y<east_ridge,1.,np.where(y<west_ridge,0.,terrain))
    ground=east*(1-material_weight[:,:,None])+west*material_weight[:,:,None]
    coverage=np.clip(y-crest+.5,0,1)[:,:,None]
    bridge=ground*coverage+sky*(1-coverage)
    mapping = np.interp(x,[margin,WIDTH*.32,WIDTH*.72,WIDTH-margin],
                        [west_x[-1],WIDTH*.32,WIDTH*.72,east_x[0]])
    ix=mapping.astype(int)
    f=(mapping-ix)[None,:,None]
    result=data[:,ix]*(1-f)+data[:,ix+1]*f
    result[:,-margin:],result[:,:margin] = bridge[:,:margin],bridge[:,margin:]
    ridge_out=np.interp(mapping,x,ridge)
    ridge_out[-margin:],ridge_out[:margin] = crest[:margin],crest[margin:]
    return result, ridge_out


def load(name):
    with Image.open(SOURCE / (name + ".png")) as image:
        return np.asarray(image.convert("RGB").resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS),dtype=float)


def save_plate(rgb, skyline, name):
    # Keep alpha above 0.5 so browsers preserve the RGB of the terrain pixels.
    mask = np.clip(skyline[None, :] - np.arange(HEIGHT)[:, None], 0, 1)
    rgba = np.dstack((rgb, 128 + 127 * mask))
    Image.fromarray(np.uint8(np.rint(rgba))).save(DEST / (name + ".webp"), quality=94, method=6)


if __name__ == "__main__":
    day = load("source")
    ridge = skyline(day)
    save_plate(*wrap(day,ridge), "panorama")
    save_plate(*wrap(load("night-source"),ridge), "night")
    with Image.open(SOURCE / "clouds.png") as pigment:
        pigment.convert("RGB").resize((640, 320), Image.Resampling.LANCZOS).save(
            DEST / "planet-clouds.webp", quality=94, method=6)
