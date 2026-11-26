"""Render the baked glove with a Blender version of its runtime cartoon light."""

import json
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0,str(Path(__file__).resolve().parent))
import build as art
from project_blender import render_masks


TO_BLENDER = Matrix(((1,0,0),(0,0,-1),(0,1,0)))


def coating(layer, tint, view):
    material=art.pigment("Leather color planes",tint,.35)
    nodes=material.node_tree.nodes
    links=material.node_tree.links
    def wire(value,socket):
        if isinstance(value,bpy.types.NodeSocket):
            links.new(value,socket)
        else:
            socket.default_value=value

    def math_node(op,a,b):
        n=nodes.new("ShaderNodeMath");n.operation=op
        wire(a,n.inputs[0]);wire(b,n.inputs[1])
        return n.outputs["Value"]

    def ramp(value,from_low,from_high,to_low,to_high):
        n=nodes.new("ShaderNodeMapRange")
        n.interpolation_type="SMOOTHSTEP"
        for name,arg in zip(("Value","From Min","From Max","To Min","To Max"),
                            (value,from_low,from_high,to_low,to_high)):
            wire(arg,n.inputs[name])
        return n.outputs["Result"]

    def mix(blend,factor,a,b):
        n=nodes.new("ShaderNodeMixRGB");n.blend_type=blend
        for i,arg in enumerate((factor,a,b)):wire(arg,n.inputs[i])
        return n.outputs[0]

    def dot(a,b):
        n=nodes.new("ShaderNodeVectorMath");n.operation="DOT_PRODUCT"
        wire(a,n.inputs[0]);wire(b,n.inputs[1])
        return n.outputs["Value"]

    color=nodes.new("ShaderNodeVertexColor");color.layer_name=layer
    ids=nodes.new("ShaderNodeSeparateColor")
    links.new(color.outputs["Color"],ids.inputs["Color"])
    weight=ids.outputs["Red"]
    leather=math_node("GREATER_THAN",weight,.1)
    ivory=mix("MIX",ids.outputs["Green"],(.945,.966,1.,1.),(.94,.835,.629,1.))
    intensity=math_node("ADD",.69,math_node("MULTIPLY",weight,.31))
    hand=mix("MIX",intensity,(0,0,0,1),art.rgb(tint))
    pigment=mix("MIX",leather,ivory,hand)

    geo=nodes.new("ShaderNodeNewGeometry")
    normal=geo.outputs["Normal"]
    sunlight=Vector(art.xyz((-.43,.68,.59))).normalized()
    key=dot(normal,sunlight)
    cap=math_node("MULTIPLY",math_node("LESS_THAN",weight,.81),leather)
    cap=math_node("MULTIPLY",cap,math_node("LESS_THAN",ids.outputs["Blue"],.5))
    bounce=(view*.70+sunlight*.22+Vector(art.xyz((-.23,.45,0)))).normalized()
    lifted=math_node("MAXIMUM",key,math_node("SUBTRACT",dot(normal,bounce),.30))
    key=math_node("ADD",key,math_node("MULTIPLY",math_node("MULTIPLY",cap,.83),
                                     math_node("SUBTRACT",lifted,key)))
    mid=ramp(key,-.52,-.29,0,1)
    top=ramp(key,.09,.33,0,1)
    steps=math_node("ADD",.58,math_node("ADD",math_node("MULTIPLY",mid,.20),
                                      math_node("MULTIPLY",top,.30)))
    ao=ramp(color.outputs["Alpha"],.26,.99,.70,1.)
    step_occlusion=math_node("MULTIPLY",steps,ao)
    shade=mix("MIX",mid,(.81,.88,1.,1.),(1.04,1.015,.983,1.))
    painted=mix("MULTIPLY",1,pigment,shade)
    painted=mix("MIX",step_occlusion,(0,0,0,1),painted)

    half_dir=(view*.84+sunlight*.38+Vector(art.xyz((-.22,.64,.055)))).normalized()
    specular=dot(normal,half_dir)
    broad=ramp(specular,.948,.981,0,.13)
    point=ramp(specular,.984,.999,0,.61)
    gloss=math_node("MULTIPLY",math_node("ADD",broad,point),
                    math_node("ADD",.12,math_node("MULTIPLY",leather,.74)))
    painted=mix("ADD",gloss,painted,(.96,.973,.997,1.))
    edge=math_node("SUBTRACT",1,math_node("MAXIMUM",dot(normal,view),0))
    rim=ramp(edge,.46,.92,0,.04)
    painted=mix("ADD",rim,painted,art.rgb("d2e9ff"))
    em=nodes.new("ShaderNodeEmission")
    links.new(painted,em.inputs["Color"])
    links.new(em.outputs[0],nodes.get("Material Output").inputs[0])
    return material


