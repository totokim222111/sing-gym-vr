"""Fit orthographic reference silhouettes and bake angle-weighted camera colors.

This stage runs in host Python. Blender consumes its meshes and UV bakes.
"""
import json
import math
from pathlib import Path
import sys

import cv2
import fast_simplification
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.optimize import minimize
from skimage.measure import marching_cubes
import xatlas


ROOT = Path(__file__).resolve().parent / "ref"
WORK = Path(sys.argv[1])
WORK.mkdir(parents=True, exist_ok=True)
WATER = -.500
METRICS = {}
VIEW_SPECS = {}


def source(name):
    return np.asarray(Image.open(ROOT / f"{name}.png").convert("RGB"))


def isolate(image, fill=True):
    rgb = image.astype(np.float32)
    # Sheet gray is a pale, slightly blue neutral. Painted aquamarine,
    # gold and ink all depart from it in either chroma or luminance.
    red, green, blue = rgb.transpose(2, 0, 1)
    mask = ((green-red > 17) | (red-blue > 15) | (blue-red > 23) |
            (red+green+blue < 499) | (red+green+blue > 718)).astype(np.uint8)
    if fill:
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        mask[:] = 0
        cv2.drawContours(mask, [max(contours, key=cv2.contourArea)], -1, 1, -1)
    return mask.astype(bool)


def distance(mask):
    return (distance_transform_edt(mask)-distance_transform_edt(~mask)).astype(np.float32)


def dilated_color(rgb, valid):
    nearest = distance_transform_edt(~valid, return_distances=False, return_indices=True)
    return rgb[tuple(nearest)]


def normalized(vector):
    vector = np.asarray(vector, dtype=np.float32)
    return vector / np.maximum(np.linalg.norm(vector, axis=-1, keepdims=True), 1e-9)


