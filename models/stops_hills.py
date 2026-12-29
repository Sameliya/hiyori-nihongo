"""Small sets on the road from the indigo workshop to the mountain cinema."""
from math import sin, cos, pi, radians, tau

import haru
import kit as k
import land
import letters
import town
from kit import ball, beam, box, cylinder, frustum, local, piece, stroke, u
from letters import BLUE, INK, PAPER, RED, WOOD, lamp, setting, shop

BIRCH = 'e8ad6c'
HONEY = 'bb7241'
COFFEE = '623d36'
BRASS = 'efb146'
CREAM = 'fffae7'
TEAL = '31878c'
JADE = '3f865a'
MOSS = '9dba56'
BERRY = 'bc4555'
NAVY = '283653'
GLASS = '8ecad3'
PINK = 'f5978b'
BOOKS = [TEAL, RED, BRASS, BLUE, PAPER, BERRY, JADE, '93b5bd', 'bc8879']


def dial(x, y, z, r, col, d=.045, n=36):
    cylinder((x, y, z), r, d, col, n=n, rot=(pi/2, 0, 0))


def cord(path, w, col):
    stroke(k.loop(path, 6, False), w, col, rounded=True)


def rim(x, y, z, r, w, color, start=0, stop=tau):
    steps = max(10, int(abs(stop-start)*6.4))
    stroke([(x + r*cos(a), y, z + r*sin(a))
            for a in [start+(stop-start)*i/steps for i in range(steps+1)]], w, color, rounded=True)


def shade(x, y, h, sx, sy, col='8d593f'):
    ball((x+.09, y-.055, h+.008), (sx, sy, .012), col, 22)


def desk(top=0, tint=BIRCH, dark=HONEY, front=5, back=4):
    with piece('Boards with inlaid joints'):
        box((0, (back-front)/2, top-.28), (18, back+front, .44), dark)
        for i in range(front+back):
            y = i-front+.5
            box((0, y, top-.07), (18, .983, .14), tint, .012)
            for x in [-3.8, 3.8]:
                cylinder((x, y, top), .036, .014, dark)
            for j in range(2):
                x = u(-4,3)
                box((x, y+u(-.4,.4), top+.003), (u(.26,1.85),.009,.004),dark)


def stems(p, size, count=8, flowers=True, col=TEAL, petals=(CREAM, BRASS, PINK)):
    with local(p, scale=size):
        shade(0,0,0,.51,.45)
        cylinder((0,0,.35), .32, .7, col, .025, 24, r2=.47)
        cylinder((0,0,.68), .50, .12, col, .024, 24)
        cylinder((0,0,.747), .426, .02, COFFEE, n=24)
        for i in range(count):
            a = i*2.4
            x,y,z = .53*cos(a), .43*sin(a), u(1.05,1.83)
            beam((x*.23,y*.23,.6),(x,y,z),.03,JADE,round=True)
            ball((x*.81,y*.79,z-.22),(.14,.08,.31),k.pick([MOSS,JADE,'679b54']),10,
                 rot=(.5*sin(a),.89*cos(a),.4*a))
            if flowers:
                with local((x,y,z),(.48,0,x)):
                    bloom = k.pick(petals)
                    for j in range(5):
                        with local(rot=(0,j*tau/5,0)):
                            ball((0,0,.123),(.11,.075,.151),bloom,9)
                    ball((0,-.07,0),.088,'ee912b',10)


def picture(w, h, snowy=False, edge=CREAM):
    """A cut-paper photograph with two overlapping ridgelines, locally facing -y."""
    box((0,0,0),(w,.045,h),edge,.014)
    iw, ih = w*.86, h*.75
    box((0,-.028,.04*h),(iw,.025,ih),GLASS)
    dial(.23*iw,-.047,.22*ih,.116*ih,'+ffedab',.013)
    for j,(x,s,c) in enumerate([(-.13,.35,'658db0'),(.17,.30,'34787b')]):
        with local((x*iw,-.06-j*.02,-ih*.09),(pi/2,0,0)):
            k.poly([(-s*iw,-.18*ih),(0,.35*ih),(.93*s*iw,-.18*ih)],0,.014,c)
            if snowy:
                k.poly([(-.37*s*iw,.16*ih),(0,.36*ih),(.35*s*iw,.15*ih),(.05*iw,.19*ih)],.015,.02,CREAM)
    box((0,-.093,-ih*.21),(iw,.024,.188*ih),'5da9b8')
    for j in range(3):
        box(((j-1)*iw*.23,-.107,(-.24+j%2*.076)*ih),(.13*iw,.015,.019*ih),PAPER)


def pencil(p, size, angle, col=BRASS):
    with local(p,angle,size):
        cylinder((0,0,.07),.078,1.7,col,n=6,rot=(0,pi/2,0))
        cylinder((.95,0,.07),.078,.22,PAPER,n=6,r2=.009,rot=(0,pi/2,0))
        cylinder((1.05,0,.07),.031,.076,INK,n=6,r2=.001,rot=(0,pi/2,0))
        for x,c in [(-.79,BLUE),(-.91,PINK)]:
            cylinder((x,0,.07),.081,.12,c,n=8,rot=(0,pi/2,0))


def book(x,y,z,size,color,turn=0):
    with local((x,y,z),turn,size):
        box((0,0,.124),(1.62,1.20,.19),PAPER,.02)
        for dz in [.026,.236]:
            box((0,0,dz),(1.7,1.29,.05),color,.012)
        box((0,-.61,.13),(1.71,.115,.26),color,.045)
        for side in [-1,1]:
            for off in (.57,.64):
                box((side*off,-.675,.13),(.03,.016,.204),BRASS)
        box((.22,0,.268),(.72,.5,.014),CREAM)


def pane_wall(x=0,w=6,tint='aacbd1',side='eed0a2',base=1,y=2.6, bars=5, frame=WOOD):
    with piece('Sash window and sill',(x,y,0)):
        box((0,.15,2),(20,.19,12),side)
        box((0,0,3+base),(w,.15,6),tint)
        for i in range(bars+1):
            box(((i/bars-.5)*w,-.1,base+3),(.095,.11,6),frame)
        for z in [base,base+1.55,base+3.1]:
            box((0,-.11,z),(w+.2,.12,.096),frame)
        box((0,-.18,base-.06),(w+.44,.47,.14),frame,.024)
        for j in [-1,1]:
            box((j*(w/2+.09),-.04,base+3),(.17,.15,6),frame)
        for j in range(bars):
            sx = (j+.5)*w/bars - w/2
            for o in [-.12,.046]:
                beam((sx-.24+o,-.08,base+2),(sx+.18+o,-.08,base+2.88),.055,'cbe5d8')


