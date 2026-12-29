"""Tabletop vignettes and walks from the Kansai travel journal.

Coordinates are shared with letters.py; an open counter is z=0. Each large
prop is a separate, editable Blender object. No text, decals or images.
"""
from math import cos, sin, pi

import kit as k
import letters as L
import land
import town
import rail
import haru
import mementos as keeps
from kit import ball, beam, box, cylinder, frustum, local, piece, stroke, u
from letters import BLUE, INK, PAPER, RED, WOOD

MILK, SAGE, JADE, GOLD = 'fff9e4', '8ba947', '247d73', 'ffbf45'
MINT, PEACH, NAVY, PINK = 'b7e3cc', 'ee8151', '234660', 'e97888'
HONEY, BARK, TEAL, SKY = 'd09457', '533337', '478d9e', '95d6e5'
FRONT = (pi / 2, 0, 0)


def loop(p, radius, width, c, flat=False, sy=1, steps=32):
    x, y, z = p
    arc = [(radius*cos(i*2*pi/steps), sy*radius*sin(i*2*pi/steps)) for i in range(steps+1)]
    stroke([(x+a, y+(b if flat else 0), z+(0 if flat else b)) for a, b in arc],
           width, c, rounded=True)


def floor(tone='dca76a', shade='bd7b4e', back=3, width=.73):
    with piece('Jointed wooden work surface'):
        box((0, back-6, -.18), (16, 12, .3), BARK)
        for j in range(17):
            y = back - width*(j+.5)
            box((0, y, -.075), (15, width-.014, .15), tone, .014)
            for _ in range(5):
                ball((u(-5, 5),y+u(-.3,.3),.001),(u(.18,.94),.01,.003),shade,8)
        box((0, back-.08, -.48), (16, .16, .95), shade)


def frame(y=2.9, gap=2.7, c=WOOD, horizontal=1.4):
    with piece('Latticed sliding windows', (0,y,0)):
        for side in (-1, 1):
            x = gap * side
            box((x,0,2),(.15,.31,6),c,.025)
            box((x+side*1.7,.15,2),(3.4,.06,6),PAPER)
            for j in range(1,9):
                box((x+side*j*.36,0,2),(.066,.13,6),c,.008)
            for j in range(7):
                box((x+side*1.7,-.02,.06+j*horizontal),(3.4,.14,.062),c)
        box((0,-.1,.08),(12,.51,.15),c,.025)


def flower(p, s=.17, color=MILK, up=False):
    with local(p, 0 if up else FRONT, s):
        for j in range(5):
            t=j*2*pi/5
            ball((.57*cos(t),.57*sin(t),0),(.5,.43,.18),color,10)
        ball((0,0,.14),(.36,.36,.16),GOLD)


def plant(x,y,s=1, c=RED, petals=MILK):
    with piece('Ceramic pot and bright leaves',(x,y,0),0,s):
        cylinder((0,0,.32),.29,.63,c,.022,20,.45)
        cylinder((0,0,.6),.47,.14,c,.02,20)
        cylinder((0,0,.68),.4,.03,BARK)
        for j in range(8):
            a=j*pi*.25
            with local((0,0,.67),a):
                ball((.29,0,.29),(.52,.16,.105),[SAGE,JADE,'7fbe59'][j%3],12,rot=(0,-u(.34,1.2),0))
        for j in range(4):
            p = (cos(j*1.8)*.34, sin(j*1.8)*.26,1.46+sin(j*2.5)*.24)
            beam((0,0,.76),p,.033,JADE,round=True)
            flower(p,.19,petals)


def shade(x,y,w,d,c='a45f42',z=.009):
    ball((x+.08,y+.025,z),(w,d,.014),c,24)


def cup(x,y,c=JADE,s=1,handle=False,z=0):
    with piece('Cup of tea',(x,y,z),0,s):
        cylinder((0,0,.06),.66,.12,BARK,.04,32,.76)
        cylinder((0,0,.14),.69,.06,RED,.02,32)
        cylinder((0,0,.23),.31,.16,c,.024,32)
        cylinder((0,0,.61),.32,.69,c,.04,32,.49)
        cylinder((0,0,.96),.49,.08,PAPER,.015,32)
        cylinder((0,0,1.01),.425,.02,'8c9937' if not handle else BARK,n=32)
        for j in range(9):
            a=j*2*pi/9
            ball((.414*sin(a),-.414*cos(a),.68),(.06,.06,.118),MILK,10)
        if handle:
            loop((.53,0,.62),.25,.12,c)


def pencil(p, angle, color=RED, s=1):
    with piece('Sharpened pencil', p,angle,s):
        r=(0,pi/2,0)
        cylinder((0,0,0),.115,2.35,color,n=6,rot=r)
        cylinder((1.14,0,0),.119,.2,GOLD,n=12,rot=r)
        cylinder((1.34,0,0),.111,.24,PINK,.025,n=12,rot=r)
        cylinder((-1.36,0,0),.019,.38,PAPER,n=6,r2=.115,rot=r)
        cylinder((-1.54,0,0),.005,.13,color,n=8,r2=.045,rot=r)


def book(p, turn, c, s=1):
    with piece('Clothbound book',p,turn,s):
        box((0,0,.205),(2.18,2.8,.365),PAPER,.05)
        for z in [.048,.42]:
            box((0,0,z),(2.31,2.93,.095),c,.039)
        box((-1.081,0,.245),(.19,2.92,.45),c,.065)
        box((-.9,0,.47),(.095,2.83,.023),NAVY,.008)
        for y in [-.94,.94]:
            box((-.99,y,.486),(.28,.105,.015),GOLD)
        box((.4,-1.44,.17),(.18,.55,.053),RED)


