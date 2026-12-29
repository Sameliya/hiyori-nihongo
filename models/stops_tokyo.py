"""Tokyo, 93–100. Small everyday encounters for the last pages of the journal."""
from math import cos, sin, pi, radians

import haru
import kit as k
import letters
import rail
from kit import ball, beam, box, cylinder, frustum, local, piece, poly, stroke
from letters import BLUE, INK, PAPER, RED, WOOD
from mementos import arc, cut, disk, line, pencil, seal

MILK = 'fff8df'
BRASS = 'efab49'
SUN = 'ffd56b'
TEAL = '26706b'
MINT = '95c9ad'
CHERRY = 'bd3541'
NAVY = '273e57'
OAK = 'c78152'
HONEY = 'e7ad72'
PLUM = '743d50'
LEAF = '5b915b'
FACE = (pi / 2, 0, 0)


def woodgrain(length, front, back, colors):
    with piece('Oiled boards'):
        for i in range(back-front):
            box((0, i+front+.5, -.12), (length, .996, .24), colors[i % len(colors)], .012)
            for j in range(4):
                box((k.u(-4, 4), i+front+k.u(.1, .9), .003),
                    (k.u(.25, 1.4), .014, .006), colors[(i+j+1) % len(colors)])


def watch(at, r, edge=TEAL):
    with piece('Wall clock', at, FACE, r):
        disk(0, 0, 0, 1, edge, .17)
        disk(0, 0, .17, .87, MILK)
        for n in range(12):
            with local(rot=n*pi/6):
                box((0, .72, .22), (.052, .17, .024), NAVY)
        line([(-.34, .37), (0, 0), (.61, .26)], .23, .078, NAVY)
        disk(0, 0, .27, .09, RED)


def cup(at, size, color):
    with piece('Stoneware and tea', at, -.3, size):
        disk(0, 0, .01, 1.12, color, .095)
        disk(0, 0, .11, .99, PAPER)
        arc(0, 0, .145, .88, .03, color)
        cylinder((0, 0, .53), .52, .8, color, .065, 36, .74)
        disk(0, 0, .91, .705, MILK)
        disk(0, 0, .95, .625, '733621')
        arc(.08, .02, .99, .47, .055, HONEY, 16, 82)
        stroke([(.65+.37*cos(a*pi/20), 0, .6+.31*sin(a*pi/20)) for a in range(-11, 12)],
               .125, color, rounded=True)


def phone():
    with piece('Bakélite rotary handset', (-1.54, .12, .02), -.22):
        box((.17, .05, .014), (3.66, 2.57, .025), '95563d', .012)
        box((0, 0, .15), (3.4, 2.38, .23), INK, .105)
        frustum((0, 0, .2), (3.63, 2.52), (3.23, 2.22), .48, RED, .15)
        box((0, .24, .96), (3.12, 1.54, .88), CHERRY, .22)
        with local((0, -.38, 1.08), (.48, 0, 0)):
            box((0, 0, -.114), (3.19, 1.99, .44), RED, .18)
            disk(0, 0, .108, .90, '812e34', .095)
            disk(0, 0, .20, .83, PAPER, .06)
            disk(0, 0, .265, .773, NAVY, .05)
            for j in range(10):
                a = .14 + j*.535
                x, y = cos(a)*.604, sin(a)*.604
                disk(x, y, .318, .117, HONEY)
                disk(x-.012, y-.014, .354, .091, MILK)
            disk(0, 0, .32, .385, BRASS)
            disk(0, 0, .36, .319, MILK)
            disk(0, 0, .4, .242, TEAL)
            box((.71, -.42, .395), (.39, .11, .09), 'c1c7c6', .024, -.39)
        for x in [-1.45, 1.45]:
            box((x*.66, .68, 1.53), (.28, .56, .53), RED, .12)
            cylinder((x, .67, 1.83), .564, .54, RED, .1, 32, .409)
            cylinder((x, .67, 1.57), .55, .15, '9e302b', .047, 32)
            ball((x, .67, 2.025), (.414, .392, .213), 'f65f41', 20)
        path = k.loop([(-1.54, .67, 1.93), (-.87, .67, 2.1), (.87, .67, 2.1), (1.54, .67, 1.93)], 7, False)
        k.spine(path, .52, -.16, .345, 'ee5035', b=.09)
        stroke([(-1.72, .78, 1.94), (-2.11, .74, 1.84), (-2.24, .68, 1.51)], .12, NAVY, rounded=True)
        # One continuous telephone cord.
        coil = [(-2.24+.102*cos(t*.57), .68+.102*sin(t*.57), 1.51-.013*t) for t in range(107)]
        stroke(coil, .063, NAVY, rounded=True)
        stroke(k.loop([coil[-1], (-2.27, -.27, .088), (-1.98, -.89, .095), (-1.43, -.8, .3)], 5, False),
               .097, NAVY, rounded=True)


