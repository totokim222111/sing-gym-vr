"""Prepare the dreamwood landscape painting. Ground and rock tiles come from prepare-env4a.py."""
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[4]
original = Image.open(Path(__file__).with_name('original.png')).convert('RGB')
a = np.asarray(original.resize((2560,854),Image.Resampling.LANCZOS)).astype(float)
# Overlap in the direction of travel. A reversed overlap makes mirrored mountains.
seam = 410
w = (.5*(1-np.cos(np.linspace(0,np.pi,seam))))[None,:,None]
blend = a[:,-seam:]*(1-w)+a[:,:seam]*w
a = np.concatenate((blend[:,seam//2:],a[:,seam:-seam],blend[:,:seam//2]),axis=1)
out = root/'public/environments/dreamwood'
Image.fromarray(a.astype('uint8')).save(out/'panorama.webp',quality=94,method=6)
