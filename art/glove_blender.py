"""Author the round-section boxing glove and bake only ambient occlusion."""

import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build as art


# Each section is z, center x/y, then horizontal and vertical radii.
# +Y is the back of the hand. The impact point stays on the -Z axis.
KNUCKLE = (
    (-.253, 0, .016, 0, 0),
    (-.247, 0, .019, .053, .047),
    (-.226, 0, .018, .098, .085),
    (-.196, -.002, .019, .126, .108),
    (-.155, -.005, .021, .136, .116),
    (-.112, -.005, .017, .133, .113),
    (-.067, -.003, .019, .121, .094),
    (-.019, -.002, .026, .105, .073),
    (.024, 0, .027, .091, .061),
    (.067, 0, .021, .076, .055),
    (.091, 0, .019, .051, .037),
    (.105, 0, .019, 0, 0),
)
CUFF = (
    (.005, 0, -.008, 0, 0),
    (.021, 0, -.007, .068, .056),
    (.034, 0, -.008, .094, .074),
    (.050, 0, -.009, .099, .079),
    (.068, 0, -.009, .102, .082),
    (.088, 0, -.010, .103, .083),
    (.099, 0, -.010, .103, .083),
    (.109, 0, -.010, .103, .083),
    (.122, 0, -.010, .103, .082),
    (.133, 0, -.010, .101, .080),
    (.142, 0, -.009, .094, .074),
    (.153, 0, -.008, .080, .063),
    (.163, 0, -.007, .056, .046),
    (.169, 0, -.006, .029, .025),
    (.171, 0, -.005, 0, 0),
)
CUFF=tuple((z,x,y+.022,rx,ry*.96) for z,x,y,rx,ry in CUFF)
THUMB = (
    (-.191, .085, -.035, 0, 0),
    (-.179, .107, -.047, .025, .023),
    (-.151, .115, -.049, .040, .038),
    (-.115, .123, -.047, .051, .046),
    (-.073, .125, -.038, .052, .050),
    (-.034, .111, -.032, .044, .045),
    (.003, .082, -.031, .036, .036),
    (.028, .065, -.028, .021, .025),
    (.041, .052, -.025, 0, 0),
)

# R weights the hand pigment. G selects ivory. B identifies raised details
# excluded from the ink hull. Alpha carries the baked ambient occlusion.
PIGMENTS = {
    "Body": (1., 0., 0.),
    "Cuff": (.84, 0., 0.),
    "End cushion": (.78, 0., 0.),
    "Thumb": (.91, 0., 0.),
    "Ivory bands": (0., 1., 0.),
    "White welt": (0., 0., 1.),
    "Ivory emblem": (0., 1., 1.),
    "Velcro tab": (.71, 0., 1.),
    "Tab edge": (0., 1., 1.),
}
PIPE_DIAMETER = .007
MODEL_SCALE = .72
PIPE_RADIUS = PIPE_DIAMETER / MODEL_SCALE / 2


def section_at(profile, z):
    """Cubic sampling of the pre-subdivision ellipse centers and radii."""
    for i in range(len(profile)-1):
        p, q = profile[i:i+2]
        if z > q[0]:
            continue
        lo, hi = profile[max(i-1, 0)], profile[min(i+2, len(profile)-1)]
        span = q[0]-p[0]
        t = max(0., min(1., (z-p[0])/span))
        h = ((2*t-3)*t*t+1, ((t-2)*t+1)*t, (-2*t+3)*t*t, (t-1)*t*t)
        return tuple(h[0]*p[j]+h[1]*(q[j]-lo[j])*span/(q[0]-lo[0]) +
                     h[2]*q[j]+h[3]*(hi[j]-p[j])*span/(hi[0]-p[0])
                     for j in range(1, 5))
    return profile[-1][1:]


def surface(profile, z, angle, offset=0):
    x, y, rx, ry = section_at(profile, z)
    c, s = math.cos(angle), math.sin(angle)
    return (x+(rx+offset)*c, y+(ry+offset)*s, z)