def counter():
    woodgrain(15, -7, 3, [HONEY, 'e2a66a', 'e9af75'])
    with piece('Service window and files'):
        box((0, 3.23, 1.76), (12, .15, 6), '9cc5ba')
        box((0, 3, .175), (12, .53, .35), TEAL)
        for z in [.42, 2.05]:
            box((-2.06, 2.8, z), (5.4, .7, .13), WOOD)
        for i in range(10):
            x = -4.3+i*.48
            h = 1.25+.15*sin(i*3.4)
            box((x, 2.72, .48+h/2), (.445, .68, h), [TEAL, BLUE, 'c87944', '668880'][i%4], .027)
            box((x, 2.36, 1.21), (.31, .03, .47), PAPER, .013)
            cylinder((x, 2.36, .74), .069, .035, INK, n=16, rot=FACE)
        for x in [1, 4.09]:
            box((x, 2.56, 1.5), (.23, .36, 4), BLUE)
        for z in [.61, 2.43]:
            box((2.55, 2.56, z), (3.1, .4, .115), BLUE)
    watch((2.54, 2.85, 1.447), .641)
    phone()
    with piece('Two weeks folded into a receipt', (1.202, -1.536, .05), .18):
        box((0, 0, .045), (3.8, 3.12, .082), TEAL, .04)
        for i in range(3):
            with local(((i-1)*1.09, 0, .25), (0, .213*(-1)**i, 0)):
                box((0, 0, 0), (1.11, 2.8, .05), MILK if i != 1 else 'ffebbc')
                box((0, .999, .031), (.85, .16, .014), '7dbdb8')
                for j in range(4):
                    box((.066, .58-.446*j, .03), (.67, .024, .014), '95abaf')
                    box((-.365, .66-.446*j, .03), (.135, .135, .016), '7e949a')
                    box((-.365, .66-.446*j, .04), (.083, .083, .012), MILK)
        with local((.95, -.85, .315), (0, .213, 0)):
            arc(0, 0, .022, .33, .054, RED)
            arc(0, 0, .025, .212, .03, RED)
    with piece('Vermilion seal and open ink pad', (1.49, 1.26, 0), .07):
        box((0, 0, .15), (1.45, 1.06, .3), NAVY, .1)
        box((0, 0, .32), (1.26, .85, .08), 'a62f30', .037)
        box((0, 0, .55), (.91, .76, .42), OAK, .053)
        box((0, 0, .415), (.94, .76, .111), PLUM, .035)
        cylinder((0, 0, .976), .245, .54, '803747', .05, 24, .17)
        ball((0, 0, 1.34), (.414, .379, .332), '943430', 22)
        cylinder((0, 0, .8), .269, .09, BRASS, .025, 24)
    pencil(3.589, -1.36, .14, 2.37, 68)
    cup((3.619, 1.23, .012), .601, '367595')
    return 34, .87


def star(p, r, color, angle):
    with local(p, angle, r):
        cut([(cos(.5*pi+j*pi/5)*(.49 if j%2 else 1), sin(.5*pi+j*pi/5)*(.49 if j%2 else 1))
             for j in range(10)], 0, color, .094)


def notebook(at, scale, angle, cover):
    with piece('Clothbound field diary', at, angle, scale):
        box((.094, .036, .01), (3.39, 4.14, .064), '503831', .027)
        for z in [.068, .43]:
            box((0, 0, z), (3.31, 4.13, .108), cover, .046)
        for i in range(5):
            box((.012, 0, .134+i*.059), (3.105, 3.97, .059), MILK if i%2 else 'e4c192', .021)
        box((-1.48, 0, .245), (.385, 4.12, .51), cover, .124)
        for y in [-1.87, 1.87]:
            box((-1.49, y, .25), (.38, .084, .52), BRASS, .029)
            for x in [-1.23, 1.43]:
                box((x, y, .496), (.14, .14, .032), BRASS, .013, .785)
        for x in [-1.295, 1.344]:
            box((x, 0, .49), (.029, 3.83, .018), BRASS)
        for y in [-1.794, 1.794]:
            box((.045, y, .49), (2.59, .025, .018), BRASS)
        cut([(.23,-1.96),(.23,-2.41),(.408,-2.27),(.59,-2.41),(.59,-1.96)], .28, RED)
        # Cloth cover with a mountain, rising sun and waves in coloured foil.
        disk(0, 0, .495, 1.12, BRASS)
        disk(0, 0, .54, 1.035, MINT)
        disk(.383, .47, .59, .35, RED)
        cut([(-1,-.296), (-.66,-.06), (-.28,.53), (-.05,.53), (.3,.04), (.945,-.343)], .63, BLUE)
        cut([(-.56,.095),(-.28,.53),(-.05,.53),(.21,.155),(.04,.189),(-.068,.074),(-.22,.21),(-.36,.145)], .67, MILK)
        for j in range(3):
            y = -.43-j*.192
            w = .841-.134*j
            line([(-w,y),(-w*.29,y+.035),(0,y),(w*.52,y+.04),(w,y)], .63, .064, TEAL)
        for y in [1.48,-1.47]:
            with local((0,y,.5),0,.174):
                for j in range(5):
                    with local(rot=2*j*pi/5):
                        ball((0,.53,0),(.31,.54,.11), SUN)


def reading_room():
    woodgrain(14, -6, 6, [WOOD, '8f5943', '995f3e'])
    with piece('Woven reading mat', (.23, .02, 0), -.06):
        box((0, 0, .049), (10, 6.26, .088), TEAL, .035)
        for side in [-1,1]:
            for g in [2.858, 2.945]:
                box((0, g*side, .10), (10,.024,.02), MINT)
            for j in range(30):
                box((-5+j*.33, side*3.108, .098), (.14, .046, .018), PAPER)
    notebook((-.93, .04, .13), 1.17, .22, NAVY)
    with piece('Sealed reading copies', (2.331, .215, .18), -.314):
        for index,color in enumerate([OAK, 'e7ab62', 'ffd291']):
            with local((0,index*.227-.21,index*.14),index*.063):
                box((0,0,0),(2.878,3.774,.135),color,.036)
        with local((0,.227,.382), .126):
            cut([(-1.403,1.85),(0,.514),(1.403,1.85)],0,'d99253')
            cut([(-1.403,1.87),(0,.681),(1.403,1.87)],.042,'ffdfa3')
            seal(0,.726,.103,.407,CHERRY)
            for i in range(3):
                box((-.41,-.358-.263*i,.011), (1.36-i*.106,.034,.023), 'b2805e')
            box((.833,-1.169,.05),(.684,.756,.082), MILK)
            box((.833,-1.169,.11),(.576,.648,.067), '83baba')
            star((.833,-1.169,.17),.258,SUN,0)
    cup((-3.889, 2.039, .156), .602, 'cb6243')
    pencil(-3.461, -1.107, .253, 2.86, 111)
    with piece('Die cut foil stars'):
        for x,y,r,z in [(-.27,2.76,.301,.17),(.826,-2.27,.35,.16),(2.403,-2.77,.19,.157),(-3.8,-2.74,.291,.18),(4.14,.267,.212,.17)]:
            star((x,y,z),r,SUN,-x)
    return 59, .37


