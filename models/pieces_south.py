"""Food orders, bath belongings and pottery-shop errands in the southern letters."""

from math import cos, pi, sin

import kit as k
from kit import ball, beam, box, cylinder, local, piece, poly, stroke
from letters import BLUE, INK, PAPER, RED, WOOD

IVORY, EDGE, NAVY = 'fff9e9', '572e31', '18395a'
GOLD, HONEY, OCHRE = 'ffbe39', 'e2973a', 'ab622d'
TEAL = "25818b"
SKY, JADE, LEAF, LIME = '7bd3d8', '1f786f', '659741', 'b4ce52'
FACE = (pi/2, 0, 0)


def turn(profile, color, n=32):
    """Turn a (height, radius) profile around Z, preserving a hollow interior."""
    k.loft([[(r*cos(j*2*pi/n), r*sin(j*2*pi/n), z) for j in range(n)]
            for z,r in profile],color,smooth=True,caps=False)


def ring(at, radius, gauge, color, rot=0, n=32):
    with local(at,rot):
        turn([(gauge*sin(i*pi/5),radius+gauge*cos(i*pi/5)) for i in range(11)],color,n)


def blossom(at, radius, color=RED, middle=GOLD, rot=0):
    with local(at,rot,radius):
        for i in range(5):
            a=i*2*pi/5
            ball((.59*cos(a),.59*sin(a),0),(.56,.446,.156),color,10,rot=a)
        ball((0,0,.137),(.38,.38,.17),middle,12)


def onigiri():
    with piece('Hakata • lacquer tray and bamboo leaf',(0,0,0),.035):
        with local(scale=(1,.612,1)):
            cylinder((0,0,.146),1.823,.244,NAVY,.05,n=36,r2=1.979)
            ring((0,0,.243),1.936,.073,'2d637e')
        with local((0,-.01,.285),.14):
            ball((0,0,.03),(1.821,.72,.05),JADE,24)
            beam((-1.654,-.008,.079),(1.665,0,.079),.045,'99b64d',round=True)
    for d in (-1,1):
        with piece('Hand-shaped rice triangle',(d*.774,.15*d,.331),-.162*d):
            # Soft corners and round shoulders on the rice mould.
            rim=[(-.657,.085),(-.739,.196),(-.728,.42),(-.284,1.171),
                 (-.133,1.288),(.135,1.288),(.296,1.171),(.728,.42),
                 (.739,.196),(.657,.085),(.365,.026),(-.365,.026)]
            k.loft([[(x*f,y,.65+(z-.65)*f) for x,z in rim]
                    for y,f in [(-.465,.69),(-.427,.882),(-.337,1),(.32,1),(.433,.88),(.467,.71)]],
                   IVORY,smooth=True)
            box((0,0,.307),(.563,.974,.61),'173e3d',.069)
            for x in [-.16,-.046,.087]:
                box((x,-.488,.27),(.019,.015,.417),'2c5452')
            for i,(x,z) in enumerate([(-.375,.498),(.217,.815),(-.135,.798),(.367,.622),(.052,1.032)]):
                ball((x,-.452,z),(.049,.028,.087),'f1d4a5',9,rot=(0,i*.741,0))
            if d<0:
                ball((-.013,-.044,1.255),(.202,.223,.147),RED,15)
            else:
                for x,y,c in [(-.193,-.068,HONEY),(.023,.052,'dd6543'),(.164,-.074,'ec8657')]:
                    ball((x,y,1.284),(.136,.15,.098),c,12)


