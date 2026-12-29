"""Tiny objects for the Kobe, Nara and Osaka letters. All markings are geometry."""
from math import cos, sin, pi, tau

import kit as k
from kit import ball, beam, box, cylinder, frustum, local, piece, poly, stroke
from mementos import INK, EDGE, IVORY, WHITE, NAVY, BLUE, CYAN, ICE, RED, PEACH
from mementos import GOLD, JADE, LEAF, LIME, PLUM

CEDAR = 'aa5635'
PATINA = '236a77'
SILVER = 'b7ced4'
STEEL = '526984'
WARM = 'f3c17a'


def face(x, y, z, r, depth, col):
    cylinder((x,y,z), r, depth, col, .009, n=32, rot=(pi / 2,0,0))


def rounded_path(points, thickness, color):
    stroke(k.loop(points, 5, False), thickness, color, rounded=True)


def page_mark():
    """Wide spread and central gutter of the bookshop sign."""
    for side in (-1,1):
        with local(scale=(side,1,1)):
            for height,color,tip in [(0,INK,.88),(.076,WHITE,.778)]:
                poly([(0,-.46),(.28,-.36),(tip,-.36),(tip,.5),(.31,.5),(0,.38)],
                     height,height+.08,color,.018)
            for y in [.242,.027]:
                box((.416,y,.161),(.43,.049,.033),WARM,.01)
    box((0,-.014,.175),(.044,.86,.042),CEDAR)
    poly([(.27,-.089),(.427,-.089),(.427,-.554),(.349,-.472),(.27,-.554)],
         .181,.212,RED)


def bookshop():
    with piece('Used book shop on the wharf',(0,0,0),.211):
        box((0,0,.091),(3.57,2.42,.21),EDGE,.086)
        box((0,.036,1.187),(3.071,1.689,2.181),CEDAR,.092)
        box((-.553,-.798,1.171),(1.747,.289,1.893),INK,.035)
        for row in range(2):
            z=.354+row*.825
            for i in range(6):
                x=-1.223+i*.264
                h=[.648,.587,.689,.566,.653,.556][(i+row*3)%6]
                col=[GOLD,RED,ICE,LEAF,PEACH,CYAN][(i+row*4)%6]
                box((x,-.958,z+h/2),(.22,.308,h),col,.027)
                box((x,-1.116,z+.143),(.182,.021,.057),WHITE,.007)
            box((-.557,-1.004,z-.035),(1.842,.44,.108),WARM,.016)
        box((.901,-.86,1.128),(.92,.182,1.978),EDGE,.041)
        box((.906,-.959,1.359),(.734,.066,1.256),CYAN,.029)
        box((.906,-1.007,1.383),(.073,.06,1.241),EDGE)
        box((.906,-1.007,1.543),(.722,.06,.068),EDGE)
        ball((.531,-1.064,.981),.095,GOLD)
        for x in [-1.48,.349,1.431]:
            box((x,-.916,1.149),(.145,.236,2.059),EDGE,.019)
        box((0,-.421,2.201),(3.575,1.828,.234),BLUE,.049,(.238,0,0))
        for i in range(10):
            x=(i-4.5)*.345
            beam((x,-1.307,2.018),(x,.485,2.462),.145,PATINA,round=True)
        box((0,.61,2.301),(3.596,.996,.22),BLUE,.048,(-.324,0,0))
        box((0,.254,2.511),(3.746,.206,.209),NAVY,.052)
        with local((0,-.613,2.787),(.817,0,0),1.258):
            page_mark()


