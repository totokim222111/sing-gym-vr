"""Bake four GGX roughness levels in linear light to one RGBM equirectangular atlas per arena."""
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parent.parent / 'public'
out = root / 'environments' / 'probes'
out.mkdir(exist_ok=True)
W,H = 256,128
sun = {'lake':(-.41682,.16505,-.89388),'coast':(0,.075,-1),'isles':(-.45,.78,-.35),'classic':(-.6,.7,-.5)}
floor = {'lake':(.10,.15,.15),'coast':(.17,.12,.09),'isles':(.11,.21,.12),'classic':(.16,.19,.22)}
def normal(a): return a / np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-7)
def radiance(d, name, image):
    x,y,z=d.transpose(2,0,1)
    u=.5+np.arctan2(x,-z)/(2*np.pi)
    if name=='classic':
        sky=np.array([.53,.74,.97])*(1-y[:,:,None]*.45)
    else:
        if name=='coast': v=np.clip(.115+np.arcsin(y.clip(-1,1))/.95*.885,.12,1)
        else:
            radius,height,cy=(300,230,55) if name=='lake' else (340,330,65)
            u=1-u
            v=.5+(radius*y/np.maximum(.01,np.hypot(x,z))-cy)/height
        iy=((1-v)*(image.shape[0]-1)).clip(0,image.shape[0]-1).astype(int)
        ix=(u*image.shape[1]).astype(int)%image.shape[1]
        sky=image[iy,ix]
    weight=np.clip((y+.08)/.12,0,1)[:,:,None]
    # The deck fills the nadir; below the horizon the lake/sea reflects the painted mountains.
    if image is not None:
        mirror_v=np.clip(.22+np.abs(y)*1.33,0,1)
        iy=((1-mirror_v)*(image.shape[0]-1)).astype(int)
        water=image[iy,ix]*np.array([.58,.74,.84])
    else:
        water=np.array([.17,.26,.35])
    deck=np.clip((-y-.39)/.28,0,1)[:,:,None]
    base=water*(1-deck)+np.array(floor[name])*(1+.28*z[:,:,None])*deck
    # Pale metal deck trim is a near-field linear reflector in the lower hemisphere.
    edge=np.exp(-((y+.37-.10*z)/.055)**2)[:,:,None]
    base+=edge*np.array([.57,.50,.35])
    alignment=np.maximum(0,d@normal(np.array(sun[name])))
    return base*(1-weight)+sky*weight+np.array([1,.83,.62])*5.5*alignment[:,:,None]**260
lon,lat=np.meshgrid(((np.arange(W)+.5)/W-.5)*2*np.pi,(.5-(np.arange(H)+.5)/H)*np.pi)
n=np.stack((np.sin(lon)*np.cos(lat),np.sin(lat),-np.cos(lon)*np.cos(lat)),axis=-1)
a=normal(np.cross(n,[0,1,0])); b=np.cross(n,a)
for name in sun:
    image=None
    if name!='classic':
        rgb=np.asarray(Image.open(root/'environments'/name/'panorama.webp').convert('RGB').resize((1024,384)),dtype=float)/255
        image=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    levels=[]
    for rough in [.09,.31,.57,.86]:
        total=np.zeros_like(n)
        weights=np.zeros((H,W,1))
        for j in range(64):
            u=(j+.5)/64
            phi=int(f'{j:06b}'[::-1],2)/64*2*np.pi
            ct=np.sqrt((1-u)/(1+(rough**4-1)*u)); st=np.sqrt(1-ct*ct)
            # V=N, reflect V around a GGX sampled half-vector.
            d=n*(2*ct*ct-1)+(a*np.cos(phi)+b*np.sin(phi))*(2*ct*st)
            w=max(0,2*ct*ct-1)
            total+=radiance(d,name,image)*w
            weights+=w
        rgb=total/weights
        m=np.maximum(1,np.ceil(np.max(rgb,axis=-1,keepdims=True)*255/8)).clip(1,255)
        levels.append(np.concatenate((rgb/m*(255/8),m/255),axis=-1))
    Image.fromarray(np.uint8(np.clip(np.vstack(levels)*255+.5,0,255))).save(out/(name+'.png'),optimize=True)

