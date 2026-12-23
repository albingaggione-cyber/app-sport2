"""Matériel, machines et décor : chaque fonction pose ses objets et renvoie, s'ils bougent, de quoi les replacer à chaque image"""
import bpy
import numpy as np
from mathutils import Matrix, Vector
from corps import V, rot, unit
import exercices as X
from exercices import BANC_H, BARRE_HANCHE, BARRE_TIRAGE


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def mat(nom, hexa, rough=.5, metal=0.0):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(hexa), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


# ---------- Formes simples ----------
def objet(me, nom, m, smooth=True):
    o = bpy.data.objects.new(nom, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return o


def tube(pts, r, m, nom='tube', res=6):
    cu = bpy.data.curves.new(nom, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*q, 1)
    cu.materials.append(m)
    o = bpy.data.objects.new(nom, cu)
    bpy.context.scene.collection.objects.link(o)
    return o


def coude_rond(pts, r=.05, n=8):
    """Ligne brisée -> coins arrondis"""
    pts = [V(*p) for p in pts]
    out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        k = min(r, np.linalg.norm(a - b) / 2.01, np.linalg.norm(c - b) / 2.01)
        p, q = b + unit(a - b) * k, b + unit(c - b) * k
        out += [(1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q for t in np.linspace(0, 1, n)]
    return out + [pts[-1]]


def pave(centre, taille, m, arrondi=.02, nom='pave'):
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre)
    o = bpy.context.object
    o.scale = taille
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments = arrondi, 4
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    o.modifiers.new('n', 'WEIGHTED_NORMAL')
    return o


def cylindre(a, b, r, m, arrondi=.006):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=(b - a).length, vertices=64, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = (b - a).to_track_quat('Z', 'Y')
    bv = o.modifiers.new('b', 'BEVEL')
    bv.width, bv.segments, bv.limit_method = arrondi, 3, 'ANGLE'
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    o.modifiers.new('n', 'WEIGHTED_NORMAL')
    return o


def groupe(objs):
    e = bpy.data.objects.new('groupe', None)
    bpy.context.scene.collection.objects.link(e)
    for o in objs:
        o.parent = e
    return e


def place(o, pos, R=np.eye(3)):
    o.matrix_world = Matrix.Translation(Vector(pos)) @ Matrix(R.tolist()).to_4x4()


def fil(o, a, b, e=1):
    """Étire un cylindre de longueur 1 de a jusqu'à b"""
    a, b = Vector(a), Vector(b)
    o.matrix_world = Matrix.LocRotScale((a + b) / 2, (b - a).to_track_quat('Z', 'Y'), (e, e, (b - a).length))


def tige(r, m):
    return cylindre((0, 0, 0), (0, 0, 1), r, m, 0)


def hors_cadre(*os_):
    """Décor que la caméra n'a pas besoin de montrer en entier"""
    for o in os_:
        o['hors_cadre'] = 1


# ---------- Charges tenues ----------
def boule(M):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.088, segments=64, ring_count=32, location=(0, 0, -.135))
    b = bpy.context.object
    b.scale = (1, .92, .95)
    b.data.materials.append(M['fonte'])
    for p in b.data.polygons:
        p.use_smooth = True
    bande = cylindre((0, 0, -.142), (0, 0, -.128), .0885, M['clair'], .003)
    bande.scale = (1, .92, 1)
    anse = tube(coude_rond([(-.045, 0, -.075), (-.062, 0, .03), (.062, 0, .03), (.045, 0, -.075)], .04), .0155, M['fonte'], res=10)
    g = groupe([b, bande, anse])
    return g