def museum():
    with piece('Glass gallery by the quay',(0,0,0),-.159):
        box((0,-.067,.063),(4.232,2.821,.227),BLUE,.118)
        box((0,-.13,.204),(4.156,2.738,.143),CYAN,.066)
        box((0,.111,.33),(3.952,2.158,.228),NAVY,.066)
        box((0,.149,.978),(3.538,1.693,1.167),BLUE,.067)
        for i in range(9):
            x=(i-4)*.376
            box((x,-.725,1.041),(.323,.064,.815),ICE if i%2 else CYAN,.021)
        for x in [-.237,.237]:
            box((x,-.824,.934),(.463,.178,.965),NAVY,.026)
            box((x,-.923,1.028),(.375,.057,.636),CYAN)
        for h in range(3):
            box((0,-1.303+.137*h,.269+.095*h),(1.612,.512,.117),IVORY,.021)
        box((0,.133,1.514),(3.888,1.941,.177),NAVY,.05)
        # White lattice sweeps up to the two uneven sails.
        def edge(i,j):
            x,y=i/12,j/5
            z=1.736+1.48*(1-x)**3+.835*x**4+.33*sin(pi*y)
            return (-1.981+3.966*x,-.887+1.967*y,z)
        for j in range(6):
            stroke([edge(i,j) for i in range(13)],.114 if j in (0,5) else .068,WHITE)
        for i in range(13):
            stroke([edge(i,j) for j in range(6)],.085,WHITE)
            x,y,z=edge(i,0)
            if i%2==0:
                beam((x,y,z),(x,y,1.577),.091,WHITE)
                if i<12:
                    beam((x,y,z),(-1.981+3.966*(i+2)/12,y,1.534),.068,WHITE)
        # Small ship silhouette on the parapet.
        with local((.434,-.878,1.583),(pi/2,0,0)):
            poly([(-.786,0),(.604,0),(.889,.347),(-.944,.347)],0,.214,RED,.01)
            box((-.09,.51,.097),(.811,.365,.167),IVORY,.017)
            box((-.25,.794,.094),(.236,.297,.158),RED,.014)
            for x in [-.304,.018,.26]:
                cylinder((x,.5,.203),.062,.069,NAVY,n=10)
        for x in [-1.554,1.563]:
            box((x,-1.218,.278),(.673,.069,.028),WHITE)


def harbour_tower():
    with piece('Kobe waterfront park',(0,0,0),.124):
        cylinder((0,0,.09),1.743,.202,BLUE,.036,n=32)
        cylinder((0,0,.211),1.673,.112,CYAN,.026,n=32)
        cylinder((0,.105,.319),1.457,.157,LIME,.028,n=32)
        cylinder((0,.053,.412),1.012,.111,EDGE,.013,n=32)
        for x in [-1.245,1.203]:
            cylinder((x,.189,.613),.081,.69,EDGE,n=9)
            ball((x,.182,.986),(.403,.364,.487),LEAF,10)
            ball((x+.094,.218,1.249),(.304,.327,.343),LIME,10)
        for j in range(3):
            box(((j-1)*.546,-1.302+.205*abs(j-1),.352),(.444,.148,.051),IVORY,.019)
        cylinder((0,.053,.669),.802,.405,RED,.026,n=24,r2=.737)
        with local((0,.053,0)):
            # Straight rulings between rotated rings form the concave tower.
            n=10
            for j in range(n):
                a=j*tau/n
                low=(.823*cos(a),.823*sin(a),.812)
                for s in (-1,1):
                    b=a+s*2.202
                    high=(.739*cos(b),.739*sin(b),3.08)
                    beam(low,high,.106,'d52c22' if s==1 else 'ef552e',round=True)
            cylinder((0,0,1.967),.215,2.231,RED,n=16)
            for z,r,h,c in [(2.988,.796,.131,RED),(3.116,.884,.136,WHITE),
                            (3.354,.847,.384,NAVY),(3.553,.917,.131,WHITE),
                            (3.71,.851,.208,RED),(3.838,.827,.092,IVORY)]:
                cylinder((0,0,z),r,h,c,.012,n=32)
            for j in range(12):
                with local(rot=j*tau/12):
                    box((0,-.847,3.346),(.071,.079,.37),RED)
            cylinder((0,0,3.919),.253,.118,BLUE)
            cylinder((0,0,4.101),.038,.367,INK)
            ball((0,0,4.276),.092,RED)


