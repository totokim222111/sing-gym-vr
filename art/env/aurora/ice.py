"""Glacier ice grown from signed distance fields: leaning columns split by crevasses, ledges along
the strata, chipped corners, and a soft cushion of snow on whatever faces the sky."""
import numpy as np
import fast_simplification
from numba import njit
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

from field import noise, ss


class Grid:
    def __init__(self, lo, hi, step):
        self.lo, self.step = np.array(lo, float), step
        n = np.ceil((np.array(hi) - self.lo) / step).astype(int) + 1
        self.axes = [self.lo[i] + step * np.arange(n[i]) for i in range(3)]
        self.x, self.y, self.z = np.meshgrid(*self.axes, indexing='ij', sparse=True)
        self.shape = tuple(n)


def columns(g, inside, top, cell, seed, lean=.35, gap=.5, ledge=.28, chip=.55, foot=0.):
    """inside(x, z): plan distance, negative inside. top(x, z): crown height of a column at its seed."""
    rng = np.random.default_rng(seed)
    x0, x1, z0, z1 = g.axes[0][0], g.axes[0][-1], g.axes[2][0], g.axes[2][-1]
    nx, nz = int((x1 - x0) / cell) + 3, int((z1 - z0) / cell) + 3
    i, k = np.meshgrid(np.arange(nx), np.arange(nz), indexing='ij')
    seeds = np.stack([x0 + (i + rng.uniform(-.42, .42, i.shape)) * cell, z0 + (k + rng.uniform(-.42, .42, k.shape)) * cell], -1).reshape(-1, 2)
    tree = cKDTree(seeds)
    px, pz = np.meshgrid(g.axes[0], g.axes[2], indexing='ij')
    warp = cell * .22
    q = np.stack([px + warp * (noise(px / cell, pz / cell, seed=seed) - .5) * 2, pz + warp * (noise(px / cell, pz / cell, seed=seed + 1) - .5) * 2], -1)
    _, near = tree.query(q, k=2)
    a, b = seeds[near[..., 0]], seeds[near[..., 1]]
    border = ((q - b) ** 2).sum(-1) - ((q - a) ** 2).sum(-1)
    border = border / (2 * np.linalg.norm(a - b, axis=-1))
    n = len(seeds)
    crown = top(seeds[:, 0], seeds[:, 1]) * rng.uniform(.80, 1.12, n)
    tilt = rng.normal(0, lean, (n, 2)); set_back = rng.uniform(-.45, .45, n) * cell * .8
    id0 = near[..., 0]
    d2 = q - a
    crest = crown[id0] + tilt[id0][..., 0] * d2[..., 0] + tilt[id0][..., 1] * d2[..., 1]
    plan = inside(px, pz) + set_back[id0]
    ex = lambda m: m[:, None, :]
    y = g.y
    wall = ex(plan)
    # Ledges follow the strata, which dip a little across the whole body.
    phase = y / 1.15 + ex(.05 * px + .03 * pz + .8 * noise(px / 5, pz / 5, seed=seed + 2)) + ex(rng.uniform(0, 1, n)[id0]) * .35
    saw = np.abs((phase % 1) - .35)
    wall = wall + ledge * (saw - .4) * 2.0 * (.4 + ex(noise(px / 3, pz / 3, seed=seed + 3)))
    wall = wall + foot * np.exp(-((y - .5) / .8) ** 2)
    depth = np.clip((ex(crest) - y) / np.maximum(1., ex(crest)), 0, 1)
    crack = ex(-border) + gap * (.12 + .88 * (1 - depth) ** 2.2) * ex(rng.uniform(.3, 1.2, n)[id0])
    d = np.maximum(np.maximum(y - ex(crest), wall), crack)
    # One or two broken corners on every column.
    for r in range(2):
        t = rng.uniform(0, 2 * np.pi, n); up = rng.uniform(.35, 1.1, n); norm = np.hypot(1, up)
        cut = (np.cos(t)[id0], np.sin(t)[id0], up[id0], norm[id0], (rng.uniform(.10, chip, n) * cell)[id0])
        plane = (ex(cut[0] * d2[..., 0] + cut[1] * d2[..., 1]) + (y - ex(crest)) * ex(cut[2])) / ex(cut[3]) - ex(cut[4])
        d = np.maximum(d, plane)
    rough = noise(g.x / (cell * .42), g.y / (cell * .34), g.z / (cell * .42), seed=seed + 5) - .5
    return d + rough * cell * .11


