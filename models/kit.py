"""Geometry and matte materials for the Hiyori model railway. All dimensions are model units."""

import json
import os
import random
from collections import defaultdict
from contextlib import contextmanager
from itertools import pairwise
from math import atan2, cos, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
PLAN = json.loads((ROOT / "src/data/railway.json").read_text(encoding="utf8"))
REGIONS = ["kyushu", "kansai", "chubu", "kanto", "tokyo"]
TAU = 2 * pi
V = Vector
rng = random.Random(9371)
u = rng.uniform
pick = rng.choice
COLORS = {}
PARTS = []
FRAMES = [Matrix.Identity(4)]
CURRENT = None
BATCH = None
W = 30.0
H = 30.0 / 1.8
ANGLE = radians(39)
COMPACT = False
ZONE = 0
SNOW = False
DUSK = False


def srgb(col):
    col = col.strip("#")
    rgb = [int(col[n : n + 2], 16) / 255 for n in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in rgb)


def paint(color):
    if color in COLORS:
        return COLORS[color]
    material = bpy.data.materials.new("Pigment " + color)
    glow = color.startswith("+")
    rgb = srgb(color.lstrip("+"))
    material.diffuse_color = (*rgb, 1)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    output.location = (250, 0)
    if glow:
        shader = nodes.new("ShaderNodeEmission")
        shader.inputs["Color"].default_value = (*rgb, 1)
        shader.inputs["Strength"].default_value = 1.32
    else:
        shader = nodes.new("ShaderNodeBsdfDiffuse")
        shader.inputs["Color"].default_value = (*rgb, 1)
        shader.inputs["Roughness"].default_value = 0.24
    material.node_tree.links.new(shader.outputs[0], output.inputs["Surface"])
    COLORS[color] = material
    return material


def layout(zone=0, compact=False):
    global W, H, ANGLE, ZONE, COMPACT, SNOW, DUSK
    ZONE, COMPACT = zone, compact
    W = 21.6 if compact else 31.5
    H = W / (PLAN["compactRatio"] if compact else PLAN["ratio"])
    ANGLE = radians(41 if compact else 38)
    SNOW = zone == 2
    DUSK = zone == 4
    rng.seed(30184 + zone * 314)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLORS.clear()
    PARTS.clear()
    collection("01 Ground and water")


def screen(x, y, z=0):
    """Convert a point on the route chart to the horizontal work plane."""
    return V(((x * 0.01 - 0.5) * W, (0.5 - y * 0.01) * H / sin(ANGLE), z))


def project(p):
    x, y, z = p
    return (100 * (0.5 + x / W), 100 * (0.5 - (y * sin(ANGLE) + z * cos(ANGLE)) / H))


def frame(at=(0, 0, 0), rot=0, scale=1):
    if isinstance(rot, (float, int)):
        rot = (0, 0, rot)
    if isinstance(scale, (float, int)):
        scale = (scale,) * 3
    return Matrix.LocRotScale(V(at), Euler(rot), V(scale))


@contextmanager
def local(at=(0, 0, 0), rot=0, scale=1):
    FRAMES.append(FRAMES[-1] @ frame(at, rot, scale))
    try:
        yield
    finally:
        FRAMES.pop()


def collection(name):
    global CURRENT
    old = bpy.data.collections.get(name)
    if not old:
        old = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(old)
    CURRENT = old


@contextmanager
def piece(name, at=(0, 0, 0), rot=0, scale=1):
    """One transform per editable prop. Split smooth details and edge treatments into children."""
    global BATCH
    before = BATCH
    BATCH = defaultdict(lambda: [[], [], []])
    matrix = FRAMES[-1] @ frame(at, rot, scale)
    FRAMES.append(Matrix.Identity(4))
    try:
        yield
    finally:
        FRAMES.pop()
        parent = bpy.data.objects.new(name, None)
        parent.empty_display_type = "PLAIN_AXES"
        parent.empty_display_size = 0.2
        parent.matrix_world = matrix
        CURRENT.objects.link(parent)
        for (bevel, smooth), (verts, faces, colors) in BATCH.items():
            if not verts:
                continue
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(verts, [], faces)
            palette = {}
            for color in colors:
                if color not in palette:
                    palette[color] = len(palette)
                    mesh.materials.append(paint(color))
            mesh.polygons.foreach_set("material_index", [palette[c] for c in colors])
            if smooth:
                mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
            mesh.update()
            obj = bpy.data.objects.new(name + (" • round" if smooth else " • detail"), mesh)
            CURRENT.objects.link(obj)
            obj.parent = parent
            if bevel > 0:
                mod = obj.modifiers.new("Softened edge", "BEVEL")
                mod.width = bevel
                mod.segments = 3 if bevel > 0.038 else 2
                mod.limit_method = "ANGLE"
                mod.angle_limit = 0.44
                mod.use_clamp_overlap = True
                mod.harden_normals = True
        PARTS.append(parent)
        BATCH = before


