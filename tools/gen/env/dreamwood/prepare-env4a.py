"""Prepare the periodic dreamwood rock and ground tiles."""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

root = Path(__file__).resolve().parents[4]
here = Path(__file__).resolve().parent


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
folder = root/'public/environments/dreamwood'
stone = crop(rock, 0, 704)
Image.fromarray(np.uint8(np.clip(stone, 0, 255))).save(folder/'material.webp', quality=93, method=6)
pigment = crop(ground, 0, 576)
n = pigment.shape[0]
rng = np.random.default_rng(1306)
broad = smooth_noise(rng, 17, n)
detail = smooth_noise(rng, 3.6, n)
alpha = .39 + .10*broad + .13*detail
a = np.dstack((pigment, np.clip(alpha, 0, 1)*255))
Image.fromarray(np.uint8(a)).save(folder/'surface.webp', quality=93, method=6)
