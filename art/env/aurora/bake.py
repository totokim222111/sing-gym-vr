"""Places the station, the camp and the ship, grows ice and snow around them, then ray-traces three
light terms over the real geometry: open sky, visibility of the bright curtain, and warm lamps.
Writes public/models/env/aurora/scenery.glb and public/environments/aurora/ground.webp.
Called by build.mjs. `--draft` skips the ground map's fine rays."""
import json
import struct
import sys
from pathlib import Path

import numpy as np
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

import ice
from field import KEY, WATER, noise, river, snowfield, ss

ROOT = Path(__file__).resolve().parents[3]
DRAFT = '--draft' in sys.argv
FAR = 1e4
KIND = dict(paint=0, timber=1, metal=2, window=3, lamp=4, canvas=5, snow=6, flag=7, radar=8, rubber=9, rope=10)
LOW = np.array([-34., -50.]); HIGH = np.array([34., 52.])      # ground map, (x, z). Repeated in light.ts.

# ---- Layout: model, x, z, yaw, scale, lift ------------------------------------------------
HUT = (16.2, -6.4, -1.15); DOME = (22.4, -24.5, -.98); LAB = (24.5, 3.4, -1.45); CARRIER = (9.6, -17.2, -.42)
SHIP = (4.5, 57., -2.24)
CAMP = [(-12.4, -1.0, 1.35, 1.), (-13.4, 3.9, 1.8, 1.05), (-16.0, 1.2, 1.5, .92)]
station = [('hut', *HUT), ('observatory', *DOME), ('lab', *LAB), ('carrier', *CARRIER),
           ('mast', 27.5, -14.5, .4), ('mast', 13.2, 7.4, 1.1, .82),
           ('drum', 8.75, -8.9, .5), ('drum', 9.9, -9.7, 1.9), ('drum', 18.4, -15.6, .2), ('drum', 13.9, -20.4, 1.2),
           ('crate', 9.9, .9, .25), ('crate', 10.1, 1.95, -.15), ('crate', 9.95, 1.4, .1, 1., .87), ('crate', 11.3, 1.1, 1.45),
           ('crate', 14.8, -15.2, .7), ('crate', 15.9, -15.7, .1), ('crate', 20.4, 5.8, .4), ('crate', 17.2, -19.3, 1.2),
           ('chest', 8.5, -4.1, -.6), ('chest', 8.9, -5.0, -.2), ('chest', 12.3, -13.1, .9),
           ('barrel', 12.2, 3.0, 0), ('barrel', 12.85, 3.35, 1), ('barrel', 12.5, 3.85, 2), ('barrel', 13.15, 2.65, 2), ('barrel', 19.0, -18.6, 0), ('barrel', 19.6, -18.3, 1),
           ('sled', 9.7, 5.9, -.5), ('sled', 17.0, 8.6, -1.1), ('sled', 13.2, -26.2, -.35)]
camp = [*(('tent', *t, -.16) for t in CAMP), ('lantern', -10.6, -3.4, .4), ('pulka', -8.6, -1.6, .75), ('pulka', -11.6, 6.6, 2.2), ('chest', -10.9, -4.3, .3), ('crate', -12.2, -4.1, .7, .8)]
stakes = [(-7.9, -11.6), (-8.6, -16.4), (-10.4, -20.6), (-7.6, 2.6), (-8.9, 6.6), (-9.2, 11.4), (-12.5, -18.4), (8.2, 12.4), (10.4, 15.8)]
rng = np.random.default_rng(31)
markers = [(7.35, -1.2), (8.0, -3.4), (8.3, -6.4), (8.9, -11.2), (8.3, -14.2)]
for z in np.arange(-22, -86, -6.2):
    markers.append((float(4.8 + 4.5 * (1 - ss(-98, -55, z)) + 1.9 + rng.uniform(-.2, .5)), z))
for z in np.arange(-24, -84, -7.4):
    markers.append((-float(4.8 + 4.5 * (1 - ss(-98, -55, z)) + 2.0 + rng.uniform(-.2, .5)), z))
for z in np.arange(12, 44, 4.6): # The flagged way out to the ship.
    markers.append((float(-3.2 - (z - 12) * .10 + rng.uniform(-.3, .3)), z))

