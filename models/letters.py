"""Hand-built props and cel-shaded postcards for Along the Way.
blender -b -t 4 --factory-startup -P models/letters.py -- [name ...] [--preview]
No bitmaps, generative services or painted backplates are used.
"""
import argparse
import json
import sys
from math import sin, cos, pi, radians
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import kit as k
from bevels import relieve_thin_edges
import rail
import town
import land
import detail
import haru
from kit import box, ball, beam, cylinder, frustum, local, piece, stroke, u

INK = '393444'
BLUE = '355569'
WOOD = '83503e'
PAPER = 'fff1cf'
RED = 'd74e38'
SEASONS = ['pink', 'green', 'gold', 'red']
ART = ['hakata','unzen','naha','kobe','nara','osaka','kurashiki','aizome','hida',
       'kanazawa','gokayama','yokohama','aomori','otaru','gunma','theatre','tokyo',
       'rain','stall','coast','haru']


def pigment(name):
    """World-space key light with a three-step pigment ramp and paper grain."""
    if name in k.COLORS:
        return k.COLORS[name]
    mat = bpy.data.materials.new('Watercolour · ' + name)
    mat.use_nodes = True
    rgb = k.srgb(name.lstrip('+'))
    mat.diffuse_color = (*rgb, 1)
    k.COLORS[name] = mat
    nt = mat.node_tree
    nt.nodes.clear()
    def node(kind,x,y):
        ob = nt.nodes.new('ShaderNode'+kind)
        ob.location = x,y
        return ob
    dot = node('VectorMath', -660, 180)
    dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = (-.55,-.38,.74)
    geo = node('NewGeometry', -940, 150)
    noise = node('TexNoise', -680, -90)
    noise.inputs['Scale'].default_value = 18
    noise.inputs['Detail'].default_value = 3
    ramp = node('ValToRGB', -420, 180)
    ramp.color_ramp.interpolation = 'CONSTANT'
    low, high = ramp.color_ramp.elements
    high.position = .62
    ramp.color_ramp.elements.new(.17)
    low, mid, high = ramp.color_ramp.elements[:]
    glow = name.startswith('+')
    for layer, coeff in [(low,(.48,.57,.71)),(mid,(.83,.83,.85)),(high,(1.07,1.02,.94))]:
        layer.color = (*[min(1, color * (1.15 if glow else v) + .018) for color,v in zip(rgb,coeff)],1)
    grain = node('MixRGB', -100, 130)
    grain.blend_type = 'MULTIPLY'
    grain.inputs[0].default_value = .18
    emit = node('Emission', 140, 130)
    emit.inputs['Strength'].default_value = 1.08
    link = nt.links.new
    link(geo.outputs['Normal'],dot.inputs[0])
    link(geo.outputs['Position'],noise.inputs['Vector'])
    link(dot.outputs['Value'],ramp.inputs[0])
    link(ramp.outputs[0],grain.inputs[1])
    link(noise.outputs[0],grain.inputs[2])
    link(grain.outputs[0],emit.inputs[0])
    link(emit.outputs[0],node('OutputMaterial',340,130).inputs['Surface'])
    return mat


def setting(name, water=False, night=False, snow=False):
    k.SNOW = snow
    k.DUSK = night
    with piece('Paper sky, clouds and sun'):
        box((0,11,0),(40,.05,25),'343857' if night else 'a6ddeb')
        cylinder((-2.95,10,1.36),.62,.07,'+ffdb90' if night else '+fff3c3',n=52,rot=(pi/2,0,0))
        for j in range(13):
            x,y,z = u(-6,6),8,u(.4,2.25)
            ball((x,y,z),(u(.42,1.2),.12,u(.08,.24)),'69648a' if night else 'fff8e4')
        for j in range(14):
            ball((-7+j*1.1,7,u(-.76,-.35)),(u(1.2,2.3),.82,u(1.1,2.3)),
                 k.pick(['445272','54536f']) if night else k.pick(['73afa8','8dbdb6','74ada5']),10,False)
    with piece('Ground and shoreline'):
        box((0,0,-.25),(25,22,.42),'346582' if night else '6fc5ce' if water else 'e7ca96')
        box((0,3,-.18),(20,6.2 if water else 15,.36),'fffcf6' if snow else 'cdb08e' if night else 'ebcf9c')
        if water:
            for j in range(72):
                box((u(-6,6),u(-6,-.23),-.025),(u(.15,1.3),u(.018,.075),.01),
                    k.pick(['8fbccc','ffd28f'] if night else ['c7eee4','a8dcd8']))
        else:
            for j in range(9):
                box((0,-.35-j*.56,.006),(16,.026,.01),'bfd1d8' if snow else 'cfac83')
    with piece('Windbreak'):
        for j in range(17):
            land.broad((-6+j*.8,4.6,u(-.3,0)),u(.67,1.42),'pine' if snow else k.pick(['jade','green']))


