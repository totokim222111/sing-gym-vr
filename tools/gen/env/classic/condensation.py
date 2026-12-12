"""Bake two illumination fields and cloud opacity from a periodic density volume.

Offline only. python -m pip install numpy numba
Run sky.mjs from the repository root to package the result for WebXR.
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from numba import njit, prange, set_num_threads

# Sky coordinates in degrees, unwrapped at the back of the scene. Depth is in
# units of the same scale, increasing away from the observer.
WIDTH, HEIGHT = 4096, 1088
BASE, HEIGHT_DEG = -42.0, 95.625
NX, NY, NZ = 1440, 384, 96
DX, DZ = 360.0 / NX, 0.56
RAD = math.pi/180
set_num_threads(7)


def layout():
    rand=random.Random(6501)
    u=rand.uniform
    shapes=[]

    def cloud(heading, height, depth, size, wide=1, thick=1):
        # A bulb and its satellite towers share a lifting condensation level.
        shapes.append((heading, height, depth, size*wide, size*thick, size*.98))
        for i in range(12):
            a=i*math.tau/12
            x=math.cos(a)*u(.7,.91)
            y=math.sin(a)*u(.61,.89)
            add=size*u(.18,.40)
            shapes.append((heading+size*wide*x,height+size*thick*y,depth+u(-.45,.28)*size,
                           add*u(.87,1.28),add*u(.73,1.06),add))
        for _ in range(4):
            add=size*u(.26,.52)
            shapes.append((heading+u(-.62,.62)*size*wide,height+size*thick*u(-.41,.13),depth-size*.58,
                           add*u(.9,1.3),add*u(.76,1.02),add))

    # High, broken banks. Leave a window over the central travel lane, at the
    # moon in the east and around each of the two closest balloon silhouettes.
    for az,low,depth,top,span in (
        (-169,9,27,16,33),(-138,22,25,9,22),(-110,4,34,22,47),(-78,11,35,15,37),
        (-46,10,25,14,26),(-28,7,34,6,23),(-11,6,39,2.2,12),
        (49,6,29,21,43),(88,18,29,17,35),(125,10,33,8,21),(167,5,33,14,31)):
        for i in range(11):
            q=(i-5)/5
            r=(1-abs(q)*.8)*top*u(.26,.47)
            cloud(az+q*span*.48,low+r*.81+u(-.5,1.7),depth+u(-5,6),r,u(.96,1.53),u(.8,1.4))
        for _ in range(15):
            cloud(az+u(-.6,.6)*span,low+u(-2,3),depth-2,u(.5,2.6),u(1.7,3.6),u(.19,.6))

    # Low horizon puffs and stacked banks descending below the floating arena.
    for n,y,z,r in ((110,.6,45,2.2),(84,-3.5,38,3.4),(68,-8,30,4.5),
                    (44,-16,25,6.6),(42,-25,19,7.8),(38,-37,16,8.6)):
        for i in range(n):
            az=360*i/n-180+u(-2,2)
            crest=-1.1*math.cos(az*.14)+1.4*math.sin(az*.057)
            cloud(az, y+crest+u(-.45,.46)*r, z+u(-4.1,4.1), r*u(.58,1.22),
                  u(1.05,1.94),u(.46,.86))
    return np.array(shapes,dtype=np.float32)


def deck():
    # Billows below the deck, seen in a second, nadir-facing chart. This
    # avoids pulling one end of a latitude strip into a point under the player.
    rand=random.Random(6504)
    u=rand.uniform
    shapes=[]
    for n,depth,size in ((175,43,12),(148,31,9),(82,21,8),(45,14,6)):
        for _ in range(n):
            x,y=u(-107,107),u(-107,107)
            if x*x+y*y>113**2:continue
            z=depth+u(-3,4)
            scale=size*u(.68,1.35)
            shapes.append((x,y,z,scale*1.4,scale,scale*.93))
            for i in range(17):
                a=i*math.tau/17
                radius=scale*u(.27,.61)
                shapes.append((x+math.cos(a)*scale*1.18,y+math.sin(a)*scale*.87,
                               z+scale*u(-.55,.26),radius*u(.9,1.47),radius,radius))
    return np.array(shapes,dtype=np.float32)


@njit(cache=False)
def field(shapes,under):
    ny,nx=(848,848) if under else (NY,NX)
    a=np.full((ny,nx,NZ),-2,dtype=np.float32)
    for i in range(len(shapes)):
        x,y,z,rx,ry,rz=shapes[i]
        x=x/DX+nx*.5
        y=y/DX+(ny*.5 if under else -BASE/DX)
        z=z/DZ
        rx/=DX
        ry/=DX
        rz/=DZ
        scale=min(1.35,max(.28,ry*DX*.33))
        for j in range(max(0,int(y-1.46*ry-1)),min(ny,int(y+1.46*ry+2))):
            row=((j-y)/ry)**2
            if row>2:continue
            for k in range(int(x-1.46*rx-1),int(x+1.46*rx+2)):
                ring=row+((k-x)/rx)**2
                if ring>2:continue
                for t in range(max(0,int(z-rz*1.46-1)),min(NZ,int(z+rz*1.46+2))):
                    d=(1-ring-((t-z)/rz)**2)*scale
                    old=a[j,k%nx,t]
                    # Smooth maximum only at the joins, so the great lobes can
                    # still cast shadows on the smaller towers in front.
                    a[j,k%nx,t]=max(old,d)+max(.135-abs(d-old),0)**2/.54
    return a


@njit(fastmath=True,inline='always')
def noise(a,x,y,z):
    i,j,k=math.floor(x),math.floor(y),math.floor(z)
    x-=i
    y-=j
    z-=k
    x=x*x*(3-2*x)
    y=y*y*(3-2*y)
    z=z*z*(3-2*z)
    i,j,k=i&63,j&63,k&63
    r,s,t=(i+1)&63,(j+1)&63,(k+1)&63
    return ((a[i,j,k]*(1-x)+a[r,j,k]*x)*(1-y)+(a[i,s,k]*(1-x)+a[r,s,k]*x)*y)*(1-z)+(
        (a[i,j,t]*(1-x)+a[r,j,t]*x)*(1-y)+(a[i,s,t]*(1-x)+a[r,s,t]*x)*y)*z


@njit(parallel=True,fastmath=True)
def density(a,tile):
    ny,nx,_=a.shape
    for j in prange(ny):
        y=j*DX+BASE
        for i in range(nx):
            for k in range(NZ):
                d=a[j,i,k]
                if d<-.82:
                    a[j,i,k]=0
                    continue
                x=i*64/NX
                v=y*.19
                z=k*DZ*.25
                # All horizontal frequencies are integer multiples of the
                # period. There is no longitude seam across the rear view.
                n=(noise(tile,x*2,v,z)*.41+noise(tile,x*4,v*2,z*2)*.25+
                   noise(tile,x*8,v*4,z*4)*.12+noise(tile,x*16,v*8,z*8)*.063)
                a[j,i,k]=max(0,min(1.2,(d+n-.09)*1.75))
    return a


@njit(fastmath=True)
def scatter(a,i,j,k,sx,sy,sz):
    # Increasing step lengths approximate the optical depth toward a large
    # sun. The last sample also gives a soft contrast between adjacent banks.
    tau=0.
    for step in (.56,1.06,1.85,2.98,4.71,7.35,11.48):
        y=int(j+sy*step+.5)
        z=int(k+sz*step+.5)
        if y<0 or y>=a.shape[0] or z<0 or z>=NZ:break
        tau+=a[y,int(i+sx*step+.5)%a.shape[1],z]*(.42+step*.072)
    return math.exp(-1.27*tau)


@njit(parallel=True,fastmath=True)
def light(a,under):
    ny,nx,_=a.shape
    out=np.zeros((ny,nx,3),dtype=np.float32)
    for j in prange(ny):
        for i in range(nx):
            angle=i/NX*math.tau-math.pi
            day=(-56*RAD-angle)
            night=(21*RAD-angle)
            # The archive stores incident light in each direction, not a
            # finished sky painting. The runtime chooses its own palette.
            ds=math.sin(day)*.81/DX
            dc=math.cos(day)*.81/DZ
            ns=math.sin(night)*.88/DX
            nc=math.cos(night)*.88/DZ
            dy,ny0=.586/DX,.475/DX
            if under:
                ds,dy,dc=-.69/DX,.46/DX,-.565/DZ
                ns,ny0,nc=.33/DX,.841/DX,-.42/DZ
            trans=1.
            red=green=0.
            for k in range(NZ):
                den=a[j,i,k]
                if den<=.015:continue
                amount=1.-math.exp(-den*.53)
                attenuation=trans*amount
                dsun=scatter(a,i,j,k,ds,dy,dc)
                dmoon=scatter(a,i,j,k,ns,ny0,nc)
                y=j*DX+BASE
                ambient=.135+.081*max(-1,min(1,y*.124))-.081*den
                if under:ambient=.21-.13*k/NZ-.06*den
                red+=attenuation*min(1,ambient+dsun*.88)
                green+=attenuation*min(1,ambient+dmoon*.88)
                trans*=1.-amount
                if trans<.007:break
            out[j,i,0]=red
            out[j,i,1]=green
            out[j,i,2]=1-trans
    return out


@njit(fastmath=True,parallel=True)
def resolve(volume,tile,under):
    ny,nx,_=volume.shape
    h,w=(1440,1440) if under else (HEIGHT,WIDTH)
    result=np.empty((h,w,3),dtype=np.uint8)
    for row in prange(h):
        for col in range(w):
            # Sub-grid wisps break the smooth silhouette of the large lobes.
            x=col*64/w
            v=(h-row-.5)*ny*DX/h
            warp1=.37*noise(tile,x*8,v*1.18,1.3)+.13*noise(tile,x*16,v*2.37,11.4)
            warp2=.60*noise(tile,x*8,v*1.18,13.4)+.17*noise(tile,x*16,v*2.37,7.1)
            f=col*nx/w+warp1
            g=max(0,min(ny-1.01,v/DX+warp2))
            i=math.floor(f)
            j=math.floor(g)
            f-=i
            g-=j
            for c in range(3):
                val=(volume[j,i%nx,c]*(1-f)+volume[j,(i+1)%nx,c]*f)*(1-g)+(
                      volume[j+1,i%nx,c]*(1-f)+volume[j+1,(i+1)%nx,c]*f)*g
                result[row,col,c]=int(max(0.,min(255.,val*255.+.5)))
    return result


if __name__=='__main__':
    tile=np.random.default_rng(215).uniform(-1,1,(64,64,64)).astype(np.float32)
    print('Tracing sunlight and moonlight through the cloud field',flush=True)
    for under,shapes,path in [(False,layout(),sys.argv[1]),(True,deck(),sys.argv[2])]:
        a=density(field(shapes,under),tile)
        render=resolve(light(a,under),tile,under)
        Path(path).write_bytes(render.tobytes() if under else render[:840,:,:].tobytes())
        del a