def radio():
    desk(tint='c98950')
    pane_wall(-.35,5.1,'51768b','44717c',.72,2.35)
    with piece('Pendulum at the back of the studio',(3.06,2,1)):
        box((0,0,1.34),(1.66,.46,2.7),COFFEE,.09)
        for z in [.08,2.61]:
            box((0,0,z),(1.83,.54,.15),HONEY,.04)
        box((0,-.25,.7),(1,.04,1.07),INK,.02)
        beam((0,-.32,1.5),(.19,-.32,.49),.079,BRASS)
        dial(.19,-.376,.49,.255,BRASS)
        for i,c in enumerate([BRASS,NAVY,PAPER]):
            dial(0,-.28-.04*i,1.74,.754-i*.064,c)
        for i in range(12):
            a = i*pi/6
            dial(.531*cos(a),-.4,1.74+.531*sin(a),.031,WOOD,.018,10)
        stroke([(-.38,-.419,1.92),(0,-.419,1.74),(.14,-.419,2.09)],.067,INK)
    with piece('Two spools of studio tape',(-1.08,-.32,.02),.085):
        shade(0,0,0,2.8,1.23)
        box((0,0,1.57),(4.65,1.23,3.18),COFFEE,.17)
        box((0,-.54,1.57),(4.45,.29,3.01),TEAL,.088)
        box((0,-.67,.58),(4.2,.12,.91),NAVY,.053)
        for x in [-1.11,1.11]:
            dial(x,-.73,2.018,.969,INK,.17)
            dial(x,-.847,2.018,.888,'c6d4be',.097)
            dial(x,-.92,2.018,.21,WOOD)
            dial(x,-.96,2.018,.124,BRASS)
            for i in range(3):
                a=i*tau/3+(1 if x>0 else .48)
                dial(x+.546*cos(a),-.917,2.018+.546*sin(a),.244,NAVY)
                dial(x+.546*cos(a),-.944,2.018+.546*sin(a),.168,COFFEE)
            dial(x,-.81,.6,.256,GLASS,.16)
            dial(x,-.906,.6,.17,CREAM)
        stroke([(-1.99,-.76,2),(-1.64,-.76,.98),(0,-.76,.84),(1.64,-.76,.98),(1.99,-.76,2)],.051,INK)
        for j in range(5):
            box(((j-2)*.29,-.81,.5),(.23,.21,.31),RED if j==0 else PAPER,.035)
    with piece('Old broadcast microphone',(2.14,-1.26,.02),-.28):
        shade(0,0,0,1,.78)
        cylinder((0,0,.1),.78,.19,NAVY,.05,32)
        cylinder((0,0,.55),.119,1.04,BRASS)
        cord([(-.72,0,2.15),(-.7,0,1.19),(0,0,.97),(.7,0,1.19),(.72,0,2.15)],.134,INK)
        for x in [-.69,.69]:
            dial(x,-.04,2.11,.133,BRASS,.24)
        with local((0,0,2.1),(.28,0,0)):
            box((0,0,0),(1.14,.91,1.68),PAPER,.259)
            for i in [-3,-2,-1,0,1,2,3]:
                box((0,-.457,.15*i),(.782,.05,.077),NAVY,.03)
            box((0,-.48,0),(.095,.06,1.14),BIRCH,.017)
            dial(0,-.53,-.59,.114,RED)
        cord([(0,.16,.15),(.9,.15,.07),(1.52,-.7,.06),(.15,-1.3,.06),(-1.6,-1.7,.06)],.065,NAVY)
    with piece('Film cans and studio fern'):
        stems((-3.73,.65,.01),1.41,7,False,BRASS)
        for i in range(2):
            cylinder((-3.54+i*.09,-2.05,.13+.238*i),.7,.23,RED if i else BLUE,.035,36)
        cylinder((-3.45,-2.05,.5),.43,.024,PAPER,n=30)
        pencil((-.81,-2.28,.01),1.34,-.135)
    return 21,1.47


def indigo():
    setting('aizome')
    shop(-3.52,2.25,1.72,17,BLUE,PAPER,2)
    shop(3.87,2.4,1.51,-21,BLUE,PAPER,1)
    with piece('Reed frame and river-dyed linen',(0,-.46,0),-.074):
        for x in [-3.09,3.09]:
            cylinder((x,0,2.04),.094,4.11,HONEY)
            for z in [.29,1.38,2.63,3.91]:
                cylinder((x,0,z),.115,.071,WOOD)
        beam((-3.54,0,3.69),(3.54,0,3.69),.142,BIRCH,round=True)
        for j in range(2):
            x=(j*2-1)*1.32
            base=['26529b','35629b'][j]
            def point(a,b,offset=0):
                return (x+a+.204*b*b, .12*sin(6*a+3*b)-offset-.11*b, 3.72-2.48*b+.074*cos(6*a)*b)
            # Contiguous quad panels curve with the folds of the drying cloth.
            width, height = 40,40
            grid=[point(2.31*(i/width-.5),j/height) for j in range(height+1) for i in range(width+1)]
            faces=[]
            for row in range(height):
                for col in range(width):
                    n=row*(width+1)+col
                    faces.append((n,n+width+1,n+width+2,n+1))
            k.mesh(grid,faces,base,smooth=True)
            # Follow the folds of the cloth with resist-dyed bands.
            if j==0:
                for v in [-.87,-.31,.25,.81]:
                    path=[point(v+.123*sin(r*.256+v),r/50,.019) for r in range(2,48)]
                    stroke(path,.097,PAPER,rounded=True)
            else:
                for v in [-.741,0,.741]:
                    for b in [.193,.496,.797]:
                        ring=[point(v+.217*cos(i*tau/28),b+.091*sin(i*tau/28),.015) for i in range(29)]
                        stroke(ring,.07,PAPER,rounded=True)
            for a in [-.88,.88]:
                box((x+a,-.13,3.74),(.113,.152,.41),BRASS,.025,rot=(0,.11*a,0))
            for b in [.02,.96]:
                stroke([point(2.31*(i/40-.5),b,.022) for i in range(41)],.028,GLASS)
    with piece('Indigo vat with mixing staff',(-1.86,-1.81,0)):
        shade(0,0,0,1.29,1.02,'ae8b65')
        cylinder((0,0,.51),.86,1,WOOD,n=24,r2=1.04)
        for z in [.23,.83]:
            cylinder((0,0,z),.89+z*.187,.095,INK,n=24)
        cylinder((0,0,1.02),.956,.043,'253979',n=32)
        beam((0,0,.9),(-1.68,.14,2.11),.127,BIRCH,round=True)
    with piece('Late summer blossoms'):
        for x in [-4,3.85,3.03]:
            stems((x,-1.4,0),1.03,9,True,WOOD,(CREAM,BRASS))
        for i in range(3):
            box((1.07+.08*i,-2.02,.175+i*.287),(2.34,1.32,.326),['204779',GLASS,'285ca3'][i],.091)
            box((.53,-2.02,.175+i*.287),(.132,1.346,.34),PAPER,.05)
    return 16,1.85


