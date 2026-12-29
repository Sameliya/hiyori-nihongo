"""Check the 17 assortments against their regenerated meshes, projections and actual alpha tiles.
blender -b -t 2 --factory-startup --python-exit-code 1 -P models/verify_pieces.py
With -- --rerender the 17 sheets are also rendered to a fresh directory and compared.
"""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import numpy as np
import pieces
from verify_letters import ROOT, digest, require, verify_shader
from verify_mementos import geometry

SCENES = ROOT / 'models/pieces'
ART = ROOT / 'public/mementos'


def inspect(name, directory, rerender):
    count = pieces.SHEETS[name][1]
    source = SCENES / (name + '.blend')
    path = ART / ('piece-' + name + '.webp')
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    require(not bpy.data.images and not bpy.data.libraries and not bpy.data.texts and
            not bpy.utils.blend_paths(absolute=False), name+' has external resources')
    require(scene['chapter'] == name and scene['choices'] == count, name+' plate metadata')
    require(scene.camera.data.type == 'ORTHO' and scene.render.use_freestyle and
            scene.render.film_transparent and scene.render.filepath == '//rendered/'+path.name,
            name+' camera or output')
    require((scene.render.resolution_x, scene.render.resolution_y) == (768,512), name+' size')
    boxes = sorted((ob for ob in scene.objects if ob.get('index') is not None), key=lambda ob: ob['index'])
    require([ob['index'] for ob in boxes] == list(range(count)), name+' wrong slot count')
    vertices=0
    for i, root in enumerate(boxes):
        points=[]
        for obj in root.children_recursive:
            if obj.type != 'MESH':
                continue
            points.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
            for material in obj.data.materials:
                verify_shader(material)
        require(len(points)>=24, name+' no mesh for '+str(i))
        vertices += len(points)
        dx = max(abs(p.x-4*(i%3-1)) for p in points)
        dy = max(abs(p.dot(pieces.UP)-(2-4*(i//3))) for p in points)
        require(1.65 < max(dx,dy) < 1.8, name+' incorrect projected bounds '+str(i))
    original=geometry(scene)
    image=bpy.data.images.load(str(path))
    require(tuple(image.size)==(768,512) and image.depth==32, name+' sheet dimensions')
    buf=np.empty(768*512*4,np.float32)
    image.pixels.foreach_get(buf)
    alpha=buf.reshape(512,768,4)[::-1,:,3]
    for i in range(6):
        x=256*(i%3)
        y=256*(i//3)
        tile=alpha[y:y+256,x:x+256]
        if i>=count:
            require(tile.max()<.03, name+' unexpected filled space')
            continue
        require((tile>.7).sum()>1800, name+' empty slot '+str(i))
        margins=np.concatenate([tile[:8],tile[-8:],tile.T[:8],tile.T[-8:]])
        require(margins.max()<.03, name+' bleeding across tile '+str(i))
    bpy.data.images.remove(image)
    fresh=pieces.compose(name)
    require(geometry(fresh)==original, name+' mesh difference')
    if rerender:
        test=directory/path.name
        pieces.k.save(fresh,test)
        require(digest(test)==digest(path), name+' WebP difference after regeneration')
    print('PIECES OK', name, count, vertices, flush=True)
    return count,vertices,path.stat().st_size


if __name__ == '__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    require(args in ([],['--rerender']), 'Only --rerender is supported')
    require({f.stem for f in SCENES.glob('*.blend')} == set(pieces.SHEETS),'Unexpected project set')
    require({f.stem[6:] for f in ART.glob('piece-*.webp')} == set(pieces.SHEETS),'Unexpected WebP set')
    with TemporaryDirectory(prefix='pieces-check-') as out:
        counts=[inspect(name,Path(out), bool(args)) for name in pieces.SHEETS]
    objects,vertices,size=map(sum,zip(*counts))
    require(objects==67,'Missing reply choices')
    print(f'VERIFIED {objects} pieces, {vertices} vertices, {size} bytes across {len(counts)} letters')
