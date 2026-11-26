"""Offline distance-field relief and bevel experiments for the lab cards."""

import cv2
import numpy as np
import triangle
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

from mesh import FOUNDATION, MeshBuilder, Region, paint_depths


def _samples(grid, xy, scale):
    return map_coordinates(grid, (xy[:, ::-1] * scale - .5).T, order=1, mode="nearest")


def _height_field(trace):
    pixel_size = trace.scale * trace.size[1]
    silhouette = distance_transform_edt(trace.inside) / pixel_size
    # Regional distance terms preserve the illustrated color partitions.
    regional = np.zeros_like(silhouette)
    for label in np.unique(trace.labels[trace.labels >= 0]):
        distance = distance_transform_edt(trace.labels == label) / pixel_size
        regional += np.minimum(distance, .048)
    span = np.minimum(silhouette / .16, 1)
    profile = .094 * np.sin(span * np.pi * .5) + .33 * regional
    height = gaussian_filter(profile, sigma=3.3 * trace.scale)
    dy, dx = np.gradient(height, 1 / pixel_size)
    return height, -dx, dy


def _constrained(region, step):
    """Refine the cap with interior samples so height ramps have real vertices."""
    points, base = region.triangulate()
    if not len(base):
        return points, base
    lower = points.min(axis=0)
    upper = points.max(axis=0)
    x, y = np.meshgrid(*(np.arange(np.ceil(lo / step) * step, hi, step) for lo, hi in zip(lower, upper)))
    candidates = np.column_stack((x.ravel(), y.ravel()))
    if not len(candidates):
        return points, base[:, ::-1]
    outer, *holes = region.rings
    inside = [
        candidate for candidate in candidates
        if cv2.pointPolygonTest(outer, tuple(candidate), True) > 1.05
        and all(cv2.pointPolygonTest(hole, tuple(candidate), True) < -1.05 for hole in holes)
    ]
    if not inside:
        return points, base[:, ::-1]
    edges, start = [], 0
    for ring in region.rings:
        current = np.arange(start, start + len(ring))
        edges.extend(zip(current, np.roll(current, -1)))
        start += len(ring)
    # The centers of an Earcut triangulation of each hole stay off its boundary.
    hole_centers = []
    for hole in holes:
        coordinates, indices = Region([hole], region.rgba, region.part).triangulate()
        if len(indices):
            hole_centers.append(coordinates[indices[0]].mean(axis=0))
    data = {"vertices": np.vstack((points, inside)), "segments": np.asarray(edges)}
    if hole_centers:
        data["holes"] = np.asarray(hole_centers)
    result = triangle.triangulate(data, "pQY")
    if "triangles" not in result:
        return points, base[:, ::-1]
    return result["vertices"], result["triangles"][:, ::-1]


def _bands(mesh, region, front_z, bevel):
    side_color = tuple(round(component * fraction) for component, fraction in zip(region.rgba, (.58, .60, .68, 1)))
    back_z = -.058 if bevel else -.035
    insets = []
    for ring in region.rings:
        prev, following = np.roll(ring, 1, axis=0), np.roll(ring, -1, axis=0)
        segments = following - ring
        outward = np.column_stack((segments[:, 1], -segments[:, 0]))
        outward /= np.maximum(np.linalg.norm(outward, axis=1, keepdims=True), 1e-5)
        smooth = outward + np.roll(outward, 1, axis=0)
        smooth /= np.maximum(np.linalg.norm(smooth, axis=1, keepdims=True), 1e-5)
        # Limit the inset on thin features and sharp corners.
        width = np.minimum(mesh.height * .013, .34 * np.minimum(
            np.linalg.norm(prev-ring, axis=1), np.linalg.norm(segments, axis=1),
        ))
        inset = ring - smooth * width[:, None] if bevel else ring
        n = np.column_stack((smooth[:, 0], -smooth[:, 1], np.zeros(len(ring))))
        front = front_z(ring)
        levels = ((ring, front, .67), (inset, -.016, 0.), (inset, back_z, -.40)) if bevel else (
            (ring, front, .25), (ring, back_z, -.2),
        )
        i = np.arange(len(ring))
        nxt = np.roll(i, -1)
        faces = np.column_stack((i, nxt, i + len(ring), nxt, nxt + len(ring), i + len(ring))).reshape(-1, 3)
        for (a, az, an), (b, bz, bn) in zip(levels, levels[1:]):
            norms = np.vstack((n, n)).copy()
            norms[:len(ring), 2] = an
            norms[len(ring):, 2] = bn
            norms /= np.linalg.norm(norms, axis=1, keepdims=True).clip(1e-5)
            mesh.add(np.vstack((a, b)), faces, side_color, z=np.r_[
                np.broadcast_to(az, len(ring)), np.broadcast_to(bz, len(ring))
            ], normals=norms)
        insets.append(inset)
    return insets, back_z


def make_relief(trace, regions, bevel=False):
    mesh = MeshBuilder(trace.size, normals=True)
    height, nx, ny = _height_field(trace) if not bevel else (None, None, None)
    step = trace.size[1] / 63

    def surface(points):
        return np.zeros(len(points)) if bevel else _samples(height, points, trace.scale)

    for region, paint_depth in zip(regions, paint_depths(regions)):
        foundation = region.part == FOUNDATION
        if foundation:
            rings, back = _bands(mesh, region, surface, bevel)
            rear = Region(rings, region.rgba, region.part)
            pts, idx = rear.triangulate()
            mesh.add(pts, idx, tuple(round(c * f) for c, f in zip(region.rgba, (.43, .46, .54, 1))),
                     z=back, normals=(0, 0, -1))
        if bevel:
            points, indices = region.triangulate()
            indices = indices[:, ::-1]
            normal = (0, 0, 1)
        else:
            points, indices = _constrained(region, step)
            normal = np.column_stack((
                _samples(nx, points, trace.scale),
                _samples(ny, points, trace.scale),
                np.ones(len(points)),
            ))
            normal /= np.linalg.norm(normal, axis=1, keepdims=True)
        offset = -.006 if foundation and not bevel else (0.0002 if region.ink else 0)
        mesh.add(points, indices, region.rgba, region.part, region.ink,
                 z=surface(points) + offset + paint_depth, normals=normal)
    return mesh.encode()
