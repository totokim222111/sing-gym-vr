"""Compound leaf sprays with open silhouettes and supersampled coverage."""
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
import math
import random
import zlib
from scipy.ndimage import distance_transform_edt
random.seed(916)
im=Image.new('RGBA',(1536,1024))
draw=ImageDraw.Draw(im)

def pixels(points):
    return [(2*x,2*y) for x,y in points]

def leaf(x,y,angle,length):
    dx,dy=math.cos(angle),math.sin(angle)
    width=length*random.uniform(.20,.27)
    bend=random.uniform(-.23,.23)*length
    shade=random.uniform(.72,1.18)
    center=[]
    sides=[[],[]]
    for i in range(9):
        t=i/8
        curve=bend*t*t
        px,py=x+length*t*dx-curve*dy,y+length*t*dy+curve*dx
        center.append((px,py))
        for side,points in zip((-1,1),sides):
            serration=(.92+.08*math.cos(i*math.pi+side*.6))
            rib=width*math.sin(math.pi*t)**.82*serration*side
            points.append((px-rib*dy,py+rib*dx))
    for edge,base in zip(sides,((42,62,68),(53,75,82))):
        draw.polygon(pixels(edge+center[::-1]),fill=tuple(int(c*shade) for c in base)+(255,))
    draw.line(pixels(center[:-2]),fill=tuple(int(c*shade) for c in (70,103,78))+(255,),width=1)


def branch(x,y,angle,length,depth):
    bend=random.uniform(-.4,.4)
    count=6 if depth else 5
    nodes=[(x+length*t*math.cos(angle+bend*t),y+length*t*math.sin(angle+bend*t))
           for t in (i/count for i in range(count+1))]
    for i in range(count):
        draw.line(pixels(nodes[i:i+2]),fill=(52,61,51,255),
                  width=max(1,int((depth+1)*2.2*(1-i/count))))
    for i,(bx,by) in enumerate(nodes[2:],2):
        t=i/count
        theta=angle+bend*t
        if depth:
            side=(-1)**i
            branch(bx,by,theta+side*random.uniform(.43,1.03),
                   length*random.uniform(.29,.44)*(1-t*.44),depth-1)
        if depth<=1:
            for side in (-1,1):
                leaf(bx,by,theta+side*random.uniform(.54,1.20),random.uniform(24,48)*(1-t*.44))
    if depth==0:
        leaf(*nodes[-1],angle+bend,random.uniform(13,23))


for offset,a,length in [(-13,-2.31,358),(-7,-1.86,401),(1,-1.42,390),(11,-.91,333)]:
    branch(374+offset,492,a,length,2)
# Pillow filters RGBA with premultiplied samples. At each mip, extend the
# nearest leaf color under its coverage edge before bilinear GPU filtering.
base = im.resize((512,512), Image.Resampling.LANCZOS)
threshold = 102
coverage = np.mean(np.asarray(base.getchannel('A')) >= threshold)
packed = bytearray()
for level in range(10):
    side = 512 >> level
    mip = base.resize((side,side), Image.Resampling.LANCZOS)
    rgba = np.array(mip)
    alpha = rgba[:,:,3].astype(float)
    ink = alpha >= 44
    if ink.any():
        nearest = distance_transform_edt(~ink, return_distances=False, return_indices=True)
        rgba[:,:,:3] = rgba[nearest[0],nearest[1],:3]
    else:
        rgba[:,:,:3] = (45,65,69)
    if level:
        cutoff = np.quantile(alpha,1-coverage)
        rgba[:,:,3] = np.uint8(np.clip(alpha*threshold/max(30,cutoff),0,255))
    packed.extend(rgba[::-1].tobytes())
out = Path(__file__).resolve().parents[4]/'public/environments/dreamwood/spray-mips.bin'
out.write_bytes(zlib.compress(packed,9))
