"""Pocket miniatures for Kurashiki, Aizumi and the Miyagawa morning market."""
from math import cos, pi, sin

import kit as k
from kit import ball, beam, box, cylinder, frustum, local, piece, poly, stroke
from mementos import arc, disk

NAVY, INK, TIMBER = '243f69', '372b38', '79402f'
HONEY, WOOD, GOLD = 'f6c677', 'bd713e', 'ffae2d'
MILK, IVORY, RED = 'fffbe4', 'ffe0aa', 'dd422e'
MINT, TEAL, BLUE = 'a1e1df', '248486', '3381b5'
PINE, JADE, LIME = '1c6051', '439848', 'bad255'
TILT = (0.87, 0, 0)


def canal():
    """A tank-like section of river, with tiny raised ripples."""
    box((0, 0, .045), (3.77, 2.89, .35), '21628a', .164)
    box((0, 0, .224), (3.761, 2.881, .208), '45bdc8', .098)
    for x, y, w in [(-1.12, -.92, .88), (-.51, -1.19, .631), (.98, -1.108, .968),
                    (.38, -.823, .411), (-.31, .22, .621), (1.4, .952, .57)]:
        box((x, y, .346), (w, .083, .043), MILK if x > 0 else MINT, .02)


def turn(right):
    # The arrow lies in a front-facing plane. Its tip is always at screen
    # right on the far bank and screen left on the near bank.
    side = 1 if right else -1
    x = -.21 * side
    with piece('Bank and towpath'):
        canal()
        box((0, .768, .515), (3.81, 1.423, .396), TIMBER, .071)
        box((0, .749, .707), (3.85, 1.516, .187), HONEY, .052)
        for n in range(7):
            box(((n-3)*.53, .037, .557), (.483, .178, .263), '966052', .054)
    if right:
        with piece('Bridge end and vermilion railing', (-.385, -.554, .796), -.147):
            for j in range(6):
                box((0, -.828+j*.347, 0), (1.831, .343, .14), WOOD if j%2 else HONEY, .024)
            for sign in [-1, 1]:
                xx = .885 * sign
                for yy in [-.71, .012, .72]:
                    box((xx, yy, .298), (.162, .149, .756), RED, .026)
                    ball((xx, yy, .73), .115, GOLD)
                for z in [.229, .529]:
                    box((xx, 0, z), (.134, 1.996, .115), 'bf3831', .025)
            for x0 in [-.65, .65]:
                box((x0, -.764, -.253), (.263, .243, .571), TIMBER)
    else:
        with piece('Drooping willow', (1.212, .648, .79)):
            stroke([(0,0,0),(-.064,0,.525),(.107,0,1.219),(-.32,0,2.024)], .234, TIMBER, rounded=True)
            for xx, zz in [(-.511,1.834), (.409,1.652), (.028,2.21)]:
                ball((xx, .042, zz), (.527, .45, .485), JADE if xx else '76b24c', 11, False)
            for xx in [-.067, .274, .543, .757]:
                stroke([(xx-.163, -.214, 1.79), (xx, -.276, 1.42),
                        (xx+.048, -.256, .55+.285*cos(10*xx))], .099, PINE, rounded=True)
                for zz in [.949,1.24,1.54]:
                    ball((xx+.036, -.321, zz), (.083,.068,.171), LIME, 9, rot=(0,.247,0))
    with piece('Enamel direction sign', (x, .283, .8)):
        cylinder((0, 0, .775), .139, 1.56, TIMBER, .021, n=14)
        cylinder((0, 0, .102), .224, .242, NAVY, .035, n=14)
        with local((0,-.116,1.831), TILT):
            arrow = [(-1.32,-.429),(.243,-.429),(.243,-.908),
                     (1.51,0),(.243,.908),(.243,.429),(-1.32,.429)]
            for d, z, thickness, color in [(1.05,-.131,.264,INK),(.969,.133,.07,MILK),(.792,.203,.077,RED)]:
                poly([(side*a*d,b*d) for a,b in arrow],z,z+thickness,color,.025)