def invitation():
    with local((0,0,-.18)):
        L.setting('garden')
    floor()
    frame(gap=1.85)
    plant(-3.34,1.65,1.3,JADE,'ffb456')
    with piece('Invitation, flap and wax seal',(-1.1,-.38,0),.16):
        shade(0,0,2.23,1.36)
        box((0,0,.068),(4.04,2.68,.115),MILK,.055)
        stroke([(-1.99,1.29,.138),(0,-.4,.14),(1.99,1.29,.138)],.044,'c78356')
        for side in (-1,1):
            beam((side*1.99,-1.29,.134),(side*.59,.11,.134),.035,'d69964')
        for i in range(14):
            box((-1.79+i*.28,-1.27,.137),(.157,.087,.025),[RED,TEAL][i%2],rot=.28)
        keeps.seal(0,-.29,.16,.39)
        with local((0,1.15,.039),-.23):
            box((0,0,.04),(3.47,1.99,.052),'ffde9c',.012)
            for x in [-1.4,1.3]:
                flower((x,.74,.14),.19,RED,True)
    with local((1.98,.66,1.53),(.07,0,-.62),1.41):
        haru.head()
    with piece('Paws above the desktop'):
        ball((2.06,.67,.47),(.94,.68,.67),'f09138')
        ball((2.07,.24,.45),(.62,.33,.53),MILK)
        ball((2.04,.52,.85),(.97,.677,.21),RED)
        cylinder((1.98,-.156,.724),.128,.073,GOLD,n=16,rot=FRONT)
        for x in [1.48,2.82]:
            ball((x,-.14,.31),(.38,.55,.31),'f09138')
            ball((x,-.43,.24),(.36,.42,.24),MILK)
            for h in [-.1,.1]:
                ball((x+h,-.815,.23),(.023,.025,.086),'bc8352')
    pencil((1.72,-.84,.13),.09,RED,1.18)
    cup(-3.58,-1.57,TEAL,.86,True)
    return 29,.92


def saturday():
    with local((0,0,-.18)):
        L.setting('veranda')
    floor('c68152','9d5f45',3)
    frame(2.92,3.41,BARK,.74)
    with piece('Azalea outside the study'):
        for i in range(8):
            land.broad((-4+i*1.16,3.9,-.16),u(.85,1.52),'pink' if i%3==0 else 'jade')
    with piece('Ring bound desk calendar',(-2,1.05,.04),.06):
        beam((0,.7,.055),(0,0,2.12),(2.93,.12),WOOD)
        with local((0,0,2.14),(-.34,0,0)):
            box((0,0,-1.07),(3.06,.16,2.24),BLUE,.06)
            box((0,-.112,-1.06),(2.9,.094,2.07),MILK,.025)
            box((0,-.18,-.33),(2.9,.07,.61),RED)
            for j in range(7):
                x=(j-3)*.386
                for i in range(4):
                    box((x,-.17,-.83-i*.35),(.319,.06,.28),['ffbd90','ebd5a8','ebd5a8','ebd5a8','ebd5a8','ebd5a8','acd4cf'][j],.018)
                if j in [1,4,6]:
                    flower((x,-.23,-.83-[0,1,0,0,0,0,3][j]*.35),.147,[RED,TEAL,JADE][j%3])
                with local((x,0,.02),pi/2):
                    loop((0,0,0),.23,.046,INK)
    with piece('Quiet afternoon, old book',(.6,-1.09,.09),-.22):
        shade(0,0,2.42,1.35,z=-.08)
        box((0,0,.01),(4.3,2.85,.18),JADE,.063)
        for d in [-1,1]:
            with local((d*1.02,0,.24),(0,-d*.104,0)):
                box((0,0,0),(2,2.63,.31),'ecd5ae',.06)
                box((0,0,.18),(2.01,2.59,.06),MILK,.025)
        box((.12,-.59,.385),(.145,2.12,.035),RED)
        beam((.53,-.87,.455),(1.35,.67,.53),.038,SAGE)
        for x,y,d in [(.73,-.3,-1),(1,.09,1)]:
            ball((x+d*.15,y,.515),(.12,.31,.043),SAGE,rot=d*-.71)
        flower((1.34,.7,.55),.36,PINK,True)
    cup(2.83,.54,TEAL,1.12,True)
    pencil((-2.62,-1.64,.13),.9,GOLD,.93)
    return 36,.53


def deer(p, scale, yaw, antlers):
    fur='c97a40'
    with piece('Nara deer',p,yaw,scale):
        shade(-.15,0,1.45,.51,'92a34a')
        ball((0,0,1.09),(1.15,.44,.65),fur,20)
        ball((.1,-.02,.89),(.88,.42,.38),'f5d6a0')
        for i in range(2):
            for j in range(5-i):
                x=-.66+j*.302+i*.12
                ball((x,-.424+i*.064+.084*x*x,1.23+i*.197),.058,MILK)
        for side in [-1,1]:
            for j in [-1,1]:
                x=side*.69
                y=j*.24
                tip=(x+.11*j*side,y,.146)
                beam((x,y,.99),tip,.177,fur,.022,True)
                cylinder(tip,.102,.25,BARK,.027,n=10)
        ball((-1.09,0,1.31),(.29,.192,.16),PAPER,rot=(0,.68,0))
        beam((.64,0,1.18),(1,-.1,2.08),.63,fur,.09,True)
        with local((1,-.22,2.03),.53):
            ball((0,0,0),(.612,.53,.534),fur,24)
            ball((0,-.392,-.146),(.427,.34,.31),PAPER,24)
            ball((0,-.697,-.068),(.164,.094,.1),INK)
            for d in [-1,1]:
                ball((d*.284,-.474,.07),(.075,.069,.106),INK,20)
                ball((d*.277,-.535,.102),.023,MILK)
                r=(0,d*.72,0)
                ball((d*.539,0,.399),(.18,.128,.392),fur,rot=r)
                ball((d*.555,-.079,.418),(.12,.083,.29),'f9ba95',rot=r)
                if antlers:
                    stroke([(d*.22,0,.394),(d*.335,0,.85),(d*.589,.1,1.094)],.095,WOOD,.012,True)
                    beam((d*.355,0,.793),(d*.225,0,1.127),.088,WOOD,.015,True)
                    for x,z in [(.589,1.1),(.225,1.123)]:
                        ball((x*d,.1 if x>.4 else 0,z),.063,WOOD)