# Lamps: position in the prototype, strength, facing (cosine lobe) or None.
LAMPS = {
    'hut': [((.25, 3.92, 3.02), 5.2, None), ((-3.4, 3.2, 2.9), 5.0, (0, -.25, 1)), ((2.95, 3.2, 2.9), 6.0, (0, -.25, 1)), ((4.95, 3.2, 2.9), 1.4, (0, -.25, 1)), ((5.95, 3.1, 0), 3.6, (1, -.2, 0)), ((-5.95, 3.1, 0), 3.6, (-1, -.2, 0))],
    'observatory': [((2.62, 1.95, 3.9), 3.4, None), ((-2.6, 1.42, 2.7), 1.5, (-.68, 0, .73)), ((-.8, 1.42, 3.65), 1.5, (-.2, 0, .98)), ((0, 4.6, 1.9), 1.2, (0, .5, 1))],
    'lab': [((1.7, 2.6, 1.6), 3.4, None), ((-1.3, 1.95, 1.5), 2.2, (0, -.2, 1))],
    'carrier': [((.62, 1.28, 2.6), 5.0, (.05, -.16, 1)), ((-.62, 1.28, 2.6), 5.0, (-.05, -.16, 1)), ((0, 2.1, 1.5), 1.5, (0, .1, 1)), ((1.2, 2.0, 1.0), .9, (1, -.2, 0)), ((-1.2, 2.0, 1.0), .9, (-1, -.2, 0))],
    'lantern': [((.30, 1.70, 0), 4.6, None)],
    'tent': [((0, .5, 1.75), .8, (0, -.1, 1))],
    'ship': [*(((s * 4.5, 4.9, z), 6.0, None) for s in (-1, 1) for z in (-12.6, -7.5, -2.4, 2.0)), ((0, 9.4, 15.2), 14., (0, -.8, .3)), ((2.4, 10.3, 2.8), 9., (0, -.6, 1)), ((-2.4, 10.3, 2.8), 9., (0, -.6, 1)),
             *(((s * 5.6, 1.6, z), 2.4, (s, -.1, 0)) for s in (-1, 1) for z in (-14, -7, 0, 6))],
}


def turn(p, yaw):
    c, s = np.cos(yaw), np.sin(yaw); p = np.asarray(p, float)
    return np.stack([p[..., 0] * c + p[..., 2] * s, p[..., 1], -p[..., 0] * s + p[..., 2] * c], -1)


# ---- Geometry ------------------------------------------------------------------------------
class Part:
    """Corners in world space. col: pigment + kind (props) or snow (ice). light: own light or 0."""
    def __init__(self):
        self.p, self.n, self.c, self.l, self.uv = [], [], [], [], []

    def add(self, p, n, c, l, uv=None):
        self.p.append(p); self.n.append(n); self.c.append(c); self.l.append(l); self.uv.append(np.zeros((len(p), 2)) if uv is None else uv)

    def done(self):
        for k in ('p', 'n', 'c', 'l', 'uv'):
            setattr(self, k, np.concatenate(getattr(self, k)))
        return self


def tilt(v, axis, angle):
    axis = np.array(axis, float); axis /= np.linalg.norm(axis); c, s = np.cos(angle), np.sin(angle)
    return v * c + np.cross(axis, v) * s + np.outer(v @ axis, axis) * (1 - c)