def bookshop():
    with piece('White plaster and blue sliding door', (0,0,0), -.141):
        box((0, 0, .19), (3.8, 2.197, .378), '926043', .09)
        box((0, .181, 1.569), (3.37, 1.537, 2.56), MILK, .058)
        for x in [-1.596, 1.596]:
            box((x,-.612,1.581),(.166,.166,2.46),TIMBER,.024)
        box((0, -.611, .536),(3.282,.145,.234), WOOD, .024)
        box((0,-.721,1.516),(1.708,.197,2.309),INK,.036)
        box((0,-.849,1.482),(1.491,.147,2.214),'2168b6',.039)
        for j in range(4):
            box(((j-1.5)*.332,-.932,1.49),(.036,.056,2.059),NAVY,.014)
        for z in [.632,1.719,2.291]:
            box((0,-.958,z),(1.397,.059,.091),BLUE,.016)
        for j in range(3):
            box(((j-1)*.347,-.967,2.003),(.279,.043,.428),MINT,.018)
        ball((.458,-1.033,1.236),.141,GOLD)
        box((0,-1.118,.326),(1.949,.608,.211),'c5a794',.068)
        box((0,-.076,2.793),(3.876,2.09,.194),TIMBER,.035)
        frustum((0,0,2.825),(4.011,2.283),(2.883,.524),.645,NAVY,.071)
        for i in range(13):
            x=(i-6)*.302
            beam((x,-1.143,2.869),(.741*x,-.229,3.512),.182,'425c73',round=True)
        cylinder((0,0,3.496),.174,3.192,NAVY,.022,14,rot=(0,pi/2,0))
        # Used books by the entrance, with a little brass doorbell.
        for i, color in enumerate([TEAL,RED,WOOD]):
            box((-1.247,-.989,.455+i*.171),(.914,.596,.164),color,.022,rot=.048*i)
            box((-1.264,-1.299,.46+i*.171),(.682,.019,.083),IVORY)
        cylinder((1.154, -.967, 2.454),.048,.612,TIMBER)
        cylinder((1.154, -.967, 2.104),.245,.386,GOLD,.026,20,.13)
        ball((1.154,-.967,1.881),.089,TIMBER)
        cylinder((1.269,-1.013,.602),.207,.488,RED,.014,14,.31)
        for i in [-1,0,1]:
            ball((1.27+.201*i,-1.021,1.031),(.169,.148,.381),JADE if i else PINE,11,rot=(0,.618*i,0))


def bridge():
    with piece('Willow canal', (0,0,0), .087):
        canal()
        for s in [-1,1]:
            box((s*1.647,0,.489),(.476,2.663,.44),TIMBER,.046)
            box((s*1.647,0,.746),(.563,2.716,.194),HONEY,.053)
            for y in [-.913,.935]:
                ball((s*1.664,y,.937),(.209,.243,.195),JADE,10,False)
    with piece('One arched footbridge', (0,0,.835), .169):
        path=[(x,0,.568-.191*x*x) for x in [j*.212 for j in range(-8,9)]]
        k.spine(path,1.287,-.148,.21,TIMBER)
        for x,_,z in path:
            box((x,0,z+.073),(.206,1.281,.122),HONEY,.021,(0,.342*x,0))
        for side in [-1,1]:
            for x,_,z in path[::4]:
                box((x,side*.666,z+.363),(.135,.135,.866),RED,.022)
                ball((x,side*.666,z+.832),.11,GOLD)
            for h in [.363,.667]:
                k.spine(path,.096,h,.098,RED,side*.663)


def droplet(x, y, scale):
    with local((x,y,.012),0,scale):
        for dimension, z, color in [(1, 0, NAVY), (.838, .092, '39bddb')]:
            outline=[(0,.9), (.389,.224), (.531,-.166), (.436,-.495), (.235,-.663),
                     (0,-.709), (-.265,-.655), (-.481,-.451), (-.521,-.117), (-.351,.27)]
            poly([(a*dimension,b*dimension) for a,b in outline],z,z+.093,color,.027)
        ball((-.166,.042,.201),(.095,.206,.038),MILK,12,rot=(0,0,-.441))


