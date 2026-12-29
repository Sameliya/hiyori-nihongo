"""Small physical souvenirs for the Aomori, Otaru and Minakami letters."""
from math import cos, pi, sin, tau

import kit as k
from kit import ball, beam, box, cylinder, frustum, local, piece, poly, stroke
from mementos import (
    INK, EDGE, IVORY, WHITE, NAVY, BLUE, CYAN, ICE, RED, PEACH, OCHRE, GOLD,
    fish, ticket,
)

FRONT = (pi / 2, 0, 0)
GLAZE = '3274b9'
CLOTH = '932f44'
CEDAR = 'a35c37'
HONEY = 'e59a43'
MINT = '79d6cd'
BRASS = 'd68727'
SKY = '96d0e9'
OAK = '965c46'
PAPER = 'f7cea1'
IRON = '25344d'


def button(p, radius, color, depth=.05, n=24):
    cylinder(p, radius, depth, color, n=n, rot=FRONT)


def arc(p, radius, width, color, begin=0, end=tau, sy=1):
    x, y, z = p
    n = max(5, int((end-begin)*4.3))
    path = [(x+radius*cos(a), y, z+radius*sin(a)*sy)
            for i in range(n+1) for a in [begin+(end-begin)*i/n]]
    stroke(path, width, color, rounded=True)


def lamp(where, scale):
    with local(where, 0, scale):
        ball((0, 0, 0), (.31,.31,.449), RED, 16)
        for i in (-1,1):
            cylinder((0,0,i*.39),.205,.128,IRON,.023,12)
            cylinder((0,0,i*.16),.307,.055,GOLD,n=16)
        cylinder((0,0,.56), .035,.23,EDGE)


def stall(width, color, lantern_side):
    box((0,0,.839),(width,1.241,1.623),CEDAR,.068)
    box((0,-.644,.875),(width-.262,.128,1.279), '432e40',.023)
    for s in (-1,1):
        box(((width/2-.131)*s,-.643,.852),(.149,.241,1.561),HONEY,.035)
    box((0,-.242,.128),(width+.133,1.861,.257),EDGE,.057)
    box((0,-.239,.263),(width+.183,1.908,.133),OCHRE,.041)
    # Sloping tiled eaves framing the commodity in the opening.
    with local((0,-.074,1.79),(.237,0,0), (1,.847,1)):
        box((0,0,0),(width+.423,1.95,.216),color,.06)
        for j in range(8):
            x=(j-3.5)*(width+.301)/7
            beam((x,-.974,.123),(x,.945,.123),.081,color,round=True)
        box((0,-.986,-.026),(width+.42,.104,.152),IRON,.023)
        box((0,.965,.12),(width+.466,.202,.212),color,.064)
    x = (width/2+.176)*lantern_side
    beam((x,-.784,1.55),(.79*x,-.784,1.55),.077,EDGE)
    lamp((x,-.778,1.09),.686)


def drum():
    with piece('Taiko workshop • side eaves',(-.128,.288,0),-.246):
        stall(2.038, NAVY, 1)
        for j in range(5):
            box((-.718+j*.358,-.743,.94),(.121,.063,1.154),HONEY,.019)
    with piece('Rope-laced drum • drumsticks',(-.28,-.97,1.017),(-.461,0,.306)):
        for s in (-1,1):
            beam((s*.692,.174,-1.048),(-s*.487,-.026,-.36),.175,EDGE,.029)
        ball((0,0,0),(.912,.622,.912),CLOTH,22)
        button((0,0,0),.846,RED,.875)
        for side in (-1,1):
            button((0,.453*side,0),.887,CLOTH,.123)
            button((0,.55*side,0),.853,INK,.088)
        for i in range(9):
            a = i*tau/9
            beam((.87*cos(a),.464,.87*sin(a)),(.87*cos(a),-.473,.87*sin(a)),
                 .079,HONEY,round=True)
        button((0,-.616,0),.804,IVORY,.113)
        button((0,-.681,0),.642,WHITE)
        for j in range(12):
            a=j*tau/12
            button((.719*cos(a),-.682,.719*sin(a)),.052,EDGE,n=10)
        for i in range(2):
            beam((.78+.154*i,-.7,-.917),(1.09+.285*i,-.679,.41-.191*i),
                 .121,EDGE,round=True)
            ball((1.103+.285*i,-.679,.42-.191*i),.105,GOLD)


