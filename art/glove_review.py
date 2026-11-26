"""Register reference silhouettes and measure the subdivided cuff geometry."""

import os
import json
import math
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.optimize import differential_evolution, minimize
from scipy.spatial.transform import Rotation

import project


WORK = Path(sys.argv[1])
SHOTS = Path(sys.argv[2])
REF = project.ROOT / "pov-wrist-3.png"


def raster(coords, triangles, shape):
    screen=np.zeros(shape,np.uint8)
    for polygon in np.rint(coords[triangles]*16).astype(np.int32):
        cv2.fillConvexPoly(screen,polygon,1,shift=4)
    return screen.astype(bool)


def mask_iou(a,b):
    return float(np.count_nonzero(a&b)/np.count_nonzero(a|b))


def rotation(a):
    return Rotation.from_euler("xyz",a).as_matrix()


def fitted_pov(vertices, faces, parts):
    rgb=np.array(Image.open(REF).convert("RGB"))
    height,width=rgb.shape[:2]
    split=width//2
    masks=[project.isolate(rgb[:,:split]),project.isolate(rgb[:,split:])]
    target=np.concatenate(masks,axis=1)
    fit_w=512
    factor=fit_w/width
    fit_h=round(height*factor)
    shape=(fit_h,fit_w)
    small=cv2.resize(target.astype(np.uint8),(fit_w,fit_h),interpolation=cv2.INTER_NEAREST).astype(bool)
    islands=[vertices[np.unique(faces[parts==i])] for i in range(3)]
    flip=np.diag([-1,1,1])

    def cameras(parameters):
        pitch,yaw,roll,scale,xl,yl,xr,yr=parameters
        left=rotation((pitch,yaw,roll))
        return (left,flip@left), ((xl,yl),(xr,yr)), scale

    def screen_coords(v, matrix, anchor, scale):
        return (v@matrix[:2].T)*[scale,-scale]+anchor

    def evaluate(parameters, precise=False):
        matrices,anchors,scale=cameras(parameters)
        if precise:
            screen=np.zeros(shape,bool)
            for matrix,anchor in zip(matrices,anchors):
                screen|=raster(screen_coords(vertices,matrix,anchor,scale),faces,shape)
        else:
            screen=np.zeros(shape,np.uint8)
            for matrix,anchor in zip(matrices,anchors):
                for v in islands:
                    polygon=np.rint(screen_coords(v,matrix,anchor,scale)*16).astype(np.int32)
                    cv2.fillConvexPoly(screen,cv2.convexHull(polygon),1,shift=4)
            screen=screen.astype(bool)
        return 1-mask_iou(small,screen)

    limits=[(.17,1.34),(-1.12,-.10),(-1.34,.45),(480,820),(112,147),(121,150),(362,400),(121,150)]
    result=differential_evolution(evaluate,limits,seed=33,popsize=10,maxiter=90,tol=.0006,
                                  polish=False,updating="immediate")
    result=minimize(lambda a:evaluate(a,True),result.x,bounds=limits,method="Powell",
                    options={"maxiter":9,"xtol":.0004,"ftol":.0003})
    matrices,anchors,scale=cameras(result.x)
    model_px=scale/factor
    objects=[]
    for matrix,(x,y) in zip(matrices,anchors):
        x/=factor
        y/=factor
        offset=[(x-(width-1)/2)/model_px,((height-1)/2-y)/model_px,0.]
        objects.append({"rotation":matrix.tolist(),"offset":offset})
    placement={"size":[width,height],"metersAcross":width/model_px,"objects":objects,
               "poseDegrees":np.rad2deg(result.x[:3]).tolist()}
    Image.fromarray(target.astype(np.uint8)*255).save(WORK/"c-target-pov.png")
    (WORK/"c-pose.json").write_text(json.dumps(placement,indent=2),encoding="utf-8")
    print("Fitted 3/4 mask",round(1-result.fun,5),"angles",placement["poseDegrees"],flush=True)