def handle_ring(x,y,z,rx,ry,r,tint):
    n,m=36,10
    points=[]
    for i in range(n):
        a=tau*i/n
        for j in range(m):
            b=tau*j/m
            points.append((x+(rx+r*cos(b))*cos(a),y+(ry+r*cos(b))*sin(a),z+r*sin(b)))
    faces=[]
    for i in range(n):
        for j in range(m):
            nxt=(i+1)%n
            faces.append((i*m+j,nxt*m+j,nxt*m+(j+1)%m,i*m+(j+1)%m))
    k.mesh(points,faces,tint,smooth=True)


def scissors():
    with piece('Round tipped craft scissors',rot=(.786,0,-.209)):
        for s in [-1,1]:
            with local((0,0,s*.073),s*.389):
                poly([(-.225,-.738),(.226,-.738),(.202,.132),(.115,2.169),(.064,2.299),
                      (-.031,2.316),(-.122,2.179),(-.231,.247)],-.073,.073,STEEL,.038)
                poly([(-.15,.194),(.103,.194),(.064,2.147),(-.035,2.194),(-.121,2.06)],
                     .073,.097,SILVER,.006)
                box((0,-.774,0),(.408,.429,.229),RED,.069)
                handle_ring(0,-1.467,0,.427,.641,.188,RED)
                handle_ring(0,-1.467,.105,.364,.571,.071,PEACH)
        cylinder((0,0,.191),.248,.128,INK,.019,24)
        cylinder((0,0,.266),.183,.064,GOLD,.013,24)
        box((0,0,.302),(.24,.052,.028),EDGE,.009,.754)


def paw(size,color,at=(0,0,0)):
    with local(at,scale=size):
        ball((0,-.224,0),(.568,.439,.083),color,18)
        for s in [-1,1]:
            ball((s*.613,.204,0),(.184,.259,.078),color,14,rot=-s*.43)
            ball((s*.231,.562,0),(.186,.259,.078),color,14,rot=-s*.18)


def class_note():
    # A make-believe mascot banknote. No denominations or currency artwork.
    with piece('Paper puppet class · one paw note',rot=(.69,0,.314)):
        box((0,0,0),(4.254,2.378,.136),NAVY,.064)
        box((0,0,.074),(4.087,2.197,.053),CYAN,.023)
        box((0,0,.116),(3.826,1.922,.048),ICE,.019)
        for s in [-1,1]:
            for t in [-1,1]:
                cylinder((s*1.732,t*.804,.14),.282,.049,BLUE,.016,20)
                cylinder((s*1.732,t*.804,.171),.134,.038,IVORY,.009,16)
            for j in range(3):
                box((s*(1.163+j*.176),0,.151),(.081,.597-j*.107,.047),CYAN,.016)
        for i,(r,c) in enumerate([(.986,NAVY),(.833,IVORY)]):
            cylinder((0,0,.152+.046*i),r,.058,c,.013,36)
        paw(.923,BLUE,(0,-.077,.25))


def class_coin():
    with piece('Paper puppet class · one silver paw coin',rot=(.558,0,-.209)):
        cylinder((0,0,0),1.637,.332,STEEL,.059,48)
        for i in range(28):
            with local(rot=i*tau/28):
                box((0,-1.632,0),(.062,.041,.176),SILVER,.014)
        for i,(r,h,c) in enumerate([(1.629,.178,SILVER),(1.398,.226,STEEL),
                                    (1.293,.258,'dee9ec')]):
            cylinder((0,0,h),r,.072,c,.023,48)
        handle_ring(0,0,.239,1.537,1.537,.038,'ebf4f1')
        paw(1.31,STEEL,(0,-.105,.316))
        for x in [-1.08,1.08]:
            cylinder((x,-.496,.297),.072,.044,STEEL,n=12)