def skin(obj, profile):
    # Details attach to the subdivided shell. The unsmoothed control cage
    # would let the welting float over the steep shoulders.
    tree=BVHTree.FromObject(obj,bpy.context.evaluated_depsgraph_get())
    def sample(z, angle, lift=0):
        x,y,_,_=section_at(profile,z)
        radial=Vector(art.xyz((math.cos(angle),math.sin(angle),0)))
        center=Vector(art.xyz((x,y,z)))
        hit,normal,_,_=tree.ray_cast(center+radial*.26,-radial,.26)
        return game_position(hit+normal*lift) if hit is not None else surface(profile,z,angle,lift)
    return sample


def assign(obj, materials, names):
    slots = {}
    for polygon, name in zip(obj.data.polygons, names):
        if name not in slots:
            slots[name] = len(obj.data.materials)
            obj.data.materials.append(materials[name])
        polygon.material_index = slots[name]
    return obj


def loft(name, profile, materials, role, sides=12, *, subdivide=True):
    x, y = profile[0][1:3]
    verts = [(x, y, profile[0][0])]
    for z, x, y, rx, ry in profile[1:-1]:
        for k in range(sides):
            a = math.tau*k/sides
            verts.append((x+rx*math.cos(a), y+ry*math.sin(a), z))
    end = len(verts)
    x, y = profile[-1][1:3]
    verts.append((x, y, profile[-1][0]))
    faces = [(0, 1+(k+1)%sides, 1+k) for k in range(sides)]
    names = [role(profile[0][0], profile[1][0])]*sides
    for j in range(len(profile)-3):
        l = 1+j*sides
        a, b = profile[j+1][0], profile[j+2][0]
        for k in range(sides):
            u, v = l+k, l+(k+1)%sides
            faces.append((u, v, v+sides, u+sides))
            names.append(role(a, b))
    faces.extend((end, end-sides+k, end-sides+(k+1)%sides) for k in range(sides))
    names.extend([role(profile[-2][0], profile[-1][0])]*sides)
    obj = assign(art.mesh(name, verts, faces), materials, names)
    if subdivide:
        art.select(obj)
        modifier = obj.modifiers.new("Smooth leather padding", "SUBSURF")
        modifier.levels = 1
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def tube(name, points, materials, *, closed=False, sides=8):
    centers = [Vector(p) for p in points]
    verts, faces = [], []
    count = len(centers)
    # Parallel transport keeps the actual tube radius through the bends.
    across = None
    for i, p in enumerate(centers):
        prev = (i-1)%count if closed else max(0, i-1)
        nxt = (i+1)%count if closed else min(count-1, i+1)
        tangent = (centers[nxt]-centers[prev]).normalized()
        if across is None:
            across = tangent.cross(Vector((0, 0, 1)))
            if across.length < .1:
                across = tangent.cross(Vector((0, 1, 0)))
        across = (across-tangent*across.dot(tangent)).normalized()
        up = tangent.cross(across)
        for k in range(sides):
            a = math.tau*k/sides
            verts.append(p+PIPE_RADIUS*(across*math.cos(a)+up*math.sin(a)))
        if closed or i < count-1:
            j = (i+1)%count
            for k in range(sides):
                l = (k+1)%sides
                faces.append((i*sides+k, i*sides+l, j*sides+l, j*sides+k))
    if not closed:
        faces.extend([tuple(reversed(range(sides))), tuple(range((count-1)*sides,count*sides))])
    return art.mesh(name, verts, faces, materials["White welt"])


