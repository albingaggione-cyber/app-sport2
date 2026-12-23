"""Les mouvements : pour chaque exercice, la pose à l'instant t (0 = départ, 1 = arrivée), le matériel, la caméra.

Une pose ne donne que ce qui compte (bassin, dos, prises, appuis) : corps.py en déduit coudes et genoux
par la longueur réelle des membres. Un pied posé reste donc posé, une main reste sur la barre.

Gestes vérifiés avec : NSCA « Lifting Proficiencies » (wiu.edu), NASM (leg curl), ACE (kettlebell swing),
université de Calgary (nordic), et les consignes de src/lib/renfo/exercises.ts.
"""
import numpy as np
from corps import V, rot, unit
from gestes import *


# ---------- Jambes ----------
def squat(c, t):
    b = debout(c, .19, 0, mix(2, 30, t), mix(3, 92, t), mix(1, 36, t))
    return dict(bassin=b, dos=(mix(0, -8, t), 0, 0), regard=mix(0, 10, t), **deux(bras(av(mix(5, 84, t), .1), av(mix(12, 88, t), .0))), **pieds(.19, ouvert=18, genou=.42))


def squat_goblet(c, t):
    b = debout(c, .20, 0, mix(2, 31, t), mix(3, 94, t), mix(1, 31, t))
    m = main((.062, -.235, 1.345), (-.25, -1, .35), (-1, .05, 0), (.45, .25, -1), serre=.95, repere='Rt')
    return dict(bassin=b, dos=(mix(0, -7, t), 0, 0), regard=mix(0, 8, t), epaule=(0, 6), **deux(m), **pieds(.20, ouvert=22, genou=.55))


BARRE_DOS = lambda c: V(0, c.dos_y(1.41) + .012, 1.415)


def squat_barre(c, t):
    b = debout(c, .20, 0, mix(2, 31, t), mix(3, 92, t), mix(2, 47, t ** .75))

    def m(ctx, sg):
        p = ctx.torse(BARRE_DOS(c))
        return dict(pos=p + V(sg * .40, 0, 0), doigts=ctx.Rt @ V(sg * .1, -.35, 1), paume=ctx.Rt @ V(0, -1, -.3), coude=ctx.Rt @ V(sg * .25, .55, -1), serre=1)
    return dict(bassin=b, dos=(mix(0, -9, t), 0, 0), regard=mix(0, 12, t), epaule=(4, -8), **deux(m), **pieds(.20, ouvert=18, genou=.42))


def fente(c, t, k, bas=.0):
    """Fente : k = côté qui recule"""
    av_, ar = ('R', 'L') if k > 0 else ('L', 'R')
    h = debout(c, .10)
    b = depuis_cheville(c, (0, 0, .072), 1, 84, 4)
    y1 = b[1] + .42
    y = mix(0, y1 + .06, t)
    leve = .10 * np.sin(np.pi * t) if t < 1 else 0
    P = dict(bassin=mix(h, b, t), regard=2, **deux(POITRINE))
    P['pied' + av_] = pose_pied(.10, 0, genou=.05, ouvert=3)
    P['pied' + ar] = pose_pied(.10, y, talon=mix(0, 62, min(1, t * 1.6)), ouvert=2, h=leve, genou=.03)
    return P


def squat_bulgare(c, t):
    b = depuis_cheville(c, (0, 0, .072), mix(1, 12, t), mix(14, 82, t), mix(8, 20, t))
    ar = dict(cheville=(-.09, .80, .43 + .055), genou=(-.03, -.6, -1), R=rot([1, 0, 0], 172))
    return dict(bassin=b, dos=(mix(0, -3, t), 0, 0), regard=6, piedL=pose_pied(.09, 0, genou=.06, ouvert=4), piedR=ar, **deux(POITRINE))


H_BOX = .40


def step_up(c, t):
    a = debout(c, .10, .18, 4, 0, 13)
    h = debout(c, .10, -.27, h=H_BOX)
    corps_ = (0, mix(a[1], h[1], doux(t * 1.25)), cles(t, (0, a[2]), (1, h[2])), cles(t, (0, 13), (.45, 24), (1, 1)))
    haut = pose_pied(.10, -.27, h=H_BOX, genou=.05, ouvert=4)
    bas = pose_pied(.10, cles(t, (0, .18), (.55, .14), (1, -.27)), talon=cles(t, (0, 0), (.2, 40), (.7, 30), (1, 0)), h=cles(t, (0, 0), (.12, .0), (.66, H_BOX + .05), (1, H_BOX)), genou=.05, ouvert=4)
    s = mix(18, -8, t)
    return dict(bassin=corps_, regard=4, piedR=haut, piedL=bas, mainR=bras(av(-s, .12), av(-s + 45, 0)), mainL=bras(av(s, .12), av(s + 45, 0)))


def chaise(c, t):
    r = np.sin(np.pi * t)
    b = depuis_cheville(c, (0, 0, .072), 0, 90, 0)
    return dict(bassin=b, dos=(-1.2 * r, 0, 0), regard=0, epaule=(1.5 * r, 0), **deux(bras(av(-3, .16), av(2, .02))), **pieds(.13, genou=.05, ouvert=4))


def bas_pont(c, p):
    b = appui_dos(c, p, z=cles((-90 - p) / 26, (0, 1.36), (.45, 1.45), (1, 1.48)))
    # le haut du dos reste au contact du sol, sans s'y enfoncer
    dos = c.v[(c.v[:, 2] > 1.2) & (c.v[:, 2] < 1.5) & (np.abs(c.v[:, 0]) < .2)] - c.J['pelvis']
    return dict(bassin=(0, b[1], .002 - (dos @ rot([1, 0, 0], p).T)[:, 2].min(), p), regard=-73, epaule=(0, 0), **deux(au_sol(.30, -.42, (1, .2, .3))))


Y_PONT = lambda c: appui_dos(c, -116)[1] - c.lj['L'][0] * np.cos(np.radians(26)) - .02


def pont(c, t):
    return dict(bas_pont(c, mix(-91 if c.sexe == 'M' else -96, -116, t)), **pieds(.13, Y_PONT(c), genou=.05, ouvert=4))


def pont_1j(c, t):
    P = pont(c, t)

    def libre(ctx, sg):
        # jambe tendue, parallèle à la cuisse d'appui
        ch = c.pied('R', (0, Y_PONT(c) - c.av, 0), 0, 4)[0] * V(0, 1, 1) + V(ctx.hanche['R'][0], 0, 0)
        g, _, _ = c.ik(ctx.hanche['R'], ch, *c.lj['R'], V(0, -1, .15))
        d = unit(g - ctx.hanche['R'])
        return jambe(d, d, 10)(ctx, sg)
    return dict(P, piedL=libre)


def sdt_1j(c, t):
    p = mix(2, 82, t)
    b = depuis_cheville(c, (0, 0, .072), mix(3, 1, t), mix(5, 19, t), p)
    return dict(bassin=(.06, b[1], b[2], p), dos=(mix(0, -3, t), 0, 0), regard=mix(2, 62, t), piedL=pose_pied(.075, 0, genou=.03, ouvert=3),
                piedR=jambe(av(mix(-6, -86, t)), av(mix(-34, -88, t)), 0), **deux(bras(av(mix(3, 6, t), .06), av(mix(8, 8, t), .02))))


def mollets(c, t):
    return dict(bassin=debout(c, .11, 0, 0, 1, 1, talon=mix(0, 44, t)), **PENDANT, **pieds(.11, talon=mix(0, 44, t), genou=.03, ouvert=3))


H_MARCHE = .20


def mollets_1j(c, t):
    tal = mix(40, -24, t)
    b = debout(c, .05, 0, 0, 1, 2, h=H_MARCHE, talon=tal)
    mur = lambda ctx, sg: main((.24, -.455, 1.46), (0, -.0, 1), (0, -1, 0), (.7, .2, -1), serre=.0, prise=(.06, c.ep_main))(ctx, sg) | dict(plat=1)
    return dict(bassin=(-.05,) + tuple(b[1:]), regard=0, piedL=pose_pied(.055, 0, talon=tal, h=H_MARCHE, genou=.02, ouvert=2),
                piedR=jambe(av(-4), av(-78), 20), mainL=mur, mainR=bras(av(2, .12), av(10, .03)))