def paper_stack():
    with piece('Fan of coloured washi sheets',rot=(.506,0,.062)):
        for j,color in enumerate([NAVY,CYAN,'f6ae36',RED]):
            with local((0,0,.121*j),(.03*j,0,.29*j-.429)):
                if j<3:
                    box((0,0,0),(2.98,2.98,.117),color,.031)
                else:
                    poly([(-1.49,-1.49),(.619,-1.49),(1.49,-.619),(1.49,1.49),(-1.49,1.49)],
                         -.064,.066,color,.024)
                    poly([(.61,-1.49),(1.49,-.61),(.61,-.61)],.058,.149,IVORY,.018)
                    for a in range(5):
                        with local((-.496,.327,.072),a*tau/5):
                            ball((0,.334,0),(.204,.304,.039),'ffb698',12)
                    cylinder((-.496,.327,.091),.151,.054,GOLD,n=16)


def pencil():
    with piece('Sharpened honey yellow pencil',rot=(.653,0,-.646)):
        with local(rot=(-pi/2,0,0)):
            cylinder((0,0,.068),.336,3.115,GOLD,.027,6)
            cylinder((0,0,1.981),.335,.774,WARM,.009,6,r2=.089)
            cylinder((0,0,2.443),.111,.243,INK,.006,8,r2=.018)
            cylinder((0,0,-1.672),.357,.418,STEEL,.014,20)
            for z in [-1.527,-1.794]:
                cylinder((0,0,z),.371,.081,SILVER,.012,20)
            cylinder((0,0,-2.078),.333,.418,'ea6e6d',.052,18)
            box((.151,-.261,.1),(.064,.062,2.876),IVORY,.008)


def serve_tea():
    with piece('Green tea and a blossom sweet',(0,0,0),-.13):
        box((0,0,.111),(4.071,2.667,.238),EDGE,.113)
        for j in [-1,1]:
            box((0,1.233*j,.258),(4.047,.188,.192),RED,.058)
            box((1.939*j,0,.253),(.188,2.488,.184),RED,.053)
        box((0,0,.239),(3.717,2.312,.105),CEDAR,.043)
        with local((-.619,.105,.336)):
            cylinder((0,0,.086),1.077,.193,NAVY,.026,28,r2=1.164)
            cylinder((0,0,.257),.51,.212,WHITE,.022,28)
            cylinder((0,0,.897),.562,1.144,WHITE,.062,32,r2=.871)
            for z,r,c in [(.524,.634,BLUE),(.672,.668,NAVY),(1.298,.843,BLUE),(1.455,.893,NAVY)]:
                cylinder((0,0,z),r,.089,c,.015,32)
            cylinder((0,0,1.489),.811,.052,IVORY,.012,32)
            cylinder((0,0,1.519),.701,.034,'7a9d31',n=32)
            cylinder((0,0,1.546),.62,.016,'a1b43c',n=32)
            for x in [-.244,.228]:
                rounded_path([(x,0,1.684),(x-.11,0,1.933),(x+.11,0,2.281),(x,0,2.554)],
                             .097,IVORY)
        with local((1.191,-.269,.359)):
            cylinder((0,0,.041),.653,.105,IVORY,.026,26)
            ball((0,0,.14),(.63,.38,.065),JADE,12,rot=.57)
            for j in range(5):
                with local(rot=j*tau/5):
                    ball((0,.209,.327),(.199,.29,.249),'f7868b',12)
            ball((0,0,.537),.13,GOLD)