def nara():
    L.setting('deer')
    town.pagoda((-1.81,3.2,.01),.37,16)
    with piece('Deer park, old stone path'):
        box((0,1,.018),(14,13,.06),'b5c960')
        for j in range(11):
            y=3-j*.78
            ball((-1.04-y*.16,y,.053),(1.23,.42,.03),'e4c580')
        for x,y,s,c in [(-3.85,1.74,2.26,'red'),(3.88,1.57,2.58,'gold'),(1.7,3.18,1.57,'green')]:
            land.broad((x,y,0),s,c,True)
        for j in range(32):
            x=u(-4.6,4.6)
            if abs(x)>1.7:
                y=u(-3.2,1.5)
                land.tuft((x,y,.09),u(.6,1.7))
                flower((x,y-.23,.28),.098,k.pick([GOLD,MILK,PEACH]))
    deer((-.44,-1.4,.06),1.16,-.14,True)
    deer((-3.3,.04,.06),.65,-.2,False)
    return 15,1.55


def tickets():
    L.setting('platform')
    with piece('Station canopy and walls'):
        for x in [-4,-2,1,3,4.7]:
            box((x,3,2),(.235,.31,4.5),TEAL,.02)
        for x in range(-6,7):
            box((x,2.96,1.08),(.955,.21,2.14),MINT)
        box((0,2.92,3.42),(15,.4,.22),PAPER)
        box((0,2.81,3.23),(15,.22,.14),RED)
        box((0,-.33,.051),(16,1.16,.071),GOLD)
        for i in range(3):
            box((0,-.72+i*.35,.109),(16,.064,.046),PAPER)
    with piece('Ticket dispenser',(-.92,-.66,.08),-.13):
        shade(0,0,1.89,1.01,z=.014)
        box((0,0,1.95),(3.29,1.51,3.92),NAVY,.16)
        box((0,-.77,2.15),(3.06,.13,3.16),MINT,.081)
        box((0,-.87,3.45),(3.04,.092,.46),TEAL,.04)
        box((-.42,-.91,2.49),(1.91,.16,1.22),INK,.11)
        box((-.42,-1,2.49),(1.68,.05,1.01),'7ecdd1',.037)
        path=[(-1.12,-1.048,2.32),(-.74,-1.048,2.32),(-.39,-1.048,2.68),(.14,-1.048,2.68)]
        stroke(path,.075,MILK)
        for p in path:
            cylinder(p,.089,.049,RED,n=16,rot=FRONT)
        for i in range(3):
            cylinder((1,-.923,2.86-.37*i),.139,.139,[BLUE,WOOD,JADE][i],.024,20,rot=FRONT)
        box((0,-1.03,1.7),(3.14,.56,.226),TEAL,.049)
        for x in [-.65,.8]:
            box((x,-.917,1.126),(1.19,.22,.589),BLUE,.05)
            box((x,-1.043,1.18),(.89,.025,.164),INK)
        with local((-.65,-1.044,1.19),(-.47,0,0)):
            box((0,-.39,0),(.73,.81,.06),MILK,.015)
            box((0,-.61,.037),(.73,.083,.026),PEACH)
    with local((2.09,-1.94,1.48),(.09,-.11,-1.1),1.03):
        haru.head()
        haru.body()
    plant(-3.77,-1.88,1.04,RED)
    return 15,1.68


def loaf(p, s, tilt, brown='dc8240'):
    with local(p,tilt,s):
        ball((0,0,0),(.53,.53,1.24),brown,24)
        for j in range(-2,3):
            ball((0,-.504+.088*j*j/2,j*.38),(.386-.037*abs(j),.075,.083),PAPER,14,rot=(0,-.32,0))