def shop(x,y,size,turn=0,roof=BLUE,wall=PAPER,high=1,steep=False):
    town.house((x,y,0),size,turn,high,roof,wall,store=not steep,steep=steep)


def lamp(p,size=1):
    with local(p,0,size):
        cylinder((0,0,0),.24,.65,RED,n=24)
        for i in range(7):
            cylinder((0,0,-.29+.097*i),.246,.014,'ff9262',n=24)
        for dz in [-.36,.36]:
            cylinder((0,0,dz),.17,.1,INK,n=12)


def architecture(name):
    sky = name in ('kobe','osaka','yokohama','tokyo','hakata')
    water = name in ('kobe','yokohama','kurashiki','otaru','coast')
    snow = name in ('gokayama','otaru','gunma')
    night = name in ('kobe','otaru','aomori','osaka','unzen')
    setting(name,water,night,snow)
    if sky:
        with piece('Station skyline'):
            for i in range(12):
                x=-6+i*1.14
                h=u(1.7,3.28)
                box((x,3.6,h/2),(1,.85,h),k.pick(['658699','a4bab4','8392a1']))
                for j in range(1,int(h/.35)):
                    for kx in [-.28,0,.28]:
                        box((x+kx,3.15,j*.35),(.17,.05,.18),'+ffe7a1' if night else '446881')
    if name in ('hakata','coast','gunma'):
        if name!='coast':
            if name=='hakata':
                with piece('Hakata concourse',(0,1.55,.02),-.10):
                    box((0,0,1.35),(6,1.1,2.7),BLUE)
                    for i in range(12):
                        for j in range(4):
                            box((-2.75+i*.5,-.57,.5+j*.59),(.45,.08,.54),k.pick(['6595a9','86b4c6','a6d2d0']))
                    box((0,-.15,2.72),(6.5,1.72,.16),PAPER)
                    cylinder((0,-.67,2.12),.43,.18,INK,n=32,rot=(pi/2,0,0))
                    cylinder((0,-.77,2.12),.37,.05,'fff7db',n=32,rot=(pi/2,0,0))
                    stroke([(-.16,-.81,2.25),(0,-.81,2.12),(.21,-.81,2.26)],.046,INK)
            else:
                shop(-1,2,1.6,6,BLUE,PAPER,1,True)
            detail.station((-2.2,.12,.02),.14,1.0)
        else:
            town.lighthouse((-3.32,.52,0),.71)
            shop(2,1.45,1.17,-13)
            with piece("Seagull"):
                town.gull((1.6,1.2,2.86),.73)
        rail.express((.85,-1.55,.48),10 if name!='coast' else 5,.86,2,19,water)
    elif water:
        if name=='kobe':
            town.tower((2.5,1.34,0),.62,-10)
        for i in range(3):
            shop(-3.28+i*3.12,1.28,1.52,6-i*6,BLUE,
                 'cf724e' if name in ('yokohama','otaru') else 'fff5da',1 if name=='kobe' else 2)
        town.boat((-.6,-2.16,0),-10,1.07,name in ('kobe','yokohama'))
        if name=='kurashiki':
            with piece('Willow on the canal'):
                for i in range(16):
                    stroke([(-3,0,3.4),(-3+u(-.9,.9),-.6,3),(-3+u(-1,1),-.85,u(.35,1.55))],.07,'649356')
    elif name in ('osaka','kanazawa','nara','tokyo','aomori'):
        for i in range(2):
            shop(-3.05+6.22*i,0,1.79,31 if i==0 else -30,BLUE,'f3bf99' if i else PAPER,2)
        shop(.05,2.28,1.37,0,'9c4e3f',PAPER,2)
        with piece('Shopping street'):
            stroke([(-4,-1,3.9),(0,-.68,3.28),(4,-1,3.9)],.033,INK)
            for j in range(9):
                lamp(((j-4)*.87,-.86,2.94+.138*abs(j-4)),.72)
            if name=='aomori':
                for x in [-.85,.85]:
                    with local((x,-1.12,0),0,1.8):
                        lamp((0,0,.86),1.65)
                        box((0,0,.15),(.95,.87,.3),INK)
            else:
                for j in range(6):
                    detail.guy((u(-1.45,1.45),u(-2,.45),0),u(-2,2),j%2==0)
        if name=='nara':
            town.pagoda((1,3.91,0),.64,8)
    else:
        steep=name=='gokayama'
        for i in range(3):
            shop((i-1)*3.16,(1.65 if i==1 else .53),1.52,17-i*14,'ce673c' if name=='naha' else BLUE,PAPER,1 if steep else 2,steep)
        with piece('Local craft'):
            if name=='aizome':
                for x in [-3.1,3.1]:
                    box((x,-1,1.38),(.1,.1,2.76),WOOD)
                box((0,-1,2.62),(6.48,.08,.08),WOOD)
                for j in range(5):
                    x=(j-2)*1.13
                    box((x,-1,1.64),(.99,.06,1.86),['27508b','3267a0','3c80b1','254585','507d9f'][j])
                    for m in range(3):
                        for n in range(3):
                            box((x-.31+m*.31,-1.05,1.09+.44*n),(.16,.028,.16),PAPER,rot=(0,.785,0))
            elif name=='hida':
                for x in [-1.52,1.52]:
                    for dx in [-1.2,1.2]:
                        box((x+dx,-1,1),(.09,.09,2),WOOD)
                    for j in range(10):
                        box((x+(j-4.5)*.28,-1,1.84),(.285,1.48,.16),PAPER if j%2 else 'cf5042',rot=(.28,0,0))
                    box((x,-1,.50),(2.64,1,.98),WOOD)
                    for j in range(11):
                        ball((x+(j-5)*.23,-1.32,1.06),.14,'ed8246' if x>0 else '86ad46')
            elif name=='naha':
                for i in range(8):
                    x=(i-3.5)*.82
                    height=u(.6,1.45)
                    with local((x,-1.38,.01),0,(1,1,height)):
                        cylinder((0,0,.28),.24,.54,'94503c',n=24,r2=.41)
                        cylinder((0,0,.74),.41,.38,'de8960',n=24,r2=.22)
                        cylinder((0,0,.98),.26,.13,BLUE,n=24)
            elif name=='unzen':
                cylinder((0,-1.4,.17),1.94,.35,'a99b83',n=30)
                cylinder((0,-1.4,.37),1.73,.06,'73d6d8',n=30)
                for j in range(4):
                    stroke([(j*.59-.92+.09*sin(i),-1.42,.56+i*.103) for i in range(14)],.063,'f5edcf')
            else:
                for x in [-3,-1,1,3]:
                    land.pine((x,-1.9,0),.72)
    if name=='tokyo':
        with piece('Red pillar postbox',(-1.10,-2.7,0),.12):
            cylinder((0,0,.17),.72,.34,INK,n=24)
            cylinder((0,0,1.26),.59,2.06,RED,n=32)
            cylinder((0,0,2.34),.66,.15,'bd352b',n=32)
            ball((0,0,2.42),(.62,.62,.19),RED)
            box((0,-.60,1.83),(.74,.09,.18),INK)
            box((0,-.609,1.46),(.42,.05,.06),PAPER)
            box((0,-.609,1.32),(.42,.05,.06),PAPER)
            box((0,-.61,1.21),(.06,.05,.22),PAPER)
            box((0,-.602,.79),(.52,.04,.43),PAPER)
    if name=='kanazawa':
        with piece('Tea benches'):
            for x in [-2,2]:
                box((x,-2,.52),(2.55,.79,.14),RED)
                for dx in [-1,1]:
                    box((x+dx,-2,.25),(.12,.64,.50),WOOD)
                cylinder((x,-1.52,1.36),.052,2.72,WOOD)
                cylinder((x,-1.52,2.67),1.49,.53,'b63344',n=20,r2=.08)
    if name=='osaka':
        with piece('Shopping arcade ceiling'):
            for i in range(5):
                stroke([(-2,-.18+i*.83,3.3),(0,-.18+i*.83,4.34),(2,-.18+i*.83,3.3)],.09,PAPER)
            for i in range(7):
                cylinder((-1.62+.56*i,-1.8,3.64),.168,.52,'+fec276')
    with piece('Trees and verge'):
        for side in [-1,1]:
            land.broad((side*4.82,-.26,0),1.48,'pine' if snow else ('pink' if name in ('hakata','nara','coast') else 'green'))
            for j in range(7):
                ball((side*u(3.32,4.8),u(-4.5,-3.2),.05),u(.23,.66),'f7fbff' if snow else k.pick(['719958','79b79a','eeb4bc']))