def ramen(at=(0,0,0)):
    with piece('Hakata • red ramen bowl',at,.025):
        cylinder((0,0,.113),.649,.217,INK,.043,n=36)
        turn([(.164,.57),(.24,.868),(.55,1.24),(1.047,1.484),
              (1.297,1.583),(1.319,1.512),(1.04,1.418),(.555,1.01),(.197,.492)],RED,44)
        ring((0,0,.988),1.463,.057,PAPER,n=40)
        ring((0,0,1.305),1.556,.067,IVORY,n=40)
        cylinder((0,0,1.179),1.514,.043,'c8873e',n=44)
        # Thin noodles follow the edge of the broth.
        for i in range(6):
            y=-.986+i*.274
            path=[(-.95+.134*j,y+.104*sin(j*.95+i),1.212+.019*sin(j*.62)) for j in range(15)]
            stroke(path,.096,'ffdc7a')
        for i in [0,1]:
            box((-.91+.501*i,.887+.186*i,1.511),(.68,.076,1.065),'1b4642',.025,
                rot=(-.235,-.261+.34*i,-.19))
        # Rolled pork, an egg half and sliced green onion.
        with local((.544,.657,1.368),(.207,.084,.208)):
            cylinder((0,0,0),.598,.132,'ac593b',.032,n=24)
            cylinder((0,0,.093),.522,.074,'ef9768',.031,n=24)
            stroke([((.451-.018*i)*cos(i*.468),(.451-.018*i)*sin(i*.468),.151)
                    for i in range(23)],.085,'ffddb0')
        with local((-.643,-.299,1.413),(.359,.042,-.46)):
            ball((0,0,0),(.456,.601,.16),IVORY,20)
            ball((.01,-.116,.119),(.276,.305,.086),'ffad19',16)
        for i in range(7):
            a=2*pi*i/7
            x,y=.654+.316*cos(a),-.481+.239*sin(a)
            cylinder((x,y,1.341),.158,.139,LEAF,n=9)
            cylinder((x,y,1.416),.086,.023,LIME,n=9)
        for i in range(2):
            # Keep the pair together and rest it on the far rim.
            a=(-.332+i*.301,.22-.153*i,1.417)
            b=(1.54+i*.284,1.034-.181*i,2.21)
            beam(a,b,.087,EDGE,round=True)
            beam((.944+i*.289,.775-.172*i,1.958),b,.103,HONEY,round=True)


def dumplings():
    ramen((-.575,.73,.045))
    with piece('A separate dish of pleated gyoza',(.568,-1.132,.056),-.174):
        with local(scale=(1,.521,1)):
            cylinder((0,0,.152),1.37,.276,NAVY,.061,36,1.633)
            ring((0,0,.254),1.569,.084,'366582')
            cylinder((0,0,.273),1.488,.056,IVORY,.015,36)
        for j in range(3):
            with local(((j-1)*.844,.04,.304),.728,(1.033,1.04,1.129)):
                layers=[]
                for t in [-1,-.83,-.45,0,.45,.83,1]:
                    h=1-.828*t*t
                    layers.append([(.627*t,.329*t*t+.326*h*cos(a),
                                    .022+.305*h+.285*h*sin(a))
                                   for a in [i*2*pi/12 for i in range(12)]])
                k.loft(layers,'f5bf73',smooth=True)
                ball((0,-.069,.161),(.458,.274,.148),'c5782b',14)
                for i in [-2,-1,0,1,2]:
                    t=i*.389
                    ball((.626*t,.267*t*t-.038,.543-.439*t*t),(.119,.141,.159),
                         IVORY,10,rot=(0,.65*t,0))
                    ball((.621*t+.028,.26*t*t-.181,.461-.339*t*t),(.043,.037,.099),
                         'd68633',10,rot=(0,.65*t,0))


def postcard():
    with piece('Unzen • steam and a vermilion stamp',(0,0,0),(.72,.055,.12)):
        box((0,0,0),(3.928,2.944,.181),WOOD,.089)
        box((0,0,.088),(3.854,2.871,.139),IVORY,.046)
        box((0,.202,.174),(3.51,2.041,.041),SKY,.019)
        cylinder((-.99,.741,.222),.325,.062,GOLD,n=24)
        poly([(-1.75,-.793),(-1.75,-.205),(-.311,.697),(.943,-.444),
              (1.75,-.42),(1.75,-.794)],.211,.24,JADE)
        poly([(-.65,-.792),(.68,.395),(1.75,-.067),(1.75,-.796)],.243,.268,LEAF)
        box((0,-.487,.274),(3.499,.612,.036),'75bab0')
        for x in [-1.083,-.57,-.057]:
            stroke([(x+.099*cos(j*.603),-.53+j*.091,.339) for j in range(11)],.149,IVORY,rounded=True)
        for j in range(4):
            box((.385+j*.394,-.522,.33),(.119,.621,.071),WOOD)
        box((1.01,-.366,.402),(1.464,.138,.089),EDGE)
        with local((1.141,.831,.338),-.118):
            box((0,0,0),(.901,.973,.054),PAPER)
            for j in range(5):
                for d in [-1,1]:
                    cylinder((d*.435,.187*(j-2),.019),.082,.067,PAPER,n=12)
                    cylinder((.169*(j-2),d*.472,.019),.082,.067,PAPER,n=12)
            box((0,0,.042),(.724,.824,.057),RED)
            blossom((0,0,.102),.261,IVORY,GOLD)
        for j in range(11):
            box(((j-5)*.308,-1.122,.174),(.169,.186,.037),[RED,BLUE][j%2],rot=-.305)


