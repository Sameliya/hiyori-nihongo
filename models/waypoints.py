"""Editable, geometry-only travel diary encounters between chapter postcards.

HIYORI_THREADS=2 blender -b --factory-startup --python-exit-code 1 \
  -P models/waypoints.py -- --save [day numbers, default all]
For a quick composition pass use --preview --output /tmp/my-previews instead.
"""
import argparse
from importlib import import_module
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import kit as k
from bevels import relieve_thin_edges
from letters import pigment

# Each chapter already has a scenic establishing shot. Two extra photographs
# depict the umbrellas and ramen stall. The theatre model belongs on day 91.
POSTCARDS = {1, 2, 7, 8, 12, 16, 22, 29, 36, 40, 43, 50, 57, 61, 71, 78, 82, 91, 92}
REGIONS = ((21, 'south'), (39, 'kansai'), (60, 'hills'),
           (77, 'harbor'), (90, 'winter'), (100, 'tokyo'))
STATIONS = [d for d in range(1, 101) if d not in POSTCARDS]


def build(day, output, preview=False, keep=False):
    k.layout(0)
    k.rng.seed(1741 + 100 + day)
    k.W, k.H = 9, 5.85
    k.paint = pigment
    slug = 'station-%03d' % day
    maker = import_module('stops_' + next(area for end, area in REGIONS if day <= end))
    elevation, center = maker.build(day) or (16, 1.78)
    width = 460 if preview else 880
    sc = k.camera_light(slug, width, 3 if preview else 8, False, elevation)
    sc.camera.location.z += center
    sc['day'] = day
    sc.view_settings.exposure, sc.view_settings.gamma = 0, 1
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.render.image_settings.quality = 80 if preview else 88
    sc.render.use_freestyle = True
    layer = bpy.context.view_layer.freestyle_settings.linesets[0]
    layer.linestyle = bpy.data.linestyles.new("Pencil")
    layer.select_crease = False
    layer.select_material_boundary = False
    layer.linestyle.color = (.084, .052, .045)
    layer.linestyle.alpha = .82
    layer.linestyle.thickness = width / 940
    assert any(o.type == 'MESH' for o in sc.objects), slug
    assert not any(n.type == 'TEX_IMAGE' for m in bpy.data.materials
                   if m.node_tree for n in m.node_tree.nodes), slug
    relieve_thin_edges(sc)
    record = k.save(sc, output / (slug + '.webp'),
                    k.ROOT / 'models/waypoints' / (slug + '.blend') if keep else None)
    print('ENCOUNTER', day, record['meshVertices'], flush=True)


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('days', nargs='*', type=int)
    cli.add_argument('--preview', action='store_true')
    cli.add_argument('--save', action='store_true')
    cli.add_argument('--output', type=Path)
    args = cli.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    if args.preview and (args.save or not args.output):
        cli.error('Supply a separate --output directory for previews and omit --save.')
    for item in args.days or STATIONS:
        if item not in STATIONS:
            cli.error('Day %s already has a chapter postcard or is not a travel day.' % item)
        build(item, (args.output or (k.ROOT / 'public/postcards')).resolve(), args.preview, args.save)