def interior(name):
    """Three stage sets with fixed orthographic blocking for playable objects."""
    with piece('Floor and walls'):
        for i in range(23):
            box((0, i*.54-6, -.09),(18,.526,.18),'835548' if name=='theatre' else 'b77b52')
        box((0,5,2),(17,.16,10),'883e39' if name=='theatre' else 'edce9c')
        for i in range(17):
            box((i-8,4.84,2.52),(.08,.1,6),'ac5741' if name=='theatre' else WOOD)
    if name=='theatre':
        with piece('Proscenium and pleated velvet curtains'):
            box((0,2,0),(12,4.5,.94),'c9915e')
            box((0,2,.49),(12,4.54,.06),'e8b46e')
            box((0,4.5,2.26),(9,.18,4.7),'2f3049')
            for x in [-3.5,3.5]:
                for j in range(7):
                    cylinder((x+(j-3)*.31,1.1+cos(j*pi)*.07,2.87),.24,4.8,
                             'c94a45' if j%2 else '932e44',n=16)
                box((x,1,2.34),(2,.32,.17),'f9bf51')
            for j in range(11):
                ball((j*.94-4.7,1,4.59),(.8,.34,.85),'a3333e')
            cylinder((0,2.24,.545),1.86,.02,'fff1bd',n=48)
            for x,c in [(-.58,RED),(.68,BLUE)]:
                with local((x,1.85 if x<0 else 2.85,.55),.45 if x<0 else -.64,2.65):
                    detail.guy((0,0,0),0)
                    box((.11,-.18,.43),(.23,.019,.14),PAPER if c==RED else 'c7cbe0')
                    stroke([(0,-.2,.495),(.11,-.2,.43),(.22,-.2,.495)],.008,WOOD)
        for row in range(3):
            with piece('Audience row '+str(row+1),(0,-1-row*1.34,.08*row)):
                for i in range(10):
                    x=(i-4.5)*.94
                    box((x,0,.38),(.83,.7,.19),'964149',.04)
                    box((x,-.3,.75),(.83,.16,.91),'a74948',.09)
                    if (i+row)%4:
                        ball((x,0,1.14),(.31,.29,.35),k.pick([INK,'674130','604147']))
    elif name=='rain':
        with piece('Rain garden'):
            box((0,3,2.7),(14,.16,6),'aacbd1')
            for i in range(7):
                land.broad((-4+i*1.3,2.45,.2),u(.93,1.56),'jade')
            for i in range(34):
                ball((u(-5,5),1.5,u(.26,1.12)),(.34,.22,.28),k.pick(['8f8bb5','cab5e5','6594c5']))
            for i in range(46):
                x,z=u(-5,5),u(.2,4.7)
                beam((x,1.13,z),(x-.05,1.13,z-.42),.019,'d8ebeb')
        with piece('Timber entrance'):
            for x in [-4.2,4.2]:
                box((x,.46,2),(2,.27,6),PAPER)
                for j in range(7):
                    box((x-.97+j*.32,.27,2),(.095,.14,6),WOOD)
                for j in range(6):
                    box((x,.27,j*.82),(2,.16,.078),WOOD)
                detail.lantern((x,-1.2,0),1.26)
            for z in [.15,3.8,4.3]:
                box((0,.55,z),(11,.3,.22),WOOD)
            for x in [-3.17,3.17]:
                box((x,.27,2),(.23,.41,6),WOOD)
            for i in range(6):
                box(((i-2.5)*1.01,.15,3.7),(.965,.1,1.18),'23665f')
                cylinder(((i-2.5)*1.01,.085,3.66),.21,.036,PAPER,n=32,rot=(pi/2,0,0))
        for x,c in zip([-2.3,0,2.3],[RED,INK,'fffff2']):
            with piece('Folded umbrella · '+c,(x,-1.34,.03)):
                cylinder((0,0,1.77),.046,3.5,INK)
                curve=[(.27+.27*cos(pi-j*pi/16),0,3.48+.27*sin(pi-j*pi/16)) for j in range(17)]
                stroke(curve+[(.54,0,3.32)],.115,'c78032',rounded=True)
                ball((.54,0,3.32),.06,'c78032')
                for j in range(10):
                    with local(rot=j*pi/5):
                        cylinder((.18,0,1.58),.21,2.32,c,n=7,r2=.094)
                cylinder((0,0,.32),.03,.35,c,n=10,r2=.42)
                cylinder((0,0,2.81),.292,.28,c,n=10,r2=.058)
                cylinder((0,0,1.68),.366,.13,WOOD,n=28)
                ball((0,-.365,1.68),.056,'f6b858')
        with piece('Rack'):
            for x in [-3.11,3.11]:
                box((x,-1.35,.6),(.18,1.29,1.18),WOOD)
            box((0,-1.98,.9),(6.54,.15,.18),'ba7743')
            box((0,-1.4,.13),(6.5,1.35,.18),WOOD)
    else:
        with piece('Yatai at closing time'):
            for x in [-3.2,3.2]:
                box((x,.35,2),(.18,.2,5),WOOD)
                lamp((x,-.2,2.65),1.92)
            for j in range(11):
                x=(j-5)*.83
                box((x,-.1,4.03),(.79,.15,1.56),RED if j%2 else 'bd3d2b')
                box((x,-.2,3.48),(.79,.05,.043),PAPER)
            for i in range(6):
                cylinder(((i-2.5)*1.25,3.68,.9),.37,1.74,k.pick([BLUE,'758c5e','833625',WOOD]))
                cylinder(((i-2.5)*1.25,3.68,1.92),.16,.41,INK)
            box((0,-.65,.45),(11,5.5,1.13),WOOD)
            for j in range(8):
                box((0,1.76-j*.68,1.02),(11,.664,.088),'e0a55f')
        with piece('Ramen with egg and scallions',(-1.12,-1,1.09)):
            cylinder((0,0,.47),.69,.94,'fff4d5',n=48,r2=1.46)
            cylinder((0,0,.84),1.39,.13,RED,n=48,r2=1.5)
            cylinder((0,0,.94),1.39,.04,'c87e39',n=48)
            for j in range(7):
                stroke([(-.91+i*.1,-.6+.16*j+sin(i*.92+j)*.084,.98) for i in range(18)],.06,'f5ce67')
            for x,y in [(-.61,.42),(-.65,-.29)]:
                ball((x,y,1.05),(.35,.29,.16),PAPER)
                ball((x,y,1.16),(.2,.19,.095),'ee8c22')
            for j in range(21):
                cylinder((u(.18,.74),u(-.66,.67),1.05),.082,.08,'368053',n=10)
            for i in range(3):
                stroke([(i*.59-.62+.12*sin(j*.59+i),-.12,1.39+j*.068) for j in range(15)],.044,'ffffff')
        with piece('Gyoza and chopsticks',(1.92,-1,1.1)):
            ball((0,0,.11),(1.2,.79,.15),BLUE)
            for i in range(4):
                with local(((i-1.5)*.45,0,.31),-.37):
                    ball((0,0,0),(.216,.44,.25),'fff0c0')
                    for j in range(4):
                        ball((0,.135*(j-1.5),.19),(.052,.061,.118),'edbd72')
            for y in [-1.24,-1.43]:
                beam((-1.6,y,.1),(1.6,y+.39,.1),.069,INK)