def bakery():
    with local((0,0,-.18)):
        L.setting('bread')
    L.shop(-3.48,1.7,1.61,20,BLUE,PAPER,2)
    L.shop(2.85,2.26,1.45,-24,JADE,PAPER,2)
    with piece('Canvas striped awning'):
        for side in [-1,1]:
            cylinder((side*3.77,-.26,2),.071,4.24,WOOD)
        for j in range(15):
            x=(j-7)*.676
            c=RED if j%2==0 else 'ffdea2'
            box((x,.1,3.99),(.677,2.63,.2),c,rot=(.3,0,0))
            box((x,-1.15,3.61),(.672,.14,.33),c,.037)
            ball((x,-1.15,3.47),(.335,.076,.21),c)
    floor('c17e4f',WOOD,.12)
    with piece('Baguettes in wicker basket',(-1.48,-1.06,.12)):
        for x,z,a,s in [(-.77,1.75,-.42,1.08),(0,2.02,-.03,1.05),(.76,1.61,.38,.95)]:
            loaf((x,0,z),s,(-.15,a,0))
        cylinder((0,0,.52),1.02,1.02,HONEY,.07,26,1.41)
        for j in range(6):
            cylinder((0,0,.13+.165*j),1.09+.062*j,.097,['eab564',WOOD][j%2],.026,26)
        for i in range(22):
            t=2*pi*i/22
            beam((1.024*cos(t),1.024*sin(t),.04),(1.405*cos(t),1.405*sin(t),1.11),.048,HONEY,round=True)
    with piece('Morning buns and change',(2.12,-1.74,.1),-.15):
        box((0,0,.06),(2.68,1.74,.21),BARK,.057)
        box((0,0,.18),(2.48,1.58,.08),PAPER,.021)
        for x in [-.61,.61]:
            for y in [-.4,.4]:
                ball((x,y,.48),(.58,.43,.415),'df8737',20)
                for j in range(6):
                    ball((x+u(-.22,.22),y+u(-.19,.19),.874),(.045,.02,.021),PAPER)
        for x,y in [(-.28,-1.26),(.11,-1.62),(.37,-1.22)]:
            cylinder((x,y,.025),.217,.082,GOLD,.02,24)
            cylinder((x,y,.073),.064,.012,WOOD)
    with piece('Kraft bag',(.91,-.33,.1),.19):
        box((0,0,.95),(1.21,.64,1.9),'efb46c',.038)
        for y in [-.28,.28]:
            loop((0,y,1.97),.303,.054,WOOD)
        cylinder((0,-.332,1.26),.357,.046,RED,n=20,rot=FRONT)
        ball((0,-.361,1.26),(.251,.035,.165),PAPER)
    plant(3.62,-.51,1.06,TEAL)
    return 18,1.32


def doll():
    with local((0,0,-.18)):
        L.setting('paper')
    floor('b87553',WOOD)
    frame(2,1.33,BARK,.54)
    with local((.01,.31,2.04),(pi/2-.13,0,-.11),.94):
        keeps.nara()
    with piece('Paper doll display stand'):
        box((0,.26,.129),(2.74,.92,.24),BARK,.08)
        cylinder((0,.48,.83),.087,1.67,HONEY)
    with piece('Coloured paper and scissors',(-2.42,-1.2,.1),.3):
        for j,c in enumerate([BLUE,PEACH,GOLD,MINT]):
            box((0,0,j*.056),(2.16,2.18,.056),c,.022,rot=.081*j)
        for d in [-1,1]:
            loop((d*.252,-.515,.366),.231,.112,RED,True,1.34)
            beam((d*.19,-.314,.371),(-d*.18,.928,.371),.111,BLUE)
        cylinder((0,.277,.44),.098,.106,GOLD)
    pencil((1.77,-1.34,.17),-.48,TEAL)
    plant(3.38,.06,1.2,JADE,PINK)
    return 20,1.72


def tiles(c1='b7ded4',c2='9fcfc2',y=3):
    with piece('Glazed tiles'):
        box((0,y+.1,2),(13,.21,8),PAPER)
        for i in range(17):
            for j in range(7):
                box(((i-8)*.68,y,.33+j*.68),(.66,.072,.66),[c1,c2][(i+j)%2],.021)
        box((0,y-.16,.115),(14,.29,.24),BLUE,.024)


def omelette():
    tiles()
    floor('cfa168',HONEY)
    with piece('Grandmother’s square pan and condiment tray'):
        box((-1.85,1.58,.14),(3.1,1.9,.28),BARK,.12)
        box((-1.85,1.58,.3),(2.93,1.73,.22),'48435a',.055)
        box((-1.85,1.58,.42),(2.68,1.45,.055),INK,.047)
        cylinder((-1.05,1.46,.47),.19,.084,'fff29e',n=24)
        beam((-.47,1.45,.23),(1.29,1.45,.59),.27,WOOD,.037)
        for x,c in [(2.17,RED),(3.47,JADE)]:
            cylinder((x,1.74,.69),.53,1.3,PAPER,.088,24)
            cylinder((x,1.74,1.32),.58,.15,c,.031,24)
            ball((x,1.74,1.49),.137,c)
            flower((x,1.23,.74),.269,c)
        box((-1.15,2.74,1.98),(6,.16,.119),WOOD,.02)
        for x,c in [(-3.22,RED),(-2.17,BLUE),(-.99,WOOD)]:
            beam((x,2.59,1.93),(x,2.55,1.12),.115,c,.026,True)
            ball((x,2.525,.978),(.28,.154,.39),c)
    with piece('Porcelain plate and slices of tamagoyaki',(-.39,-.82,.116),-.135):
        box((0,0,.025),(5.27,2.95,.29),NAVY,.14)
        box((0,0,.183),(5.14,2.8,.115),MILK,.049)
        for d in [-1,1]:
            box((0,d*1.306,.251),(4.9,.042,.013),TEAL)
        for j in range(3):
            with local((-1.66+j*1.19,.25-j*.151,.78),.28):
                box((0,0,0),(1.087,1.46,1.04),'ee942b',.22)
                box((0,-.711,0),(1,.104,.88),'ffdf6a',.117)
                path=[]
                for i in range(39):
                    a=i*.282
                    r=.307-i*.0068
                    path.append((1.22*r*cos(a),-.774,r*sin(a)))
                stroke(path,.052,'d67d27',rounded=True)
                for i in range(5):
                    ball((u(-.36,.36),u(-.53,.58),.52),(.064,.124,.014),'ffc64c')
        for j in range(6):
            a=j*1.02
            ball((1.63+cos(a)*.4,.14+sin(a)*.46,.367),(.52,.19,.124),[JADE,SAGE][j%2],rot=a)
        for x,y in [(1.677,.421),(2,-.23)]:
            ball((x,y,.722),.359,RED,20)
            flower((x,y,1.06),.157,JADE,True)
            ball((x-.19,y-.26,.869),.053,PAPER)
    with piece('Pair of cooking chopsticks'):
        box((2.11,-2.94,.114),(.465,.99,.215),MINT,.066)
        for j in range(2):
            a=(-1.35,-2.57-.193*j,.18)
            b=(3.69,-2.91-.29*j,.38)
            beam(a,b,.088,WOOD,round=True)
            beam((2.5,-2.84-.261*j,.33),b,.107,RED,round=True)
    return 36,.47


