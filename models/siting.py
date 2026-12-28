"""Keep houses and trees clear of both railways and the water, even when re-framing."""

import math

import kit as k
import rail
from mathutils.kdtree import KDTree

mainline = None
coasts = []
solids = []
bridges = []
record = []

# Exact train transforms for the foreground line, indexed by district and camera.
TRAINS = [
    [(73, 89, 0.30, 15, 1.05), (74, 90, 0.33, 17, 0.87)],
    [(34, 93, 0.31, -18, 0.91), (35, 92, 0.36, -13, 0.88)],
    [(56, 90, 0.46, -12, 1.06), (68, 89, 0.45, -12, 0.94)],
    [(56, 86, 0.46, 10, 1.08), (67, 87, 0.4, 13, 0.77)],
    [(52, 92, 0.55, 10, 1.2), (55, 92, 0.55, 8, 0.89)],
]


def railway():
    x, y, z, a, sz = TRAINS[k.ZONE][int(k.COMPACT)]
    return k.screen(x, y, z), a, sz


def reserve(p, r):
    solids.append((p[0], p[1], r))


def terrain(path):
    coasts.append([(p.x, p.y) for p in path])


def reset():
    global mainline
    for group in [solids, coasts, bridges, record]:
        group.clear()
    path = rail.chart_path()
    samples = [p for p, a in k.spaced(path, 0.095)]
    mainline = KDTree(len(samples))
    for i, p in enumerate(samples):
        mainline.insert(p, i)
    mainline.balance()
    p, angle, size = railway()
    bridge(p, math.radians(angle), 100, 0.967 * size)


def bridge(pos, angle, length, radius):
    bridges.append((pos.x, pos.y, math.cos(angle), math.sin(angle), length / 2, radius))


def inside(x, y, pts):
    odd = False
    ax, ay = pts[-1]
    for bx, by in pts:
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            odd = not odd
        ax, ay = bx, by
    return odd


def dry(p):
    return any(inside(p.x, p.y, shape) for shape in coasts)


def allowed(p, r, h=0, margin=0.16, details=False):
    x, y = p.x, p.y
    check = mainline.find(k.V((x, y, 0)))[2]
    if check < 0.393 + r + margin:
        return False
    if h > 0 and mainline.find(k.V((x, y + h * 0.73, 0)))[2] < 0.29 + r * 0.74:
        return False
    for a, b, c, s, length, rad in bridges:
        if (
            abs((x - a) * c + (y - b) * s) < length + r * 0.72
            and abs((a - x) * s + (y - b) * c) < rad + r * 0.82
        ):
            return False
    for a, b, q in solids:
        if (x - a) ** 2 + (y - b) ** 2 < (q + r * 0.94) ** 2:
            return False
    if not dry(p):
        return False
    if details:
        for dx, dy in [(0, -r), (0.86 * r, 0), (-0.86 * r, 0), (0, r * 0.6)]:
            if not dry(p + k.V((dx, dy, 0))):
                return False
    return True


def place(p, r, h=0, mode="tree", limit=2.15):
    for i in range(56):
        dist = limit * math.sqrt(i / 55)
        z = i * 2.39996323
        t = p + k.V((math.cos(z) * dist, math.sin(z) * dist, 0))
        if allowed(t, r, h, 0.11 if mode != "tree" else 0.02, mode != "tree"):
            reserve(t, r * 0.78 if mode == "tree" else r)
            record.append(
                [mode, round(t.x, 3), round(t.y, 3), round(r, 3), round(mainline.find(t)[2], 3)]
            )
            return t
    return None


def train():
    rail.express(*railway(), cars=2, span=64, bridge=True)