def build():
    props = {k: {n: np.array(a, float) for n, a in v.items()} for k, v in json.load(open(sys.argv[1])).items()}
    drifts = [(HUT[0], HUT[1], 3.2, .34), (DOME[0], DOME[1], 4.2, .75), (LAB[0], LAB[1], 2.8, .5), (CARRIER[0], CARRIER[1], 1.7, .30)]
    drifts += [(x, z, 1.5, .42) for x, z, *_ in CAMP]
    drifts += [(p[1], p[2], .8, .22) for p in station if p[0] in ('drum', 'crate', 'sled')]
    # Shards and blocks along the banks stand in their own drifts too.
    r = np.random.default_rng(7); shards, blocks = [], []
    for side in (-1, 1):
        z = 13.
        while z > -62:
            z -= r.uniform(1.5, 3.3) * (1 + .5 * (z < -30))
            for _ in range(1 + (r.random() < .45)):
                zz = z + r.uniform(-.6, .6); x = 3.
                while river(side * x, zz) < 0:
                    x += .05
                x += r.uniform(-.15, 1.0)
                if side > 0 and -5.2 < zz < 1.0 and r.random() < .75: # A gap where the station's path meets the ice.
                    continue
                size = r.uniform(.55, 1.15) * (1 + .5 * (r.random() < .18))
                shards.append((side * x, zz, r.integers(0, 6), min(size, .8) if side > 0 and zz > -20 else size, r.uniform(0, 6.28), r.uniform(.08, .55)))
    for z in np.arange(16, 60, 4.4):
        for side in (-1, 1):
            x = 3.
            while river(side * x, z) < 0 and x < 45:
                x += .1
            shards.append((side * (x + r.uniform(-.5, 1)), z + r.uniform(-1, 1), r.integers(0, 6), r.uniform(1.0, 1.9), r.uniform(0, 6.28), r.uniform(.2, .8)))
    c, s = np.cos(SHIP[2]), np.sin(SHIP[2])
    for i in range(20): # Rafted ice against the hull.
        t = r.uniform(-22, 23); side = r.choice([-1, 1]); w = (5.2 if t < 6 else 5.2 * max(.1, 1 - (t - 6) / 18) ** .6) + r.uniform(.1, 1.5)
        shards.append((SHIP[0] + side * w * c + t * s, SHIP[1] - side * w * s + t * c, r.integers(0, 6), r.uniform(.9, 1.8), r.uniform(0, 6.28), r.uniform(.2, .9)))
    for i in range(16): # A pressure ridge that crosses the fjord ice on the way there.
        x = -31 + i * 4.1 + r.uniform(-1, 1)
        if abs(x + 5) > 4:
            shards.append((x, 30 + 3.5 * np.sin(x * .16) + r.uniform(-.7, .7), r.integers(0, 6), r.uniform(.8, 1.7), r.uniform(0, 6.28), r.uniform(.25, .9)))
    for x, z, k, scale, yaw in [(-8.6, -14.4, 0, 1.15, .4), (-7.7, 5.0, 1, .95, 2.), (-10.0, 9.4, 2, 1.35, 1.), (-9.2, -27.5, 1, 1.6, 4.), (-11.5, -34, 3, 2.1, .3), (8.6, 11.6, 3, 1.2, 1.4), (11.6, 14.6, 0, 1.6, 3.),
                                (8.3, -26.8, 2, 1.25, 5.), (9.9, -33.8, 3, 1.9, 2.2), (14.5, -37.5, 1, 2.4, 1.), (-14.8, 16.5, 3, 2.3, 2.), (-7.4, -19.8, 3, .8, 3.), (24.5, -35, 0, 3.0, 2.), (-16.6, 4.6, 0, 1.5, .5)]:
        blocks.append((x, z, k, scale, yaw)); drifts.append((x, z, 1.1 * scale, .30 * scale))
    drifts += [(q[0], q[1], .9 * q[3], .16 * q[3]) for q in shards if np.hypot(q[0], q[1]) < 34 and river(q[0], q[1]) > .1]
    ground = lambda x, z: snowfield(x, z, drifts)

    parts = {}; get = lambda k: parts.setdefault(k, Part()); lamps = []

    def put(name, x, z, yaw=0., scale=1., lift=0., into='station'):
        m = props[name]; p = m['pos'].reshape(-1, 3) * scale; rows = m['mat'].reshape(-1, 2)
        y = WATER if name == 'ship' else float(ground(x, z)) + lift
        if name == 'hut': # Stilts even out the slope; the steps meet the snow in front.
            y = float(ground(*(np.array([x, z]) + turn([.25, 0, 5.7], yaw)[[0, 2]]))) + .02
        at = np.array([x, y, z])
        n = turn(m['nor'].reshape(-1, 3), yaw); kind = rows[:, 0]
        col = np.concatenate([np.sqrt(m['col'].reshape(-1, 3)), kind[:, None] / 15], 1)
        get(into).add(turn(p, yaw) + at, n, col, np.clip(np.abs(rows[:, 1]), 0, 1), m['uv'].reshape(-1, 2))
        for q, power, facing in LAMPS.get(name, []):
            lamps.append((turn(np.array(q) * scale, yaw) + at, power * scale ** 2, None if facing is None else turn(np.array(facing, float) / np.linalg.norm(facing), yaw)))

    for item in station:
        put(*item, into='station' if item[2] < -1 and item[1] > 0 and not (item[0] == 'hut') else 'yard')
    for item in camp:
        put(*item, into='camp')
    for i, (x, z) in enumerate(markers):
        put('marker', x, z, -.42 + .3 * np.sin(i * 2.4), 1. + .1 * np.sin(i), 0, 'station' if z < 0 and x > 0 else 'camp' if z < 0 else 'ship')
    for i, (x, z) in enumerate(stakes):
        put('stake', x, z, i * 1.3, 1., -.15 - .12 * (i % 4), 'camp' if x < 0 else 'yard')
    put('ship', *SHIP, into='ship')

    def grow(result, into, at=(0, 0, 0), yaw=0., scale=1., lean=None, crease=38., round_=.8):
        v, f, white, dense = result
        if lean is not None:
            v = tilt(v, *lean); dense = None if dense is None else tilt(dense, *lean)
        p, n, w = ice.soup(v, f, white, white, crease, dense, round_)
        get(into).add(turn(p * scale, yaw) + np.array(at), turn(n, yaw), np.concatenate([np.ones((len(p), 3)), w[:, None]], 1), np.full(len(p), scale))
    print('glacier', flush=True); front = ice.glacier(7000); grow(front, 'ice_front')
    v = ice.icicles(front[0], corner_normals(front), front[2], 60, 3, (1.2, 4.2), 5)
    grow((v[0], v[1], np.zeros(len(v[0])), None), 'ice_front')
    for s in (-1, 1):
        grow(ice.flank(s, 1500), 'ice_front')
    print('cliff', flush=True); wall, fall = ice.cliff(5600, 2400); grow(wall, 'ice_left'); grow(fall, 'ice_left', crease=70)
    v = ice.icicles(wall[0], corner_normals(wall), wall[2], 130, 5, (.35, 1.5)); grow((v[0], v[1], np.zeros(len(v[0])), None), 'ice_left')
    slabs = [ice.slab(i + 1, (1.55 + .2 * (i % 3), .24 + .08 * (i % 2), 1.3 + .25 * (i % 2)), triangles=n) for n in (120, 52) for i in range(6)]
    for x, z, k, scale, yaw, up in shards:
        near = np.hypot(x, z) < 16; base = float(ground(x, z)); a = yaw * 1.7
        where = 'ice_near' if z < -1 else 'ice_rear' if z > 14 else 'ice_side'
        grow(slabs[k + 6 * (np.hypot(x, z) > 27)], where, (x, base + .26 * scale * np.sin(up) - .07 * scale, z), yaw, scale, ((np.cos(a), 0, np.sin(a)), up), crease=30., round_=.45)
    lumps = [ice.block(i + 11, 1.0 + .2 * (i % 2), 1.8 + .5 * (i % 3), triangles=n) for n in (440, 230) for i in range(4)]
    for x, z, k, scale, yaw in blocks:
        grow(lumps[k + 4 * (np.hypot(x, z) > 24)], 'ice_near' if z < -1 else 'ice_rear' if z > 14 else 'ice_side', (x, float(ground(x, z)) - .1 * scale, z), yaw, scale)
    bergs = [ice.berg(i + 21, triangles=640) for i in range(3)]
    for x, z, k, scale, yaw, where in [(-24, 41, 0, .95, .3, 'ice_rear'), (33, 38, 1, 1.1, 2., 'ice_rear'), (-41, 63, 2, 1.5, 4., 'ice_rear'), (50, 66, 0, 1.7, 1., 'ice_rear'), (-13, 88, 1, 1.4, 5., 'ice_rear'),
                                       (36, -29, 2, 1.0, 1.2, 'ice_near'), (42, -4, 0, 1.15, 3.6, 'ice_near'), (34, 16, 1, .75, .8, 'ice_side'), (45, -58, 1, 1.7, 2.6, 'ice_front'), (-46, -62, 0, 1.7, .6, 'ice_front')]:
        grow(bergs[k], where, (x, float(ground(x, z)) - .3, z), yaw, scale)

    # Snowfield. Lines crowd where the player can look down on them.
    half = [0, 2.6, 4.1, 4.7, 5.2, 5.7, 6.2, 6.8, 7.5, 8.2, 9, 10.0, 11.3, 12.8, 14.6, 17, 20, 24, 29, 36, 46, 62, 90, 135, 205]
    xs = np.array([-v for v in half[:0:-1]] + half)
    zs = [0.]
    while zs[-1] < 205:
        zs.append(zs[-1] + .95 + .0105 * max(0, zs[-1] - 9) ** 1.55 * .75)
    zs = np.array([-v for v in zs[:0:-1]] + zs)
    for name, rows in (('snow_front', zs[zs < 2.]), ('snow_rear', zs[zs > -.01])):
        X, Z = np.meshgrid(xs, rows); Y = ground(X, Z); e = .12
        nx = (ground(X + e, Z) - ground(X - e, Z)) / (2 * e); nz = (ground(X, Z + e) - ground(X, Z - e)) / (2 * e)
        N = np.stack([-nx, np.ones_like(nx), -nz], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True)
        P = np.stack([X, Y, Z], -1); a, b = P.shape[:2]; i = np.arange(a * b).reshape(a, b)
        q = [i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]]
        flip = ((np.arange(a - 1)[:, None] + np.arange(b - 1)[None]) % 2).astype(bool)
        t1 = np.where(flip[..., None], np.stack([q[0], q[1], q[2]], -1), np.stack([q[0], q[1], q[3]], -1)); t2 = np.where(flip[..., None], np.stack([q[0], q[2], q[3]], -1), np.stack([q[1], q[2], q[3]], -1))
        f = np.concatenate([t1.reshape(-1, 3), t2.reshape(-1, 3)]).ravel()
        get(name).add(P.reshape(-1, 3)[f], N.reshape(-1, 3)[f], np.ones((len(f), 4)), np.zeros(len(f)))
    return {k: v.done() for k, v in parts.items()}, lamps, ground


