"""Yokohama and festival memories. All props are editable kit meshes."""
from math import cos, pi, radians, sin, tau

import haru
import kit as k
import letters
import rail
import town
from kit import ball, beam, box, cylinder, frustum, local, piece, stroke
from letters import BLUE, INK, PAPER, RED, WOOD

FACE = (pi / 2, 0, 0)
OAK = 'b97244'
MAPLE = 'e6a969'
GILT = 'ffb838'
GLOW = '+ffda87'
FOAM = 'fff9ec'
MOSS = '407b58'
JADE = '258782'
LEAF = '9db941'
SKY = 'a3dce0'
IRON = '29344b'
NIGHT = '323354'
ROSE = 'ef8587'
WINE = '923847'
SAND = 'e5c294'


def wheel(x, y, z, r, c, h=.05):
    cylinder((x, y, z), r, h, c, n=40, rot=FACE)


def ring(x, y, z, r, w, c, start=0, end=tau, squash=1):
    path = [(x + r*cos(a), y, z + r*sin(a)*squash)
            for i in range(41) for a in [start + (end-start)*i/40]]
    stroke(path, w, c, rounded=True)


def cord(path, w, c):
    stroke(k.loop(path, 6, False), w, c, rounded=True)


def shade(x, y, z, a, b, tint='a57050'):
    ball((x, y, z), (a, b, .021), tint, 32)


def boards(z=0, tone=MAPLE, gap=WOOD, yaw=0):
    with piece('Boards with eased edges', (0, 0, z), yaw):
        box((0, 0, -.16), (17, 17, .22), gap)
        for i in range(-10, 11):
            box((0, i*.78, -.06), (16, .77, .12), tone, .018)


def pane(y, color, frame, nx=5, h=5):
    with piece('Transom and timber trim', (0, y, 0)):
        box((0, .14, 2.6), (14, .18, 10), color)
        for j in range(-nx, nx+1):
            box((j*5/nx, 0, 2.6), (.095, .13, 9), frame)
        for z in (.3, h-.65, h):
            box((0, -.05, z), (12, .14, .11), frame)


def clock(p, s=1, rim=WOOD):
    with local(p, 0, s):
        wheel(0, 0, 0, 1.03, rim, .25)
        wheel(0, -.14, 0, .94, GILT)
        wheel(0, -.17, 0, .89, PAPER)
        for i in range(12):
            with local(rot=(0, pi*i/6, 0)):
                box((0, -.21, .752), (.062, .038, .154 if i%3==0 else .096), INK, .01)
        stroke([(-.41,-.229,.22), (0,-.229,0), (.46,-.229,.424)], .074, IRON)
        wheel(0, -.26, 0, .082, RED)


def foliage(p, s, color=MOSS):
    with local(p, 0, s):
        for a in range(8):
            with local(rot=a*2.4):
                ball((.215,0,.28+.04*(a%3)), (.12,.09,.37),
                     [color, '689948', LEAF][a%3], rot=(0,.52+.14*(a%4),0))


def pot(p, s=1, tint=RED):
    with local(p, 0, s):
        cylinder((0,0,.29), .285, .58, tint, .024, 14, r2=.41)
        cylinder((0,0,.56), .44, .13, 'c87550', .024)
        cylinder((0,0,.63), .385, .025, WOOD)
        foliage((0,0,.61), 1.24)


def daisy(p, size, petals, center=GILT, lean=0):
    with local(p, (0,0,lean), size):
        for i in range(9):
            with local(rot=(0,tau*i/9,0)):
                ball((0,0,.62), (.24,.125,.42), petals)
        ball((0,-.115,0),(.39,.16,.39), center, 16)


def stems(x, y, z, size, tint, angle=0):
    with local((x,y,z), angle, size):
        for i, (u,v,h) in enumerate([(-.4,.18,.97),(.33,.05,1.38),(-.09,-.19,.73)]):
            beam((0,0,0), (u,v,h), .036, MOSS, round=True)
            ball((u*.68+(-1)**i*.18, v*.62, h*.6), (.29,.05,.10), LEAF,
                 rot=(0,(-1)**(i+1)*.62,0))
            daisy((u,v,h), .32, tint if i!=2 else PAPER, lean=u)


def handrail(y, h, col=IRON):
    with piece('Tubular railing', (0, y, 0)):
        for j in range(-5, 6):
            x = j*1.25
            cylinder((x,0,h/2), .07, h, col)
            cylinder((x,0,.12), .144, .24, col)
        for z in (.32, h*.68, h):
            beam((-6,0,z), (6,0,z), .116 if z==h else .065, col, round=True)


def slip(x, y, z, size, color=PAPER, angle=0):
    with local((x,y,z), angle, size):
        box((0,0,.025), (2,1.27,.04), color, .012)
        for dx in (-.91,.91):
            box((dx,0,.053),(.022,1.11,.012), SAND)
        for dy in (-.55,.55):
            box((0,dy,.054),(1.84,.023,.013), SAND)
        box((.69,.285,.055),(.289,.36,.022), RED)
        box((0,-.08,.056),(.025,.84,.012), OAK)
        for j in range(3):
            box((.47,-.113-j*.162,.056),(.64,.024,.01), OAK)


def pencil(x, y, z, length, turn, color=RED):
    with local((x, y, z+.093), turn):
        axis = (0,pi/2,0)
        cylinder((0,0,0), .092, length, color, n=6, rot=axis)
        cylinder((length/2,0,0), .098, .21, GILT, n=12, rot=axis)
        cylinder((length/2+.17,0,0), .091, .14, ROSE, n=12, rot=axis)
        cylinder((-length/2-.16,0,0), .026, .32, PAPER, n=6, r2=.092, rot=axis)
        cylinder((-length/2-.375,0,0), .002, .11, INK, n=6, r2=.038, rot=axis)


def mascot(pos, size, angle):
    with local(pos, angle, size):
        haru.body()
        haru.head()


def lens(p, s):
    with local(p,0,s):
        for y,r,h,c in [(0,1,.14,'c3ccc1'),(-.13,.91,.13,INK),(-.22,.85,.19,IRON),
                        (-.35,.865,.12,'778d94'),(-.54,.826,.3,IRON),(-.73,.85,.11,INK),
                        (-.78,.76,.037,GILT),(-.82,.71,.053,IRON),(-.85,.59,.052,'142438'),
                        (-.88,.43,.024,'315373')]:
            wheel(0,y,0,r,c,h)
        ball((-.135,-.91,.19),(.18,.027,.10),'a6e1e1',rot=(0,-.54,0))
        ball((.23,-.91,-.25),(.067,.034,.057),PAPER)
        for j in range(28):
            with local(rot=(0,j*tau/28,0)):
                box((0,-.54,.823),(.055,.27,.032),BLUE,.012)


