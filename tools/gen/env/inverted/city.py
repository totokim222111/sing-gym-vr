"""Ray-trace the hanging city that lies behind the modelled towers, by day and by night, as the player's eye sees it.

node art/env/inverted/city.mjs            writes the plan (.local/inverted-city.json)
python tools/gen/env/inverted/city.py     traces it into .local/inverted-city-*.npz (about four minutes; --draft: half a minute)
prepare.py turns that into the pictures the game loads. The facades follow the same rules as world.ts.
"""
from pathlib import Path
import json
import os
import sys
import time

os.environ.setdefault('NUMBA_NUM_THREADS', '3')
import numpy as np
from numba import njit, prange

ROOT = Path(__file__).resolve().parents[4]
PLAN = json.loads((ROOT / 'src/environments/inverted/plan.json').read_text())
BAND = json.loads((ROOT / 'src/environments/zenithBands.json').read_text())['inverted']
DRAFT = '--draft' in sys.argv
SPP = 4 if DRAFT else 20
SCALE = .5 if DRAFT else 1
CAP = 1920
EYE = np.array([0., 1.6, 0.])
TOP = float(PLAN['ceiling'])
CELL, HALF = 24., 1728.
CITY_SUN = np.array(PLAN['citySun']) / np.linalg.norm(PLAN['citySun'])
TINTS = np.array([[0xd9, 0xd3, 0xc6], [0xc3, 0xc9, 0xcf], [0xcf, 0xc3, 0xae], [0xae, 0xb7, 0xc0], [0xe2, 0xdd, 0xd2], [0xb9, 0xb3, 0xa8]]) / 255.
TINTS = np.where(TINTS <= .04045, TINTS / 12.92, ((TINTS + .055) / 1.055) ** 2.4)