def build(name,width,dest,keep):
    k.layout(0)
    k.rng.seed(1741+ART.index(name))
    k.W=9
    k.H=5.85
    k.paint=pigment
    dog=name=='haru'
    if dog:
        haru.make()
    elif name in ('stall','rain','theatre'):
        interior(name)
    else:
        architecture(name)
    if name=='coast':
        k.H=4.18
    scene=k.camera_light(name, width, 8, dog, 10 if dog else 24 if name=='stall' else 16)
    scene.camera.location.z+=0 if dog else 1.25 if name=='coast' else 1.78
    scene.view_settings.exposure=0
    scene.view_settings.gamma=1
    scene.cycles.use_denoising=False
    scene.cycles.max_bounces=0
    scene.render.image_settings.quality=90
    scene.render.use_freestyle=True
    layer=bpy.context.view_layer.freestyle_settings.linesets[0]
    layer.linestyle=bpy.data.linestyles.new("Pencil")
    layer.select_crease=False
    layer.select_material_boundary=False
    layer.linestyle.color=(.084,.052,.045)
    layer.linestyle.alpha=.82
    layer.linestyle.thickness=width/940
    relieve_thin_edges(scene)
    result = k.save(scene,dest / ('letter-'+name+'.webp'), keep / (name+'.blend') if keep else None)
    print('POSTCARD',name,result['meshVertices'],flush=True)


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('names',nargs='*')
    cli.add_argument('--preview',action='store_true')
    cli.add_argument('--save',action='store_true')
    cli.add_argument('--output',type=Path,default=k.ROOT/'public/postcards')
    args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
    for item in args.names or ART:
        if item not in ART:
            cli.error(item)
        build(item, 560 if args.preview else (480 if item=='haru' else 960),
              args.output.resolve(),k.ROOT/'models/letters' if args.save else None)