def station():
    with piece('One thirty at the east exit',(0,0,0),.128):
        box((0,.084,.117),(3.924,2.081,.23),NAVY,.092)
        box((0,.054,.262),(3.812,2.011,.116),WARM,.042)
        for x in [-1.511,1.479]:
            box((x,.53,1.392),(.272,.439,2.291),EDGE,.036)
        box((0,.427,2.599),(3.818,1.312,.253),PATINA,.049)
        box((0,.371,2.747),(3.956,1.335,.168),NAVY,.068)
        with local((-.624,-.119,.296)):
            box((0,0,.885),(1.869,1.781,1.734),WHITE,.211)
            box((0,-.087,1.799),(1.645,1.437,.133),SILVER,.048)
            box((0,-.9,1.124),(1.68,.114,.846),NAVY,.042)
            for x in [-.4,.4]:
                box((x,-.992,1.119),(.682,.088,.566),CYAN,.023)
                face(x*1.473,-.952,.396,.129,.075,GOLD)
            box((0,-.932,.631),(1.819,.095,.146),RED,.013)
            box((0,-.935,.214),(.708,.172,.196),INK,.023)
            for x in [-.567,.567]:
                box((x,-1.029,.008),(.17,.787,.105),STEEL,.014)
        with local((.946,-.357,1.751),(-.286,0,0)):
            for i,(r,c) in enumerate([(.986,INK),(.895,RED),(.784,WHITE)]):
                face(0,-i*.074,0,r,.169,c)
            for j in range(12):
                a=j*tau/12
                face(.664*cos(a),-.249,.664*sin(a),.042,.046,EDGE)
            stroke([(.306,-.289,.306),(0,-.289,0),(0,-.289,-.568)],.111,NAVY)
            face(0,-.343,0,.105,.051,RED)
        box((-.727,.348,2.883),(1.943,.911,.167),BLUE,.059)
        with local((-.727,.348,2.984),scale=1.148):
            poly([(-.636,.092),(.162,.092),(.162,.299),(.638,0),(.162,-.299),
                  (.162,-.091),(-.636,-.091)],0,.063,WHITE,.01)


def lecture():
    with piece('Lecture room with a gooseneck microphone',(0,0,0),-.19):
        box((0,0,.102),(4.222,2.523,.236),EDGE,.087)
        box((0,0,.228),(4.133,2.453,.119),WARM,.043)
        for x in [-1.527,1.527]:
            cylinder((x,.889,1.083),.072,1.811,NAVY,n=12)
        with local((0,.838,1.945),(-.12,0,0)):
            box((0,0,0),(3.399,.222,2.309),NAVY,.069)
            box((0,-.118,0),(3.105,.091,2.016),WHITE,.024)
            for z in [-1.109,1.109]:
                beam((-1.832,0,z),(1.832,0,z),.166,BLUE,round=True)
            with local((0,-.168,.08),(pi/2,0,0)):
                box((0,0,0),(2.72,1.547,.033),ICE)
                cylinder((-.793,.374,.041),.267,.059,GOLD,n=24)
                poly([(-1.361,-.642),(-.291,.553),(.849,-.642)],.047,.062,BLUE)
                poly([(-.619,.201),(-.296,.553),(.071,.182),(-.126,.213),
                      (-.26,.11),(-.412,.222)],.071,.103,WHITE)
                poly([(-.267,-.652),(.744,.248),(1.36,-.477),(1.36,-.655)],.114,.171,JADE)
        with local((.843,-.297,.312)):
            frustum((0,0,0),(1.157,.833),(1.32,.896),1.292,CEDAR,.049)
            box((0,0,1.299),(1.633,1.021,.188),EDGE,.041)
            box((0,0,1.419),(.831,.644,.094),WHITE,.018)
            box((0,-.46,.634),(.901,.112,.686),WARM,.038)
            rounded_path([(.577,-.252,1.367),(.611,-.238,1.919),(.271,-.16,2.119)],.087,INK)
            ball((.214,-.166,2.151),(.234,.141,.144),INK,14,rot=(0,.177,0))
        for j in range(3):
            x=-1.534+j*.833
            box((x,-.646,.492),(.711,.676,.158),PLUM,.054)
            box((x,-.958,.716),(.739,.224,.749),RED,.081)
            for s in [-1,1]:
                box((x+s*.227,-.643,.347),(.085,.106,.212),INK)


def build(chapter, index):
    makers = {
        'kobe': (bookshop, museum, harbour_tower),
        'nara': (scissors, class_note, class_coin, paper_stack, pencil),
        'osaka': (serve_tea, station, lecture),
    }
    makers[chapter][index]()