def camera():
    boards(.42)
    pane(2.18, '87bcbf', PAPER, 3, 4.05)
    with piece('Darkroom • pegs and proof strips'):
        cord([(-5,1.6,4.28),(-1,1.6,3.73),(4.8,1.6,4.38)],.046,WOOD)
        for x,z,t,c in [(-3.73,3.98,.15,'adac91'),(-2.19,3.8,-.13,'aa8361'),(.84,3.82,.08,'839da0'),(4,4.18,-.1,'bd9470')]:
            with local((x,1.53,z),(0,t,0)):
                box((0,0,-.62),(1.18,.05,1.29),FOAM,.03)
                box((0,-.04,-.54),(1.01,.036,.88),c)
                box((0,-.066,-.798),(1.004,.033,.315),'6e7370')
                wheel(.188,-.08,-.384,.157,'edd8a3')
                for j in range(3):
                    box((j*.203-.376,-.088,-.623),(.131,.035,.342-.079*j),WOOD)
                box((0,-.06,0),(.125,.12,.39),OAK,.03)
                wheel(0,-.14,.02,.043,GILT)
        shade(-1.27,-.33,.435,2.55,1.15)
        cord([(-3.09,-.52,1.85),(-3.94,-.85,.51),(-3.65,-2.65,.49),
              (-2.23,-2.84,.5),(-1.09,-2.28,.5),(.95,-2.68,.49),(1.36,-1.47,.47),(.48,.06,1.83)],.124,WINE)
    with piece('Rangefinder • shutter and engraved focus ring', (-1.27,-.24,.48), .22):
        box((0,0,1.05), (3.85,1.15,2.1),IRON,.16)
        for z in (.14,1.98):
            box((0,0,z), (3.91,1.2,.3),'d6d9ce',.1)
        box((-1.44,-.58,1.06),(.73,.25,1.53), '784736',.12)
        box((-.15,0,2.185), (1.09,.88,.51), 'becfcc',.076)
        box((-.15,-.464,2.24),(.54,.065,.244),IRON,.04)
        box((-.15,-.499,2.24),(.417,.05,.167),'426575')
        for x in (-1.33,1.18):
            cylinder((x,0,2.2),.35,.19,INK,.024,24)
            cylinder((x,0,2.31),.328,.055,'e7e0c9',n=24)
        cylinder((1.18,0,2.372),.166,.08,RED,n=20)
        wheel(1.49,-.591,1.6,.115,RED)
        box((1.41,-.602,.498),(.567,.066,.193),GILT,.03)
        lens((.223,-.6,1.085),1.032)
    with piece('Sepia harbour print • steamship', (2.51,.09,.49),(-.28,.08,-.18)):
        box((0,0,1.48),(2.62,.125,3),FOAM,.04)
        box((0,-.075,1.66),(2.32,.026,2.34),'c59b73')
        box((0,-.106,.938),(2.32,.035,.88),'846252')
        wheel(-.57,-.124,2.24,.317,'ffe2a3')
        for x,z,w,h,c in [(0,1.2,1.87,.286,'4f3d39'),(.12,1.49,1.41,.33,'ecc998'),(.23,1.86,.27,.44,'6e4a38'),(-.45,1.94,.045,.82,WOOD)]:
            box((x,-.155,z),(w,.04,h),c)
        for j in range(5):
            wheel(-.394+.25*j,-.196,1.51,.064,WOOD)
        for j in range(4):
            box((.54*(-1)**j,-.193,.62+j*.123),(.74,.024,.032),'efc78b')
        wheel(.921,-.13,.26,.173,'396f99')
    with piece('Loose postcard and pencil'):
        slip(2.57,-1.67,.426,1.2,angle=-.29)
        pencil(2.61,-2.07,.55,2.64,.18)
    return 27,1.38


def phone():
    boards(.44, 'ac6641', INK, -.08)
    with piece('Printer • cast iron rollers and piles of paper'):
        box((0,3.81,2.5),(16,.5,9),'d6b18e')
        for x in (-4,4):
            box((x,2.49,1.92),(1.8,1.44,3.3),BLUE,.16)
            for z in (1.32,2.56,3.81):
                box((x,2.1,z),(2.1,1.76,.172),IRON,.05)
                for j in range(5):
                    box((x,1.96,z+.196+j*.137),(1.63,1.02,.139),PAPER if j%2 else SAND,.025)
        for j in range(4):
            beam((-2.95,2.2,.88+j*.827),(2.95,2.2,.88+j*.827),.797,[JADE,INK,'bb8366','577a80'][j],round=True)
        for x in (-2.6,2.6):
            box((x,2.3,2),( .35,1.5,3.84),BLUE,.128)
            for z in (1,2.76,3.55):
                wheel(x,1.53,z,.14,GILT)
        shade(-1.47,-.45,.468,2.18,1.57,'874b3e')
    with piece('Telephone • bakelite and brass', (-1.38,-.38,.49),.147):
        box((0,0,.15),(3.76,2.68,.32),WINE,.15)
        frustum((0,0,.25),(3.69,2.64),(3.17,1.89),1.03,RED,.12)
        box((0,.12,1.31),(3.23,1.856,.26),RED,.119)
        for x in (-1.17,1.17):
            box((x,.465,1.666),(.38,.53,.68),WINE,.075)
        with local((0,-.774,1.518),(.613,0,0)):
            cylinder((0,0,0),1.086,.219,WINE,.045,44)
            cylinder((0,0,.122),.947,.064,'f3c284',n=42)
            cylinder((0,0,.195),.481,.12,INK,n=36)
            cylinder((0,0,.267),.379,.052,PAPER,n=36)
            for i in range(10):
                a=.064+i*.571
                cylinder((.71*cos(a),.71*sin(a),.17),.142,.05,WINE,n=16)
            box((.566,-.67,.21),(.42,.138,.083),IRON,.032,-.25)
        cord([(-1.72,.21,1.985),(-1.38,.24,2.454),(-.74,.24,2.56),
              (.78,.24,2.56),(1.38,.24,2.454),(1.72,.21,1.985)],.545,WINE)
        for j in (-1,1):
            with local((j*1.644,.206,1.971),(0,-j*.33,0)):
                cylinder((0,0,0),.594,.617,RED,.093,24,r2=.376)
                cylinder((0,0,-.335),.627,.213,WINE,.071,28)
        cord([(-1.98,0,1.907),(-2.48,-.32,1.56),(-2.37,-.93,.23),(-1.85,-1.78,.056),(-.66,-2.18,.061)],.103,IRON)
        stroke([(-.7+i*.032+.11*cos(i*.71),-2.22+.092*sin(i*.71),.13+.094*cos(i*.71)) for i in range(91)],.069,IRON,rounded=True)
    with piece('Proof • revised street map', (2.13,-.382,.51),-.23):
        box((0,0,.08),(3.4,3.48,.14),JADE,.072)
        box((0,0,.174),(3.19,3.29,.052),PAPER)
        for i in range(4):
            for j in range(3):
                box(((i-1.5)*.693,(j-1)*.886,.21),(.541,.684,.033),
                    ['deb278','9eb47d','dd9471','73a6b3'][(i+2*j)%4])
        box((0,1.52,.261),(1.21,.233,.114),IRON,.035)
        with local((.365,.02,.252),FACE):
            ring(0,0,0,.499,.06,RED,squash=.85)
        pencil(-.85,-.37,.269,2.81,-1.337)
    return 38,1.31


