"""Shared pieces for the sculpted fists. Points are game-space mm (+X thumb side, +Y dorsum, -Z strike)."""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


class Fist:
    """One mesh whose vertex colour holds a three-bit coating role and baked light access."""

    def __init__(self):
        self.points, self.normals, self.roles, self.shade, self.faces = [], [], [], [], []
        self.thin = set()  # Faces of cords and straps, too fine to shade the coarse vertices around them.

    def add(self, points, faces, role, normals=None, shade=1.):
        """Normals are optional. Leave them out to derive them from the finished faces."""
        start = len(self.points)
        for i, p in enumerate(points):
            self.points.append(tuple(map(float, p)))
            self.normals.append(None if normals is None else tuple(map(float, normals[i])))
            self.roles.append(role)
            self.shade.append(shade)
        self.faces.extend(tuple(start + i for i in face) for face in faces)
        return start

    def rows(self, rows, role, loop=True, start_cap=False, end_cap=False, normals=None, shade=1.):
        """Skin consecutive cross sections. Sections wind clockwise when seen along the sweep."""
        n = len(rows[0])
        faces = []
        for i in range(len(rows) - 1):
            for j in range(n if loop else n - 1):
                a, b = i * n + j, i * n + (j + 1) % n
                faces.append((a, b, b + n, a + n))
        if start_cap:
            faces.append(tuple(reversed(range(n))))
        if end_cap:
            faces.append(tuple((len(rows) - 1) * n + j for j in range(n)))
        flat = [p for row in rows for p in row]
        return self.add(flat, faces, role, None if normals is None else [p for row in normals for p in row], shade)

    def face_out(self, first, inside, sign=1):
        """Turn the faces added since `first` away from a point, or from the point `inside` returns."""
        for i in range(first, len(self.faces)):
            q = np.array([self.points[j] for j in self.faces[i]])
            middle = q.mean(0)
            away = middle - np.array(inside(middle) if callable(inside) else inside, float)
            if sum(np.cross(q[k] - q[0], q[k + 1] - q[0]) for k in range(1, len(q) - 1)) @ away * sign < 0:
                self.faces[i] = tuple(reversed(self.faces[i]))

    def occlude(self, reach=55, rays=96, floor=.34, power=1.):
        """Cosine-weighted rays against the whole fist, so overlapping parts darken each other."""
        solid = [face for i, face in enumerate(self.faces) if i not in self.thin]
        tree = BVHTree.FromPolygons([Vector(p) for p in self.points], solid, epsilon=0)
        normals = self.vertex_normals()
        golden = math.pi * (3 - math.sqrt(5))
        lobe = [(math.sqrt((i + .5) / rays), i * golden) for i in range(rays)]
        for i, (p, n) in enumerate(zip(self.points, normals)):
            n = Vector(n)
            u = n.orthogonal().normalized()
            v = n.cross(u)
            light = 0
            for r, a in lobe:
                d = u * (r * math.cos(a)) + v * (r * math.sin(a)) + n * math.sqrt(max(0, 1 - r * r))
                hit = tree.ray_cast(Vector(p) + n * .5, d, reach)
                light += 1 if hit[0] is None else min(1, hit[3] / reach) ** .6 * .8
            self.shade[i] *= floor + (1 - floor) * (light / rays) ** power

    def vertex_normals(self):
        total = np.zeros((len(self.points), 3))
        points = np.array(self.points)
        for face in self.faces:
            q = points[list(face)]
            total[list(face)] += sum(np.cross(q[i] - q[0], q[i + 1] - q[0]) for i in range(1, len(q) - 1))
        total /= np.maximum(np.linalg.norm(total, axis=1, keepdims=True), 1e-9)
        return [n if n is not None else tuple(total[i]) for i, n in enumerate(self.normals)]

    def export(self, name, work, angle=None, weighted=False):
        """Write one primitive. `angle` splits the derived normals over hard edges."""
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(x / 1000, -z / 1000, y / 1000) for x, y, z in self.points], [], self.faces)
        mesh.update()
        for face in mesh.polygons:
            face.use_smooth = True
        if angle is None:
            mesh.normals_split_custom_set_from_vertices([(x, -z, y) for x, y, z in self.vertex_normals()])
        else:
            mesh.set_sharp_from_angle(angle=math.radians(angle))
        attr = mesh.color_attributes.new(name='Coating', type='FLOAT_COLOR', domain='POINT')
        for cell, role, shade in zip(attr.data, self.roles, self.shade):
            cell.color = (role & 1, role >> 1 & 1, role >> 2 & 1, shade)
        mesh.color_attributes.active_color = attr
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        if weighted:
            modifier = obj.modifiers.new('Bevel normals', 'WEIGHTED_NORMAL')
            modifier.keep_sharp = True
            modifier.weight = 28
        mat = bpy.data.materials.new(name + ' coatings')
        mat.use_nodes = True
        node = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        node.layer_name = attr.name
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        for channel, socket in [('Color', 'Base Color'), ('Alpha', 'Alpha')]:
            mat.node_tree.links.new(node.outputs[channel], bsdf.inputs[socket])
        mesh.materials.append(mat)
        mesh.calc_loop_triangles()
        points = np.array(self.points)
        print(f'{name}: {len(mesh.loop_triangles)} triangles, {len(points)} vertices, '
              f'min {points.min(0).round(1)}, max {points.max(0).round(1)} mm')
        bpy.ops.export_scene.gltf(filepath=str(work / (name + '.glb')), export_format='GLB', export_yup=True,
                                  export_apply=True, export_vertex_color='NAME', export_vertex_color_name=attr.name,
                                  export_animations=False, export_texcoords=False)


def smooth_path(points, step):
    """Catmull-Rom through the control points, resampled at an even spacing in mm."""
    p = [np.array(q, float) for q in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    dense = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for t in np.linspace(0, 1, 24, endpoint=False):
            dense.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    dense = np.array([*dense, p[-2]])
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(dense, axis=0), axis=1))])
    even = np.linspace(0, length[-1], max(2, round(length[-1] / step) + 1))
    return np.stack([np.interp(even, length, dense[:, i]) for i in range(3)], 1)
