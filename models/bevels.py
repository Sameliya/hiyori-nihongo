"""Protect the corners of thin pieces from a fully clamped Blender bevel."""
import bpy


def relieve_thin_edges(scene):
    # Clamp Overlap can reduce a bevel exactly to the point where opposing
    # loops touch. Keep the modifier editable. Apply the least reduction that
    # leaves a positive area on all triangles of this particular part.
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    changed = 0
    for ob in scene.objects:
        if ob.type != 'MESH' or not ob.modifiers:
            continue
        bevels = [m for m in ob.modifiers if m.type == 'BEVEL']
        if not bevels:
            continue
        original = [m.width for m in bevels]
        for factor in [1, .85, .65, .4, .25, .12, .04, 0]:
            if factor != 1:
                for mod, width in zip(bevels, original):
                    mod.width = width * factor
                bpy.context.view_layer.update()
            if all(tri.area > 0 for tri in ob.evaluated_get(graph).data.loop_triangles):
                changed += int(factor != 1)
                if factor == 0:
                    for mod in bevels:
                        ob.modifiers.remove(mod)
                break
        else:
            raise ValueError('Degenerate source geometry in ' + ob.name)
    return changed
