"""Build GLBs and render registered silhouettes from the projected meshes."""

import json

import bpy
import numpy as np
from mathutils import Matrix, Vector


def load_mesh(api, name, image=None, alpha=False, hand=False):
    data=np.load(api.WORK/f"{name}.npz")
    obj=api.mesh(name,data["vertices"],data["faces"])
    if "normals" in data:
        obj.data.normals_split_custom_set_from_vertices([api.xyz(n) for n in data["normals"]])
    if image is not None:
        material=api.pigment(name,"ffffff",.58)
        obj.data.materials.append(material)
        uv=obj.data.uv_layers.new(name="UVMap")
        for loop in obj.data.loops:
            u,v=data["uv"][loop.vertex_index]
            uv.data[loop.index].uv=(u,1-v)
        nodes=material.node_tree.nodes
        links=material.node_tree.links
        texture=nodes.new("ShaderNodeTexImage")
        texture.image=bpy.data.images.load(str(api.WORK/image),check_existing=True)
        shader=nodes.get("Principled BSDF")
        links.new(texture.outputs["Color"],shader.inputs["Base Color"])
        if alpha:
            links.new(texture.outputs["Alpha"],shader.inputs["Alpha"])
        if hand:
            # The glove maps are delivered as sRGB WebP beside the GLB.
            # The exporter retains the UVs through this material binding.
            links.remove(shader.inputs["Base Color"].links[0])
            texcoord=nodes.new("ShaderNodeTexCoord")
            links.new(texcoord.outputs["UV"],texture.inputs["Vector"])
        return obj,texture
    return obj


def unlit(obj, texture, *, alpha=False, pad=False):
    nodes=obj.active_material.node_tree.nodes
    links=obj.active_material.node_tree.links
    emission=nodes.new("ShaderNodeEmission")
    links.new(texture.outputs["Color"],emission.inputs["Color"])
    output=nodes.get("Material Output")
    if alpha:
        mix=nodes.new("ShaderNodeMixShader")
        clear=nodes.new("ShaderNodeBsdfTransparent")
        links.new(texture.outputs["Alpha"],mix.inputs[0])
        links.new(clear.outputs[0],mix.inputs[1])
        links.new(emission.outputs[0],mix.inputs[2])
        links.new(mix.outputs[0],output.inputs["Surface"])
    else:
        links.new(emission.outputs[0],output.inputs["Surface"])
    if pad:
        vector=nodes.new("ShaderNodeVectorMath")
        vector.operation="MULTIPLY"
        vector.inputs[1].default_value=(.5,1,1)
        texcoords=nodes.new("ShaderNodeTexCoord")
        links.new(texcoords.outputs["UV"],vector.inputs[0])
        links.new(vector.outputs[0],texture.inputs["Vector"])


def review_background(api):
    scene=bpy.context.scene
    bg=scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value=api.rgb("dfe4e8")
    bg.inputs[1].default_value=1


