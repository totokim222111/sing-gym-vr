"""Noise, the river's course and the snowfield. The river edge is repeated in light.ts (riverGLSL)."""
import numpy as np

KEY = np.array([.56, .66, .36]); KEY = KEY / np.linalg.norm(KEY)
WATER = -.22
WIND = np.array([.91, .41])          # the way the wind blows, on (x, z)


def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _hash(ix, iy, iz, seed):
    n = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647 + seed * 974634777) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffffff) / 0xffffff


def noise(x, y, z=0., seed=1):
    """Value noise in 0..1."""
    x, y, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float), np.asarray(z, float))
    i, j, k = np.floor(x), np.floor(y), np.floor(z)
    u, v, w = (t * t * (3 - 2 * t) for t in (x - i, y - j, z - k))
    total = 0.
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                total = total + _hash(i + a, j + b, k + c, seed) * np.abs(1 - a - u) * np.abs(1 - b - v) * np.abs(1 - c - w)
    return total


def river(x, z):
    """Metres from the river's edge: negative on the ice, positive on the bank."""
    s = np.where(np.asarray(x) < 0, -1., 1.)
    half = 4.8 + 1.7 * ss(-16, 0, z) + 4.5 * (1 - ss(-98, -55, z)) + 40 * ss(8, 64, z) ** 1.5
    return np.abs(x) - half - .55 * np.sin(z * .21 + s * 1.3) - .28 * np.sin(z * .53 + s * 2.1)


def snowfield(x, z, bodies=()):
    """Height of the ground. `bodies` are (x, z, radius, height) and leave a drift in their lee."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    e = river(x, z)
    along, across = x * WIND[0] + z * WIND[1], -x * WIND[1] + z * WIND[0]
    broad = noise(along / 10.5, across / 4.6, seed=4)
    small = noise(along / 3.9 + broad, across / 1.5, seed=9)
    land = ss(.0, 1.3, e)
    y = WATER + land * .10 + .42 * ss(.8, 9, e)
    y = y + .30 * np.exp(-((e - .55) / .55) ** 2) * noise(x * .8, z * .55, seed=21)
    relief = ss(.7, 4.5, e) * (1 - .55 * ss(10, 13, x) * ss(-22, -12, z) * (1 - ss(2, 8, z)))
    y = y + relief * (1.05 * (broad - .42) + .30 * (small - .5))
    # The left bank climbs to the foot of the ice cliff.
    y = y + 1.5 * ss(-13, -19.5, x) * ss(-48, -36, z) * (1 - ss(14, 30, z))
    far = ss(45, 110, np.hypot(x, z)) * ss(4, 20, e)
    y = y + far * (3.2 * noise(x / 34, z / 34, seed=30) - .6)
    for bx, bz, r, h in bodies:
        a, c = (x - bx) * WIND[0] + (z - bz) * WIND[1], -(x - bx) * WIND[1] + (z - bz) * WIND[0]
        tail = np.where(a > 0, np.exp(-(a / (r * 2.6)) ** 2), np.exp(-(a / (r * 1.0)) ** 2))
        lee = h * tail * np.exp(-(c / (r * (.85 + .1 * np.clip(a / r, 0, 3)))) ** 2)
        scour = -.35 * h * np.exp(-(((a + r * 1.25) / (r * .55)) ** 2 + (c / (r * 1.1)) ** 2))
        y = y + (lee + scour) * ss(.0, 1.2, e)
    # Level with the player's platform or lower beside it.
    near = 1 - ss(6.0, 8.2, np.hypot(x, z - 1.5))
    return np.where(near > 0, y * (1 - near) + np.minimum(y, -.06) * near, y)