def nordic(c, t):
    p = mix(3, 57, t)
    g = V(.10, 0, .115)
    pel = V(0, g[1], g[2]) + rot([1, 0, 0], p) @ V(0, 0, c.lj['L'][0]) - rot([1, 0, 0], p) @ ((c.J['hip.L'] - c.J['pelvis']) * V(0, 1, 1))
    pied = lambda ctx, sg: dict(cheville=(sg * .10, c.lj['L'][1] * .995, .10), genou=(0, -1, -.35), R=rot([1, 0, 0], 168))
    m = lambda ctx, sg: bras(rot([1, 0, 0], mix(0, 22, t)) @ av(mix(-8, 38, t), .25), rot([1, 0, 0], mix(0, 22, t)) @ av(mix(128, 138, t), -.05), 'Rt', paume=(0, -1, -.1), serre=.05)(ctx, sg)
    return dict(bassin=(0, pel[1], pel[2], p), regard=mix(0, 44, t), piedL=pied, piedR=pied, **deux(m))


def sdt_roumain(c, t):
    p = mix(1, 68, t)
    b = debout(c, .12, 0, mix(2, 1, t), mix(4, 36, t), p)
    m = pendu(.21, mix(-.15, -.14, t))
    return dict(bassin=b, dos=(mix(0, -5, t), 0, 0), regard=mix(0, 46, t), epaule=(0, -4), **deux(m), **pieds(.12, genou=.05, ouvert=6))


def kb_swing(c, t):
    p = mix(62, -1, t)
    b = debout(c, .23, 0, mix(9, 0, t), mix(52, 1, t), p)
    th = mix(-34, 86, t)

    def m(ctx, sg):
        ep = (ctx.epaule['L'] if sg > 0 else ctx.epaule['R']) * V(0, 1, 1)
        d = av(th)
        s = 'L' if sg > 0 else 'R'
        L = np.sqrt((sum(c.lb[s]) * .985 + .075) ** 2 - .16 ** 2)
        return dict(pos=ep + d * L + V(sg * .035, 0, 0), doigts=unit(d + V(-sg * .30, 0, 0)), paume=np.cross(V(1, 0, 0), d), coude=np.cross(d, V(1, 0, 0)) + V(sg * .5, 0, 0), serre=1)
    return dict(bassin=b, dos=(mix(-5, 0, t), 0, 0), regard=mix(36, 0, t), **deux(m), **pieds(.23, ouvert=16, genou=.36))


U45 = V(0, -np.cos(np.radians(42)), np.sin(np.radians(42)))
SIEGE = V(0, 0, .44)


def presse(c, t):
    L = sum(c.lj['L'])
    D = mix(.965 * L, .70 * L, t)
    pied = lambda ctx, sg: dict(cheville=ctx.hanche['L' if sg > 0 else 'R'] * V(0, 1, 1) + V(sg * .13, 0, 0) + rot([1, 0, 0], 6) @ U45 * D, genou=(sg * .12, .55, 1), R=rot([1, 0, 0], -132))
    return dict(bassin=(*SIEGE, -47), dos=(4, 0, 0), regard=-28, **deux(main((.33, -.02, .47), (0, -1, -.1), (-1, 0, 0), (.7, 1, .1), serre=1)), piedL=pied, piedR=pied)


BANC_H = .42


def bas_hip_thrust(c, t):
    p = mix(-47, -91, t)
    b, haut = appui_dos(c, p, BANC_H, 1.27), appui_dos(c, -91, BANC_H, 1.27)
    return dict(bassin=(*b, p), dos=(mix(8, 0, t), 0, 0), tete=mix(22, 48, t), **pieds(.17, haut[1] - c.lj['L'][0] + .01, ouvert=12, genou=.22))


def BARRE_HANCHE(c):
    return V(0, c.ventre_y(c.J['hip.L'][2] + .01) - .05, c.J['hip.L'][2] + .01)


def hip_thrust(c, t):
    # sans charge : bras croisés sur la poitrine
    m = lambda ctx, sg: dict(pos=ctx.torse(V(-sg * .13, c.ventre_y(1.27) - .012 - (.03 if sg > 0 else 0), 1.19)), doigts=ctx.Rt @ V(-sg, .12, .10), paume=ctx.Rt @ V(0, 1, 0), coude=ctx.Rt @ V(sg * .7, -.35, -1), serre=.1, prise=(.06, c.ep_main))
    return dict(bas_hip_thrust(c, t), **deux(m))


def hip_thrust_barre(c, t):
    m = lambda ctx, sg: dict(pos=ctx.bassin(BARRE_HANCHE(c)) + V(sg * .29, 0, 0), doigts=V(0, -1, -.55), paume=V(0, .45, -1), coude=V(sg, .5, .1), serre=1)
    return dict(bas_hip_thrust(c, t), **deux(m))


# ---------- Sauts ----------
def ressort(c, f, talon=0, h=0., y=0., x=.13, bras_=0., lean=1.):
    """Debout (f=0) à quart de squat (f=1), pieds à la hauteur h, bras à l'angle bras_"""
    b = debout(c, x, y, 2 + 26 * f, 2 + 58 * f, 1 + 36 * f * lean, h=h, talon=talon)
    a = bras_
    return dict(bassin=b, dos=(-5 * f, 0, 0), regard=8 * f, **deux(bras(av(a, .12), av(a + 14, .02))), **pieds(x, y, talon=talon, h=h, ouvert=8, genou=.18))


def vol(u, a, b, H):
    s = (u - a) / (b - a)
    return H * 4 * s * (1 - s) if 0 < s < 1 else 0.


def squat_saute(c, u):
    f = cles(u, (0, 0), (.24, 1.), (.36, 0), (.66, .12), (.78, .85), (1, 0))
    tal = cles(u, (0, 0), (.26, 0), (.36, 50), (.64, 42), (.72, 0), (1, 0))
    return ressort(c, f, tal, vol(u, .36, .66, .30), bras_=cles(u, (0, 5), (.20, -42), (.46, 140), (.54, 138), (.82, 15), (1, 5)))


def sauts_groupes(c, u):
    f = cles(u, (0, 0), (.22, .9), (.34, 0), (.66, .15), (.78, .85), (1, 0))
    tal = cles(u, (0, 0), (.24, 0), (.34, 50), (.64, 42), (.72, 0), (1, 0))
    P = ressort(c, f, tal, vol(u, .34, .66, .34), bras_=cles(u, (0, 60), (.2, 20), (.36, 92), (.64, 88), (.8, 45), (1, 60)))
    g = doux((u - .34) / .13) * doux((.66 - u) / .13)
    if 0 < g:
        base = P['piedL']

        def gr(ctx, sg):
            s = 'L' if sg > 0 else 'R'
            ch0 = c.pied(s, base(ctx, sg)['balle'], tal, 8)[0]
            d = jambe(av(108, .12), av(-14), 15)(ctx, sg)
            return dict(cheville=ch0 * (1 - g) + d['cheville'] * g, genou=(sg * .15, -1, .3 + .4 * g), libre=30 * (1 - g) + 12 * g) if g > .02 else base(ctx, sg)
        P.update(piedL=gr, piedR=gr, dos=(12 * g, 0, 0))
    return P


def fentes_sautees(c, u):
    k = 1 if u < .5 else -1
    v = (2 * u) % 1
    # v : fente basse -> détente -> vol et échange -> réception
    s = k * np.cos(np.pi * doux((v - .34) / .36))
    f = cles(v, (0, 1), (.18, 1), (.34, .35), (.52, .1), (.70, .35), (.88, 1.), (1, 1))
    h = vol(v, .34, .70, .26)
    bas, haut = depuis_cheville(c, (0, 0, .072), 0, 80, 6), debout(c, .1)
    z = mix(haut[2] - .05, bas[2] + .02, f) + h
    P = dict(bassin=(0, 0, z, 5), regard=2)
    for side, sg in COTES:
        q = s * sg  # 1 = devant, -1 = derrière
        P['pied' + side] = pose_pied(.10, -.38 * q if q > 0 else -.52 * q, talon=mix(62, 6, (q + 1) / 2) + 14 * (h > 0) * (q > 0), h=h, genou=.04, ouvert=2)
        P['main' + side] = bras(av(-q * 38, .14), av(-q * 38 + 82, -.05))
    return P


def sauts_pointes(c, u):
    v = (2 * u) % 1
    h = vol(v, .30, .95, .075)
    tal = cles(v, (0, 22), (.14, 16), (.32, 40), (.8, 34), (1, 22))
    f = cles(v, (0, .12), (.14, .16), (.32, 0), (.8, .04), (1, .12))
    return ressort(c, f, tal, h, x=.10, bras_=8)


def course(c, L, R, z, pitch=4, lacet=0, ampl=36, coude=88):
    """Pose de course : L et R = (cuisse, tibia, pointe) en degrés, bras opposés aux jambes"""
    P = dict(bassin=(0, 0, z, pitch), regard=2)
    for s, (a, b, p) in (('L', L), ('R', R)):
        P['pied' + s] = jambe(av(a, .03), av(b), p)
    q = np.clip((L[0] - R[0]) / 75, -1, 1)
    P['mainL'] = bras(av(-q * ampl, .10), av(-q * ampl + coude, -.12))
    P['mainR'] = bras(av(q * ampl, .10), av(q * ampl + coude, -.12))
    P['dos'] = (0, 0, -q * 9)
    return P


