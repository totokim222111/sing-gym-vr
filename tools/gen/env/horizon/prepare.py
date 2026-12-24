"""Lays one wide picture of the galaxy around the whole sky.

The band of the Milky Way becomes a great circle that rises steeply left of the black hole,
passes high over it and sinks behind the right shoulder. The picture goes around twice; its two
halves meet by a cross-fade along the band, so no part of the sky mirrors another. Stars are
taken out here: the game draws them as crisp points (sky.ts).
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter
from scipy.ndimage import map_coordinates

HERE=Path(__file__).resolve().parent
OUT=HERE.parents[3]/'public/environments/horizon/starfield.webp'
W,H=2736,1368
# The band crosses the horizon at this yaw (left is positive) and leans this far from it.
CROSS,LEAN=46,63
image=Image.open(HERE/'sky.webp').convert('RGB')
# Lifts out single stars and the fine weave of the picture, keeps clouds and dust lanes.
soft=np.asarray(image.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.6)),dtype=np.float32)/255
wide=np.asarray(image.filter(ImageFilter.GaussianBlur(14)),dtype=np.float32)/255
picture=np.minimum(soft,wide*1.9+.05)
h,w,_=picture.shape
smooth=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
# Middle of the band in the picture, read off by eye.
LINE_U=np.array([0,.105,.21,.316,.42,.5,.58,.684,.763,.842,.92,1])
LINE_V=np.array([.908,.82,.742,.68,.585,.505,.488,.427,.34,.292,.205,.134])


def sample(at_u,at_v):
    at=[np.clip(at_v,0,1)*h-.5,np.clip(at_u,0,1)*w-.5]
    return np.stack([map_coordinates(picture[...,c],at,order=1,mode='nearest') for c in range(3)],-1)


yaw,lift=np.meshgrid(((np.arange(W)+.5)/W-.5)*2*np.pi,(.5-(np.arange(H)+.5)/H)*np.pi)
# The chart runs from left to right: a growing column turns to the right.
ray=np.stack([np.sin(yaw)*np.cos(lift),np.sin(lift),-np.cos(yaw)*np.cos(lift)],-1)
c,l=np.radians(CROSS),np.radians(LEAN)
start=np.array([-np.sin(c),0,-np.cos(c)])
level=np.array([np.cos(c),0,-np.sin(c)])
ahead=level*np.cos(l)+np.array([0,np.sin(l),0])
pole=np.cross(ahead,start);pole*=np.sign(pole[1]) or 1
(HERE.parents[3]/'src/environments/horizon/galaxy.json').write_text(json.dumps({'pole':[round(float(x),5) for x in pole]})+'\n')
along=np.degrees(np.arctan2(ray@ahead,ray@start));across=np.degrees(np.arcsin(np.clip(ray@pole,-1,1)))


def copy(turn,shift,tall):
    """The picture along `turn` degrees of the band; black where the picture ends."""
    l=np.mod(along-shift+180,360)-180;u=.5+l/turn
    v=np.interp(u,LINE_U,LINE_V)-across/tall
    inside=smooth(0,.13,v)*smooth(1,.87,v)
    return sample(u,v)*inside[...,None],smooth(turn/2,turn/2-34,np.abs(l))[...,None]


a,wa=copy(214,38,66)
b,wb=copy(214,218,74)
sky=(a*wa+b*wb)/np.maximum(wa+wb,1e-4)
sky=np.clip(sky-.050,0,1)/.95
sky=sky**1.32*1.10
# Thin gas far from the band, so the dark is never empty: slow noise on the sphere, blue to violet.
lattice=np.random.default_rng(11).random((3,24,24,24)).astype(np.float32)


def mist(layer,scale):
    total,weight=np.zeros((H//4,W//4),np.float32),0
    rays=ray[::4,::4]
    for octave in range(5):
        k=scale*2**octave;at=[(rays[...,i]*k+7.3*octave)%24 for i in range(3)]
        total+=map_coordinates(lattice[layer],at,order=1,mode='grid-wrap')*.55**octave;weight+=.55**octave
    return np.asarray(Image.fromarray(total/weight).resize((W,H),Image.BICUBIC))


thick=smooth(.47,.72,mist(0,2.3))*smooth(.36,.62,mist(1,4.1));hue=smooth(.38,.62,mist(2,1.7))[...,None]
sky+=thick[...,None]*(np.array([.030,.058,.120])*(1-hue)+np.array([.082,.040,.098])*hue)
grey=sky.mean(-1,keepdims=True);sky=grey+(sky-grey)*1.28
# Calm behind the lane and around the hole; nothing for the lower pole to pinch.
yaw,lift=np.degrees(yaw),np.degrees(lift)
front=np.exp(-(yaw/34)**2-((lift-4)/26)**2)[...,None]
sky*=(1-.45*front)*(1-.75*smooth(-8,-40,lift)[...,None])
sky=np.clip(sky,0,1)*255
sky+=np.random.default_rng(4).random(sky.shape[:2])[...,None]-.5
Image.fromarray(np.uint8(np.clip(sky,0,255)+.5)).save(OUT,quality=94,method=6)
print(OUT.name,OUT.stat().st_size//1024,'KB')