def corner_normals(result):
    v, f = result[:2]; n = np.zeros_like(v); a = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for i in range(3):
        np.add.at(n, f[:, i], a)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)


# ---- Light ---------------------------------------------------------------------------------
class Tracer:
    def __init__(self, tris):
        self.scene = rtcore_scene.EmbreeScene(); self.mesh = TriangleMesh(self.scene, tris.astype(np.float32))

    def blocked(self, o, d, far):
        out = np.empty(len(o), bool)
        for i in range(0, len(o), 1 << 20):
            t = self.scene.run(o[i:i + (1 << 20)].astype(np.float32), d[i:i + (1 << 20)].astype(np.float32), query='DISTANCE')
            out[i:i + (1 << 20)] = t < (far[i:i + (1 << 20)] if np.ndim(far) else far)
        return out

    def distance(self, o, d):
        return self.scene.run(o.astype(np.float32), d.astype(np.float32), query='DISTANCE')


def frame(n):
    a = np.where(np.abs(n[:, 1:2]) > .9, [[1., 0, 0]], [[0, 1., 0]]); t = np.cross(a, n); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    return t, np.cross(n, t)


def sky(tr, p, n, rays, reach=60.):
    """Cosine-weighted share of open sky. Near hits count fully, far ones only in part."""
    t, b = frame(n); total = np.zeros(len(p)); o = p + n * .03; r = np.random.default_rng(2); spin = r.uniform(0, 6.28, len(p))
    for i in range(rays):
        u = (i + .5) / rays; a = i * 2.399963 + spin; q = np.sqrt(u)
        d = t * (q * np.cos(a))[:, None] + b * (q * np.sin(a))[:, None] + n * np.sqrt(1 - u)
        hit = tr.distance(o, d); up = d[:, 1]
        total += np.where(hit < reach, .38 * ss(2, reach, hit), 1.) * np.where(up < 0, .55, 1.)
    return total / rays