def florist():
    desk(tint='9faea3',dark='708485')
    pane_wall(-1.5,4.85,'688f98','dd9274',.48,2.01,4)
    with piece('Flower-shop entrance'):
        for i in range(14):
            x=(i-6.5)*.713
            col=[CREAM,'dc6658'][i%2]
            box((x,.9,4.27),(.715,2.61,.153),col,.019,(.288,0,0))
            ball((x,-.38,3.87),(.356,.075,.29),col,16)
        for x in [-4.2,3.97]:
            box((x,.9,2),(.22,.22,4),COFFEE)
        for x,y,s,c in [(-3.67,-.66,1.54,BLUE),(-2.68,-1.48,1.18,CREAM),(-1.75,.1,1.62,BERRY),
                        (3.68,-.45,1.52,BRASS),(2.98,-1.77,1.02,TEAL),(-3.7,-2.05,.88,RED)]:
            stems((x,y,.01),s,12,True,c)
        for j in range(22):
            x=u(-4.3,.56)
            beam((x,1.78,u(1,3.31)),(x-.07,1.78,u(.8,1.11)),.021,'bad6cf')
    with piece('Open blue umbrella tipped towards the window',(.07,-1.29,1.68),(.82,0,-.27)):
        # Canopy ribs and scalloped skirt.
        for j in range(12):
            ang=j*tau/12
            with local(rot=ang):
                pts=[]
                for i in range(5):
                    r=max(.022,i*.507)
                    for n in range(7):
                        a=n*tau/72
                        pts.append((r*cos(a),r*sin(a),.94-.22*r*r+.04*r*sin(pi*n/6)))
                faces=[(p,p+7,p+8,p+1) for p in range(28) if p%7<6]
                k.mesh(pts,faces,'286db0' if j%2==0 else '358fd1')
                stroke([(.507*i,0,.974-.22*(.507*i)**2) for i in range(5)],.035,GLASS)
                ball((2.03,0,.05),.06,BRASS)
        cylinder((0,0,1.018),.097,.232,INK)
        ball((0,0,1.145),.094,BIRCH)
    with piece('Return rack and twine',(1.95,-1.78,.012),.21):
        cylinder((0,0,.55),.44,1.1,'456a7a',.049,24,r2=.54)
        for z in [.17,1.05]:
            cylinder((0,0,z),.48+z*.086,.11,BRASS,n=24)
        for i in range(9):
            with local(rot=i*tau/9):
                cylinder((.129,0,1.85),.13,1.85,'285c9e' if i%2 else '326fb2',n=7,r2=.194)
        for z in [1.7,2.68]:
            cylinder((0,0,z),.342,.106,PAPER,n=24)
        cord([(0,0,2.74),(0,0,3.21),(.2,0,3.44),(.47,0,3.32),(.46,0,3.08)],.123,COFFEE)
        cord([(0,0,3.03),(.3,-.31,2.56),(.45,-.45,2.29)],.045,RED)
        with local((.54,-.48,2.08),(0,-.19,-.19)):
            picture(1.13,.96)
    return 17,1.83


def choir():
    desk(tint='9c6045', dark=COFFEE)
    pane_wall(1.48,5.03,'e8ba86','748d8a',.81,2.8,5)
    with piece('Piano and choir folios',(-.37,.16,0),.12):
        shade(0,-.54,0,3.38,1.44,COFFEE)
        box((0,.3,1.62),(5.9,1.28,3.27),COFFEE,.116)
        box((0,-.35,2.38),(5.58,.23,1.52),WOOD,.063)
        box((0,.23,3.26),(6.12,1.66,.16),COFFEE,.06)
        box((0,-.63,3.22),(5.86,.042,.044),BRASS)
        box((0,-.81,1.55),(5.99,1.25,.276),INK,.069)
        for x in [-2.85,2.85]:
            box((x,-.86,1.76),(.32,1.26,.43),WOOD,.057)
            cylinder((x,-1.19,.72),.124,1.41,COFFEE,b=.02,r2=.18)
            for h in [.18,1.22]:
                cylinder((x,-1.19,h),.2,.11,BRASS)
        for x in [-.36,0,.36]:
            box((x,-.65,.18),(.18,.85,.11),BRASS,.041)
        for j in range(29):
            x=(j-14)*.184
            box((x,-.93,1.811),(.175,.989,.193),CREAM,.017)
            if j%7 not in [2,6] and j!=28:
                box((x+.09,-.755,1.947),(.107,.62,.138),INK,.021)
        box((0,-.662,2.09),(3.09,.39,.108),WOOD,.027)
        for s in [-1,1]:
            with local((s*.633,-.655,2.75),(-.106,0,-s*.143)):
                box((0,0,0),(1.289,.097,1.34),CREAM,.021)
                for y in [-.21,.34]:
                    for j in range(5):
                        box((0,-.055,y+.056*(j-2)),(1.115,.016,.014),HONEY)
                    for i in range(4):
                        x,z=-.387+i*.24,y+k.pick([-.076,.015,.089])
                        dial(x,-.076,z,.065,NAVY,.024,12)
                        box((x+.055,-.076,z+.087),(.026,.02,.199),NAVY)
        with local((-2,.061,3.34)):
            frustum((0,0,0),(.78,.68),(.18,.22),.92,RED,.023)
            beam((0,-.36,.12),(.34,-.19,1.038),.042,BRASS)
            box((.214,-.263,.68),(.17,.07,.14),INK,.012)
    with piece('Tufted piano stool and handset',(-.61,-2.15,0),-.114):
        for x in [-1.06,1.06]:
            for y in [-.46,.46]:
                box((x,y,.46),(.169,.17,.9),COFFEE,.018)
        box((0,0,.904),(2.69,1.3,.22),WOOD,.059)
        box((0,0,1.095),(2.68,1.29,.31),BERRY,.11)
        for j in range(7):
            cylinder(((j-3)*.344,0,1.251),.044,.026,'923e47')
        with local((.48,-.07,1.34),-.23):
            box((0,0,0),(1.17,.626,.134),INK,.064)
            box((0,0,.072),(.959,.545,.014),GLASS)
            for i in range(3):
                box((-.286+i*.245,.083*(-1)**i,.087),(.199,.192,.015),CREAM,.012)
    with piece('Plant in the practice room'):
        stems((3.47,-.345,.02),1.95,10,False,TEAL)
        for j in range(3):
            book(2.62,-2.11,.02+.28*j,1.1,k.pick(BOOKS),u(-.27,.12))
    return 22,1.78


def lake_stop():
    setting('lake',water=True)
    with piece('Lake and alpine road'):
        box((0,2.05,.051),(17,5,.068),'63bfc3')
        for i in range(65):
            box((u(-6,6),u(-.37,4.47),.1),(u(.06,.92),u(.02,.06),.009),k.pick([CREAM,'83dbdb']))
        for j in range(6):
            land.mound((-5+j*2,6.3,0),2.9,1.6,u(1.24,2.29),k.pick(['65998b','90b395']))
        box((0,-3.92,.031),(21,7.01,.21),'8c9a9c')
        box((0,-.835,.211),(21,.78,.25),'d5c0a7')
        for i in range(9):
            box((i*1.65-5,-4.23,.15),(.93,.119,.016),CREAM)
        for i in range(7):
            cylinder((i*1.76-5.5,-.57,.66),.042,.88,BLUE)
        beam((-6,-.57,1),(6,-.57,1),.075,BLUE)
        for x in [-3.33,3.1]:
            town.gull((x,4,2.77),.76)
    town.boat((2.054,2.816,.12),5,.78)
    with piece('Vermilion inn shuttle',(-1.00,-2.12,.14),.37,.945):
        shade(0,0,0,2.94,1.18,'647683')
        box((0,0,.98),(4.81,1.817,1.12),RED,.192)
        box((0,0,1.85),(4.79,1.79,1.39),CREAM,.191)
        box((0,0,2.496),(4.76,1.83,.222),HONEY,.11)
        for j in range(6):
            x=(j-2.5)*.759
            box((x,-.893,1.883),(.681,.084,.803),BLUE,.041)
            box((x,-.942,2.113),(.656,.035,.24),'80acc0',.013)
        box((-2.384,0,1.87),(.12,1.509,.87),NAVY,.045)
        for s in [-1,1]:
            box((-2.459,s*.378,1.87),(.048,.694,.742),GLASS,.012)
            cylinder((-2.411,s*.583,.96),.161,.15,'+ffdea2',n=24,rot=(0,pi/2,0))
        box((-2.51,0,.598),(.153,1.967,.174),INK,.052)
        for z in [.79,.894,.99]:
            box((-2.425,0,z),(.078,.677,.047),INK)
        box((0,-.94,1.392),(4.74,.039,.077),BRASS)
        for x in [-1.51,1.51]:
            for i,c in enumerate([INK,BLUE,PAPER,RED]):
                dial(x,-.83-.071*i,.492,[.493,.379,.251,.097][i],c,.226)
    with piece('Bus stop under the pines',(3.17,-1.81,.14)):
        cylinder((0,0,.192),.464,.38,BLUE,.062)
        cylinder((0,0,1.87),.067,3.65,INK)
        for i,c in enumerate([RED,PAPER,TEAL]):
            dial(0,-.074*i,3.456,.721-i*.089,c,.138)
        box((0,-.22,3.456),(1.11,.04,.278),PAPER)
        box((0,-.09,1.8),(.72,.14,1.21),WOOD,.052)
        box((0,-.181,1.8),(.603,.076,1.06),PAPER)
        land.pine((1.042,.679,.08),1.76)
    return 15,1.37