def montees_genoux(c, u):
    def j(v):  # v : 0 = appui, 0.5 = genou en haut
        g = doux(1 - abs(v - .5) / .36)
        return g
    gl, gr = j(u), j((u + .5) % 1)
    z = debout(c, .1, talon=24)[2] - .02 + .035 * (1 - max(1 - gl, 1 - gr)) + .02 * np.sin(2 * np.pi * u) ** 2
    st = lambda g: (92 * g, 92 * g - 100 * g, 0) if g > .02 else (0, 0, 0)
    P = course(c, st(gl), st(gr), z)
    y = P['bassin'][1]
    for s, g in (('L', gl), ('R', gr)):
        if g < .02:
            P['pied' + s] = pose_pied(.10, y + .03, talon=22, genou=.03, ouvert=3)
    return P


Y_BOX = -.42  # bord de la box


def box_jump(c, u):
    yh = Y_BOX - .30
    dx = cles(u, (0, 0), (.17, 0), (.30, yh), (1, yh))
    if u < .34:
        h = H_BOX * doux((u - .15) / .09) + vol(u, .14, .30, .12)
        f = cles(u, (0, 0), (.10, 1), (.145, 0), (.22, .75), (.30, .75), (.36, 1.))
        tal = cles(u, (0, 0), (.105, 0), (.145, 48), (.22, 10), (.30, 0), (1, 0))
        P = ressort(c, f, tal, h if u > .14 else 0, dx, bras_=cles(u, (0, 10), (.085, -40), (.20, 95), (.34, 72)))
        return P
    if u < .62:
        f = cles(u, (.34, 1.), (.46, 1.), (.60, 0))
        return ressort(c, f, 0, H_BOX, yh, bras_=cles(u, (.34, 72), (.46, 72), (.60, 5)))
    # redescendre en marchant, un pied après l'autre
    def pied(d):
        y = cles(u, (.62 + d, yh), (.72 + d, .02), (.80 + d, 0))
        h = cles(u, (.62 + d, H_BOX), (.68 + d, H_BOX + .04), (.78 + d, 0))
        return y, h, cles(u, (.62 + d, 0), (.70 + d, 25), (.78 + d, 18), (.82 + d, 0))
    a, b = pied(0), pied(.14)
    P = ressort(c, 0, 0, 0, 0, bras_=8)
    hh, bb = debout(c, .13, yh, h=H_BOX), debout(c, .13)
    P['bassin'] = (0, cles(u, (.62, hh[1]), (.80, -.12), (.94, bb[1])), cles(u, (.62, hh[2]), (.78, bb[2] - .03), (.94, bb[2])), cles(u, (.62, 1), (.72, 16), (.94, 1)))
    P['piedL'] = pose_pied(.13, a[0], talon=a[2], h=a[1], genou=.18)
    P['piedR'] = pose_pied(.13, b[0], talon=b[2], h=b[1], genou=.18)
    return P


def reception_contrebas(c, u):
    y0, y1 = .16, -.36
    haut, bas = debout(c, .11, y0, h=H_BOX), debout(c, .13, y1, 28, 62, 34)
    # u : debout .15, un pied dans le vide .30, chute .30-.40, réception .46, tenue
    P = ressort(c, 0, 0, H_BOX, y0, x=.12, bras_=6)
    if u <= .15:
        return P
    p = cles(u, (.15, 0), (.32, 1))
    ch = np.clip((u - .32) / .09, 0, 1) ** 2
    f = cles(u, (.32, 0), (.41, .15), (.52, 1), (1, 1))
    debut = debout(c, .12, y1 + .05, 6, 12, 6)
    b = (0, mix(mix(haut[1], y0 - .16, p), debut[1], doux(ch)), mix(haut[2] - .02 * p, debut[2], ch), mix(1, 5, p))
    if u > .41:
        b = mix(debut, debout(c, .13, y1, 28, 62, 36), cles(u, (.41, 0), (.54, 1)))
    P['bassin'] = b
    P['regard'] = 10 * f
    tal = cles(u, (.32, 25), (.41, 26), (.47, 0), (1, 0))
    P['piedL'] = pose_pied(.12, cles(u, (.15, y0), (.32, y1 + .06), (.41, y1)), talon=cles(u, (.15, 0), (.22, 12), (.32, 20), (.41, 26), (.47, 0)), h=mix(H_BOX + .05 * np.sin(np.pi * p) - .02 * p, 0, ch), genou=.18, air=.15 < u < .41)
    P['piedR'] = pose_pied(.12, cles(u, (.15, y0), (.28, y0), (.39, y1), (1, y1)), talon=cles(u, (.15, 0), (.32, 35), (.41, 26), (.47, 0)), h=cles(u, (.28, H_BOX), (.33, H_BOX + .05), (.41, 0)), genou=.18, air=.28 < u < .41)
    P.update(deux(bras(av(cles(u, (.15, 6), (.36, 40), (.54, 58)), .2), av(cles(u, (.15, 20), (.36, 70), (.54, 82)), 0))))
    P['dos'] = (-5 * f, 0, 0)
    return P


def sauts_ligne(c, u):
    s = 1 if u < .5 else -1
    v = (2 * u) % 1
    y = s * .13 * np.cos(np.pi * doux((v - .28) / .66))
    f = cles(v, (0, .30), (.14, .36), (.30, .12), (.8, .16), (1, .30))
    tal = cles(v, (0, 16), (.14, 14), (.32, 36), (.8, 26), (1, 16))
    P = ressort(c, f, tal, vol(v, .28, .94, .10), y, x=.055, bras_=20)
    P.update(deux(bras(av(-8, .2), av(74, .05))))
    b = P['bassin']
    P['bassin'] = (0, b[1] * .75, b[2], b[3] * .6)  # le buste reste presque sur place
    P['regard'] = 2
    return P


def cloche_pied(c, u):
    """Bonds sur place à l'image : le sol défile (repères)"""
    h = vol(u, .34, .98, .13)
    f = cles(u, (0, .35), (.16, .55), (.34, .05), (.75, .15), (1, .35))
    y = cles(u, (0, -.14), (.34, .20), (.6, .14), (1, -.14)) if u > .34 else mix(-.14, .20, u / .34)
    tal = cles(u, (0, 10), (.16, 8), (.34, 48), (.7, 20), (1, 10))
    b = debout(c, .05, 0, 2 + 26 * f, 2 + 40 * f, 8, h=h)
    g = cles(u, (0, 0), (.34, 1), (.7, .8), (1, 0))
    return dict(bassin=(-.045, 0, b[2] + .02 * (u > .3) - .012, 9), regard=2, piedL=pose_pied(.055, y, talon=tal, h=h, genou=.05, ouvert=3), piedR=jambe(av(mix(-8, 46, g)), av(mix(-86, -48, g)), 12),
                mainR=bras(av(mix(28, -34, g), .12), av(mix(110, 56, g), -.1)), mainL=bras(av(mix(-28, 34, g), .12), av(mix(56, 118, g), -.1)))


def saut_longueur(c, u):
    D = 1.45
    if u < .30:
        f = cles(u, (0, 0), (.17, 1.), (.215, 1.), (.30, .0))
        P = ressort(c, f, cles(u, (0, 0), (.21, 0), (.30, 56)), 0, 0, bras_=cles(u, (0, 85), (.16, -50), (.20, -50), (.34, 118)), lean=1.25)
        b = P['bassin']
        av_ = cles(u, (.20, 0), (.30, 1))
        P['bassin'] = (0, b[1] - .26 * av_, b[2] - .06 * av_, b[3] + 24 * av_)
        return P
    if u < .46:
        s = (u - .30) / .16
        a, e = debout(c, .13, 0, 2, 2, 25, talon=56), debout(c, .13, -D, 6, 70, 30)
        z = mix(a[2] - .06, e[2] + .06, s) + .30 * 4 * s * (1 - s) * .8
        y = mix(a[1] - .26, -D + .30, s)
        P = dict(bassin=(0, y, z, mix(25, 34, s)), regard=6, dos=(8 * np.sin(np.pi * s), 0, 0), **deux(bras(av(cles(s, (0, 105), (.25, 118), (1, 70)), .1), av(cles(s, (0, 119), (.25, 132), (1, 84)), 0))))
        pd = pose_pied(.13, cles(s, (0, 0), (.45, mix(0, -D, .42)), (1, -D)), talon=cles(s, (0, 56), (.4, 60), (.8, 0), (1, -8)), h=cles(s, (0, 0), (.45, .36), (1, .02)), genou=.18)
        return dict(P, piedL=pd, piedR=pd)
    f = cles(u, (.46, .9), (.54, 1.25), (.78, 1.25), (.92, 0), (1, 0))
    P = ressort(c, f, 0, 0, -D, bras_=cles(u, (.46, 70), (.56, 74), (.78, 74), (.92, 85), (1, 85)))
    if u < .54:
        q = cles(u, (.46, 1), (.54, 0))
        b = P['bassin']
        P['bassin'] = (0, b[1] + .06 * q, b[2] + .02 * q, b[3])
    return P


