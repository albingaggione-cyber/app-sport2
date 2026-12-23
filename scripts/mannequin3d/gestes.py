"""Briques des mouvements : rythme, appuis des pieds, bras, positions de départ (debout, couché, à quatre pattes…)."""
import numpy as np
from corps import V, rot, unit, slerp, align

COTES = (('L', 1), ('R', -1))
IPS = 20


def mix(a, b, t):
    return tuple(np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t) if np.ndim(a) else a + (b - a) * t


def doux(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def cles(u, *k):
    """Valeur à l'instant u entre des étapes (instant, valeur), en douceur"""
    for (a, x), (b, y) in zip(k, k[1:]):
        if u <= b:
            return mix(x, y, doux((u - a) / (b - a)))
    return k[-1][1]


def phase(tempo, u):
    """Position (0 = départ, 1 = arrivée) à la fraction u d'une répétition"""
    d, h1, r, h2 = tempo
    s = u * sum(tempo)
    if s < d:
        return doux(s / d)
    if s < d + h1:
        return 1.
    if s < d + h1 + r:
        return 1 - doux((s - d - h1) / r)
    return 0.


def alterne(f, tempo):
    """Une répétition de chaque côté. f(c, t, k) : k = 1 côté gauche, -1 côté droit"""
    return dict(pose=lambda c, u: f(c, phase(tempo, (2 * u) % 1), 1 if u < .5 else -1), cycle=2 * sum(tempo), fixe=(0, tempo[0] / sum(tempo) / 2 + .001))


# ---------- Directions ----------
def av(deg, x=0.):
    """Direction dans le plan de profil : 0 = vers le bas, 90 = devant, 180 = en haut, -90 = derrière"""
    a = np.radians(deg)
    return unit(V(x, -np.sin(a), -np.cos(a)))


def arc(a, b, t):
    """D'une direction à l'autre en tournant, sans raccourci"""
    a, b = unit(a), unit(b)
    return slerp(np.eye(3), align(a, b), t) @ a


# ---------- Pieds ----------
def pose_pied(x, y, talon=0, ouvert=8, h=0., genou=None, air=False):
    """Pied posé : y = place de la cheville quand le pied est à plat ; le talon se lève autour de l'avant du pied"""
    def f(ctx, sg):
        g = np.tan(np.radians(ouvert)) if genou is None else genou
        return dict(balle=(sg * x + ctx.c.av * sg * np.sin(np.radians(ouvert)), y - ctx.c.av * np.cos(np.radians(ouvert)), h), talon=talon, ouvert=ouvert, genou=(sg * g, -1, .15), air=air)
    return f


def pieds(x, y=0., **k):
    p = pose_pied(x, y, **k)
    return dict(piedL=p, piedR=p)


def jambe(d1, d2, libre=0, R=None, repere=None):
    """Jambe en l'air : direction de la cuisse puis du tibia (x compté vers l'extérieur)"""
    def f(ctx, sg):
        M = np.eye(3) if repere is None else getattr(ctx, repere)
        a, b = M @ (unit(d1) * V(sg, 1, 1)), M @ (unit(d2) * V(sg, 1, 1))
        s = 'L' if sg > 0 else 'R'
        l1, l2 = ctx.c.lj[s]
        ch = ctx.hanche[s] + l1 * a + l2 * b
        g = a - b
        if np.linalg.norm(g) < .05:  # jambe tendue : le genou regarde devant le bassin
            g = ctx.Rb @ V(0, -1, 0)
        r = dict(cheville=ch, genou=g, libre=libre)
        if R is not None:
            r['R'] = R
        return r
    return f


# ---------- Mains ----------
def bras(d1, d2, repere=None, paume=None, serre=.25):
    """Bras libre : direction du bras puis de l'avant-bras (x vers l'extérieur) ; paume vers la cuisse par défaut"""
    def f(ctx, sg):
        M = np.eye(3) if repere is None else getattr(ctx, repere)
        a, b = M @ (unit(d1) * V(sg, 1, 1)), M @ (unit(d2) * V(sg, 1, 1))
        s = 'L' if sg > 0 else 'R'
        l1, l2 = ctx.c.lb[s]
        g = a - b
        if np.linalg.norm(g) < .05:
            g = np.cross(ctx.Rt @ V(sg, 0, 0), b) * sg  # bras tendu : coude vers l'arrière
        pm = M @ (V(*paume) * V(sg, 1, 1)) if paume is not None else ctx.Rt @ V(-sg, 0, 0)
        if np.linalg.norm(np.cross(pm, b)) < .2:
            pm = ctx.Rt @ V(0, 1, 0)
        return dict(pos=ctx.epaule[s] + l1 * a + l2 * b, doigts=b, paume=pm, coude=g, serre=serre, prise=(0, 0))
    return f


def main(pos, doigts, paume, coude, serre=1., prise=(.075, .03), repere=None):
    """Main à un endroit précis (pos : x vers l'extérieur) : barre, sol, poignée…"""
    def f(ctx, sg):
        m = V(sg, 1, 1)
        M = np.eye(3) if repere is None else getattr(ctx, repere)
        return dict(pos=(ctx.torse if repere == 'Rt' else ctx.bassin if repere == 'Rb' else lambda p: V(*p))(V(*pos) * m),
                    doigts=M @ (V(*doigts) * m), paume=M @ (V(*paume) * m), coude=M @ (V(*coude) * m), serre=serre, prise=prise)
    return f


def au_sol(x, y, coude, h=0., doigts=(0, -1, 0)):
    """Main à plat sur un support à la hauteur h"""
    def f(ctx, sg):
        d = unit(V(*doigts) * V(sg, 1, 1))
        # l'appui est la paume ; les doigts s'étalent à plat
        return dict(pos=V(sg * x, y, h + .003), doigts=d, paume=V(0, 0, -1), coude=V(*coude) * V(sg, 1, 1), serre=0., plat=1, prise=(.06, ctx.c.ep_main))
    return f


def portee(c, k=.98):
    """Longueur du bras presque tendu, de l'épaule au centre de la poignée"""
    return k * sum(c.lb['L']) + .075


def pendu(x, y, paume=(0, 1, 0), coude=(1, .6, .2)):
    """Bras tendu vers le bas, charge à l'aplomb choisi"""
    def f(ctx, sg):
        e = ctx.epaule['L' if sg > 0 else 'R']
        z = e[2] - np.sqrt(portee(ctx.c) ** 2 - (sg * x - e[0]) ** 2 - (y - e[1]) ** 2)
        p = V(sg * x, y, z)
        return dict(pos=p, doigts=unit(p - e), paume=V(*paume) * V(sg, 1, 1), coude=V(*coude) * V(sg, 1, 1), serre=1)
    return f


def y_tendu(ctx, sg, x, z, k=.98):
    """Où arrive la poignée, devant, bras presque tendu"""
    e = ctx.epaule['L' if sg > 0 else 'R']
    return e[1] - np.sqrt(portee(ctx.c, k) ** 2 - (sg * x - e[0]) ** 2 - (z - e[2]) ** 2)


deux = lambda m: dict(mainL=m, mainR=m)
POITRINE = main((.03, -.205, 1.30), (-.35, -.5, .8), (-1, 0, 0), (1, .3, -1), serre=.15, prise=(.05, .012), repere='Rt')
PENDANT = deux(bras(av(4, .10), av(12, .04)))


# ---------- Corps ----------
def depuis_cheville(c, chev, a, b, pitch):
    """Bassin posé au-dessus de la cheville : tibia penché de a degrés vers l'avant, cuisse de b vers l'arrière"""
    J = c.J
    z = V(0, chev[1], chev[2]) + c.lj['L'][1] * V(0, -np.sin(np.radians(a)), np.cos(np.radians(a))) + c.lj['L'][0] * V(0, np.sin(np.radians(b)), np.cos(np.radians(b)))
    h = J['hip.L'] - J['pelvis']
    p = z - rot([1, 0, 0], pitch) @ V(0, h[1], h[2])
    return (0, p[1], p[2], pitch)


def debout(c, x=.11, y=0., a=2, b=3, pitch=1, h=0., talon=0):
    """Bassin debout ou accroupi, pieds en (±x, y)"""
    ch = c.pied('L', (0, y - c.av, h), talon, 0)[0]
    # pieds plus écartés que les hanches : la jambe penche sur le côté, le bassin descend un peu
    dx = abs(x - c.J['hip.L'][0])
    L = sum(c.lj['L'])
    baisse = L - np.sqrt(L * L - dx * dx)
    p = depuis_cheville(c, ch, a, b, pitch)
    return (0, p[1], p[2] - baisse * np.cos(np.radians(max(a, b) / 2)), pitch)


def rigide(c, chev, pitch):
    """Corps droit comme une planche, penché autour des chevilles"""
    a = V(0, c.J['ankle.L'][1], c.J['ankle.L'][2])
    p = V(0, *chev) + rot([1, 0, 0], pitch) @ (c.J['pelvis'] - a)
    return (0, p[1], p[2], pitch)


def z_epaule(c, bassin, dos=0):
    R = rot([1, 0, 0], bassin[3])
    q = V(*bassin[:3]) + R @ (c.J['sh.L'] - c.J['pelvis'])
    return q


def resous(f, a, b):
    """x tel que f(x) = 0 (dichotomie)"""
    s = np.sign(f(a))
    for _ in range(40):
        m = (a + b) / 2
        a, b = (m, b) if np.sign(f(m)) == s else (a, m)
    return (a + b) / 2


def planche(c, h_epaule, y_pied=0., talon=72, x=.10):
    """Corps droit sur la pointe des pieds, épaules à la hauteur voulue. Renvoie (pose du bas, position des épaules)"""
    ch = c.pied('L', (0, y_pied, 0), talon, 0)[0][1:]
    p = resous(lambda q: z_epaule(c, rigide(c, ch, q))[2] - h_epaule, 40, 105)
    b = rigide(c, ch, p)
    ft = lambda ctx, sg: dict(balle=(sg * x, y_pied, 0), talon=talon, ouvert=0, genou=(0, -.3, -1))
    return dict(bassin=b, piedL=ft, piedR=ft), z_epaule(c, b)


def appui_dos(c, pitch, h=0., z=1.36, y=0.):
    """Bassin quand le haut du dos (hauteur z au repos) reste posé en (y, h)"""
    p0 = V(0, c.dos_y(z), z)
    return V(0, y, h) - rot([1, 0, 0], pitch) @ (p0 - c.J['pelvis'])


def couche(c, p=-90):
    return (0, 0, c.couche, p)