def bay():
    letters.setting('harbour',water=True)
    town.lighthouse((-3.55,1.19,0),.763)
    letters.shop(3.67,2.04,1.07,-19,BLUE,'d77453',2)
    town.boat((.171,-.316,.035),-12,1.72,True)
    with piece('Morning • sea and breakwater'):
        box((0,-1.5,.004),(5.6,5.68,.023),'6fc5ce')
        for i in range(23):
            box((k.u(-2.2,2.3),k.u(-3.9,1.1),.025),(k.u(.22,.95),.043,.01),'c7eee4')
        for z,x,m in [(3.08,-1.62,.48),(3.25,.3,.61),(2.65,1.9,.43)]:
            town.gull((x,3.1,z),m)
        for x,z in [(-1.04,1.42),(.37,1.81),(1.13,1.063),(2.2,1.65)]:
            box((x,3.99,z/2),(.731,.94,z),'91aab9')
            for j in range(4):
                box((x,3.456,.259+j*.22),(.528,.072,.089),BLUE)
    handrail(-4.16,.753)
    with piece('The unnoticed blossom'):
        for i in range(16):
            foliage((i*.61-4.66,-4.39,-.21),k.u(.58,1.43))
        for x,size in [(-3.5,.77),(2.566,1.38),(3.57,1.16)]:
            stems(x,-4.55,0,size,ROSE)
        ring(-2.28,-4.422, .854,.52,.204,RED)
        for i in range(4):
            ring(-2.28,-4.44, .854,.52,.21,PAPER, i*pi/2+.5,i*pi/2+.95)
    return 14,1.54


def build(day):
    if day == 62:
        return camera()
    if day == 63:
        return phone()
    if day == 64:
        return bay()
    if day == 65:
        return supper()
    if day == 66:
        return festival()
    if day == 67:
        return cafe()
    if day == 68:
        return bicycle()
    if day == 69:
        return graph()
    if day == 70:
        return kuro()
    if day == 72:
        return bread()
    if day == 73:
        return school()
    if day == 74:
        return soup()
    if day == 75:
        return concert()
    if day == 76:
        return location()
    if day == 77:
        return packing()
    raise ValueError(day)


def stool(x, y, scale=1, tone=OAK):
    with piece('Low kitchen seat', (x,y,.018),.17,scale):
        shade(0,0,.016,1.1,.72)
        for side in (-1,1):
            for j in (-1,1):
                beam((side*.81,j*.43,.052),(side*.67,j*.34,.98),.167,WOOD,.023)
            box((0,side*.397,.426),(1.44,.114,.102),OAK,.012)
        for i in (-1,0,1):
            box((0,i*.384,1.02),(2.16,.37,.2),tone,.038)
            for s in (-1,1):
                cylinder((s*.754,i*.384,1.13),.032,.02,WOOD)


def bowls(p, color=BLUE, n=3):
    with local(p):
        for j in range(n):
            z=.135+j*.117
            cylinder((0,0,z),.24,.244,FOAM if j%2 else color,.012,24,r2=.431)
            cylinder((0,0,z+.112),.431,.043,PAPER if j%2==0 else color,n=24)
        cylinder((0,0,z+.136),.388,.021,'d6d1b5',n=24)


def steam(x,y,z):
    for i in range(3):
        stroke([(x+.44*i-.44+.082*sin(j*.582+i),y-.035*j,
                  z+.062*j) for j in range(15-3*(i%2))],.037,'fffcdd',rounded=True)


def supper():
    boards(.01,'d6a575',OAK)
    pane(4.56, 'ffbf72', WOOD, 5,3.96)
    with piece('Kitchen beyond the curtain'):
        box((0,2.6,.624),(10,1.52,1.24),WOOD)
        box((0,2.6,1.3),(10,1.68,.183),MAPLE,.045)
        for x in range(-5,6):
            box((x,1.824,.68),(.938,.087,.98),OAK,.025)
            box((x,1.753,.94),(.262,.077,.067),INK)
        cylinder((.116,2.09,1.802),.706,.853,BLUE,.073,24)
        cylinder((.116,2.09,2.243),.784,.111,INK,.03,32)
        cylinder((.116,2.09,2.353),.116,.161,INK,.015)
        steam(.116,2,2.49)
        for i in range(2):
            bowls((1.38+i*1.062,2.34,1.4),JADE if i%2 else WINE,3+i)
    with piece('Dinner lanterns • noren'):
        for s in (-1,1):
            box((s*4.23,.74,2.3),(1.16,.241,5.4),WINE)
            box((s*3.61,.57,2.3),(.24,.41,5.7),WOOD)
            letters.lamp((s*3.91,-.12,2.932),1.54)
        box((0,.55,4.67),(9,.37,.312),WOOD)
        for i in range(-3,4):
            with local((1.018*i,.204,4), (0,.047*sin(i),0)):
                box((0,0,0),(.993,.11,1.293),JADE if i%2 else '1d6f6b',.027)
                box((0,-.068,-.51),(.96,.019,.06),PAPER)
                if abs(i)==2:
                    wheel(0,-.083,.017,.342,FOAM)
                    wheel(0,-.107,.017,.233,JADE)
        pot((-3.57,-.71,.036),1.15)
        shade(-1.33,-1.385,.03,1.21,.928)
    mascot((-1.347,-1.344,1.563),1.103,-.05)
    stool(1.358,-1.457,1.2,'edb670')
    with piece('Stack of borrowed cups', (3.362,-1.627,.054),-.29):
        box((0,0,.093),(1.52,1.12,.18),WINE,.028)
        bowls((.018,0,.174),BLUE,5)
    return 16,1.67


def corn(p, turn):
    with local(p, (0,turn,0)):
        cylinder((0,0,-.63),.037,.78,SAND)
        ball((0,0,0),(.253,.239,.727),GILT)
        for i in range(-2,3):
            a=i*.574
            for j in range(-3,4):
                ball((.217*sin(a),-.22*cos(a),j*.144), (.068,.057,.089),
                     'ffeb74' if (i+2*j)%5 else 'cb7433',8)
        for j in (-1,1):
            ball((.197*j,-.036,-.426),(.123,.159,.423),LEAF,rot=(0,j*.465,0))