def recorder():
    with local((0,0,-.188)):
        letters.setting('crossing')
    with piece('View across the crossing', (0, 3.95, .465), -.035):
        box((0,0,-.177),(16,2.056,.4),'717882')
        for i in range(3):
            rail.carriage((i-1)*3.95, '298b79', 'd4c5aa', 'ffebc5')
        for x in [-.41, 3.82]:
            box((x,-.763,1.71),(.083,.087,3.61),BLUE)
            box((x,-.616,2.63),(.746,.456,.076),NAVY)
        box((0,-.763,2.372),(14,.024,.028),INK)
    with piece('Yellow striped signal', (-2.72, 1.86, -.291)):
        cylinder((0,0,2.13),.117,4.26,INK,n=12)
        for j in range(7):
            cylinder((0,0,.38+j*.55),.128,.317,SUN,n=12)
        for side in [-1,1]:
            with local((0,-.16,3.26),(0,side*.91,0)):
                box((0,0,0),(.168,.084,1.88),SUN,.023)
                for z in [-.68,.68]:
                    box((0,-.06,z),(.17,.044,.27),NAVY)
            x=side*.307
            cylinder((x,-.17,2.363),.298,.34,INK,.034,24,rot=FACE)
            cylinder((x,-.345,2.36),.193,.069,'+ff4830' if side<0 else '852937',.019,24,rot=FACE)
            ball((x-.075,-.395,2.418),.051,'+ffd2b0')
        beam((-3,-.52,1.14),(9,-.52,1.14),.09,NAVY)
        for i in range(16):
            x=-2.94+i*.76
            box((x,-.52,1.14),(.39,.10,.10),SUN)
    with piece('Workshop window'):
        for x in [-4.04, 3.65]:
            box((x, 1.17, 2.8), (.27,.45,6),WOOD)
        box((0,1.13,.689),(12,.46,.33),OAK)
        box((0,1.12,4.09),(12,.43,.22),WOOD)
        box((0,1.16,.16),(12,.29,.65), 'aa6545')
    woodgrain(15, -6, 1, ['90583e', 'ab6841', '9e5b3a'])
    with piece('Reel to reel field recorder', (.426, -.98, 0), -.113):
        box((.136,.04,.048), (4.476,1.65,.083),'6d4036', .032)
        box((0,0,1.26), (4.18,1.24,2.52), '75382e', .123)
        box((0,-.115,1.35), (3.96,1.295,2.488), 'b07754', .089)
        box((0,-.777,1.379), (3.74,.105,2.215), NAVY,.072)
        box((0,-.86,1.738), (3.6,.067,1.422), 'd7caab', .032)
        with local((0,-.898,1.728), FACE):
            line([(-1.54,0),(-.55,-.68),(.55,-.68),(1.54,0)],.08,.041,INK)
            for side in [-1,1]:
                x=.89*side
                disk(x,0,.022,.72,INK,.139)
                disk(x,0,.167,.675,'a8c0bd',.056)
                disk(x,0,.239,.57,'d6daca')
                for i in range(3):
                    a=i*2*pi/3+side*.36
                    disk(x+.339*cos(a),.339*sin(a),.286,.156,BLUE)
                disk(x,0,.303,.139,OAK)
                disk(x,0,.35,.081,'f6f1d9')
            box((0,-.536,.20),(1.16,.316,.29),BLUE,.046)
            box((0,-.503,.357),(.744,.106,.085),PAPER,.021)
        for dx in [-1.45,-.87]:
            cylinder((dx,-.95,.628), .205,.258,'acc4bd',.024,24,rot=FACE)
            box((dx,-1.084,.695),(.037,.03,.157),INK)
        for i in range(5):
            box((-.298+i*.303,-.89,.574),(.252,.23,.36),[RED, MILK, MILK, MILK, MINT][i],.028)
        for i in range(5):
            box((1.412,-.881,.515+i*.083),(.51,.07,.028),'89a59f')
        for side in [-1,1]:
            box((side*1.19,.05,2.72),(.177,.27,.536),INK,.06)
        box((0,.05,2.994),(2.564,.293,.224),NAVY,.076)
    with piece('One leather boot', (-3.062,-1.37,0),.216):
        for z, hue, ry in [(.159,INK,.6),(.24,BRASS,.59),(.39,'a54632',.579)]:
            ball((0,0,z),(1.084,ry,.178),hue,24)
        ball((-.22,0,.638),(.695,.538,.479),'9b432a',18)
        ball((.446,0,.564),(.713,.493,.324),'c65f3a',24)
        cylinder((-.425,0,1.198),.559,1.05,'b25536',.065,24,.506)
        cylinder((-.425,0,1.682),.542,.146,'723f32',.03,24)
        cylinder((-.425,0,1.754),.44,.038,INK,n=24)
        for i in range(4):
            x,z=.195-.09*i, .855+i*.193
            beam((x,-.419,z),(x,.426,z),.076,PAPER,round=True)
            ball((x,-.42,z),.073,SUN)
        box((-.898,0,1.761),(.113,.249,.468),WOOD,.028)
    with piece('Bodkin and waxed linen', (3.503,-1.925,0)):
        cylinder((0,0,.566),.398,1.112,PAPER,n=26)
        for z in [.13,1.1]:
            cylinder((0,0,z),.49,.152,HONEY,.035,26)
        for j in range(9):
            cylinder((0,0,.245+.09*j),.413,.064,'edb25c',.015,n=22)
        cylinder((0,0,1.19),.14,.02,WOOD,n=22)
        stroke(k.loop([(0,-.427,.43),(-.076,-.72,.033),(-.91,-1.015,.036),
                       (-1.436,-.74,.04),(-1.82,-1.3,.035),(-2.7,-1.47,.04)], 5, False),.054,SUN,rounded=True)
    return 19, 1.13