def ortho_masks(vertices, faces):
    ref=project.source("glove-3")
    views=[
        project.View("c-front",ref,(42,3,616,614),(1,0,0),(0,0,-1),(0,-1,0),(-.138,.164),(-.168,.252)),
        project.View("c-dorsal",ref,(40,620,612,1245),(-1,0,0),(0,0,-1),(0,1,0),(-.165,.138),(-.168,.252)),
        project.View("c-thumb",ref,(636,3,1209,613),(0,1,0),(0,0,-1),(1,0,0),(-.106,.134),(-.168,.252)),
        project.View("c-wrist",ref,(632,635,1211,1230),(-1,0,0),(0,.66,-.75),(0,.75,.66),(-.165,.138),(-.17,.254)),
    ]
    def frame(p,view):
        x,y,w,h=p[:4]
        view.horizontal=(x-w/2,x+w/2)
        view.vertical=(y-h/2,y+h/2)
        if view.name=="c-wrist":
            theta=p[4]
            view.up=np.array([0,math.cos(theta),-math.sin(theta)],np.float32)
            view.toward=np.array([0,math.sin(theta),math.cos(theta)],np.float32)
        if view.name=="c-thumb":
            roll=p[4]
            view.right=np.array([0,math.cos(roll),math.sin(roll)],np.float32)
            view.up=np.array([0,math.sin(roll),-math.cos(roll)],np.float32)
        return 1-view.score(vertices,faces)
    for view in views:
        h0,h1=view.horizontal;v0,v1=view.vertical
        initial=[(h0+h1)/2,(v0+v1)/2,h1-h0,v1-v0]
        constraints=[(initial[0]-.022,initial[0]+.022),(initial[1]-.025,initial[1]+.025),
                     (initial[2]*.89,initial[2]*1.13),(initial[3]*.91,initial[3]*1.09)]
        if view.name=="c-wrist":
            initial[1]=.030;initial[3]=.35
            initial.append(.80)
            constraints[3]=(.22,.43)
            constraints.append((.30,1.28))
        if view.name=="c-thumb":
            initial.append(.10)
            constraints.append((-.20,.24))
        best=minimize(frame,initial,args=(view,),method="Powell",bounds=constraints,
                      options={"maxiter":12,"ftol":.0002})
        frame(best.x,view)
        view.score(vertices,faces,save=True)
    (WORK/"view-specs.json").write_text(json.dumps(project.VIEW_SPECS),encoding="utf-8")
    print("Fitted orthographic masks",project.METRICS,flush=True)


def transverse_sections(vertices, faces, depths):
    starts=vertices[faces]
    ends=np.roll(starts,-1,axis=1)
    circularity={}
    longest=0.
    # Intersect the actual triangles with transverse planes. Consecutive
    # outline edges within one degree count as a single straight run.
    for z in depths:
        cut=(starts[:,:,2]-z)*(ends[:,:,2]-z)<0
        a,b=starts[cut],ends[cut]
        if len(a)<3:
            continue
        t=(z-a[:,2])/(b[:,2]-a[:,2])
        points=a[:,:2]+(b[:,:2]-a[:,:2])*t[:,None]
        hull=cv2.convexHull(points.astype(np.float32)).reshape(-1,2)
        area=cv2.contourArea(hull)
        perimeter=cv2.arcLength(hull,True)
        width=float(np.linalg.norm(hull[:,None]-hull[None,:],axis=2).max())
        edges=np.roll(hull,-1,axis=0)-hull
        angles=np.arctan2(edges[:,1],edges[:,0])
        n=len(hull)
        for i in range(n):
            distance=0.
            for j in range(n):
                k=(i+j)%n
                if abs(float(np.angle(np.exp(1j*(angles[k]-angles[i])))))>math.pi/180:
                    break
                distance+=float(np.linalg.norm(edges[k]))
            longest=max(longest,distance/width)
        circularity[f"{z:.5f}"]=round(4*math.pi*area/perimeter**2,5)
    return circularity,longest