def crate(w,d,h):
    box((0,0,.024),(w,d,.109),WOOD,.025)
    for s in [-1,1]:
        for j in range(3):
            z=h*(j+.5)/3
            box((0,s*d/2,z),(w,.131,h*.285),BIRCH,.022)
            box((s*w/2,0,z),(.128,d,h*.285),HONEY,.018)
        for r in [-1,1]:
            box((s*(w/2-.18),r*(d/2-.178),h/2),(.21,.22,h+.11),HONEY,.018)


def cucumber(p,a,s,col,curve):
    with local(p,a,s):
        rings=[]
        for i in range(31):
            t=i/30
            r=.021+.195*(sin(t*pi)**.23)
            x,y=2.69*(t-.5),curve*(t-.5)**2
            rings.append([(x,y+r*cos(j*tau/16),r*sin(j*tau/16)) for j in range(16)])
            if i%3==1:
                for side in [-1,1]:
                    ball((x,y+side*r*.56,r*.81),.024,'a7cc64',7)
        k.loft(rings,col,smooth=True)
        beam((1.29,.23*curve,0),(1.464,.3*curve,.1),.083,'8f9d39',round=True)


def market():
    desk(tint='b37d4e',dark=COFFEE)
    with piece('Cloth market awning'):
        for i in range(16):
            box(((i-7.5)*.68,2.97,2.42),(.683,.133,6),PAPER if i%2 else RED)
    with piece('Open market cucumber crate',(-1.58,.22,.02),.16):
        crate(4.18,3.47,.876)
        for i in range(6):
            cucumber((u(-.34,.11),-1.46+.451*i,.79),u(-.073,.073),1.09,'35784a' if i%2 else '5ca143',.48)
        cucumber((-.06,-.48,1.21),-.257,1.25,'26735a',2.24)
    with piece('Tomatoes still on the vine',(2.288,.428,.02),-.17):
        crate(2.74,2.96,.84)
        for i in range(3):
            for j in range(4):
                with local(((i-1)*.722,(j-1.5)*.646,u(.75,.96)),u(0,tau),u(.89,1.05)):
                    ball((0,0,0),(.401,.39,.356),k.pick(['fb7137','e9472b','c5291c']),18)
                    for m in range(5):
                        ball((.11*cos(m*tau/5),.11*sin(m*tau/5),.337),(.143,.049,.041),JADE,9,rot=m*tau/5)
                    ball((-.16,-.14,.29),(.079,.057,.045),'ffb777')
    with piece('Loose cucumber and overturned tag'):
        shade(-.86,-2.54,.02,2.055,.404)
        cucumber((-.894,-2.71,.33),-.139,1.44,'418e48',3.33)
        with local((2.411,-2.07,.116),-.242):
            box((0,0,0),(1.903,1.082,.142),PAPER,.031)
            box((.43,0,.08),(.129,1.088,.045),RED)
            box((0,.597,.097),(.471,.237,.266),BLUE,.06)
        stems((-4,.21,.03),1.33,6,False,BLUE)
    return 44,.82


def festival():
    desk(tint='90654b',dark=COFFEE)
    with piece('The last encore'):
        box((0,3,2),(14,.3,9),'fbe39f')
        for x in [-4.13,4.13]:
            for j in range(5):
                cylinder((x+(j-2)*.314,1.36,2.3),.213,5.1,'8d3544' if j%2 else BERRY,n=14)
            box((x,1.12,1.67),(1.84,.43,.197),BRASS)
        cord([(-4,1.16,4.51),(-1,1.21,3.8),(1,1.25,3.81),(4,1.16,4.51)],.035,COFFEE)
        for j in range(11):
            x=(j-5)*.659
            ball((x,1.19,3.63+.048*x*x),.129,'+fff3a1')
        # Sculpted silhouettes in the stage light, palm to palm.
        for i in range(7):
            with local(((i-3)*1.21,2.813,0),scale=u(.79,1.15)):
                ink=k.pick(['af7880','af6864','c28869'])
                ball((0,0,.72),(.4,.032,.63),ink)
                ball((0,0,1.55),(.32,.042,.353),ink)
                for s in [-1,1]:
                    stroke([(.05*s,0,1.1),(.49*s,0,1.42),(.26*s,0,2.21)],.143,ink)
                    with local((s*.18,0,2.29),(0,-s*.52,0)):
                        ball((0,0,0),(.113,.08,.179),ink)
                        for j in range(4):
                            beam((.051*(j-1.5),0,.028),(.069*(j-1.5),0,.279-.031*abs(j-1)),.04,ink)
    with piece('Jazz kit',(-1.4,.087,.01),.16):
        for y,r,c in [(0,.845,RED),(-.528,.867,INK),(-.592,.79,CREAM),(-.648,.272,BRASS)]:
            dial(0,y,.88,r,c,1.017 if y==0 else .108)
        for x,z in [(-1.17,2.372),(.94,1.86)]:
            beam((x,0,.123),(x,0,z+.123),.068,INK)
            for dx in [-.314,.314]:
                beam((x+dx,0,0),(x,0,.49),.084,INK)
            cylinder((x,0,z),.574,.117,BRASS,n=32,r2=.136,rot=(0,-x*.176,0))
        for x in [-.47,.34]:
            cylinder((x,0,1.81),.393,.567,RED,n=24)
            cylinder((x,0,2.09),.423,.105,CREAM,n=24)
    with piece('Photographer at stage right',(1.41,-1.73,.014),-.243):
        for p in [(-.846,-.5,0),(.839,-.54,0),(0,.69,0)]:
            beam(p,(0,0,2),.117,INK,round=True)
        box((0,0,2.359),(2.27,.846,1.392),NAVY,.146)
        box((0,0,2.864),(2.31,.88,.37),'b7c9c2',.067)
        frustum((0,0,2.988),(1.04,.851),(.641,.75),.372,INK,.04)
        cylinder((-.784,0,3.114),.178,.193,RED)
        for j,(r,c) in enumerate([(.762,INK),(.669,'96a8aa'),(.598,INK),(.523,BLUE),(.391,NAVY)]):
            dial(0,-.532-j*.148,2.31,r,c,.207)
        dial(-.182,-1.225,2.488,.107,GLASS)
        dial(.183,-1.225,2.128,.053,PAPER)
    return 17,1.7