def bookstore():
    with piece('Bookseller • back shelves',(0,.31,0),.189):
        stall(2.282, 'b75138', -1)
        for i,c in enumerate([GOLD,ICE,RED,'75af80',PAPER,GLAZE]):
            h=(.836,1.028,.971,.731,.926,1.015)[i]
            x=(i-2.5)*.301
            box((x,-.805,.322+h/2),(.274,.36,h),c,.041)
            box((x,-.988,.168+h),(.261,.039,.065),IVORY)
    with piece('Open book • cloth covers and silk bookmark',(.173,-1.142,.451),(.486,0,-.157)):
        for s in (-1,1):
            with local(rot=(0,-s*.228,0)):
                box((s*.557,0,0),(1.169,1.463,.187),NAVY,.061)
                box((s*.54,0,.159),(1.016,1.313,.196),IVORY,.043)
                box((s*.532,0,.261),(.98,1.266,.072),WHITE,.022)
        box((.205,-.35,.387),(.149,1.145,.047),RED,.022)
        with local((-.529,0,.425),.179):
            for a in (-1,1):
                ball((a*.115,0,0),(.142,.255,.039),BLUE,12,rot=a*-.546)
            cylinder((0,-.081,.037),.084,.033,GOLD)


def fish_shop():
    with piece('Fishmonger • indigo curtain', (0,.331,0),-.122):
        stall(2.091,BLUE,1)
        for j in (-1,0,1):
            box((j*.595,-.842,1.264),(.55,.107,.681),NAVY,.024)
            box((j*.595,-.91,1.024),(.518,.048,.067),CYAN)
    with piece('Red bream on crushed ice',(-.071,-1.004,.669),(.491,0,.058)):
        box((0,0,0),(2.807,1.66,.326),EDGE,.084)
        box((0,0,.157),(2.872,1.674,.155),OCHRE,.062)
        box((0,0,.253),(2.634,1.431,.085),ICE,.042)
        for j in range(10):
            ball(((j%5-2)*.539,(-1)**j*.488,.289),(.21,.151,.097),WHITE,8,False)
        fish(-.014,-.067,.369,1.235,RED)


def bridge():
    with piece('Vermilion bridge • passage under the arch',(0,0,0),-.155):
        for s in (-1,1):
            box((s*1.536,0,.311),(.59,1.633,.708),NAVY,.066)
            box((s*1.536,0,.641),(.667,1.758,.171),OAK,.045)
        for j in range(13):
            x=(j-6)*.274
            z=1.357-.217*x*x
            box((x,0,z),(.288,1.574,.175),HONEY,.018,(0,.416*x,0))
        for s in (-1,1):
            for j in range(7):
                x=(j-3)*.54
                z=1.357-.217*x*x
                box((x,.743*s,z+.381),(.135,.132,.77),RED,.036)
                if abs(j-3)==3:
                    ball((x,.743*s,z+.881),.151,INK)
            points=[(j*.18,s*.746,1.357-.217*(j*.18)**2) for j in range(-10,11)]
            for off,w,c in [(-.19,.195,EDGE),(.012,.201,RED),(.702,.139,RED)]:
                stroke([(x,y,z+off) for x,y,z in points],w,c)
        for s in (-1,1):
            lamp((s*1.564,.758,1.917),.712)
        for j in (-1,0,1):
            cord = [(x*.234,j*.382-.793,.066+.083*sin(.919*x+j))
                    for x in range(-4,5)]
            stroke(cord,.121,CYAN if j else BLUE,rounded=True)


def bell():
    # Blown-glass dome and rolled lip. The same lathe profile is used in the box.
    profile = [(.873,0),(.867,.247),(.837,.59),(.755,.891),(.607,1.159),
               (.376,1.332),(.156,1.404),(.09,1.418)]
    layers = [[(r*cos(tau*j/32),r*sin(tau*j/32),z) for j in range(32)] for r,z in profile]
    k.loft(layers,CYAN,smooth=True)
    cylinder((0,0,.051),.911,.163,BLUE,.044,32)
    cylinder((0,0,.139),.892,.057,ICE,.021,32)
    cylinder((0,0,1.432),.149,.093,BRASS,.018,20)
    arc((0,0,1.647),.188,.081,EDGE)
    ball((-.441,-.648,.898),(.103,.088,.259),WHITE,16,rot=(0,.475,0))
    ball((-.58,-.663,.511),.087,WHITE,12)
    with local((.139,-.836,.623),(1.276,0,-.11),.518):
        fish(0,0,0,1.026,RED)
    for x,y,z in [(.487,-.543,.919),(.319,-.466,1.176)]:
        ball((x,y,z),.086,ICE)


