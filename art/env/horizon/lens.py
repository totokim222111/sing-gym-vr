"""Where every line of sight near the black hole meets the gas disc.

Light is traced backwards through Schwarzschild space, once, here. The game then only reads the
answer: a polar mesh around the hole whose vertices hold the first two places at which the ray
crosses the disc plane. The place is stored as (x, z) / r^2, so it stays continuous where a ray
never reaches the plane (there it is zero) and can be interpolated between vertices.

    python art/env/horizon/lens.py            # writes src/environments/horizon/lens.json
    python art/env/horizon/lens.py --preview  # also writes a still to .local/review/maps/horizon

Units are the mass of the hole: horizon 2, photon sphere 3, shadow 3*sqrt(3) seen from far away.
"""
import argparse,json
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[3]
FAR=60.                        # Distance of the eye.
RISE=np.radians(6.4)           # Height of the eye above the disc plane.
SHADOW=np.arcsin(3*np.sqrt(3)/FAR*np.sqrt(1-2/FAR))
# Rings of the mesh in shadow radii, close together where the image turns over on itself.
RINGS=[0,.06,.08,.10,.125,.155,.19,.235,.29,.36,.45,.56,.68,.79,.88,.94,.97,.99,1.005,1.02,1.035,1.05,1.07,1.09,1.12,1.16,1.21,1.28,1.37,1.48,1.62,1.8,2.05,2.35,2.7,3.1,3.55,4.05]
TURN=76                        # Steps from straight down to straight up; the other half mirrors it.
# Seen almost edge-on, the disc turns its whole side within a few degrees of level.
ANGLES=(lambda s:(.28*s+.72*s**3)*np.pi/2)(np.arange(TURN+1)/TURN*2-1)
STEP=.002


def orbits(rho):
    """1/r along the orbit of a ray aimed rho shadow radii from the hole, by angle swept from the eye."""
    b=FAR*np.sin(np.minimum(rho*SHADOW,1.35))/np.sqrt(1-2/FAR);b=np.maximum(b,1e-4)
    u=np.full(len(b),1/FAR);v=np.sqrt(1/b**2-u*u*(1-2*u));out=[u.copy()];bend=lambda u:3*u*u-u
    alive=np.ones(len(b),bool);fallen=np.zeros(len(b),bool)
    for _ in range(int(2*np.pi/STEP)+2):
        a1=bend(u);u2=u+v*STEP/2;v2=v+a1*STEP/2;a2=bend(u2);u3=u+v2*STEP/2;v3=v+a2*STEP/2;a3=bend(u3);u4=u+v3*STEP;v4=v+a3*STEP;a4=bend(u4)
        nu=u+STEP*(v+2*v2+2*v3+v4)/6;nv=v+STEP*(a1+2*a2+2*a3+a4)/6
        u=np.where(alive,nu,u);v=np.where(alive,nv,v)
        down=alive&(u>.49);away=alive&(u<0);fallen|=down;alive&=~(down|away)
        u=np.where(fallen,.49,np.maximum(u,0));out.append(u.copy())
    return np.array(out)


def places(track,column,angle):
    """First and second crossing for rays in `column` of the table, at `angle` around the hole."""
    lift=np.sin(angle)*np.cos(RISE);first=np.arctan2(np.sin(RISE),-lift);out=[]
    for sweep in (first,first+np.pi):
        at=sweep/STEP;i=np.minimum(at.astype(int),len(track)-2);f=at-i
        u=track[i,column]*(1-f)+track[i+1,column]*f
        x=np.sin(sweep)*np.cos(angle);z=np.cos(sweep)*np.cos(RISE)-np.sin(sweep)*np.sin(angle)*np.sin(RISE)
        n=np.maximum(1e-9,np.hypot(x,z));out.append(np.stack([x/n*u,z/n*u],-1))
    return np.stack(out,-2)


def mesh():
    n=TURN+1;a=ANGLES;track=orbits(np.array(RINGS,float))
    return places(track,np.repeat(np.arange(len(RINGS)),n),np.tile(a,len(RINGS)))


def picture(path,n=1100,span=3.6):
    """A plain still, for judging the shape before the game draws it."""
    from PIL import Image
    X,Y=np.meshgrid(np.linspace(-span,span,n),np.linspace(span*.56,-span*.56,int(n*.56)))
    grid=np.unique(np.concatenate([np.linspace(0,.95,120),np.linspace(.95,1.3,500),np.linspace(1.3,span*1.2,240)]));track=orbits(grid)
    q=places(track,np.clip(np.searchsorted(grid,np.hypot(X,Y)),0,len(grid)-1),np.arctan2(Y,X));c=np.zeros((*X.shape,3))
    for k in (0,1):
        u=np.hypot(q[...,k,0],q[...,k,1]);r=1/np.maximum(u,1e-4);phi=np.arctan2(q[...,k,0],q[...,k,1])
        # Gas orbits towards the eye on the left.
        speed=np.sqrt(1/np.maximum(r-2,.5));toward=np.sin(-phi)*np.cos(RISE)
        shift=np.sqrt(np.maximum(0,1-3/np.maximum(r,3.01)))/(1-np.minimum(speed,.7)*toward*.75)
        glow=np.clip((r-5.4)/1.6,0,1)*np.exp(-(np.maximum(0,r-7))/6.5)*np.clip((24-r)/8,0,1)*shift**3
        glow*=.72+.28*np.sin(r*5+np.sin(phi*3))
        c+=np.stack([glow*1.1,glow*.62,glow*.27],-1)*(1. if k==0 else .75)
    Path(path).parent.mkdir(parents=True,exist_ok=True)
    Image.fromarray(np.uint8(255*np.clip(1-np.exp(-1.6*c),0,1)**(1/2.2))).save(path)


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--preview',action='store_true');o=parser.parse_args()
    q=mesh();out=ROOT/'src/environments/horizon/lens.json'
    out.write_text(json.dumps({'angles':[round(float(v),5)+0. for v in ANGLES],'rings':RINGS,'places':[round(float(v),4)+0. for v in q.reshape(-1)]},separators=(',',':'))+'\n',encoding='utf-8')
    print(len(q),'vertices',out.stat().st_size//1024,'KB','shadow %.2f degrees'%np.degrees(SHADOW))
    if o.preview:picture(ROOT/'.local/review/maps/horizon/lens.png')