def basket(p,s=1,a=0,handle=True):
    with local(p,a,s):
        shade(0,0,0,1.047,.736,'99734a')
        for i in range(8):
            r=.747+i*.029
            with local((0,0,.115+i*.12),scale=(1,.729,1)):
                k.loft([[(v*cos(j*tau/36),v*sin(j*tau/36),z) for j in range(36)]
                        for v,z in [(r-.069,0),(r,-.05),(r+.01,.036),(r-.069,.035),(r-.069,0)]],
                       BIRCH if i%2 else HONEY,caps=False)
        for j in range(24):
            c,sn = cos(j*tau/24),sin(j*tau/24)*.729
            beam((.74*c,.74*sn,.05),(.947*c,.947*sn,.998),.079,'e1a05d',round=True)
        cylinder((0,0,.088),.66,.12,WOOD)
        if handle:
            rim(0,0,.91,.903,.119,WOOD,0,pi)


def laundry():
    desk(tint='accac6',dark='88aba9')
    pane_wall(2.23,3.35,'f6d8ad','eadbc3',1.89,2.41,3,TEAL)
    with piece('Soap and folded towels'):
        box((0,1.64,3.567),(11,1.62,.169),WOOD,.025)
        for j in range(5):
            x=-3.7+j*.586
            cylinder((x,1.23,4.036),.236,.78,k.pick([RED,GLASS,MOSS,TEAL]),.054)
            cylinder((x,1.23,4.507),.139,.201,CREAM)
            cylinder((x,1.23,4.082),.244,.29,PAPER)
        for j in range(3):
            box((.64,1.22,3.8+.272*j),(2.47,1.01,.31),[TEAL,PAPER,PINK][j],.117)
        stems((3.635,1.409,3.661),.823,7,False)
    with piece('Inn laundry machine',(-1.83,.218,.02),.092):
        shade(0,0,0,1.944,1.28,'69868b')
        box((0,0,1.657),(3.279,2.25,3.298),PAPER,.147)
        box((0,-1.115,2.88),(3.266,.15,.729),TEAL,.078)
        dial(-1.07,-1.22,2.899,.292,NAVY,.18)
        dial(-1.07,-1.339,2.899,.209,CREAM,.116)
        for i,c in enumerate([GLASS,BRASS,RED]):
            dial(.461+i*.378,-1.23,2.912,.128,c,.088)
        for i,(r,c) in enumerate([(1.21,'719192'),(1.09,CREAM),(.901,NAVY),(.829,BLUE)]):
            dial(0,-1.158-.066*i,1.349,r,c,.122)
        for i in range(4):
            ball(((i-1.5)*.31,-1.451,1.121+sin(i)*.139),(.31,.107,.34),'eb7a7d',14)
            for j in range(3):
                dial((i-1.5)*.31+.091*cos(j*2),-1.559,1.08+sin(i)*.139+.091*sin(j*2),.067,PAPER,.025,9)
        rim(0,-1.561,1.349,.693,.066,'bef0dc',1.69,2.62)
    with piece('Empty linen basket'):
        basket((2.967,-1.415,.016),1.169,-.123,False)
    with local((1.185,-.413,1.359),-.503,.967):
        haru.body()
        haru.head()
    return 18,1.65


def bench(pos, angle=0):
    with piece('Cast iron bench with slatted seat',pos,angle):
        shade(0,0,0,2.69,.865,'b18e60')
        for i in range(5):
            box((0,(i-2)*.27,.923),(5.17,.242,.151),HONEY,.024)
        for i in range(4):
            box((0,.596+.071*i,1.31+.357*i),(5.2,.187,.294),BIRCH if i%2 else HONEY,.026)
        for x in [-2.064,2.064]:
            for y in [-.506,.518]:
                beam((x,y,0),(x,y*.8,.9),.158,BLUE)
            box((x,0,.788),(.142,1.48,.124),BLUE)
            beam((x,.581,.77),(x,.926,2.49),.144,BLUE)
            cord([(x,-.495,.93),(x,-.429,1.398),(x,.018,1.495),(x,.678,1.397)],.126,BLUE)
            for i in range(4):
                dial(x,.48+.066*i,1.31+.357*i,.051,INK)


def plaza():
    setting('plaza')
    shop(-1.62,2.75,1.31,5,BLUE,PAPER,2)
    shop(1,3,1.41,-8,BLUE,'d89462',2)
    with piece('Autumn canopy and falling leaves'):
        for x in [-3.42,3.52]:
            land.broad((x,.605,.018),2.342,'gold' if x<0 else 'red',True)
            for j in range(6):
                ball((x+u(-.592,.576),-.39,u(.12,.46)),(.42,.49,.426),k.pick([JADE,MOSS]))
        for j in range(29):
            x,y=u(-4.51,4.54),u(-4,-.37)
            ball((x,y,.038),(.123,.066,.023),k.pick([BERRY,BRASS,'ed8039']),8,rot=u(0,3))
    bench((-.209,-1.061,0),-.143)
    with piece('Groceries by the last seat',(2.04,-2.137,.015),.304,.996):
        basket((0,0,.019))
        for j in range(4):
            with local((.12+.225*j,0,.86),(0,.343+j*.062,0),.83):
                cylinder((0,0,.253),.103,.873,'ed6b2b',n=12,r2=.19)
                for a in [-.5,.14,.43]:
                    ball((a*.25,0,.849),(.11,.076,.34),JADE,rot=(0,a,0))
        for i in range(4):
            ball((u(-.621,.023),u(-.211,.172),.991),.237,k.pick([RED,BRASS,MOSS]))
    with piece('Pigeons waiting for crumbs'):
        for x,y,a,s in [(-2.57,-2.354,.357,.95),(-1.361,-2.847,-.302,.66),(-3.24,-1.583,.817,.68)]:
            with local((x,y,.045),a,s):
                shade(0,0,0,.471,.298,'bd9b77')
                for dx in [-.117,.117]:
                    beam((dx,0,0),(dx,0,.338),.054,'c86d49')
                ball((0,0,.426),(.458,.289,.292),'7c94ad')
                ball((-.1,-.18,.465),(.35,.142,.204),BLUE)
                ball((.319,0,.739),.232,'437987')
                ball((.376,-.211,.77),.044,INK)
                beam((.494,0,.706),(.696,0,.671),.087,BRASS)
    return 15,1.42


def shelves(y=2.021):
    with piece('Floor-to-ceiling bookcase',(0,y,0)):
        box((0,.49,2),(13,.143,10),COFFEE)
        for row in range(5):
            z=row*1.06
            box((0,0,z),(13,.989,.129),HONEY)
            for j in range(35):
                x=(j-17)*.297
                h=u(.624,.961)
                box((x,0,z+h/2+.05),(.271,.757,h),k.pick(BOOKS),.019)
                for f in [.225,h-.11]:
                    box((x,-.392,z+f),(.219,.022,.041),PAPER)
        for x in [-3.466,0,3.466]:
            box((x,0,2),(.14,1.164,8),WOOD)


