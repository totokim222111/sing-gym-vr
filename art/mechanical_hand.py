"""GLOVE-2. Author one left hand in fitted model mm (+Y dorsum, -Z strike)."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

work = Path(sys.argv[sys.argv.index('--') + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
verts, faces, colors = [], [], []
# RGB bits select a coating. Alpha is local light access, independent of the finish.
HULL, ARMOR, STEEL, RUBBER, ANODISED, LIGHT, CUFF_LINER = range(7)


def rings(rows, role, ao=1, closed=True):
    """Rows run along the sweep; each cross section winds toward its successor."""
    start = len(verts)
    count = len(rows[0])
    for row in rows:
        for x, y, z in row:
            verts.append((x / 1000, -z / 1000, y / 1000))
            colors.append((role & 1, (role >> 1) & 1, (role >> 2) & 1, ao))
    for i in range(len(rows) - 1):
        for j in range(count):
            a = start + i * count + j
            b = start + i * count + (j + 1) % count
            faces.append((a, b, b + count, a + count))
    if closed:
        faces.append(tuple(start + j for j in reversed(range(count))))
        end = start + (len(rows) - 1) * count
        faces.append(tuple(end + j for j in range(count)))


def oval(n, exponent=1):
    def curve(v):
        return math.copysign(abs(v) ** exponent, v)
    return [(curve(math.cos(i*math.tau/n)), curve(math.sin(i*math.tau/n))) for i in range(n)]


# Radiused corners separated by broad machined flats.
link_section = [(1,.75),(-1,.75),(-1,-.75),(1,-.75)]
chamfer = [(1,.56),(.71,1),(-.71,1),(-1,.56),(-1,-.56),(-.71,-1),(.71,-1),(1,-.56)]


def sweep(path, section, role, ao=1, across=(1,0,0)):
    rows = []
    for i, (x,y,z,w,h) in enumerate(path):
        prev = Vector(path[max(0,i-1)][:3])
        nxt = Vector(path[min(len(path)-1,i+1)][:3])
        axis = (nxt-prev).normalized()
        u = Vector(across)
        u = (u-axis*u.dot(axis)).normalized()
        v = axis.cross(u)
        rows.append([Vector((x,y,z))+u*(w*a)+v*(h*b) for a,b in section])
    rings(rows,role,ao)


def axial(a,b,profile,section,role,ao=1):
    a,b = Vector(a),Vector(b)
    guide = (0,1,0) if abs((b-a).normalized().x) > .85 else (1,0,0)
    path = [(*a.lerp(b,t),w,h) for t,w,h in profile]
    sweep(path,section,role,ao,guide)


def rod(a,b,r,role,n=8,ao=1):
    axial(a,b,[(0,r,r),(1,r,r)],oval(n),role,ao)


def shell(a,b,w,h,role,taper=.86):
    axial(a,b,[(.09,w*.73,h*.74),(.18,w,h),(.73,w*taper,h),(.91,w*taper*.76,h*.65)],chamfer,role)


def plate(outline, y, thickness, role, inset=.91, ao=1):
    # y(x,z) conforms to the supporting shell. Clockwise in XZ faces +Y.
    if sum(a*d-c*b for (a,b),(c,d) in zip(outline,outline[1:]+outline[:1])) > 0:
        outline = outline[::-1]
    cx = sum(x for x,z in outline)/len(outline)
    cz = sum(z for x,z in outline)/len(outline)
    rows = []
    for scale,lift in [(1,0),(1,thickness*.46),(inset,thickness)]:
        row = []
        for x,z in outline:
            x,z = cx+(x-cx)*scale,cz+(z-cz)*scale
            row.append((x,y(x,z)+lift,z))
        rows.append(row)
    rings(rows,role,ao)
    del faces[-2]  # underside sits against the saddle


def pin_x(x,y,z,r,width):
    rod((x-width,y,z),(x+width,y,z),r,STEEL,8,.86)
    for side in [-1,1]:
        # A flat hex inlay reads as a broached socket at normal viewing distance.
        end = x+side*(width+.12)
        ring = [(end,y+r*.46*a,z+side*r*.46*b) for a,b in oval(6)]
        rings([ring],RUBBER,.56,closed=False)
        faces.append(tuple(range(len(verts)-6,len(verts))))


# Heel narrows at the joint; the palm ends behind the folded digits.
sweep([(0,1,-32,34,18),(-2,1,-22,41,23),(-2,1,1,41,24),
       (0,0,28,32,21),(0,0,47,24,18)],chamfer,HULL,.82)

# Three discrete armor shells above a dark linkage in each digit.
for x,w,z,y in [(-38,9,-32,10),(-16,10,-38,13),(7,10.4,-40,15),(30,9.9,-38,14)]:
    j0=(x,y,z)
    j1=(x,-15,z-1)
    j2=(x,-32,z+14)
    tip=(x*.94,-25,z+33)
    sweep([(*p,w*.55,5.3) for p in [j0,j1,j2,tip]],link_section,RUBBER,.58)
    shell(j0,j1,w,8.5,ARMOR,1)
    shell(j1,j2,w*.95,7.3,HULL)
    shell(j2,tip,w*.88,6.7,ARMOR)
    for p,r,width in [(j0,5.8,w*.94),(j1,4.4,w*.91),(j2,3.8,w*.84)]:
        pin_x(*p,r,width)
    # Each raised impact shoe crosses the crown of a common guard.
    sweep([(x,y+12,z+15,w*.78,3.7),(x,y+14,z+7,w,5.2),
           (x,y+7,z-1,w,5.3),(x,y-1,z-5,w*.80,3.4)],chamfer,STEEL,.96)
    # Crown inset rolls over the leading face of each brushed strike shoe.
    sweep([(x,y+17,z+9,w*.45,1),(x,y+17.9,z+5,w*.60,1.1),
           (x,y+10,z-3.2,w*.56,1.3),(x,y+4,z-5.2,w*.39,1.0)],link_section,ANODISED,.91)
# A contoured bridge behind all four shoes, and its inset anodised brow.
guard=[(-48,20,-20,6,6),(-36,24,-23,8,8),(-16,28,-29,8,8),
       (7,30,-30,8,8),(30,28,-28,8,7),(41,25,-24,6,5)]
sweep(guard,chamfer,HULL,across=(0,1,0))
sweep([(x,y+h*.86,z+2,1.25,w*.50) for x,y,z,w,h in guard],chamfer,ANODISED,across=(0,1,0))
sweep([(x,y+h*.89+1,z+2.6,.65,.95) for x,y,z,w,h in guard],chamfer,LIGHT,across=(0,1,0))

# Cambered side casings tie the guard into the dorsal saddle and wrist bearing.
for side in [-1,1]:
    sweep([(side*39,7,-18,4,8),(side*40,6,-12,5,12),
           (side*39,5,2,4.3,12),(side*30,5,24,3.6,9),
           (side*27,6,31,2.8,5)],chamfer,ARMOR,across=(1,0,0))
    sweep([(side*44,7,-13,1.7,3.2),(side*44,6,-3,2.0,3.2),
           (side*35,6,18,1.4,2.2)],link_section,LIGHT)
# Opposing thumb runs from the radial heel diagonally across two finger shells.
thumb=[(29,-7,18),(40,-16,-1),(35,-29,-21),(8,-34,-33)]
sweep([(*p,6,5) for p in thumb],link_section,RUBBER,.62)
for i,(a,b) in enumerate(zip(thumb,thumb[1:])):
    shell(a,b,[10,10,9][i],[11,9,7.4][i],ARMOR)
pin_x(40,-16,-1,5,7)
pin_x(35,-29,-21,4.5,7)

# Dorsal saddle: a central removable cover nested between swept side pauldrons.
def deck(x,z):
    return 33.8-.13*z-.095*abs(x)
outline=[(-36,-16),(-28,-23),(25,-23),(35,-15),(32,6),(19,30),(10,37),(-13,37),(-29,18)]
plate(outline,lambda x,z:deck(x,z)-8,8,HULL,.98)
cover=[(-21,-18),(21,-18),(26,-10),(20,4),(9,24),(0,29),(-10,24),(-23,3),(-27,-10)]
plate(cover,deck,4.6,ARMOR,.87)
for side in [-1,1]:
    wing=[(side*x,z) for x,z in [(26,-17),(36,-14),(38,-6),(34,8),(19,30),(12,33),(13,23),(24,4),(28,-7)]]
    plate(wing,deck,4.2,HULL)
    # Short bright leading edge fading into a long cut panel line.
    stripe=[(side*x,z) for x,z in [(33,-11),(35,-9),(31,5),(18,24),(21,15),(29,2)]]
    plate(stripe,lambda x,z:deck(x,z)+4,1,LIGHT,.96)
for x,z in [(-17,-12),(17,-12),(-9,16),(9,16)]:
    y=deck(x,z)+4.8
    rod((x,y-.6,z),(x,y+.6,z),2.3,STEEL,8)
    rod((x,y+.6,z),(x,y+.8,z),1.05,RUBBER,6)
# Recessed smoked cell in a raised octagonal bezel, with three luminous divisions.
window=[(-6,-12),(6,-12),(8,-9),(6,3),(2,9),(-2,9),(-6,3),(-8,-9)]
plate(window,lambda x,z:deck(x,z)+4,2.2,STEEL)
plate([(x*.83,z*.87) for x,z in window],lambda x,z:deck(x,z)+6.2,.45,RUBBER,.95)
for z,w in [(-7,4.9),(-2,4.2),(3,2.8)]:
    plate([(-w,z-1.4),(w,z-1.4),(w-.7,z+1.4),(-w+.7,z+1.4)],lambda x,z:deck(x,z)+6.8,.3,LIGHT,.96)

# Paired grip pads and four visible flexor cables between heel and finger returns.
for side in [-1,1]:
    shell((side*14,-18,31),(side*25,-25,0),10,5,RUBBER)
for x in [-28,-10,9,25]:
    sweep([(x*.55,-17,35,1.8,1.8),(x*.85,-25,17,2,2),
           (x,-26,0,2,2),(x,-29,-8,1.6,1.6)],oval(6),STEEL,.75)

# Joint centre is at +55 mm, with the proximal sleeve ending at +155 mm.
def collar(profile,role,ao=1,n=16):
    sweep([(0,0,z,w,h) for z,w,h in profile],oval(n,.88),role,ao)
collar([(40,24,18),(46,28,21),(65,27,21),(72,29,23)],RUBBER,.66)
folds=[]
for z in [46,52,58,64]:
    folds.extend([(z-2,25.5,19),(z,28,22),(z+1.3,27.8,21.8)])
collar(folds,HULL,.83,12)
for s in [-1,1]:
    rod((s*30,7,34),(s*30,7,63),2.9,STEEL)
    rod((s*30,7,57),(s*29,8,77),4.4,HULL,10)
    pin_x(s*30,7,36,3.8,2.6)

# An inset dark pressure sleeve fills the rear opening and the actual side vents.
collar([(66,24,19),(74,28,23),(142,32,26),(148,32,26)],CUFF_LINER,.52)
def cuff_point(theta,z,offset=0):
    t=(z-68)/87
    return Vector(((30+9*t+offset)*math.cos(theta),
                   (25+7*t+offset)*math.sin(theta),z))
def panel(a,b,z0,z1,role,offset=0,slant=0):
    # A bevelled annular sector. Its inner skin is visible down each cut slot.
    rows=[]
    count=max(2,math.ceil(abs(b-a)/19))
    for i in range(count+1):
        f=i/count
        theta=math.radians(a+(b-a)*f)
        cut=2 if i in (0,count) else 0
        low,high=z0+slant*f+cut,z1+slant*f-cut
        rows.append([cuff_point(theta,z,offset+d) for z,d in
                     [(high,-2),(high-1.6,1.5),(low+1.6,1.5),(low,-2)]])
    rings(rows,role)
# Main dorsal and underside shells; side rails are split by four oblique vents.
panel(35,145,69,151,ARMOR)
panel(218,322,71,150,HULL)
for a,b in [(-37,34),(146,217)]:
    for lo,hi in [(72,86),(89,99),(102,112),(115,125),(128,149)]:
        panel(a,b,lo,hi,HULL,slant=3)
# Closed pressure bulkhead. The outer chamfer catches the probe and a recessed
# service cap sits between the dim annular indicator and the soft wrist seal.
def turned(profile,role,ao=1,n=20,cap=False):
    rows=[[(x*w,y*h,z) for x,y in oval(n,.92)] for z,w,h in profile]
    rings(rows,role,ao,closed=False)
    if cap:
        faces.append(tuple(range(len(verts)-n,len(verts))))

turned([(146,38.3,31.8),(147.2,38.8,32.2),(148.3,38.8,32.2)],LIGHT,.70)
turned([(148,38,31),(150,40,33),(153,40,33),(155,37,30),(155,34,27)],STEEL,.86)
turned([(155,34,27),(153,32,25),(153,23,17.5)],ARMOR,.94)
turned([(153,23,17.5),(153.4,22,16.6),(153.4,20,15)],LIGHT,.55)
turned([(153.4,20,15),(152.8,19,14),(154,16,11.5)],HULL,.95,cap=True)
turned([(154,14,10.5),(157,13,9.5),(161,11,8),(166,9,6)],7,.86,cap=True)
# Slender, fork-ended dorsal spine, flanked by panel grooves; one light guide.
def cuff_top(x,z):
    return cuff_point(math.pi/2,z,1.5).y-.011*x*x
plate([(-12,73),(9,73),(12,79),(9,123),(3,144),(-5,144),(-10,129)],cuff_top,2.8,HULL)
plate([(-6,77),(4,77),(6,81),(3,118),(-2,137),(-5,126)],lambda x,z:cuff_top(x,z)+2.8,1.1,ANODISED)
plate([(-3.8,82),(-1.2,82),(-1.4,117),(-3.8,130)],lambda x,z:cuff_top(x,z)+4,.55,LIGHT)
# External service loop on the ulnar side with two metallic ferrules.
loop=[(-29,-8,78),(-34,-10,83),(-40,-7,96),(-42,-6,110),(-39,-7,122),(-35,-9,128)]
sweep([(*p,2.3,2.3) for p in loop],oval(7),RUBBER,across=(0,1,0))
for a,b in [(loop[0],loop[1]),(loop[-1],loop[-2])]:
    rod(a,b,3.4,STEEL,8)

# Pin only the fist envelope to the existing fitted mesh, preserving the 100 mm
# wrist-to-elbow distance and the alignment of the wrist/cuff assembly.
def fit_envelope(points):
    front=[v for v in points if -v[1] < .045]
    xmin,xmax=min(v[0] for v in front),max(v[0] for v in front)
    ymin,ymax=min(v[2] for v in front),max(v[2] for v in front)
    zmin=min(-v[1] for v in front)
    for i,(x,y,z) in enumerate(points):
        depth=-y
        blend=min(1,max(0,(.045-depth)/.015))
        points[i]=(x+blend*((x-xmin)*.1/(xmax-xmin)-.05-x),
                  -(depth+max(0,(.045-depth)/(.045-zmin))*(-.05-zmin)),
                  z+blend*((z-ymin)*.085/(ymax-ymin)-.0425-z))

fit_envelope(verts)

mesh=bpy.data.meshes.new('Mechanical left fist and cuff')
mesh.from_pydata(verts,[],faces)
mesh.update()
# Blend the turned parts and bevels while retaining the deliberate panel breaks.
# Area weighting keeps the broad machined lands optically flat.
for face in mesh.polygons:
    face.use_smooth=True
mesh.set_sharp_from_angle(angle=math.radians(52))
attr=mesh.color_attributes.new(name='Coating',type='FLOAT_COLOR',domain='POINT')
for cell,value in zip(attr.data,colors):
    cell.color=value
mesh.color_attributes.active_color=attr
obj=bpy.data.objects.new(mesh.name,mesh)
bpy.context.collection.objects.link(obj)
modifier=obj.modifiers.new('Machined bevel normals','WEIGHTED_NORMAL')
modifier.keep_sharp=True
modifier.weight=28
mat=bpy.data.materials.new('Machined coatings')
mat.use_nodes=True
node=mat.node_tree.nodes.new('ShaderNodeVertexColor')
node.layer_name=attr.name
bsdf=mat.node_tree.nodes.get('Principled BSDF')
for channel,socket in [('Color','Base Color'),('Alpha','Alpha')]:
    mat.node_tree.links.new(node.outputs[channel],bsdf.inputs[socket])
mesh.materials.append(mat)
mesh.calc_loop_triangles()
print(f'GLOVE-2: {len(mesh.loop_triangles)} triangles')
def export(name):
    bpy.ops.export_scene.gltf(filepath=str(work/(name+'.glb')),export_format='GLB',
                              export_yup=True,export_apply=True,export_vertex_color='NAME',
                              export_vertex_color_name=attr.name,export_animations=False,export_texcoords=False)

export('mechanical-hand')