def rain_sign():
    L.setting('rainy afternoon',water=True,night=True)
    L.shop(2.68,1.49,2.38,-5,'74464e',PAPER,1)
    town.boat((-3.91,-1.64,0),-17,.74)
    with piece('Rain along the embankment'):
        box((1.56,-2,-.1),(6.62,4.3,.35),BLUE,.025)
        for i in range(8):
            box((1.56,-.27-i*.51,.11),(6.61,.491,.085),'7e9fa7',.012)
        for j in range(6):
            y=-j*.72
            cylinder((-1.56,y,.606),.063,1.08,INK,n=12)
            cylinder((-1.56,y,1.17),.092,.089,GOLD)
        beam((-1.56,-3.64,1.12),(-1.56,.1,1.12),.116,INK)
        for j in range(38):
            x=u(-5,5);z=u(.64,5.87)
            beam((x,.1,z),(x+.19,.1,z-.36),.022,'b5d6e7')
        for j in range(12):
            x,y=u(-4.48,-1.98),u(-3,-.38)
            loop((x,y,.018),u(.073,.212),.019,MINT,True,steps=14)
    with piece('Wobbling cafe chalkboard',(-.92,-1.86,.14),(0,.196,-.164)):
        for d in [-1,1]:
            for x in [0,1.97]:
                beam((x,d*.562,0),(x,0,2.62),.165,HONEY,.028)
        with local((.98,-.251,1.536),(-.22,0,0)):
            box((0,0,0),(2,.135,1.92),BARK,.044)
            box((0,-.078,0),(1.879,.076,1.789),'245557',.027)
            box((0,-.151,0),(.926,.077,.548),PAPER,.036)
            ball((0,-.164,-.274),(.46,.053,.168),PAPER)
            loop((.477,-.153,.055),.171,.089,PAPER)
            for x in [-.177,.133]:
                stroke([(x+.037*sin(i),-.16,.382+i*.055) for i in range(7)],.048,PAPER)
            ball((0,-.146,-.53),(.668,.075,.045),PAPER)
    with piece('Brass umbrella stand',(2.57,-1.44,.16)):
        cylinder((0,0,.106),.58,.21,INK,.034,n=24)
        cylinder((0,0,.309),.432,.33,TEAL,.026,n=24,r2=.49)
        cylinder((0,0,.488),.507,.081,GOLD,.022,n=24)
    with piece('Closed vermilion umbrella',(2.66,-1.44,.16),(0,-.29,0)):
        cylinder((0,0,1.49),.06,2.98,INK)
        for j in range(8):
            a=j*pi/4
            cylinder((.175*cos(a),.175*sin(a),1.42),.236,2.15,[RED,'ed694a'][j%2],.025,9,.139)
        cylinder((0,0,1.5),.401,.15,PAPER,n=20)
        arc=[(.263+.263*cos(pi-j*.157),0,2.933+.263*sin(pi-j*.157)) for j in range(21)]
        stroke(arc+[(.526,0,2.62)],.128,GOLD,rounded=True)
    return 15,1.42


def duck(x,y,s,adult=False):
    with piece('Mallard' if adult else 'Duckling',(x,y,0),-.33,s):
        water='cef1dc'
        for r in [1.09,1.31]:
            loop((0,0,.024),r,.027,water,True,.554)
        ball((0,0,.3),(.825,.462,.394),PAPER if adult else 'ffde57',18)
        ball((-.216,-.338,.344),(.59,.171,.267),HONEY if adult else GOLD,rot=(0,.21,0))
        ball((-.693,0,.484),(.41,.282,.16),BLUE if adult else GOLD,rot=(0,.531,0))
        cylinder((.418,0,.58),.316,.31,MILK,n=20)
        ball((.474,0,.88),.433,JADE if adult else GOLD,22)
        ball((.838,-.095,.794),(.322,.249,.116),'fb862b')
        ball((.533,-.41,.946),.082,INK)
        ball((.55,-.486,.982),.022,MILK)


def ducks():
    L.setting('park',water=True)
    town.bridge(k.V((0,1.02,.2)),0,1.2)
    with piece('Riverbank, flowers and footpath'):
        for i in [-1,1]:
            land.broad((3.99*i,.182,0),1.89,'pink',True)
            land.broad((1.85*i,3.04,0),1.2,'green')
            land.mound((i*4.53,-.766,0),1.43,1.68,.591,'7caf60')
            for j in range(9):
                x=i*u(3.48,4.52)
                y=u(-1.59,-.266)
                flower((x,y,.41),.164,k.pick([MILK,GOLD,PINK]))
    duck(1.25,-2.132,1.286,True)
    duck(-.914,-1.68,.69)
    duck(-2.56,-2.45,.64)
    return 17,1.076