class View:
    def __init__(self, name, image, box, right, up, toward, horizontal, vertical,
                 *, cut=None, trim=4, solid=True):
        x0, y0, x1, y1 = box
        self.name = name
        self.image = image[y0:y1, x0:x1].copy()
        self.mask = isolate(self.image, solid)
        if cut is not None:
            self.mask[cut-y0:] = False
        ys, xs = np.where(self.mask)
        # Keep optical registration fixed throughout fitting and baking.
        self.extent = np.array([xs.min(), ys.min(), xs.max(), ys.max()], dtype=np.float32)
        self.distance = distance(self.mask)
        self.color = dilated_color(self.image, self.distance > trim).astype(np.float32)/255
        self.right, self.up, self.toward = map(normalized, (right, up, toward))
        self.horizontal, self.vertical = horizontal, vertical
        self.yaw_quality = 1.

    def project(self, points):
        x0, y0, x1, y1 = self.extent
        h0, h1 = self.horizontal
        v0, v1 = self.vertical
        px = (points @ self.right - h0) / (h1-h0)
        py = (v1 - points @ self.up) / (v1-v0)
        return np.stack((x0 + px*(x1-x0), y0 + py*(y1-y0)), axis=-1)

    def sdf(self, points, unit):
        xy = self.project(points)
        pixels = (self.extent[2:]-self.extent[:2]) / np.array([
            self.horizontal[1]-self.horizontal[0], self.vertical[1]-self.vertical[0]])
        return map_coordinates(self.distance, (xy[...,1],xy[...,0]), order=1,
                               mode="constant", cval=-135) / (np.mean(pixels)*unit)

    def sample(self, points):
        xy = self.project(points).astype(np.float32)
        pixels = cv2.remap(self.color, xy[:,0].reshape(-1,1), xy[:,1].reshape(-1,1),
                           cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        return pixels.reshape(-1, 3)

    def silhouette(self, vertices, triangles):
        coords = self.project(vertices)
        screen = np.zeros(self.mask.shape, np.uint8)
        polygons = np.rint(coords[triangles]*16).astype(np.int32)
        for polygon in polygons:
            cv2.fillConvexPoly(screen, polygon, 1, shift=4)
        return screen.astype(bool)

    def score(self, vertices, triangles, *, save=False):
        screen = self.silhouette(vertices, triangles)
        matched = (self.mask & screen).sum() / (self.mask | screen).sum()
        if save:
            METRICS[self.name] = round(float(matched), 5)
            VIEW_SPECS[self.name] = {
                "extent": self.extent.tolist(), "shape": self.mask.shape,
                "right": self.right.tolist(), "up": self.up.tolist(), "toward": self.toward.tolist(),
                "horizontal": self.horizontal, "vertical": self.vertical,
            }
            Image.fromarray(self.mask.astype(np.uint8)*255).save(WORK / f"target-{self.name}.png")
            np.savez(WORK / f"view-{self.name}.npz",vertices=vertices,faces=triangles)
            overlay = np.zeros((*self.mask.shape,3), np.uint8)
            overlay[self.mask & screen] = [33,160,136]
            overlay[self.mask & ~screen] = [237,108,123]
            overlay[screen & ~self.mask] = [105,130,228]
            Image.fromarray(overlay).save(WORK / f"mask-{self.name}.png")
            frame = np.full((*self.mask.shape,3), 231, np.uint8)
            frame[self.mask] = self.image[self.mask]
            Image.fromarray(frame).save(WORK / f"ref-{self.name}.png")
        return matched


def hull(field, axes, budget):
    coords = np.stack(np.meshgrid(*axes,indexing="ij"), axis=-1).astype(np.float32)
    volume = gaussian_filter(field(coords), .8)
    vertices, faces, _, _ = marching_cubes(volume, 0, gradient_direction="ascent",
                                          allow_degenerate=False)
    vertices = np.array([axis[0]+vertices[:,i]*(axis[1]-axis[0])
                         for i, axis in enumerate(axes)]).T
    faces = faces.astype(np.int32)
    if len(faces) > budget:
        vertices, faces = fast_simplification.simplify(vertices, faces, target_count=budget)
    return orient(vertices, faces)


def orient(vertices, faces):
    face = vertices[faces]
    area=np.linalg.norm(np.cross(face[:,1]-face[:,0],face[:,2]-face[:,0]),axis=1)
    candidates=np.flatnonzero(area>1e-11)
    _,unique=np.unique(np.sort(faces[candidates],axis=1),axis=0,return_index=True)
    keep=np.sort(candidates[unique])
    faces,face=faces[keep],face[keep]
    volume = np.einsum("ij,ij->", face[:,0], np.cross(face[:,1],face[:,2]))
    return vertices.astype(np.float32), (faces if volume>0 else faces[:,::-1]).copy()


def smooth_normals(vertices, faces):
    neighbors = np.zeros_like(vertices)
    face = vertices[faces]
    normals = np.cross(face[:,1]-face[:,0],face[:,2]-face[:,0])
    for i in range(3):
        np.add.at(neighbors, faces[:,i], normals)
    return normalized(neighbors)


def atlas_mesh(vertices, faces, size):
    atlas = xatlas.Atlas()
    atlas.add_mesh(vertices, np.ascontiguousarray(faces, dtype=np.uint32))
    pack = xatlas.PackOptions()
    pack.resolution = min(size)
    pack.padding = 7
    pack.bilinear = True
    atlas.generate(pack_options=pack)
    remap, index, uv = atlas[0]
    return remap, index, uv


def bake(vertices, faces, uv, normals, size, shader):
    width, height = size
    xy = uv * np.array([width-1,height-1],np.float32)
    result = np.zeros((height,width,3), np.float32)
    covered = np.zeros((height,width), bool)
    pixels, positions, directions = [], [], []
    for a,b,c in faces:
        tri = xy[[a,b,c]]
        edge0,edge1 = tri[1:]-tri[0]
        area = edge0[0]*edge1[1]-edge0[1]*edge1[0]
        if abs(area)<1e-6:
            continue
        low=np.maximum(0,np.floor(tri.min(axis=0)).astype(int))
        high=np.minimum([width-1,height-1],np.ceil(tri.max(axis=0)).astype(int))
        y,x=np.mgrid[low[1]:high[1]+1,low[0]:high[0]+1]
        px,py=x-tri[0,0],y-tri[0,1]
        s=(px*edge1[1]-py*edge1[0])/area
        t=(edge0[0]*py-edge0[1]*px)/area
        keep=(s>=-1e-4)&(t>=-1e-4)&(s+t<=1.0001)
        w=np.stack((1-s[keep]-t[keep],s[keep],t[keep]),axis=-1).astype(np.float32)
        pixels.append(np.stack((y[keep],x[keep]),axis=1))
        positions.append(w@vertices[[a,b,c]])
        directions.append(w@normals[[a,b,c]])
    pixels=np.concatenate(pixels)
    points,dirs=np.concatenate(positions),normalized(np.concatenate(directions))
    paint=np.concatenate([shader(points[i:i+24000],dirs[i:i+24000])
                          for i in range(0,len(points),24000)])
    y,x=pixels.T
    result[y,x]=paint
    covered[y,x]=True
    return np.uint8(np.clip(dilated_color(result,covered),0,1)*255+.5)


def camera_paint(views, points, normals):
    weights=np.maximum(normals @ np.stack([view.toward for view in views]).T,0)**5
    weights*=np.array([view.yaw_quality for view in views],np.float32)
    samples=np.stack([view.sample(points) for view in views],axis=1)
    return np.sum(samples*weights[:,:,None],axis=1)/np.maximum(weights.sum(axis=1,keepdims=True),.00001)


def smoothstep(lo,hi,x):
    t=np.clip((x-lo)/(hi-lo),0,1)
    return t*t*(3-2*t)


def coral(rgb):
    srgb = rgb.astype(np.float32)/255
    hsv = cv2.cvtColor(srgb, cv2.COLOR_RGB2HSV)
    hue, saturation, value = hsv.transpose(2,0,1)
    region = np.clip((hue-86)/24,0,1)*np.clip((207-hue)/19,0,1)*np.clip((saturation-.15)/.14,0,1)
    hue[:] = np.mod(hue+region*((hue-165)*.29+14-hue),360)
    saturation[:] = np.clip(saturation*(1+.04*region),0,.96)
    value[:] = np.minimum(1,value*(1+.18*region))
    return np.uint8(cv2.cvtColor(hsv,cv2.COLOR_HSV2RGB)*255+.5)


def save(name, vertices, triangles, uv, normals, base):
    np.savez(WORK/f"{name}.npz",vertices=vertices,faces=triangles,uv=uv,normals=normals)
    Image.fromarray(base).save(WORK/f"{name}-base.png")


def make_glove():
    image=source("glove-3")
    front=View("glove-front",image,(42,3,616,614),(1,0,0),(0,0,-1),(0,-1,0),(-.138,.164),(-.168,.252))
    top=View("glove-top",image,(40,620,612,1245),(-1,0,0),(0,0,-1),(0,1,0),(-.165,.138),(-.168,.252))
    side=View("glove-thumb",image,(636,3,1209,613),(0,1,0),(0,0,-1),(1,0,0),(-.106,.134),(-.168,.252))
    # The drawn wrist shows the cap and a foreshortened dorsal plane. The
    # tilt and orthographic framing are fitted against the solid, not baked in.
    rear=View("glove-wrist",image,(632,635,1211,1230),(-1,0,0),(0,.66,-.75),(0,.75,.66),(-.165,.138),(-.17,.254))
    top.yaw_quality=1.14
    rear.yaw_quality=.28
    depths=np.linspace(-.255,.174,210,dtype=np.float32)
    def spans(view_a,view_b,axis,lo,hi):
        lines=np.linspace(lo,hi,230,dtype=np.float32)
        longitudinal,across=np.meshgrid(depths,lines,indexing="ij")
        coords=np.zeros((*longitudinal.shape,3),np.float32)
        coords[...,2]=longitudinal
        coords[...,axis]=across
        available=view_a.sdf(coords,1) if view_b is None else .64*view_a.sdf(coords,1)+.36*view_b.sdf(coords,1)
        fit=np.array([(line[0],line[-1]) if len(line) else (np.nan,np.nan)
                      for line in (lines[row>=0] for row in available)])
        present=np.isfinite(fit[:,0])
        centers=gaussian_filter(np.interp(depths,depths[present],fit[present].mean(axis=1)),1.2)
        radii=gaussian_filter(np.interp(depths,depths[present],np.diff(fit[present])[:,0]*.5),1.2)
        return centers,radii+.0035
    cx,rx=spans(top,front,0,-.17,.20)
    cy,ry=spans(side,None,1,-.13,.16)
    def field(p):
        # Centre the foremost knuckle pad on the existing punch axis.
        # The drawings lean a little toward the thumb at the tip.
        p=p.copy()
        p[...,0]+=.015*np.exp(-((p[...,2]+.241)/.046)**2)
        x,y,z=p.transpose(3,0,1,2)
        a=.64*top.sdf(p,1)+.36*front.sdf(p,1)
        b=side.sdf(p,1)
        center_x,width=[np.interp(z,depths,item) for item in (cx,rx)]
        center_y,height=[np.interp(z,depths,item) for item in (cy,ry)]
        thumb=smoothstep(.065,.139,x)*np.exp(-((z+.059)/.090)**4)
        base_center_shift=.016*thumb
        angle_x=np.abs((x-center_x)/width)
        angle_y=np.abs((y-center_y+base_center_shift)/height)
        exponent=2.65+.66*smoothstep(.02,.081,z)
        radius=(angle_x**exponent+angle_y**exponent)**(1/exponent)
        soft_padding=(1-radius)*np.minimum(width,height)
        groove=.010*np.exp(-((x-.090)/.023)**2-((z+.064)/.070)**2)
        soft_padding-=groove*smoothstep(-.040,.040,y)
        wrist_end=.169-.013*np.clip(radius,0,1)**4
        return np.minimum.reduce((a,b,soft_padding,wrist_end-z))
    axes=[np.arange(a,b,.0046,dtype=np.float32) for a,b in
          [(-.17,.20),(-.141,.164),(-.281,.198)]]
    vertices,faces=hull(field,axes,1710)
    def fit_rear(p):
        theta,x,y,w,h=p
        rear.up=np.array([0,math.cos(theta),-math.sin(theta)],np.float32)
        rear.toward=np.array([0,math.sin(theta),math.cos(theta)],np.float32)
        rear.horizontal=(x-w/2,x+w/2)
        rear.vertical=(y-h/2,y+h/2)
        return 1-rear.score(vertices,faces)
    result=minimize(fit_rear,[.73,-.012,.035,.305,.331],method="Powell",
                    bounds=[(.24,1.29),(-.05,.04),(-.05,.1),(.28,.36),(.20,.44)],
                    options={"maxiter":15,"xtol":.0005,"ftol":.0001})
    fit_rear(result.x)
    for view in (front,top,side,rear):
        view.score(vertices,faces,save=True)
    # Cover the unillustrated side with a soft, reflected side projection.
    hidden=View("glove-far",image,(636,3,1209,613),(0,1,0),(0,0,-1),(-1,0,0),side.horizontal,side.vertical)
    hidden.color*=np.array([.87,.93,.95],np.float32)
    impact=View("glove-impact",image,(42,3,616,329),(1,0,0),(0,1,0),(0,0,-1),(-.139,.159),(-.106,.134))
    impact.yaw_quality=.85
    views=[top,front,side,rear,hidden,impact]
    cap=View("cap-color",image,(704,920,1110,1225),(-1,0,0),(0,1,0),(0,0,1),
             (-.100,.100),(-.089,.073))
    yy,xx=np.mgrid[:cap.image.shape[0],:cap.image.shape[1]]
    painted_cap=((np.abs((xx-201)/173)**3.5+np.abs((yy-162)/113)**3.5)<1)
    cap_rgb=cap.image.astype(np.int16)
    painted_cap &= ((cap_rgb[:,:,1]>96) & (cap_rgb[:,:,1]-cap_rgb[:,:,0]>41) &
                    (cap_rgb[:,:,1]-cap_rgb[:,:,2]>13))
    cap.extent=np.array([25,46,378,278],np.float32)
    cap.color=dilated_color(cap.image,painted_cap).astype(np.float32)/255
    cuff_art=image[393:591,166:273].astype(np.float32)/255
    cuff_column=np.median(cuff_art,axis=1)
    def glaze(points,normals):
        projected=camera_paint(views,points,normals)
        cuff=cap.sample(points)
        z=points[:,2]
        # Keep the Velcro/stripe registration continuous around the cuff.
        # The tilted turnaround's rear photo is only used for the end cap.
        row=(len(cuff_column)-1)*np.clip((z-.020)/.147,0,1)
        ribbon=np.stack([np.interp(row,np.arange(len(cuff_column)),cuff_column[:,i])
                         for i in range(3)],axis=1)
        shade=.92+.08*smoothstep(-.6,.83,normals[:,1])
        ribbon*=shade[:,None]
        detail=side.sample(points)
        strap=smoothstep(.30,.92,normals[:,0])*(1-smoothstep(.116,.135,z))
        ribbon+=strap[:,None]*(detail-ribbon)
        end_w=smoothstep(.126,.151,z)
        ribbon+=end_w[:,None]*(cuff-ribbon)
        piping=1-smoothstep(.0011,.0030,np.abs(z-.143))
        ivory=np.array([.87,.84,.76],np.float32)*shade[:,None]
        ribbon+=piping[:,None]*(ivory-ribbon)
        wrist=smoothstep(.021,.048,z)
        return projected+wrist[:,None]*(ribbon-projected)
    remap,index,uv=atlas_mesh(vertices,faces,(1024,1024))
    normals=smooth_normals(vertices,faces)[remap]
    v=vertices[remap]
    mint=bake(v,index,uv,normals,(1024,1024),glaze)
    save("glove",v,index,uv,normals,mint)
    Image.fromarray(coral(mint)).save(WORK/"glove-coral.png")


def make_pad():
    image=source("pad-1")
    front=View("pad-front",image,(14,5,1013,1014),(1,0,0),(0,1,0),(0,0,1),(-.184,.184),(-.184,.184))
    side=View("pad-side",image,(1032,5,1518,1014),(0,0,-1),(0,1,0),(1,0,0),(-.147,.136),(-.184,.184))
    # Keep the original aperture seat. Thirty-six samples around each
    # ring carry the four slightly raised cushions without visible corners.
    sections=[(-.135,.029,.021),(-.076,.076,.011),(-.035,.131,.012),(.007,.171,.003),
              (.046,.182,0),(.084,.177,-.001),(.136,.140,-.002),(.113,.130,0)]
    sides=36
    angles=np.arange(sides)*math.tau/sides
    vertices=[]
    for k,(z,r,cy) in enumerate(sections):
        rr=r*(1+(0 if k==len(sections)-1 else .015)*np.cos(angles*4))
        bump=(-.015+.025*np.sin(angles)**2) if k==6 else np.zeros(sides)
        vertices.extend(zip(rr*np.cos(angles),cy+rr*np.sin(angles),z+bump))
    faces=[]
    for j in range(len(sections)-1):
        for i in range(sides):
            a=j*sides+i;b=j*sides+(i+1)%sides
            faces.extend([(a,b,b+sides),(a,b+sides,a+sides)])
    for i in range(1,sides-1):
        faces.append((0,i+1,i))
    vertices,faces=orient(np.asarray(vertices),np.asarray(faces,dtype=np.int32))
    n=smooth_normals(vertices,faces)
    # Score with the actual recessed lens closing the open silhouette.
    k=len(vertices)
    spoke=np.stack((.13*np.cos(angles),.13*np.sin(angles),np.full(sides,.079)),axis=1)
    cover=np.array([(k,k+i,k+i+1) for i in range(1,sides-1)])
    for view in (front,side):
        view.score(np.concatenate((vertices,spoke)),np.concatenate((faces,cover)),save=True)
    side_l=View("pad-cross-left",image,(1032,5,1518,1014),(0,0,-1),(0,1,0),(-1,0,0),side.horizontal,side.vertical)
    side_t=View("pad-cross-top",image,(1032,5,1518,1014),(0,0,-1),(1,0,0),(0,1,0),side.horizontal,side.vertical)
    side_b=View("pad-cross-bottom",image,(1032,5,1518,1014),(0,0,-1),(-1,0,0),(0,-1,0),side.horizontal,side.vertical)
    back=View("pad-back",image,(1219,17,1500,992),(1,0,0),(0,1,0),(0,0,-1),(-.157,.157),(-.169,.169))
    # Two channels of orthographic paint are recreated for each hand color;
    # the lens itself remains dynamic and is never part of this atlas.
    views=[side,side_l,side_t,side_b,back]
    back.yaw_quality=.68
    def shader(points,normals):
        q=points.copy()
        r=np.linalg.norm(q[:,:2],axis=1)
        q[:,:2]*=(np.maximum(r,.111)/np.maximum(r,.0001))[:,None]
        forward=front.sample(q)
        surround=camera_paint(views,q,normals)
        w=np.maximum(smoothstep(-.09,.38,normals[:,2]),smoothstep(.058,.116,q[:,2]))
        band=smoothstep(.153,.174,r)*(1-smoothstep(.002,.010,np.abs(q[:,2]-.047)))
        cream=front.sample(q.copy()*np.array([1.021,1.021,1],np.float32))
        pale=np.maximum(cream,np.array([.81,.73,.56],np.float32))
        painted=surround + w[:,None]*(forward-surround)
        return painted+band[:,None]*(pale-painted)
    remap,index,uv=atlas_mesh(vertices,faces,(256,512))
    v=vertices[remap];n=n[remap]
    mint=bake(v,index,uv,n,(256,512),shader)
    save("pad",v,index,uv,n,np.concatenate((mint,coral(mint)),axis=1))


class LakeAtlas:
    def __init__(self, size):
        self.image=np.zeros((size,size,4),np.uint8)
        self.tiles={}

    def add(self, key, view, x, y, width, height, *, card=False):
        x0,y0,x1,y1=view.extent.astype(int)
        # Fit the registered box with a two-pixel transparent guard on cards.
        padding=3 if card else 1
        xp=np.arange(x0-padding,x1+padding+1).clip(0,view.mask.shape[1]-1)
        yp=np.arange(y0-padding,y1+padding+1).clip(0,view.mask.shape[0]-1)
        rgb=np.uint8(view.color[np.ix_(yp,xp)]*255+.5)
        opacity=(np.clip((view.distance[np.ix_(yp,xp)]+.55)/1.95,0,1)*255+.5
                 if card else np.full(rgb.shape[:2],255))
        tile=np.dstack((rgb,opacity.astype(np.uint8)))
        rgba=cv2.resize(tile,(width,height), interpolation=cv2.INTER_AREA)
        # Add four dilated texels for mip/filter safety between cells.
        self.image[y-4:y+height+4,x-4:x+width+4]=np.pad(rgba,((4,4),(4,4),(0,0)),mode="edge")
        scale=(self.image.shape[1],self.image.shape[0])
        self.tiles[key]=(np.array([x+.5,y+.5])/scale,np.array([width-1,height-1])/scale)

    def uv(self, key, points):
        offset, size=self.tiles[key]
        return offset+size*np.clip(points,0,1)


def sculpt_lake(view, limit, depth):
    half=view.horizontal[1]
    height=view.vertical[1]
    def field(points):
        a=view.sdf(points,1)
        # The projected contour stays on the centre plane. Cross sections
        # broaden toward the core so the bank has true side/parallax volume.
        silhouette=np.minimum(a,points[:,:, :,1]+.001)
        thickness=depth*np.sqrt(np.clip(silhouette / min(.25,height*.60),0,1))
        taper=np.clip(points[:,:,:,1]/max(.001,height),0,1)
        z=np.abs(points[:,:,:,2]+depth*.29)-thickness*(1-.34*taper)
        return np.minimum(silhouette,-z)
    axes=[np.linspace(a,b,n,dtype=np.float32) for a,b,n in
          [(-half-.025,half+.025,125),(-.018,height+.023,104),(-depth*1.40,depth*.81,41)]]
    vertices,faces=hull(field,axes,limit)
    view.score(vertices,faces,save=True)
    return vertices,faces


def lake_paint(view, atlas, key, vertices, faces):
    xy=view.project(vertices)
    start=view.extent[:2]
    dimensions=view.extent[2:]-start
    return vertices,faces,atlas.uv(key,(xy-start)/dimensions)


def placed(vertices, x, z, size, elevation=.15, yaw=None, y=WATER+.013):
    yaw=math.atan2(-x,-z) if yaw is None else yaw
    rot_y=np.array([[math.cos(yaw),0,math.sin(yaw)],[0,1,0],[-math.sin(yaw),0,math.cos(yaw)]])
    rot_x=np.array([[1,0,0],[0,math.cos(elevation),math.sin(elevation)],[0,-math.sin(elevation),math.cos(elevation)]])
    return vertices @ (rot_y@rot_x).T * size+np.array([x,y,z])


def combine(parts):
    offset=0
    indices=[]
    for vertices,faces,uv in parts:
        indices.append(faces+offset)
        offset+=len(vertices)
    v=np.concatenate([p[0] for p in parts])
    f=np.concatenate(indices)
    return v,f,np.concatenate([p[2] for p in parts]),smooth_normals(v,f)


def cards(atlas, key, x, z, width, height, lily=False):
    faces=np.array([(0,1,2),(0,2,3)],dtype=np.int32)
    uv=atlas.uv(key,np.array([[0,1],[1,1],[1,0],[0,0]]))
    forward=math.atan2(-x,-z)
    parts=[]
    for i,turn in enumerate((-.16,.93) if lily else (-.32,.85)):
        size=1 if i==0 else .82
        verts=np.array([[-width/2,0,0],[width/2,0,0],[width/2,height,0],[-width/2,height,0]])
        verts=placed(verts,x+i*.11,z-i*.09,size,
                     elevation=-1.42+i*.21 if lily else .06,yaw=forward+turn,
                     y=WATER+(.027 if lily else .003))
        parts.append((verts,faces,uv))
    return parts


def make_lake():
    image=source("lake-3")
    boxes=[(30,21,535,307),(569,79,975,307),(1004,55,1324,306),(1358,150,1743,307),
           (35,351,583,758)]
    widths=[2.23,1.96,1.38,1.70,8.15]
    views=[]
    for i,(box,w) in enumerate(zip(boxes,widths),1):
        h=w*(box[3]-box[1])/(box[2]-box[0])
        label=f"lake-rock-{i}" if i<5 else "lake-island"
        views.append(View(label,image,box,(1,0,0),(0,1,0),(0,0,1),(-w/2,w/2),(0,h),
                          cut=293 if i<5 else 748,trim=3))
    sculptures=[sculpt_lake(view,[1100,1560,1040,1040,3300][i],.39 if i<4 else 1.30)
                for i,view in enumerate(views)]
    reeds=View("lake-reeds",image,(602,402,1140,760),(1,0,0),(0,1,0),(0,0,1),
               (-.5,.5),(0,1),cut=751,trim=1,solid=False)
    lilies=View("lake-lilies",image,(1158,527,1751,753),(1,0,0),(0,1,0),(0,0,1),
                (-.5,.5),(0,1),cut=747,trim=2,solid=False)
    near_atlas=LakeAtlas(2048)
    far_atlas=LakeAtlas(1024)
    for i,view in enumerate(views[:4]):
        near_atlas.add(i,view,12+i*498,12,474,420)
    near_atlas.add("reeds",reeds,15,488,952,668,card=True)
    near_atlas.add("lilies",lilies,1003,488,990,515,card=True)
    far_atlas.add(4,views[4],12,10,995,705)
    far_atlas.add(2,views[2],12,735,395,275)
    far_atlas.add(0,views[0],429,735,440,275)
    near=[]
    far=[]
    def item(atlas,i,x,z,size,rotation=.16):
        verts,faces,uv=lake_paint(views[i],atlas,i,*sculptures[i])
        return placed(verts,x,z,size,elevation=rotation),faces,uv
    groups=[(-4.95,-5.1,1.10),(5.36,-4.47,1.05),(-6.9,-8.82,.72),(6.6,-9.25,.68)]
    for i,(x,z,s) in enumerate(groups):
        near.append(item(near_atlas,i,x,z,s))
        near.append(item(near_atlas,(i+1)%4,x+s*.92,z+s*.2,s*.62))
        near.append(item(near_atlas,(i+3)%4,x-s*.86,z+s*.47,s*.48))
        near.extend(cards(near_atlas,"reeds",x+s*.10,z+s*.98,1.28*s,.94*s))
        near.extend(cards(near_atlas,"lilies",x*0.86,z+s*.78,1.39*s,1.05*s,True))
    far.extend([item(far_atlas,4,-12.6,-29,1.04),item(far_atlas,4,16.25,-34,.84),
                item(far_atlas,2,-22.5,-31.5,2.55),item(far_atlas,0,-24.3,-33.2,2.28)])
    save("lake-near",*combine(near),near_atlas.image)
    save("lake-isles",*combine(far),far_atlas.image)

    # The QA stage renders all seven components under an off-axis camera.
    review=[]
    for i,(x,z,s) in enumerate([(-4.55,-.10,.90),(-1.70,-.10,1.15),(1.10,-.10,1.30),(3.85,-.10,1.28)]):
        v,f,uv=lake_paint(views[i],near_atlas,i,*sculptures[i])
        review.append((placed(v,x,z,s,yaw=0),f,uv))
    review.extend(cards(near_atlas,"reeds",.75,-4.65,1.60,1.58))
    review.extend(cards(near_atlas,"lilies",3.75,-4.65,2.0,1.5,True))
    save("lake-review-near",*combine(review),near_atlas.image)
    v,f,uv=lake_paint(views[4],far_atlas,4,*sculptures[4])
    np.savez(WORK/"lake-review-island.npz",vertices=placed(v,-2.80,-5.6,.58,yaw=0),
             faces=f,uv=uv,normals=smooth_normals(v,f))


if __name__=="__main__":
    if "--scene-only" not in sys.argv[2:]:
        make_glove()
    make_pad()
    make_lake()
    (WORK/"iou.json").write_text(json.dumps(METRICS,indent=2)+"\n",encoding="utf-8")
    (WORK/"view-specs.json").write_text(json.dumps(VIEW_SPECS),encoding="utf-8")
