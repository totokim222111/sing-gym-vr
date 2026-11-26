"""Seeded galactic dust and stellar radiance; sampled through the sky lens in game."""
from pathlib import Path
import numpy as np
from PIL import Image
rng = np.random.default_rng(739)
w,h=2048,1024
x,y=np.meshgrid(np.arange(w)/w,np.arange(h)/h)
noise=np.zeros((h,w))
for size,amp in [(8,.33),(17,.24),(37,.19),(79,.13),(167,.08),(347,.03)]:
    grid=rng.uniform(0,1,(size,2*size))
    grid[:,-1]=grid[:,0]
    im=Image.fromarray(np.uint8(grid*255)).resize((w,h),Image.Resampling.BICUBIC)
    noise+=np.array(im)/255*amp
bend=.33+.13*np.sin(2*np.pi*x+.54)+.045*np.sin(x*4*np.pi+1.4)
band=np.exp(-((y-bend)/.082)**2)*(1.2-.76*np.exp(-((x-.5)/.12)**2))
rift=.27+.73*(1-np.exp(-((y-bend-.025*np.sin(x*67.+noise*4.))/.016)**2))
gas=np.maximum(0,noise-.22)**1.58*band*2.45*rift
cloud=np.exp(-((x-.72)/.12)**2-((y-.485)/.094)**2)*np.maximum(0,noise-.29)**1.47
rgb=np.array([4.,6.,12.])+gas[:,:,None]*[54,71,122]+cloud[:,:,None]*[66,74,100]
for i in range(13600):
    px=rng.uniform(0,w);py=np.arccos(rng.uniform(-1,1))/np.pi*h
    bright=rng.power(.36)
    sigma=.30+.62*bright**6
    gain=rng.uniform(16,45)+bright**3*137
    # Blue-white, neutral and old yellow stars are mixed at each brightness.
    b=rng.uniform(-1,1)
    tint=np.array([1.+.31*b,1.-.11*abs(b),1.-.33*b])
    for j in range(-2,4):
        sy=int(py)+j
        if sy<0 or sy>=h:
            continue
        for k in range(-2,4):
            sx=int(px)+k
            r2=(sx+.5-px)**2+(sy+.5-py)**2
            rgb[sy,sx%w]+=np.exp(-r2/(2*sigma*sigma))*gain*tint
Image.fromarray(np.uint8(np.clip(rgb,0,255))).save(
    Path(__file__).resolve().parents[3]/'public/environments/horizon/starfield.webp',lossless=True)