def library():
    desk(tint='d2a16a')
    shelves(2.604)
    with piece('Banker lamp',(-2.625,-.18,.011),.167):
        shade(0,0,0,1.222,.952)
        for z,r,h,c in [(.117,.921,.182,COFFEE),(.232,.787,.136,BRASS),(.371,.439,.167,WOOD),(1.634,.113,2.576,BRASS)]:
            cylinder((0,0,z),r,h,c,.037,26)
        cord([(-1.367,-.212,2.634),(-1.207,-.212,2.194),(0,-.212,2.121),(1.207,-.212,2.194),(1.367,-.212,2.634)],.104,BRASS)
        ball((0,-.411,2.741),(1.37,.786,.714),TEAL,26)
        box((0,-.414,2.474),(2.78,1.524,.21),'28736b',.082)
        ball((0,-.399,2.398),(1.214,.566,.16),'+ffde8e')
        beam((1,-.21,2.36),(1,-.21,1.409),.026,BRASS)
        ball((1,-.21,1.39),.071,BRASS)
    with piece('Returns awaiting check-in',(2.201,.184,0),-.12,1.32):
        for j in range(8):
            book(u(-.23,.27),u(-.144,.153),.265*j,1,k.pick(BOOKS),u(-.212,.153))
        stems((.019,0,2.128),.69,6,False,BERRY)
    with piece('Open reading log',(-.159,-1.929,.26),-.167,1.04):
        for s in [-1,1]:
            with local((.966*s,0,.05),(0,-s*.143,0)):
                box((0,0,0),(1.994,2.27,.163),RED,.039)
                box((0,0,.134),(1.895,2.18,.207),CREAM,.051)
                for j in range(8):
                    box((0,(j-3.5)*.234,.243),(1.634,.018,.014),GLASS)
                box((s*.39,0,.244),(.014,1.998,.012),PINK)
        box((-.093,0,.259),(.12,2.795,.018),TEAL)
        pencil((2.538,.012,-.242),1.296,1.15)
    return 25,1.287


def wheel(x,y,z,r,tyre=INK):
    rim(x,y,z,r,.119,tyre)
    rim(x,y,z,r-.063,.064,'bbc5b6')
    for j in range(8):
        a=j*pi/8
        dx,dz=(r-.042)*cos(a),(r-.042)*sin(a)
        beam((x-dx,y,z-dz),(x+dx,y,z+dz),.024,BLUE)
    dial(x,y,z,.105,BRASS,.131)


def night_market():
    setting('night-market',night=True)
    with piece('Late evening shopping arcade'):
        box((0,-1.6,0),(18,8.44,.063),'666982')
        for i in range(8):
            box((0,-4+i*.812,.041),(16,.023,.01),'474863')
        for i in range(3):
            x=(i-1)*3.46
            box((x,2.8,2.413),(3.41,1.44,5.14),'545773')
            for j in range(5):
                a=x+(j-2)*.484
                box((a,1.98,3.21),(.45,.13,1.36),NAVY if i==1 else '+dca65f')
                box((a,1.91,1.1),(.443,.19,1.91),BLUE)
            for z in [.24,1.71,3.28,3.92]:
                box((x,1.82,z),(3.44,.21,.099),INK)
            box((x,1.77,2.17),(3.49,1.11,.2),INK,.039,(.335,0,0))
        for i in range(30):
            ball((u(-4.3,4.3),u(-4.13,-.58),.047),(u(.114,.566),.069,.013),k.pick(['e99865','f4b95d','8396b2']))
    with piece('Last stall, lanterns and rolled curtains',(-1.959,-.01,.044),.118):
        for x in [-1.462,1.462]:
            box((x,0,1.773),(.143,.143,3.543),COFFEE)
        for j in range(8):
            x=(j-3.5)*.442
            box((x,0,3.596),(.459,2.106,.183),PAPER if j%2 else RED,.019,(.113,0,0))
            box((x,-1.039,3.327),(.451,.076,.324),PAPER if j%2 else RED)
        box((0,0,.756),(3.094,1.31,1.457),WOOD,.054)
        box((0,0,1.516),(3.299,1.66,.168),BIRCH,.035)
        for x in [-1.201,1.201]:
            lamp((x,-.66,2.651),1.631)
        for j in range(4):
            x=(j-1.5)*.331
            cylinder((x,0,1.869),.133,.596,JADE if j%2 else NAVY)
            cylinder((x,0,2.196),.065,.211,INK)
            cylinder((x,0,1.848),.14,.187,PAPER)
        for j in range(5):
            box(((j-2)*.581,-.69,.83),(.491,.081,1.133),HONEY)
    with piece('Handcart and folded trestles',(1.102,-1.866,.052),-.269):
        shade(0,0,0,2.294,.962,'474863')
        for j in range(2):
            box((0,.074*j,.752+.18*j),(3.49,1.36,.179),BIRCH,.025)
        for x in [-1.241,1.241]:
            wheel(x,-.543,.417,.365)
        for j in range(2):
            with local((.21*j,.349+j*.536,1.797),(.162,0,0)):
                box((0,0,0),(3.137,.198,1.624),HONEY,.068)
                for x in [-1.221,1.221]:
                    box((x,-.121,0),(.134,.094,1.207),PAPER)
                    for z in [-.51,.51]:
                        beam((x,-.21,z),(.287*x,-.21,z),.115,BLUE)
        stroke([(1.649,-.591,.729),(1.776,-.591,1.59),(2.383,-.591,1.661)],.11,BLUE)
        box((2.336,-.591,1.66),(.434,.159,.173),RED,.039)
    return 15,1.707


def cycling():
    setting('cycling')
    with piece('Park bulletin board',(1.959,.971,.02),-.179):
        for x in [-1.786,1.786]:
            box((x,0,2.022),(.186,.218,4.034),WOOD)
        box((0,0,2.668),(3.779,.166,2.349),WOOD,.053)
        box((0,-.108,2.668),(3.457,.096,2.118),TEAL)
        box((0,0,3.956),(4.34,1.07,.172),BLUE,.045,(.211,0,0))
        for j in range(4):
            x=(j-1.5)*.777
            with local((x,-.193,u(2.636,2.938)),(0,u(-.133,.168),0)):
                box((0,0,0),(.674,.052,1.033),k.pick([PAPER,CREAM]))
                dial(0,-.036,.403,.057,k.pick([RED,BRASS]),.066,10)
                for m in range(3):
                    box((0,-.032,.05-.146*m),(.431,.017,.039),GLASS)
    with piece('Lawn and shade trees'):
        for x,y in [(-3.48,.493),(-1.282,1.346),(4.434,.632)]:
            land.broad((x,y,0),2.131,'jade' if x<0 else 'green',True)
        for j in range(22):
            x=-5+j*.487
            ball((x,.616,.463),(.694,.573,u(.45,.811)),k.pick([JADE,'6fa548',MOSS]))
        stems((3.716,-.884,.014),1.03,9,True,BERRY)
    with piece('First bicycle',(-.634,-1.602,.04),.102):
        shade(0,0,0,2.951,1.116,'ba9265')
        for x in [-1.778,1.778]:
            wheel(x,0,1.03,.97)
            rim(x,.031,1.03,1.108,.136,RED,.093,3.051)
        for a,b in [((-1.773,0,1.03),(-.734,0,2.289)),((-.734,0,2.289),(-.149,0,.906)),
                    ((-.149,0,.906),(-1.773,0,1.03)),((-.149,0,.906),(1.436,0,2.288)),
                    ((-.618,0,2.004),(1.437,0,2.382)),((1.349,0,2.714),(1.774,0,1.03))]:
            beam(a,b,.143,RED,round=True)
        dial(-.16,-.14,.936,.356,TEAL,.105)
        dial(-.16,-.212,.936,.248,CREAM)
        beam((-.16,-.236,.936),(.186,-.236,.512),.096,NAVY)
        box((.185,-.269,.528),(.27,.46,.092),INK)
        ball((-.754,0,2.393),(.516,.381,.14),COFFEE,16)
        cord([(1.35,0,2.599),(1.254,0,2.971),(.9,-.179,3.133)],.101,BLUE)
        box((.794,-.221,3.124),(.461,.15,.16),COFFEE,.038)
        dial(1.323,-.181,2.842,.17,BRASS)
        basket((2.009,0,2.221),.734,0,False)
    return 16,1.929


