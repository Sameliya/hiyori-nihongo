"""Read-only check of the eleven saved railway models against their builders.

Run in a new Blender process. -- --self-test checks the comparator in isolation.
The historical byte-for-byte audit in rebuild_check.py is intentionally separate.
"""

import sys
from collections import Counter
from dataclasses import dataclass, replace
from pathlib import Path

import bpy
import numpy as np
from mathutils.kdtree import KDTree

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import districts
import haru
import kit

# Component-wise, in scene units, never relative to object size. Blender 5.2.3
# vs 5.2.6 showed maxima of 1.90735e-6 (positions) and 5.96047e-8 (matrix).
POSITION = 2e-6
MATRIX = 1e-7


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


@dataclass
class Mesh:
    vertices: np.ndarray
    transform: np.ndarray
    edges: np.ndarray
    loops: np.ndarray
    lengths: np.ndarray
    materials: tuple
    slots: np.ndarray
    smooth: np.ndarray
    settings: tuple


def values(collection, field, dtype=np.int32, width=1):
    array = np.empty(len(collection) * width, dtype=dtype)
    collection.foreach_get(field, array)
    return array if width == 1 else array.reshape(-1, width)


def pigment(mat):
    """Capture kit.paint's actual colours and shader properties, including glow."""
    tree = mat.node_tree
    require(tree and len(tree.nodes) == 2 and len(tree.links) == 1, mat.name + ": shader tree")
    link = tree.links[0]
    node = link.from_node
    require(
        node.type in {"BSDF_DIFFUSE", "EMISSION"}
        and not node.mute
        and link.to_node.type == "OUTPUT_MATERIAL"
        and link.to_socket.name == "Surface"
        and not link.is_muted,
        mat.name + ": shader link",
    )
    param = "Strength" if node.type == "EMISSION" else "Roughness"
    return (
        mat.name,
        tuple(mat.diffuse_color),
        node.type,
        tuple(node.inputs["Color"].default_value),
        node.inputs[param].default_value,
        tuple(node.inputs["Normal"].default_value) if "Normal" in node.inputs else (),
    )


def settings(obj):
    bevels = []
    for m in obj.modifiers:
        require(m.type == "BEVEL", obj.name + ": unexpected modifier")
        bevels.append(
            (
                m.show_render,
                m.width,
                m.segments,
                m.limit_method,
                m.angle_limit,
                m.use_clamp_overlap,
                m.harden_normals,
                m.profile,
            )
        )
    return (obj.parent.name if obj.parent else None, obj.hide_render, tuple(bevels))


def snapshot():
    bpy.context.view_layer.update()
    items, palette = {}, {}
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        names = []
        for slot in obj.material_slots:
            mat = slot.material
            require(mat is not None, obj.name + ": empty material slot")
            if mat.name not in palette:
                palette[mat.name] = pigment(mat)
            names.append(palette[mat.name])
        items[obj.name] = Mesh(
            values(mesh.vertices, "co", np.float32, 3),
            np.array(obj.matrix_world, dtype=np.float64),
            values(mesh.edges, "vertices", np.int32, 2),
            values(mesh.loops, "vertex_index"),
            values(mesh.polygons, "loop_total"),
            tuple(names),
            values(mesh.polygons, "material_index"),
            values(mesh.polygons, "use_smooth", np.bool_),
            settings(obj),
        )
    return items


def match(saved, rebuilt):
    """Map each rebuilt index to a saved index without merging coincident vertices."""
    require(saved.shape == rebuilt.shape, "vertex count")
    require(np.isfinite(saved).all() and np.isfinite(rebuilt).all(), "non-finite coordinate")
    indices = np.arange(len(saved), dtype=np.int32)
    moved = np.flatnonzero(np.any(np.abs(saved - rebuilt) > POSITION, axis=1))
    if moved.size:
        # Only reassign unresolved indices. Common vertices keep their identity,
        # including coincident copies belonging to different corners or seams.
        tree = KDTree(len(moved))
        for i in moved:
            tree.insert(saved[i], int(i))
        tree.balance()
        for i in moved:
            matches = [
                j
                for _, j, _ in tree.find_range(rebuilt[i], 2 * POSITION)
                if np.all(np.abs(saved[j] - rebuilt[i]) <= POSITION)
            ]
            require(len(matches) == 1, f"vertex {i}: {len(matches)} compatible positions")
            indices[i] = matches[0]
        require(len(np.unique(indices[moved])) == len(moved), "many-to-one vertex mapping")
    return indices, len(moved)


def faces(mesh, loops):
    """Retain winding, face multiplicity, smoothing and material assignment."""
    result = Counter()
    offset = 0
    for length, slot, smooth in zip(mesh.lengths, mesh.slots, mesh.smooth, strict=True):
        ring = tuple(loops[offset : offset + length])
        require(len(ring) == length >= 3 and len(set(ring)) == length, "invalid face")
        first = ring.index(min(ring))
        result[ring[first:] + ring[:first], slot, smooth] += 1
        offset += length
    require(offset == len(loops), "unassigned corner")
    return result


def world(mesh):
    return mesh.vertices @ mesh.transform[:3, :3].T + mesh.transform[:3, 3]