def festival():
    letters.setting('chiba')
    with piece('Field windmill',(-2.35,2.11,.012)):
        cylinder((0,0,1.238),.917,2.459,PAPER,n=14,r2=.611)
        cylinder((0,0,2.751),.919,.732,RED,n=14,r2=.031)
        box((0,-.78,.491),(.571,.24,.94),BLUE,.045)
        for j in range(4):
            with local((0,-.973,2.286),(0,.644+j*pi/2,0)):
                box((0,0,.994),(.083,.082,2.01),INK)
                box((.154,0,1.299),(.347,.076,1.405),'edb069')
                for i in range(5):
                    box((.154,-.055,.638+i*.325),(.409,.06,.052),WOOD)
                box((.344,-.056,1.284),(.05,.051,1.412),WOOD)
        wheel(0,-1.076,2.286,.204,RED,.225)
    with piece('Festival cart • grilled corn',(1.49,-.774,0),-.113):
        for x in (-1.462,1.462):
            box((x,0,1.725),(.116,.121,3.441),WOOD)
            wheel(x,-.621,.478,.481,IRON,.29)
            wheel(x,-.799,.478,.284,MAPLE)
            wheel(x,-.835,.478,.124,WOOD)
        box((0,0,.978),(3.386,1.542,.954),OAK,.041)
        for i in range(10):
            box((i*.331-1.493,-.778,.987),(.294,.078,.844),MAPLE)
        box((0,0,1.533),(3.795,1.878,.186),WOOD,.028)
        for j in range(9):
            with local(((j-4)*.463,0,3.541)):
                c = RED if j%2==0 else PAPER
                box((0,0,0),(.465,2.25,.149),c,.026,(.26,0,0))
                ball((0,-1.073,-.31),(.236,.093,.276),c)
        for i in range(5):
            corn(((i-2)*.614,-.457,2.26),-.122+i*.058)
        for j in range(2):
            box((0,-.714-j*.062,1.744+j*.18),(3.591,.071,.067),INK)
        letters.lamp((2.06,-.21,2.5),1.194)
    with piece('Marigolds and late sunflowers'):
        for j in range(17):
            x=-4.85+j*.64
            y=-2.74+.57*cos(j*.57)
            s=k.u(.55,1.53) if x<-.28 or x>3.1 else .31
            foliage((x,y,0),s)
            stems(x,y,.01,s, GILT if j%3==1 else (ROSE if j%3 else 'e55735'))
        for x,h in [(-4.113,2.5),(-3.525,1.7),(-1.243,2.28)]:
            beam((x,-2,0),(x+.18,-2,h),.091,MOSS)
            daisy((x+.18,-2,h),.597,GILT,WOOD)
    stool(.42,-2.317,.727,MAPLE)
    return 14,1.67


def mug(p, s=1):
    with local(p,.15,s):
        cylinder((0,0,.101),1.26,.138,FOAM,.054,40)
        cylinder((0,0,.201),1.083,.068,'c7bda0',n=42)
        ring(.816,.037,.713,.391,.171,PAPER)
        cylinder((0,0,.626),.594,.878,PAPER,.093,44,r2=.847)
        cylinder((0,0,.839),.801,.095,JADE,n=44,r2=.833)
        cylinder((0,0,1.071),.866,.073,FOAM,.029,42)
        cylinder((0,0,1.11),.78,.022,'603225',n=40)
        with local((0,0,1.13),FACE):
            ring(0,0,0,.622,.031,'f5c389',.43,3.9)


def cafe():
    letters.setting('kamakura')
    with piece('Through the cafe window'):
        for i in range(2):
            with local((.489,2.92,.034),.063,1.146):
                rail.carriage(i*3.902-2.22,'3f7858',accent='f5d791')
        for x in (-4.52,-1.856,2.876,4.51):
            box((x,1.61,2.259),(.196,.281,5.517),WOOD)
            box((x,1.43,2.259),(.068,.079,5.422),MAPLE)
        for z in (.76,3.828):
            box((0,1.606,z),(10.74,.252,.186),WOOD)
        box((-3.276,1.59,2.281),(2.585,.26,5.026),'648a77')
        for j in range(6):
            box((-4.386+.438*j,1.429,2.418),(.036,.07,4.879),MOSS)
        clock((-2.953,1.15,2.619),1.132,IRON)
    boards(.821,'c38756',WOOD,.154)
    with piece('Table for two'):
        shade(-1.35,-.98,.841,1.502,1.242)
        mug((-1.38,-1.11,.873),1.11)
        steam(-1.42,-1.15,2.343)
        slip(1.597,-1.421,.846,1.4,angle=-.271)
        pencil(1.825,-2.041,.934,2.478,.282,BLUE)
        cylinder((3.567,.331,1.29),.361,.913,'79bcb0',.046,28,r2=.199)
        stems(3.548,.327,1.688,1.29,ROSE)
        for a in (-.39,.321):
            ball((-3.442+sin(a)*.528,-2.554+a*.267,.934),(.245,.15,.094),WOOD,rot=a)
    return 24,1.65


def baguette(p, scale, angle=0):
    with local(p,(0,angle,0),scale):
        ball((0,0,0),(.374,.349,1.429),'d18a3d',24)
        for j in (-2,-1,0,1,2):
            z=.414*j
            ball((0,-.342+.077*z*z,z),(.302,.055,.076), 'ffd889',rot=(0,-.397,0))


def bakery():
    with piece('Bakery • blue awning and open door'):
        box((0,2.682,2.181),(11,1.16,5.18),'e9bb91')
        for j in range(18):
            box(((j-8.5)*.577,2.046,2.18),(.027,.062,5.17),'c8926b')
        for x in (-2.084,2.092):
            box((x,1.94,1.867),(2.675,.135,2.257),WOOD,.033)
            box((x,1.855,1.921),(2.48,.107,2.043),BLUE)
            for i in range(6):
                baguette((x+(i-2.6)*.377,1.657,1.53),.448,.082)
            for j in (-.471,.471):
                box((x+j,1.587,1.868),(.062,.137,2.253),WOOD)
            box((x,1.621,1.659),(2.61,.106,.09),OAK)
            box((x,1.616,.805),(2.862,.511,.127),OAK,.026)
        box((0,1.911,1.419),(1.356,.223,2.831),JADE,.029)
        box((0,1.789,1.938),(1.192,.062,1.48),SKY)
        for j in range(19):
            c=JADE if j%2==0 else PAPER
            box(((j-9)*.556,1.72,3.474),(.555,1.69,.181),c,.024,(.278,0,0))
            ball(((j-9)*.556,.906,3.217),(.279,.111,.216),c)
        pot((3.873,1.192,0),1.611)


def bicycle():
    letters.setting('station')
    bakery()
    with piece('Station bicycle • spokes, bell and chain',(-.367,-1.03,.032),.103):
        shade(.12,0,-.014,3.54,.57,'bf9469')
        for x in (-1.636,1.636):
            ring(x,0,1.051,1.005,.166,IRON)
            ring(x,0,1.051,.9,.091,PAPER)
            for j in range(14):
                a=j*tau/14
                beam((x,0,1.051),(x+.899*cos(a),0,1.051+.899*sin(a)),.026,'7793a4')
            wheel(x,-.071,1.051,.15,BLUE)
            ring(x,.082,1.051,1.125,.108,RED,.16,pi-.03)
        for a,b in [((-1.63,1.05),(-.21,.935)),((-.21,.935),(-.736,2.508)),((-.59,2.195),(-1.63,1.05)),((-.21,.935),(1.293,1.929)),((1.066,2.821),(1.636,1.051))]:
            beam((a[0],-.113,a[1]),(b[0],-.113,b[1]),.15,RED,round=True)
        cord([(-.456,-.133,1.748),(.223,-.133,1.513),(.701,-.133,1.72),(1.169,-.133,2.327)],.159,RED)
        wheel(-.21,-.204,.935,.33,INK)
        wheel(-.21,-.246,.935,.261,FOAM)
        beam((-.21,-.285,.935),(-.486,-.285,.615),.073,INK)
        box((-.47,-.304,.6),(.34,.181,.096),WOOD,.028)
        ball((-.736,0,2.484),(.477,.269,.126),WOOD)
        cord([(1.07,0,2.534),(1.038,0,2.936),(.842,-.161,3.015),(.67,-.48,2.968)],.118,IRON)
        ball((.698,-.5,2.958),(.181,.158,.086),WOOD)
        ball((.92,-.191,3.133),.114,GILT)
        frustum((1.901,-.09,2.268),(.797,.655),(1.118,.912),.665,'be7940',.031)
        for j in range(4):
            box((1.897,-.431-j*.044,2.311+.2*j),(.855+.096*j,.069,.061),MAPLE,.019)
        for j in range(-2,3):
            box((1.901+j*.187,-.481,2.592),(.043,.089,.629),OAK,.016,(.224,0,0))
        baguette((2.058,.075,3.153),.686,.311)
        foliage((1.713,0,2.82),.78)
    with piece('Dock and return button',(3.423,-1.127,.02),-.27):
        box((0,0,1.231),(.721,.631,2.465),BLUE,.074)
        box((0,-.352,1.93),(.601,.079,.681),IRON,.054)
        box((0,-.41,2.031),(.455,.03,.259),SKY)
        wheel(0,-.41,1.744,.096,GILT)
        cylinder((0,0,.083),.63,.139,INK,.03)
    return 14,1.715