def mesh(pts, faces, col, b=0, smooth=False, transform=None):
    coords, loops, colors = BATCH[(b, smooth)]
    base = len(coords)
    mat = FRAMES[-1]
    if transform is not None:
        mat = mat @ transform
    coords.extend(tuple(mat @ V(p)) for p in pts)
    loops.extend(tuple(base + j for j in f) for f in faces)
    if isinstance(col, str):
        colors.extend([col] * len(faces))
    else:
        assert len(col) == len(faces)
        colors.extend(col)


CUBE = [
    (-0.5, -0.5, -0.5),
    (0.5, -0.5, -0.5),
    (0.5, 0.5, -0.5),
    (-0.5, 0.5, -0.5),
    (-0.5, -0.5, 0.5),
    (0.5, -0.5, 0.5),
    (0.5, 0.5, 0.5),
    (-0.5, 0.5, 0.5),
]
SIDES = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def box(p, d, c, b=0, rot=0):
    mesh(CUBE, SIDES, c, b, False, frame(p, rot, d))


def loft(layers, col, b=0, smooth=False, caps=True):
    n = len(layers[0])
    faces = []
    for k in range(len(layers) - 1):
        for i in range(n):
            a = k * n + i
            z = k * n + (i + 1) % n
            faces.append((a, z, z + n, a + n))
    if caps:
        faces.extend([tuple(reversed(range(n))), tuple(range(n * (len(layers) - 1), n * len(layers)))])
    mesh([co for row in layers for co in row], faces, col, b, smooth)


def frustum(p, d0, d1, h, c, b=0):
    def layer(d, z):
        x, y = d[0] / 2, d[1] / 2
        return [(-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]

    with local(p):
        loft([layer(d0, 0), layer(d1, h)], c, b)


def cylinder(p, r, h, col, b=0, n=16, r2=None, rot=0):
    top = r if r2 is None else max(0.0001, r2)

    def layer(radius, z):
        return [(cos(TAU * i / n) * radius, sin(TAU * i / n) * radius, z) for i in range(n)]

    with local(p, rot):
        loft([layer(r, -h / 2), layer(top, h / 2)], col, b)


def beam(p, q, w, col, b=0, round=False):
    a, e = V(p), V(q)
    direction = e - a
    if direction.length < 0.000001:
        return
    m = direction.to_track_quat("Z", "Y").to_euler()
    if round:
        cylinder((a + e) * 0.5, w / 2, direction.length, col, b, 12, rot=m)
    else:
        if isinstance(w, (int, float)):
            w = (w, w)
        box((a + e) * 0.5, (*w, direction.length), col, b, m)


def stroke(path, w, col, b=0, rounded=False):
    for p, q in pairwise(path):
        beam(p, q, w, col, b, rounded)


SPHERES = {}


def ball(p, d, c, n=12, smooth=True, rot=0):
    if isinstance(d, (float, int)):
        d = (d, d, d)
    if n not in SPHERES:
        rows = max(5, int(n * 0.58))
        pts = [(0, 0, -1)]
        for j in range(1, rows):
            angle = pi * j / rows - pi / 2
            for i in range(n):
                a = TAU * i / n
                pts.append((cos(a) * cos(angle), sin(a) * cos(angle), sin(angle)))
        pts.append((0, 0, 1))
        top = len(pts) - 1
        last = top - n
        faces = []
        for i in range(n):
            after = (i + 1) % n
            faces.append((0, 1 + after, 1 + i))
            faces.append((last + i, last + after, top))
            for j in range(rows - 2):
                start = 1 + j * n
                a = start + i
                z = start + after
                faces.append((a, z, z + n, a + n))
        SPHERES[n] = (pts, faces)
    mesh(*SPHERES[n], c, 0, smooth, frame(p, rot, d))


def loop(points, steps=6, cycle=True):
    """Uniform Catmull-Rom with the same endpoint rule as the interactive track."""
    line = [V(p) for p in points]
    end = len(line)
    if cycle:
        nodes = [line[-1], *line, line[0], line[1]]
    else:
        nodes = [line[0], *line, line[-1]]
    out = []
    for k in range(end if cycle else end - 1):
        p, a, b, q = nodes[k : k + 4]
        for j in range(steps):
            t = j / steps
            out.append(
                a
                + (
                    (b - p) * t
                    + (p * 2 - a * 5 + b * 4 - q) * t * t
                    + (-p + a * 3 - b * 3 + q) * t * t * t
                )
                * 0.5
            )
    if not cycle:
        out.append(line[-1])
    return out


def poly(points, z0, z1, col, b=0):
    pts = list(points)
    area = sum(p[0] * q[1] - p[1] * q[0] for p, q in zip(pts, pts[1:] + pts[:1]))
    if area < 0:
        pts.reverse()
    loft([[(p[0], p[1], z) for p in pts] for z in [z0, z1]], col, b)


def spine(path, width, z, h, c, offset=0, b=0):
    rows = []
    for i, p in enumerate(path):
        tangent = V(path[min(len(path) - 1, i + 1)]) - V(path[max(0, i - 1)])
        normal = V((-tangent.y, tangent.x, 0)).normalized()
        center = V(p) + normal * offset + V((0, 0, z))
        left = center + normal * (width / 2)
        right = center - normal * (width / 2)
        rows.append([right, left, left + V((0, 0, h)), right + V((0, 0, h))])
    loft(rows, c, b)


def spaced(points, gap, first=0):
    distance = first
    for a, q in pairwise(points):
        d = q - a
        length = d.length
        if length < 1e-6:
            continue
        while distance < length:
            yield a + d * (distance / length), atan2(d.y, d.x)
            distance += gap
        distance -= length


def camera_light(name, width, samples, transparent=False, private_elev=None):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new("Orthographic")
    cam.type = "ORTHO"
    cam.ortho_scale = W
    clip = bpy.data.objects.new("Camera · " + name, cam)
    sc.collection.objects.link(clip)
    elevation = ANGLE if private_elev is None else radians(private_elev)
    clip.location = (0, -66 * cos(elevation), 66 * sin(elevation))
    clip.rotation_euler = (pi / 2 - elevation, 0, 0)
    sc.camera = clip
    world = bpy.data.worlds.new("Sunlit paper")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.70, 0.82, 1, 1) if not DUSK else (0.48, 0.46, 0.85, 1)
    bg.inputs["Strength"].default_value = 0.73 if not DUSK else 0.59
    sc.world = world

    def sun(label, vec, power, clr, size):
        light = bpy.data.lights.new(label, "SUN")
        light.energy = power
        light.angle = radians(size)
        light.color = clr
        ob = bpy.data.objects.new(label, light)
        sc.collection.objects.link(ob)
        ob.location = V(vec) * 10
        ob.rotation_euler = (-V(vec)).to_track_quat("-Z", "Y").to_euler()

    if DUSK:
        sun("Sunset", (-1, 0.35, 0.57), 2.55, (1, 0.47, 0.25), 8)
        sun("Sky", (1, -0.5, 0.8), 0.48, (0.46, 0.66, 1), 25)
    else:
        sun("Daylight", (-0.86, -0.48, 1.15), 2.75, (1, 0.893, 0.735), 10.5)
        sun("Skylight", (0.2, 0.6, 0.8), 0.35, (0.83, 0.92, 1), 25)
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.03
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 3
    sc.cycles.diffuse_bounces = 2
    sc.cycles.glossy_bounces = 1
    sc.cycles.seed = 427
    sc.render.threads_mode = "FIXED"
    sc.render.threads = min(int(os.environ.get("HIYORI_THREADS", "12")), os.cpu_count() or 8)
    sc.render.film_transparent = transparent
    sc.render.resolution_x = width
    sc.render.resolution_y = round(width * H / W)
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "WEBP"
    sc.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    sc.render.image_settings.quality = 96
    sc.render.use_file_extension = True
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = -0.35 if SNOW else -0.145 if not DUSK else 0.23
    sc.view_settings.gamma = 1.02
    return sc