def foulees_bondissantes(c, u):
    """Foulée exagérée : appui, longue suspension, genou opposé haut. Le sol défile."""
    def cheville(v):
        # chemin de la cheville par rapport au bassin : pose devant, pousse derrière, talon-fesse, genou haut
        y = cles(v, (0, -.22), (.26, .50), (.40, .62), (.62, .12), (.78, -.38), (.92, -.40), (1, -.22)) if v > .26 else mix(-.22, .50, v / .26)
        z = cles(v, (0, 0), (.26, 0), (.42, .36), (.60, .44), (.76, .40), (.90, .16), (1, 0))
        return y, z, cles(v, (0, 0), (.10, 0), (.26, 60), (.42, 70), (.7, 25), (.9, -5), (1, 0))
    w = (2 * u) % 1  # une foulée
    saut = vol(w, .50, 1.0, .15) + vol(w - 1, .50 - 1, 0, 0)
    z = .90 + saut - .045 * np.sin(np.pi * np.clip(w / .5, 0, 1))
    P = dict(bassin=(0, 0, z, 9), regard=2)
    for s, d in (('L', 0), ('R', .5)):
        v = (u + d) % 1
        y, h, tal = cheville(v)
        h += max(0, -tal) * .0035
        P['pied' + s] = pose_pied(.07, y, talon=tal, h=h + saut * (v > .25), genou=.03, ouvert=2)
        q = np.cos(2 * np.pi * (v - .82))
        P['main' + s] = bras(av(-q * 48, .12), av(-q * 48 + 86, -.12))
    q = np.cos(2 * np.pi * (u - .82))
    P['dos'] = (0, 0, -q * 10)
    return P


# ---------- Gainage ----------
def avant_bras(x, sh_y):
    """Coude sous l'épaule, avant-bras au sol vers l'avant"""
    def f(ctx, sg):
        s = 'L' if sg > 0 else 'R'
        l = ctx.c.lb[s][1]
        return dict(pos=V(sg * (x - .05), sh_y - l, .068 if ctx.c.sexe == 'M' else .060), doigts=(-sg * .15, -1, 0), paume=(-sg, 0, 0), coude=(0, .25, -1), serre=.9, prise=(0, 0))
    return f


def planche_ab(c, t):
    r = np.sin(np.pi * t)
    P, sh = planche(c, c.lb['L'][0] + .042)
    return dict(P, dos=(1.2 * r, 0, 0), tete=6, **deux(avant_bras(.20, sh[1])))


def planche_laterale(c, t):
    r = np.sin(np.pi * t)
    Jp, Ja = c.J['pelvis'], c.J['ankle.L']
    zc = .072

    def bas(a):
        R = rot([0, 1, 0], a)
        return R, V(0, 0, zc) + R @ (Jp - V(.05, Ja[1], Ja[2]))
    f = lambda a: (lambda R, p: (p + R @ (c.J['sh.L'] - Jp))[2])(*bas(a)) - c.lb['L'][0] - .045
    a = resous(f, 60, 95)
    R, p = bas(a)
    sh = p + R @ (c.J['sh.L'] - Jp)
    pied = lambda dz: (lambda ctx, sg: dict(cheville=(0, .01 * sg, zc + dz), genou=(0, -1, 0), R=R @ rot([1, 0, 0], 12)))
    bas_ = lambda ctx, sg: dict(pos=V(ctx.epaule['L'][0], ctx.epaule['L'][1] - c.lb['L'][1], c.ep_main + .003), doigts=(0, -1, 0), paume=(0, 0, -1), coude=(0, .25, -1), serre=0, plat=1, prise=(0, 0))
    haut = lambda ctx, sg: bras((0, 0, 1), (0, 0, 1), paume=(0, -1, 0), serre=.05)(ctx, 1) | dict(pos=ctx.epaule['R'] + V(0, 0, 1) * sum(c.lb['R']) * .99, coude=(1, 0, 0))
    return dict(bassin=(*p, 0), roulis=a, dos=(0, .8 * r, 0), piedL=pied(0), piedR=pied(.095), mainL=bas_, mainR=haut)


def dead_bug(c, t, k):
    P = dict(bassin=couche(c), regard=-88, epaule=(0, 6))
    for s, sg in COTES:
        o = t if sg == k else 0      # bras de ce côté
        j = t if sg == -k else 0     # jambe opposée
        P['main' + s] = bras(arc((.02, 0, 1), (.06, 1, .10), o), arc((.0, 0, 1), (.02, 1, .10), o), paume=(-1, 0, 0), serre=.05)
        P['pied' + s] = jambe(arc((.03, -.04, 1), (.03, -1, .10), j), arc((.0, -1, .04), (.0, -1, .06), j), mix(0, 22, j))
    return P


def quatre_pattes(c, leve=0.):
    z_g = .058 + leve
    l1 = c.lj['L'][0]
    ch = z_g + l1

    def b(p):
        h = rot([1, 0, 0], p) @ (c.J['hip.L'] - c.J['pelvis'])
        return (0, -h[1], ch - h[2], p)
    bras_l = sum(c.lb['L']) * .995 + c.ep_main
    p = resous(lambda q: z_epaule(c, b(q))[2] - bras_l, 40, 110)
    return b(p), z_epaule(c, b(p)), z_g


def genoux_au_sol(c, z_g, orteils=False):
    def f(ctx, sg):
        x = sg * .10
        l2 = c.lj['L'][1]
        if orteils:
            # chevilles à la hauteur qui garde le tibia presque horizontal, orteils posés
            return dict(balle=(x, l2 * .985 - c.av * .25, 0), talon=78, ouvert=0, genou=(0, -1, -.3))
        return dict(cheville=(x, l2 * .995, .065), genou=(0, -1, -.3), R=rot([1, 0, 0], 172))
    return dict(piedL=f, piedR=f)


def bird_dog(c, t, k):
    b, sh, zg = quatre_pattes(c)
    P = dict(bassin=b, dos=(0, 0, 0), regard=82, **genoux_au_sol(c, zg))
    m = au_sol(.17, sh[1] - .02, (.2, 1, 0))
    for s, sg in COTES:
        if sg == k:
            P['main' + s] = lambda ctx, sg: (lambda a, d: dict(pos=a['pos'] * (1 - t) + d['pos'] * t + V(0, 0, .0), plat=t < .3, doigts=arc(a['doigts'], d['doigts'], t), paume=arc(a['paume'], V(-sg, 0, 0), t), coude=(sg * .3, .6, -1 * t), serre=0, prise=mix(a['prise'], (0, 0), t)))(m(ctx, sg), bras((.04, -1, .06), (.02, -1, .08), serre=0)(ctx, sg))
        else:
            P['main' + s] = m
        if sg == -k:
            base = P['pied' + s]

            def leve(ctx, sg, base=base):
                a, d = base(ctx, sg), jambe((.02, 1, .02), (.0, 1, .04), 0)(ctx, sg)
                h = V(0, 0, .10) * np.sin(np.pi * t)
                return dict(cheville=V(*a['cheville']) * (1 - t) + d['cheville'] * t + h * .6, genou=(0, -1 + t, -.4), libre=mix(62, 8, t)) if t > 0 else a
            P['pied' + s] = leve
    return P


def superman(c, t):
    b = (0, 0, .125, 90)
    return dict(bassin=b, dos=(mix(-3, -20, t), 0, 0), tete=mix(-14, -3, t), epaule=(12, 0), **deux(bras((.12, -1, mix(-.10, .22, t)), (.02, -1, mix(-.04, .24, t)), serre=.02)),
                **{f'pied{s}': jambe((.04, 1, mix(-.07, .17, t)), (.02, 1, mix(.0, .22, t)), 56) for s in 'LR'})


def haut_pompe(c, h=None):
    return planche(c, (sum(c.lb['L']) * .99 + c.ep_main) if h is None else h)