def graph():
    boards(.025,'bd895c',WOOD)
    pane(3.949,'84b5b3',PAPER,4,4.38)
    with piece('Exhibition easel • colour study',(.527,.68,.027),-.085):
        for x in (-1,1):
            beam((2.144*x,0,.021),(1.298*x,0,3.823),.204,OAK,.026)
        box((0,0,.396),(.255,.212,.772),WOOD,.038)
        box((0,0,.094),(2.055,.544,.119),WOOD,.028)
        box((0,-.22,2.331),(5.331,.23,3.188),WOOD,.052)
        box((0,-.363,2.331),(5.077,.093,2.978),FOAM)
        box((0,-.478,.752),(5.532,.426,.133),MAPLE,.028)
        for j,h in enumerate((1.05,1.603,1.226,1.957,1.442)):
            x=-1.882+.911*j
            box((x,-.441,1.292+h/2),(.502,.087,h),[BLUE,JADE,GILT,RED,JADE][j])
            box((x,-.457,1.125),(.448,.084,.048),'a28876')
        for s in (-1,1):
            wheel(s*2.273,-.493,3.571,.084,RED)
        box((-1.348,-.447,3.475),(1.716,.042,.109),IRON)
    with piece('Child • tracing the columns',(-1.64,-1.221,.011),.257):
        shade(.053,0,.047,1.112,.52)
        for x in (-.224,.224):
            cylinder((x,0,.51),.15,.801,'324b68',.025)
            ball((x,.058,.171),(.224,.313,.173),RED)
            box((x,.066,.072),(.426,.626,.104),FOAM,.046)
        cylinder((0,0,1.242),.592,.986,'ee9852',.113,24,r2=.453)
        ball((0,0,2.169),(.724,.658,.725),INK,24)
        ball((.639,.047,2.049),(.132,.233,.21),'f2b787')
        cylinder((0,0,2.535),.886,.106,GILT,.045,36)
        ball((0,0,2.638),(.702,.647,.435),'f4ba4a')
        cylinder((0,0,2.642),.682,.154,WINE,n=36)
        beam((-.443,0,1.506),(-.682,0,1.051),.286,'f3b960',round=True)
        ball((-.68,0,1.038),.163,'f6b184')
        cord([(.288,0,1.48),(.753,.04,1.344),(1.179,.249,1.996)],.295,'ee9852')
        ball((1.243,.277,2.133),.183,'f8c095')
        beam((1.237,.286,2.131),(1.45,.382,2.416),.125,'f8c095',round=True)
        box((0,-.518,1.363),(.886,.473,.979),'39556e',.147)
        box((0,-.763,1.208),(.709,.153,.412),BLUE,.063)
        box((0,-.841,1.34),(.684,.074,.122),SKY,.043)
        for x in (-.282,.282):
            box((x,-.895,1.28),(.079,.054,.207),OAK,.022)
    with piece('Globe • international contracts',(3.052,-1.094,.046),-.136):
        cylinder((0,0,.12),.609,.194,WOOD,.034,32)
        cylinder((0,0,.456),.077,.699,GILT)
        ring(0,0,1.671,1.031,.092,WOOD,0,pi*2)
        ball((0,0,1.671),.9,'4996b6',36)
        for a in (-.755,-.474,.015,.44,.756):
            with local((0,0,1.671), (0,.27,0)):
                cylinder((0,0,.9*sin(a)),.904*cos(a),.019,'8fcfd3',n=36)
        for x,z,w,h in [(-.235,.353,.405,.267),(-.489,.131,.155,.287),
                        (-.039,-.131,.193,.376),(.355,.402,.271,.196),(.501,-.373,.212,.119)]:
            ball((x,-(.77-x*x-z*z)**.5,1.673+z),(w,.1,h),'99c270',16)
    return 15,1.717


def kuro():
    boards(.407, 'b58055', WOOD, -.07)
    pane(3.32,'c4dad0',OAK,4,4.11)
    with piece('Railway souvenirs • ticket punch and ledger'):
        for i in range(15):
            box((i*.672-4.553,2.906,1.096),(.648,.454,2.183),'9e7757')
        box((0,2.645,2.262),(10,.48,.128),WOOD)
        pot((3.559,2.676,2.329),1.394)
        slip(2.091,-1.38,.432,1.44,PAPER,-.28)
        pencil(2.81,-1.68,.562,2.282,.1)
    with piece('Pivot frame • station cat',(-.853,-.03,.42),.099):
        box((0,0,.121),(5.388,1.318,.231),WOOD,.059)
        for x in (-2.474,2.474):
            box((x,0,1.216),(.197,.293,2.278),OAK,.043)
            wheel(x,-.17,2.079,.202,GILT)
            beam((x,0,2.079),(.764*x,0,2.079),.137,INK)
        with local((0,0,2.046),(-.21,0,0)):
            box((0,0,0),(4.397,.188,3.321),IRON,.047)
            box((0,-.11,0),(4.152,.1,3.108),FOAM)
            box((0,-.186,.04),(3.794,.057,2.686),'b9c8bb')
            for j in (-1,1):
                box((j*1.309,-.25,.448),(.915,.088,1.82),'819fac')
                for z in (.213,.904):
                    box((j*1.309,-.298,z),(.929,.052,.102),PAPER)
            for x in (-1.844,1.844):
                box((x,-.296,.016),(.154,.096,2.588),OAK)
            box((0,-.33,-.834),(3.827,.057,.207),OAK)
            # Black paper-cut likeness in relief with the characteristic tail.
            cord([(.213,-.372,-.488),(.783,-.37,-.569),(1.322,-.369,-.397),
                  (1.445,-.373,.039),(1.296,-.376,.188)],.172,IRON)
            ball((0,-.417,-.41),(.569,.211,.665),IRON,24)
            for x in (-.34,.34):
                ball((x,-.576,-.862),(.262,.172,.184),IRON)
            ball((0,-.579,-.12),(.593,.113,.112),RED)
            wheel(0,-.708,-.208,.115,GILT)
            for s in (-1,1):
                with local((s*.478,-.499,.801),(0,s*.298,0)):
                    cylinder((0,0,0),.316,.673,IRON,n=9,r2=.016)
                    ball((0,-.187,.016),(.117,.061,.161),'d18b82')
            ball((0,-.526,.386),(.801,.382,.613),IRON,32)
            for s in (-1,1):
                wheel(s*.293,-.883,.423,.177,'fce392')
                ball((s*.297,-.917,.407),(.057,.026,.132),INK,16)
                wheel(s*.295-.02,-.955,.496,.037,FOAM)
                for j in (-1,1):
                    beam((s*.411,-.854,.243+j*.038),(s*.966,-.865,.25+.136*j),.023,INK)
            ball((0,-.921,.235),(.082,.046,.057),ROSE)
    mascot((2.573,.371,1.736),.847,-.611)
    return 22,1.926


