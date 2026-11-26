"""Original fitted, closed sports glove. Author in grip-aligned metres, export Y-up."""
import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector

work = Path(sys.argv[sys.argv.index('--') + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
verts, faces, paint = [], [], []
BODY, PAD, FABRIC, LIGHT = (1,0,0), (0,1,0), (0,0,1), (0,1,1)

def loft(rings, role, sides=20, exponent=.86):
    """Rounded anatomical sweep. Rings contain centre xyz and the two radii in mm."""
    first = len(verts)
    for row, ring in enumerate(rings):
        center = Vector(ring[:3])
        tangent = (Vector(rings[min(row+1,len(rings)-1)][:3]) -
                   Vector(rings[max(0,row-1)][:3])).normalized()
        across = Vector((1,0,0))
        across = (across-tangent*across.dot(tangent)).normalized()
        radial = tangent.cross(across)
        for i in range(sides):
            angle = 2*math.pi*i/sides
            def curve(v): return math.copysign(abs(v)**exponent,v)
            p = center+across*ring[3]*curve(math.cos(angle))+radial*ring[4]*curve(math.sin(angle))
            verts.append((p.x*.001,-p.z*.001,p.y*.001))
            paint.append((*role,.80+.20*(.5+.5*radial.y*math.sin(angle))))
            if row:
                a = first+(row-1)*sides+i
                b = first+(row-1)*sides+(i+1)%sides
                faces.append((a,b,b+sides,a+sides))
    faces.append(tuple(first+i for i in reversed(range(sides))))
    faces.append(tuple(first+(len(rings)-1)*sides+i for i in range(sides)))

# The heel and metacarpals are one closed volume. The fingertips return into
# this palm rather than terminating on the edge of a controller-sized recess.
loft([(0,0,44,24,18),(0,0,34,28,21),(0,0,23,32,26),(-1,1,10,36,29),
      (-2,2,-4,39,30),(-3,4,-19,39,27),(-4,4,-29,33,22),(-3,1,-35,24,14)],BODY,28,.79)
# Radial thenar pad blends the base of the thumb into the heel.
loft([(17,-12,29,8,6),(22,-17,18,12,10),(24,-18,5,13,11),
      (26,-14,-10,11,10),(27,-10,-19,6,5)],BODY,18)
for x,w,front,lift in [(-31,9.2,-35,-3),(-12,10.1,-42,0),(8,10.5,-45,2),(28,9.7,-43,1)]:
    # Proximal phalanx turns down at the knuckle, the middle phalanx folds
    # back across the palm and the distal segment tucks into its soft pad.
    loft([(x,15+lift,-18,w*.87,7),(x,17+lift,front+10,w,9),
          (x,11+lift,front,w,9),(x,0+lift,front-1,w,8.8),
          (x,-14+lift,front+1,w,8.5),(x,-23+lift,front+7,w,8.4),
          (x,-28+lift,front+19,w*.96,8),(x,-28+lift,front+30,w*.87,7.1),
          (x*.94,-22+lift,front+37,w*.74,6),(x*.91,-16+lift,front+37,w*.42,4)],BODY,18)
    # Thin separate knuckle protectors stop at the flexion crease.
    loft([(x,25+lift,-17,w*.53,1.7),(x,26+lift,front+13,w*.88,4.3),
          (x,24+lift,front+6,w*.93,4.5),(x,18+lift,front+1,w*.77,3.5),
          (x,11+lift,front-2,w*.44,1.6)],PAD,18,.75)
# Thumb rests diagonally on the folded index and middle phalanges.
loft([(24,-3,19,8,10),(32,-8,7,11,13),(35,-15,-8,11,12),
      (31,-23,-23,10.5,10.6),(23,-27,-31,10.2,9.5),(14,-28,-35,9.1,8.3),
      (6,-25,-35,7.2,6.7),(2,-22,-33,3,3.6)],BODY,22)
# Gusset and wrist wrap; small discontinuities in the strap give the buckle a silhouette.
loft([(0,0,54,23,17),(0,0,52,28,21),(0,0,33,28,21),(0,0,30,26,18)],FABRIC,28,.72)
loft([(0,0,49,27.8,20.7),(0,0,47.8,28.7,21.6),(0,0,37,29.2,22.1),(0,0,35,28.2,21.1)],PAD,28,.70)
loft([(0,0,38.8,29.1,22),(0,0,38.2,29.5,22.5),(0,0,36.9,29.5,22.5),(0,0,36.4,29,22)],LIGHT,28,.70)
# Back-of-hand reinforcement and two fine welded raised seams.
for x, lean in [(-19,6),(15,-4)]:
    loft([(x+lean,24,28,1,1),(x+lean,28,15,2.3,1.8),(x,32,-4,2.2,1.2),(x,30,-16,1,1)],FABRIC,12)

# Normalize the authored dimensions while pinning the leading knuckles to grip forward 50 mm.
mins = [min(v[i] for v in verts) for i in range(3)]
maxs = [max(v[i] for v in verts) for i in range(3)]
dims = (.090,.105,.085)
verts = [tuple((v[i]-mins[i])/(maxs[i]-mins[i])*dims[i] + (-.045,-.055,-.0425)[i] for i in range(3)) for v in verts]
mesh=bpy.data.meshes.new('Fitted left sport glove')
mesh.from_pydata(verts,[],faces)
mesh.update()
for poly in mesh.polygons: poly.use_smooth=True
attr=mesh.color_attributes.new(name='Coating',type='FLOAT_COLOR',domain='POINT')
for cell,col in zip(attr.data,paint): cell.color=col
mesh.color_attributes.active_color=attr
obj=bpy.data.objects.new('Fitted sport glove',mesh)
bpy.context.collection.objects.link(obj)
mat=bpy.data.materials.new('Leather, pads, woven strap and piping')
mat.use_nodes=True
color=mat.node_tree.nodes.new('ShaderNodeVertexColor')
color.layer_name=attr.name
mat.node_tree.links.new(color.outputs['Color'],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
mat.node_tree.links.new(color.outputs['Alpha'],mat.node_tree.nodes.get('Principled BSDF').inputs['Alpha'])
mesh.materials.append(mat)
bpy.ops.export_scene.gltf(filepath=str(work/'glove.glb'), export_format='GLB', export_yup=True,
                         export_vertex_color='NAME',export_vertex_color_name=attr.name,export_all_vertex_colors=False,export_animations=False,export_texcoords=False)

