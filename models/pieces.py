"""Build a projected tray of tactile reply pieces for each letter.

HIYORI_THREADS=2 blender -b -t 2 --factory-startup --python-exit-code 1 \
  -P models/pieces.py -- --save [chapter ...]
All pieces remain editable objects, not composited bitmaps.
"""
import argparse
import sys
from importlib import import_module
from math import cos, sin, radians
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
from mathutils import Matrix, Vector
import kit as k
from bevels import relieve_thin_edges
from letters import pigment

SHEETS = {
    'hakata': ('south',3), 'unzen': ('south',4), 'naha': ('south',3),
    'kobe': ('west',3), 'nara': ('west',5), 'osaka': ('west',3),
    'kurashiki':('river',4), 'aizome':('river',3), 'hida':('river',6),
    'kanazawa':('gallery',4), 'gokayama':('gallery',4), 'yokohama':('gallery',4),
    'aomori':('north',4), 'otaru':('north',4), 'gunma':('north',4),
    'theatre':('final',5), 'tokyo':('final',4)
}
TILT = 32
THETA = radians(TILT)
UP = Vector((0,sin(THETA),cos(THETA)))
EYE = Vector((0,-cos(THETA),sin(THETA)))


def arrange(scene, index, objects):
    """Place complete rigid groups in a square camera aperture."""
    bpy.context.view_layer.update()
    points = [ob.matrix_world @ pt.co for ob in objects if ob.type == 'MESH' for pt in ob.data.vertices]
    if not points:
        raise ValueError(f'No geometry for choice {index}')
    x = [pt.x for pt in points]
    y = [pt.dot(UP) for pt in points]
    z = [pt.dot(EYE) for pt in points]
    center = lambda vals: (min(vals) + max(vals)) / 2
    focus = Vector((center(x),0,0)) + center(y)*UP + center(z)*EYE
    scale = 3.45 / max(max(x)-min(x),max(y)-min(y))
    target = Vector(((index%3-1)*4,0,0)) + (2-4*(index//3))*UP
    holder = bpy.data.objects.new('Choice %02d' % (index+1), None)
    holder['index'] = index
    holder.empty_display_size = 0.24
    scene.collection.objects.link(holder)
    for ob in objects:
        if ob.parent is None:
            ob.parent = holder
    holder.matrix_world = Matrix.Translation(target) @ Matrix.Scale(scale,4) @ Matrix.Translation(-focus)
    bpy.context.view_layer.update()


def compose(name,width=768):
    family,count = SHEETS[name]
    model = import_module('pieces_' + family)
    k.layout(0)
    k.paint = pigment
    k.W, k.H = 12, 8
    k.rng.seed(60347 + list(SHEETS).index(name))
    scene = bpy.context.scene
    scene['chapter'] = name
    scene['choices'] = count
    for i in range(count):
        k.collection(f'{i+1:02} · {name}')
        existing = set(scene.objects)
        model.build(name,i)
        spawned = [obj for obj in scene.objects if obj not in existing]
        arrange(scene,i,spawned)
    k.W, k.H = 12, 8
    sc=k.camera_light('Letter pieces · '+name,width,8 if width==768 else 3,True,TILT)
    sc.view_settings.exposure = 0
    sc.view_settings.gamma = 1
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.render.image_settings.quality=92
    sc.render.use_freestyle=True
    lines = bpy.context.view_layer.freestyle_settings.linesets[0]
    lines.linestyle = bpy.data.linestyles.new('Fine brush')
    lines.select_crease=False
    lines.select_material_boundary=False
    lines.linestyle.color=(.065,.035,.028)
    lines.linestyle.alpha=.9
    lines.linestyle.thickness=width/655
    relieve_thin_edges(sc)
    return sc


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('names',nargs='*')
    cli.add_argument('--preview',action='store_true')
    cli.add_argument('--save',action='store_true')
    cli.add_argument('--output',type=Path)
    args=cli.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if args.preview and (args.save or not args.output):
        cli.error('Previews require an independent --output directory and no --save')
    for name in args.names or SHEETS:
        if name not in SHEETS:
            cli.error(name)
        out=(args.output or (k.ROOT/'public/mementos')).resolve()
        result=k.save(compose(name,480 if args.preview else 768),out/('piece-'+name+'.webp'),
                      k.ROOT/'models/pieces'/(name+'.blend') if args.save else None)
        print('PIECES',name,result['meshVertices'],flush=True)


if __name__=='__main__':
    main()