def taiko(p, size):
    with local(p, 0, size):
        for i in (-1,1):
            beam((i*.902,-.139,.054),(-i*.723,.104,1.061),.169,WOOD,.02)
        with local((0,0,1.46),(-.195,0,.36)):
            ball((0,0,0),(1.028,.961,1.028),WINE,28)
            for j in range(-3,4):
                wheel(0,j*.23,0,.99-j*j*.027,RED if j%2 else WINE,.161)
            for s in (-1,1):
                wheel(0,s*.832,0,.859,INK,.111)
                wheel(0,s*.91,0,.803,SAND,.138)
                wheel(0,s*.992,0,.658,PAPER)
                for i in range(16):
                    wheel(.72*cos(i*pi/8),s*.996,.72*sin(i*pi/8),.043,INK)


def bread():
    boards(0,'d7a772',WOOD,.172)
    pane(3.44, 'eac8a2', WOOD,3,4.199)
    with piece('The exhibition • festival drums'):
        box((1.93,1.565,.334),(4.49,2.01,.684),WOOD,.066)
        box((1.934,1.56,.71),(4.606,2.117,.113),MAPLE)
        taiko((1.744,1.499,.813),1.206)
        taiko((3.552,.857,.814),.686)
        for x in (.514,3.997):
            letters.lamp((x,1.287,3.968),1.181)
            cylinder((x,1.287,4.772),.028,1.021,INK)
        for x in (.027,3.898):
            cylinder((x,-.308,.577),.069,1.111,INK)
            cylinder((x,-.308,.044),.289,.088,INK)
            ball((x,-.308,1.194),.175,GILT)
        cord([(.027,-.308,1.167),(1.892,-.318,.737),(3.898,-.308,1.167)],.083,RED)
    with piece('Bench • take-away bread', (-1.937,-.913,.024),-.178):
        box((0,0,.71),(4.685,1.638,.175),MAPLE,.027)
        for x in (-1.951,1.951):
            box((x,0,.352),(.163,1.384,.689),WOOD,.028)
        shade(0,.104,.819,1.247,.639)
        for x,h,a in [(-.395,2.655,-.262),(.325,2.412,.288)]:
            baguette((x,0,h),1.119,a)
        frustum((0,0,.829),(1.369,.796),(2.098,1.077),1.483,'d39452',.04)
        for side in (-1,1):
            box((0,side*.492,2.196),(2.082,.144,.233),'e6b971',.029)
            cord([(-.434,side*.566,2.164),(-.358,side*.572,1.694),
                  (0,side*.583,1.515),(.358,side*.572,1.694),(.434,side*.566,2.164)],.073,'f4ca84')
        box((0,-.485,1.333),(1.627,.04,.211),RED)
        box((0,-.495,1.42),(1.662,.04,.041),PAPER)
    with piece('Bottle and folded napkin',(.113,-1.926,.135)):
        cylinder((0,0,.615),.359,1.236,JADE,.066,24)
        cylinder((0,0,1.261),.349,.211,BLUE,.029,24)
        cylinder((0,0,.899),.365,.122,PAPER,n=24)
        box((1.578,0,.066),(1.79,1.213,.085),FOAM,.031,.377)
    return 15,1.805


def school():
    boards(.016,'dcaa72',WOOD,.316)
    pane(3.116,'f2c792',WOOD,3,4.185)
    with piece('Classroom • slate, coloured chalk and pegboard'):
        box((2.523,2.715,2.321),(4.933,.33,2.456),WOOD,.043)
        box((2.484,2.506,2.321),(4.617,.09,2.227),'38635a')
        box((2.523,2.335,1.228),(5.237,.493,.094),MAPLE)
        for i,color in enumerate((ROSE,FOAM,SKY)):
            beam((1.57+i*.301,2.159,1.317),(1.833+i*.309,2.168,1.317),.07,color)
        box((-1.343,.486,2.384),(4.184,.206,4.64),SAND,.032)
        for i in range(6):
            box((-3.386+i*.813,.365,2.383),(.039,.062,4.584),'ca9b69')
            for j in range(7):
                wheel(-3.386+i*.813,.319,1.169+j*.484,.043,WOOD)
        box((-1.34,-.592,.065),(4.033,2.16,.086),'+ffe397')
        clock((3.724,2.27,2.608),.651)
    with piece('Duffle • toggle fasteners and lined hood',(-1.354,-.287,.433)):
        cord([(0,0,3.531),(-.051,0,3.941),(.127,0,4.085),
              (.316,.245,4.032),(.32,.636,3.97)],.101,INK)
        frustum((0,0,.007),(2.085,.74),(1.536,.592),3.223,WINE,.092)
        frustum((0,-.042,.092),(2.072,.742),(1.608,.667),3.041,RED,.079)
        for j in (-1,1):
            with local((j*1.041,0,2.119),(0,-j*.316,0)):
                box((0,0,0),(.553,.691,2.176),RED,.184)
                box((0,0,-.864),(.559,.688,.211),WINE,.056)
            box((j*.573,-.445,.858),(.53,.157,.612),WINE,.058)
            box((j*.573,-.522,1.109),(.586,.096,.212),'e15e42',.044)
        box((0,-.417,1.58),(.137,.115,2.802),WINE,.024)
        for i in range(3):
            z=1.45+i*.493
            for s in (-1,1):
                ball((s*.358,-.46,z),(.148,.124,.175),WOOD)
            beam((-.339,-.573,z),(.333,-.573,z),.05,PAPER,round=True)
            beam((.149,-.622,z-.124),(.215,-.622,z+.132),.109,GILT,round=True)
        ball((0,0,3.055),(1.049,.49,.583),WINE)
        ball((0,-.245,3.056),(.838,.37,.484),IRON)
        for j in (-1,1):
            ball((j*.436,-.512,2.871),(.573,.135,.283),RED,rot=(0,-j*.438,0))
    stool(2.37,-.635,1.172)
    with piece('School bag', (2.344,-.579,1.366),-.285):
        box((0,0,.587),(1.377,.825,1.185),IRON,.141)
        box((0,-.432,.763),(1.369,.199,.791),BLUE,.113)
        box((0,-.548,.425),(.213,.116,.28),GILT,.035)
        ring(0,0,1.122,.295,.093,WOOD,0,pi)
    return 12,1.991


