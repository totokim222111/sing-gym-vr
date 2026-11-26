"""Prepare periodic ENV-4A material tiles and repair the aurora panorama's rear overlap."""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

root = Path(__file__).resolve().parents[4]
here = Path(__file__).resolve().parent
ids = ('dreamwood', 'threemoons', 'aurora', 'abyss')


def periodic(a, axis, overlap):
    a = np.moveaxis(a, axis, 0)
    w = (.5 - .5*np.cos(np.linspace(0, np.pi, overlap))).reshape((-1, 1, 1))
    crossfade = a[-overlap:]*(1-w) + a[:overlap]*w
    return np.moveaxis(np.concatenate((crossfade[overlap//2:], a[overlap:-overlap],
                                       crossfade[:overlap//2]), axis=0), 0, axis)


def crop(atlas, index, size):
    w, h = atlas.width//2, atlas.height//2
    x, y = index%2*w, index//2*h
    im = atlas.crop((x+3, y+3, x+w-3, y+h-3)).resize((size, size), Image.Resampling.LANCZOS)
    a = np.asarray(im).astype(float)
    return periodic(periodic(a, 0, size//8), 1, size//8)


def smooth_noise(rng, sigma, size):
    a = gaussian_filter(rng.standard_normal((size, size)), sigma, mode='wrap')
    return a/a.std()


ground = Image.open(here/'ground-original.png').convert('RGB')
rock = Image.open(here/'material-original.png').convert('RGB')
for i, name in enumerate(ids):
    folder = root/'public/environments'/name
    stone = crop(rock, i, 704)
    if name == 'threemoons':
        # Keep micro-relief in the albedo, while the column geometry provides the joint directions.
        luminance = stone @ np.array([.23, .67, .10])
        stone = stone*.29 + luminance[..., None]*np.array([.69, .78, .84])
    Image.fromarray(np.uint8(np.clip(stone, 0, 255))).save(folder/'material.webp', quality=93, method=6)
    pigment = crop(ground, i, 576)
    n = pigment.shape[0]
    rng = np.random.default_rng(1306+i*83)
    broad = smooth_noise(rng, 17, n)
    detail = smooth_noise(rng, 3.6, n)
    if name == 'dreamwood':
        alpha = .39 + .10*broad + .13*detail
    elif name == 'threemoons':
        pigment = pigment*.68 + gaussian_filter(pigment, (5, 5, 0), mode='wrap')*.32
        alpha = .46 + .15*broad + .04*detail
    elif name == 'aurora':
        ripple = smooth_noise(rng, (1.9, 30), n)
        alpha = .49 + .11*broad + .13*ripple + .025*detail
    else:
        alpha = np.exp(-np.abs(broad + .29*detail)*5)
    a = np.dstack((pigment, np.clip(alpha, 0, 1)*255))
    Image.fromarray(np.uint8(a)).save(folder/'surface.webp', quality=93, method=6)

original = Image.open(here.parent/'aurora'/'original.png').convert('RGB')
source = np.asarray(original.resize((2560, 854), Image.Resampling.LANCZOS)).astype(float)
h, w = source.shape[:2]
# Reproject a single photographed ridge across the rear, including its snow cover.
# Keep its outline in both the sky and ground rather than superimposing the original ends.
offset = (np.arange(w)+w//2)%w-w//2
mask = np.clip((505-np.abs(offset))/192, 0, 1)
mask = (.5-.5*np.cos(mask*np.pi))[None, :, None]
row = np.arange(h)[:, None]
ridge_shift = 49 + 9*np.tanh(offset/310)
warp = np.exp(-((row-437)/212)**2)
sample_y = np.broadcast_to(row+warp*ridge_shift, (h,w))
sample_x = np.broadcast_to(.305*w + .68*offset + 12*np.sin(offset/132), (h,w))
patch = np.stack([map_coordinates(source[:,:,c], [sample_y,sample_x], order=1, mode='nearest')
                  for c in range(3)], axis=-1)
# Blend broad illumination over the transition, retaining one high-frequency ridge.
blur = (12, 12, 0)
low_a, low_b = (gaussian_filter(a, blur, mode=('nearest','wrap','nearest')) for a in (source,patch))
detail = np.clip((mask-.34)/.32,0,1)
out = low_a*(1-mask) + low_b*mask + (source-low_a)*(1-detail) + (patch-low_b)*detail
Image.fromarray(np.uint8(np.clip(out, 0, 255))).resize((2304, 768), Image.Resampling.LANCZOS).save(
    root/'public/environments/aurora/panorama.webp', quality=94, method=6)