def dorsal_piping(materials, padding):
    # One continuous saddle seam with rounded transitions into the wrist.
    controls = [(2.6,.037),(2.63,-.002),(2.80,-.062),(2.76,-.102),
                (2.37,-.129),(1.91,-.150),(1.57,-.156),(1.22,-.151),
                (.77,-.130),(.40,-.103),(.43,-.063),(.60,-.002),(.61,.037)]
    def blend(p, a, b, q, t):
        return .5*((2*a)+(-p+b)*t+(2*p-5*a+4*b-q)*t*t+(-p+3*a-3*b+q)*t*t*t)
    path=[]
    for i, (a,b) in enumerate(zip(controls,controls[1:])):
        prev, post = controls[max(i-1,0)],controls[min(i+2,len(controls)-1)]
        for j in range(3):
            angle,z = (blend(prev[k],a[k],b[k],post[k],j/3) for k in (0,1))
            path.append(padding(z,angle,.0004))
    path.append(padding(controls[-1][1],controls[-1][0],.0004))
    # Sink the ends into the leather so there are no exposed cut edges.
    path[0] = padding(controls[0][1],controls[0][0],-.005)
    path[-1] = padding(controls[-1][1],controls[-1][0],-.005)
    return tube("Raised dorsal piping", path, materials)


def emblem(materials, padding):
    # A thin decal follows the actual dorsal curvature underneath the fabric.
    z0=-.081
    def point(x,z,raise_by):
        cx,_,rx,_=section_at(KNUCKLE,z)
        angle=math.acos(max(-1,min(1,(x-cx)/rx)))
        return padding(z,angle,raise_by)
    badge_x=.024
    verts=[point(badge_x,z0,.0035)]
    for i in range(24):
        a=math.tau*i/24
        radius=(.037 if i%3==0 else .016)
        verts.append(point(badge_x+radius*math.cos(a),z0+radius*math.sin(a),.001))
    faces=[(0,1+(i+1)%24,1+i) for i in range(24)]
    return art.mesh("Eight-point ivory badge",verts,faces,materials["Ivory emblem"])


def strap(materials, padding):
    # A shallow raised wrap, designed in the cuff's elliptical parameters.
    # Its soft edge rides over the cream bands without interrupting the sleeve.
    verts,faces,roles=[],[],[]
    steps=16
    for j,z in enumerate((.048,.053,.064,.081,.099,.110,.118,.122)):
        for i in range(steps+1):
            t=i/steps
            a=.38+t*1.22
            cut=.008*(abs(t-.5)*2)**4
            setback=(cut if j<3 else -cut if j>4 else 0)
            rise=(.001 if j in (0,7) or i in (0,steps) else .0031)
            verts.append(padding(z+setback,a,rise))
        if j==0:
            continue
        row=steps+1
        for i in range(steps):
            k=(j-1)*row+i
            faces.append((k,k+1,k+1+row,k+row))
            roles.append("Tab edge" if j in (1,7) or i in (0,steps-1) else "Velcro tab")
    return assign(art.mesh("Velcro wrap",verts,faces),materials,roles)


def cuff_role(a,b):
    if (.068<=a and b<=.099) or (.109<=a and b<=.122):
        return "Ivory bands"
    return "End cushion" if a>=.133 else "Cuff"


def game_position(item):
    return (item.x,item.z,-item.y)