def indigo(index):
    # The tag occupies the same corner on all three swatches. Daylight
    # swatches share their dimensions, colours and sunlit rail.
    wet=index==0
    with piece('Bamboo drying rail',rot=TILT):
        if not wet:
            box((0,.589,-.712),(3.455,2.664,.194),'8ed2dc',.073)
            for side in [-1,1]:
                box((1.746*side,.672,-.59),(.161,2.87,.181),TIMBER,.033)
                box((0,.672+side*1.364,-.614),(3.66,.174,.194),WOOD,.026)
            with local((-1.264,1.519,-.41)):
                disk(0,0,.061,.494,GOLD,.083)
                disk(0,0,.146,.371,'ffe57b')
                for j in range(8):
                    with local(rot=pi*j/4):
                        box((0,.647,.095),(.098,.197,.071),GOLD,.023)
        cylinder((0,1.036,0),.122,4.065,HONEY,.026,16,rot=(0,pi/2,0))
        for x in [-1.907,1.907]:
            cylinder((x,1.036,0),.151,.115,WOOD,.023,16,rot=(0,pi/2,0))
        # Folded second towel, partly visible behind the one being labelled.
        box((1.123,-.231,-.102),(.866,2.689,.287),'476e99',.112)
        for x in [.915,1.203]:
            box((x,-.256,.047),(.038,2.374,.026),'7da5c1')
        cylinder((1.168,1.032,-.022),.178,.812,'5581a9',.033,18,rot=(0,pi/2,0))
        box((1.28,1.165,.223),(.203,.548,.184),GOLD,.042,.068)
    with piece('Tie-dyed cotton',rot=TILT):
        with local((-.271,-.282,.104)):
            cloth='172856' if wet else '1e4c97'
            box((0,0,0),(2.374,2.936,.174),NAVY,.075)
            box((0,0,.105),(2.281,2.807,.113),cloth,.05)
            cylinder((0,1.339,.025),.163,2.364,cloth,.046,20,rot=(0,pi/2,0))
            for x in [-.871,.821]:
                box((x,1.44,.282),(.194,.558,.169),HONEY,.023,-.071*x)
            for y in [-1.291,1.061]:
                box((0,y,.176),(2.17,.043,.022),'8ab5c9')
            if wet:
                for x in [-.8,-.24,.316,.843]:
                    stroke([(x+.078*sin(j*.423+x),1-j*.165,.185) for j in range(14)],.116,'263d78')
                for x,y,r in [(-.523,-.38,.686),(.35,.421,.412),(.353,-1.304,.388)]:
                    with local((0,0,.244)):
                        droplet(x,y,r)
            elif index==1:
                for i in range(3):
                    path=[((i-1)*.625+.199*sin(.52*j),.994-j*.109,.186) for j in range(21)]
                    k.spine(path,.191,0,.029,MILK)
                    k.spine(path,.062,.03,.015,MINT)
            else:
                for x,y,r in [(-.446,.481,.488),(.437,.505,.318),(.23,-.581,.565),(-.713,-.666,.274)]:
                    disk(x,y,.177,r,'3886b8')
                    arc(x,y,.223,r*.89,.117,MILK)
                    disk(x,y,.225,r*.36,NAVY)
    with piece('Blank luggage tag',rot=TILT):
        with local((1.239,-.546,.399),-.274):
            poly([(-.404,-.693),(.404,-.693),(.404,.322),(.208,.569),(-.208,.569),(-.404,.322)],
                 -.043,.058,TIMBER,.038)
            poly([(-.35,-.641),(.35,-.641),(.35,.308),(.174,.534),(-.174,.534),(-.35,.308)],
                 .059,.116,IVORY,.021)
            disk(0,.279,.129,.137,GOLD)
            disk(0,.279,.177,.073,TIMBER)
            stroke([(0,.276,.226),(-.103,.86,.249),(-.354,1.58,-.192)],.084,RED,rounded=True)
            box((0,-.439,.126),(.614,.088,.026),RED)