def star(x,y,z,s,col):
    k.poly([(x+sin(i*pi/5)*s*(.461 if i%2 else 1),y+cos(i*pi/5)*s*(.461 if i%2 else 1)) for i in range(10)],z,z+.034,col,.008)


def boots():
    desk(tint='d2a478')
    pane_wall(.84,5.32,'83afc0','d88968',.59,2.46,4)
    with piece('Window pots and the kitchen step'):
        box((0,1.457,.296),(10,1.219,.568),WOOD,.043)
        for x,c,s in [(-3.718,TEAL,1.53),(-2.44,BRASS,1.12),(3.276,RED,1.46)]:
            stems((x,1.426,.586),s,10,True,c,(PAPER,'ee965f','a498bf'))
    for i in range(2):
        with piece('Rubber wellington '+str(i+1),(-1.734+i*1.83,-.08-i*.866,.013),.535-.81*i):
            shade(0,-.61,.011,.913,1.603)
            ball((0,-.583,.269),(.771,1.463,.249),BLUE,28)
            ball((0,-.624,.578),(.74,1.377,.481),'f4a32d',24)
            cylinder((0,0,1.697),.697,2.313,'f4a32d',.112,26,r2=.806)
            cylinder((0,0,2.641),.816,.112,PAPER,n=32)
            cylinder((0,0,2.863),.867,.231,'f5b332',.044,32)
            cylinder((0,0,2.997),.738,.023,COFFEE,n=32)
            cylinder((0,0,3.016),.614,.018,INK,n=32)
            with local((0,-.761,1.894),(pi/2,0,0)):
                star(0,0,0,.423,CREAM)
            ball((.376,-1.68,.804),(.091,.14,.048),PAPER)
    with piece('Discarded paper and muddy stars',(2.491,-1.394,.045),-.309):
        box((0,0,.018),(2.153,2.998,.039),PAPER)
        for i in range(2):
            star(u(-.627,.211),i*1.229-.677,.04,.458,COFFEE)
        pencil((.71,-.01,.042),1.23,1.461,TEAL)
    with piece('Muddy threshold'):
        for i in range(33):
            ball((u(-4,1),u(-3.452,-1.173),.027),(u(.036,.1),u(.028,.084),.018),WOOD,8)
    return 26,1.378


def ticket():
    desk(tint='b98762')
    with piece('Diary and envelope',(-.627,0,0),.106):
        box((0,0,.103),(6.407,4.861,.206),TEAL,.103)
        for x in [-1.519,1.519]:
            box((x,0,.323),(3.059,4.628,.264),PAPER,.064)
            for j in range(13):
                box((x,(j-6)*.331,.462),(2.788,.024,.012),'dabf90')
        for j in range(11):
            with local((0,(j-5)*.401,.444)):
                rim(0,0,0,.139,.045,INK,0,pi)
        with local((-1.625,.741,.50),(-pi/2,0,.174)):
            picture(2.293,1.87)
        pencil((-1.665,-1.509,.465),1.364,-.276,RED)
    with piece('Admit-one card, folded corner and wooden ruler',(.768,-.189,.744),-.187):
        box((0,0,0),(4.111,2.18,.095),'2e6caa',.067)
        box((0,0,.053),(3.97,1.971,.035),'79c8dc')
        box((1.552,0,.096),(.607,1.89,.052),'3989ba')
        for j in range(8):
            box((1.131,(j-3.5)*.232,.116),(.046,.106,.039),PAPER)
        for j in range(5):
            with local((-.348,.217*j-.438,.088)):
                stroke([(-1.427+i*.109,.061*sin(i*.849+j*.215),.026) for i in range(25)],.045,PAPER)
        k.poly([(1.206,.997),(1.947,.323),(1.215,.346)],.133,.212,CREAM)
        with local((.628,-.962,.251),.297):
            box((0,0,0),(4.492,.581,.141),BIRCH,.039)
            for i in range(35):
                box(((i-17)*.121,.17,.078),(.021,.19 if i%5==0 else .088,.016),WOOD)
    with piece('Loupe and a shell',(2.747,1.061,1.03),.14):
        with local(rot=(pi/2,0,0)):
            rim(0,0,0,.836,.14,BRASS)
            rim(0,-.072,0,.731,.046,CREAM,.41,1.322)
        beam((.538,-.541,0),(1.344,-1.39,0),.262,COFFEE,.027,True)
        for j in range(8):
            with local((-.106,-3.182,-.739),-.82+j*.23):
                ball((0,.452,0),(.153,.61,.139),PINK if j%2 else PAPER,12)
    return 61,.484


def editor():
    desk(tint='344361',dark=NAVY)
    with piece('Blue-hour editing suite'):
        box((0,3,2),(19,.16,14),NAVY)
        for i in range(16):
            box(((i-7.5)*.584,2.773,2),(.466,.244,12),'485377')
    with piece('Viewer and sound strips',(.21,.743,0),-.03):
        box((0,.17,2),(5.116,1.029,3.8),INK,.157)
        box((0,-.37,2.156),(4.554,.06,2.925),TEAL,.06)
        box((0,-.405,2.416),(4.323,.06,2.162),'a2dfe7')
        dial(-1.109,-.463,2.884,.386,'+fff0b2')
        box((0,-.476,1.519),(4.314,.06,.336),BIRCH)
        for i,x in enumerate([-1.571,-.583,.685,1.61]):
            with local((x,-.496,1.638),scale=.76 if i==1 else .964):
                box((0,0,.271),(.8,.089,.531),PAPER)
                box((0,-.062,.199),(.231,.087,.434),WOOD)
                for s in [-1,1]:
                    beam((0,-.029,.989),(s*.491,-.029,.455),.138,RED if i%2 else BLUE)
                    beam((0,-.029,.811),(s*.248,-.029,.514),.265,PAPER)
                    box((s*.271,-.071,.334),(.135,.07,.153),GLASS)
        for j in range(35):
            x=(j-17)*.123
            box((x,-.448,1.013),(.071,.039,.04+abs(sin(j*.52)*cos(j*.739))*.443),'+ffd181')
        box((.52,-.481,1.086),(.042,.039,.678),RED)
        for i in range(7):
            box(((i-3)*.342,-.387,.366),(.253,.131,.139),TEAL if i%2 else BRASS,.021)
        for x in [-3.326,3.326]:
            box((x,0,1.56),(1.406,1.235,3.157),'4e5972',.092)
            for z,r in [(1.367,.553),(2.454,.331)]:
                for j,c in enumerate([NAVY,BLUE,INK]):
                    dial(x,-.642-j*.045,z,r*(1-.301*j),c,.075)
    with piece('Cutting bench and shuttle',(-1.48,-1.653,.029),.043):
        box((0,0,.271),(5.26,2.271,.52),BLUE,.128)
        for x in [-1.247,1.247]:
            cylinder((x,0,.591),1.049,.113,NAVY,n=32)
            cylinder((x,0,.75),.96,.248,'b2c6c7',n=32)
            cylinder((x,0,.882),.236,.073,RED,n=16)
            for i in range(6):
                a=i*pi/3+.267*x
                cylinder((x+.646*cos(a),.646*sin(a),.885),.194,.026,NAVY,n=16)
        box((0,-1.063,.592),(1.464,.361,.238),INK,.07)
        for j in range(4):
            box(((j-1.5)*.316,-1.163,.733),(.231,.355,.062),BRASS if j else RED)
    with piece('Stripes on a clapstick',(2.773,-1.745,.914),(-.117,-.149,-.214)):
        box((0,0,0),(2.588,.403,1.381),INK,.053)
        for j in range(3):
            box((0,-.215,.374-j*.356),(2.254,.026,.036),PAPER)
        for j in range(2):
            with local((-1.286,0,.775+j*.199),(0,-j*.237,0)):
                box((1.285,0,.073),(2.612,.41,.331),INK,.028)
                for i in range(5):
                    box((.256+i*.521,-.215,.079),(.263,.036,.322),PAPER,.006,(0,-.317,0))
        dial(-1.057,-.249,.852,.106,BRASS)
    with piece('Loose length of film',(0,-3.48,.044),-.087):
        for i in range(12):
            x=(i-5.5)*.562
            box((x,0,0),(.569,.684,.061),INK)
            box((x,0,.045),(.471,.454,.017),'768bb0')
            for dy in [-.284,.284]:
                for j in [-1,0,1]:
                    box((x+.15*j,dy,.045),(.08,.058,.041),PAPER)
    return 22,1.395