def soup():
    boards(.322,'c89362',OAK)
    with piece('Breakfast kitchen • ceramic tiles'):
        box((0,2.846,2.35),(11,.162,7),FOAM)
        for i in range(12):
            for j in range(6):
                box(((i-5.5)*.831,2.723,j*.728+.413),(.789,.116,.695),
                    '83bcbd' if (i+j)%3 else '87c7bd',.017)
        box((0,1.991,2.793),(11,1.735,.155),WOOD)
        for x in (-3.87,-2.91,1.87,2.91,4.054):
            cylinder((x,1.94,3.3),.378,.89, 'be764e' if x<0 else BLUE, .043,24)
            cylinder((x,1.94,3.753),.409,.137,INK,.028,24)
            box((x,1.579,3.295),(.327,.054,.374),PAPER,.009)
        for i in range(3):
            x=2.179+i*.801
            beam((x,1.682,2.737),(x,1.682,1.719),.081,INK,round=True)
            ball((x,1.672,1.578),(.267,.083,.345),WOOD if i!=1 else 'afbdba')
            wheel(x,1.641,2.631,.085,GILT)
    with piece('Simmering stock • enamel and copper',(-1.137,-.591,.344),.125):
        box((0,0,.233),(3.829,3.312,.463),BLUE,.117)
        for x in (-1.258,-.716):
            wheel(x,-1.666,.236,.166,IRON,.161)
            box((x,-1.757,.253),(.05,.04,.166),FOAM)
        for z,w,c in [(.52,1.419,INK),(.633,1.301,SKY),(.74,1.42,IRON)]:
            cylinder((0,0,z),w,.15,c,.029,48)
        cylinder((0,0,1.437),1.359,1.344,RED,.166,48,r2=1.487)
        cylinder((0,0,1.004),1.404,.094,WINE,n=48)
        cylinder((0,0,2.046),1.547,.137,PAPER,.037,48)
        cylinder((0,0,2.113),1.426,.067,'c37632',n=48)
        for side in (-1,1):
            box((side*1.66,0,1.801),(.624,.443,.149),INK,.047)
            box((side*1.938,0,1.857),(.235,.606,.174),WOOD,.036)
        for j in range(13):
            a=j*2.397
            r=.3+.072*j
            cylinder((r*cos(a),r*sin(a),2.148),.212,.13,[PAPER,GILT,MOSS,LEAF,'fc8741'][j%5],n=8)
        with local((0,1.067,2.642),(.431,0,0)):
            cylinder((0,0,0),1.562,.107,INK,.028,48)
            ball((0,0,.052),(1.545,1.545,.345),RED,36)
            cylinder((0,0,.454),.201,.177,IRON,n=24)
            ball((0,0,.576),(.373,.311,.126),WOOD)
        steam(-.475,-.726,2.339)
    with piece('Cut vegetables and the cook’s notebook',(2.413,-.839,.364),-.222):
        box((0,0,.123),(2.971,1.781,.196),SAND,.081)
        for j in range(3):
            p=(-.967,-.411+.32*j,.39)
            q=(.65,-.281+.32*j,.44)
            beam(p,q,.237,'f6f6b0',round=True)
            beam(q,(1.323,-.19+.32*j,.454),.268,'75ac42',round=True)
        for x in (.665,1.176):
            ball((x,-.597,.356),(.253,.253,.191),'9e603a')
        bowls((.284,1.173,.076),WINE,5)
        box((-.16,-1.789,.076),(2.609,1.536,.117),JADE,.044)
        box((-.16,-1.789,.16),(2.452,1.353,.076),PAPER,.029)
        with local((-.523,-1.759,.214),FACE):
            ring(0,0,0,.438,.069,'d0a06b',.321,5.801)
        pencil(.486,-1.768,.237,1.26,.896)
    return 30,1.812


def concert():
    boards(0,'8b4f47',INK)
    with piece('Concert hall • pleated velvet and footlights'):
        box((0,4.3,2.644),(12,.17,7.44),NIGHT)
        for i in range(20):
            x=(i-9.5)*.579
            cylinder((x,3.778,2.894),.36,6.2,WINE if i%2 else '7b3242',n=28)
            ball((x,2.014,.582),.135,GLOW)
        box((0,2.124,.237),(11.98,1.327,.419),INK)
        for side in (-1,1):
            for i in range(5):
                cylinder((side*(3.626+i*.281),1.372,2.875),.307,6.096,
                         'b13446' if i%2 else RED,n=20)
            box((side*4.22,1.141,2.736),(1.63,.29,.34),GILT,.05)
        for x in (-3,2.926):
            cylinder((x,1.235,.946),.043,1.862,IRON)
            box((x,1.28,1.916),(1.164,.106,.88),IRON,.046,(.22,0,0))
        shade(-1.631,-.323,.051,1.446,.879,'683b3f')
        for x in (-1.88,-.857):
            beam((x,-.056,.075),(x,-.784,.223),.128,INK,round=True)
            beam((x,-.784,.223),(x,-.841,.399),.103,IRON,round=True)
        beam((-1.301,-.031,.061),(-2.024,.185,2.748),.117,INK)
        box((-1.352,-.108,.128),(1.719,.384,.127),IRON,.035)
    with piece('Solo violin • maple, bridge and strings',(-1.284,-.496,.081),(-.139,-.259,-.052)):
        for y,w,c in [(0,1,WOOD),(-.164,.968,'ba592f'),(-.279,.91,'d5803e')]:
            for z,rx,rz in [(.904,1.043,.861),(1.565,.641,.833),(2.244,.831,.728)]:
                ball((0,y,z),(rx*w,.2,rz*w),c,32)
        box((0,-.152,3.353),(.285,.227,2.245),WOOD,.046)
        box((0,-.5,3.171),(.228,.115,1.998),IRON,.039)
        wheel(0,-.22,4.494,.236,MAPLE,.369)
        wheel(0,-.417,4.494,.123,WOOD)
        for s in (-1,1):
            for j in range(2):
                z=3.964+j*.266+.064*s
                beam((0,-.207,z),(s*.281,-.207,z),.057,INK)
                ball((s*.326,-.211,z),(.098,.072,.126),INK)
            cord([(s*.357,-.503,1.911),(s*.497,-.51,1.931),
                  (s*.459,-.515,1.584),(s*.418,-.516,1.268),(s*.572,-.511,1.311)],.057,WOOD)
        ball((-.483,-.498,.378),(.419,.131,.241),INK)
        frustum((0,-.518,.35),(.234,.087),(.394,.123),.677,INK)
        box((0,-.552,1.361),(.688,.207,.143),SAND,.021)
        for x in (-.112,-.034,.035,.111):
            stroke([(x,-.59,.854),(x,-.683,1.358),(x*.73,-.581,4.073)],.018,PAPER)
    with piece('Stand • conductor’s correspondence',(1.476,-.215,.027),-.157):
        cylinder((0,0,1.051),.073,1.98,IRON)
        for a in range(3):
            beam((0,0,.583),(.878*cos(a*tau/3),.878*sin(a*tau/3),.053),.095,IRON)
        with local((0,0,2.32),(-.333,0,0)):
            box((0,0,.163),(3.491,.19,2.414),INK,.053)
            box((0,-.178,-.953),(3.546,.58,.178),IRON,.024)
            for s in (-1,1):
                box((s*.793,-.141,.196),(1.55,.065,2.106),PAPER,.024)
                # Blank manuscript ruling, without notes.
                for j in range(3):
                    for k0 in range(5):
                        box((s*.788,-.189,-.534+j*.589+k0*.075),(1.315,.026,.024),OAK)
            ring(.864,-.228,.188,.492,.063,RED,squash=.719)
            with local((-.515,-.314,-.481),(0,-.184,0)):
                box((0,0,0),(1.325,.084,.753),FOAM,.036)
                stroke([(-.642,-.065,.331),(0,-.065,-.074),(.641,-.065,.331)],.023,WOOD)
                wheel(0,-.117,-.035,.11,RED)
    return 15,2.04