def cuff_sections():
    cuff=np.load(WORK/"c-cuff.npz")
    circularity,longest=transverse_sections(cuff["vertices"],cuff["faces"],np.linspace(.037,.161,39))
    return {"circularityMin":min(circularity.values()),"circularityMean":float(np.mean(list(circularity.values()))),
            "sections":circularity,"maxStraightWidth":longest,
            "domeRiseMm":float((cuff["vertices"][:,2].max()-.133)*.72*1000)}


def prepare():
    art=np.load(WORK/"c-glove.npz")
    vertices,faces=art["vertices"],art["faces"]
    fitted_pov(vertices,faces,art["part"])
    ortho_masks(vertices,faces)
    cuff=cuff_sections()
    straight={"cuff":cuff["maxStraightWidth"]}
    for label,i in [("knuckle",0),("thumb",2)]:
        region=faces[art["part"]==i]
        near,far=np.quantile(vertices[np.unique(region),2],(.025,.975))
        _,straight[label]=transverse_sections(vertices,region,np.linspace(near,far,39))
    geometry={"cuff":cuff,"maxStraightWidthByVolume":straight,
              "perHandTriangles":len(faces),"perHandInkTriangles":int((art["part"]<3).sum())}
    (WORK/"c-geometry.json").write_text(json.dumps(geometry,indent=2),encoding="utf-8")


def compose():
    specs=json.loads((WORK/"view-specs.json").read_text(encoding="utf-8"))
    report=json.loads((WORK/"c-geometry.json").read_text(encoding="utf-8"))
    ortho={}
    for name,spec in specs.items():
        reference=np.asarray(Image.open(WORK/f"target-{name}.png"))>127
        rendered=np.asarray(Image.open(WORK/f"blender-mask-{name}.png").getchannel("A"))>127
        ortho[name[2:]]=round(mask_iou(reference,rendered[:,::-1] if spec["mirror"] else rendered),5)
    render=Image.open(WORK/"c-pov-render.png")
    reference=np.asarray(Image.open(WORK/"c-target-pov.png"))>127
    rendered=np.asarray(render.getchannel("A"))>127
    middle=reference.shape[1]//2
    report["iou"]={"ortho":ortho,"pov":round(mask_iou(reference,rendered),5),
                   "left":round(mask_iou(reference[:,:middle],rendered[:,:middle]),5),
                   "right":round(mask_iou(reference[:,middle:],rendered[:,middle:]),5)}
    report["povCamera"]=json.loads((WORK/"c-pose.json").read_text(encoding="utf-8"))
    (SHOTS/"c-iou.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    print("Measured silhouettes",report["iou"],flush=True)
    if min(report["iou"][k] for k in ("pov","left","right"))<.85:
        raise ValueError("Three-quarter silhouette IoU below 0.85")
    if max(report["maxStraightWidthByVolume"].values())>.25:
        raise ValueError("Padding contains a flat series longer than one quarter of its width")

    w,h=1000,500
    matte=Image.new("RGBA",render.size,"#e5e8eb")
    matte.alpha_composite(render)
    sheet=Image.new("RGB",(2*w+36,h+70),"#e7ebee")
    for image,x in [(Image.open(REF).convert("RGB"),12),(matte.convert("RGB"),w+24)]:
        sheet.paste(image.resize((w,h),Image.Resampling.LANCZOS),(x,12))
    draw=ImageDraw.Draw(sheet)
    path=(Path(os.environ.get("WINDIR", "")) / "Fonts" / "segoeuib.ttf")
    font=ImageFont.truetype(str(path),26) if path.exists() else ImageFont.load_default(size=26)
    for caption,x in [("Reference 3 / guard",28),("BLENDER-2c / matched guard",w+40)]:
        draw.text((x,h+25),caption,fill="#213647",font=font)
    sheet.save(SHOTS/"c-match-glove.png")


if __name__=="__main__":
    (compose if "compose" in sys.argv[3:] else prepare)()