def mountain_climbers(c, u):
    P, sh = haut_pompe(c)
    P = dict(P, tete=4, epaule=(0, 8), **deux(au_sol(.20, sh[1] - .02, (.3, 1, 0))))
    for s, d in (('L', 0), ('R', .5)):
        v = (u + d) % 1
        g = doux(1 - abs(v - .5) / .42)
        base = P['pied' + s]

        def f(ctx, sg, g=g, base=base):
            if g < .01:
                return base(ctx, sg)
            q = base(ctx, sg)
            ch0 = c.pied('L' if sg > 0 else 'R', q['balle'], q['talon'], 0)[0]
            h = ctx.hanche['L' if sg > 0 else 'R']
            k0, a0, _ = c.ik(h, ch0, *c.lj['L'], V(0, -.3, -1))
            # la cuisse passe un peu vers l'extérieur pour que le genou ne touche pas le sol
            d1 = arc((k0 - h) * V(sg, 1, 1), (.10, -1, .02), g) + V(.62 * np.sin(np.pi * g) ** .7, 0, 0)
            return jambe(d1, arc((a0 - k0) * V(sg, 1, 1), (-.05, .86, -.48), g ** 1.5) + V(0, 0, .46 * np.sin(np.pi * g) ** .45), mix(-14, 6, g))(ctx, sg)
        P['pied' + s] = f
    return P


def hollow(c, t):
    r = np.sin(np.pi * t)
    return dict(bassin=couche(c, -100), dos=(42 + 1.5 * r, 0, 0), tete=8, epaule=(16, 0), **deux(bras((.07, .97, .42), (.0, .97, .44), serre=.02)), piedL=jambe((.03, -1, .34), (.0, -1, .34), 45), piedR=jambe((.03, -1, .34), (.0, -1, .34), 45))


def planche_dynamique(c, u):
    k = 1 if u < .5 else -1
    v = (2 * u) % 1
    # main k puis l'autre pour monter ; même ordre pour redescendre
    m1 = cles(v, (.05, 0), (.22, 1), (.52, 1), (.70, 0), (1, 0))
    m2 = cles(v, (.24, 0), (.42, 1), (.72, 1), (.90, 0), (1, 0))
    bas, haut = c.lb['L'][0] + .042, sum(c.lb['L']) * .985 + c.ep_main
    P, sh = planche(c, mix(bas, haut, (m1 + m2) / 2), x=.17)
    y0 = planche(c, bas)[1][1]
    for s, sg in COTES:
        q = m1 if sg == k else m2

        def f(ctx, sg, q=q):
            a = avant_bras(.20, y0)(ctx, sg)
            b = au_sol(.20, y0 - .02, (.35, 1, -.2))(ctx, sg)
            wb = b['pos'] - b['prise'][0] * V(0, -1, 0) + b['prise'][1] * V(0, 0, 1)
            leve = .05 * np.sin(np.pi * q)
            return dict(pos=a['pos'] * (1 - q) + wb * q + V(0, 0, leve), doigts=arc(a['doigts'], (0, -1, 0), q), paume=arc(a['paume'], (0, 0, -1), q), coude=arc((sg * .15, .3, -1), (sg * .5, 1, -.1), q), serre=.9 * (1 - q), plat=q > .6, prise=(0, 0))
        P['main' + s] = f
    return dict(P, tete=5, roulis=(m1 - m2) * -k * 5)


def ours(c, t):
    r = np.sin(np.pi * t)
    b, sh, zg = quatre_pattes(c, .035)
    return dict(bassin=b, dos=(1.2 * r, 0, 0), regard=84, **deux(au_sol(.17, sh[1] - .02, (.2, 1, 0))), **genoux_au_sol(c, zg, True))


def planche_inversee(c, t):
    r = np.sin(np.pi * t)
    ch = (0, .078)
    h = sum(c.lb['L']) * .985 + c.ep_main
    p = resous(lambda q: z_epaule(c, rigide(c, ch, q))[2] - h, -40, -95)
    b = rigide(c, ch, p)
    sh = z_epaule(c, b)
    pied = lambda ctx, sg: dict(cheville=(sg * .09, *ch), genou=(0, -.3, 1), R=rot([1, 0, 0], p + 14))
    return dict(bassin=b, dos=(-1.2 * r, 0, 0), tete=6, epaule=(-3, -10), piedL=pied, piedR=pied, **deux(au_sol(.21, sh[1] + .03, (.2, 1, .1))))


def releve_jambes(c, t):
    d = arc((.02, .02, 1), (.02, -1, .13), t)
    return dict(bassin=couche(c), regard=-88, **deux(au_sol(.29, -.06, (1, .1, .3))), piedL=jambe(d, d, 30), piedR=jambe(d, d, 30))


R_BALLON = .27


def rollout(c, t):
    f, p = mix(4, 42, t), mix(22, 56, t)
    g = V(0, 0, .075)
    pel = g + rot([1, 0, 0], f) @ V(0, 0, c.lj['L'][0])
    sh = z_epaule(c, (0, pel[1], pel[2], p))
    z = 2 * R_BALLON + .038
    y = cles(t, (0, sh[1] - .06), (1, sh[1] - .22))

    def m(ctx, sg):
        s = 'L' if sg > 0 else 'R'
        l1, l2 = c.lb[s]
        e = ctx.epaule[s]
        dz = e[2] - z
        yc = e[1] - np.sqrt(max(l1 * l1 - dz * dz - .03 ** 2, .0004))
        return dict(pos=V(sg * .10, yc - l2 * .97, z), doigts=(-sg * .2, -1, 0), paume=(-sg, 0, 0), coude=(sg * .2, .3, -1), serre=.9, prise=(0, 0))
    pied = lambda ctx, sg: dict(cheville=(sg * .10, c.lj['L'][1] * .995, .07), genou=(0, -1, -.3), R=rot([1, 0, 0], 172))
    return dict(bassin=(0, pel[1], pel[2], p), dos=(4, 0, 0), regard=mix(40, 66, t), epaule=(mix(2, 12, t), 6), piedL=pied, piedR=pied, **deux(m))


# ---------- Haut du corps ----------
def pompes(c, t):
    P0, sh0 = haut_pompe(c)
    P, sh = haut_pompe(c, mix(sh0[2], .185, t))
    return dict(P, tete=4, epaule=(0, mix(8, -8, t)), **deux(au_sol(.29, sh0[1] + .05, (.75, 1, .15), doigts=(.12, -1, 0))))


H_CHAISE = .45


def dips_chaise(c, t):
    haut = H_CHAISE + sum(c.lb['L']) * .955 + c.ep_main
    z = mix(haut, H_CHAISE + c.lb['L'][1] + .03, t) - (c.J['sh.L'] - c.J['pelvis'])[2] + mix(.02, 0, t)
    return dict(bassin=(0, -.20, z, mix(-2, 6, t)), regard=0, epaule=(mix(-4, 7, t), -6), **deux(au_sol(.25, -.055, (.15, 1, .1), h=H_CHAISE, doigts=(.0, -1, -.25))), **pieds(.12, -.72, genou=.05, ouvert=4))


POTEAU = -1.25


def tirage_elastique(c, t):
    m = lambda ctx, sg: bras(arc((.02, -1, -.10), (.22, .62, -.8), t), arc((-.02, -1, -.02), (-.12, -1, .02), t), paume=(-1, 0, 0), serre=1)(ctx, sg)
    return dict(bassin=debout(c, .12, 0, 8, 10, 1), dos=(mix(2, -4, t), 0, 0), regard=0, epaule=(0, mix(12, -14, t)), **deux(m), **pieds(.12, genou=.06))


def penche(c, p, x=.13, flex=22):
    return debout(c, x, 0, 6, 10 + flex + max(0, p - 45) * .22, p)


def y_raise(c, t):
    p = 47
    m = lambda ctx, sg: bras(arc((.03, -.05, -1), ctx.Rt.T @ ctx.Rt @ np.array((.50, 0, 0)) + rot([1, 0, 0], p) @ V(0, -.10, 1), t), arc((.0, -.05, -1), V(.42, 0, 0) + rot([1, 0, 0], p) @ V(0, -.10, 1), t), paume=(-1, .0, -.0), serre=.3)(ctx, sg)
    return dict(bassin=penche(c, p), dos=(-4, 0, 0), regard=34, epaule=(mix(0, 14, t), mix(4, -4, t)), **deux(m), **pieds(.13, genou=.06))


def suite_dirs(t, *k):
    """Directions successives, à parts égales"""
    n = len(k) - 1
    i = min(int(t * n), n - 1)
    return arc(k[i], k[i + 1], t * n - i)


def nage_elastique(c, t):
    p = 74
    d1 = suite_dirs(t, (.10, -1, .06), (.45, -.80, -.12), (.40, .25, -.45), (.14, .92, -.34))
    d2 = suite_dirs(t, (.0, -1, .0), (-.10, -.25, -1), (-.15, .20, -1), (.0, .82, -.56))
    pm = suite_dirs(t, (0, 0, -1), (0, 1, -.1), (0, 1, .1), (0, .4, 1))
    return dict(bassin=penche(c, p), dos=(-3, 0, 0), regard=58, epaule=(mix(14, 0, t), mix(6, -4, t)), **deux(bras(d1, d2, paume=pm, serre=.35)), **pieds(.13, genou=.06))