def room_key():
    with piece('Unzen • solid brass room key',(0,0,0),(.865,-.029,-.684)):
        ring((0,.935,0),.573,.171,OCHRE,n=36)
        ring((0,.935,.081),.562,.143,GOLD,n=36)
        box((0,-.678,-.029),(.372,2.256,.243),OCHRE,.055)
        box((0,-.632,.072),(.338,2.181,.187),GOLD,.052)
        for y,w in [(.276,.625),(.054,.54),(-1.559,.961),(-1.029,.704)]:
            x=0 if y>0 else (w-.331)/2
            box((x,y,0),(w,.264,.281),OCHRE,.047)
            box((x,y,.092),(w-.026,.212,.186),GOLD,.043)
        box((-.063,-.741,.174),(.062,1.443,.019),PAPER,.008)
        ring((-.661,.978,.184),.418,.064,NAVY,(0,.783,0))
        with local((-1.089,.196,-.084),-.425):
            box((0,0,0),(1.008,1.585,.216),NAVY,.121)
            box((0,0,.095),(.947,1.492,.178),JADE,.098)
            ring((0,.543,.198),.087,.043,GOLD,n=18)
            cylinder((0,.543,.187),.068,.027,NAVY,n=18)
            blossom((0,-.129,.195),.382,IVORY,GOLD)


def basket():
    with piece('Unzen • woven bath basket',(0,0,0),.107):
        with local(scale=(1,.821,1)):
            cylinder((0,0,.073),1.178,.153,WOOD,.027,28)
            turn([(.092,1.128),(1.502,1.588),(1.54,1.457),(.132,1.034)],OCHRE)
            for i in range(7):
                h=.144+i*.197
                ring((0,0,h),1.105+.322*h,.113,HONEY if i%2 else 'edb769')
            for j in range(24):
                a=j*2*pi/24
                path=[]
                for i in range(7):
                    r=1.132+i*.064+.105*cos((j+i)*pi)
                    path.append((r*cos(a),r*sin(a),.143+i*.197))
                stroke(path,.088,'b66c31',rounded=True)
            ring((0,0,1.499),1.52,.148,WOOD)
            ring((0,0,1.569),1.552,.087,'edb96b')
            for d in [-1,1]:
                ball((d*1.562,0,1.484),.19,WOOD)
                ball((d*1.685,0,1.484),.097,GOLD)
            handle=[(1.571*cos(j*pi/24),0,1.493+1.538*sin(j*pi/24)) for j in range(25)]
            stroke(handle,.207,WOOD,rounded=True)
            stroke(handle[7:18],.258,HONEY,rounded=True)


def towel():
    with piece('Unzen • folded cotton bath towel',(0,0,0),-.297):
        # The visible end is a single thick roll. The loose flap falls over its front.
        box((0,.035,.236),(3.076,2.069,.421),BLUE,.176)
        box((0,.024,.307),(3.095,2.008,.426),'aedcd6',.187)
        box((0,.066,.641),(3.109,1.939,.457),IVORY,.189)
        box((0,.008,1.002),(3.133,2.183,.457),IVORY,.192)
        box((0,-1.051,.826),(2.801,.239,.698),IVORY,.098)
        for x in [-1.027,1.027]:
            for dx,r in [(-.14,.079),(.079,.212)]:
                box((x+dx,.026,1.23),(r,1.94,.042),TEAL,.017)
                box((x+dx,-1.169,.82),(r,.05,.595),TEAL,.019)
                stroke([(x+dx,-.919,1.232),(x+dx,-1.093,1.161),(x+dx,-1.163,1.092)],
                       (r,.06),TEAL)
        for i in range(12):
            beam((-.982+i*.178,-1.093,.511),(-.951+i*.178,-1.165,.296),.052,PAPER,round=True)
        blossom((0,-.081,1.282),.411,RED,GOLD)


