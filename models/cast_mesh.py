"""Solid sweeps and transform hierarchy for the small orthographic portraits."""

from contextlib import contextmanager
from itertools import pairwise
from math import cos, pi, radians, sin, sqrt

import bpy
import kit as k
from kit import V, ball, local, loft
from letters import pigment

EMOTIONS = ("normal", "listen", "happy", "worry", "relief")
SIDE = 320
PITCH = 3.45
INK, BRASS, PAPER = "32222a", "eaa33a", "fff5d5"
SKIN = {"rin": "ffd89d", "tanaka": "efb077", "chiyo": "ffd0a3"}
HAIR = {
    "rin": ("402629", "5a3730", "8b5140"),
    "tanaka": ("1c2335", "31344a", "656578"),
    "chiyo": ("30212f", "52313c", "76505a"),
}


def paint(name):
    """Three levels of watercolour, with warm skin shadows and local occlusion."""
    if name in k.COLORS:
        return k.COLORS[name]
    mat = pigment(name)
    graph = mat.node_tree
    ramp = next(n for n in graph.nodes if n.type == "VALTORGB")
    dot = next(n for n in graph.nodes if n.type == "VECT_MATH")
    emit = next(n for n in graph.nodes if n.type == "EMISSION")
    noise = next(n for n in graph.nodes if n.type == "TEX_NOISE")
    dot.inputs[1].default_value = (-0.42, -0.55, 0.72)
    noise.inputs["Scale"].default_value = 26
    rgb = k.srgb(name)
    if name in SKIN.values():
        shades = [(0.84, 0.57, 0.55), (1.0, 0.86, 0.87), (1.12, 1.05, 0.98)]
    else:
        shades = [(0.52, 0.53, 0.68), (0.86, 0.85, 0.9), (1.12, 1.04, 0.95)]
    for slot, shade in zip(ramp.color_ramp.elements, shades):
        slot.color = (*[min(1, v * n + 0.008) for v, n in zip(rgb, shade)], 1)
    if name not in (PAPER, "fff9e7", "ffffff"):
        ao = graph.nodes.new("ShaderNodeAmbientOcclusion")
        ao.location = (-320, -210)
        ao.inputs["Distance"].default_value = 0.19
        ao.samples = 3
        scale = graph.nodes.new("ShaderNodeMath")
        scale.location = (-75, -165)
        scale.operation = "MULTIPLY_ADD"
        scale.inputs[1].default_value = 0.45
        scale.inputs[2].default_value = 0.65
        graph.links.new(ao.outputs["AO"], scale.inputs[0])
        graph.links.new(scale.outputs[0], emit.inputs["Strength"])
    return mat


def tilt(pitch=0, roll=0, yaw=0):
    return tuple(radians(v) for v in (pitch, roll, yaw))


def pivot(name, parent=None, at=(0, 0, 0), rot=0, scale=1):
    node = bpy.data.objects.new(name, None)
    node.empty_display_type = "PLAIN_AXES"
    node.empty_display_size = 0.18
    k.CURRENT.objects.link(node)
    node.parent = parent
    node.matrix_local = k.frame(at, rot, scale)
    return node


@contextmanager
def part(parent, name, at=(0, 0, 0), rot=0, scale=1):
    with k.piece(name, at, rot, scale):
        yield
    k.PARTS[-1].parent = parent


def sweep(path, radii, color, *, steps=4, n=12, normal=(0, 1, 0)):
    """Loft closed, elliptical rings along a Catmull-Rom gesture in XYZ.

    Radius pairs control the visible width and relief depth separately.
    """
    if isinstance(radii, (int, float)):
        radii = [radii] * len(path)
    assert len(radii) == len(path)
    radii = [(r, r, 0) if isinstance(r, (int, float)) else (*r, 0) for r in radii]
    points = k.loop(path, steps, False)
    widths = k.loop(radii, steps, False)
    ref = V(normal).normalized()
    rings = []
    for i, (p, width) in enumerate(zip(points, widths)):
        tangent = (points[min(len(points) - 1, i + 1)] - points[max(0, i - 1)]).normalized()
        side = ref.cross(tangent)
        if side.length < 0.0001:
            raise ValueError(("parallel sweep axis", path))
        side.normalize()
        front = tangent.cross(side).normalized()
        w = max(0.002, width[0])
        h = max(0.002, width[1])
        rings.append(
            [
                p + side * (w * cos(j * k.TAU / n)) + front * (h * sin(j * k.TAU / n))
                for j in range(n)
            ]
        )
    loft(rings, color, smooth=True)


def loop_rim(cx, cy, cz, rx, rz, width, color, n=40):
    """An actual seamless wire, e.g. a round eyeglass frame."""
    m = 8
    corners = []
    faces = []
    for i in range(n):
        a = k.TAU * i / n
        for j in range(m):
            b = k.TAU * j / m
            corners.append(
                (
                    cx + (rx + width * cos(b)) * cos(a),
                    cy - width * sin(b),
                    cz + (rz + width * cos(b)) * sin(a),
                )
            )
            p, q = i * m, (i + 1) % n * m
            h = (j + 1) % m
            faces.append((p + j, q + j, q + h, p + h))
    k.mesh(corners, faces, color, smooth=True)


def volume(spec, color, n=48):
    """Rows of z, x radius, y radius and y centre, from chin to crown."""
    layer = []
    for z, w, h, y in spec:
        layer.append([(w * sin(k.TAU * j / n), y - h * cos(k.TAU * j / n), z) for j in range(n)])
    loft(layer, color, smooth=True)


def front(spec, x, z):
    for (z1, x1, y1, c1), (z2, x2, y2, c2) in pairwise(spec):
        if z1 <= z <= z2:
            f = (z - z1) / (z2 - z1)
            w = x1 + f * (x2 - x1)
            h = y1 + f * (y2 - y1)
            y = c1 + f * (c2 - c1)
            return y - h * sqrt(max(0.04, 1 - (x / w) ** 2))
    raise ValueError((x, z))


def bean(spec, x, z, w, h, color, depth=0.008, size=0.013, curve=0, slant=0, n=18):
    """A raised mark curved around a cheek, sleeve or lip."""
    rows = []
    for i in range(n // 2 + 1):
        a = (i / (n // 2) - 0.5) * (pi - 0.045)
        ring = []
        for j in range(n):
            t = k.TAU * j / n
            u = cos(a) * cos(t)
            x1 = x + w * u
            z1 = z + h * sin(a) + curve * u * u + slant * u
            ring.append((x1, front(spec, x1, z1) - depth + size * sin(t) * cos(a), z1))
        rows.append(ring)
    loft(rows, color, smooth=True)


def mark(spec, points, radii, color, depth=0.016, steps=4):
    sweep([(x, front(spec, x, z) - depth, z) for x, z in points], radii, color, steps=steps, n=9)


def sakura(where, scale, color, centre=BRASS, rotation=0):
    """Notched five-petal hair ornament or garment appliqué."""
    with local(where, (0, rotation, 0), scale):
        for j in range(5):
            with local(rot=(0, k.TAU * j / 5, 0)):
                for s in [-1, 1]:
                    ball(
                        (s * 0.133, 0, 0.59), (0.237, 0.129, 0.397), color, 12, rot=(0, s * 0.19, 0)
                    )
        ball((0, -0.104, 0), (0.253, 0.108, 0.253), centre, 14)
        ball((-0.045, -0.2, 0.07), (0.08, 0.022, 0.075), PAPER, 10)