def location():
    letters.setting('station square')
    with piece('Dawn local • station roof and platform'):
        for j in range(3):
            with local((.289,2.213,.358),-.065,1.176):
                rail.carriage((j-1)*3.898,'1b7362')
        box((0,1.141,.171),(14,.916,.35),'bbb4a1')
        box((0,.691,.331),(13,.17,.072),GILT)
        for x in (-3.826,.117,3.982):
            box((x,1.035,1.616),(.176,.247,3.338),BLUE)
            for j in (-1,1):
                beam((x,1.038,2.368),(x+j*.771,1.021,3.176),.113,BLUE)
        box((0,1.717,3.243),(11.46,2.632,.188),BLUE)
        box((0,.464,3.286),(11,.164,.275),IRON)
        for j in range(10):
            box((j*1.261-5.476,-1.291,.032),(.57,3.075,.024),PAPER,rot=.291)
    with piece('Movie camera • twin film magazines',(-1.139,-1.51,.064),-.265):
        for a in (.453,2.442,4.829):
            beam((0,0,2.142),(1.192*cos(a),1.192*sin(a),.06),.143,WOOD,.021)
            beam((0,0,1.637),(.768*cos(a),.768*sin(a),.804),.052,IRON)
        box((0,0,1.949),(1.121,.87,.286),INK,.04)
        box((0,0,2.816),(2.294,.949,1.552),IRON,.139)
        box((0,-.495,2.804),(1.993,.102,1.231),BLUE,.061)
        for x in (-.805,.805):
            wheel(x,0,3.839,.778,INK,.721)
            wheel(x,-.411,3.839,.676,'6c8792',.134)
            for j in range(5):
                wheel(x+.419*cos(j*tau/5),-.493,3.839+.419*sin(j*tau/5),.152,IRON)
            wheel(x,-.534,3.839,.119,GILT)
        wheel(-.485,-.577,2.756,.276,INK)
        wheel(-.485,-.637,2.756,.124,RED)
        for i in range(5):
            box((.308+.132*i,-.578,2.819),(.061,.055,.566),IRON)
        with local((1.103,0,2.793),1.267):
            lens((0,0,0),.735)
            cylinder((0,-.916,0),.552,.567,INK,.024,20,r2=.831,rot=FACE)
            wheel(0,-1.211,0,.666,'2d4e64')
            wheel(-.21,-1.254,.226,.125,SKY)
    with piece('Slate and tape marks',(2.297,-1.724,.088),(-.309,.082,-.186)):
        box((0,0,.927),(2.537,.193,1.834),IRON,.04)
        for z in (.498,1.228):
            box((0,-.107,z),(2.238,.029,.047),PAPER)
        for x in (-.431,.403):
            box((x,-.113,.859),(.032,.027,.699),PAPER)
        for a in (0,-.433):
            with local((-1.258,0,1.721),(0,a,0)):
                box((1.258,0,0),(2.521,.258,.319),INK,.041)
                for i in range(5):
                    box((i*.501+.233,-.139,0),(.239,.038,.34),FOAM,rot=(0,-.52,0))
        wheel(-1.147,-.164,1.739,.107,GILT)
    return 14,1.753


def packing():
    boards(0,'ad7863',WOOD,.129)
    with piece('Moving day • the last window'):
        box((0,3.063,2.2),(14,.432,8),'aa7461')
        box((-1.334,2.767,2.495),(5.67,.183,4.165),PAPER)
        for x in (-2.692,.038):
            box((x,2.641,2.49),(2.568,.106,3.891),NIGHT)
        wheel(-2.569,2.531,2.911,.451,GLOW)
        for x in (-3.804,-3.206,-2.613,-2.156,-1.666,-.92,-.129,.528,.944):
            h=k.u(1.433,2.414)
            box((x,2.51,h/2),(.501,.11,h),BLUE)
            for z in range(2):
                box((x,2.429,h-.341-z*.372),(.159,.038,.169),GLOW if z else IRON)
        for s in (-1,1):
            for j in range(4):
                cylinder((-1.33+s*(2.404+.242*j),2.151,2.88),.184,4.736,'698995' if j%2 else BLUE)
        for j in range(2):
            box((3.335,1.442,.851+1.717*j),(2.011,1.611,1.698),'bd8353',.046)
            box((3.335,1.442,.851+1.717*j),(.34,1.626,1.712),SAND)
            box((2.839,.625,1.116+1.717*j),(.497,.041,.292),PAPER)
    with piece('Packing box • folded towels',(-1.324,-.861,.014),.154):
        box((0,0,.911),(3.845,2.391,1.811),'9e643f',.051)
        for x in (-1.867,1.867):
            box((x,0,.963),(.118,2.453,1.901),SAND,.024)
        box((0,-1.204,.963),(3.763,.137,1.899),'db9d61',.017)
        box((0,1.423,2.452),(3.762,.104,1.46),'e7b777',.023,(-.293,0,0))
        box((0,-1.788,1.833),(3.794,1.217,.128),'eab46f',.03,(.11,0,0))
        for j in range(3):
            box((-.242,.097,1.981+j*.245),(2.863,1.819,.331),[ROSE,PAPER,'efe2b6'][j],.151)
        for j in (-.93,.546):
            box((j,.109,2.618),(.087,1.711,.019),JADE)
        slip(-1.12,-1.816,1.899,.616,angle=-.113)
    with piece('Single knitted glove • hand-stitched cuff',(-1.168,-.888,2.817),(.021,-.019,-.693)):
        ball((0,0,0),(.624,.757,.233),WINE,32)
        for i,h in enumerate((.753,1.01,1.096,.937)):
            x=(i-1.5)*.302
            ball((x,.465+h*.371,0),(.156,h*.601,.166),RED,20,rot=-x*.209)
        ball((.603,.097,0),(.244,.565,.174),RED,20,rot=-.598)
        box((0,-.723,0),(1.152,.483,.364),RED,.119)
        for x in range(-4,5):
            box((x*.114,-.72,.184),(.053,.385,.039),WINE,.02)
        for j in (-1,0,1):
            for x in range(-2,3):
                box((x*.176,j*.145,.234),(.076,.076,.023),PAPER if j else GILT,rot=.785)
    with piece('Leather case and hanging tag',(2.347,-.879,.025),-.293):
        box((0,0,1.232),(2.464,1.404,2.415),BLUE,.189)
        for x in (-.771,.771):
            box((x,0,1.245),(.203,1.441,2.407),WOOD,.051)
            box((x,-.747,1.727),(.28,.071,.322),GILT,.038)
        cord([(-.441,0,2.42),(-.361,0,2.827),(.361,0,2.827),(.441,0,2.42)],.162,WOOD)
        cord([(.312,-.063,2.734),(.586,-.6,2.528),(.474,-.857,2.186)],.032,SAND)
        box((.313,-.854,1.863),(.453,.075,.769),PAPER,.051,(0,.293,0))
        wheel(.389,-.909,2.113,.051,WOOD)
    return 31,1.846