def curtain(tr, p, n, rays, spread=.17):
    """How much of the brightest part of the aurora can be seen: a tall soft source around KEY."""
    side = np.cross([0, 1, 0], KEY); side /= np.linalg.norm(side); up = np.cross(KEY, side); total = np.zeros(len(p)); o = p + n * .03 + KEY * .02
    r = np.random.default_rng(3); jitter = r.uniform(0, 1, len(p))
    for i in range(rays):
        a = 2 * np.pi * ((i * .618034 + jitter) % 1); q = np.sqrt((i + .5) / rays) * spread
        d = KEY + side * (q * np.cos(a))[:, None] * .8 + up * (q * np.sin(a))[:, None] * 1.5
        total += ~tr.blocked(o, d / np.linalg.norm(d, axis=1, keepdims=True), FAR)
    return total / rays


def warm(tr, p, n, lamps, wrap=.12, shadow=3):
    total = np.zeros(len(p)); r = np.random.default_rng(5)
    for at, power, facing in lamps:
        idx = np.flatnonzero(((p - at) ** 2).sum(1) < 380 * max(1, power / 5))
        if not len(idx):
            continue
        d = at - p[idx]; l = np.linalg.norm(d, axis=1); d /= l[:, None]
        e = np.clip((np.einsum('ij,ij->i', d, n[idx]) + wrap) / (1 + wrap), 0, 1) * power / (l * l + .7)
        if facing is not None:
            e *= np.clip(-(d @ facing), 0, 1) ** .8
        keep = e > .002; idx, e = idx[keep], e[keep]
        if not len(idx):
            continue
        seen = np.zeros(len(idx)); o = p[idx] + n[idx] * .03
        for i in range(shadow):
            q = at + r.normal(0, .11, 3); v = q - o; l = np.linalg.norm(v, axis=1)
            seen += ~tr.blocked(o, v / l[:, None], l - .34)
        total[idx] += e * seen / shadow
    return total