def mesh(g, ice, snow=.3, triangles=2000, floor=None, soft=1.3):
    """Snow cushion, surface, reduction. Returns vertices, faces, how much of each vertex is snow, and the
    normals of the dense surface, which keep its rounded breaks after the reduction."""
    d = ice
    if snow:
        lift = max(1, int(round(snow / g.step)))
        up = np.full_like(ice, 9.); up[:, lift:, :] = ice[:, :-lift, :]
        cushion = gaussian_filter(np.minimum(np.maximum(up, -3 * g.step), 6 * g.step), soft)
        d = np.minimum(ice, cushion + g.step * .35)
    if floor is not None:
        d = np.maximum(d, floor - g.y)
    d = np.clip(d, -4 * g.step, 4 * g.step)
    d = np.pad(d, 1, constant_values=4 * g.step)
    v, f, _, _ = marching_cubes(d.astype(np.float32), 0, spacing=(g.step,) * 3, allow_degenerate=False)
    f = f[:, ::-1]
    for agg in (4, 6, 8, 10):
        if len(f) > triangles * 1.04:
            v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=triangles, agg=agg)
    v = v.astype(float) + g.lo - g.step
    c = ((v - g.lo) / g.step).T
    raw = map_coordinates(np.clip(ice, -9, 9).astype(np.float32), c, order=1, mode='nearest')
    white = ss(.15 * g.step, 1.0 * g.step, raw) if snow else np.zeros(len(v))
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if np.einsum('ij,ij->', n, v[f].mean(1) - v.mean(0)) < 0:
        f = f[:, ::-1]
    blur = gaussian_filter(d, 1.1); full = ((v - g.lo) / g.step + 1).T
    dense = np.stack([map_coordinates(q, full, order=1, mode='nearest') for q in np.gradient(blur)], -1)
    dense = dense / (np.linalg.norm(dense, axis=1, keepdims=True) + 1e-9)
    return v, f, white * ss(.02, .35, dense[:, 1]), dense


@njit(cache=True)
def _crease(start, corner, fn, area, vert, faces, limit):
    out = np.zeros((faces.shape[0] * 3, 3))
    for t in range(faces.shape[0]):
        for c in range(3):
            v = faces[t, c]; s0 = s1 = s2 = 0.
            for i in range(start[v], start[v + 1]):
                o = corner[i]
                if fn[o, 0] * fn[t, 0] + fn[o, 1] * fn[t, 1] + fn[o, 2] * fn[t, 2] > limit[v]:
                    s0 += fn[o, 0] * area[o]; s1 += fn[o, 1] * area[o]; s2 += fn[o, 2] * area[o]
            l = (s0 * s0 + s1 * s1 + s2 * s2) ** .5 + 1e-12
            out[t * 3 + c, 0] = s0 / l; out[t * 3 + c, 1] = s1 / l; out[t * 3 + c, 2] = s2 / l
    return out