def shelves(c='f4d5a3',y=3.1):
    with piece('Back wall of a small family shop',(0,y,0)):
        box((0,.361,2.43),(15,.1,7),c)
        for j in range(3):
            z=j*1.55+.107
            box((0,-.229,z),(14,.97,.19),WOOD,.032)
            for i in range(21):
                h=u(.66,1.32)
                x=(i-10)*.503
                d=k.pick([TEAL,PAPER,JADE,HONEY,PEACH,'ca7666',NAVY])
                box((x,-.181,z+h/2+.09),(.448,.718,h),d,.048)
                box((x,-.55,z+h*.72),(.406,.022,.067),PAPER)
                if j%2:
                    box((x,-.55,z+h*.59),(.406,.022,.037),PAPER)
        for x in [-3.49,-.124,2.84]:
            box((x,-.24,2),(.137,.986,6),BARK)


def snapshot():
    floor('bc7756',WOOD,3.4)
    shelves()
    with piece('Portrait in a wooden frame',(1.76,.4,1.79),(-.126,0,-.115)):
        box((0,0,0),(3.71,.268,3.56),BARK,.12)
        box((0,-.139,0),(3.55,.157,3.42),PAPER,.041)
        box((0,-.229,.116),(3.13,.07,2.78),SKY)
        cylinder((.83,-.308,1.03),.267,.04,GOLD,n=32,rot=FRONT)
        for x,z,s,shirt,hair in [(-.803,.337,1,BLUE,INK),(.063,.07,1,RED,BARK),(.861,-.137,.823,JADE,INK)]:
            with local((x,-.41-x*.06,z),0,s):
                box((0,0,-1.041),(1.015,.107,1.328),shirt,.048)
                ball((0,0,-.664),(.578,.104,.331),shirt)
                ball((0,-.13,-.418),(.28,.054,.168),PAPER)
                ball((0,-.216,-.348),(.207,.054,.168),'ffcb9c')
                for dz in [.731,.969]:
                    ball((0,-.131,-dz),.041,GOLD)
                ball((0,0,.013),.461,hair)
                ball((0,-.136,-.075),(.411,.391,.391),'ffcb9c')
                ball((-.026,-.36,.202),(.356,.138,.128),hair,rot=(0,-.19,0))
                for d in [-1,1]:
                    ball((d*.145,-.513,-.034),.038,INK)
                stroke([(-.09,-.52,-.168),(0,-.523,-.211),(.09,-.52,-.168)],.023,BARK)
        box((0,-.639,-1.456),(3.54,.65,.469),PAPER,.056)
        box((0,-.639,-1.711),(3.695,.68,.101),BARK,.042)
    with piece('Compact camera and woven strap',(-1.37,-1.399,.839),.133):
        box((0,0,0),(3.32,1.05,1.67),INK,.193)
        for z in [-.701,.627]:
            box((0,0,z),(3.38,1.064,.331),'adbfc1',.11)
        box((.17,.01,.911),(1.15,.92,.42),NAVY,.098)
        box((.17,-.476,.915),(.76,.081,.251),MILK,.036)
        cylinder((-1.047,0,.939),.271,.19,RED,.027,n=20)
        for y,r,c in [(-.61,.92,BARK),(-.77,.822,'9cb8bb'),(-.952,.744,INK),(-1.04,.583,TEAL),(-1.098,.47,NAVY)]:
            cylinder((.242,y,0),r,.188,c,.036,40,rot=FRONT)
        ball((.04,-1.231,.219),(.153,.036,.088),PAPER)
        ball((.46,-1.219,-.172),.068,MINT)
        stroke(k.loop([(-1.38,0,.25),(-2.31,-.35,-.63),(-2,-1.19,-.71),(-1.128,-.67,-.67)],7,False),.153,RED,rounded=True)
    plant(-3.649,.94,1.29,TEAL,PEACH)
    return 19,1.447


def kettle():
    with local((0,0,-.23)):
        L.setting('lounge')
    floor('d6ab6e',HONEY,3.2)
    frame(2.93,2.55,WOOD,.784)
    with piece('Autumn garden'):
        for j in range(5):
            land.broad((-2.46+j*1.343,4,0),u(.99,1.54),'gold' if j%2 else 'red',True)
    with piece('Tea service on lacquer',(0,-.34,.052),-.06):
        box((0,0,.062),(7.81,3.43,.184),BARK,.19)
        box((0,0,.176),(7.63,3.32,.138),RED,.13)
        box((0,0,.244),(7.46,3.16,.08),BARK,.035)
    with piece('Cobalt teapot',(-1.06,-.22,.28),-.08):
        cylinder((0,0,.114),.87,.244,NAVY,.046,36)
        ball((0,0,.926),(1.24,1.164,.93),TEAL,36)
        cylinder((0,0,1.728),.804,.126,PAPER,.033,36)
        ball((0,0,1.828),(.789,.789,.188),TEAL,22)
        ball((0,0,2.081),(.205,.204,.156),GOLD)
        for x in [-1,1]:
            ball((x,0,1.469),.147,NAVY)
        path=[(1.033*cos(t*.09817),0,1.45+1.42*sin(t*.09817)) for t in range(33)]
        stroke(path,.137,WOOD,rounded=True)
        stroke(path[8:25],.16,HONEY,rounded=True)
        for j in range(-3,4):
            a=j*.438
            flower((1.197*sin(a),-1.123*cos(a),.976),.144,MINT)
        with local((-.962,0,.671),(0,-.946,0)):
            cylinder((0,0,.742),.389,1.54,TEAL,.036,24,.188)
            cylinder((0,0,1.516),.23,.145,PAPER,.021,20)
            cylinder((0,0,1.596),.149,.03,INK,n=20)
    cup(1.5,-1,TEAL,.924,z=.283)
    cup(2.65,.057,TEAL,.875,z=.283)
    plant(-3.87,1.793,1.24,RED,PINK)
    return 25,1.27