def unique(p, n):
    key = np.round(np.concatenate([p * 500, n * 30], 1)).astype(np.int64)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return first, back.ravel()


def main():
    parts, lamps, ground = build()
    for name, q in parts.items():
        print(f'{name:12s}{len(q.p) // 3:7d} triangles', flush=True)
    solid = [q.p[~np.repeat(np.isin(np.round(q.c[::3, 3] * 15), [3, 4, 7]) & (not name.startswith(('ice', 'snow'))), 3)] for name, q in parts.items()]
    tr = Tracer(np.concatenate(solid).reshape(-1, 3, 3)); core = Tracer(np.concatenate([q.p for n, q in parts.items() if n.startswith('ice')]).reshape(-1, 3, 3))
    out = {}
    for name, q in parts.items():
        first, back = unique(q.p, q.n); p, n = q.p[first], q.n[first]
        a = sky(tr, p, n, 24 if DRAFT else 96); k = curtain(tr, p, n, 8 if DRAFT else 32); w = warm(tr, p, n, lamps)
        extra = q.l
        if name.startswith('ice'): # Thickness: how much ice lies behind the surface, along a few inward rays.
            t = np.zeros(len(p))
            for d in (-n, -n + [.5, -.2, .3], -n + [-.4, .2, -.5]):
                d = d / np.linalg.norm(d, axis=1, keepdims=True); t += np.minimum(core.distance(p - n * .04, d), 12)
            extra = (1 - np.exp(-t / 3 / 1.6))[back]
        out[name] = np.stack([a[back], k[back], np.sqrt(np.clip(w / 4, 0, 1))[back], extra], 1)
        print('lit', name, flush=True)
    write(*sectors(parts, out))
    if '--no-map' not in sys.argv:
        ground_map(tr, lamps, ground, Tracer(np.concatenate([q.p for n, q in parts.items() if n.startswith('snow')]).reshape(-1, 3, 3)))


