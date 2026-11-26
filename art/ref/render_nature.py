"""Render the lake nature shortlist with one orthographic studio setup.

Run with Blender in background mode from the repository root.
"""

import json
from pathlib import Path
import tempfile
from zipfile import ZipFile

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
VENDOR = ROOT / "art/vendor/kenney-nature-kit/kenney_nature-kit.zip"
OUTPUT = ROOT / ".local/blender2/nature"
MODELS = [
    ("rock_largeA", "Layered boulder", "rock"),
    ("rock_largeB", "Rounded boulder", "rock"),
    ("rock_largeD", "Split boulder", "rock"),
    ("rock_tallD", "Rock pillar", "rock"),
    ("rock_smallFlatB", "Flat shore stone", "rock"),
    ("tree_pineRoundD", "Rounded pine", "pine"),
    ("tree_pineTallA_detailed", "Tall pine", "pine"),
    ("tree_pineDefaultB", "Layered pine", "pine"),
    ("grass_large", "Tall shoreline grass", "grass"),
    ("grass_leafsLarge", "Broad shoreline grass", "grass"),
    ("lily_small", "Small lily pad", "lily"),
    ("lily_large", "Flowering lily", "lily"),
]

# Sampled panorama colors include dawn FEE4B4, forest 1992AD/74BC6D/
# 94C358, distant stone 4EA7E9/7DC0FE and water 1C9CC1/48ADDA.
# Muted values here let those highlights emerge under the studio lighting.
SWATCHES = {
    "stone": ("2C596E", "709EB3"),
    "moss": ("2A706A", "91B956"),
    "pine": ("11616F", "69A75F"),
    "bark": ("4D5651", "A18B69"),
    "grass": ("23736B", "93BA5E"),
    "lily": ("1A7B80", "82B55B"),
    "vein": ("2E8887", "A8C379"),
    "flower": ("BC7D85", "FDE0B8"),
}


def color(hex_code):
    rgb = [int(hex_code[index:index + 2], 16) / 255 for index in (0, 2, 4)]
    return tuple(value / 12.92 if value <= 0.04045 else
                 ((value + 0.055) / 1.055) ** 2.4 for value in rgb) + (1.0,)


def surface(name, low, high, texture=True):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color(low)
    bsdf.inputs["Roughness"].default_value = 0.88
    bsdf.inputs["Specular IOR Level"].default_value = 0.22
    if texture:
        attribute = nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Lake Wash"
        tex_coord = nodes.new("ShaderNodeTexCoord")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 2.9
        noise.inputs["Detail"].default_value = 1.5
        links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
        wash = nodes.new("ShaderNodeMath")
        wash.operation = "MULTIPLY_ADD"
        links.new(noise.outputs["Fac"], wash.inputs[0])
        wash.inputs[1].default_value = 0.25
        links.new(attribute.outputs["Color"], wash.inputs[2])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.14
        ramp.color_ramp.elements[0].color = color(low)
        ramp.color_ramp.elements[1].position = 0.84
        ramp.color_ramp.elements[1].color = color(high)
        ramp.color_ramp.interpolation = "EASE"
        links.new(wash.outputs[0], ramp.inputs["Fac"])
        links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
    return material


def material_group(category, material_name):
    if category == "rock":
        return "moss" if material_name.startswith("grass") else "stone"
    if category == "pine":
        return "bark" if material_name.startswith("wood") else "pine"
    if category == "lily":
        if material_name.startswith("colorRed"):
            return "flower"
        return "vein" if material_name.startswith("leafsDark") else "lily"
    return "grass"


def light(name, kind, target, energy, tint, size):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy
    data.color = color(tint)[:3]
    if kind == "SUN":
        data.angle = size
    else:
        data.shape = "DISK"
        data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = target
    obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_x = 520
    scene.render.resolution_y = 400
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("Blue lake sky")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs[0].default_value = color("B1DBFF")
    background.inputs[1].default_value = 0.5
    light("Apricot dawn", "SUN", (-3.1, -4.7, 3.6), 2.05, "FFE3BE", 0.24)
    light("Lake bounce", "AREA", (3.3, -0.3, 1.0), 110, "8AD9FF", 3.8)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.008))
    bpy.context.object.data.materials.append(surface("Studio surface", "A7B8C4", "", False))
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.75
    scene.camera = camera
    return scene, camera


def render_model(scene, camera, path, category, number, materials):
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path), import_pack_images=False)
    imported = list(set(scene.objects) - before)
    meshes = [obj for obj in imported if obj.type == "MESH"]
    points = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    minimum = Vector(tuple(min(point[axis] for point in points) for axis in range(3)))
    maximum = Vector(tuple(max(point[axis] for point in points) for axis in range(3)))
    size = maximum - minimum
    origin = (minimum + maximum) / 2
    origin.z = minimum.z
    scale = 1.54 / max(size)
    triangles = 0
    for obj in meshes:
        matrix = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = matrix
        obj.scale *= scale
        obj.location = (matrix.translation - origin) * scale
        layer = obj.data.color_attributes.new(name="Lake Wash", type="FLOAT_COLOR", domain="POINT")
        for vertex in obj.data.vertices:
            point = matrix @ vertex.co
            height = (point.z - minimum.z) / max(size.z, 0.001)
            value = min(0.78, 0.10 + 0.47 * height + 0.13 * (1 - (point.x - minimum.x) / max(size.x, 0.001)))
            if category == "lily":
                value = 0.33 + 0.28 * height + 0.13 * (1 - (point.x - minimum.x) / size.x)
            layer.data[vertex.index].color = (value, value, value, 1)
        for index, mat in enumerate(obj.data.materials):
            obj.data.materials[index] = materials[material_group(category, mat.name)]
        obj.data.calc_loop_triangles()
        triangles += len(obj.data.loop_triangles)
    target = Vector((0, 0, size.z * scale * 0.43))
    camera.location = target + Vector((3.1, -5.4, 3.95))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(OUTPUT / f"{number:02d}.png")
    bpy.ops.render.render(write_still=True)
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    return triangles


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    scene, camera = setup_scene()
    materials = {name: surface(name, *tones) for name, tones in SWATCHES.items()}
    index = []
    with ZipFile(VENDOR) as archive, tempfile.TemporaryDirectory(prefix="blender2-nature-") as temporary:
        for number, (model, title, category) in enumerate(MODELS, 1):
            source = f"Models/GLTF format/{model}.glb"
            path = Path(temporary) / f"{model}.glb"
            path.write_bytes(archive.read(source))
            triangles = render_model(scene, camera, path, category, number, materials)
            index.append({"number": number, "title": title, "category": category,
                          "triangles": triangles, "source": source})
    (OUTPUT / "index.json").write_text(json.dumps(index, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