def free_chime():
    with piece('Furin • test the note',(-.124,0,.097),(-.379,-.09,0),1.088):
        bell()
        beam((0,0,-.537),(0,0,.039),.076,EDGE,round=True)
        ball((0,0,-.186),.19,RED)
        with local((0,0,-.509),(0,-.205,0)):
            box((0,0,-.689),(.77,.116,1.486),BLUE,.062)
            box((0,-.071,-.687),(.672,.041,1.34),IVORY,.026)
            button((0,-.109,-.179),.074,RED)
            with local((0,-.113,-.741),FRONT):
                fish(0,0,.016,.315,RED)
            for z in (-1.138,-1.231):
                box((0,-.108,z),(.654,.044,.057),BLUE)
        for i in range(2):
            arc((.658,0,.206),.49+.269*i,.081,OCHRE,-.771,.857)
            arc((-.659,0,.206),.49+.269*i,.081,OCHRE,pi-.857,pi+.771)


def crate(closed):
    box((0,0,.109),(2.839,2.163,.217),NAVY,.063)
    for s in (-1,1):
        box((s*1.323,0,.753),(.203,2.074,1.418),GLAZE,.044)
        box((0,s*.997,.718),(2.833,.203,1.379),GLAZE,.047)
        box((s*1.329,0,1.441),(.186,2.114,.094),SKY,.018)
        box((0,s*.984,1.428),(2.811,.168,.123),SKY,.014)
    box((0,-1.108,.733),(.259,.063,1.404),GOLD,.012)
    box((0,-1.142,.967),(.393,.045,.303),OCHRE,.016)
    button((0,-1.18,1.021),.067,IVORY)
    if closed:
        box((0,0,1.559),(3.022,2.33,.357),NAVY,.077)
        box((0,0,1.75),(2.926,2.254,.096),GLAZE,.038)
        box((0,0,1.813),(.267,2.278,.066),GOLD)
        box((0,0,1.823),(3.027,.259,.066),GOLD)
        box((0,-1.172,1.558),(.263,.046,.365),GOLD)
        for x in (-.329,.329):
            ball((x,0,1.929),(.371,.161,.161),GOLD,16,rot=(0,-x*.65,0))
        ball((0,0,1.957),.194,OCHRE)
    else:
        with local((0,1.071,1.321),(-.464,0,0)):
            box((0,0,1.097),(3.013,.264,2.333),NAVY,.064)
            box((0,-.134,1.117),(2.764,.118,2.058),GLAZE,.042)
            box((0,-.215,1.126),(.27,.069,2.158),GOLD)


def glassworks():
    with piece('Glass workshop • vessels cooling on the rack',(-.118,.591,0),-.121):
        box((0,0,1.344),(2.59,.307,2.678),CEDAR,.086)
        box((0,-.141,1.59),(2.312,.136,1.936),EDGE,.043)
        for i in range(3):
            x=(i-1)*.726
            c=[CYAN,PEACH,MINT][i]
            h=[.937,.759,.886][i]
            with local((x,-.471,1.289),0,(1,1,h)):
                ball((0,0,.448),(.298,.31,.442),c,16)
                cylinder((0,0,.887),.128,.379,c,.036,16)
                cylinder((0,0,1.063),.171,.096,IVORY,.03)
                ball((-.105,-.298,.57),(.068,.039,.133),WHITE)
        box((0,-.397,1.286),(2.469,.741,.117),HONEY,.035)
        box((0,-.118,2.716),(2.886,1.094,.186),OCHRE,.057)
    with piece('Parcel from the studio • lid on',(0,-.835,0),.193,.861):
        crate(True)