def platform():
    L.setting('station')
    rail.express((-1.486,2,.39),-2,1.41,3,14)
    with piece('Arrival platform'):
        box((0,-2,.145),(16,5.61,.36),'abbbb6')
        box((0,.459,.338),(16,.302,.058),GOLD)
        for x in [-3.6,3.82]:
            box((x,.22,2.285),(.288,.288,4.3),BLUE,.032)
            beam((x,.25,3.13),(x*.62,.25,4.091),.169,BLUE)
        box((0,.25,4.096),(12,.876,.264),NAVY,.047)
        for j in range(10):
            box((j-5,-2,.332),(.022,5,.014),'6d8a8d')
    with piece('Rolling case and leather handles',(-1.396,-1.477,.36),.189):
        shade(0,0,1.2,.564,'8e9387')
        for d in [-1,1]:
            ball((d*.74,0,.135),.162,INK)
            cylinder((d*.455,.19,2.73),.068,1.566,INK)
            box((0,.184,3.473),(1.14,.218,.174),WOOD,.067)
        box((0,0,1.321),(2.148,1.163,2.216),PEACH,.219)
        for x in [-.657,.657]:
            box((x,0,1.344),(.167,1.184,2.25),WOOD,.067)
            box((x,-.606,1.661),(.27,.097,.274),GOLD,.04)
        box((.109,-.594,1.069),(.789,.087,.606),MILK,.027,rot=(0,.241,0))
        flower((.12,-.652,1.084),.237,TEAL)
    with piece('Arrival paddle',(1.369,-.144,.346),-.246):
        cylinder((0,0,.104),.521,.16,INK,.041,n=28)
        cylinder((0,0,1.229),.097,2.435,HONEY)
        box((0,0,2.121),(2.77,.184,1.386),INK,.085)
        box((0,-.097,2.121),(2.637,.098,1.261),MILK,.047)
        with local((0,-.152,2.114),FRONT,.916):
            keeps.seal(0,0,0,.539)
    return 14,1.8


def notebooks():
    floor('daa270',WOOD,3.2)
    shelves()
    with piece('Old volumes on the counter'):
        for i,c in enumerate([NAVY,RED,SAGE]):
            box((2.12,1.16,.259+.47*i),(3.74,1.65,.443),c,.049)
            box((2.14,.33,.259+.47*i),(3.39,.072,.316),PAPER)
    book((-1.84,-.36,.09),.15,'286ca3',1.29)
    book((1.15,-.93,.078),-.115,'2e628a',1.18)
    with piece('Small cat drawn in cream ink',(-1.69,-.224,.73),.16):
        ball((0,0,.04),(.731,.61,.046),PAPER,26)
        for d in [-1,1]:
            keeps.cut([(d*.27,.34),(d*.61,.887),(d*.68,.099)],.006,PAPER,.052)
            ball((d*.277,.026,.084),(.062,.095,.027),NAVY)
            for i in range(2):
                beam((d*.43,-.136-.11*i,.088),(d*.849,-.089-.19*i,.088),.037,NAVY)
        ball((0,-.132,.081),(.084,.054,.03),RED)
    with piece('Unclaimed postcard by the books',(-.74,1.12,.98),(-.48,0,.09)):
        box((0,0,0),(2.86,.077,1.92),MILK,.028)
        box((0,-.055,-.02),(2.569,.045,1.609),SKY)
        cylinder((-.785,-.114,.42),.237,.059,GOLD,n=28,rot=FRONT)
        box((0,-.093,-.501),(2.563,.066,.644),TEAL)
        with local((.324,-.144,.01),FRONT,.88):
            keeps.cut([(-.41,-.15),(-.036,.79),(-.036,-.15)],.02,MILK,.032)
            keeps.cut([(.032,-.15),(.032,.65),(.472,-.15)],.02,PAPER,.032)
            keeps.cut([(-.74,-.23),(-.45,-.48),(.43,-.48),(.697,-.23)],.03,RED)
        for x,z in [(-.75,-.48),(.82,-.57),(-.26,-.63)]:
            box((x,-.192,z),(.56,.023,.04),PAPER)
    cup(-3.65,1.21,JADE,1,True)
    pencil((3.072,-.88,.16),1.22,GOLD)
    return 39,.37