def poulie(c, M):
    yp = -.13                      # aplomb de la poulie
    pave((0, .02, .445), (.36, .36, .07), M['cuir'], .025)
    tube([(0, .02, .41), (0, .02, .03)], .03, M['metal'])
    tube([(0, .12, .03), (0, -.95, .03)], .03, M['metal'])
    for y in (.12, -.95):
        tube([(-.32, y, .03), (.32, y, .03)], .03, M['metal'])
    # boudins au-dessus des cuisses
    cylindre((-.27, -.23, .725), (.27, -.23, .725), .055, M['cuir'], .015)
    tube([(0, -.23, .725), (0, -.80, .725)], .02, M['metal'])
    # tour, bras et poids
    for x in (-.17, .17):
        tube(coude_rond([(x, -.95, .03), (x, -.95, 2.18), (x * .3, yp, 2.18)], .08), .025, M['metal'])
    for x in (-.09, .09):
        tube([(x, -.88, .05), (x, -.88, 2.1)], .008, M['chrome'])
    cylindre((-.02, yp, 2.12), (.02, yp, 2.12), .06, M['fonte'], .01)
    for i in range(5):
        pave((0, -.88, .10 + i * .052), (.27, .11, .046), M['fonte'], .008)
    charge = groupe([pave((0, 0, i * .052), (.27, .11, .046), M['clair'] if i == 0 else M['fonte'], .008) for i in range(4)])
    cable1, cable2 = cylindre((0, 0, 0), (0, 0, 1), .005, M['cable'], 0), cylindre((0, 0, 0), (0, 0, 1), .005, M['cable'], 0)
    b = tube(coude_rond([(-.56, 0, -.09), (-.44, 0, 0), (.44, 0, 0), (.56, 0, -.09)], .05), .0145, M['chrome'])
    y0, z0 = BARRE_TIRAGE(c, 0)

    def maj(Q, t):
        y, z = BARRE_TIRAGE(c, t)
        place(b, (0, y, z))
        fil(cable1, (0, y, z), (0, yp, 2.12))
        zc = .10 + 5 * .052 + (z0 - z)
        place(charge, (0, -.88, zc))
        fil(cable2, (0, -.88, zc + .2), (0, -.88, 2.15))
    return maj



def kettlebell(c, M):
    g = boule(M)
    return lambda Q, t: place(g, (Q['prise.L'] + Q['prise.R']) / 2, Q['ctx'].Rt)


def axe_main(Q, s):
    """Axe de la poignée tenue : en travers de la main"""
    d, p, _ = Q['ctx'].c.main0[s]
    return Q[f'Rm.{s}'] @ np.cross(d, p), Q[f'Rm.{s}'] @ d


def base(z, x):
    """Repère d'axes z et x (x rendu perpendiculaire)"""
    z = unit(z)
    x = unit(x - (x @ z) * z)
    return np.stack([x, np.cross(z, x), z], 1)


def kettlebell_bras(c, M):
    """Kettlebell pendu au bout des deux bras"""
    g = boule(M)

    def maj(Q, t):
        R = base(-(axe_main(Q, 'L')[1] + axe_main(Q, 'R')[1]), V(1, 0, 0))
        place(g, (Q['prise.L'] + Q['prise.R']) / 2 - R @ V(0, 0, .03), R)
    return maj


def kettlebells(c, M):
    g = {s: boule(M) for s in 'LR'}

    def maj(Q, t):
        for s in 'LR':
            R = base(V(0, 0, 1), axe_main(Q, s)[0])
            place(g[s], Q[f'prise.{s}'] - R @ V(0, 0, .03), R)
    return maj


def haltere(M):
    p = [cylindre((-.075, 0, 0), (.075, 0, 0), .015, M['chrome'], .002)]
    for s in (-1, 1):
        p += [cylindre((s * .062, 0, 0), (s * .142, 0, 0), .052, M['fonte'], .012), cylindre((s * .095, 0, 0), (s * .110, 0, 0), .0535, M['clair'], .003)]
    return groupe(p)


def halteres(c, M, cotes='LR'):
    g = {s: haltere(M) for s in cotes}

    def maj(Q, t):
        for s in cotes:
            a, d = axe_main(Q, s)
            place(g[s], Q[f'prise.{s}'], base(d, a))
    return maj