def etched_hand(side):
    # Original raised copperplate motif, thumb toward the centre of the sheet.
    with local((side*.858,-.72,0), -side*.133):
        box((0,-.552,.145),(.692,.735,.074),NAVY,.02)
        for i in range(6):
            box((-.265+.105*i,-.554,.19),(.027,.7,.033),MINT)
        box((0,-.218,.204),(.789,.198,.051), 'db845a',.017)
        fingers = [.53,.8,.901,.682]
        for i,h in enumerate(fingers):
            x = side*(.293-.195*i)
            a, b = (x,.36,.177), (x*1.43,h+.294,.177)
            beam(a,b,.184,WOOD,round=True)
            ball(b,.093,WOOD)
            c=(x*1.43,h+.292,.214)
            beam((x,.36,.215),c,.158,HONEY,round=True)
            ball(c,.08,HONEY)
        beam((-side*.18,.1,.184),(-side*.635,.484,.184),.244,HONEY,round=True)
        ball((-side*.636,.484,.184),.122,HONEY)
        ball((0,.172,.182),(.422,.483,.132),HONEY,22)
        line([(-side*.332,.292),(-side*.176,.23),(-side*.094,.10)], .308,.028,WOOD)
        line([(side*.229,.379),(0,.358),(-side*.123,.421)],.312,.025,WOOD)


def gallery():
    woodgrain(16, -6, 4, ['e1aa74','dfa46e','e7b17d'])
    with piece('Intaglio room'):
        box((0,3,2), (13,.22,7), 'ede2c7')
        box((0,2.82,.187),(12,.19,.378),OAK)
        for x in [-4.25, .934, 4.273]:
            box((x,2.823,2.56),(.061,.08,5.12), 'c5b495')
        for i in range(2):
            x=1.942+1.404*i
            with local((x,2.78,2.834), FACE):
                box((0,0,0),(1.181,1.459,.106),WOOD)
                box((0,0,.064),(1.068,1.348,.051),MILK)
                box((0,0,.107),(.874,1.178,.055), TEAL if i else PLUM)
                disk(0,.135,.141,.271, BRASS if i else MILK)
                for j in range(3):
                    line([(-.415,-.374+j*.108),(-.105,-.242+j*.107),(.412,-.38+j*.117)],.204,.038, 'cf6943' if i else MINT)
    with piece('Copperplate with two hands', (-1.692, 1.89, 2.189), FACE):
        for w,h,z,depth,hue in [(4.738,3.775,0,.24,INK),(4.589,3.63,.13,.056,BRASS),(4.435,3.49,.184,.036,WOOD),
                                  (4.27,3.32,.217,.032,MILK),(3.819,2.931,.249,.024,'ab643e'),(3.733,2.853,.274,.034,'78b7ad')]:
            box((0,0,z),(w,h,depth),hue,.012)
        with local((0,.2,.308),0,.84):
            box((0,0,0),(2.43,1.63,.079),PAPER,.013)
            for side in [-1,1]:
                etched_hand(side)
                for i in range(6):
                    x=side*(1.423+i*.102)
                    box((x,.146,.016),(.026,2.15-i*.18,.033), '518481',rot=-side*.142)
    with piece('Low velvet stanchions'):
        for x in [-4.067,.707]:
            cylinder((x,.14,.071),.277,.143,BRASS,.03,n=24)
            cylinder((x,.14,.525),.059,1.047,BRASS)
            ball((x,.14,1.1),.153,SUN)
        stroke([(i*.2387-4.067,.14,.637+.00426*(i-10)**2) for i in range(21)],.09,CHERRY,rounded=True)
    with piece('Oval rug'):
        ball((2.19,-1.22,.03),(2.471,1.691,.058),MINT,32)
        ball((2.19,-1.22,.066),(2.304,1.539,.063),TEAL,32)
    with local((2.043,-1.19,1.798),-.518,1.195):
        haru.body()
        haru.head()
    with piece('Paw study on a little easel',(-1.334,-1.816,.031),(.969,0,-.135)):
        for x in [-.799,.799]:
            box((x,.96,0),(.091,2.161,.094),WOOD,.02)
        box((0,.966,.085),(2.233,1.787,.132),WOOD,.032)
        box((0,.966,.166),(2.107,1.66,.073), MILK,.023)
        for side in [-1,1]:
            with local((side*.464,.942,.209),-.245*side):
                ball((0,-.09,.026),(.316,.244,.039),OAK)
                for i in range(4):
                    ball(((i-1.5)*.217,.221+.137*sin(i*pi/3),.034),(.093,.123,.036),WOOD,12)
        box((0,.071,.188),(2.47,.134,.307),HONEY,.014)
    return 16, 1.676