def load():
    data = json.loads((ROOT / '.local/inverted-city.json').read_text())
    prims = np.array(data['solids'], dtype=np.float64)          # shape x z hw hd y0 y1 style tint seed near top
    trees = np.array(data['trees'], dtype=np.float64)
    t = np.zeros((len(trees), prims.shape[1]))
    t[:, 0], t[:, 1], t[:, 2], t[:, 3], t[:, 4] = 2, trees[:, 0], trees[:, 1], trees[:, 2], trees[:, 2]
    t[:, 5], t[:, 6] = TOP - trees[:, 2] * 2.7, TOP
    t[:, 9] = np.modf(trees[:, 0] * 7.13 + trees[:, 1] * 3.77)[0] % 1
    prims = np.concatenate([prims, t])
    n = int(2 * HALF / CELL)
    lists = [[] for _ in range(n * n)]
    low = np.full(n * n, TOP)
    for i, p in enumerate(prims):
        a, b = (int(np.clip((p[1] + s * p[3] + HALF) // CELL, 0, n - 1)) for s in (-1, 1))
        c, d = (int(np.clip((p[2] + s * p[4] + HALF) // CELL, 0, n - 1)) for s in (-1, 1))
        for k in range(c, d + 1):
            for j in range(a, b + 1):
                lists[k * n + j].append(i)
                low[k * n + j] = min(low[k * n + j], p[5])
    start = np.zeros(n * n + 1, np.int64)
    start[1:] = np.cumsum([len(q) for q in lists])
    flat = np.array([i for q in lists for i in q], np.int64)
    streets = [np.array(data[k], dtype=np.float64) for k in ('columns', 'rows')]
    parks = np.array(data['parks'], dtype=np.float64)
    return prims, start, flat, low, n, *streets, parks


@njit(cache=False, fastmath=True)
def trace(P, start, flat, low, n, ox, oy, oz, dx, dy, dz, limit, skip_near, any_hit):
    """Nearest solid: distance, index and which face (0 x, 1 y, 2 z, 3 round side, 4 ball)."""
    best, hit, face = limit, -1, 0
    ix = 1 / dx if abs(dx) > 1e-9 else 1e9
    iy = 1 / dy if abs(dy) > 1e-9 else 1e9
    iz = 1 / dz if abs(dz) > 1e-9 else 1e9
    t = 0.
    if oy < 28 and dy > 0:
        t = (28 - oy) * iy
    gx, gz = int((ox + dx * t + HALF) // CELL), int((oz + dz * t + HALF) // CELL)
    sx, sz = (1 if dx > 0 else -1), (1 if dz > 0 else -1)
    while t < best:
        if gx < 0 or gz < 0 or gx >= n or gz >= n:
            break
        tx = ((gx + (sx > 0)) * CELL - HALF - ox) * ix
        tz = ((gz + (sz > 0)) * CELL - HALF - oz) * iz
        out = min(tx, tz)
        c = gz * n + gx
        if max(oy + dy * t, oy + dy * min(out, best)) >= low[c]:
            for q in range(start[c], start[c + 1]):
                p = P[flat[q]]
                if skip_near and p[10] > .5:
                    continue
                if p[0] < .5:
                    a, b = (p[1] - p[3] - ox) * ix, (p[1] + p[3] - ox) * ix
                    x0, x1 = min(a, b), max(a, b)
                    a, b = (p[5] - oy) * iy, (p[6] - oy) * iy
                    y0, y1 = min(a, b), max(a, b)
                    a, b = (p[2] - p[4] - oz) * iz, (p[2] + p[4] - oz) * iz
                    z0, z1 = min(a, b), max(a, b)
                    near, far = max(x0, y0, z0), min(x1, y1, z1)
                    if near < far and 1e-3 < near < best:
                        best, hit = near, flat[q]
                        face = 0 if near == x0 else 1 if near == y0 else 2
                elif p[0] < 1.5:
                    X, Z = ox - p[1], oz - p[2]
                    A = dx * dx + dz * dz
                    B, C = X * dx + Z * dz, X * X + Z * Z - p[3] * p[3]
                    D = B * B - A * C
                    if D <= 0:
                        continue
                    r = D ** .5
                    c0, c1 = (-B - r) / A, (-B + r) / A
                    a, b = (p[5] - oy) * iy, (p[6] - oy) * iy
                    y0, y1 = min(a, b), max(a, b)
                    near, far = max(c0, y0), min(c1, y1)
                    if near < far and 1e-3 < near < best:
                        best, hit, face = near, flat[q], (3 if near == c0 else 1)
                else:
                    X, Y, Z = ox - p[1], oy - (TOP - 1.7 * p[3]), oz - p[2]
                    B, C = X * dx + Y * dy + Z * dz, X * X + Y * Y + Z * Z - p[3] * p[3]
                    D = B * B - C
                    if D > 0:
                        near = -B - D ** .5
                        if 1e-3 < near < best:
                            best, hit, face = near, flat[q], 4
                if any_hit and hit >= 0:
                    return best, hit, face
        if out >= best:
            break
        t = out
        if tx < tz:
            gx += sx
        else:
            gz += sz
    return best, hit, face


@njit(fastmath=True)
def hash2(a, b):
    v = np.sin(a * 127.1 + b * 311.7) * 43758.5453
    return v - np.floor(v)


@njit(fastmath=True)
def noise2(x, z):
    i, k = np.floor(x), np.floor(z)
    a, c = x - i, z - k
    a, c = a * a * (3 - 2 * a), c * c * (3 - 2 * c)
    p = hash2(i, k) * (1 - a) + hash2(i + 1, k) * a
    q = hash2(i, k + 1) * (1 - a) + hash2(i + 1, k + 1) * a
    return p + (q - p) * c


@njit(fastmath=True)
def smooth(a, b, x):
    t = min(1., max(0., (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


@njit(fastmath=True)
def street(v, lines):
    """Signed place in the street pattern: (in a street, distance from its middle, half width)."""
    if v < lines[0, 0]:
        return True, v, lines[0, 0]
    for i in range(len(lines) - 1):
        if v < lines[i, 1]:
            return False, min(v - lines[i, 0], lines[i, 1] - v), 0.
        if v < lines[i + 1, 0]:
            mid = .5 * (lines[i, 1] + lines[i + 1, 0])
            return True, v - mid, .5 * (lines[i + 1, 0] - lines[i, 1])
    return False, 20., 0.


@njit(fastmath=True)
def ground(x, z, dist, columns, rows, parks, out):
    """Albedo of the city ground in out[0:3], street lamps and car lights at night in out[3:6], out[6] = 1 on water."""
    out[:] = 0
    ax, az = abs(x), abs(z + 92)
    sx, mx, hx = street(ax, columns)
    sz, mz, hz = street(az, rows)
    n = noise2(x * .5, z * .5) - .5
    w = noise2(x * .045 + 9, z * .045) - .5
    warm = 0.
    round_ = (x * x + (z + 92) ** 2) ** .5
    shore = x - (-88 + 62 * np.sin((z + 95) / 150))
    lake = (((x - 90) / 33) ** 2 + ((z + 62) / 41) ** 2) ** .5 + .05 * np.sin(np.arctan2(z + 62, x - 90) * 3 + 1)
    bridge = abs(shore) < 32 and sz and hz > 5.5 and abs(mz) < hz - 1
    park = False
    if ax < 130 and ax > 52 and x > 0 and -122 < z < -8:
        park = True
    for i in range(len(parks)):
        q = parks[i]
        if q[0] < x < q[1] and q[2] < z < q[3]:
            park = True
            break
    r, g, b = .30, .29, .27
    if (abs(shore) < 19 or lake < 1) and not bridge:
        deep = smooth(19, 9, abs(shore)) if abs(shore) < 19 else smooth(1, .7, lake)
        ripple = noise2(x * .8, z * .33) - .5
        r, g, b = .035 + .03 * ripple, .150 - .05 * deep + .07 * ripple, .235 - .05 * deep + .10 * ripple
        out[6] = 1
    elif round_ < 47:
        ring = round_ / 4.7
        k = np.floor(ring)
        ang = np.arctan2(z + 92, x) * (6 + 2 * k)
        tile = hash2(k, np.floor(ang * 1.9))
        base = .43 if int(k) % 2 == 0 else .27
        r, g, b = base * (.9 + .2 * tile), base * (.88 + .2 * tile), base * (.83 + .2 * tile)
        if ring - k < .06:
            r, g, b = .17, .17, .17
        if 36 < round_ < 44.5 and np.sin(np.arctan2(z + 92, x) * 10) > .25:
            r, g, b = .13 + .05 * n, .21 + .06 * n, .065
        warm = .30 + 1.5 * np.exp(-((ring - k - .5) * 3) ** 2) * (np.cos(ang) > .8)
    elif (abs(shore) < 28 or (park and lake < 1.10)) and not bridge:
        r, g, b = .44 + .05 * n, .42 + .05 * n, .37 + .05 * n
        edge = abs(shore)
        if abs(edge - 23.5) < 1.6 and np.sin(z * .7) > -.4:
            r, g, b = .14 + .06 * n, .22 + .06 * n, .07
        if hash2(np.floor(z / 11), np.sign(shore)) > .1:
            warm = 1.7 * np.exp(-((edge - 20.6) ** 2 + ((z / 11) % 1 * 11 - 5.5) ** 2) / 9)
    elif sx or sz or bridge:
        main = ax < 14
        r = g = b = .115 + .05 * w + .025 * n
        b += .012
        along, across, half = (z, mx, hx) if sx and not (sz and hz > hx) else (x, mz, hz)
        if main and not (sz and hz > 9):
            along, across, half = z, x, 14.
        cross = sx and sz
        lanes = abs(across)
        if lanes > half - 2.4 and not cross:
            r, g, b = .37 + .06 * n, .36 + .06 * n, .335 + .06 * n
        elif main and lanes < 4.6 and not cross:
            r, g, b = .125 + .05 * n, .20 + .07 * n, .06
            if lanes > 4.2:
                r = g = b = .40
        elif not cross:
            lane = (lanes - (4.6 if main else 0)) % 3.3
            if lane < .16 and (along * .125) % 1 < .5 and dist < 700:
                r = g = b = .52
            if not main and lanes < .16:
                r, g, b = .50, .44, .25
        if not cross and not main:
            pass
        if not cross and dist < 700:                             # Crosswalks at the mouths of the streets.
            to = az if along == z else ax
            lines = rows if along == z else columns
            inside, gap, wide = street(to, lines)
            if not inside and 1.2 < gap < 4.2 and lanes < half - 2.6 and (across * .8) % 1 < .5:
                r = g = b = .50
        warm = .13 if half < 7 else .20
        spot = (along / 17) % 1 * 17 - 8.5
        warm += (1.7 if half > 9 else 1.25) * np.exp(-(spot * spot) / 11 - (lanes - half + 2) ** 2 / 13)
        if dist > 300 and lanes < half - 2.4:                    # Far traffic. The near cars are real and move.
            lane = np.floor((across + half) / 3.3)
            place = along / 13 + hash2(lane, half) * 7
            here = hash2(np.floor(place), lane)
            if here > .45 and .2 < place % 1 < .45:
                if across > 0:
                    out[3], out[4], out[5] = 2.6, 2.3, 1.8
                else:
                    out[3], out[4], out[5] = 1.9, .22, .10
                if dist < 900:
                    r = g = b = .30 + .4 * hash2(np.floor(place), 3.)
    elif park:
        r, g, b = .135 + .07 * w + .04 * n, .225 + .10 * w + .06 * n, .062 + .02 * n
        path = abs(np.sin(x * .061 + 1.7 * np.sin(z * .043)) + np.cos(z * .071 + 1.1 * np.sin(x * .05)))
        if path < .11:
            r, g, b = .43, .39, .31
            if (x * .09 + z * .07) % 1 < .12:
                warm = 1.4
    else:
        edge = min(mx, mz)
        if edge < 2.0:
            r, g, b = .40 + .05 * n, .39 + .05 * n, .36 + .05 * n
            warm = .30
        else:
            joint = (ax * .5) % 1 < .05 or (az * .5) % 1 < .05
            v = (.30 + .05 * w) * (.8 if joint else 1.)
            r, g, b = v, v * .97, v * .9
            warm = .16
    out[0], out[1], out[2] = r, g, b
    out[3] += warm * r * 1.55 + warm * .05
    out[4] += warm * g * .95 + warm * .030
    out[5] += warm * b * .48 + warm * .012


# bay, floor, glass from-to across, glass from-to down
FACADES = np.array([[1.5, 3.9, .05, .95, .24, .97], [3.1, 3.5, .20, .80, .22, .80], [6.2, 3.8, .015, .985, .30, .86], [1.35, 3.9, .30, 1., .10, 1.], [1, 1, 2, 2, 2, 2]])


@njit(fastmath=True)
def around(dy, s, night):
    """What a pane or an open hemisphere sees: cloud below, city above, haze between. s = cosine to the sun over the plan."""
    warm = max(0., s) ** 3
    if night:
        h = (.030, .042, .075)
        k = (.035, .046, .078) if dy < 0 else (.16, .115, .075)
    else:
        h = (.50 + .42 * warm, .62 + .16 * warm, .80 - .20 * warm)
        k = (1.12 + .14 * warm, 1.10 + .06 * warm, 1.10 - .10 * warm) if dy < 0 else (.27, .31, .36)
    t = smooth(0., .45, abs(dy))
    return h[0] + (k[0] - h[0]) * t, h[1] + (k[1] - h[1]) * t, h[2] + (k[2] - h[2]) * t


@njit(parallel=True, fastmath=True)
def render(dirs, P, start, flat, low, n, columns, rows, parks, sun, spp, right, up, tints, facades):
    """dirs: centre of each pixel; right, up: its width and height as direction steps."""
    count = len(dirs)
    day, night = np.zeros((count, 3), np.float32), np.zeros((count, 3), np.float32)
    seen = np.zeros((count, 2), np.float32)                      # Covered by the city; and how much of that is not haze.
    flatsun = 1 / (sun[0] ** 2 + sun[2] ** 2) ** .5
    side = int(spp ** .5)
    for i in prange(count):
        g = np.zeros(7)
        if dirs[i, 1] < -.02:
            continue
        for s in range(spp):
            jx, jy = ((s % side) + np.random.random()) / side - .5, ((s // side) % side + np.random.random()) / side - .5
            jx, jy = jx * 1.15, jy * 1.15
            dx = dirs[i, 0] + right[i, 0] * jx + up[i, 0] * jy
            dy = dirs[i, 1] + right[i, 1] * jx + up[i, 1] * jy
            dz = dirs[i, 2] + right[i, 2] * jx + up[i, 2] * jy
            l = 1 / (dx * dx + dy * dy + dz * dz) ** .5
            dx, dy, dz = dx * l, dy * l, dz * l
            if dy < .012:
                continue
            roof = (TOP - 1.6) / dy
            t, hit, face = trace(P, start, flat, low, n, 0., 1.6, 0., dx, dy, dz, roof, True, False)
            x, y, z = dx * t, 1.6 + dy * t, dz * t
            if max(abs(x), abs(z)) > HALF - 30:
                continue
            nx, ny, nz = 0., -1., 0.
            r = gg = b = er = eg = eb = 0.
            glass = lit = 0.
            water = False
            if hit < 0:
                ground(x, z, t, columns, rows, parks, g)
                r, gg, b, er, eg, eb = g[0], g[1], g[2], g[3], g[4], g[5]
                water = g[6] > .5
            else:
                p = P[hit]
                style, seed = int(p[7]), p[9]
                tint = tints[int(p[8])]
                r, gg, b = tint[0], tint[1], tint[2]
                if face == 4:
                    nx, ny, nz = (x - p[1]) / p[3], (y - (TOP - 1.7 * p[3])) / p[3], (z - p[2]) / p[3]
                    k = .75 + .5 * noise2(x * 1.7 + y, z * 1.7)
                    r, gg, b = (.105 + .05 * seed) * k, (.19 + .02 * seed) * k, .045 * k
                    er, eg, eb = .030, .032, .010
                elif face == 1:
                    ny = -1.
                    lx, lz = p[3] - abs(x - p[1]), p[4] - abs(z - p[2])
                    if p[0] > .5:
                        lx = lz = p[3] - ((x - p[1]) ** 2 + (z - p[2]) ** 2) ** .5
                    edge = min(lx, lz)
                    k = .62 + .22 * hash2(np.floor(seed * 97), 3.) + .10 * (noise2(x * .7, z * .7) - .5)
                    r, gg, b = .47 * k, .455 * k, .43 * k
                    if edge < .7:
                        r, gg, b = tint[0] * .95, tint[1] * .95, tint[2] * .95
                    elif edge < 1.5:
                        r, gg, b = r * .55, gg * .55, b * .60
                    elif hash2(seed * 31, 1.) > .52:             # Roof gardens
                        q = noise2(x * .28 + seed * 40, z * .28)
                        if q > .42:
                            v = noise2(x * 1.3, z * 1.3)
                            r, gg, b = .10 + .08 * v, .17 + .11 * v, .05 + .02 * v
                        elif q > .36:
                            r, gg, b = .42, .36, .28
                    else:                                        # Plant and skylights
                        cx, cz = np.floor(x / 4.2), np.floor(z / 3.4)
                        h = hash2(cx + seed * 17, cz)
                        fx, fz = abs((x / 4.2) % 1 - .5), abs((z / 3.4) % 1 - .5)
                        if h > .66 and max(fx, fz) < .36:
                            v = .16 if h > .84 else .62
                            r, gg, b = v, v * 1.02, v * 1.06
                            if h > .93:
                                er, eg, eb = .55, .42, .24
                    if hash2(np.floor(x / 9), np.floor(z / 9) + seed) > .93:
                        er, eg, eb = .25 * r + .03, .17 * gg + .02, .08 * b + .008
                else:
                    v = p[6] - y
                    if face == 0:
                        nx, ny, nz = (1. if x > p[1] else -1.), 0., 0.
                        u = z - p[2] + p[4]
                    elif face == 2:
                        nx, ny, nz = 0., 0., (1. if z > p[2] else -1.)
                        u = x - p[1] + p[3]
                    else:
                        nx, ny, nz = (x - p[1]) / p[3], 0., (z - p[2]) / p[3]
                        u = (np.arctan2(nx, nz) + np.pi) * p[3]
                    depth = TOP - y
                    f = facades[style]
                    a, c = u / f[0], depth / f[1]
                    fa, fc = a - np.floor(a), c - np.floor(c)
                    level = np.floor(c)
                    plant = int(level + np.floor(seed * 13)) % 13 == 5 and style != 4
                    if style == 0:
                        r, gg, b = r * .62, gg * .67, b * .74
                    if plant:
                        k = .5 if (depth * 3.2) % 1 < .45 else 1.
                        r, gg, b = .17 * k, .18 * k, .20 * k
                    elif y - p[5] > 1.4 and f[2] < fa < f[3] and f[4] < fc < f[5]:
                        glass = 1.
                        lit = hash2(np.floor(a) + seed * 311, level + seed * 97)
                        floor_on = hash2(level * 3.1 + seed * 53, 7.)
                        on = lit < .15 + .38 * floor_on * (style != 1) + .12 * (style == 1)
                        k = hash2(lit * 91, 2.)
                        if on:
                            e = (.30 + .75 * k) * (1.15 if style == 1 else .85)
                            if k > .82:
                                er, eg, eb = .62 * e, .74 * e, .95 * e
                            else:
                                er, eg, eb = 1.05 * e, .63 * e, .27 * e
                        r, gg, b = (.035, .045, .058) if lit > .30 else (.13, .125, .115)
                    low_wall = np.exp(-depth / 8) * .55
                    if glass < .5:
                        er, eg, eb = r * low_wall * 1.3 + r * .035, gg * low_wall * .8 + gg * .03, b * low_wall * .42 + b * .03
            # One open-sky ray and one towards the sun for every sample.
            c1, c2 = np.random.random(), 6.2831853 * np.random.random()
            rr = c1 ** .5
            if abs(ny) > .8:
                ax, ay, az, bx, by, bz = 1., 0., 0., 0., 0., 1.
            else:
                h = 1 / (nx * nx + nz * nz) ** .5 if abs(nx) + abs(nz) > 1e-6 else 1.
                ax, ay, az, bx, by, bz = nz * h, 0., -nx * h, 0., 1., 0.
            k, m, q = rr * np.cos(c2), rr * np.sin(c2), (1 - c1) ** .5
            vx, vy, vz = ax * k + bx * m + nx * q, ay * k + by * m + ny * q, az * k + bz * m + nz * q
            ox, oy, oz = x + nx * .03, y + ny * .03, z + nz * .03
            _, block, _ = trace(P, start, flat, low, n, ox, oy, oz, vx, vy, vz, 130., False, True)
            horizontal = (vx * vx + vz * vz) ** .5 + 1e-6
            lr, lg, lb = around(vy, (vx * sun[0] + vz * sun[2]) * flatsun / horizontal, False)
            if block >= 0 or vy > .25:
                lr, lg, lb = lr * .20, lg * .20, lb * .23
            d = nx * sun[0] + ny * sun[1] + nz * sun[2]
            direct = 0.
            if d > 0:
                _, block, _ = trace(P, start, flat, low, n, ox, oy, oz, sun[0], sun[1], sun[2], 520., False, True)
                if block < 0:
                    direct = d
            cr, cg, cb = r * (lr + 2.05 * direct), gg * (lg + 1.58 * direct), b * (lb + 1.02 * direct)
            nr, ng, nb = r * .020 + er, gg * .027 + eg, b * .046 + eb
            if glass > .5 or water:
                dot = dx * nx + dy * ny + dz * nz
                qx, qy, qz = dx - 2 * dot * nx, dy - 2 * dot * ny, dz - 2 * dot * nz
                fres = (.06 if water else .34) + .72 * (1 - min(1., abs(dot))) ** 4
                horizontal = (qx * qx + qz * qz) ** .5 + 1e-6
                sc = (qx * sun[0] + qz * sun[2]) * flatsun / horizontal
                a0, a1, a2 = around(qy, sc, False)
                cr, cg, cb = cr * (1 - fres) + a0 * fres, cg * (1 - fres) + a1 * fres, cb * (1 - fres) + a2 * fres
                gleam = max(0., qx * sun[0] + qy * sun[1] + qz * sun[2]) ** 60
                cr, cg, cb = cr + gleam * .9, cg + gleam * .7, cb + gleam * .42
                a0, a1, a2 = around(qy, sc, True)
                nr, ng, nb = nr + a0 * fres, ng + a1 * fres, nb + a2 * fres
            air = np.exp(-max(0., t - 70) / 430)
            day[i, 0] += cr * air
            day[i, 1] += cg * air
            day[i, 2] += cb * air
            glow = np.exp(-max(0., t - 70) / 760)
            night[i, 0] += min(nr, 3.) * glow
            night[i, 1] += min(ng, 3.) * glow
            night[i, 2] += min(nb, 3.) * glow
            fade = 1 - smooth(1350, 1690, max(abs(x), abs(z)))
            seen[i, 0] += fade
            seen[i, 1] += air
        day[i] /= spp
        night[i] /= spp
        seen[i] /= spp
    return day, night, seen


def warp_table(pull):
    u = np.linspace(-.5, .5, 20001)
    return u + pull * np.sin(2 * np.pi * u) / (2 * np.pi), u


def panorama_dirs(scale):
    s = PLAN['sky']
    w, h = int(s['width'] * scale), int(s['rows'] * scale)
    table, u = warp_table(s['pull'])
    az = np.interp((np.arange(w) + .5) / w - .5, table, u) * 2 * np.pi
    el = np.radians(s['high'] - (np.arange(h) + .5) / h * (s['high'] - s['low']))
    A, E = np.meshgrid(az, el)
    d = np.stack([np.sin(A) * np.cos(E), np.sin(E), -np.cos(A) * np.cos(E)], -1)
    step = np.gradient(az)[None, :] * np.cos(E)
    right = np.stack([np.cos(A), 0 * A, np.sin(A)], -1) * step[..., None]
    up = np.stack([-np.sin(A) * np.sin(E), np.cos(E), np.cos(A) * np.sin(E)], -1) * np.radians((s['high'] - s['low']) / h)
    return d, right, up


def cap_dirs(scale):
    n = int(CAP * scale)
    k = .5 / np.tan(np.radians(90 - BAND[0]) / 2)
    u, v = np.meshgrid((np.arange(n) + .5) / n, 1 - (np.arange(n) + .5) / n)

    def at(u, v):
        x, z = (u - .5) / k, (v - .5) / k
        r = x * x + z * z
        y = (1 - r) / (1 + r)
        return np.stack([x * (1 + y), y, z * (1 + y)], -1)
    d = at(u, v)
    return d, at(u + 1 / n, v) - d, at(u, v + 1 / n) - d


if __name__ == '__main__':
    prims, start, flat, low, n, columns, rows, parks = load()
    print(len(prims), 'solids', flush=True)
    for name, make in (('panorama', panorama_dirs), ('zenith', cap_dirs)):
        t0 = time.time()
        d, right, up = make(SCALE)
        shape = d.shape[:2]
        flatten = [np.ascontiguousarray(a.reshape(-1, 3)) for a in (d, right, up)]
        order = np.random.default_rng(1).permutation(len(flatten[0]))   # Even work for every thread.
        flatten = [a[order] for a in flatten]
        result = render(flatten[0], prims, start, flat, low, n, columns, rows, parks, CITY_SUN, SPP, flatten[1], flatten[2], TINTS, FACADES)
        back = []
        for a in result:
            b = np.empty_like(a)
            b[order] = a
            back.append(b.reshape(*shape, -1))
        np.savez(ROOT / f'.local/inverted-city-{name}.npz', day=back[0], night=back[1], seen=back[2])
        print(name, shape, round(time.time() - t0), 's', flush=True)