def lectern():
    desk(tint='975649',dark=WOOD)
    with piece('Auditorium and projection cloth'):
        box((0,3.26,2.417),(13,.131,7),NAVY)
        box((.276,2.71,2.266),(6.74,.234,3.712),INK,.074)
        box((.276,2.533,2.266),(6.469,.073,3.451),'8fc3d7')
        for s in [-1,1]:
            for i in range(7):
                x=4.089*s+(i-3)*.274
                cylinder((x,1.836+cos(i*pi)*.158,2.623),.228,5.4,BERRY if i%2 else '912d45',n=16)
            box((4.1*s,1.463,2.113),(2.181,.475,.247),BRASS,.067)
        for j in range(23):
            dial(u(-2.9,3.429),2.441,u(1.534,3.718),u(.029,.056),CREAM,.034,10)
        for x,s in [(-1.997,.923),(.666,1.056),(2.191,.783)]:
            land.pine((x,2.067,.447),s,'447d72')
        for x in [-1.628,.112,1.73]:
            ball((x,1.802,.526),(2.127,1.151,.117),CREAM,16)
    with local((.688,1.153,.601),1.156,.828):
        k.SNOW=True
        shop(0,0,1.35,0,COFFEE,BIRCH,1,True)
        k.SNOW=False
    with piece('Speaker stand and a postcard',(-1.947,-1.179,.034),.267):
        box((0,0,1.067),(2.174,1.363,2.134),COFFEE,.047)
        box((0,-.673,1.198),(1.92,.059,1.604),WOOD)
        for j in range(9):
            box(((j-4)*.192,-.722,1.147),(.094,.073,1.412),HONEY)
        box((0,0,2.128),(2.492,1.464,.247),BIRCH,.042)
        for i in range(3):
            box((.146,-.016,2.272+i*.039),(1.31,.986,.042),PAPER,rot=u(-.17,.16))
        cylinder((-.821,-.381,2.294),.248,.157,INK)
        cord([(-.82,-.381,2.332),(-.821,-.385,3.111),(-.539,-.328,3.406),(-.149,-.179,3.422)],.068,INK)
        ball((-.023,-.178,3.428),(.339,.166,.157),NAVY,18)
        box((.684,-.111,2.479),(.812,.028,.629),PAPER,.02,(.163,0,.016))
        with local((.684,-.158,2.547),(.143,0,.015)):
            picture(.858,.674,True)
    with piece('Front row'):
        for j in range(7):
            x=(j-3)*1.42
            box((x,-3.65,.623),(1.316,.302,1.192),'822d44',.125)
            if j not in [1,3,6]:
                ball((x,-3.319,1.25),(.429,.369,.431),k.pick([INK,COFFEE,BLUE]),16)
    return 13,1.843


def bakery():
    desk(tint='da9a58')
    pane_wall(.427,5.844,'93bfba','e4ac73',.198,2.403,4)
    with piece('Morning bakery'):
        for s in [-1,1]:
            box((s*3.114,2.055,2),(.213,.433,6),WOOD)
        for j in range(14):
            x=(j-6.5)*.712
            box((x,1.219,4.287),(.717,2.6,.112),TEAL if j%2 else PAPER,.024,(.317,0,0))
            ball((x,-.032,3.867),(.353,.073,.237),TEAL if j%2 else PAPER)
        stems((3.651,1.299,.01),1.89,10,True,TEAL,(CREAM,BRASS))
    with piece('Brass door chime and red pull',(.662,.115,2.649),-.238):
        beam((0,0,.672),(0,0,1.538),.07,WOOD)
        rim(0,0,.757,.185,.082,BRASS)
        ball((0,0,.119),(.546,.546,.554),BRASS,22)
        cylinder((0,0,-.213),.652,.717,BRASS,n=32,r2=.509)
        cylinder((0,0,-.598),.825,.186,'d68437',.027,32,r2=.653)
        cylinder((0,0,-.703),.838,.128,'f4c157',.026,32)
        ball((0,0,-.773),.181,COFFEE)
        for s in [-1,1]:
            ball((s*.233,-.243,.621),(.329,.189,.184),RED,16,rot=(0,-s*.393,0))
            box((s*.256,-.481,.291),(.231,.083,.677),BERRY,.021,(0,-s*.512,0))
        ball((0,-.506,.533),.176,BERRY)
    with piece('Crusty loaves in a basket',(-2.233,-.478,.024),.163,1.657):
        basket((0,0,0),1,0,False)
        for i,(x,h,a) in enumerate([(-.474,1.475,-.317),(-.066,1.482,.04),(.431,1.313,.407)]):
            with local((x,.043,h),(0,a,0)):
                ball((0,0,0),(.287,.274,1.018),'e79031' if i%2 else 'f6af41',20)
                for j in range(4):
                    z=-.153+.231*j
                    ball((0,-.263+z*z*.13,z),(.194,.032,.055),PAPER,12,rot=(0,-.36,0))
    with piece('Portable recorder',(1.467,-1.413,.089),(-.175,0,-.24)):
        box((0,0,.686),(1.176,.446,1.492),NAVY,.093)
        box((0,-.23,.996),(.989,.067,.596),GLASS,.046)
        for j in range(9):
            box(((j-4)*.099,-.292,.993),(.051,.041,.067+u(0,.316)),BLUE)
        for x in [-.304,.304]:
            cylinder((x,0,1.537),.213,.559,'9eb7b4',.053,n=24)
            for z in [1.496,1.618,1.731]:
                cylinder((x,0,z),.225,.031,INK,n=24)
        dial(0,-.29,.34,.224,RED,.078)
    with piece('Headphones',(2.988,-1.523,.184),-.184):
        rim(0,0,.692,.879,.169,INK,-.073,pi+.074)
        rim(0,0,.692,.913,.233,BLUE,.627,pi-.627)
        for s in [-1,1]:
            for x,r,c in [(.868,.447,INK),(.69,.481,NAVY),(.998,.347,RED)]:
                cylinder((s*x,0,.442),r,.213,c,.054,24,rot=(0,pi/2,0))
        cord([(-.889,.04,.436),(-.686,-.786,-.079),(-2,-1.028,-.1),(-3.125,-1.244,-.121),(-3.239,-.588,-.116),(-1.73,-.112,-.073)],.067,INK)
    return 16,1.721


def build(day):
    scenes = {
        41: radio, 42: indigo, 44: florist, 45: choir, 46: lake_stop, 47: market,
        48: festival, 49: laundry, 51: plaza, 52: library, 53: night_market,
        54: cycling, 55: boots, 56: ticket, 58: editor, 59: lectern, 60: bakery,
    }
    return scenes[day]()