def blossoms(at, size=1, angle=0):
    with piece('Roses, daisies and wrapping', at, angle, size):
        for i in range(13):
            t=i*2*pi/13
            x,y,z = 1.091*cos(t), .646*sin(t), 1.313+.336*sin(t)
            beam((0,0,.325),(x,y,z),.043,TEAL)
            ball((x,y,z),(.157,.116,.486),[TEAL,LEAF,'b2c968'][i%3],10,False,rot=(-.18,.912*cos(t),.4*sin(t)))
        cylinder((0,0,.52),.388,.92,'bb7046',.021,12,.278)
        cylinder((0,0,1.044),.261,.93,MILK,.014,10,.957)
        for side in [-1,1]:
            with local((side*.19,-.358,.708),(.34,side*.443,side*.221)):
                ball((side*.182,0,.073),(.298,.124,.147),RED)
                box((side*.211,.009,-.192),(.158,.078,.57),CHERRY,.01, (0,-side*.416,0))
        ball((0,-.402,.72),.131,'ff8058')
        for j,(x,y,z,color) in enumerate([
                (-.933,.136,1.67,'fb9979'),(-.592,.216,2.055,CHERRY),(-.107,.365,2.177,MILK),
                (.396,.32,2.306,RED),(.873,.269,1.839,'ffda69'),(-.341,-.481,1.875,SUN),
                (.052,-.238,1.792,RED),(.543,-.492,1.836,'ff9cb2'),(.797,-.44,1.509,MILK),
                (-.778,-.383,1.481,PAPER),(-.276,-.798,1.394,'ff8d79'),(.234,-.793,1.548,CHERRY)]):
            beam((.16*x,.04,1.105),(x,y,z),.054,LEAF)
            with local((x,y,z),(1.208,-.27*x,.582*x),.968 if j%2 else .873):
                for i in range(7):
                    with local(rot=i*2*pi/7):
                        ball((0,.189,.018),(.143,.226,.105),color,10,True,(.159,0,.345))
                ball((0,0,.115),(.177,.177,.109), 'ea8a26' if color in [MILK,PAPER,SUN] else SUN,10)


def bathhouse():
    letters.setting('bathhouse',night=True)
    with piece('Tiles, steam and a final evening', (1.034,0,0)):
        box((0,2.57,2.716),(13,.42,5.6),'dfbc8e')
        for i in range(23):
            for j in range(3):
                box((i*.43-4.71,2.315,.209+j*.42),(.416,.084,.404),['398487','58a4a3','77c0b2'][(i+j)%3])
        box((0,2.242,1.293),(10,.109,.09),TEAL)
        box((0,1.87,3.836),(10.98,1.228,.236),WOOD)
        for i in range(31):
            cylinder((i*.333-5,1.588,4.065), .171,1.929,NAVY,.024,12,rot=(1.876,0,0))
        for x in [-3.196,3.196]:
            box((x,2.123,2.414),(1.71,.235,1.916),WOOD)
            for i in range(4):
                for j in range(3):
                    box((x-.583+.39*i,1.987,1.841+.578*j),(.33,.067,.505),'+ffba60')
        for x in [-2.006, 2.006]:
            box((x,2.062,1.928),(.245,.524,3.839),'743e35')
        box((0,2.216,1.76),(3.81,.36,3.511),INK)
        for j in range(16):
            x=(j-7.5)*.23
            box((x,1.923,1.806),(.168,.146,3.534),'+ffdfa2')
        box((0,1.408,.143),(4.438,1.46,.285),'908280',.056)
        box((0,1.423,.356),(4.207,1.041,.162), 'ceac86',.041)
        cylinder((0,1.43,3.534),.062,4.71,OAK,n=18,rot=(0,pi/2,0))
        for i in range(5):
            x=(i-2)*.762
            with local((x,1.361,2.65),(.031*cos(i*3),.024*sin(i*2),.034*sin(i))):
                box((0,0,0),(.741,.117,1.778), '384e7d' if i%2 else '304778',.034)
                box((0,-.066,-.781),(.695,.027,.038),'d2bf96')
                for offset in [-.248,.248]:
                    box((offset,0,.901),(.112,.16,.261),BLUE)
        # A graphic bowl of steaming water, built from enamel strips on the curtain.
        with local((0,1.236,2.679),FACE):
            arc(0,-.168,.018,.792,.092,PAPER,183,357,.493)
            line([(-.762,-.168),(.762,-.168)],.02,.057,PAPER)
            for i in range(3):
                stroke([((i-1)*.357+.067*sin(j*.56),-.042+j*.055,.055) for j in range(12)],
                       .088,PAPER,rounded=True)
        for x in [-2.275, 2.275]:
            beam((x,1.009,3.748),(x,1.009,3.287),.058,INK)
            letters.lamp((x,1.019,2.861),1.468)
        for x in [-4.181,4.181]:
            for j in range(2):
                beam((x+j*.169,1.071,.08),(x+j*.169,1.071,4.17),.155,WOOD)
    with piece('Bath house bench'):
        for x in [-2.93,2.93]:
            box((x,-1.46,.439),(.242,1.459,.878),WOOD,.053)
        for j in range(4):
            box((0,-2.201+j*.505,.957),(7.092,.496,.177),OAK,.045)
        for i in range(2):
            with local((1.837+i*.625,-2.36,.107),.268):
                box((0,0,.037),(.513,1.03,.184),PAPER,.07)
                stroke([(-.215,0,.163),(0,.322,.315),(.215,0,.163)],.091,CHERRY,rounded=True)
    blossoms((-1.177,-1.486,1.058),1.217,.085)
    with piece('Guest album tied with ribbon', (1.695,-1.516,1.064),-.084):
        for i in range(4):
            box((0,0,.14+i*.152),(2.086,1.458,.159), 'cd714f' if i in [0,3] else MILK,.043)
        box((0,0,.396),(.26,1.496,.69),'b72e37',.036)
        box((0,0,.414),(2.117,.231,.688),'db463e',.036)
        for side in [-1,1]:
            with local((side*.239,0,.835),side*.428):
                arc(0,0,.036,.286,.124,RED,0,360,.635)
        ball((0,0,.943),.15,SUN)
    with piece('Cypress wash bucket',(-3.159,-1.414,1.063)):
        cylinder((0,0,.418),.52,.837,'dea95f',.038,18,.622)
        for z in [.18,.693]:
            cylinder((0,0,z),.555+z*.113,.074,BLUE,n=18)
        disk(0,0,.824,.535,WOOD)
        for j in range(2):
            box((.006,0,.935+.127*j),(.889,.786,.17),MINT if j else MILK,.064, .07*j)
    return 13, 1.88