def portable_browser_paths():
    """Do not serialize a developer's home directory in a saved workspace."""
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == 'FILE_BROWSER' and space.params:
                    # RNA uses a fixed-size buffer. Overwrite the entire previous
                    # directory before shortening it to a blend-relative path.
                    space.params.directory = b"//" + b"./" * 510
                    space.params.directory = b"//"


def save(sc, path, keep=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    sc.render.filepath = str(path)
    sc["authoring"] = "Hiyori Railway. Geometry constructed from local primitives. No image textures."
    sc["plate"] = path.stem
    sc["projection"] = "Orthographic miniature, side lit"
    bpy.context.view_layer.update()
    vertices = sum(len(o.data.vertices) for o in sc.objects if o.type == "MESH")
    print("GEOMETRY", path.name, len(PARTS), "props", vertices, "vertices", flush=True)
    if keep:
        keep.parent.mkdir(parents=True, exist_ok=True)
        bpy.context.preferences.filepaths.save_version = 0
        sc.render.filepath = "//" + "./" * 510
        sc.render.filepath = "//rendered/" + path.name
        for screen_ in bpy.data.screens:
            for area in screen_.areas:
                if area.type == "VIEW_3D":
                    area.spaces.active.region_3d.view_perspective = "CAMERA"
                    area.spaces.active.region_3d.view_camera_zoom = 16
                    area.spaces.active.overlay.show_overlays = False
                    area.spaces.active.shading.color_type = "MATERIAL"
        portable_browser_paths()
        bpy.ops.wm.save_as_mainfile(filepath=str(keep), compress=True, check_existing=False)
        sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return {
        "file": path.name,
        "meshVertices": vertices,
        "props": len(PARTS),
        "materials": len(COLORS),
        "camera": sc.camera.data.type,
        "resolution": [sc.render.resolution_x, sc.render.resolution_y],
        "samples": sc.cycles.samples,
    }