def exports(api, *, scene_only=False):
    if not scene_only:
        api.reset()
        mint,tex=load_mesh(api,"glove","glove-base.png",hand=True)
        api.export(mint,"glove")
        coral,other=load_mesh(api,"glove","glove-coral.png",hand=True)
        for obj,texture,side in [(mint,tex,-1),(coral,other,1)]:
            unlit(obj,texture)
            obj.location=api.xyz((side*.224,0,0))
            obj.rotation_euler.z=side*.47
            obj.rotation_euler.x=-.22
            obj.scale.x=-side
        review_background(api)
        api.preview("glove",mint,(0,.65,.99),(0,.030,-.035),48,lighting=False)

    api.reset()
    pad,tex=load_mesh(api,"pad","pad-base.png")
    api.export(pad,"pad")
    unlit(pad,tex,pad=True)
    lens_mat=api.pigment("Layered green glass","169671",.23)
    lens=api.lathe("Recessed target glass",[(.075,.112),(.083,.112)],48,
                    lambda section,a,_:(section[1]*np.cos(a),section[1]*np.sin(a),section[0]),lens_mat)
    bezel=api.pigment("Recessed collar","126753",.38)
    api.lathe("Reference collar",[(.079,.1116),(.103,.116),(.113,.120),(.113,.1265),(.108,.130)],36,
              lambda section,a,_:(section[1]*np.cos(a),section[1]*np.sin(a),section[0]),bezel,False)
    bezel_nodes=bezel.node_tree.nodes
    bezel_emit=bezel_nodes.new("ShaderNodeEmission")
    bezel_emit.inputs[0].default_value=api.rgb("146651")
    bezel.node_tree.links.new(bezel_emit.outputs[0],bezel_nodes.get("Material Output").inputs[0])
    nodes=lens_mat.node_tree.nodes
    links=lens_mat.node_tree.links
    uv=nodes.new("ShaderNodeTexCoord")
    distance=nodes.new("ShaderNodeVectorMath");distance.operation="DISTANCE"
    distance.inputs[1].default_value=(.51,.48,.5)
    links.new(uv.outputs["Generated"],distance.inputs[0])
    ramp=nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color=api.rgb("23bd8c")
    ramp.color_ramp.elements[1].position=.69
    ramp.color_ramp.elements[1].color=api.rgb("06433d")
    links.new(distance.outputs["Value"],ramp.inputs[0])
    emit=nodes.new("ShaderNodeEmission")
    links.new(ramp.outputs[0],emit.inputs[0])
    links.new(emit.outputs[0],nodes.get("Material Output").inputs[0])
    cream=api.pigment("Directional chevron","fff4c9")
    cheese=cream.node_tree.nodes.new("ShaderNodeEmission")
    cheese.inputs[0].default_value=api.rgb("fff4c9")
    cream.node_tree.links.new(cheese.outputs[0],cream.node_tree.nodes.get("Material Output").inputs[0])
    shape=[(-.067,-.028),(0,.040),(.067,-.028),(.067,-.063),(0,.000),(-.067,-.063)]
    api.mesh("Chevron",[(x,y,.084) for x,y in shape],[(5,4,1,0),(4,3,2,1)],cream)
    review_background(api)
    api.preview("pad",pad,(.39,.21,.82),(0,0,0),55,lighting=False)

    for name in ("lake-near","lake-isles"):
        api.reset()
        obj,_=load_mesh(api,name,name+"-base.png",alpha=True)
        api.export(obj,name)
    api.reset()
    near,nt=load_mesh(api,"lake-review-near","lake-near-base.png",alpha=True)
    island,it=load_mesh(api,"lake-review-island","lake-isles-base.png",alpha=True)
    unlit(near,nt,alpha=True)
    unlit(island,it,alpha=True)
    review_background(api)
    api.preview("lake",near,(1.3,8.6,12.8),(-.34,.64,-2.45),39,lighting=False)


def render_masks(api):
    specs=json.loads((api.WORK/"view-specs.json").read_text(encoding="utf-8"))
    for name, view in specs.items():
        scene=api.reset()
        scene.cycles.samples=4
        scene.cycles.use_denoising=False
        scene.render.film_transparent=True
        scene.render.image_settings.color_mode="RGBA"
        obj=load_mesh(api,f"view-{name}")
        w,h=view["shape"][1],view["shape"][0]
        x0,y0,x1,y1=view["extent"]
        ax,bx=view["horizontal"]
        ay,by=view["vertical"]
        unit_x=(bx-ax)/(x1-x0)
        unit_y=(by-ay)/(y1-y0)
        x=ax+(w*.5-.5-x0)*unit_x
        y=by-(h*.5-.5-y0)*unit_y
        right,up,toward=(Vector(api.xyz(view[a])) for a in ("right","up","toward"))
        actual_right=up.cross(toward)
        data=bpy.data.cameras.new(name)
        camera=bpy.data.objects.new(name,data)
        bpy.context.collection.objects.link(camera)
        camera.location=right*x+up*y+toward*30
        camera.rotation_euler=Matrix((actual_right,up,toward)).transposed().to_euler()
        data.type="ORTHO"
        data.sensor_fit="HORIZONTAL"
        data.ortho_scale=w*unit_x
        aspect=unit_x/unit_y
        scene.render.pixel_aspect_x=max(aspect,1)
        scene.render.pixel_aspect_y=max(1/aspect,1)
        scene.render.resolution_x=w
        scene.render.resolution_y=h
        scene.render.resolution_percentage=100
        scene.camera=camera
        scene.render.filepath=str(api.WORK/f"blender-mask-{name}.png")
        bpy.ops.render.render(write_still=True)
        # The illustrated front/dorsal/thumb directions use mirrored axes.
        view["mirror"]=actual_right.dot(right)<0
    (api.WORK/"view-specs.json").write_text(json.dumps(specs),encoding="utf-8")


def build(api):
    exports(api)
    render_masks(api)