def cucumber(curve):
    """Sweep a variegated skin along a straight or bent tapered fruit."""
    def point(t, angle, bulge=0):
        if curve:
            a = t*2.048-1.024
            x, y = sin(a)*1.628, 1.628*(.773-cos(a))
            nx, ny = -sin(a), cos(a)
        else:
            x, y = 0, t*3.266-1.632
            nx, ny = -1, 0
        taper = min(1, (.018+min(t,1-t)*8)**.5)
        r = (.395-.101*t+.032*sin(2*pi*t))*taper + bulge
        return (x+nx*r*cos(angle), y+ny*r*cos(angle), r*sin(angle))
    n = 16
    skin = [[point(i/26,j*2*pi/n) for j in range(n)] for i in range(27)]
    palette = ['267348','1c6447','338646','3e974c','519f4c','378744','1a644d','267348']
    k.loft(skin, [palette[j%8] for i in range(26) for j in range(n)]+[PINE,PINE], smooth=True)
    for i in range(6):
        for j in range(3):
            t=.158+i*.131+j*.023
            a=pi/2+(j-1)*.723
            ball(point(t,a,.002),.045 if j==1 else .037,'a1c959',8)
    p=point(1,0)
    tip = (p[0]+(.148 if curve else .04),p[1]+.125,.018)
    beam(p,tip,.144,'578236',round=True)
    ball(tip,.069,LIME,10)


def bag():
    with piece('Cucumbers in a market bag', rot=TILT):
        for x, y, angle, size in [(-.671,.115,.26,.864),(.004,.336,.044,.964),(.678,.064,-.244,.873)]:
            with local((x,y,0),angle,size):
                cucumber(False)
        # Front and side gussets close over the lower ends of the cucumbers.
        poly([(-1.263,.423), (1.263,.423), (.932,-1.834), (-.932,-1.834)], .302,.448,'a75d37',.038)
        poly([(-1.081,.384), (1.081,.384), (.845,-1.824), (-.845,-1.824)], .448,.534,HONEY,.039)
        for side in [-1,1]:
            k.mesh([(side*1.263,.423,.398),(side*1.263,.423,-.381),
                    (side*.932,-1.834,-.302),(side*.932,-1.834,.398)],[(0,1,2,3)],WOOD)
            box((side*.589,-.829,.551),(.041,1.728,.019),'d7884a',.008,-side*.079)
        box((0,.238,.571),(2.647,.458,.238),'d48a45',.074)
        box((0,.218,.697),(2.589,.389,.057),'ffdb91',.025)
        box((0,-.735,.58),(2.282,.146,.096),TIMBER,.035)
        for side in [-1,1]:
            with local((side*.312,-.707,.651),side*.384):
                arc(0,0,.018,.318,.089,'aa372a',0,360,.673)
                beam((0,0,.038),(0,-.632,.031),.122,RED)
        ball((0,-.736,.748),.158,RED,15)


def basket():
    with piece('Low wooden produce crate', rot=(.687,0,-.095)):
        box((0, 0, -.189), (3.796, 2.777, .352), TIMBER, .09)
        for i in range(6):
            box((0, (i-2.5)*.424, .004), (3.553,.409,.124), HONEY if i%2 else 'e7a05d', .037)
        for side in [-1,1]:
            box((0, side*1.317,.185),(3.945,.202,.633),WOOD,.051)
            box((side*1.879,0,.185),(.204,2.47,.633),TIMBER,.052)
            for x in [-1.746,1.746]:
                box((x,side*1.159,.285),(.241,.232,.647),HONEY,.057)
                disk(x,side*1.159,.621,.067,INK)
            box((0,side*1.317,.451),(3.82,.221,.139),'e9a966',.052)
        with local((-.065,-.103,.433),-.181,1.009):
            cucumber(True)


def tomato():
    with piece('Cherry tomato', rot=-.147):
        ball((0,0,.881),(1.023,.989,.919),'ed3e26',24)
        ball((-.491,-.646,1.362),(.203,.057,.113),'fff8c4',14,rot=(0,-.346,-.623))
        ball((-.722,-.589,1.229),.068,'ffb06a',10)
        with local((0,-.093,1.788),(.287,.049,.271)):
            for j in range(6):
                with local(rot=2*pi*j/6):
                    point = (.081,.715,-.192)
                    k.mesh([(0,0,0),(-.14,.24,.037),(0,.337,.109),(.134,.245,.047),point],
                           [(0,2,1),(0,3,2),(1,2,4),(2,3,4)], [PINE,JADE,PINE,'5baa44'])
            beam((0,0,.034),(.113,.033,.329),.148,PINE,round=True)
            ball((.113,.033,.329),.071,'77a643',10)