def haltere_deux_mains(c, M):
    g = haltere(M)

    def maj(Q, t):
        d = unit(axe_main(Q, 'L')[1] + axe_main(Q, 'R')[1])
        R = base(V(1, 0, 0), d)  # l'haltère dans l'axe des bras, tenu par le disque du haut
        place(g, (Q['prise.L'] + Q['prise.R']) / 2 + d * .05, R)
    return maj


def barre_libre(M, mousse):
    os_ = [cylindre((-.98, 0, 0), (.98, 0, 0), .014, M['chrome'], .002)]
    if mousse:
        os_.append(cylindre((-.17, 0, 0), (.17, 0, 0), .042, M['mousse'], .01))
    for s in (-1, 1):
        os_ += [cylindre((s * .66, 0, 0), (s * .98, 0, 0), .024, M['chrome'], .003),
                cylindre((s * .67, 0, 0), (s * .715, 0, 0), .165, M['fonte'], .012),
                cylindre((s * .70, 0, 0), (s * .718, 0, 0), .10, M['clair'], .006)]
    return groupe(os_)


def barre(c, M):
    g = barre_libre(M, True)
    return lambda Q, t: place(g, Q['ctx'].bassin(BARRE_HANCHE(c)))


def barre_dos(c, M):
    g = barre_libre(M, False)
    return lambda Q, t: place(g, Q['ctx'].torse(X.BARRE_DOS(c)))


# ---------- Appuis et décor ----------
def banc(c, M, y=.17, h=BANC_H, x=0):
    pave((x, y, h - .045), (1.15, .34, .09), M['cuir'], .025)
    for a in (-.42, .42):
        tube(coude_rond([(x + a, y - .13, .02), (x + a, y - .07, h - .09), (x + a, y + .07, h - .09), (x + a, y + .13, .02)], .04), .02, M['metal'])
    tube([(x - .42, y, h - .11), (x + .42, y, h - .11)], .02, M['metal'])


def banc_long(c, M, y0=-1.15, y1=-.30, x=.15, h=BANC_H):
    """Banc de musculation dans le sens de la longueur"""
    y = (y0 + y1) / 2
    pave((x, y, h - .04), (.30, y1 - y0, .08), M['cuir'], .025)
    for k in (y0 + .15, y1 - .15):
        tube(coude_rond([(x - .20, k, .02), (x - .08, k, h - .08), (x + .08, k, h - .08), (x + .20, k, .02)], .04), .02, M['metal'])
    tube([(x, y0 + .15, h - .11), (x, y1 - .15, h - .11)], .02, M['metal'])


def caisse(c, M, y0, y1, h, x=.62):
    pave((0, (y0 + y1) / 2, h / 2), (x, abs(y1 - y0), h - .002), M['bois'], .012)
    pave((0, (y0 + y1) / 2, h - .008), (x + .004, abs(y1 - y0) + .004, .017), M['tapis'], .006)


def panneau(M, pos, taille):
    hors_cadre(pave(pos, taille, M['mur'], .01))


def mur(c, M):
    panneau(M, (0, c.dos_y(1.3) + .06 + X.chaise(c, 0)['bassin'][1] - c.J['pelvis'][1], 1.0), (1.7, .10, 2.0))


def mur_face(c, M, y):
    panneau(M, (0, y - .05, 1.05), (1.3, .10, 2.1))


def mur_cote(c, M, x=.62):
    panneau(M, (x + .05, 0, 1.0), (.10, 1.5, 2.0))


def tapis(c, M, y0, y1, x=.62):
    hors_cadre(pave((0, (y0 + y1) / 2, .001), (x, y0 - y1, .007), M['tapis'], .003))


def tapis_ventre(c, M):
    tapis(c, M, .14, -1.75, .78)


def tapis_cote(c, M):
    hors_cadre(pave((.75, -.10, .001), (1.95, .66, .007), M['tapis'], .003))


def coussin(c, M, h=.055):
    pave((0, 0, h / 2), (.46, .30, h), M['clair'], .022)