def ground_map(tr, lamps, ground, land):
    w, h = (512, 768) if DRAFT else (1024, 1536)
    x = LOW[0] + (np.arange(w) + .5) / w * (HIGH - LOW)[0]; z = LOW[1] + (np.arange(h) + .5) / h * (HIGH - LOW)[1]
    def surface(xs, zs):
        X, Z = np.meshgrid(xs, zs); Y = ground(X, Z); e = .1
        N = np.stack([-(ground(X + e, Z) - ground(X - e, Z)) / (2 * e), np.ones_like(X), -(ground(X, Z + e) - ground(X, Z - e)) / (2 * e)], -1)
        N /= np.linalg.norm(N, axis=-1, keepdims=True)
        # The mesh is coarser than the formula: stand on the mesh, or the light would be read below it.
        o = np.stack([X, np.full_like(X, 60.), Z], -1).reshape(-1, 3); Y = np.maximum(Y.ravel(), 60 - land.distance(o, np.tile([[0., -1, 0]], (len(o), 1))))
        return np.stack([X.ravel(), Y + .035, Z.ravel()], -1), N.reshape(-1, 3)
    p, n = surface(x, z)
    key = gaussian_filter(curtain(tr, p, n, 6 if DRAFT else 24).reshape(h, w), .8)
    lamp = gaussian_filter(warm(tr, p, n, lamps, shadow=2 if DRAFT else 5).reshape(h, w), .8)
    p, n = surface(x.reshape(-1, 2).mean(1), z.reshape(-1, 2).mean(1))
    open_ = zoom(gaussian_filter(sky(tr, p, n, 16 if DRAFT else 64, 30.).reshape(h // 2, w // 2), .8), 2, order=1)
    X, Z = np.meshgrid(x, z); worn = prints(X, Z)
    rgb = np.stack([key, np.clip(open_ * worn, 0, 1), np.sqrt(np.clip(lamp / 4, 0, 1))], -1)
    Image.fromarray(np.uint8(np.round(np.clip(rgb, 0, 1) * 255))).save(ROOT / 'public/environments/aurora/ground.webp', quality=90, method=6)
    print('ground map', rgb.reshape(-1, 3).mean(0))


def path_frame(X, Z, pts):
    """Distance along and across a polyline, for points near it."""
    along, across = np.zeros_like(X), np.full_like(X, 99.); run = 0
    for a, b in zip(pts[:-1], pts[1:]):
        a, b = np.array(a, float), np.array(b, float); d = b - a; l = np.linalg.norm(d); d /= l
        s = np.clip((X - a[0]) * d[0] + (Z - a[1]) * d[1], 0, l); c = (X - a[0]) * -d[1] + (Z - a[1]) * d[0]
        gapx = np.hypot(X - a[0] - s * d[0], Z - a[1] - s * d[1]); take = gapx < np.abs(across)
        along = np.where(take, run + s, along); across = np.where(take, np.where(c < 0, -gapx, gapx), across); run += l
    return along, across


def curve(pts, n=40):
    t = np.linspace(0, 1, n); p = np.array(pts, float); k = len(p) - 1
    from math import comb
    return sum(comb(k, i) * (1 - t)[:, None] ** (k - i) * t[:, None] ** i * p[i] for i in range(k + 1))


def prints(X, Z):
    """Trodden paths, single footprints and the carrier's tracks, as darkening of the snow."""
    land = ss(.2, .8, river(X, Z)); m = np.ones_like(X)
    for pts in ([(CARRIER[0] + .9, CARRIER[1] - 2.6), (13, -27), (17, -34), (30, -44)], [(CARRIER[0] - 1, CARRIER[1] + 3), (6.8, -9), (13, 1.5), (18, 12), (34, 20)]):
        s, c = path_frame(X, Z, curve(pts)); rut = np.exp(-((np.abs(c) - .98) / .30) ** 4)
        m *= 1 - rut * (.30 + .16 * (np.sin(s * 2 * np.pi / .34) > 0))
        m *= 1 + .10 * np.exp(-((np.abs(np.abs(c) - .98) - .42) / .10) ** 2)
    walks = [[(10.9, -4.1), (8, -3), (6.6, -.6)], [(11.0, -4.4), (11, -12), (16.6, -20.4)], [(11.2, -3.6), (13, 2.6), (22.4, 3.2)], [(-6.6, -1.6), (-8.8, -2.6), (-10.4, -3.0)], [(-10.4, -3.2), (-10.9, -1.6), (-10.9, .4)], [(-11.0, -4.6), (-13, -8), (-16.0, -9.4)], [(9.6, 3.2), (8, 9), (10.8, 13.5)]]
    for k, pts in enumerate(walks):
        s, c = path_frame(X, Z, curve(pts)); c = c + .10 * np.sin(s * 1.1 + k)
        for i, off in enumerate((-.17, .17, -.42, .40)):
            step = ((s + (i % 2) * .37 + (i > 1) * .2) % .74) - .37
            m *= 1 - .42 * np.exp(-((step / .155) ** 4 + ((c - off) / .085) ** 4)) * (i < 2 or k < 5)
        m *= 1 - .10 * np.exp(-(c / .55) ** 4)
    return 1 - (1 - m) * land


def sectors(parts, baked):
    """Ice and snow leave as wedges around the player, near and far, so a headset draws only what it faces."""
    named, light = {}, {}
    for name in parts:
        if not name.startswith(('ice', 'snow')):
            named[name], light[name] = parts[name], baked[name]
    for kind in ('ice', 'snow'):
        group = [n for n in parts if n.startswith(kind)]; q = Part(); b = np.concatenate([baked[n] for n in group])
        for n in group:
            q.add(parts[n].p, parts[n].n, parts[n].c, parts[n].l, parts[n].uv)
        q.done(); mid = q.p.reshape(-1, 3, 3).mean(1); r = np.hypot(mid[:, 0], mid[:, 2])
        wedge = np.round(np.degrees(np.arctan2(mid[:, 0], -mid[:, 2])) / 60).astype(int) % 6 + 6 * ((r > 30) if kind == 'ice' else 0)
        for w in np.unique(wedge):
            take = np.repeat(wedge == w, 3); s = Part(); s.add(q.p[take], q.n[take], q.c[take], q.l[take], q.uv[take])
            named[f'{kind}_{w}'], light[f'{kind}_{w}'] = s.done(), b[take]
    return named, light


# ---- glTF ----------------------------------------------------------------------------------
def write(parts, baked):
    blob, views, access, meshes, nodes = bytearray(), [], [], [], []
    def store(data, kind, ctype, norm=False, target=34962, bounds=None):
        while len(blob) % 4:
            blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=data.nbytes, target=target, **({'byteStride': data.strides[0]} if target == 34962 else {}))); blob.extend(data.tobytes())
        a = dict(bufferView=len(views) - 1, componentType=ctype, count=len(data), type=kind, **({'normalized': True} if norm else {}))
        if bounds:
            a['min'], a['max'] = bounds
        access.append(a); return len(access) - 1
    total = 0
    for name, q in parts.items():
        # Wedges of one surface share a grid, or their common edge would open into a line of dark pixels.
        kin = [r.p for n, r in parts.items() if n.split('_')[0] == name.split('_')[0]]; lo, hi = np.min([r.min(0) for r in kin], 0), np.max([r.max(0) for r in kin], 0)
        mid = (lo + hi) / 2; size = float((hi - lo).max() / 2 * 1.0001)
        P = np.zeros((len(q.p), 4), np.int16); P[:, :3] = np.round((q.p - mid) / size * 32767)
        N = np.zeros((len(q.p), 4), np.int8); N[:, :3] = np.round(q.n * 127)
        C = np.uint8(np.round(np.clip(q.c, 0, 1) * 255)); B = np.uint8(np.round(np.clip(baked[name], 0, 1) * 255))
        U = np.round(np.clip(q.uv, -60, 60) * 500).astype(np.int16)
        rows = np.concatenate([P.view(np.uint8), N.view(np.uint8), C, B, U.view(np.uint8)], 1)
        rows, back = np.unique(rows, axis=0, return_inverse=True); f = back.reshape(-1, 3)
        f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        # Order vertices by first use, so neighbours stay close in memory.
        _, first = np.unique(f.ravel(), return_index=True); order = f.ravel()[np.sort(first)]; new = np.empty(len(rows), np.int64); new[order] = np.arange(len(order)); rows = rows[order]; f = new[f]
        P = np.ascontiguousarray(rows[:, :8]).view(np.int16); lo, hi = P[:, :3].min(0).tolist(), P[:, :3].max(0).tolist()
        col = lambda a, b, t: np.ascontiguousarray(rows[:, a:b]).view(t)
        attr = {'POSITION': store(P, 'VEC3', 5122, True, bounds=(lo, hi)), 'NORMAL': store(col(8, 12, np.int8), 'VEC3', 5120, True), 'COLOR_0': store(col(12, 16, np.uint8), 'VEC4', 5121, True), '_BAKE': store(col(16, 20, np.uint8), 'VEC4', 5121, True)}
        if not name.startswith(('ice', 'snow')):
            attr['_CHART'] = store(col(20, 24, np.int16), 'VEC2', 5122, True)
        idx = f.ravel().astype(np.uint16 if len(rows) < 65536 else np.uint32)
        i = store(idx[:, None], 'SCALAR', 5123 if idx.dtype == np.uint16 else 5125, target=34963)
        meshes.append(dict(name=name, primitives=[dict(attributes=attr, indices=i)])); nodes.append(dict(name=name, mesh=len(meshes) - 1, translation=mid.tolist(), scale=[size] * 3)); total += len(f)
        print(f'{name:12s}{len(f):7d} triangles{len(rows):7d} vertices')
    while len(blob) % 4:
        blob.append(0)
    doc = json.dumps(dict(asset=dict(version='2.0', generator='art/env/aurora/bake.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
                          accessors=access, bufferViews=views, buffers=[dict(byteLength=len(blob))]), separators=(',', ':')).encode()
    doc += b' ' * (-len(doc) % 4)
    out = ROOT / 'public/models/env/aurora/scenery.glb'
    out.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(doc) + len(blob)) + struct.pack('<I4s', len(doc), b'JSON') + doc + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print('total', total, 'triangles', round(out.stat().st_size / 1e6, 2), 'MB')


if __name__ == '__main__':
    main()