BARRE_H = 2.28


def tractions(c, t):
    y = mix(.0, .10, t)
    p = mix(-2, -12, t)
    v = rot([1, 0, 0], p) @ (c.J['sh.L'] - c.J['pelvis'])
    haus = np.linalg.norm(c.J['sh.L'] - c.J['clav.L']) * np.sin(np.radians(24))  # épaules hautes en suspension
    sh_z = mix(BARRE_H - np.sqrt(portee(c, .975) ** 2 - .10 ** 2) - haus, BARRE_H - .17, t)
    m = main((.30, 0, BARRE_H), (-.06, -.12, 1), (0, -1, -.12), (.55, mix(-.1, .35, t), -1))
    return dict(bassin=(0, y - v[1], sh_z - v[2], p), dos=(mix(0, -8, t), 0, 0), regard=mix(-10, -6, t), epaule=(mix(24, -3, t), mix(2, -8, t)), **deux(m),
                piedL=jambe(av(-6), av(-42), 25), piedR=jambe(av(-3), av(-36), 25))


def rowing_haltere(c, t):
    p = 78 if c.sexe == 'M' else 81
    b = debout(c, .13, 0, 8, 36, p)
    m = lambda ctx, sg: bras(arc((.03, -.05, -1), (.10, .92, .30), t), arc((.0, -.03, -1), (.0, -.06, -1), t), paume=(-1, 0, 0), serre=1)(ctx, sg)
    sh = z_epaule(c, b)
    appui = au_sol(.15, sh[1] - .06, (.3, 1, 0), h=BANC_H)
    P = dict(bassin=(0, b[1], b[2] , p), dos=(-4, 0, 0), regard=62, epauleR=(0, mix(8, -12, t)), epauleL=(0, 2), mainR=m, mainL=appui)
    P['piedR'] = pose_pied(.13, .24, genou=.05, ouvert=6)
    P['piedL'] = pose_pied(.12, -.16, genou=.04, ouvert=4)
    return P


def developpe_epaules(c, t):
    d1, d2 = arc((.62, -.42, -.62), (.18, -.06, 1), t), arc((.02, -.12, 1), (-.16, .0, 1), t)
    return dict(bassin=debout(c, .13), dos=(0, 0, 0), regard=0, epaule=(mix(3, 26, t), 0), **deux(bras(d1, d2, paume=(0, -1, 0), serre=1)), **pieds(.13))


BARRE_TIRAGE = lambda c, t: mix((-.10, 1.66 if c.sexe == 'M' else 1.60), (-.14, 1.14), t)


def tirage_vertical(c, t):
    m = main((.40, *BARRE_TIRAGE(c, t)), (-.12, mix(-.25, -.1, t), 1), (0, -1, mix(-.25, -.1, t)), (.6, mix(-.1, .45, t), -1))
    return dict(bassin=(0, 0, .60, mix(-4, -10, t)), dos=(mix(0, -9, t), 0, 0), regard=mix(-14, -4, t), epaule=(mix(20, -4, t), mix(3, -8, t)), **deux(m), **pieds(.17, -.43, genou=.15))


def tirage_bras_tendus(c, t):
    th = mix(122, 8, t)
    return dict(bassin=penche(c, 22, flex=8), dos=(-2, 0, 0), regard=mix(6, 12, t), epaule=(mix(16, -5, t), 0), **deux(bras(av(th, .12), av(th + 5, .06), paume=np.cross((1, 0, 0), av(th)), serre=1)), **pieds(.13, genou=.06))


def coude_haut(c, t):
    p = 74
    d1 = V(.30, -1, .10)
    d2 = arc((.02, -1, .04), (-.06, -.10, -1), t)
    return dict(bassin=penche(c, p), dos=(-3, 0, 0), regard=58, epaule=(14, 6), **deux(bras(d1, d2, paume=arc((0, 0, -1), (0, 1, -.1), t), serre=.35)), **pieds(.13, genou=.06))


def pullover(c, t):
    th = mix(0, 82, t)
    d = V(0, np.sin(np.radians(th)), np.cos(np.radians(th)))

    def m(ctx, sg):
        s = 'L' if sg > 0 else 'R'
        e = ctx.epaule[s] * V(0, 1, 1)
        return dict(pos=e + d * (np.sqrt((sum(c.lb[s]) * .955) ** 2 - .13 ** 2) + .07) + V(sg * .035, 0, 0), doigts=d + V(-sg * .4, 0, 0), paume=V(-sg, 0, 0), coude=np.cross(d, (1, 0, 0)) * -1 + V(sg * .8, 0, 0), serre=.8)
    return dict(bassin=couche(c), regard=-88, epaule=(mix(0, 14, t), 5), **deux(m), **pieds(.13, -.50, genou=.05, ouvert=4))


H_TABLE = .78


def rowing_table(c, t):
    ch = (0, .072)
    f = lambda h: resous(lambda q: z_epaule(c, rigide(c, ch, q))[2] - h, -20, -105)
    y = z_epaule(c, rigide(c, ch, f(H_TABLE - .20)))[1] - .11
    # départ : la hauteur où les bras sont tendus
    bas = resous(lambda h: np.hypot(*(z_epaule(c, rigide(c, ch, f(h)))[1:] - V(y + .012, H_TABLE - .02))) - portee(c, .985), .15, .6)
    p = f(mix(bas, H_TABLE - .20, t))
    b = rigide(c, ch, p)
    rowing_table.bord = y
    pied = lambda ctx, sg: dict(cheville=(sg * .09, *ch), genou=(0, -.3, 1), R=rot([1, 0, 0], p + 4))
    m = main((.24, y + .012, H_TABLE - .02), (0, -.55, 1), (0, -1, -.4), (.55, .8, -.4), serre=.75)
    return dict(bassin=b, tete=10, epaule=(0, mix(10, -10, t)), piedL=pied, piedR=pied, **deux(m))


def battements(c, u):
    s = np.sin(2 * np.pi * u)
    j = lambda q: jambe((.03, 1, .065 + .115 * q), (.02, 1, .06 + .09 * q - .07 * np.cos(2 * np.pi * u) * np.sign(q + 1e-9)), 52)
    return dict(bassin=(0, 0, .125, 90), dos=(-5, 0, 0), tete=-9, epaule=(12, 0), **deux(bras((.10, -1, -.08), (.0, -1, -.06), serre=.02)), piedL=j(s), piedR=j(-s))


# ---------- Échauffement ----------
def balances_jambe(c, t):
    th = mix(-30, 58, t)
    b = debout(c, .05)
    bend = 44 + 34 * np.sin(np.pi * min(1, t / .82)) - 28 * t
    mur = lambda ctx, sg: main((.56, -.10, 1.20), (.0, -.2, 1), (1, 0, 0), (.0, 1, -1), serre=0, prise=(.06, c.ep_main))(ctx, sg) | dict(plat=1)
    return dict(bassin=(-.05, b[1], b[2], mix(4, -2, t)), regard=0, dos=(mix(-2, 2, t), 0, 0), piedL=pose_pied(.055, 0, genou=.02, ouvert=3), piedR=jambe(av(th), av(th - bend), 10), mainL=mur, mainR=bras(av(mix(24, -20, t), .14), av(mix(40, 0, t), .04)))


def moulinets_bras(c, u):
    th = 5 - 360 * u  # vers l'avant : la main monte derrière et redescend devant
    d = av(th, .16)
    el = 22 * (1 - np.cos(np.radians(th))) / 2
    return dict(bassin=debout(c, .12), regard=0, epaule=(el, 0), **deux(bras(d, d, paume=(-1, 0, 0), serre=.05)), **pieds(.12))


# ---------- En salle, kettlebell, élastiques ----------
Z_CURL = .62


def leg_curl(c, t):
    b = (0, 0, Z_CURL + .125, 88)
    d2 = arc((.0, 1, -.02), (.0, .10, 1), t * .98)
    return dict(bassin=b, dos=(-4, 0, 0), tete=-2, **deux(main((.22, -.62, Z_CURL - .10), (0, -.3, -1), (-1, 0, 0), (1, .5, .1), serre=1)), piedL=jambe((.0, 1, -.02), d2, 0), piedR=jambe((.0, 1, -.02), d2, 0))


Z_SIEGE = .56


def leg_extension(c, t):
    d2 = av(mix(-8, 86, t))
    return dict(bassin=(0, 0, Z_SIEGE + .095, -10), regard=0, **deux(main((.27, -.04, Z_SIEGE + .02), (0, -.5, -1), (-1, 0, 0), (.4, 1, .3), serre=1)), piedL=jambe(av(88), d2, 0), piedR=jambe(av(88), d2, 0))