def cale(c, M):
    """Canapé lourd : il bloque les chevilles"""
    y = c.lj['L'][1] - .06
    pave((0, y + .36, .30), (.95, .72, .24), M['tissu'], .05)
    pave((0, y + .62, .50), (.95, .20, .34), M['tissu'], .06)
    for a in (-.4, .4):
        for b in (.30, .66):
            tube([(a, y + b, .0), (a, y + b, .2)], .018, M['metal'])


def ligne(c, M):
    hors_cadre(pave((0, -c.av, .001), (.9, .045, .006), M['clair'], .002))


def ligne_depart(c, M):
    for y, k in ((-c.av - .13, 1), (-c.av - .13 - 1.45, 1)):
        hors_cadre(pave((0, y, .001), (1.0, .04, .006), M['clair'], .002))


def reperes(c, M, v, lat=False):
    """Le sol défile : des traits passent sous les pieds à la vitesse v (m/s)"""
    T = X.EXOS[c.exo]['cycle']
    pas = v * T / max(1, round(v * T / .55))
    g = groupe([pave((k * pas, 0, .001) if lat else (0, k * pas, .001), (.03, .5, .006) if lat else (.62, .03, .006), M['repere'], .002) for k in range(-3, 4)])
    hors_cadre(*g.children)
    return lambda Q, u: place(g, V(-1, 0, 0) * ((v * T * u) % pas) if lat else V(0, 1, 0) * ((v * T * u) % pas))


def ballon(c, M):
    R = X.R_BALLON
    bpy.ops.mesh.primitive_uv_sphere_add(radius=R, segments=64, ring_count=32)
    o = bpy.context.object
    o.data.materials.append(M['ballon'])
    for p in o.data.polygons:
        p.use_smooth = True
    ys = [c.pose(X.rollout(c, t))[1] for t in (0, 1)]
    m = [(Q['elbow.L'][1] * .35 + Q['wrist.L'][1] * .65) for Q in ys]

    def maj(Q, t):
        # un ballon qui roule avance deux fois moins que ce qui est posé dessus
        y = (m[0] + m[1]) / 2 + (Q['elbow.L'][1] * .35 + Q['wrist.L'][1] * .65 - (m[0] + m[1]) / 2) / 2
        place(o, (0, y, R))
    return maj


def table(c, M):
    c.pose(X.rowing_table(c, 1))
    y, h = X.rowing_table.bord, X.H_TABLE
    pave((0, y - .42, h - .02), (1.15, .84, .04), M['bois'], .008)
    for a in (-.52, .52):
        for b in (-.06, -.78):
            tube([(a, y + b, 0), (a, y + b, h - .04)], .022, M['metal'])


def barre_traction(c, M):
    z = X.BARRE_H
    tube([(-.72, 0, z), (.72, 0, z)], .016, M['chrome'])
    for a in (-.72, .72):
        hors_cadre(tube([(a, 0, 0), (a, 0, z + .06)], .028, M['metal']), tube([(a, -.35, .02), (a, .35, .02)], .028, M['metal']))


def elastique(c, M, z, x=None, cotes='LR'):
    """Élastique accroché à un poteau devant (ou sur le côté), une poignée par main"""
    a = V(0, X.POTEAU, z or 0) if x is None else V(x, 0, z or 0)
    if z is None:
        _, Q = c.pose(X.EXOS[c.exo]['pose'](c, .5))
        a = V(x, Q['prise.L'][1], Q['prise.L'][2])
    hors_cadre(tube([(a[0], a[1], 0), (a[0], a[1], max(2.0, a[2] + .1))], .026, M['metal']), pave((a[0], a[1], .012), (.36, .36, .024), M['metal'], .008))
    cylindre(a - V(0, 0, .035), a + V(0, 0, .035), .034, M['clair'], .008)
    f = {s: tige(.011, M['elastique']) for s in cotes}
    p = {s: groupe([cylindre((-.052, 0, 0), (.052, 0, 0), .014, M['mousse'], .004)]) for s in cotes}
    d0 = {}

    def maj(Q, t):
        for s in cotes:
            q = Q[f'prise.{s}']
            d = np.linalg.norm(q - a)
            d0.setdefault(s, d)
            fil(f[s], a, q, np.clip((d0[s] / d) ** .5, .6, 1.2))  # plus il est tendu, plus il est fin
            ax, dd = axe_main(Q, s)
            place(p[s], q, base(dd, ax))
    return maj