def paper_boat(at, scale, angle, color, inner, sail):
    # Two inverted folds form a raised central peak. Each side of the hull
    # folds across a ridge, changing both the face normal and the pigment.
    with piece('Folded boat', at, angle, scale):
        for side in [-1,1]:
            p = [(-2.273,0,1.089),(-1.168,.33*side,.073),(1.176,.33*side,.073),
                 (2.273,0,1.089),(.151,.721*side,.969),(-.393,.616*side,.526)]
            faces = [(0,1,5,4),(1,2,5),(2,3,4,5)]
            if side>0:
                faces=[tuple(reversed(f)) for f in faces]
            k.mesh(p, faces, [color,inner,color])
            stroke([p[0],p[4],p[3]],.042,inner)
            stroke([p[1],p[5],p[4]],.031,inner)
            for sign in [-1,1]:
                a,b,c=(0,0,2.426),(sign*1.386,0,.75),(0,.361*side,.795)
                k.mesh([a,b,c],[(0,1,2)] if sign*side<0 else [(2,1,0)],sail if sign<0 else PAPER)
        box((0,0,.076),(2.347,.663,.041),inner)


def boat_table():
    with piece('Community room'):
        box((0,4.081,1.637),(12,.19,5.27),'b0d8d4')
        for i in range(8):
            x=i*1.5-5.06
            ball((x,3.767,.551),(.958,.641,.837),[MINT,'7bae91','679969'][i%3],10,False)
        for x in [-3.957,-.377,3.178]:
            box((x,3.487,1.467),(.136,.228,5),MILK)
        for z in [.737,2.061]:
            box((0,3.429,z),(12,.242,.139),MILK)
        for side in [-1,1]:
            x=2.74*side
            for i in [-1,1]:
                cylinder((x+i*.836,2.76,.543),.116,2.713,WOOD)
            box((x,2.769,1.487),(1.957,.281,.949),'cf7846',.132)
            box((x,2.605,1.508),(.684,.054,.158),WOOD,.027)
    woodgrain(14,-7,2,['f3ca86','eabc7f','f2c483'])
    with piece('Paper river and fish'):
        path = k.loop([(-6,.955,.038),(-3.856,.522,.038),(.266,-.136,.038),(2.804,.154,.038),(6,-.36,.038)],6,False)
        k.spine(path,2.75,.006,.031,MILK)
        k.spine(path,2.55,.043,.034,'49afbc')
        for x,y in [(-3.635,.09),(2.886,-.664),(3.618,.676),(-1.882,.746),(1.078,-1.096)]:
            for j in range(2):
                stroke([(x+i*.084,y+j*.161+.038*sin(i*.76),.115) for i in range(8)],.041,MILK,rounded=True)
        for x,y,size in [(-3.18,-.445,.61),(3.22,-.177,.777)]:
            with local((x,y,.138),.086,size):
                ball((0,0,0),(.517,.24,.036),RED,14)
                cut([(-.34,0),(-.75,-.21),(-.75,.224)],0,RED)
                disk(.269,.07,.044,.041,INK)
        ball((0,-.333,.116),(1.836,.555,.018),TEAL,16)
    paper_boat((-.073,-.247,.154),1.174,-.148,'eb583f','ae3641','fffadf')
    with piece('Folded sheets',(-3.045,-2.277,.089),.198):
        for j,hue in enumerate([NAVY,TEAL,RED,SUN,'f2906d']):
            box((-.054*j,.026*j,.039*j),(1.827,1.847,.036),hue,.008,j*.091)
        cut([(-1.146,-.512),(.565,-.636),(-.285,.613)],.238,PAPER)
    with piece('Child scissors',(2.756,-2.067,.082),-.429):
        for side in [-1,1]:
            with local((0,0,.083 if side<0 else .018),.19*side):
                cut([(-1.735,0),(-1.55,-.07),(.638,-.091),(.625,.095)],0,'849eac',.057)
                arc(.911,side*.133,.045,.366,.136,TEAL,0,360,.721)
        disk(0,0,.151,.109,BRASS)
    pencil(.085,-2.778,.139,2.655,6)
    return 37, 1.025


def parasol(x, y):
    with piece('Canvas shade with scalloped hem', (x,y,0)):
        cylinder((0,0,.143),.391,.274,BLUE,.054,24)
        cylinder((0,0,1.922),.066,3.8,WOOD)
        for j in range(16):
            def rim(i,r,z):
                a=(j+i)*pi/8
                return (r*cos(a),r*sin(a),z)
            hue=RED if j%2 else PAPER
            p=[rim(0,2.147,2.994),rim(.5,2.175,2.968),rim(1,2.147,2.994),rim(0,0,3.853),
               rim(0,2.147,2.872),rim(.5,2.175,2.646),rim(1,2.147,2.872)]
            k.mesh(p,[(0,1,3),(1,2,3),(0,4,5,1),(1,5,6,2)],hue)
            beam(rim(0,.019,2.64),rim(0,1.72,3.109),.042,WOOD)
        ball((0,0,3.865),.112,BRASS)
        ball((.22,.04,.059),(2.223,1.709,.041),'bca084',32)