def garden_photo():
    with piece('Tsuboya • garden hibiscus',(0,0,0)):
        for x,y,z,a in [(-1.473,.211,1.067,-.87),(-1.246,.462,1.579,-.373),
                        (-.866,.883,2.038,-.508),(.963,.598,1.476,.745),
                        (1.524,.336,1.074,1.02)]:
            ball((x,y,z),(.284,.177,.791),LEAF if a>0 else JADE,14,rot=(0,a,0))
        blossom((-1.075,.071,1.817),.667,'ec565a',GOLD,(1.117,0,.117))
        blossom((1.459,.103,1.272),.442,'ff9151',IVORY,(.934,0,.071))
    with piece('Tsuboya • compact camera',(.073,-.42,.893),-.174):
        box((0,0,0),(3.019,1.126,1.674),INK,.192)
        box((0,0,.526),(3.033,1.164,.584),'e7cd9c',.109)
        box((0,-.071,-.201),(3.027,1.097,.941),NAVY,.12)
        box((.027,0,.937),(1.131,1.083,.448),INK,.115)
        box((.027,-.567,.964),(.676,.065,.256),PAPER,.021)
        box((-.998,-.604,.486),(.501,.069,.279),INK,.042)
        cylinder((.976,0,.929),.268,.224,RED,.065,n=24)
        for i in [-.271,-.064,.145]:
            box((-1.214+i*.6,-.646,-.174),(.059,.078,.727),BLUE,.025)
        for y,r,c in [(-.658,.836,INK),(-.768,.777,'86b0ba'),(-.893,.654,INK),(-.973,.477,TEAL),(-1.038,.346,NAVY)]:
            cylinder((.208,y,-.048),r,.169,c,.026,32,rot=FACE)
        ball((.083,-1.164,.076),(.141,.033,.098),IVORY)
        ball((.381,-1.157,-.156),.055,SKY)


def pottery_tea():
    with piece('Tsuboya • lacquer saucer and green tea',(0,0,0)):
        cylinder((0,0,.163),1.386,.275,EDGE,.068,36,1.766)
        cylinder((0,0,.295),1.659,.078,RED,.027,36)
        ring((0,0,.302),1.686,.067,GOLD)
        cylinder((0,0,.426),.721,.236,NAVY,.052,32)
        turn([(.46,.576),(.55,.813),(.795,.994),(1.406,1.107),(1.998,1.131),
              (2.046,1.057),(1.99,.981),(1.661,.936),(.612,.033)],PAPER,40)
        ring((0,0,1.989),1.09,.084,NAVY)
        ring((0,0,.758),.981,.058,TEAL)
        cylinder((0,0,1.893),1.024,.043,'99b338',n=36)
        ball((-.453,-.366,1.924),(.273,.106,.014),'e4ed75',16)
        # The kiln's dotted cobalt floral motif, with no visible print or lettering.
        for i in range(7):
            a=2*pi*i/7
            with local(rot=a):
                blossom((0,-1.067,1.39),.368,TEAL,NAVY,(1.345,0,0))
                ball((.421,-.999,1.213),(.077,.075,.094),HONEY,10)
        for x,z0 in [(-.331,2.137),(.284,2.283)]:
            stroke([(x+.115*sin(i*.471+x),.067,z0+i*.07) for i in range(13)],
                   .118,'fff0c8',rounded=True)


def genkan():
    with piece('Tsuboya • wooden entry step and slippers',(0,0,0),-.054):
        box((0,0,.089),(3.837,2.331,.194),EDGE,.097)
        box((0,.757,.269),(3.81,.795,.401),WOOD,.043)
        for j in range(7):
            box(((j-3)*.537,.758,.456),(.514,.771,.091),'d39251',.021)
        for x in [.872,1.453]:
            with local((x,-.429,.213),.098):
                ball((0,0,.025),(.267,.539,.085),NAVY,18)
                ball((0,0,.095),(.239,.489,.077),PAPER,18)
                ball((0,.164,.155),(.26,.374,.185),JADE,16)
                box((0,-.041,.277),(.435,.125,.048),SKY,.026)
    with piece('Tsuboya • leather suitcase',(-.515,-.06,.194),.146):
        for d in [-1,1]:
            ball((d*.796,0,.168),.176,INK,14)
        box((0,0,1.366),(2.304,1.118,2.253),'d9743a',.182)
        box((0,0,1.486),(2.223,1.149,1.764),'ec8649',.099)
        for d in [-1,1]:
            x=d*.696
            box((x,0,1.368),(.226,1.187,2.308),EDGE,.076)
            box((x,-.593,1.778),(.336,.112,.311),GOLD,.044)
            box((x,-.649,1.778),(.191,.044,.148),WOOD,.019)
            cylinder((d*.441,.169,2.821),.087,.821,BLUE,n=14)
            box((d*.983,-.501,.489),(.303,.204,.282),WOOD,.068)
        box((0,.167,3.239),(1.111,.26,.201),EDGE,.074)
        with local((0,-.635,1.204),(0,-.17,0)):
            box((0,0,0),(.765,.089,.712),PAPER,.069)
            blossom((0,-.063,0),.251,JADE,GOLD,FACE)


def build(chapter, index):
    options = {
        'hakata': (onigiri, ramen, dumplings),
        'unzen': (postcard, room_key, basket, towel),
        'naha': (garden_photo, pottery_tea, genkan),
    }
    options[chapter][index]()
