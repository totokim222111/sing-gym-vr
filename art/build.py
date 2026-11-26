"""Original models in game coordinates. Blender's +Z is the game's +Y."""
from pathlib import Path
import math
import random
import sys
import bpy
import numpy as np
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:]
WORK, SHOTS = map(Path, ARGS[:2])
TAU = math.tau
SUN = (-.41682, .16505, -.89388)


def xyz(v):
    return (v[0], -v[2], v[1])


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 18
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.view_settings.view_transform = 'Standard'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 10
    scene.world = bpy.data.worlds.new('Blue air')
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (.57, .72, .96, 1)
    bg.inputs['Strength'].default_value = .56
    scene.render.bake.margin = 6
    scene.render.image_settings.file_format = 'PNG'
    return scene


def rgb(hex_color):
    srgb = [int(hex_color[i:i+2], 16)/255 for i in (0, 2, 4)]
    return tuple(x/12.92 if x < .04045 else ((x+.055)/1.055)**2.4 for x in srgb)+(1,)


def pigment(name, color, roughness=.8):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = rgb(color)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Specular IOR Level'].default_value = .15
    return mat


def mesh(name, verts, faces, mat=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata([xyz(v) for v in verts], [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    if mat:
        data.materials.append(mat)
    for poly in data.polygons:
        poly.use_smooth = True
    return obj


def select(active, others=()):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in (*others, active):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = active


def join(parts, name):
    select(parts[0], parts[1:])
    bpy.ops.object.join()
    obj = parts[0]
    obj.name = name
    return obj


def lathe(name, sections, sides, point, mat=None, cap=True):
    # Sections progress along the positive local axis. UV seams wrap the rings.
    verts = [point(profile, TAU*k/sides, j) for j, profile in enumerate(sections) for k in range(sides)]
    faces, uv = [], []
    for j in range(len(sections)-1):
        for k in range(sides):
            a, b = j*sides+k, j*sides+(k+1)%sides
            faces.append((a, b, b+sides, a+sides))
            uv.append([(k/sides, j/(len(sections)-1)), ((k+1)/sides,j/(len(sections)-1)),
                       ((k+1)/sides,(j+1)/(len(sections)-1)),(k/sides,(j+1)/(len(sections)-1))])
    if cap:
        end = len(verts)-sides
        faces += [tuple(reversed(range(sides))), tuple(range(end,end+sides))]
        for j in range(2):
            uv.append([(.5+.5*math.cos(TAU*k/sides),.5+.5*math.sin(TAU*k/sides)) for k in (reversed(range(sides)) if j==0 else range(sides))])
    obj = mesh(name, verts, faces, mat)
    layer = obj.data.uv_layers.new(name='UVMap')
    for poly, values in zip(obj.data.polygons, uv):
        for li, value in zip(poly.loop_indices, values):
            layer.data[li].uv = value
    return obj


def glove_point(section, angle, _):
    z, width, height, cx, cy, exponent = section
    def arc(n):
        return math.copysign(abs(n)**exponent,n)
    return cx+width*arc(math.cos(angle)), cy+height*arc(math.sin(angle)), z


def color_attribute(obj, colors):
    attr = obj.data.color_attributes.new(name='Paint', type='FLOAT_COLOR', domain='POINT')
    for data, rgba in zip(attr.data, colors):
        data.color = rgba
    obj.data.color_attributes.active_color = attr


def export(obj, name):
    select(obj)
    bpy.ops.export_scene.gltf(filepath=str(WORK/(name+'.glb')), export_format='GLB',
                              use_selection=True, export_attributes=True, export_yup=True,
                              export_vertex_color='ACTIVE')


def aim(obj, target):
    obj.rotation_euler = (Vector(xyz(target))-obj.location).to_track_quat('-Z','Y').to_euler()


def key_light(solar=SUN, power=2.65, angle=.18):
    data=bpy.data.lights.new('Apricot sun', 'SUN')
    data.energy=power
    data.color=(1,.77,.48)
    data.angle=angle
    light=bpy.data.objects.new(data.name,data)
    bpy.context.collection.objects.link(light)
    light.location=xyz(tuple(v*12 for v in solar))
    aim(light,(0,0,0))


def bounce(y, color='62a2c2', size=120):
    return mesh('Indirect water bounce',[(-size,y,-size),(size,y,-size),(size,y,size),(-size,y,size)],
                [(3,2,1,0)],pigment('Water reflection',color))


def softbox(location, target, energy, size, color):
    data=bpy.data.lights.new('Studio fill','AREA')
    data.energy=energy
    data.size=size
    data.color=color
    obj=bpy.data.objects.new(data.name,data)
    bpy.context.collection.objects.link(obj)
    obj.location=xyz(location)
    aim(obj,target)


def pack_uv(obj):
    select(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=.008)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake_image(obj, name, size, mode, high=None):
    image = bpy.data.images.new(name, width=size, height=size, alpha=False, float_buffer=True)
    if mode in ('NORMAL','AO'):
        image.colorspace_settings.name = 'Non-Color'
    for material in obj.data.materials:
        target = material.node_tree.nodes.new('ShaderNodeTexImage')
        target.image = image
        material.node_tree.nodes.active = target
    select(obj, [high] if high else [])
    bpy.ops.object.bake(type=mode, use_selected_to_active=bool(high),
                        cage_extrusion=.004 if high else 0, max_ray_distance=.012 if high else 0)
    return image


def tex_save(image, name):
    image.filepath_raw=str(WORK/(name+'.png'))
    image.file_format='PNG'
    image.save()


def baked_material(obj, name, pack=True):
    if pack:
        pack_uv(obj)
    image = bake_image(obj,name,1024,'COMBINED')
    values = np.array(image.pixels[:],dtype=np.float32).reshape((-1,4))
    srgb = np.power(np.maximum(values[:,:3], 0), 1/2.2)
    light = srgb @ np.array([.2126,.7152,.0722])
    # A soft four-step painted value curve. Retain part of the continuous bounce/AO.
    steps = np.zeros_like(light)+.15
    for edge, gain in [(.29,.19),(.47,.22),(.69,.25)]:
        t=np.clip((light-edge+.07)/.14,0.,1.)
        steps+=gain*t*t*(3-2*t)
    target = light*.72 + steps*.28
    srgb *= (target / np.maximum(light,.025))[:,None]
    shadow = np.clip((.56-light)*.40,0.,.12)
    srgb *= np.array([1.27,1.24,1.21])[None,:]
    srgb += shadow[:,None]*np.array([-.12,.02,.21])[None,:]
    if name=='deck':
        y,x=np.mgrid[:1024,:1024]/1023
        radius=np.sqrt((x-.59)**2+(y-.628)**2)/.33
        top=radius.ravel()<1.018
        # Keep the mat within its ivory palette while retaining the baked value relief.
        lit=np.quantile(light[(radius.ravel()<.76)&(light>.14)],.67)
        relief=np.clip(light[top]/lit,.42,1.12)
        relief=(.52+.48*relief)*(1-np.clip((radius.ravel()[top]-.81)/.19,0.,1.)**2*.12)
        srgb[top]=relief[:,None]*np.array([.973,.919,.820])[None,:]
        srgb[~top]*=np.array([1.15,1,.91])[None,:]
    else:
        srgb=np.minimum(srgb*1.16+.018,1.)
    values[:,:3] = np.clip(srgb,0.,1.)**2.2
    image.pixels.foreach_set(values.ravel())
    tex_save(image,name)
    # Export the remapped atlas in baseColor; run.mjs marks it as unlit.
    tex=bpy.data.images.load(str(WORK/(name+'.png')),check_existing=False)
    material=pigment(name,'ffffff')
    nodes=material.node_tree.nodes
    node=nodes.new('ShaderNodeTexImage')
    node.image=tex
    material.node_tree.links.new(node.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
    obj.data.materials.clear()
    obj.data.materials.append(material)
    # Render the baked result without double lighting in the quality stills.
    return material, node


def preview(name,obj,location,target,focal=44,other=(),lighting=True):
    scene = bpy.context.scene
    if lighting:
        key_light((-.53,.65,-.54),2.45,.27)
        softbox((2.2,2.8,.1),target,850 if name not in ('glove','pad') else 4,2.6 if name not in ('glove','pad') else .65,(.52,.75,1))
    camera = bpy.data.cameras.new('3/4 review')
    view = bpy.data.objects.new('3/4 review',camera)
    bpy.context.collection.objects.link(view)
    view.location=xyz(location)
    aim(view,target)
    view.data.lens=focal
    scene.camera=view
    scene.cycles.samples=24
    scene.render.resolution_x=1056
    scene.render.resolution_y=760
    scene.render.resolution_percentage=100
    scene.render.filepath=str(SHOTS/('render-'+name+'.png'))
    bpy.ops.render.render(write_still=True)


def preview_unlit(material,node):
    nodes=material.node_tree.nodes
    emission=nodes.new('ShaderNodeEmission')
    links=material.node_tree.links
    links.new(node.outputs['Color'],emission.inputs['Color'])
    links.new(emission.outputs[0],nodes.get('Material Output').inputs['Surface'])


def glove():
    scene=reset()
    white=pigment('Bake surface','d8dce3')
    # Z points towards the cuff, +Y is the back, +X is the left glove's thumb.
    pad_sections=[
        (-.252,.034,.022,0,.025,1),(-.246,.077,.052,0,.022,.82),
        (-.224,.114,.079,-.005,.022,.73),(-.190,.130,.104,-.004,.022,.72),
        (-.148,.139,.113,-.006,.019,.77),(-.101,.138,.113,-.006,.017,.87),
        (-.044,.127,.093,-.005,.010,.91),(.017,.106,.074,0,.003,.90),
        (.070,.078,.058,0,-.003,.93),
    ]
    thumb_sections=[
        (-.169,.017,.016,.080,-.025,1),(-.155,.032,.029,.102,-.034,.92),
        (-.112,.046,.047,.115,-.040,.90),(-.066,.047,.051,.117,-.039,.91),
        (-.023,.045,.045,.111,-.042,.92),(.015,.025,.027,.094,-.035,1),
    ]
    cuff_sections=[
        (.030,.080,.063,0,-.008,.70),(.043,.101,.076,0,-.008,.64),
        (.068,.103,.079,0,-.008,.61),(.079,.104,.081,0,-.008,.61),
        (.123,.101,.079,0,-.007,.62),(.142,.093,.073,0,-.007,.67),
        (.155,.081,.064,0,-.007,.72),(.165,.062,.049,0,-.006,.82),(.168,.018,.015,0,-.006,1),
    ]
    # 3 atlas strips, plus narrow control zones for the thumb tie and wrist patch.
    parts=[]
    for index,(name,sections,sides) in enumerate([
            ('Folded knuckle cushion',pad_sections,28),('Closed thumb',thumb_sections,22),
            ('Velcro and padded cap',cuff_sections,26)]):
        obj=lathe(name,sections,sides,glove_point,white)
        part_colors=[]
        for vert in obj.data.vertices:
            x,y,z=vert.co[0], vert.co[2], -vert.co[1]
            cream = float(index==2 and .072<z<.126)
            tape = float(index==2 and .029<z<.064)*.84
            crest = max(0.,min(1.,(y+.055)/.18))
            part_colors.append((cream,tape,crest,1))
        color_attribute(obj,part_colors)
        uv=obj.data.uv_layers.active
        for poly in obj.data.polygons:
            for li in poly.loop_indices:
                u,v=uv.data[li].uv
                if len(poly.vertices)>4:
                    offset=.138 if poly.index==len(obj.data.polygons)-1 else 0
                    uv.data[li].uv=(.024+index/3+offset+u*.109,.847+v*.112)
                else:
                    uv.data[li].uv=(.020+index/3+u*.288,.028+v*.755)
        parts.append(obj)
    # The raised thumb tie shares the thumb's color; its stepped contour reads from the side.
    tie=lathe('Thumb retaining strap',[
        (-.102,.031,.026,.088,-.066,.65),(-.089,.033,.028,.090,-.070,.64),
        (-.065,.032,.027,.090,-.070,.64),(-.055,.028,.022,.087,-.067,.71)],14,glove_point,white)
    color_attribute(tie,[(0,.60,.35,1)]*len(tie.data.vertices))
    for poly in tie.data.polygons:
        for li in poly.loop_indices:
            u,v=tie.data.uv_layers.active.data[li].uv
            tie.data.uv_layers.active.data[li].uv=(.342+u*.286,.796+v*.032)
    strap_verts=[]
    for z,width in [(.070,.061),(.076,.078),(.122,.079),(.133,.067)]:
        for k in range(10):
            t=(k/9)*2-1
            strap_verts.append((t*width,.078-.027*t*t+(.006 if .074<z<.13 else 0),z))
    strap_faces=[(j*10+k+1,j*10+k,(j+1)*10+k,(j+1)*10+k+1) for j in range(3) for k in range(9)]
    strap=mesh('Overlap velcro tongue',strap_verts,strap_faces,white)
    uv=strap.data.uv_layers.new()
    for loop in strap.data.loops:
        i=loop.vertex_index
        uv.data[loop.index].uv=(.679+(i%10)/9*.285,.797+(i//10)/3*.029)
    color_attribute(strap,[(.32 if i//10 in (0,3) else .05,.36,.8,1) for i in range(len(strap_verts))])
    obj=join(parts+[tie,strap],'Boxing glove')
    select(obj)
    high=obj.copy()
    high.data=obj.data.copy()
    bpy.context.collection.objects.link(high)
    select(high)
    sub=high.modifiers.new('Soft upholstered folds','SUBSURF')
    sub.levels=2
    bpy.ops.object.modifier_apply(modifier=sub.name)
    for vert in high.data.vertices:
        x,y,z=vert.co
        fold=math.sin(y*245+math.sin(x*105)*1.7)*math.cos(x*41)
        crease=math.exp(-((y-.065)/.050)**2)
        grain=math.sin(x*390+y*430)*math.cos(z*390-y*240)
        vert.co+=vert.normal*(.00125*fold*crease+.00019*grain)
    scene.cycles.samples=8
    normal=bake_image(obj,'glove-normal',512,'NORMAL',high)
    tex_save(normal, 'glove-normal')
    bpy.data.objects.remove(high,do_unlink=True)
    scene.cycles.samples=18
    ao=bake_image(obj,'glove-shade',512,'AO')
    data=np.array(ao.pixels[:],dtype=np.float32).reshape((512,512,4))
    y,x=np.mgrid[:512,:512]/511
    part=np.floor(x*3)
    u=(x-.020-part/3)/.288
    v=(y-.028)/.755
    is_panel=(u>=0)&(u<=1)&(v>=0)&(v<=1)
    seam=np.zeros_like(u)
    stitch=np.zeros_like(u)
    for cv in [.37,.64]:
        rail=v-cv-.012*np.cos(u*TAU)
        seam=np.maximum(seam,np.exp(-(rail/.017)**2))
        stitch=np.maximum(stitch,np.exp(-((rail-.021)/.014)**2)*(np.sin(u*TAU*22)>.19))
    data[:,:,0]=np.clip(data[:,:,0]*.56+.44,.57,1)
    data[:,:,1]=np.where(is_panel,.90-.30*seam-.22*stitch,.91)
    data[:,:,2]=np.where(is_panel,.42+.33*(1-seam),.53)
    ao.pixels.foreach_set(data.ravel())
    tex_save(ao,'glove-shade')
    export(obj,'glove')
    # A colored material preview uses the same role pigment, shade and normal maps.
    mat=pigment('Mint leather','3fd6b0',.37)
    nodes=mat.node_tree.nodes
    links=mat.node_tree.links
    bsdf=nodes.get('Principled BSDF')
    attr=nodes.new('ShaderNodeVertexColor')
    attr.layer_name='Paint'
    sep=nodes.new('ShaderNodeSeparateColor')
    links.new(attr.outputs['Color'],sep.inputs['Color'])
    tint=nodes.new('ShaderNodeMixRGB')
    tint.inputs[1].default_value=rgb('3fd6b0')
    tint.inputs[2].default_value=rgb('fff1d6')
    links.new(sep.outputs['Red'],tint.inputs[0])
    shade=nodes.new('ShaderNodeTexImage');shade.image=ao
    channel=nodes.new('ShaderNodeSeparateColor')
    links.new(shade.outputs[0],channel.inputs['Color'])
    wear=nodes.new('ShaderNodeMixRGB');wear.blend_type='MULTIPLY';wear.inputs[0].default_value=.78
    links.new(tint.outputs[0],wear.inputs[1])
    links.new(channel.outputs['Green'],wear.inputs[2])
    links.new(wear.outputs[0],bsdf.inputs['Base Color'])
    tex=nodes.new('ShaderNodeTexImage')
    tex.image=normal
    normal_node=nodes.new('ShaderNodeNormalMap')
    links.new(tex.outputs['Color'],normal_node.inputs['Color'])
    links.new(normal_node.outputs['Normal'],bsdf.inputs['Normal'])
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    preview('glove',obj,(.43,.41,-.53),(0,0,-.045),55)


def pad():
    reset()
    mat=pigment('Mint coated foam','34d6a7',.32)
    profiles=[(-.141,.069,1),(-.119,.119,.84),(-.070,.160,.78),(.011,.177,.74),
              (.066,.173,.75),(.103,.149,.82),(.112,.129,1)]
    def point(section,a,j):
        z,r,s=section
        return (math.copysign(abs(math.cos(a))**s,math.cos(a))*r,
                math.copysign(abs(math.sin(a))**s,math.sin(a))*r*(1 if j==6 else .95),z)
    obj=lathe('Contoured focus mitt',profiles,16,point,mat,False)
    # Close the back while preserving the open front used by the shared aperture.
    verts=[(v.co.x,v.co.z,-v.co.y) for v in obj.data.vertices]
    faces=[tuple(p.vertices) for p in obj.data.polygons]+[tuple(reversed(range(16)))]
    bpy.data.objects.remove(obj,do_unlink=True)
    obj=mesh('Focus pad',verts,faces,mat)
    color_attribute(obj,[(.70 if i//16 in (0,6) else .95 if i//16 in (1,5) else 1,
                          .52 if i//16==5 else 0,0,1) for i in range(len(verts))])
    export(obj,'pad')
    # Use a recessed stand-in lens only for the offline silhouette review.
    lens_mat=pigment('Lacquered lens','16b591',.22)
    lens=lathe('Lens reference',[(.084,.119,1),(.088,.119,1)],16,point,lens_mat)
    preview('pad',obj,(.53,.38,.61),(0,0,0),57,[lens])


def deck():
    reset()
    top=pigment('Ivory stitched mat','f4e8cc')
    terra=pigment('Sienna rim','be704c')
    wood=pigment('Golden wood laminate','e49a61')
    lower=pigment('Burnt terracotta beneath the rim','774756')
    accent=pigment('Apricot lip','f7b67a')
    sections=[(4.54,-.35),(4.73,-.346),(4.95,-.315),(5.025,-.275),
              (5.09,-.206),(5.10,-.132),(5.088,-.071),(5.045,-.029),(4.99,0),(4.93,0)]
    # The game axis is Y. Reversed angle keeps winding outward.
    def point(section,a,_):
        r,y=section
        return (r*math.cos(a),y,-r*math.sin(a))
    sides=96
    obj=lathe('Floating arena',sections,sides,point,lower)
    for material in [terra,wood,accent,top]:
        obj.data.materials.append(material)
    bands=[0,0,2,1,2,1,3,1,4]
    for p in obj.data.polygons:
        band=p.index//sides
        p.material_index=bands[band] if band<len(bands) else (4 if p.index==len(obj.data.polygons)-1 else 0)
        if p.material_index==4:
            p.use_smooth=False
    uv=obj.data.uv_layers.active
    for polygon in obj.data.polygons:
        for li in polygon.loop_indices:
            if polygon.material_index==4:
                co=obj.data.vertices[obj.data.loops[li].vertex_index].co
                uv.data[li].uv=(.59+.066*co.x,.628+.066*co.y)
            elif polygon.index==len(obj.data.polygons)-2:
                co=obj.data.vertices[obj.data.loops[li].vertex_index].co
                uv.data[li].uv=(.108+.019*co.x,.46+.019*co.y)
            else:
                u,v=uv.data[li].uv
                uv.data[li].uv=(.012+.975*u,.020+.240*v)
    # Ink stays in the atlas. Radial seams and hand-painted wear share the baked mat material.
    nodes=top.node_tree.nodes
    link=top.node_tree.links.new
    coord=nodes.new('ShaderNodeTexCoord')
    flat=nodes.new('ShaderNodeVectorMath'); flat.operation='MULTIPLY'
    flat.inputs[1].default_value=(1,1,0)
    link(coord.outputs['Object'],flat.inputs[0])
    length=nodes.new('ShaderNodeVectorMath');length.operation='LENGTH'
    link(flat.outputs[0],length.inputs[0])
    repeat=nodes.new('ShaderNodeMath');repeat.operation='MULTIPLY'
    repeat.inputs[1].default_value=1/1.07
    link(length.outputs['Value'],repeat.inputs[0])
    rad=nodes.new('ShaderNodeMath');rad.operation='PINGPONG'
    rad.inputs[1].default_value=.5
    link(repeat.outputs[0],rad.inputs[0])
    ramp=nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position=.014
    ramp.color_ramp.elements[0].color=rgb('dbc5a0')
    ramp.color_ramp.elements[1].position=.037
    ramp.color_ramp.elements[1].color=rgb('f5ebd5')
    link(rad.outputs[0],ramp.inputs[0])
    link(ramp.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
    key_light()
    bounce(-.52)
    mat, texture=baked_material(obj,'deck',pack=False)
    export(obj,'deck')
    preview_unlit(mat,texture)
    preview('deck',obj,(8.2,6.6,9.7),(0,0,0),44,lighting=False)


def stone(name, pos, scale, mat, seed, detail=2):
    rng=random.Random(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail+1,radius=1,location=xyz(pos))
    obj=bpy.context.object
    obj.name=name
    obj.data.materials.append(mat)
    # Each hemisphere has a continuous chart. The join is at the broad waist
    # rather than at a radial fan on the light-facing crown of the stone.
    uv=obj.data.uv_layers.active
    for face in obj.data.polygons:
        top=sum(obj.data.vertices[i].co.z for i in face.vertices)>=0
        for li in face.loop_indices:
            x,y,z=obj.data.vertices[obj.data.loops[li].vertex_index].co
            d=abs(x)+abs(y)+abs(z)
            uv.data[li].uv=(.5+x*.48/d+(0 if top else 1.08),.5+y*.48/d)
    for v in obj.data.vertices:
        x,y,z=v.co
        bend=1+.10*math.sin(x*5.9+y*2.3+z*4.5+seed)+.04*math.cos(y*11+z*3)
        top=(z+.1)*.67-.10 if z>-.1 else z
        v.co=(scale[0]*(x*bend+z*.20),scale[2]*(y*bend+z*.12),scale[1]*top)
    obj.rotation_euler.z=rng.uniform(-.40,.4)
    for poly in obj.data.polygons:
        poly.use_smooth=True
    return obj


def branch(name, points, start, end, mat, sides=7):
    verts=[]
    for i,p in enumerate(points):
        tangent=Vector(points[min(i+1,len(points)-1)])-Vector(points[max(i-1,0)])
        v=tangent.normalized().cross(Vector((0,0,1))).normalized()
        w=tangent.normalized().cross(v).normalized()
        r=start+(end-start)*i/(len(points)-1)
        for k in range(sides):
            a=TAU*k/sides
            verts.append(tuple(Vector(p)+r*(math.cos(a)*v+math.sin(a)*w)))
    faces=[]
    for i in range(len(points)-1):
        for j in range(sides):
            a=i*sides+j
            b=i*sides+(j+1)%sides
            faces.append((a,b,b+sides,a+sides))
    faces += [tuple(reversed(range(sides))), tuple(range(len(verts)-sides,len(verts)))]
    obj=mesh(name,verts,faces,mat)
    uv=obj.data.uv_layers.new()
    for p in obj.data.polygons:
        ring=p.index//sides
        k=p.index%sides
        if p.index<len(faces)-2:
            u,v=k/sides,ring/(len(points)-1)
            du,dv=1/sides,1/(len(points)-1)
            texture=[(u,v),(u+du,v),(u+du,v+dv),(u,v+dv)]
        else:
            texture=[(1.24+.14*math.cos(TAU*j/sides),.33+.51*(p.index%2)+.14*math.sin(TAU*j/sides)) for j in range(sides)]
        for li,value in zip(p.loop_indices,texture):
            uv.data[li].uv=value
    return obj


def lily(pos,size,a,mat,petal=None):
    sectors=13
    verts=[pos]
    for j in range(sectors):
        angle=a+.29+(TAU-.58)*j/(sectors-1)
        verts.append((pos[0]+math.cos(angle)*size,pos[1]+.021+.03*math.sin(angle*2),pos[2]+math.sin(angle)*size*.83))
    leaf=mesh('Dished lily leaf',verts,[(0,j+2,j+1) for j in range(sectors-1)],mat)
    uv=leaf.data.uv_layers.new()
    for loop in leaf.data.loops:
        x,_,z=verts[loop.vertex_index]
        uv.data[loop.index].uv=(.5+(x-pos[0])/(2*size),.5+(z-pos[2])/(2*size))
    leaves=[leaf]
    if petal:
        for j in range(5):
            angle=TAU*j/5+a
            leaves.append(stone('Water-lily petal',(pos[0]+math.cos(angle)*.09,pos[1]+.071,pos[2]+math.sin(angle)*.09),(.09,.087,.085),petal,j,0))
    return leaves


def forest_colors():
    swatches=[
        ('Stone violet','4a607f','8c9da9'),('Rose slate','5b6d8a','aba7ae'),('Ochre seam','7d788f','c7ad92'),
        ('Mossy ledges','24696c','72964b'),('Cypress bark','483c53','8f6357'),('Pine lower bough','145267','3b856f'),
        ('Pine canopy','195f64','589755'),('Sunlit pine tips','43785a','95aa55'),
    ]
    palette=[]
    for name,low,high in swatches:
        mat=pigment(name,high)
        nodes=mat.node_tree.nodes
        link=mat.node_tree.links.new
        world=nodes.new('ShaderNodeNewGeometry')
        stretch=nodes.new('ShaderNodeVectorMath');stretch.operation='MULTIPLY'
        stretch.inputs[1].default_value=(.75,.84,2.5) if 'slate' in name or 'violet' in name else (1.1,1.1,1.7)
        link(world.outputs['Position'],stretch.inputs[0])
        noise=nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value=1.2
        noise.inputs['Detail'].default_value=1.
        link(stretch.outputs[0],noise.inputs[0])
        ramp=nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position=.26
        ramp.color_ramp.elements[0].color=rgb(low)
        ramp.color_ramp.elements[1].position=.69
        ramp.color_ramp.elements[1].color=rgb(high)
        link(noise.outputs['Fac'],ramp.inputs[0])
        link(ramp.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
        palette.append(mat)
    return palette


def lake_asset(near):
    reset()
    rock, slate, ochre, moss, bark, dark, pine, tips = forest_colors()
    parts=[]
    rng=random.Random(180 if near else 664)
    name='lake-near' if near else 'lake-isles'
    if near:
        lily_color=pigment('Jade lily','358155')
        flowers=pigment('Pale rose petal','ffd5aa')
        rush=pigment('Golden reed','a68c59')
        grass=pigment('Reed blade','668449')
        groups=[(-4.95,-5.1,1.10), (5.36,-4.47,1.05), (-6.9,-8.82,.72),(6.6,-9.25,.68)]
        for i,(x,z,s) in enumerate(groups):
            for j,(dx,dz,r,mat) in enumerate([(0,0,1,slate),(.8,.34,.61,rock),(-.73,.23,.53,rock),(.12,.42,.4,moss)]):
                parts.append(stone('Shore stone',(x+dx*s,-.53+(.17 if j==0 else 0)*s,z+dz*s),(s*r*1.25,s*r,s*r*.77),mat,i*12+j,1))
            for j in range(5):
                a=rng.uniform(0,TAU)
                lx,lz=x+math.cos(a)*rng.uniform(.9,1.7),z+math.sin(a)*rng.uniform(.8,1.7)
                parts.extend(lily((lx,-.480,lz),rng.uniform(.18,.37),a,lily_color,flowers if j==0 and i<2 else None))
            for j in range(6):
                sx,sz=x+(rng.random()-.5)*.81,z+1.0*s+(rng.random()-.5)*.31
                h=.34+rng.random()*.38
                dx=(rng.random()-.5)*.36
                parts.append(branch('Reed stalk',[(sx,-.5,sz),(sx+dx*.4,-.5+h*.6,sz),(sx+dx,-.5+h,sz-.08)],.025,.012,grass,5))
                parts.append(branch('Cattail',[(sx+dx,-.55+h,sz-.08),(sx+dx*1.16,-.37+h,sz-.09)],.034,.029,rush,6))
        camera=(-1.32,2.8,-2.10)
        target=(-4.95,-.05,-5.15)
    else:
        def tree(x,y,z,s,mirror):
            pts=[(x,y,z),(x+mirror*.28*s,y+1.7*s,z+.13*s),
                 (x-mirror*.31*s,y+3.1*s,z+.26*s),(x-mirror*.58*s,y+4.1*s,z)]
            parts.append(branch('Bending pine trunk',pts,.27*s,.062*s,bark))
            for j,(dx,dy,dz,w) in enumerate([(-1.35,2.45,.21,1.42),(.92,2.84,.37,1.43),(-1.21,3.23,-.25,1.38),(.31,3.57,-.11,1.22),(-.57,4.11,0,1.02)]):
                bx,by,bz=x+dx*mirror*s,y+dy*s,z+dz*s
                parts.append(branch('Pine branch',[pts[1 if j<2 else 2],(bx,by-.26*s,bz)],.109*s,.04*s,bark,6))
                parts.append(stone('Deep pine silhouette',(bx,by,bz),(w*s,.61*s,.89*s),dark if j<2 else pine,j+42,1))
                parts.append(stone('Sunlit brush volume',(bx-.34*s,by+.29*s,bz-.20*s),(.78*w*s,.47*s,.67*s),pine if j==1 else tips,j+5,1))
        for i,(x,z,s) in enumerate([(-12.6,-29,1),(16.25,-34,.83)]):
            for j,(dx,dz,r,mat) in enumerate([(0,0,1,rock),(-2.35,.67,.68,slate),(2.31,.66,.58,ochre),(-.23,-.54,.82,moss)]):
                parts.append(stone('Pine islet',(x+dx*s,-.49+(0.26 if j==3 else 0),z+dz*s),(3.45*s*r,1.22*s*r,1.75*s*r),mat,90+i*7+j,2))
            tree(x-.95*s,.37,z-.22,s,1)
            if i==0:
                tree(x+1.27,.20,z-.44,.72,-1)
        for j,(x,z,h) in enumerate([(-22.5,-31.5,4.8),(-24.3,-33.2,6.7)]):
            parts.append(stone('Water-rounded pillar',(x,-.49+h*.41,z),(1.60,h*.6,1.62),slate,j+44,2))
            parts.append(stone('Moss cap',(x-.02,h*.81-.60,z+.17),(1.16,.70,.97),moss,j+22,1))
        camera=(2,6,-10)
        target=(-12.8,1.6,-29)
    obj=join(parts,name)
    obj.cycles.shadow_terminator_offset=.26
    obj.cycles.shadow_terminator_geometry_offset=.10
    key_light()
    bounce(-.53)
    mat,texture=baked_material(obj,name)
    export(obj,name)
    preview_unlit(mat,texture)
    preview(name,obj,camera,target,42,lighting=False)


if __name__ == '__main__':
    if 'projection' in ARGS[2:] or 'projection-scene' in ARGS[2:]:
        sys.path.insert(0,str(Path(__file__).resolve().parent))
        import project_blender
        deck()
        if 'projection-scene' in ARGS[2:]:
            project_blender.exports(sys.modules[__name__],scene_only=True)
        else:
            project_blender.build(sys.modules[__name__])
    else:
        glove()
        pad()
        deck()
        lake_asset(True)
        lake_asset(False)
