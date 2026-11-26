"""Prefilter six captured faces to the RGBM/GGX layout of art/reflection_probes.py."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image
src=Path(sys.argv[1])
out=Path(__file__).resolve().parents[2]/'public/environments/probes'
w,h=256,128
lon,lat=np.meshgrid(((np.arange(w)+.5)/w-.5)*2*np.pi,(.5-(np.arange(h)+.5)/h)*np.pi)
n=np.stack((np.sin(lon)*np.cos(lat),np.sin(lat),-np.cos(lon)*np.cos(lat)),axis=-1)
a=np.cross(n,[0,1,0]);a/=np.linalg.norm(a,axis=-1,keepdims=True)
b=np.cross(n,a)
faces=[('nz',[0,0,-1],[1,0,0],[0,1,0]),('px',[1,0,0],[0,0,1],[0,1,0]),
       ('pz',[0,0,1],[-1,0,0],[0,1,0]),('nx',[-1,0,0],[0,0,-1],[0,1,0]),
       ('py',[0,1,0],[1,0,0],[0,0,1]),('ny',[0,-1,0],[1,0,0],[0,0,-1])]
for name in ['horizon','autumn']:
    maps=[]
    for face,*_ in faces:
        v=np.asarray(Image.open(src/(name+'-'+face+'.png')).convert('RGB'))/255.
        maps.append(np.where(v<=.04045,v/12.92,((v+.055)/1.055)**2.4))
    levels=[]
    for rough in [.09,.31,.57,.86]:
        total=np.zeros_like(n);weight=0
        for j in range(64):
            u=(j+.5)/64;phi=int(f'{j:06b}'[::-1],2)/64*2*np.pi
            ct=np.sqrt((1-u)/(1+(rough**4-1)*u));st=np.sqrt(1-ct*ct)
            d=n*(2*ct*ct-1)+(a*np.cos(phi)+b*np.sin(phi))*(2*ct*st)
            major=np.max(np.abs(d),axis=-1);sample=np.zeros_like(n)
            for image,(_,axis,right,up) in zip(maps,faces):
                mask=(d@axis)>=major
                v=d[mask]/major[mask,None]
                x=np.uint16(np.clip((1+v@right)*.5*image.shape[1],0,image.shape[1]-1))
                y=np.uint16(np.clip((1-v@up)*.5*image.shape[0],0,image.shape[0]-1))
                sample[mask]=image[y,x]
            k=max(0,2*ct*ct-1);total+=sample*k;weight+=k
        rgb=total/weight
        m=np.clip(np.ceil(rgb.max(axis=-1,keepdims=True)*255/8),1,255)
        levels.append(np.concatenate((rgb/m*(255/8),m/255),axis=-1))
    Image.fromarray(np.uint8(np.clip(np.vstack(levels)*255+.5,0,255))).save(out/(name+'.png'),optimize=True)