def pack():
    with piece('Blue case • cotton lining',(0,0,0),-.154):
        crate(False)
        box((0,0,.732),(2.424,1.881,1.269),ICE,.168)
        for j in range(7):
            ball(((-1)**j*.875,k.u(-.361,.357),1.403),(.393,.483,.228),WHITE,12)
    with piece('Furin • nested in the open box',(-.163,-.224,1.389),(-.411,.215,-.051)):
        bell()


def pier():
    with piece('Wharf • mooring posts', (0,.461,-.083),-.172):
        for j in range(6):
            box((0,j*.404-1.048,.285),(2.962,.381,.179),OCHRE if j%2 else HONEY,.047)
        for s in (-1,1):
            box((s*.999,0,.118),(.203,2.454,.204),EDGE,.043)
            for y in (-.95,.96):
                cylinder((s*1.329,y,.526),.227,1.641 if y>0 else 1.184,EDGE,.034)
                cylinder((s*1.329,y,1.344 if y>0 else 1.124),.252,.124,HONEY,.022)
                cylinder((s*1.329,y,.959 if y>0 else .83),.247,.149,IVORY)
        stroke(k.loop([(-1.335,.95,.974),(0,.92,.609),(1.338,.951,.973)],8,False),
               .089,IVORY,rounded=True)
        for i in range(4):
            arc((1.076,.272,1.089),.544,.203,RED,i*pi/2,i*pi/2+1.063)
            arc((1.076,.272,1.089),.544,.203,WHITE,i*pi/2+1.063,(i+1)*pi/2)
    with piece('Punched crossing ticket • little ferry',(-.294,-1.021,1.051),(.681,-.13,.135),.772):
        ticket(3.731,1.923,BLUE)
        with local((-.424,.05,.103)):
            poly([(-1.043,-.087),(.831,-.087),(.585,-.51),(-.652,-.51)],.023,.116,WHITE)
            box((.042,.154,.07),(1.097,.386,.106),IVORY,.024)
            for x in (-.277,.034,.339):
                cylinder((x,.144,.138),.086,.04,NAVY)
            box((.213,.474,.082),(.283,.241,.103),PEACH,.05)
            box((.213,.641,.093),(.302,.097,.109),INK,.022)


def build(chapter, index):
    if chapter == 'aomori':
        (drum, bookstore, fish_shop, bridge)[index]()
    elif chapter == 'otaru':
        (free_chime, glassworks, pack, pier)[index]()
    elif chapter == 'gunma':
        shifts(index)
    else:
        raise ValueError(chapter)


def phone(p, scale):
    with piece('Telephone shift • bakelite and brass',p,-.089,scale):
        box((0,0,.18),(2.273,1.659,.321),CLOTH,.108)
        frustum((0,0,.229),(2.252,1.633),(1.771,1.107),.787,RED,.081)
        box((0,.155,1.026),(1.828,.887,.195),RED,.061)
        with local((0,-.441,.989),(.493,0,0)):
            cylinder((0,0,0),.722,.176,CLOTH,.034,32)
            cylinder((0,0,.124),.618,.102,IVORY,.025,32)
            cylinder((0,0,.191),.282,.091,IRON,n=24)
            cylinder((0,0,.244),.188,.065,GOLD,n=24)
            for j in range(8):
                a=j*pi/4
                cylinder((.463*cos(a),.463*sin(a),.187),.093,.054,CLOTH,n=12)
        points=[(-1.012,.328,1.373),(-.766,.328,1.717),(-.349,.328,1.769),
                (.349,.328,1.769),(.766,.328,1.717),(1.012,.328,1.373)]
        stroke(k.loop(points,4,False),.337,CLOTH,rounded=True)
        for j in (-1,1):
            with local((j*.926,.328,1.318),(0,-j*.317,0)):
                cylinder((0,0,0),.384,.498,RED,.049,16,r2=.223)
                cylinder((0,0,-.212),.423,.176,CLOTH,.051,16)
        stroke(k.loop([(-1.117,.32,1.348),(-1.404,.23,1.176),(-1.487,-.104,.507),
                       (-1.203,-.648,.165),(-.761,-.814,.12)],4,False),.084,IRON,rounded=True)