def bande_cuisses(c, M):
    """Bande élastique autour des cuisses, juste au-dessus des genoux"""
    n = 24
    o = tube([(0, 0, 0)] * n, 1, M['elastique'])
    o.data.bevel_mode, o.data.extrude, o.data.bevel_depth = 'ROUND', .022, .003
    o.data.splines[0].use_cyclic_u = True

    def maj(Q, t):
        L, R = (Q[f'hip.{s}'] * .22 + Q[f'knee.{s}'] * .78 for s in 'LR')
        ax = unit((Q['hip.L'] - Q['knee.L']) + (Q['hip.R'] - Q['knee.R']))
        u = unit(L - R)
        w = np.cross(ax, u)
        r = X_CUISSE[c.sexe]
        for i, p in enumerate(o.data.splines[0].points):
            k = -np.pi / 2 + (i % (n // 2)) / (n // 2 - 1) * np.pi
            q = (L + r * (np.cos(k) * u + np.sin(k) * w)) if i < n // 2 else (R - r * (np.cos(k) * u + np.sin(k) * w))
            p.co = (*q, 1)
    return maj


X_CUISSE = dict(M=.078, F=.076)


# ---------- Machines ----------
def rack(c, M):
    z = c.pose(X.squat_barre(c, 1))[1]['ctx'].torse(X.BARRE_DOS(c))[2]
    for a in (-.56, .56):
        tube([(a, -.52, 0), (a, -.52, 1.95)], .028, M['metal'])
        tube([(a, -.62, .03), (a, .30, .03)], .028, M['metal'])
        tube([(a, -.52, z - .06), (a, .34, z - .06)], .022, M['clair'])   # sécurités juste sous la position basse
    tube([(-.56, -.52, 1.93), (.56, -.52, 1.93)], .028, M['metal'])


def tour(M, y, x=0, poids=4):
    """Colonne de poids ; renvoie de quoi lever la charge de h"""
    for a in (-.17, .17):
        tube([(x + a, y, .0), (x + a, y, 1.55)], .024, M['metal'])
    tube([(x - .17, y, 1.55), (x + .17, y, 1.55)], .024, M['metal'])
    tube([(x - .30, y, .03), (x + .30, y, .03)], .03, M['metal'])
    for a in (-.09, .09):
        tube([(x + a, y, .05), (x + a, y, 1.5)], .008, M['chrome'])
    for i in range(6):
        pave((x, y, .08 + i * .052), (.27, .11, .046), M['fonte'], .008)
    g = groupe([pave((0, 0, i * .052), (.27, .11, .046), M['clair'] if i == 0 else M['fonte'], .008) for i in range(poids)])
    return lambda h: place(g, (x, y, .08 + 6 * .052 + h))


def dossier(M, y, z0, z1, pitch, x=.34):
    """Dossier de z0 à z1, face avant passant par y en bas"""
    R = rot([1, 0, 0], pitch)
    o = pave((0, .045, (z1 - z0) / 2), (x, .09, z1 - z0), M['cuir'], .03)
    o.data.transform(Matrix.Translation(o.location))
    o.location = (0, 0, 0)
    place(o, (0, y, z0), R)


def presse(c, M):
    _, Q = c.pose(X.presse(c, 0))
    p = Q['pelvis']
    u = rot([1, 0, 0], 6) @ X.U45
    dos = c.dos_y(1.3) - c.J['pelvis'][1]
    R = rot([1, 0, 0], -47)
    # assise et dossier contre le dos
    b = p + R @ V(0, dos + .012, -.02)
    o = pave((0, 0, 0), (.42, .09, .86), M['cuir'], .035)
    place(o, b + R @ V(0, .045, .34), R)
    s = pave((0, 0, 0), (.42, .34, .09), M['cuir'], .035)
    fes = p + R @ V(0, .02, -.135)
    place(s, fes + V(0, -.03, -.075), rot([1, 0, 0], -20))
    tete = pave((0, 0, 0), (.26, .07, .20), M['cuir'], .03)
    place(tete, p + R @ V(0, dos + .03, .74), R)
    # rails et chariot, sous les jambes pour ne pas les cacher
    pied = (Q['ankle.L'] + Q['ankle.R']) / 2
    sous = np.cross(u, V(1, 0, 0))
    sous = sous * -np.sign(sous[2]) * .27
    for x in (-.27, .27):
        A = V(x, *(pied - u * .62 + sous)[1:])
        B = V(x, *(pied + u * .20 + sous)[1:])
        tube([A, B], .022, M['chrome'])
        tube([B, (x, B[1], .03)], .028, M['metal'])
        tube([A, (x, A[1], .03)], .024, M['metal'])
        tube([(x, B[1] - .05, .03), (x, .75, .03)], .028, M['metal'])
        tube([(x, .62, .03), (x * .6, .62, .92)], .024, M['metal'])
    for y in (B[1], .70):
        tube([(-.27, y, .03), (.27, y, .03)], .028, M['metal'])
    for s in (-1, 1):
        tube(coude_rond([(s * .20, .05, .32), (s * .33, .02, .32), (s * .33, .02, .47), (s * .33, -.12, .46)], .04), .015, M['chrome'])
    Rp = rot([1, 0, 0], -132)
    h = c.J['ankle.L'][2]
    plat = pave((0, 0, 0), (.62, .50, .035), M['clair'], .012)
    d = Rp.T @ (sous * .9) - V(0, 0, .07)
    bas = groupe([plat] + [cylindre(d + V(s * .33, 0, 0), d + V(s * .50, 0, 0), .15, M['fonte'], .012) for s in (-1, 1)]
                 + [cylindre(d - V(.54, 0, 0), d + V(.54, 0, 0), .022, M['chrome'])] + [tube([V(s * .22, .12, -.02), d + V(s * .22, 0, 0)], .02, M['metal']) for s in (-1, 1)])

    def maj(Q, t):
        k = (Q['ankle.L'] + Q['ankle.R']) / 2 * V(0, 1, 1)
        place(bas, k + Rp @ V(0, -.05, -h - .018), Rp)
    return maj


def levier(c, M, face, x=.30):
    """Bras de machine qui tourne autour du genou, boudin contre la cheville (face : 1 = devant le tibia, -1 = derrière)"""
    r = groupe([cylindre((-.24, 0, 0), (.24, 0, 0), .048, M['mousse'], .015)])
    b = [tige(.020, M['clair']) for _ in 'ab']
    pivot = groupe([cylindre((x - .035, 0, 0), (x + .035, 0, 0), .055, M['clair'], .01)])
    e = np.percentile(np.abs(c.v[(np.abs(c.v[:, 2] - .17) < .02), 1] - c.J['ankle.L'][1]), 90) * .8

    def maj(Q, t):
        k, a = (Q['knee.L'] + Q['knee.R']) / 2, (Q['ankle.L'] + Q['ankle.R']) / 2
        d = unit(a - k)
        n = np.cross(d, V(1, 0, 0)) * face
        p = a - d * .085 + n * (e + .050)
        place(r, p)
        place(pivot, V(0, *k[1:]))
        fil(b[0], V(x, *k[1:]), V(x, *p[1:]))
        fil(b[1], V(x, *p[1:]), p + V(.22, 0, 0))
        return k
    return maj


def leg_curl(c, M):
    z = X.Z_CURL
    k = c.lj['L'][0]
    pave((0, -.30, z - .045), (.44, .98, .09), M['cuir'], .03)
    pave((0, (.23 + k) / 2 - .03, z - .045), (.44, k - .29, .09), M['cuir'], .03)
    tube([(0, -.72, z - .11), (0, k, z - .11)], .03, M['metal'])
    for y in (-.6, k - .06):
        tube([(0, y, z - .11), (0, y, .03)], .03, M['metal'])
        tube([(-.32, y, .03), (.32, y, .03)], .03, M['metal'])
    tube([(0, -.6, .03), (0, k - .06, .03)], .03, M['metal'])
    for s in (-1, 1):
        tube(coude_rond([(0, -.52, z - .11), (s * .22, -.52, z - .11), (s * .22, -.72, z - .11)], .03), .015, M['chrome'])
    lever = tour(M, k - .06, .62)
    tube([(.30, k, z), (.62, k - .06, z)], .02, M['metal'])
    f = levier(c, M, -1)

    def maj(Q, t):
        f(Q, t)
        lever(.36 * t)
    return maj


def siege(c, M, z, pitch, y0=None, haut=.62, prof=.44, pied=True):
    """Assise à la hauteur z sous le bassin, dossier incliné comme le dos"""
    dos = c.dos_y(1.27) - c.J['pelvis'][1]
    R = rot([1, 0, 0], pitch)
    y = (R @ V(0, dos + .010, 0))[1]
    pave((0, y - prof / 2 + .02, z - .045), (.40, prof, .09), M['cuir'], .03)
    if haut:
        dossier(M, y - .01, z + .07, z + .07 + haut, pitch)
        tube([(0, y + .11, z + .35), (0, y + .10, z - .12), (0, y - prof + .12, z - .12)], .024, M['metal'])
    if pied:
        tube([(0, y - .14, z - .09), (0, y - .14, .03)], .034, M['metal'])
        tube([(-.28, y - .14, .03), (.28, y - .14, .03)], .03, M['metal'])
        tube([(0, y + .10, .03), (0, y - .45, .03)], .03, M['metal'])
    return y


def fesse(c, z_bassin):
    """Hauteur de l'assise pour un bassin à cette hauteur (dessous des cuisses assis)"""
    return z_bassin - .105


def leg_extension(c, M):
    z = X.Z_SIEGE
    siege(c, M, z, -10, prof=.50)
    for s in (-1, 1):
        tube(coude_rond([(0, .02, z - .12), (s * .27, .02, z - .12), (s * .27, .02, z + .02), (s * .27, -.12, z + .02)], .04), .015, M['chrome'])
    lever = tour(M, .10, .62)
    tube([(.30, -c.lj['L'][0], z + .09), (.30, -.05, z - .12), (0, -.05, z - .12)], .02, M['metal'])
    f = levier(c, M, 1)

    def maj(Q, t):
        f(Q, t)
        lever(.36 * t)
    return maj


def mollets_assis(c, M):
    z = .495
    pave((0, -.05, z - .045), (.40, .36, .09), M['cuir'], .03)
    tube([(0, -.05, z - .09), (0, -.05, .03)], .034, M['metal'])
    y = -c.lj['L'][0] + .02 - c.av
    pave((0, y + .025, .12), (.50, .10, .035), M['clair'], .012)
    for s in (-1, 1):
        tube([(s * .2, y + .02, .11), (s * .2, y + .02, .03)], .022, M['metal'])
    tube([(0, .15, .03), (0, y - .28, .03)], .03, M['metal'])
    for yy in (.15, y - .28):
        tube([(-.28, yy, .03), (.28, yy, .03)], .03, M['metal'])
    piv = V(0, y - .24, .42)
    tube([(0, piv[1], .03), piv], .03, M['metal'])
    cylindre(piv - V(.05, 0, 0), piv + V(.05, 0, 0), .04, M['clair'])
    p = pave((0, 0, 0), (.46, .13, .09), M['cuir'], .03)
    br = tige(.022, M['clair'])
    pt = [tige(.013, M['chrome']) for _ in 'LR']
    disque = groupe([cylindre((s * .06, 0, 0), (s * .11, 0, 0), .14, M['fonte'], .012) for s in (-1, 1)] + [cylindre((-.13, 0, 0), (.13, 0, 0), .02, M['chrome'])])

    def maj(Q, t):
        k = (Q['knee.L'] + Q['knee.R']) / 2
        q = k + V(0, .045, .115)
        place(p, q)
        d = q - piv
        fil(br, piv, q + V(0, 0, .02))
        place(disque, piv + d * .45 + V(0, 0, .04))
        for o, s in zip(pt, 'LR'):
            h = Q[f'prise.{s}']
            fil(o, h + V(-.06, 0, 0), h + V(.06, 0, 0))
    return maj


def poulie_basse(c, M):
    z = .355
    pave((0, -.02, z - .045), (.36, .62, .09), M['cuir'], .03)
    tube([(0, .20, z - .11), (0, -1.28, z - .11)], .034, M['metal'])
    for y in (.20, -1.28):
        tube([(0, y, z - .11), (0, y, .03)], .03, M['metal'])
        tube([(-.30, y, .03), (.30, y, .03)], .03, M['metal'])
    R = rot([1, 0, 0], -72)
    for s in (-1, 1):
        o = pave((0, 0, 0), (.17, .31, .025), M['clair'], .01)
        place(o, V(s * .15, -.80, .42) + R @ V(0, -.05, -c.J['ankle.L'][2] - .012), R)
    tube([(-.22, -.90, .40), (.22, -.90, .40)], .02, M['metal'])
    tube([(0, -.90, .40), (0, -.90, z - .11)], .024, M['metal'])
    lever = tour(M, -1.42)
    a = V(0, -1.34, .82)
    cylindre(a - V(.02, 0, 0), a + V(.02, 0, 0), .05, M['fonte'])
    cab = tige(.005, M['cable'])
    poignees = [cylindre((0, 0, -.055), (0, 0, .055), .015, M['mousse'], .003) for _ in 'LR']
    tri = [tige(.007, M['chrome']) for _ in range(4)]
    y0 = X.tirage_horizontal(c, 0)
    ref = c.pose(y0)[1]['prise.L'][1]

    def maj(Q, t):
        L, R_ = Q['prise.L'], Q['prise.R']
        m = (L + R_) / 2
        som = m + V(0, -.13, 0)
        for i, q in enumerate((L, R_)):
            ax, d = axe_main(Q, 'LR'[i])
            ax = ax * np.sign(ax[2])
            place(poignees[i], q, base(ax, d))
            fil(tri[2 * i], q + ax * .055, som)
            fil(tri[2 * i + 1], q - ax * .055, som)
        fil(cab, som, a)
        lever(m[1] - ref)
    return maj


def developpe(c, M):
    y = siege(c, M, .495, -8, haut=.72)
    tube([(0, y + .30, .03), (0, y + .30, 1.35)], .036, M['metal'])
    tube([(0, y + .11, .85), (0, y + .30, .85)], .024, M['metal'])
    tube([(0, y + .30, .03), (0, y, .03)], .03, M['metal'])
    piv = V(0, -.42, .22)
    tube([(0, y, .03), (0, piv[1], .03), piv], .03, M['metal'])
    cylindre(piv - V(.44, 0, 0), piv + V(.44, 0, 0), .026, M['clair'])
    br = [tige(.020, M['clair']) for _ in 'LR']
    pg = [tige(.016, M['mousse']) for _ in 'LR']

    def maj(Q, t):
        for i, s in enumerate('LR'):
            q, sg = Q[f'prise.{s}'], 1 if s == 'L' else -1
            ax, _ = axe_main(Q, s)
            ax = ax * np.sign(ax[0]) * sg
            ext = q + ax * .085
            fil(pg[i], q - ax * .07, ext)
            fil(br[i], V(sg * .44, *piv[1:]), ext)
    return maj


MATERIEL = {k: f for k, f in list(globals().items()) if callable(f) and getattr(f, '__module__', '') == __name__}