def child(x,y):
    with piece('Stopping to rest', (x,y,.755), -.18):
        skin='f4b388'
        for side in [-1,1]:
            x=.163*side
            beam((x,-.211,-.025),(x,-.411,-.479),.193,skin,round=True)
            ball((x,-.426,-.494),(.137,.201,.128),RED)
            ball((x,-.443,-.557),(.145,.203,.067),MILK)
            ball((x,-.113,.058),(.171,.282,.154),NAVY)
            beam((side*.239,0,.426),(side*.289,-.227,.186),.142,skin,round=True)
            ball((side*.288,-.227,.186),.105,skin)
        cylinder((0,0,.358),.333,.482,'d1523e',.049,19,.216)
        box((0,.232,.376),(.596,.342,.716),TEAL,.092)
        ball((0,0,.94),(.415,.342,.441),'523735',20)
        ball((0,-.117,.912),(.378,.342,.36),skin,20)
        for s in [-1,1]:
            ball((s*.33,-.13,1.061),(.117,.225,.253),'57342f')
            ball((s*.15,-.44,.916),(.038,.024,.052),INK)
            ball((s*.22,-.404,.844),(.072,.018,.037),'e27a58')
            beam((s*.204,-.127,.562),(s*.146,-.278,.223),.068,TEAL)
        stroke([(-.062,-.467,.834),(0,-.47,.811),(.058,-.468,.837)],.018,INK)
        ball((0,0,1.305),(.445,.41,.231),SUN,20)
        cylinder((0,0,1.234),.451,.106,OAK,n=24)
        cylinder((0,0,1.157),.632,.099,SUN,.021,24,.538)


def plaza():
    letters.setting('plaza')
    for x in [-3.52,3.827]:
        letters.shop(x,2.92,1.314,9 if x<0 else -16,BLUE,PAPER,1)
    with piece('Station forecourt'):
        for i in range(10):
            box((0,1.234-i*.861,.037),(16,.852,.032),'eed5a6' if i%2 else 'e8cd9d')
    with piece('Clock tower and station entrance', (1.643,2.523,-.176),-.071):
        box((0,0,1.518),(1.705,1.625,3.036),'bb6142',.018)
        box((0,-.831,.996),(1.187,.11,1.943),NAVY)
        for side in [-1,1]:
            for j in range(5):
                box((.684*side,-.899,.174+j*.294),(.217,.207,.281),PAPER,.012)
        for j in range(11):
            a=j*pi/10
            box((.685*cos(a),-.898,1.501+.694*sin(a)),(.208,.219,.209),PAPER,.019,(0,-a,0))
        cylinder((0,-1.066,1.54),.578,.164,NAVY,n=32,rot=FACE)
        box((0,-1.036,.827),(1.152,.222,1.509),NAVY)
        for z in [2.381,3.346]:
            box((0,0,z),(1.996,1.862,.112),HONEY)
        box((0,0,2.841),(1.57,1.576,1.037),'b0583d')
        frustum((0,0,3.384),(2.227,2.136),(.59,.559),.589,TEAL)
        cylinder((0,0,4.061),.07,.346,BRASS,n=12)
        ball((0,0,4.221),.088,SUN)
    watch((1.579,1.61,2.669),.506,NAVY)
    with piece('Leafy plane tree',(3.702,-.326,.05)):
        cylinder((0,0,1.367),.193,2.719,WOOD,0,10,.104)
        for i in range(8):
            t=i*2*pi/8
            x,y,z=cos(t)*.899,sin(t)*.691,2.741+.481*sin(i*3.841)
            beam((0,0,1.307),(x,y,z),.126,WOOD,round=True)
            ball((x,y,z),(.791,.759,.712),[LEAF,'92b652','71a37e'][i%3],10,False)
        ball((0,0,3.459),(1.114,.98,.922),'9dbc58',12,False)
        box((0,0,.207),(1.639,1.469,.397),'ad6552',.06)
        for i in range(9):
            ball((k.u(-.795,.801),k.u(-.695,.573),.462),.312,TEAL if i%2 else LEAF,10,False)
    parasol(-1.713,-1.176)
    with piece('Slatted bench',(-1.596,-1.99,.012)):
        for i in range(4):
            box((0,.195*i-.28,.619),(3.334,.18,.113),HONEY,.026)
        for dx in [-1.31,1.31]:
            box((dx,0,.324),(.158,.749,.571),TEAL,.039)
            beam((dx,.266,.327),(dx,.421,1.307),.113,NAVY)
        for z in [.961,1.205]:
            box((0,.362,z),(3.337,.109,.189),OAK,.018)
        box((.991,0,.95),(.728,.464,.53),BLUE,.057)
        stroke([(.821,0,1.2),(.829,0,1.436),(1.191,0,1.436),(1.191,0,1.193)],.05,INK,rounded=True)
        box((.991,-.245,.989),(.373,.044,.193),PAPER)
    child(-2.273,-2.04)
    with piece('City bike leaned against the tree',(2.087,-2.136,.108),-.14):
        for x in [-1.022,1.022]:
            with local((x,0,.625),FACE):
                arc(0,0,0,.603,.081,NAVY)
                for i in range(7):
                    with local(rot=pi*i/7):
                        box((0,0,.017),(1.116,.013,.014),'997663')
                disk(0,0,.046,.093,INK)
        for path in [[(-1.022,.625),(-.296,1.345),(.041,.541),(-1.022,.625)],
                     [(.041,.541),(.766,1.261)],[(-.246,1.158),(.766,1.269)],
                     [(1.022,.625),(.718,1.531),(.415,1.527)]]:
            stroke([(x,-.095,z) for x,z in path],.083,RED,rounded=True)
        ball((-.306,0,1.392),(.274,.139,.079),INK)
        cylinder((.041,-.126,.541),.226,.109,MILK,n=22,rot=FACE)
        box((1.177,0,1.437),(.691,.419,.485),OAK,.047)
        for i in range(4):
            box((1.177,-.222,1.249+i*.119),(.684,.024,.041),HONEY)
    return 14, 1.947


