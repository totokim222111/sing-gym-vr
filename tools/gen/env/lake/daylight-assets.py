"""Prepare small material atlases and daylight grades from the project's painted originals."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance

root = Path(__file__).resolve().parents[4] / "public/environments"
atlas = Image.open(root / "kit/surface-atlas.webp").convert("RGB")
for name in ["lake", "coast", "isles"]:
    atlas.resize((512, 512), Image.Resampling.LANCZOS).save(root/name/"workshop.webp", quality=92)
for name, size, saturation in [("lake", (2560,640), .79), ("isles", (2048,680), .78)]:
    im = Image.open(root/name/"panorama.webp").convert("RGB").resize(size,Image.Resampling.LANCZOS)
    ImageEnhance.Color(im).enhance(saturation).save(root/name/"daylight.webp",quality=92)

# Keep the painted cloud brushwork. Separate the large-scale sky gradient from the cloud pigment,
# then re-light it in amber and slate. The longitude warp shifts the banks away from the lane.
src = Image.open(root/"coast/panorama.webp").convert("RGB").resize((2560,640),Image.Resampling.LANCZOS)
a = np.asarray(src)/255.
h,w = a.shape[:2]
v,u = np.mgrid[0:h,0:w]
q = u/w
angle = (q + .115 + .073*np.sin(2*np.pi*q+.7) + .04*np.sin(4*np.pi*q+v/h*2.4))%1
a = a[v,(angle*w).astype(int)%w]
lum = a @ [.38,.48,.14]
skyline = np.percentile(lum,12,axis=1)[:,None]
mask = np.clip((lum-skyline)*2.7,0,1)
stops=[0,.26,.57,.79,.91,1.]
sky=[[105,143,169],[134,164,181],[191,183,169],[231,193,145],[225,178,133],[172,159,151]]
cloud=[[188,177,168],[211,189,165],[245,207,158],[250,218,167],[240,202,153],[213,185,155]]
def ramp(colors):
    return np.stack([np.interp(v/h,stops,np.array(colors)[:,j]) for j in range(3)],axis=-1)
lit=ramp(sky)+(ramp(cloud)-ramp(sky))*mask[:,:,None]
Image.fromarray(np.uint8(np.clip(lit,0,255))).save(root/"coast/afternoon.webp",quality=94)