def build():
    scene=art.reset()
    mats={name:art.pigment(name,"ffffff") for name in PIGMENTS}
    body=loft("Puffed knuckle roll",KNUCKLE,mats,lambda _a,_b:"Body",sides=14)
    cuff=loft("Elliptical cuff and convex dome",CUFF,mats,cuff_role,sides=13)
    # A narrow thumb cap needs complete rings right up to each pole.
    # Distributing the rings by cosine keeps the ends round in every slice.
    def thumb_pole(point):
        z,x,y,rx,ry=point
        return z,x-.005,y,rx,ry
    thumb_profile=[thumb_pole(THUMB[0])]
    lo,hi=THUMB[0][0],THUMB[-1][0]
    for i in range(1,13):
        z=lo+(hi-lo)*(.5-.5*math.cos(math.pi*i/13))
        x,y,rx,ry=section_at(THUMB,z)
        thumb_profile.append((z,x-.005,y,rx*.94,ry*.94))
    thumb_profile.append(thumb_pole(THUMB[-1]))
    thumb=loft("Side thumb cushion",thumb_profile,mats,lambda _a,_b:"Thumb",sides=32,subdivide=False)
    solids=[body,cuff,thumb]
    body_skin=skin(body,KNUCKLE)
    cuff_skin=skin(cuff,CUFF)
    thumb_skin=skin(thumb,THUMB)
    cuff_rail=[cuff_skin(.132,math.tau*i/32,.0005) for i in range(32)]
    thumb_rail=[thumb_skin(-.063-.031*math.sin(a),a,.0006)
                for a in np.linspace(-.90,1.35,18)]
    details=[dorsal_piping(mats,body_skin),tube("Dome rim piping",cuff_rail,mats,closed=True),
             tube("Thumb piping",thumb_rail,mats),strap(mats,cuff_skin),emblem(mats,body_skin)]
    # Save the subdivided cuff separately for reproducible section measurements.
    cuff.data.calc_loop_triangles()
    np.savez(art.WORK/"c-cuff.npz",vertices=[game_position(v.co) for v in cuff.data.vertices],
             faces=[tuple(p.vertices) for p in cuff.data.loop_triangles])
    obj=art.join(solids+details,"Round boxing glove")
    mesh=obj.data
    keys=[mesh.materials[poly.material_index].name for poly in mesh.polygons]
    mesh.calc_loop_triangles()
    positions=np.array([game_position(v.co) for v in mesh.vertices],np.float32)
    triangles=np.array([tuple(p.vertices) for p in mesh.loop_triangles],np.int32)
    labels=[keys[p.polygon_index] for p in mesh.loop_triangles]
    parts={"Body":0,"Cuff":1,"End cushion":1,"Ivory bands":1,"Thumb":2}
    np.savez(art.WORK/"c-glove.npz",vertices=positions,faces=triangles,
             part=np.array([parts.get(label,3) for label in labels]))
    if "shape" in art.ARGS[2:]:
        return

    # Cycles writes actual self-occlusion to corners. Color IDs are assigned
    # afterward, so neither the shading bake nor the asset contains photographs.
    ao=mesh.color_attributes.new(name="AO bake",type="FLOAT_COLOR",domain="CORNER")
    mesh.color_attributes.active_color=ao
    scene.cycles.samples=32
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value=1
    scene.world.color=(1,1,1)
    scene.world.light_settings.distance=.070
    bpy.ops.object.bake(type="AO",target="VERTEX_COLORS")
    readings=np.empty(len(mesh.loops)*4,np.float32)
    ao.data.foreach_get("color",readings)
    occ=readings.reshape((-1,4))[:,0].copy()
    mesh.color_attributes.remove(ao)
    paint=mesh.color_attributes.new(name="Glove colors and AO",type="FLOAT_COLOR",domain="CORNER")
    for poly,key in zip(mesh.polygons,keys):
        (r,g,b)=PIGMENTS[key]
        for i in poly.loop_indices:
            paint.data[i].color=(r,g,b,max(.26,min(1.,float(occ[i]))))
    mesh.color_attributes.active_color=paint
    mesh.materials.clear()
    material=art.pigment("Baked vertex roles","ffffff")
    mesh.materials.append(material)
    colors=material.node_tree.nodes.new("ShaderNodeVertexColor")
    colors.layer_name=paint.name
    shader=material.node_tree.nodes.get("Principled BSDF")
    material.node_tree.links.new(colors.outputs["Color"],shader.inputs["Base Color"])
    material.node_tree.links.new(colors.outputs["Alpha"],shader.inputs["Alpha"])
    print("Glove AO min/mean/max",float(occ.min()),float(occ.mean()),float(occ.max()))
    art.select(obj)
    bpy.ops.export_scene.gltf(filepath=str(art.WORK/"glove.glb"),export_format="GLB",
                              use_selection=True,export_yup=True,export_vertex_color="NAME",
                              export_vertex_color_name=paint.name,export_all_vertex_colors=False)


if __name__=="__main__":
    build()