def mollets_assis(c, t):
    tal = mix(-20, 34, t)
    h = .14
    y = -c.lj['L'][0] + .02
    m = main((.17, -c.lj['L'][0] + .02, .735), (-.5, -1, -.3), (0, .1, -1), (1, .8, -.2), serre=1)
    return dict(bassin=(0, 0, .60, 2), regard=0, **deux(m), **pieds(.12, y, talon=tal, h=h, genou=.03, ouvert=2))


def tirage_horizontal(c, t):
    m = lambda ctx, sg: main((.055, mix(y_tendu(ctx, sg, .055, .83), -.22, t), mix(.83, .80, t)), (-.1, -1, .15), (-1, 0, 0), (mix(.3, .25, t), .7, -1), serre=1)(ctx, sg)
    pied = lambda ctx, sg: dict(cheville=(sg * .13, -.80, .42), genou=(sg * .1, -.3, 1), R=rot([1, 0, 0], -72))
    return dict(bassin=(0, 0, .46, mix(4, -4, t)), dos=(mix(4, -5, t), 0, 0), regard=0, epaule=(0, mix(14, -14, t)), **deux(m), piedL=pied, piedR=pied)


def developpe_machine(c, t):
    m = lambda ctx, sg: main((mix(.36, .27, t), mix(-.27, y_tendu(ctx, sg, .27, 1.01, .96), t), 1.01), (mix(0, -.1, t), -1, .15), (0, -.12, -1), (1, .55, -.35), serre=1)(ctx, sg)
    return dict(bassin=(0, 0, .60, -8), dos=(-2, 0, 0), regard=0, epaule=(0, mix(-10, 6, t)), **deux(m), **pieds(.17, -.43, genou=.15))


def sdt_kettlebell(c, t):
    b = debout(c, .20, 0, mix(1, 16, t), mix(3, 66, t), mix(1, 52, t))
    m = pendu(.05, mix(-.17, -.12, t), coude=(1, .4, .2))
    return dict(bassin=b, dos=(mix(0, -6, t), 0, 0), regard=mix(0, 30, t), **deux(m), **pieds(.20, ouvert=16, genou=.36))


def pas(c, u, pas_=.30, talon=30):
    """Marche sur place à l'image : renvoie (y, h, talon) du pied pour l'instant v"""
    def f(v):
        if v < .60:
            q = v / .60
            return mix(-pas_, pas_, q), 0., cles(q, (0, -10), (.15, 0), (.7, 0), (1, talon))
        q = (v - .60) / .40
        return cles(q, (0, pas_), (1, -pas_)), .09 * np.sin(np.pi * q), cles(q, (0, talon), (.5, 18), (1, -10))
    return [(y, h + max(0, -tal) * .0035, tal) for y, h, tal in (f(u), f((u + .5) % 1))]  # le talon touche en premier


def marche_fermier(c, u):
    a, b = pas(c, u, .26)
    z = debout(c, .1)[2] - .048 + .010 * np.cos(4 * np.pi * (u - .3))
    q = np.cos(2 * np.pi * u)
    P = dict(bassin=(0, 0, z, 2), lacet=0, dos=(0, 0, 3 * q), regard=0, epaule=(-2, -4), **deux(bras(av(2, .14), av(4, .05), serre=1)))
    P['piedL'] = pose_pied(.08, a[0], talon=a[2], h=a[1], genou=.03, ouvert=5)
    P['piedR'] = pose_pied(.08, b[0], talon=b[2], h=b[1], genou=.03, ouvert=5)
    return P


def pallof(c, t):
    # l'élastique tire de côté, le buste ne tourne pas
    m = lambda ctx, sg: dict(pos=V(sg * .012, mix(-.25, y_tendu(ctx, sg, 0, 1.27, .93), t), mix(1.20, 1.27, t)), doigts=ctx.Rt @ V(-sg * .75, -.75, .25), paume=ctx.Rt @ V(-sg, .25, 0), coude=ctx.Rt @ V(sg, .3, -.8), serre=.8, prise=(.05, .02))
    return dict(bassin=debout(c, .19, 0, 12, 16, 3), regard=0, epaule=(0, mix(4, 12, t)), **deux(m), **pieds(.19, genou=.2))


def rotation_externe(c, t):
    b = debout(c, .12)
    tr = lambda ctx, sg: bras((.05, .02, -1), arc((-.75, -.80, .02), (.70, -.85, .02), t), paume=arc((-.8, .75, 0), (-.85, -.70, 0), t), serre=1)(ctx, sg)
    return dict(bassin=b, regard=0, epauleL=(0, mix(4, -8, t)), epauleR=(0, 0), mainL=tr, mainR=bras(av(2, .10), av(8, .02)), **pieds(.12))


def marche_laterale(c, u):
    """Pas chassés, élastique autour des cuisses : le sol défile vers la droite de l'écran"""
    # L écarte puis R rejoint
    v = lambda x: .32 * x  # vitesse du sol, par boucle : le pied posé avance avec lui
    xl = cles(u, (0, .15), (.45, .15 + v(.55))) if u < .45 else .15 + v(1 - u)
    xr = .15 + v(u) if u < .5 else cles(u, (.5, .31), (.95, .15 - v(.05))) if u < .95 else .15 - v(1 - u)
    hl, hr = .05 * np.sin(np.pi * np.clip(u / .45, 0, 1)), .05 * np.sin(np.pi * np.clip((u - .5) / .45, 0, 1))
    b = debout(c, .23, 0, 24, 48, 26)
    f = lambda x, h: (lambda ctx, sg: dict(balle=(sg * x, -c.av, h), talon=0, ouvert=3, genou=(sg * .22, -1, .15)))
    return dict(bassin=b, dos=(-5, 0, 0), regard=6, piedL=f(xl, hl), piedR=f(xr, hr), **deux(POITRINE))