def welcome():
    letters.setting('morning')
    with piece('Skylight over the reception desk'):
        for i in range(11):
            x=i*1.07-5.348
            h=k.u(1.08,2.786)
            box((x,4.608,h/2),(.99,1.15,h),k.pick(['7f99ad','80b8b8','aecbba']))
            for j in range(1,int(h/.414)):
                for dx in [-.254,0,.254]:
                    box((x+dx,4.014,.399*j),(.143,.048,.183),'527689')
        for x in [-4.223,-1.338,2.971,4.448]:
            box((x,2.938,2.162),(.168,.296,4.435),WOOD)
        for z in [1.079,3.622]:
            box((0,2.938,z),(14,.325,.212),OAK)
        box((0,3.013,.421),(12,.18,1.139),TEAL)
    letters.town.tower((-2.314,3.312,.129),.361,-9)
    with piece('Opening day flags'):
        cord=[(i*.552-4.968,.849,4.013+.0048*(i-9)**2) for i in range(19)]
        stroke(cord,.035,WOOD,rounded=True)
        for i in range(1,18,2):
            x,y,z=cord[i]
            with local((x,y,z),FACE):
                cut([(-.341,-.014),(.341,-.014),(0,-.585)],.023,[RED,TEAL,SUN,MINT][(i//2)%4])
    with piece('Reception counter and open writing drawer'):
        box((0,.106,.779),(12,2.408,1.536),'a35f3b')
        for i in range(6):
            box((0,-.953+.404*i,1.589),(11.8,.404,.178),HONEY if i%2 else 'e2a167',.016)
        box((.119,-1.125,1.003),(5.799,.21,.97),'623a32')
        box((.119,-2.114,.683),(5.563,2.312,.191),OAK,.023)
        for side in [-1,1]:
            box((.119+2.696*side,-2.073,.91),(.142,2.211,.481),WOOD,.018)
        box((.119,-3.224,.716),(5.769,.272,.586),TEAL,.064)
        box((.119,-3.39,.733),(1.19,.091,.431),BRASS,.023)
        box((.119,-3.446,.734),(.997,.025,.289),NAVY,.009)
        cylinder((.119,-3.529,.729),.158,.25,SUN,.048,24,rot=FACE)
        for x in [-3.835,4.052]:
            box((x,-1.147,.828),(1.714,.15,1.116),OAK,.039)
            box((x,-1.224,.866),(1.497,.081,.911),'bf7443',.036)
            cylinder((x,-1.296,1.066),.121,.18,SUN,.03,22,rot=FACE)
    with piece('Folded guide and slips',(-.812,-2.133,.811),-.059):
        for i in range(4):
            box((.019*i,0,.047*i),(2.803,1.666,.041),MILK if i%2 else PAPER)
        for x in [-.894,0,.894]:
            box((x,0,.182),(.038,1.529,.039),'bfad90')
        for x,hue,angle in [(-.451,'649fc6',-.125),(.374,SUN,.128),(.974,'ff8960',-.017)]:
            box((x,.154,.214),(.497,1.099,.024),hue,.008,angle)
    with piece('Pencil drawer',(1.823,-2.156,.851)):
        for x in [-.698,.693]:
            box((x,0,.106),(.106,1.861,.297),WOOD)
        for i,color in enumerate([RED,BLUE,SUN,TEAL]):
            with local(((i-1.5)*.288,0,.128),(pi/2,0,.068*sin(i*3.5))):
                cylinder((0,0,0),.104,1.128,color,n=6)
                cylinder((0,0,.68),.106,.235,PAPER,n=6,r2=.038)
                cylinder((0,0,.854),.045,.133,color,n=6,r2=.008)
    with local((1.426,.376,2.438),-.492,1.118):
        haru.body()
        haru.head()
    with piece('Paws on the counter'):
        for x in [1.026,1.977]:
            ball((x,-.444,1.786),(.268,.397,.183),MILK,18)
            for dx in [-.058,.058]:
                ball((x+dx,-.816,1.799),(.016,.021,.064),HONEY)
    with piece('Ring for help', (-.34,-.41,1.686)):
        cylinder((0,0,.088),.416,.135,INK,.041,26)
        ball((0,0,.19),(.365,.365,.307),BRASS,22)
        cylinder((0,0,.524),.051,.149,NAVY)
        cylinder((0,0,.639),.119,.107,SUN,.025,18)
    with piece('Small red pillar postbox', (-3.363,.147,1.689), .131):
        cylinder((0,0,.096),.692,.191,NAVY,.055,24)
        cylinder((0,0,.992),.535,1.745,RED,.064,32)
        cylinder((0,0,1.846),.637,.143,CHERRY,.041,32)
        ball((0,0,1.952),(.597,.597,.18),RED,24)
        box((0,-.539,1.433),(.663,.16,.178),INK,.03)
        with local((0,-.602,.873),FACE):
            box((0,0,.021),(.689,.481,.058),PAPER)
            line([(-.329,.217),(0,-.045),(.329,.217)],.055,.046,RED)
    notebook((-1.799,-.143,1.692),.425,-.225,NAVY)
    blossoms((3.896,-.16,1.678),.681,-.092)
    return 28,1.29


def build(day):
    if day == 93:
        return counter()
    if day == 94:
        return reading_room()
    if day == 95:
        return recorder()
    if day == 96:
        return gallery()
    if day == 97:
        return bathhouse()
    if day == 98:
        return boat_table()
    if day == 99:
        return plaza()
    if day == 100:
        return welcome()
    raise ValueError(day)