def bicycle():
    L.setting('towpath',water=True)
    for x,t in [(-4.263,14),(-2.339,-5),(3.932,-11)]:
        L.shop(x,2.187,1.01,t,BLUE,PAPER,2 if x<-3 else 1)
    with piece('Ripples on the canal'):
        box((0,-.291,.026),(13,2.747,.08),'8fd1ce')
        for j in range(18):
            ball((u(-4.39,4.39),u(-1.5,.832),.066),(u(.224,.67),.027,.012),MINT)
        for x in [1.83,.648,-.693]:
            land.broad((x,2.56,.14),u(.632,1.126),'jade')
    with piece('Stone towpath'):
        box((0,-3.9,.047),(14,4.27,.303),'d6bb95')
        box((0,-1.936,.214),(14,.34,.098),PAPER)
        for i in range(3):
            x=(i-1)*3.946
            cylinder((x,-1.923,.73),.056,1.046,BLUE)
            ball((x,-1.923,1.26),.092,BLUE)
        box((0,-1.923,1.136),(14,.098,.105),BLUE,.028)
        for j in range(12):
            ball((u(-4.4,4.4),u(-4.68,-2.22),.218),(.156,.064,.017),HONEY,8,False,rot=u(-1,1))
    with piece('Bicycle with a step-through frame',(-.188,-2.816,.225),.029,1.114):
        back=(-1.712,0,1.145)
        front=(1.783,0,1.145)
        seat=(-.68,0,2.467)
        crank=(-.252,0,.986)
        head=(1.172,0,2.32)
        shade(0,0,2.939,.321,'bfa480')
        for hub in [back,front]:
            x,y,z=hub
            loop(hub,1.077,.143,INK,steps=48)
            loop(hub,.96,.056,'ede1b7',steps=40)
            for j in range(9):
                a=pi*j/9
                beam((x+.973*cos(a),y,z+.973*sin(a)),(x-.973*cos(a),y,z-.973*sin(a)),.023,BLUE)
            cylinder(hub,.148,.276,BLUE,.018,20,rot=FRONT)
            cylinder((x,-.152,z),.079,.065,MILK,n=20,rot=FRONT)
        for path in [[back,seat,crank,back],[crank,head,front],[(-.516,0,2.122),head]]:
            stroke(path,.166,RED,rounded=True)
        stroke([head,(1.091,0,2.976),(1.338,-.036,3.038)],.102,BLUE,rounded=True)
        stroke([(1.418,.421,3.07),(1.415,-.421,3.07),(.967,-.61,3.07)],.132,INK,rounded=True)
        beam((-.676,0,2.366),(-.779,0,2.714),.113,BLUE,round=True)
        ball((-.767,0,2.773),(.538,.242,.114),WOOD,18)
        loop((-.253,-.199,.985),.327,.082,INK,steps=22)
        stroke([(-1.71,-.199,1.216),(-.25,-.2,1.304)],.072,INK,rounded=True)
        stroke([(-1.71,-.199,1.035),(-.25,-.2,.661)],.072,INK,rounded=True)
        beam((-.007,-.228,.589),(-.493,-.228,1.38),.08,INK,round=True)
        for x,z in [(-.007,.586),(-.493,1.38)]:
            box((x,-.234,z),(.326,.211,.115),INK,.029)
        # A fruit basket and a loose scarf trailing from the rack.
        frustum((1.978,0,2.317),(.783,.63),(1.13,.805),.656,HONEY,.044)
        for i in range(4):
            box((1.978,0,2.452+.173*i),(.974+.076*i,.73+.049*i,.06),'ffe1a0',.012)
        for x,c in [(1.66,RED),(2.18,GOLD)]:
            ball((x,0,3.034),.24,c)
            ball((x+.106,0,3.239),(.156,.057,.057),SAGE,rot=(0,-.347,0))
        box((-1.944,0,2.39),(1.491,.464,.082),BLUE)
        beam(back,(-2.317,0,2.379),.064,BLUE)
        for i in range(2):
            path=[(-2.17-.198*j,0,2.445+i*.094+.098*j+.138*sin(j*.931+i*.52)) for j in range(8)]
            stroke(path,.115,'ee6341')
    return 20,1.096


def bowl():
    tiles('e3bb8c','ebc99c',2.887)
    floor('ebbc78','c98c5e',2.58)
    with piece('Glazed pieces drying on a shelf'):
        box((0,2.18,.542),(13,1.159,.171),BARK,.037)
        for i,c in enumerate([TEAL,SAGE,RED,JADE,TEAL,PAPER,RED,BLUE]):
            x=(i-3.5)*1.239
            h=.82+.24*sin(3*i)
            cylinder((x,2.114,.634+h/2),.332,h,c,.032,30,.567)
            cylinder((x,2.114,.634+h),.576,.136,MILK,.018,28)
            cylinder((x,2.114,.696+h),.494,.033,c,n=28)
            cylinder((x,2.114,.732+h),.454,.047,WOOD,n=28)
    with piece('Parcel waiting for the evening truck',(2.324,-.658,.007),-.278):
        box((0,0,.86),(2.201,2.156,1.713),HONEY,.058)
        box((0,0,1.668),(2.228,2.208,.264),'efbc74',.051)
        for d in [-1,1]:
            box((0,d*1.114,.909),(.079,.044,1.821),PAPER)
            box((d*1.124,0,.909),(.044,.079,1.821),PAPER)
        for j in range(2):
            box((0,0,1.824),(2.274,.083,.038),PAPER,rot=pi*j/2)
        for d in [-1,1]:
            loop((d*.259,0,1.884),.26,.056,PAPER,True,.55)
        box((.521,-1.131,.859),(.729,.052,.535),PAPER,.012,rot=(0,.187,0))
        flower((.543,-1.171,.843),.16,RED)
    with piece('Cobalt fish in a hand-thrown rice bowl',(-1.319,-1.038,.199),(.217,0,0)):
        def ring(z,r):
            return [(r*cos(pi*j/24),r*sin(pi*j/24),z) for j in range(48)]
        layers=[(0,.826),(.126,.821),(.25,1.297),(.45,1.699),(.798,1.967),(1.149,2.066),(1.39,2.092),(1.444,2.031),(1.426,1.936),(1.067,1.87),(.726,1.632),(.508,1.21),(.434,1.038)]
        k.loft([ring(z,r) for z,r in layers],MILK)
        loop((0,0,1.424),2.036,.084,NAVY,True,steps=48)
        loop((0,0,1.184),1.935,.054,TEAL,True,steps=48)
        for j in range(26):
            a=pi*j/13
            ball((1.771*cos(a),1.771*sin(a),.986),(.071,.071,.103),TEAL)
        keeps.fish(0,0,.451,1.129,'275d95')
        for i in range(3):
            loop((-.844+.094*i,.399+.185*i,.49),.06+.014*i,.033,TEAL,True,steps=14)
    return 38,.54


def build(day):
    return {
        23: invitation, 24: saturday, 25: nara, 26: tickets, 27: bakery, 28: doll,
        30: omelette, 31: rain_sign, 32: ducks, 33: snapshot, 34: kettle, 35: platform,
        37: notebooks, 38: bicycle, 39: bowl,
    }[day]()