def tomatoes():
    for pos, turn in [((-.803,.587,.023),.449), ((.806,-.588,.024),-.641)]:
        with local(pos,turn):
            tomato()


def apple():
    with piece('Orchard apple',rot=(.092,-.128,.16)):
        # Rolled shoulders fall away to the hollow at the stalk.
        outline=[(.23,.093),(.57,.049),(.831,.198),(1.084,.652),(1.193,1.196),
                 (1.169,1.574),(1.045,1.865),(.792,2.054),(.519,2.062),
                 (.292,1.918),(.131,1.727),(.033,1.689)]
        form=[]
        for r,z in outline:
            layer=[]
            for j in range(32):
                a=j*pi/16
                bulge=.038*sin(5*a)
                layer.append((r*(1+bulge)*cos(a),r*(1+bulge)*sin(a),z+.936*bulge))
            form.append(layer)
        k.loft(form,'d52938',smooth=True)
        stroke([(.034,0,1.712),(.094,.036,2.205),(.269,.061,2.583)],.187,TIMBER,rounded=True)
        ball((.269,.061,2.583),.086,HONEY,12)
        with local((.151,.052,2.316),(-.624,-.141,2.827)):
            rows=[(0,0,0),(.31,.32,.136),(.69,.437,.185),(1.019,.33,.129),(1.444,0,.106)]
            for side in [-1,1]:
                points=[]
                for x,w,z in rows:
                    points.extend([(x,0,z+.096),(x,side*w,z-.089)])
                k.mesh(points,[(i,i+1,i+3,i+2) if side<0 else (i+2,i+3,i+1,i) for i in range(0,8,2)],
                       JADE if side<0 else PINE)
            stroke([(x,0,z+.113) for x,w,z in rows],.046,LIME,rounded=True)
        ball((-.607,-.971,1.713),(.233,.108,.121),'ffcca0',12,rot=(.355,.044,-.607))
        for x,z in [(-.176,1.64),(-.318,1.518),(-.588,1.45),(.132,1.729)]:
            y=-(1.165**2-x*x)**.5+.139*(z-1.448)
            ball((x,y,z),.039,'ff8a73',10)


def shiso_leaf(color):
    # Serrated outer margin and pairs of raised veins on each folded half.
    for sign in [-1,1]:
        border=[(0,.172),(.286,.096),(.483,.11),(.655,.264),(.572,.294),(.781,.517),(.665,.536),
                (.815,.823),(.692,.784),(.729,1.104),(.606,1.021),(.612,1.335),(.502,1.244),
                (.449,1.57),(.327,1.482),(.297,1.807),(.223,1.725),(0,2.231)]
        with local((0,0,0),(0,.155*sign,0)):
            poly([(sign*x,y) for x,y in border],0,.061,color,.012)
            for x,y in [(.532,.444),(.583,.774),(.468,1.079),(.301,1.414)]:
                beam((0,y-.268,.085),(x*sign,y+.108,.085),.04,'b3d060',round=True)
    stroke([(0,-.335,.049),(0,.226,.102),(0,1.838,.07)],.065,'c4d775',rounded=True)


def shiso():
    for x,angle,color in [(-.307,.965,PINE),(.307,-.965,'307952'),(0,0,JADE)]:
        with piece('One shiso leaf', rot=TILT):
            with local((x,0,.194 if not x else 0),angle,1.13 if not x else 1):
                shiso_leaf(color)


def build(chapter, index):
    if chapter == 'kurashiki':
        if index == 1:
            bookshop()
        elif index == 3:
            bridge()
        else:
            turn(index == 0)
    elif chapter == 'aizome':
        indigo(index)
    elif chapter == 'hida':
        (bag, tomatoes, apple, basket, tomato, shiso)[index]()
    else:
        raise ValueError(chapter)
