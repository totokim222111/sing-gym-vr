"""Wrap the agate galleries at the rear and filter the final ceiling row into a pole."""
from pathlib import Path

import numpy as np
from PIL import Image

source = Path(__file__).resolve().parent
dest = source.parents[3] / 'public/environments/geode/panorama.webp'
im = Image.open(source/'source.png').convert('RGB').resize((3072,1024), Image.Resampling.LANCZOS)
data = np.asarray(im).astype(float)
# Join two distinct, forward-facing galleries. Trim the paired formations at
# the ends of the painting. Find a low-error path through the actual rock.
h, w = data.shape[:2]
margin = 224
u = np.arange(-margin, margin)
x = np.arange(w)
def columns(coord):
    lo = coord.astype(int)
    f = (coord-lo)[None,:,None]
    return data[:,lo]*(1-f)+data[:,np.minimum(w-1,lo+1)]*f
east = columns(w*.902+u*.77)
west = columns(w*.099+u*.83)
cost = np.mean(abs(east-west),axis=2)
cost += 19*(u[None,:]/margin)**2
cost[:, :16] += 1e4
cost[:, -16:] += 1e4
score = cost[0]
steps = np.zeros((h,2*margin), dtype=np.int8)
for y in range(1,h):
    prev = np.pad(score,(1,1),constant_values=1e7)
    moves = np.stack([prev[:-2]+1.1,prev[1:-1],prev[2:]+1.1])
    steps[y] = moves.argmin(axis=0)-1
    score = moves.min(axis=0)+cost[y]
cut = np.zeros(h,dtype=int)
cut[-1] = score.argmin()
for y in range(h-1,0,-1):
    cut[y-1] = cut[y]+steps[y,cut[y]]
alpha = np.clip((np.arange(2*margin)[None,:]-cut[:,None]+5)/10,0,1)
alpha = (alpha*alpha*(3-2*alpha))[:,:,None]
bridge = east*(1-alpha)+west*alpha
mapping = np.interp(x,[margin,w*.32,w*.71,w-margin],
                    [w*.099+margin*.83,w*.32,w*.71,w*.902-margin*.77])
data = columns(mapping)
data[:, -margin:] = bridge[:, :margin]
data[:, :margin] = bridge[:, margin:]
# A single rock tone at the zenith removes the longitude pinch.
weight = np.linspace(1,0,48)[:,None,None]**2
data[:48] = data[:48]*(1-weight)+np.array([58,48,58])*weight
Image.fromarray(np.uint8(data)).save(dest, quality=94, method=6)