def shovel(p, scale, turn=.231):
    with local(p,(0,turn,0),scale):
        cylinder((0,0,1.297),.083,1.856,HONEY,.016)
        with local((0,0,.033),FRONT):
            poly([(-.527,.098),(.527,.098),(.417,.867),(-.417,.867)],-.083,.053,BLUE,.039)
            box((0,.147,.049),(1.056,.173,.09),ICE,.043)
            box((0,.68,.051),(.148,.536,.104),NAVY,.031)
        stroke([(-.287,0,2.479),(-.22,0,2.22),(0,0,2.088),(.22,0,2.22),(.287,0,2.479)],
               .116,INK,rounded=True)
        beam((-.335,0,2.475),(.335,0,2.475),.178,GOLD,round=True)


def shed(p, scale, side):
    with piece('Snow shed • loan counter',p,.137,scale):
        box((0,0,.775),(2.172,1.262,1.556),OCHRE,.073)
        box((0,-.656,.792),(1.417,.11,1.445),EDGE,.042)
        for s in (-1,1):
            box((s*.309,-.721,.723),(.559,.081,1.261),NAVY,.041)
            box((s*.141,-.78,.646),(.059,.077,.21),GOLD)
            box((s*.305,-.774,1.088),(.403,.066,.313),ICE,.021)
        with local((0,0,1.521),FRONT):
            poly([(-1.087,0),(0,.783),(1.087,0)],-.631,.631,CEDAR,.022)
            cylinder((0,.321,.656),.145,.092,EDGE,n=20)
        for s in (-1,1):
            with local((s*.615,0,1.98),(0,s*.604,0)):
                box((0,0,0),(1.602,1.703,.263),NAVY,.061)
                box((0,0,.15),(1.58,1.677,.178),ICE,.077)
                box((0,.029,.213),(1.57,1.495,.142),WHITE,.059)
        for i in (-1,1):
            ball((.812*i,-.67,.159),(.507,.481,.236),ICE)
            ball((.818*i,-.77,.226),(.451,.43,.183),WHITE)
        shovel((.491*side,-.961,.04),.858,.306*side)


def footsteps(level):
    with piece('Path between the two jobs'):
        for i in range(3):
            a=(.736,.934,1.303)[i]
            with local((-1.29+i*.362,-.401-i*.394,level),a):
                ball((0,-.124,0),(.109,.169,.061),BLUE)
                ball((0,.121,0),(.098,.086,.061),BLUE)


def helper(p, scale, hat):
    with piece('Winter helper • folded knit cap', p,.069,scale):
        for x in (-.233,.233):
            box((x,0,.243),(.304,.365,.477),INK,.083)
            box((x,-.087,.129),(.369,.58,.264),EDGE,.114)
        cylinder((0,0,.864),.523,.914,BLUE,.081,20,r2=.407)
        for s in (-1,1):
            beam((s*.344,0,1.164),(s*.684,-.119,.816),.319,BLUE,round=True)
            ball((s*.684,-.119,.816),.185,hat)
        ball((0,0,1.301),(.549,.494,.181),GOLD)
        with local((0,0,1.788),(-.327,0,0)):
            ball((0,0,0),(.673,.619,.58),'ffc496',20)
            for x in (-.262,.262):
                ball((x,-.558,-.015),(.078,.06,.093),INK)
            ball((0,-.613,-.131),(.092,.08,.064),PEACH)
            ball((0,.007,.311),(.669,.667,.502),hat,20)
            cylinder((0,0,.291),.721,.217,hat,.081,24)
            ball((0,.014,.818),.156,IVORY)


def shifts(index):
    # Consistent shapes and colours for all four alternatives. Read diagonally
    # from top left to bottom right for duties which happen one after the other.
    if index == 0:
        shed((-.801,.819,.218),.952,-1)
        phone((.978,-.921,.031),.927)
        footsteps(-.181)
    elif index == 1:
        phone((-.813,.965,.667),.927)
        shed((.896,-.841,-.403),.952,1)
        footsteps(.383)
    elif index == 2:
        helper((0,.353,.167),1.081,CLOTH)
        phone((-.893,-.83,-.075),.748)
        with piece('Shovel held during the call'):
            shovel((1.101,-.681,-.072),.914,-.124)
    elif index == 3:
        helper((-.968,.54,.074),1.059,CLOTH)
        phone((-1.095,-.68,-.105),.774)
        helper((.833,.54,.074),1.059,NAVY)
        with piece('Spade • second helper'):
            shovel((1.202,-.586,-.128),.837,.19)
    else:
        raise IndexError(index)