def soup(v, f, extra, white=None, crease=38., dense=None, round_=.8):
    """Unshared corners with normals that break at sharp edges. Snow stays smooth."""
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); area = np.linalg.norm(n, axis=1) + 1e-12; n /= area[:, None]
    order = np.argsort(f.ravel(), kind='stable'); start = np.concatenate([[0], np.cumsum(np.bincount(f.ravel(), minlength=len(v)))])
    limit = np.full(len(v), np.cos(np.radians(crease)))
    if white is not None:
        limit = np.where(white > .5, -.2, limit)
    normals = _crease(start, order // 3, n, area, v, f.astype(np.int64), limit)
    if dense is not None:
        normals = normals * (1.2 - round_) + dense[f.ravel()] * round_; normals /= np.linalg.norm(normals, axis=1, keepdims=True) + 1e-9
    return v[f.ravel()], normals, extra[f.ravel()]


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def frozen_fall(g, x, z0, z1, top, seed):
    """Fused curtains of icicles over a swollen foot. The fall faces +X."""
    rng = np.random.default_rng(seed); d = np.full(g.shape, 9.)
    n = 34
    for i in range(n):
        z = z0 + (z1 - z0) * (i + rng.uniform(.1, .9)) / n; edge = abs(2 * (z - z0) / (z1 - z0) - 1)
        out = x + rng.uniform(-.5, .75) * (1 - .5 * edge) + .35 * (i % 3 == 0); r = rng.uniform(.17, .42) * (1.15 - .4 * edge)
        end = 0. if rng.random() < .62 - .35 * edge else top * rng.uniform(.25, .72)
        t = np.clip((g.y - end) / (top - end), 0, 1)
        radius = r * (.10 + .90 * t ** .55) if end else r * (.85 + .3 * np.sin(g.y * 2.1 + i) * .3 + 1.5 * np.exp(-g.y / .8))
        sway = .10 * np.sin(g.y * .9 + i * 1.7); lean = .35 * (1 - g.y / top) * (1 - edge)
        body = np.hypot(g.x - out - sway - lean, g.z - z - sway * .6) - radius
        body = np.maximum(body, np.maximum(end - g.y, g.y - top - .2))
        d = smin(d, body, .20)
    mid = (z0 + z1) / 2
    for s in range(7): # Swollen steps where the spray built up.
        c = (x + rng.uniform(.3, 1.5), rng.uniform(-.2, .5) + (s == 3) * .5, mid + (s - 3) * (z1 - z0) * .15)
        r = rng.uniform(.8, 1.45)
        d = smin(d, np.sqrt((g.x - c[0]) ** 2 + ((g.y - c[1]) * 1.25) ** 2 + (g.z - c[2]) ** 2) - r, .35)
    return d + .10 * (noise(g.x * 2.4, g.y * .9, g.z * 2.4, seed=seed) - .5)


def slab(seed, size=(2.1, .36, 1.5), step=.065, triangles=190):
    """A snapped plate of river ice: irregular outline, stepped break, worn arris."""
    rng = np.random.default_rng(seed); w, h, l = size; pad = .2
    g = Grid((-w / 2 - pad, -h - pad, -l / 2 - pad), (w / 2 + pad, h + pad + .15, l / 2 + pad), step)
    d = np.abs(g.y) - h / 2 + .04 * (noise(g.x * 1.6, g.z * 1.6, seed=seed) - .5)
    n = 7; turn = rng.uniform(0, 1)
    for i in range(n):
        a = 2 * np.pi * (i + turn + rng.uniform(-.25, .25)) / n; c, s = np.cos(a), np.sin(a)
        reach = 1 / np.sqrt((c / (w / 2)) ** 2 + (s / (l / 2)) ** 2) * rng.uniform(.74, 1.)
        d = np.maximum(d, (g.x * c + g.z * s) * .97 + g.y * rng.uniform(-.35, .35) - reach * .95 + .06 * np.sign(noise(g.x * 2.2 + i, g.y * 4, g.z * 2.2, seed=seed + 3) - .5))
    d = d + .05 * (noise(g.x * 4, g.y * 5, g.z * 4, seed=seed + 7) - .5)
    d = gaussian_filter(np.broadcast_to(d, g.shape), .6)
    return mesh(g, d, snow=.13 if seed % 3 else 0, triangles=triangles, soft=1.6)


def block(seed, radius=1.2, height=2.2, step=.085, triangles=620):
    g = Grid((-radius * 1.5, -.5, -radius * 1.5), (radius * 1.5, height * 1.35, radius * 1.5), step)
    d = columns(g, lambda x, z: np.hypot(x * .85, z * 1.1) - radius + .5 * radius * (noise(x * 1.1, z * 1.1, seed=seed) - .5),
                lambda x, z: height * (1.12 - .45 * np.hypot(x, z) / radius), radius * .82, seed, lean=.5, gap=.10, ledge=.12, chip=.45, foot=.10)
    return mesh(g, d, snow=.17, triangles=triangles, floor=-.45, soft=1.6)


def berg(seed, radius=6., height=8., triangles=900, step=.36):
    g = Grid((-radius * 1.5, -1.2, -radius * 1.5), (radius * 1.5, height * 1.35, radius * 1.5), step)
    d = columns(g, lambda x, z: np.hypot(x * .8, z * 1.15) - radius + .55 * radius * (noise(x / radius * 1.3, z / radius * 1.3, seed=seed) - .5),
                lambda x, z: height * (1.1 - .55 * np.hypot(x, z) / radius + .25 * x / radius), radius * .5, seed, lean=.42, gap=.35, ledge=.18, foot=.6)
    return mesh(g, d, snow=.45, triangles=triangles, floor=-.8)


def glacier(triangles):
    """The front, 100 m ahead, with the natural arch over the river."""
    g = Grid((-86, -1.5, -127), (86, 42, -76), .66)
    crest = lambda x: 33 - 15 * ss(18, 80, np.abs(x)) - 8 * (1 - ss(12, 20, np.abs(x)))
    front = lambda x: -101.5 + 17 * ss(14, 80, np.abs(x)) + 2.2 * np.exp(-(np.abs(x) - 17) ** 2 / 20)
    d = columns(g, lambda x, z: np.maximum(z - front(x) - 3.5 * (noise(x / 9, z / 9, seed=8) - .5), front(x) - 19 - z),
                lambda x, z: crest(x) + 5 * (noise(x / 13, z / 13, seed=5) - .5), 6.4, 41, lean=.40, gap=1.1, ledge=.34, chip=.6, foot=.9)
    # Solid, water-worn ice around the opening, then the opening itself.
    over = np.sqrt((g.x / 17) ** 2 + (np.maximum(g.y - 6, 0) / 20) ** 2) - 1
    band = np.maximum(np.maximum(over * 12, g.z + 98.2 + 1.2 * noise(g.x / 5, g.y / 5, seed=3)), -118.5 - g.z)
    d = np.minimum(d, band + 1.1 * (noise(g.x / 2.6, g.y / 2.6, g.z / 5, seed=6) - .5))
    flare = .16 * np.abs(g.z + 108)
    hole = np.sqrt(((g.x + .06 * g.y) / (10.4 + flare)) ** 2 + (np.maximum(g.y - 5, 0) / (11.6 + flare * .8)) ** 2) - 1
    scallop = .55 * np.abs(np.sin(g.z * .55 + 2.4 * noise(g.x / 4, g.y / 4, seed=7)))
    d = np.maximum(d, -(hole * 8 + scallop - .3))
    return mesh(g, d, snow=1.0, triangles=triangles, floor=-1.)


def flank(side, triangles):
    """Ice wall beside the far river, climbing towards the glacier."""
    line = lambda z: 13.8 + 2.4 * np.sin(z * .11 + side) + .09 * (z + 45) * -.35
    g = Grid((4, -1.2, -94), (31, 18, -43), .48)
    d = columns(g, lambda x, z: np.abs(x - line(z) - 4.2) - 4.6 + 3.2 * (noise(x / 6, z / 6, seed=60 + side) - .45) + 5 * ss(-58, -48, z),
                lambda x, z: 1.8 + 7.0 * ss(-56, -92, z) + 2.4 * (noise(x / 5, z / 7, seed=64 + side) - .5), 3.4, 70 + side, lean=.45, gap=.6, ledge=.22, foot=.6)
    v, f, white, dense = mesh(g, d, snow=.6, triangles=triangles, floor=-.8)
    if side < 0:
        v = v * [-1, 1, 1]; f = f[:, ::-1]; dense = dense * [-1, 1, 1]
    return v, f, white, dense


def cliff(triangles, fall_triangles):
    """The high wall on the left, with the niche and its frozen waterfall."""
    face = lambda z: -19.4 + 2.6 * (noise(z / 8.5, 3.3, seed=12) - .5) * 2 - 2.4 * np.exp(-((z + 9.5) / 3.6) ** 2) + 3.0 * ss(-22, -38, z)
    g = Grid((-33, -.8, -46), (-13, 16.5, 25), .40)
    crown = lambda x, z: 10.6 * (.38 + .62 * ss(24, 8, z)) * (.36 + .64 * ss(-44, -20, z)) + 2.6 * (noise(z / 6, x / 9, seed=14) - .5)
    d = columns(g, lambda x, z: np.maximum(x - face(z) - 1.3 * (noise(z / 2.8, x / 2.8, seed=15) - .5), face(z) - 9 - x), crown,
                3.6, 90, lean=.32, gap=.5, ledge=.22, foot=.7)
    niche = np.maximum(np.abs(g.z + 9.5) - 3.3, np.abs(g.x + 22.5) - 3.4)
    d = np.minimum(d, np.maximum(niche, g.y - 10.4 - .25 * (g.z + 9.5) * .4)) # No crevasse runs through the fall.
    one = mesh(g, d, snow=.62, triangles=triangles, floor=-.6)
    h = Grid((-20.6, -.4, -13.9), (-14.6, 10.8, -5.1), .15)
    two = mesh(h, frozen_fall(h, -18.6, -13.0, -6.0, 10.0, 33), snow=0, triangles=fall_triangles, floor=-.3)
    return one, two


def icicles(v, n, white, count, seed, size=(.35, 1.1), sides=4):
    """Slim cones under overhangs. Takes the finished surface and returns extra geometry."""
    rng = np.random.default_rng(seed)
    pool = np.flatnonzero((n[:, 1] < -.35) & (v[:, 1] > 1.6))
    if not len(pool):
        return np.zeros((0, 3)), np.zeros((0, 3), int)
    vs, fs = [], []
    for i in rng.choice(pool, count):
        l = rng.uniform(*size); r = l * rng.uniform(.06, .10); c = v[i] + [rng.uniform(-.2, .2), .12, rng.uniform(-.2, .2)]
        a = rng.uniform(0, 6) + 2 * np.pi * np.arange(sides) / sides; base = len(vs) * (sides + 1)
        vs.append(np.concatenate([c + r * np.stack([np.cos(a), 0 * a, np.sin(a)], -1), [c - [0, l, 0]]]))
        fs += [[base + j, base + (j + 1) % sides, base + sides] for j in range(sides)]
    return np.concatenate(vs), np.array(fs)