def ink_material():
    mat=art.pigment("Ink","19293b")
    nodes=mat.node_tree.nodes
    links=mat.node_tree.links
    geo=nodes.new("ShaderNodeNewGeometry")
    ink=nodes.new("ShaderNodeEmission")
    ink.inputs["Color"].default_value=art.rgb("19293b")
    clear=nodes.new("ShaderNodeBsdfTransparent")
    mix=nodes.new("ShaderNodeMixShader")
    links.new(geo.outputs["Backfacing"],mix.inputs[0])
    links.new(ink.outputs[0],mix.inputs[1])
    links.new(clear.outputs[0],mix.inputs[2])
    links.new(mix.outputs[0],nodes.get("Material Output").inputs[0])
    return mat


def ink_mesh(model, layer):
    mesh=model.data
    attr=mesh.color_attributes[layer]
    faces=[]
    for poly in mesh.polygons:
        corners=poly.loop_indices if attr.domain=="CORNER" else poly.vertices
        if all(attr.data[i].color[2]<.5 for i in corners):
            faces.append(tuple(reversed(poly.vertices)))
    positions=[v.co+v.normal*.004 for v in mesh.vertices]
    data=bpy.data.meshes.new("Outer silhouette")
    data.from_pydata(positions,[],faces)
    data.materials.append(ink_material())
    result=bpy.data.objects.new("Ink outline",data)
    bpy.context.collection.objects.link(result)
    return result


def create_scene():
    scene=art.reset()
    bpy.ops.import_scene.gltf(filepath=str(art.WORK/"glove.glb"))
    model=next(obj for obj in bpy.context.selected_objects if obj.type=="MESH")
    model.data.materials.clear()
    color=model.data.color_attributes.active_color.name
    ink=ink_mesh(model,color)
    ink.matrix_world=model.matrix_world.copy()
    scene.cycles.samples=24
    scene.cycles.transparent_max_bounces=12
    scene.render.film_transparent=True
    scene.render.image_settings.color_mode="RGBA"
    return scene,model,ink,color


def place(obj, basis, offset):
    world=(TO_BLENDER@Matrix(basis)@TO_BLENDER.transposed()).to_4x4()
    world.translation=Vector(art.xyz(offset))
    obj.matrix_world=world@obj.matrix_world


def camera(scene, size, frame):
    data=bpy.data.cameras.new("Review camera")
    camera=bpy.data.objects.new("Review camera",data)
    bpy.context.collection.objects.link(camera)
    scene.camera=camera
    camera.location=art.xyz((0,0,2.5))
    camera.rotation_euler=(Vector((0,0,0))-camera.location).to_track_quat("-Z","Y").to_euler()
    data.type="ORTHO"
    data.sensor_fit="HORIZONTAL"
    data.ortho_scale=frame
    scene.render.resolution_x,scene.render.resolution_y=size
    scene.render.resolution_percentage=100
    return Vector(art.xyz((0,0,1)))


def pov():
    placement=json.loads((art.WORK/"c-pose.json").read_text(encoding="utf-8"))
    scene,left,left_ink,color=create_scene()
    view=camera(scene,placement["size"],placement["metersAcross"])
    right=left.copy()
    right.data=left.data.copy()
    bpy.context.collection.objects.link(right)
    right_ink=left_ink.copy()
    bpy.context.collection.objects.link(right_ink)
    for i,(obj,ink,config) in enumerate(zip((left,right),(left_ink,right_ink),placement["objects"])):
        obj.data.materials.append(coating(color,("3fd6b0","ff7a59")[i],view))
        place(obj,config["rotation"],config["offset"])
        place(ink,config["rotation"],config["offset"])
    scene.render.filepath=str(art.WORK/"c-pov-render.png")
    bpy.ops.render.render(write_still=True)


def closeup():
    scene,obj,ink,color=create_scene()
    view=camera(scene,(1060,900),.495)
    basis=Matrix.Rotation(.44,3,"Z")@Matrix.Rotation(-.63,3,"Y")@Matrix.Rotation(.39,3,"X")
    centre=np.array([0,.020,-.038])
    offset=(-np.asarray(basis)@centre).tolist()
    place(obj,basis,offset)
    place(ink,basis,offset)
    obj.data.materials.append(coating(color,"3fd6b0",view))
    scene.world.node_tree.nodes.get("Background").inputs["Color"].default_value=art.rgb("e7edf1")
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value=1
    scene.render.film_transparent=False
    scene.render.image_settings.color_mode="RGB"
    scene.render.filepath=str(art.SHOTS/"c-render-glove.png")
    bpy.ops.render.render(write_still=True)


if __name__=="__main__":
    pov()
    closeup()
    render_masks(art)