def compare(saved, rebuilt):
    require(saved.settings == rebuilt.settings, "parent, visibility or bevel changed")
    require(saved.materials == rebuilt.materials, "materials or shader parameters changed")
    matrix = np.abs(saved.transform - rebuilt.transform).max()
    require(matrix <= MATRIX, f"transform changed by {matrix:.9g}")
    indices, count = match(saved.vertices, rebuilt.vertices)
    local = np.abs(saved.vertices[indices] - rebuilt.vertices).max(initial=0)
    error = np.abs(world(saved)[indices] - world(rebuilt)).max(initial=0)
    require(local <= POSITION and error <= POSITION, f"coordinates changed by {local:.9g}, {error:.9g}")

    edges = indices[rebuilt.edges]
    if not np.array_equal(saved.edges, edges):
        original = Counter(map(tuple, np.sort(saved.edges, axis=1)))
        require(original == Counter(map(tuple, np.sort(edges, axis=1))), "edge connections changed")
    loops = indices[rebuilt.loops]
    if not all(
        np.array_equal(left, right)
        for left, right in (
            (saved.loops, loops),
            (saved.lengths, rebuilt.lengths),
            (saved.slots, rebuilt.slots),
            (saved.smooth, rebuilt.smooth),
        )
    ):
        require(
            faces(saved, saved.loops) == faces(rebuilt, loops),
            "face loops, winding, smoothing or material assignment changed",
        )
    return count, local, error, matrix


def inspect(name):
    source = kit.ROOT / "models/scenes" / (name + ".blend")
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    require(bpy.context.scene.get("plate") == name, name + ": wrong saved scene")
    original = snapshot()
    if name == "haru":
        kit.layout()
        haru.make()
    else:
        zone, square = kit.REGIONS.index(name.removesuffix("-square")), name.endswith("-square")
        kit.layout(zone, square)
        districts.build(zone, square)
    rebuilt = snapshot()
    require(original and original.keys() == rebuilt.keys(), name + ": mesh names changed")
    changed = remapped = vertices = 0
    maxima = np.zeros(3)
    for label, mesh in original.items():
        try:
            count, *errors = compare(mesh, rebuilt[label])
        except ValueError as exc:
            raise ValueError(f"{name} / {label}: {exc}") from exc
        changed += int(count > 0)
        remapped += count
        vertices += len(mesh.vertices)
        maxima = np.maximum(maxima, errors)
    print(f"CHECKED {name}: {len(original)} meshes, {vertices} vertices, {remapped} remapped", flush=True)
    return np.array([len(original), vertices, changed, remapped]), maxima


def self_test():
    a = Mesh(
        np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], np.float32),
        np.eye(4),
        np.array([[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]]),
        np.array([0, 1, 2, 0, 2, 3]),
        np.array([3, 3]),
        (("red", 0.8), ("blue", 0.6)),
        np.array([0, 1]),
        np.array([True, False]),
        (),
    )
    # Swap vertex 0 and 1, swap triangles, and rotate each triangle's first corner.
    valid = replace(
        a,
        vertices=a.vertices[[1, 0, 2, 3]] + POSITION / 4,
        edges=np.array([[0, 1], [0, 2], [2, 3], [3, 1], [1, 2]]),
        loops=np.array([2, 3, 1, 0, 2, 1]),
        slots=a.slots[::-1],
        smooth=a.smooth[::-1],
    )
    require(compare(a, a)[0] == 0 and compare(a, valid)[0] == 2, "valid permutation rejected")
    displaced = a.vertices.copy()
    displaced[2, 2] += 5 * POSITION
    moved = np.eye(4)
    moved[0, 3] = MATRIX * 3
    scaled = replace(a, transform=np.diag([8, 1, 1, 1]))
    duplicate = replace(a, vertices=a.vertices[[0, 0, 2, 3]])
    cases = [
        (a, replace(a, vertices=displaced), "compatible positions"),
        (a, replace(a, vertices=a.vertices * np.nan), "non-finite"),
        (a, replace(a, vertices=a.vertices[[1, 0, 0, 3]]), "many-to-one"),
        (duplicate, replace(a, vertices=a.vertices[[2, 3, 0, 0]]), "2 compatible positions"),
        (a, replace(a, transform=moved), "transform changed"),
        (scaled, replace(scaled, vertices=a.vertices + POSITION / 2), "coordinates changed"),
        (a, replace(a, edges=a.edges[[0, 0, 2, 3, 4]]), "edge connections"),
        (a, replace(a, loops=np.array([0, 2, 1, 0, 2, 3])), "winding"),
        (a, replace(a, slots=a.slots[::-1]), "assignment"),
        (a, replace(a, materials=(("red", 0.9), ("blue", 0.6))), "shader"),
        (a, replace(a, smooth=~a.smooth), "smoothing"),
        (a, replace(a, settings=("new bevel",)), "bevel"),
    ]
    for base, other, expected in cases:
        try:
            compare(base, other)
        except ValueError as exc:
            require(expected in str(exc), f"expected {expected}, got {exc}")
            continue
        raise ValueError(f"self-test accepted {expected}")
    print(f"SELF-TEST: 2 equivalent cases, {len(cases)} changes rejected", flush=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    require(args in ([], ["--self-test"]), "Only --self-test is supported")
    self_test()
    if not args:
        require(bpy.app.background, "Run in a fresh background Blender process")
        names = [zone + suffix for zone in kit.REGIONS for suffix in ("", "-square")] + ["haru"]
        saved = {p.stem for p in (kit.ROOT / "models/scenes").glob("*.blend")}
        require(saved == set(names) and len(saved) == 11, "Expected exactly 11 railway scenes")
        totals = np.zeros(4, dtype=np.int64)
        peak = np.zeros(3)
        for item in names:
            counts, maxima = inspect(item)
            totals += counts
            peak = np.maximum(peak, maxima)
        print(
            f"VERIFIED {len(names)} scenes, {totals[0]} meshes, {totals[1]} vertices, "
            f"{totals[3]} remapped vertices across {totals[2]} meshes. "
            f"Max deltas local={peak[0]:.9g} world={peak[1]:.9g} matrix={peak[2]:.9g}"
        )
