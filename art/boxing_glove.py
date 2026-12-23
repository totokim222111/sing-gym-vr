"""Padded left boxing glove. The mitt is sculpted as a distance field, the trim is laid on its surface."""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
import openvdb

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fist_kit import Fist, smooth_path

work = Path(sys.argv[sys.argv.index('--') + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
LEATHER, TRIM, CUFF, STRAP, LINER = 1, 2, 3, 4, 5
fist = Fist()


def ellipsoid(p, centre, radii, pitch=0.):
    q = p - np.array(centre, float)
    c, s = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    q = np.stack([q[..., 0], c * q[..., 1] - s * q[..., 2], s * q[..., 1] + c * q[..., 2]], -1)
    r = np.array(radii, float)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def limb(p, path):
    """Round-ended chain of (x, y, z, radius)."""
    best = None
    for a, b in zip(path, path[1:]):
        pa, ba = p - np.array(a[:3], float), np.array(b[:3], float) - np.array(a[:3], float)
        t = np.clip((pa @ ba) / (ba @ ba), 0, 1)
        d = np.linalg.norm(pa - t[..., None] * ba, axis=-1) - (a[3] + (b[3] - a[3]) * t)
        best = d if best is None else blend(best, d, 5)
    return best


def blend(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25


def mitt(p):
    z = p[..., 2]
    # Knuckle padding carries the strike face, the finger roll tucks back beneath it.
    d = ellipsoid(p, (-6, 5, -7), (52, 43, 43), 8)
    d = blend(d, ellipsoid(p, (-7, -17, -12), (47, 27, 33), -6), 12)
    d = blend(d, ellipsoid(p, (-3, 8, 18), (45, 35, 35)), 18)
    d = blend(d, ellipsoid(p, (-2, -11, 27), (36, 24, 27)), 9)
    d = blend(d, limb(p, [(0, 1, 30, 26), (0, 0, 64, 26)]), 13)
    thumb = limb(p, [(23, -5, 38, 11.5), (41, -7, 20, 16), (47, -9, 0, 16), (41, -12, -20, 14.5)])
    # The web melts into the wrist and opens into a crease toward the tip.
    return blend(d, thumb, 2.5 + 15 * np.clip((z - 2) / 34, 0, 1))


def gradient(f, p, e=.4):
    g = np.stack([f(p + np.eye(3)[i] * e) - f(p - np.eye(3)[i] * e) for i in range(3)], -1)
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-6)


def settle(f, p, steps=8):
    for _ in range(steps):
        p = p - f(p)[..., None] * gradient(f, p)
    return p


# Seams follow a real pattern: a crown panel over the knuckles, a thumb gusset and a wrist panel.
crown = settle(mitt, smooth_path([(27, 22, 50), (38, 25, 26), (44, 17, 2), (40, 5, -24), (22, -12, -45),
                                  (-8, -17, -52), (-36, -11, -42), (-55, -2, -20), (-56, 4, 4), (-46, 8, 26), (-31, 9, 50)], 6.2))
meet = lambda side: min((p for p in crown if p[0] * side > 0), key=lambda p: abs(p[2] - 24))
yoke = settle(mitt, smooth_path([meet(1), (26, 38, 26), (0, 46, 27), (-26, 38, 26), meet(-1)], 6.2))
gusset = settle(mitt, smooth_path([(34, -2, 50), (52, 2, 26), (60, 3, 4), (55, -1, -18), (44, -3, -33), (36, -6, -34)], 6))
seams = [crown, yoke, gusset]


def sculpted(p):
    d = mitt(p)
    near = np.full(d.shape, 1e3)
    for seam in seams:
        for a in seam:
            near = np.minimum(near, np.linalg.norm(p - a, axis=-1))
    # Stitching pulls the padding in; the grip fold gathers the leather ahead of the cuff.
    d = d + 2.3 * np.exp(-(near / 6.5) ** 2)
    z, a = p[..., 2], np.arctan2(p[..., 1], p[..., 0])
    fold = np.exp(-((z - 41) / 9) ** 2)
    return d + fold * .9 * np.sin(z * .72 + 1.7 * np.sin(2 * a + .6) + .6 * np.sin(5 * a))


voxel = 1.4
low, high = np.array([-70, -58, -62]), np.array([72, 62, 66])
axes = [np.arange(a, b, voxel) for a, b in zip(low, high)]
grid = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)
field = np.concatenate([sculpted(part) for part in np.array_split(grid, 40)]).reshape([len(a) for a in axes])
volume = openvdb.FloatGrid(background=4.)
volume.copyFromArray(np.clip(field, -4, 4).astype(np.float32))
corners, _, quads = volume.convertToPolygons(isovalue=0, adaptivity=0)
corners = corners * voxel + low
source = bpy.data.meshes.new('Mitt')
source.from_pydata(corners.tolist(), [], [tuple(map(int, q)) for q in quads])
# The cuff covers the wrist end.
source.update()
obj = bpy.data.objects.new('Mitt', source)
bpy.context.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj
total = 2 * len(quads)
modifier = obj.modifiers.new('Budget', 'DECIMATE')
modifier.ratio = 2560 / total
reduced = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
points = np.array([v.co[:] for v in reduced.vertices])
points = settle(sculpted, points, 3)
normals = gradient(sculpted, points, .9)
faces = []
for poly in reduced.polygons:
    face = list(poly.vertices)
    if min(points[i][2] for i in face) > 50:
        continue
    q = points[face]
    if np.cross(q[1] - q[0], q[2] - q[0]) @ normals[face].sum(0) < 0:
        face.reverse()
    faces.append(face)
used = sorted({i for face in faces for i in face})
index = {old: new for new, old in enumerate(used)}
fist.add(points[used], [[index[i] for i in face] for face in faces], LEATHER, normals[used])
bpy.data.objects.remove(obj)


def piping(path, dive=True, radius=1.75, role=TRIM):
    """A half-round cord. Its open underside sits in the seam. Free ends dive under the leather."""
    path = settle(sculpted, path.copy(), 4)
    up = gradient(sculpted, path, 1.5)
    along = np.gradient(path, axis=0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    side = np.cross(along, up)
    rows, normals = [], []
    sink = np.full(len(path), .15)
    if dive:
        sink[[0, -1]] = -1.5
    for c, u, s, dip in zip(path, up, side, sink):
        ring = [(math.cos(a), math.sin(a)) for a in np.radians([-25, 45, 135, 205])]
        rows.append([c + s * radius * x * 1.1 + u * radius * (y + dip) for x, y in ring])
        normals.append([s * x + u * y for x, y in ring])
    start = len(fist.faces)
    fist.rows(rows, role, loop=False, normals=normals)
    fix_winding(start)
    fist.thin.update(range(start, len(fist.faces)))


def fix_winding(start):
    for i in range(start, len(fist.faces)):
        face = fist.faces[i]
        q = np.array([fist.points[j] for j in face])
        n = sum(np.array(fist.normals[j]) for j in face)
        if np.cross(q[1] - q[0], q[2] - q[0]) @ n < 0:
            fist.faces[i] = tuple(reversed(face))


for seam in seams:
    piping(seam, dive=seam is not yoke)


def lathe(profile, role, sides=32, start=0., stop=360., exponent=.94):
    """Oval turned band. Profile rows are (z, half width, half height)."""
    whole = stop - start >= 360
    angles = np.radians(np.linspace(start, stop, sides, endpoint=not whole))
    curve = lambda v: np.copysign(np.abs(v) ** exponent, v)
    rows = np.array([[(w * curve(math.cos(a)), h * curve(math.sin(a)), z) for a in angles] for z, w, h in profile])
    # Normals from the profile slope, so a sharp hem needs two nearby rows and no split vertex.
    slope = np.gradient(np.array(profile, float), axis=0)
    normals = []
    for (z, w, h), (dz, dw, dh) in zip(profile, slope):
        row = []
        for a in angles:
            c, s = curve(math.cos(a)), curve(math.sin(a))
            radial = np.array([c / w, s / h, 0.])
            radial /= np.linalg.norm(radial)
            n = radial * dz - np.array([0, 0, 1.]) * (dw * abs(c) + dh * abs(s)) / max(1e-6, math.hypot(c, s))
            row.append(n / np.linalg.norm(n))
        normals.append(row)
    first = len(fist.faces)
    fist.rows(rows, role, loop=whole, normals=normals)
    fix_winding(first)


# Rolled welt, long padded cuff and a hem that turns into the dark lining.
lathe([(45, 31, 27.5), (46, 35.2, 31.7), (49, 36.8, 33.3), (52, 35.4, 31.9), (53, 32, 28.5)], TRIM)
lathe([(50, 32, 28.5), (54, 35.2, 31.4), (62, 36.6, 32.6), (78, 37.6, 33.4), (98, 39.6, 35.2), (108, 41, 36.6), (114, 41.2, 36.8)], CUFF)
lathe([(112.5, 40, 35.6), (113.6, 42.4, 38), (116.2, 43.2, 38.8), (118.8, 42, 37.6), (119.6, 39.4, 35), (118.4, 37, 32.6)], TRIM)
lathe([(118.6, 37.4, 33), (115, 35.4, 31), (109, 34.4, 30), (104, 31, 26.6), (101.5, 23, 19), (102.5, 12, 9.5), (103, .5, .5)], LINER)

# Wrap strap with a rounded, overlapping pull end that faces the player on the thumb side.
def girth(z):
    return np.interp(z, [62, 78, 98, 108], [36.6, 37.6, 39.6, 41]), np.interp(z, [62, 78, 98, 108], [32.6, 33.4, 35.2, 36.6])


def band(z0, z1, lift, **options):
    row = lambda z, d: (z, girth(z)[0] + d, girth(z)[1] + d)
    lathe([row(z0 - .3, -.6), row(z0, lift * .6), row(z0 + 1.2, lift), row((z0 + z1) / 2, lift + .3),
           row(z1 - 1.2, lift), row(z1, lift * .6), row(z1 + .3, -.6)], STRAP, **options)


band(63, 99, 1.8)


def tab(a0, a1, z0, z1, lift):
    """Overlapping strap end: a cushion mapped around the cuff, rounded toward a1."""
    rows, normals = [], []
    middle, half = (z0 + z1) / 2, (z1 - z0) / 2
    radius = 40.
    for i, a in enumerate(np.linspace(a0, a1, 15)):
        remain = math.radians(a1 - a) * radius
        r = 13.
        width = half if remain > r else half - r + math.sqrt(max(0, r * r - (r - remain) ** 2))
        ends = i in (0, 14)
        row, nrow = [], []
        for v, d in [(-1, -.4), (-1, .55), (-.93, 1), (-.4, 1.06), (.4, 1.06), (.93, 1), (1, .55), (1, -.4)]:
            z = middle + v * width
            w, h = girth(z)
            t = math.radians(a)
            height = 1.8 + (lift * d if not ends or d < 0 else .2)
            row.append(((w + height) * math.cos(t), (h + height) * math.sin(t), z))
            n = np.array([math.cos(t) / w, math.sin(t) / h, 0])
            n /= np.linalg.norm(n)
            n = n + np.array([0, 0, 1.]) * (np.sign(v) * (1.5 if d < 1 else .3 if d == 1 else 0))
            nrow.append(n / np.linalg.norm(n))
        rows.append(row)
        normals.append(nrow)
    first = len(fist.faces)
    fist.rows(rows, STRAP, loop=False, normals=normals)
    fix_winding(first)
    # Bound edge of the pull end.
    edge = [(math.radians(a1 + .6), middle)]
    for t in np.radians([22, 45, 68, 90]):
        for sign in (-1, 1):
            edge.append((math.radians(a1 + .6) - r / radius * (1 - math.cos(t)), middle + sign * (half - r + r * math.sin(t))))
    edge += [(math.radians(a1) - .75, middle + sign * half) for sign in (-1, 1)]
    edge.sort(key=lambda q: (q[1] - middle) / half * 10 + (-1 if q[1] < middle else 1) * (10 - q[0]) * (abs(q[1] - middle) > half - .1))
    rows, normals = [], []
    for i, (t, z) in enumerate(edge):
        before, after = np.array(edge[max(0, i - 1)]), np.array(edge[min(len(edge) - 1, i + 1)])
        w, h = girth(z)
        up = np.array([math.cos(t) / w, math.sin(t) / h, 0])
        up /= np.linalg.norm(up)
        turn = np.array([-math.sin(t), math.cos(t), 0])
        along = turn * (after[0] - before[0]) * radius + np.array([0, 0, 1.]) * (after[1] - before[1])
        side = np.cross(along / np.linalg.norm(along), up)
        c = np.array([(w + 1.8 + lift) * math.cos(t), (h + 1.8 + lift) * math.sin(t), z])
        ring = [(math.cos(a), math.sin(a)) for a in np.radians([-60, 0, 60, 120, 180, 240])]
        rows.append([c + side * x * 1.5 + up * (y * 1.35 - .5) for x, y in ring])
        normals.append([side * x + up * y for x, y in ring])
    edging = len(fist.faces)
    fist.rows(rows, TRIM, loop=False, normals=normals)
    fix_winding(edging)
    fist.thin.update(range(first, len(fist.faces)))


tab(-62, 62, 64.5, 97.5, 2.6)

# The strike face sits exactly on the judged knuckle plane.
front = min(p[2] for p in fist.points)
fist.points = [(x, y, z - (50 + front) * max(0, min(1, (40 - z) / 40))) for x, y, z in fist.points]
fist.occlude()
fist.export('boxing-glove', work)