# tempo : secondes vers l'arrivée, tenue, retour, tenue (celui des fiches de l'app).
# cycle : durée d'une boucle pour les mouvements qui ne reviennent pas par le même chemin.
# az : 0 = de face, 90 = son côté gauche, -90 = son côté droit, 180 = de dos.
TENUE = dict(tempo=(2.4, 0, 2.4, 0), ips=6)
E = lambda pose, tempo, hot, mat=(), az=-48, el=9, **k: dict(pose=pose, **(dict(tempo=tempo) if isinstance(tempo, tuple) else dict(cycle=tempo) if isinstance(tempo, (int, float)) else tempo), hot=hot, materiel=mat, cam=dict(az=az, el=el), **k)
A = lambda f, tempo, *a, **k: {**E(None, 1, *a, **k), **alterne(f, tempo)}
CU, FE, IS, MO, AB, OB, LO, DO, HD, EP, PE, BI, TR = 'cuisses fessiers ischios mollets abdos obliques lombaires dos haut_dos epaules pecs biceps triceps'.split()
D = True
EXOS = {
    'squat': E(squat, (2, .3, 1, .5), [CU, FE], debout=D),
    'fente_arriere': A(fente, (1.6, .4, 1.2, .5), [CU, FE], az=-62),
    'squat_bulgare': E(squat_bulgare, (2, .3, 1, .5), [CU, FE], [('banc', dict(y=.92))], az=62),
    'step_up': E(step_up, (1.2, .4, 2, .4), [CU, FE], [('caisse', dict(y0=-.12, y1=-.62, h=H_BOX))], az=-62),
    'chaise': E(chaise, TENUE, [CU], [('mur', {})], az=-58),
    'pont': E(pont, (1, 1, 2, .4), [FE, IS], [('tapis', dict(y0=.45, y1=-1.15))], az=-66, el=13),
    'pont_1j': E(pont_1j, (1, 1, 2, .4), [FE, IS], [('tapis', dict(y0=.45, y1=-1.15))], az=-66, el=13),
    'sdt_1j': E(sdt_1j, (2, .4, 1, .5), [IS, FE], az=-116, debout=D),
    'mollets': E(mollets, (1, 1, 2, .4), [MO], az=-138, el=5, debout=D),
    'mollets_1j': E(mollets_1j, (3, .3, 1, 1), [MO], [('caisse', dict(y0=-.075, y1=-.45, h=H_MARCHE, x=.8)), ('mur_face', dict(y=-.46))], az=132, el=7),
    'nordic': E(nordic, (4, .2, 2, 1), [IS], ['coussin', 'cale'], az=-112),
    'squat_goblet': E(squat_goblet, (2, .3, 1, .5), [CU, FE], ['kettlebell'], debout=D, charge=16),
    'sdt_roumain': E(sdt_roumain, (2, .3, 1, .5), [IS, FE, LO], ['halteres'], az=-112, debout=D),
    'kb_swing': E(kb_swing, (.6, .15, .6, .15), [FE, IS], ['kettlebell_bras'], az=-108),
    'presse': E(presse, (2, .2, 1, .5), [CU, FE], ['presse'], az=-62, el=12),
    'hip_thrust': E(hip_thrust, (1, 1, 2, .4), [FE, IS], [('banc', dict(y=.17))], az=-52, el=14),
    'hip_thrust_barre': E(hip_thrust_barre, (1, 1, 2, .4), [FE, IS], [('banc', dict(y=.17)), 'barre'], az=-48, el=16),
    'squat_barre': E(squat_barre, (2, .3, 1, .5), [CU, FE, AB], ['barre_dos', 'rack'], az=-140, el=10, debout=D, charge=50),
    'squat_saute': E(squat_saute, 2.0, [CU, FE, MO], az=-52, fixe=(.24, .51)),
    'fentes_sautees': E(fentes_sautees, 2.4, [CU, FE], az=-66, fixe=(.05, .26)),
    'sauts_pointes': E(sauts_pointes, .9, [MO], az=-62, fixe=(.05, .31)),
    'montees_genoux': E(montees_genoux, .7, [CU, MO], az=-60, fixe=(0, .5)),
    'box_jump': E(box_jump, 4.2, [CU, FE, MO], [('caisse', dict(y0=Y_BOX, y1=Y_BOX - .62, h=H_BOX))], az=-62, fixe=(.10, .40)),
    'reception_contrebas': E(reception_contrebas, 3.6, [CU, FE, MO], [('caisse', dict(y0=.42, y1=-.06, h=H_BOX))], az=-60, fixe=(0, .7), fondu=D),
    'sauts_ligne': E(sauts_ligne, .62, [MO], ['ligne'], az=-62, fixe=(.03, .53)),
    'cloche_pied': E(cloche_pied, .62, [MO, CU, FE], [('reperes', dict(v=1.61))], az=-66, fixe=(.1, .65)),
    'saut_longueur': E(saut_longueur, 3.6, [FE, CU, MO], ['ligne_depart'], az=-72, fixe=(.19, .7), fondu=D),
    'foulees_bondissantes': E(foulees_bondissantes, 1.0, [FE, CU, MO], [('reperes', dict(v=2.77))], az=-72, fixe=(.1, .37)),
    'sauts_groupes': E(sauts_groupes, 1.8, [CU, FE, AB], az=-58, fixe=(.22, .5)),
    'planche': E(planche_ab, TENUE, [AB, EP], ['tapis_ventre'], az=-66, el=12),
    'planche_laterale': E(planche_laterale, TENUE, [OB, FE], ['tapis_cote'], az=-28, el=17),
    'dead_bug': A(dead_bug, (2, .5, 2, .5), [AB], [('tapis', dict(y0=.85, y1=-.95))], az=-62, el=18),
    'bird_dog': A(bird_dog, (2, 1, 2, .5), [AB, LO, FE], [('tapis', dict(y0=.65, y1=-.75))], az=-62, el=13),
    'superman': E(superman, (1, 2, 1, .6), [LO, HD, FE], [('tapis', dict(y0=1.0, y1=-1.1))], az=-64, el=17),
    'mountain_climbers': E(mountain_climbers, .8, [AB, EP], ['tapis_ventre'], az=-66, el=12, fixe=(0, .5)),
    'hollow': E(hollow, TENUE, [AB], [('tapis', dict(y0=.9, y1=-1.0))], az=-66, el=14),
    'planche_dynamique': E(planche_dynamique, 5.2, [AB, EP, TR], ['tapis_ventre'], az=-56, el=14, fixe=(0, .24)),
    'ours': E(ours, TENUE, [AB, EP, CU], [('tapis', dict(y0=.65, y1=-.75))], az=-62, el=11),
    'planche_inversee': E(planche_inversee, TENUE, [FE, IS, LO, EP], [('tapis', dict(y0=1.45, y1=-.25))], az=-68, el=9),
    'releve_jambes': E(releve_jambes, (3, .3, 1.5, .6), [AB], [('tapis', dict(y0=.75, y1=-1.0))], az=-66, el=14),
    'rollout_ballon': E(rollout, (2, .5, 2, .5), [AB, EP], ['ballon', ('coussin', dict(h=.02))], az=-66, el=10),
    'pompes': E(pompes, (2, .2, 1, .5), [PE, TR, AB], ['tapis_ventre'], az=-52, el=13),
    'dips_chaise': E(dips_chaise, (2, .2, 1, .5), [TR], [('banc', dict(y=.115, h=H_CHAISE))], az=-112, el=11),
    'tirage_elastique': E(tirage_elastique, (1, 1, 2, .4), [HD, EP], [('elastique', dict(z=1.28))], az=-128, el=12),
    'y_raise': E(y_raise, (2, 1, 2, .5), [HD, EP], az=-140, el=20, debout=D),
    'nage_elastique': E(nage_elastique, (1.2, .2, 2, .3), [DO, TR], [('elastique', dict(z=1.35))], az=-104, el=16),
    'tractions': E(tractions, (1, .4, 2.5, .6), [DO, BI], ['barre_traction'], az=148, el=4),
    'rowing_haltere': E(rowing_haltere, (1, 1, 2, .4), [DO, HD, EP], ['banc_long', ('halteres', dict(cotes='R'))], az=-104, el=17),
    'developpe_epaules': E(developpe_epaules, (1, .3, 2, .4), [EP, TR], ['halteres'], az=-32, el=7),
    'tirage_vertical': E(tirage_vertical, (1, .4, 2, .4), [DO, BI], ['poulie'], az=140, el=12),
    'tirage_bras_tendus': E(tirage_bras_tendus, (1, .3, 2, .3), [DO, TR], [('elastique', dict(z=2.05))], az=-122, el=8),
    'coude_haut': E(coude_haut, (1, .3, 2, .3), [EP, DO], [('elastique', dict(z=1.35))], az=-84, el=14),
    'pullover': E(pullover, (2, .3, 1, .5), [DO, PE, TR], [('tapis', dict(y0=.85, y1=-.75)), 'haltere_deux_mains'], az=-62, el=18),
    'rowing_table': E(rowing_table, (1, .4, 2, .4), [HD, DO, BI], ['table'], az=-118, el=7),
    'battements': E(battements, .6, [FE, LO, IS], [('tapis', dict(y0=1.0, y1=-1.1))], az=-112, el=17, fixe=(.25, .75)),
    'balances_jambe': E(balances_jambe, (.9, 0, .9, 0), [CU, FE], ['mur_cote'], az=-64),
    'moulinets_bras': E(moulinets_bras, 1.8, [EP], az=-52, fixe=(0, .5)),
    'leg_curl': E(leg_curl, (1, .5, 2, .4), [IS], ['leg_curl'], az=-112, el=14),
    'leg_extension': E(leg_extension, (1, .5, 2, .4), [CU], ['leg_extension'], az=-58, el=11),
    'mollets_assis': E(mollets_assis, (1, 1, 2, .5), [MO], ['mollets_assis'], az=-108, el=9),
    'tirage_horizontal': E(tirage_horizontal, (1, .5, 2, .4), [HD, DO, BI], ['poulie_basse'], az=-128, el=14),
    'developpe_machine': E(developpe_machine, (1, .3, 2, .4), [PE, TR, EP], ['developpe'], az=-40, el=11),
    'sdt_kettlebell': E(sdt_kettlebell, (2, .3, 1, .5), [FE, IS, LO], ['kettlebell_bras'], az=-65, debout=D),
    'marche_fermier': E(marche_fermier, 1.2, [AB, HD], ['kettlebells', ('reperes', dict(v=.722))], az=-48, fixe=(0, .5)),
    'pallof': E(pallof, (1.5, 1, 1.5, .5), [OB, AB], [('elastique', dict(z=1.24, x=-1.15))], az=-32, el=10),
    'rotation_externe': E(rotation_externe, (1.5, .5, 2, .4), [EP], [('elastique', dict(z=None, x=-1.0, cotes='L', manche=.034))], az=16, el=10),
    'marche_laterale': E(marche_laterale, 1.5, [FE], ['bande_cuisses', ('reperes', dict(v=.2133, lat=D))], az=156, el=8, fixe=(0, .47)),
}


def ips(e):
    return e.get('ips', IPS)


def temps(e):
    """Positions des images à calculer : tout le cycle, ou l'aller sur la durée du sens le plus lent"""
    if 'cycle' in e:
        n = round(e['cycle'] * ips(e))
        return np.arange(n) / n
    x = np.linspace(0, 1, round(max(e['tempo'][0], e['tempo'][2]) * ips(e)) + 1)
    return doux(x)


def fixes(e):
    """Départ et arrivée, pour les vignettes"""
    return e.get('fixe', (0, .5 if 'ips' in e else 1))
