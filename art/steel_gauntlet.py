"""Left plate gauntlet: overlapping steel lames on a leather glove, a fluted bell cuff and engraved inlay."""
import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fist_kit import Fist

work = Path(sys.argv[sys.argv.index('--') + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
STEEL, EDGE, LEATHER, GLOW, DARK, LINER, ENGRAVED = 1, 2, 3, 4, 5, 6, 7
fist = Fist()
unit = lambda v: v / max(1e-9, np.linalg.norm(v))
curve = lambda v, e: math.copysign(abs(v) ** e, v)


def skin(rows, role, inside, sign=1, **options):
    first = len(fist.faces)
    fist.rows(rows, role, **options)
    fist.face_out(first, inside, sign)


def tube(path, role, sides, across=(1, 0, 0), exponent=.8, caps=True):
    """Leather volume. Path rows are x, y, z, half width, half height."""
    path = np.array(path, float)
    rows = []
    for i, row in enumerate(path):
        t = unit(path[min(i + 1, len(path) - 1), :3] - path[max(0, i - 1), :3])
        u = unit(np.array(across, float) - t * (np.array(across, float) @ t))
        v = np.cross(t, u)
        rows.append([row[:3] + u * row[3] * curve(math.cos(a), exponent) + v * row[4] * curve(math.sin(a), exponent)
                     for a in np.linspace(0, math.tau, sides, endpoint=False)])
    near = lambda p: path[np.argmin(np.linalg.norm(path[:, :3] - p, axis=1)), :3]
    skin(rows, role, near, start_cap=caps, end_cap=caps)


def rivet(p, n, r=2.1):
    """Low dome with a small shoulder, seated on a plate."""
    p, n = np.array(p, float), unit(np.array(n, float))
    u = unit(np.cross(n, [.3, .2, 1]))
    v = np.cross(n, u)
    ring = lambda k, lift: [p + (u * math.cos(a) + v * math.sin(a)) * r * k + n * lift for a in np.linspace(0, math.tau, 6, endpoint=False)]
    skin([ring(1, -.3), ring(.78, r * .5), ring(.12, r * .74)], EDGE, p - n * r * 2, end_cap=True)


# Leather hand beneath the plates.
tube([(0, -1, -30, 36, 21), (-2, -1, -18, 40, 25), (-2, 0, 4, 39, 25), (0, 0, 28, 31, 22), (0, 0, 50, 26, 21)], LEATHER, 16)

FINGERS = [(-37, 9.6, 5, -4), (-14, 11, 1, 0), (9, 11.4, 0, 1), (32, 10.8, 2, 0)]


def finger_path(set_back, lift):
    """Side view of a closed finger as y, z, from its knuckle to the tip tucked in the palm."""
    return [(25 + lift, -25 + set_back), (17 + lift, -40 + set_back), (2 + lift, -44.5 + set_back), (-15 + lift, -43 + set_back),
            (-28 + lift, -34 + set_back), (-34 + lift, -20 + set_back), (-32 + lift, -4 + set_back)]


def lame(a, b, width, height, up, lift=1.5, arch=74, sides=6, taper=.95):
    """Half tube from a to b. Its far edge stands proud and turns down over the next one."""
    a, b, up = np.array(a, float), np.array(b, float), np.array(up, float)
    along = unit(b - a)
    up = unit(up - along * (up @ along))
    side = np.cross(along, up)
    angles = np.radians(np.linspace(-arch, arch, sides + 1))
    length = np.linalg.norm(b - a)

    def row(t, scale, out, bow=0.):
        c = a + along * (t * length)
        return [c + side * width * scale * curve(math.sin(q), .8) + up * (height * scale * curve(math.cos(q), .8) + out - height * .35)
                + along * bow * math.cos(q) for q in angles]
    body = [row(-.16, .94, 0), row(.55, 1, lift * .55, .5), row(.84, taper + .02, lift * .9, 1.3)]
    lip = [body[-1], row(.97, taper + .03, lift * 1.15, 1.8), row(1.0, taper - .03, lift * .25, 1.6)]
    below = lambda p: a + along * ((p - a) @ along) - up * height
    skin(body, STEEL, below, loop=False)
    skin(lip, EDGE, below, loop=False)


for x, width, set_back, lift in FINGERS:
    path = finger_path(set_back, lift)
    tube([(x, y, z, width * .72, 4.2) for y, z in path[:-1]] + [(x * .97, path[-1][0], path[-1][1], width * .5, 4)], LEATHER, 8)
    for i in range(4 if x < 30 else 5):
        (y0, z0), (y1, z1) = path[i], path[i + 1]
        t = np.array([0, y1 - y0, z1 - z0])
        lame((x, y0, z0), (x, y1, z1), width, 9.6 - .4 * i, np.cross([1, 0, 0], t), lift=1.5 if i else 1.1, arch=112)

THUMB = [(32, -5, 27), (43, -12, 8), (42, -22, -14), (28, -31, -31), (10, -34, -37)]
tube([(*p, 7.5, 3.6) for p in THUMB[:-1]] + [(*THUMB[-1], 6, 5)], LEATHER, 8, across=(0, 1, 0))
for i in range(4):
    a, b = np.array(THUMB[i], float), np.array(THUMB[i + 1], float)
    lame(a, b, [12, 12, 11, 9.6][i], [9.6, 9.6, 8.8, 7.6][i], [(1, .30, -.1), (1, .10, -.2), (.7, -.35, -.8), (.2, -.5, -1)][i], lift=1.7, arch=104)


def back(z):
    """Half width, spring height and rise of the metacarpal shell."""
    return (np.interp(z, [-26, -8, 14, 34, 50], [44, 46, 42.5, 35, 31]), np.interp(z, [-26, 10, 50], [0, 0, 0]),
            np.interp(z, [-26, -8, 14, 34, 50], [34, 36.5, 35, 30.5, 28]))


def shell(z, angle, out=0.):
    w, y, h = back(z)
    c, s = curve(math.cos(angle), .84), curve(math.sin(angle), .84)
    keel = 1.7 * math.exp(-(angle / .13) ** 2)
    return np.array([(w + out) * s, y + (h + out + keel) * c, z])


def plate(z0, z1, reach, cusp, lift, columns=16):
    """One metacarpal lame. Its cusped edge points at the wrist, where the player reads it."""
    angles = np.radians(np.linspace(-reach, reach, columns + 1))
    edge = lambda q: z1 + cusp * max(0, 1 - abs(q) / math.radians(reach) * 1.25) ** 1.35 - 3 * (abs(q) / math.radians(reach)) ** 4
    row = lambda inset, out: [shell(edge(q) - inset, q, out) for q in angles]
    inside = lambda p: (0, 0, p[2])
    skin([[shell(z0, q, 0) for q in angles], [shell((z0 + edge(q)) / 2 - 2, q, lift * .5) for q in angles], row(6.4, lift * .85)], STEEL, inside, loop=False)
    skin([row(6.4, lift * .85), row(6.0, lift * .4), row(4.4, lift * .45), row(4.0, lift * .95)], GLOW, inside, loop=False)
    skin([row(4.0, lift * .95), row(1.0, lift * 1.2), row(0, lift * .9), row(-.1, lift * .1 - .4)], EDGE, inside, loop=False)
    for side in (-1, 1):
        q = side * math.radians(reach - 9)
        p = shell(edge(q) - 10, q, lift * .7)
        rivet(p, p - np.array([0, 0, p[2]]))


plate(22, 45, 82, 5, 1.7)
plate(3, 28, 80, 7, 2.5)
plate(-22, 9, 78, 8, 3.3)

# Knuckle ridge: four hammered gads rising from one bar.
columns = [-47.5, -43.5, -37, -29.5, -25.5, -21.5, -14, -6.5, -2.5, 1.5, 9, 16.5, 20.5, 24, 31.5, 38, 42.5]
rows = []
for v, (dy, dz, rise) in enumerate([(-3, 9, 0), (4.6, 6.4, .25), (7.4, -.5, 1), (1.5, -8.5, .55), (-7, -11, 0)]):
    row = []
    for i, x in enumerate(columns):
        peak = [0, .45, 1, .45][i % 4]
        crest = 27.5 - .0052 * (x + 1) ** 2
        depth = -26.5 + .0032 * (x - 3) ** 2
        end = .35 if i in (0, len(columns) - 1) else 1
        row.append((x, crest + dy * end + 5.6 * peak * rise, depth + dz * end - 2.6 * peak * rise))
    rows.append(row)
skin(rows, EDGE, lambda p: (p[0], 14, -16), loop=False)
fist_rows = [[(x, y + .55, z) for x, y, z in rows[1]], [(x, (y * .62 + rows[2][i][1] * .38) + .75, z * .62 + rows[2][i][2] * .38) for i, (x, y, z) in enumerate(rows[1])]]
skin(fist_rows, GLOW, lambda p: (p[0], 10, -14), loop=False)

around = lambda n: np.linspace(0, math.tau, n, endpoint=False)


def turned(profile, role, n, sign=1, flute=0., closed=False, cusp=0., inside=None):
    """Lathed oval. Flutes swell toward the rim, and the cusp draws the first rows over the hand."""
    rows = []
    for k, (z, w, h, *rest) in enumerate(profile):
        depth = rest[0] if rest else 0
        row = []
        for a in around(n):
            # A sharp ridge every fourth column with a hollow between.
            wave = depth * flute * (1, -.15, -.5, -.15)[round(a * n / math.tau) % 4]
            lead = cusp * max(0, math.sin(a)) ** 8 * max(0, 1 - k / 2)
            row.append(((w + wave) * curve(math.cos(a), .95), (h + wave) * curve(math.sin(a), .95), z - lead))
        rows.append(row)
    skin(rows, role, inside or (lambda p: (0, 0, p[2])), sign, end_cap=closed)


# Two articulated wrist rings, then the bell.
turned([(44, 29, 25.5), (47, 31.3, 27.8), (52, 32.2, 28.6), (53.5, 31.4, 27.8)], DARK, 24)
turned([(51, 30.5, 27), (54, 33, 29.4), (59, 34, 30.3), (60.5, 33, 29.4)], DARK, 24)
turned([(57.4, 32.6, 29), (57, 35.6, 31.9), (59, 36.5, 32.8), (61.2, 35.7, 32)], EDGE, 24, cusp=5)
turned([(60.5, 35.4, 31.7), (69, 36.3, 32.6)], ENGRAVED, 24, cusp=4)
turned([(69, 36.3, 32.6), (70, 37.4, 33.6), (71.6, 36.6, 32.9)], EDGE, 24)
turned([(71.4, 36.6, 32.9, .1), (80, 38, 34.1, .7), (91, 41, 36.9, 1), (101, 45.4, 41, 1), (105, 47.6, 43.1, .15)], STEEL, 48, flute=2.9)
turned([(104.6, 47.6, 43.1), (105.8, 48.9, 44.4), (107.2, 48.4, 43.9)], EDGE, 32)
turned([(107, 48.3, 43.8), (117.4, 52.4, 47.6)], ENGRAVED, 32)
turned([(117.2, 52.3, 47.5), (118.4, 54.2, 49.4), (120.8, 54.8, 50), (122.6, 53.4, 48.6), (122.4, 51, 46.4)], EDGE, 32, inside=(0, 0, 100))
# A quilted arming sleeve fills the bell, so the player looks at cloth and not into a hole.
turned([(122.4, 51, 46.4), (115, 47, 42.6), (110, 43.5, 39)], LINER, 24, sign=-1)
turned([(110, 43.5, 39), (114.2, 41, 36.6), (115.6, 36.5, 32.2), (113.6, 31.5, 27.4), (109, 29, 25), (107.5, 17, 14.5)],
       LINER, 24, closed=True, inside=lambda p: (*(p[:2] * 35.5 / max(1, math.hypot(*p[:2]))), 100))

for a in np.radians([0, 45, 135, 180, 225, 315]):
    p = np.array([36.9 * math.cos(a), 33.1 * math.sin(a), 74.5])
    rivet(p, (math.cos(a), math.sin(a), -.1), 1.9)

points = np.array(fist.points)
fore = points[:, 2] < 44
low, high = points[fore].min(0), points[fore].max(0)
print('Fist envelope', low.round(1), high.round(1))
# Seat the strike face on the judged knuckle plane and centre the fist on the grip.
target_low, target_high = np.array([-51, -42.5, -50]), np.array([51, 45.5, 44])
blend = np.clip((44 - points[:, 2]) / 18, 0, 1)[:, None]
fitted = points.copy()
for i in (0, 1):
    fitted[:, i] = (points[:, i] - low[i]) / (high[i] - low[i]) * (target_high[i] - target_low[i]) + target_low[i]
points = points + (fitted - points) * blend
points[:, 2] += np.clip((44 - points[:, 2]) / (44 - low[2]), 0, None) * (-50 - low[2])
fist.points = [tuple(p) for p in points]
fist.occlude(reach=40, floor=.22)
fist.export('steel-gauntlet', work, angle=38, weighted=True)
