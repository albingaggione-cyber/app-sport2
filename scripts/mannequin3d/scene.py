"""Décor, matériel et rendu Blender (module bpy). Usage : python3 rendu.py --aide"""
import os
import bpy
import numpy as np
from mathutils import Matrix, Vector
from corps import V, rot, unit
from exercices import BANC_H, BARRE_HANCHE, BARRE_TIRAGE


PEAU, TISSU = '#D3D3DD', '#28345F'


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def colore(im, masque, peau, tissu):
    """Teinte les muscles : l'image est linéaire en couleur de surface, il suffit de changer le rapport"""
    x = im / 255.
    x = np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
    m = masque[..., :2] / 255.
    rp, rt = np.array(lin(peau)) / np.array(lin(PEAU)) - 1, np.array(lin(tissu)) / np.array(lin(TISSU)) - 1
    return srgb(x * (1 + m[..., :1] * rp + m[..., 1:] * rt))


def srgb(x):
    x = np.clip(x, 0, 1)
    return (np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055) * 255 + .5).astype(np.uint8)


def mat(nom, hexa, rough=.5, metal=0.0):
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(hexa), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def lisse(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def muscles(c, hot):
    """Intensité (0-1) de la couleur « muscle » sur chaque point, au repos"""
    v, J = c.v, c.J
    w = {s: c.W[:, i] for i, s in enumerate(c.segs)}
    S = lambda *n: sum(w[k] for k in w if k.split('.')[0] in n)
    ax = np.abs(v[:, 0])
    zh, zk = J['hip.L'][2], J['knee.L'][2]
    cuisse = S('upperleg01', 'upperleg02', 'pelvis', 'lowerleg')
    # avant / arrière de la cuisse : par rapport à l'axe de l'os
    k = np.clip((v[:, 2] - zk) / (zh - zk), 0, 1)
    ay = J['knee.L'][1] * (1 - k) + J['hip.L'][1] * k
    axx = J['knee.L'][0] * (1 - k) + J['hip.L'][0] * k
    ang = np.degrees(np.arctan2(ax - axx, -(v[:, 1] - ay)))  # 0 = devant, + = dehors
    zones = {
        'cuisses': cuisse * lisse(zk + .035, zk + .10, v[:, 2]) * (1 - lisse(zh - .07, zh + .0, v[:, 2])) * (1 - lisse(75, 105, np.abs(ang - 12))),
        'ischios': cuisse * lisse(zk + .03, zk + .10, v[:, 2]) * (1 - lisse(zh - .12, zh - .05, v[:, 2])) * lisse(95, 120, np.abs(ang)),
        'fessiers': S('pelvis', 'upperleg01', 'upperleg02') * lisse(zh - .13, zh - .07, v[:, 2]) * (1 - lisse(zh + .07, zh + .13, v[:, 2])) * lisse(.005, .05, v[:, 1] - J['hip.L'][1]),
        # grand dorsal : du bas du dos (au milieu) jusqu'aux aisselles
        'dos': S('spine04', 'spine03', 'spine02', 'spine01', 'clav') * lisse(1.00, 1.07, v[:, 2] - ax * .75) * (1 - lisse(1.25, 1.31, v[:, 2] - ax * .35))
        * lisse(.004, .022, ax) * lisse(-.04, .01, v[:, 1] - J['pelvis'][1]),
        'biceps': np.zeros(len(v)),
    }
    for s in 'LR':
        a, b, p = J[f'sh.{s}'], J[f'elbow.{s}'], J[f'wrist.{s}']
        d = unit(b - a)
        n = np.cross(p - a, b - a)
        dehors = unit(np.cross(n, d))  # côté coude (triceps)
        r = v - a
        t = r @ d / np.linalg.norm(b - a)
        rad = r - np.outer(r @ d, d)
        av = -(rad @ dehors) / (np.linalg.norm(rad, axis=1) + 1e-9)
        ww = w[f'upperarm01.{s}'] + w[f'upperarm02.{s}'] + w[f'lowerarm01.{s}']
        zones['biceps'] = np.maximum(zones['biceps'], ww * lisse(.3, .45, t) * (1 - lisse(.88, .98, t)) * lisse(.0, .45, av))
    return np.clip(np.max([zones[h] * k for h, k in hot.items()], 0), 0, 1)


def cheveux(v):
    """Au-dessus de la ligne des cheveux (front -> nuque), en mètres ; négatif = peau"""
    d = v[:, 2] - (1.602 - .80 * (v[:, 1] + .03))
    # la ligne contourne l'oreille
    ax = np.abs(v[:, 0])
    return d - .06 * lisse(.060, .072, ax) * (1 - lisse(1.655, 1.68, v[:, 2])) * lisse(-.075, -.055, v[:, 1])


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


# ---------- Matériel : chaque fonction pose ses objets et renvoie ce qui bouge à chaque image ----------
def kettlebell(c, M):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.088, segments=64, ring_count=32, location=(0, 0, -.135))
    boule = bpy.context.object
    boule.scale = (1, .92, .95)
    boule.data.materials.append(M['fonte'])
    for p in boule.data.polygons:
        p.use_smooth = True
    bande = cylindre((0, 0, -.142), (0, 0, -.128), .0885, M['clair'], .003)
    bande.scale = (1, .92, 1)
    anse = tube(coude_rond([(-.045, 0, -.075), (-.062, 0, .03), (.062, 0, .03), (.045, 0, -.075)], .04), .0155, M['fonte'], res=10)
    g = groupe([boule, bande, anse])
    return lambda Q, t: place(g, (Q['prise.L'] + Q['prise.R']) / 2, Q['ctx'].Rt)


def banc(c, M):
    pave((0, .17, BANC_H - .045), (1.15, .34, .09), M['cuir'], .025)
    for x in (-.42, .42):
        tube(coude_rond([(x, .04, .02), (x, .10, BANC_H - .09), (x, .24, BANC_H - .09), (x, .30, .02)], .04), .02, M['metal'])
    tube([(-.42, .17, BANC_H - .11), (.42, .17, BANC_H - .11)], .02, M['metal'])
    return None


def barre(c, M):
    os_ = [cylindre((-.98, 0, 0), (.98, 0, 0), .014, M['chrome'], .002), cylindre((-.17, 0, 0), (.17, 0, 0), .042, M['mousse'], .01)]
    for s in (-1, 1):
        os_ += [cylindre((s * .66, 0, 0), (s * .98, 0, 0), .024, M['chrome'], .003),
                cylindre((s * .67, 0, 0), (s * .715, 0, 0), .165, M['fonte'], .012),
                cylindre((s * .70, 0, 0), (s * .718, 0, 0), .10, M['clair'], .006)]
    g = groupe(os_)
    return lambda Q, t: place(g, Q['ctx'].bassin(BARRE_HANCHE(c)))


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
    y0, z0 = BARRE_TIRAGE(0)

    def fil(o, a, b_):
        a, b_ = Vector(a), Vector(b_)
        o.matrix_world = Matrix.LocRotScale((a + b_) / 2, (b_ - a).to_track_quat('Z', 'Y'), (1, 1, (b_ - a).length))

    def maj(Q, t):
        y, z = BARRE_TIRAGE(t)
        place(b, (0, y, z))
        fil(cable1, (0, y, z), (0, yp, 2.12))
        zc = .10 + 5 * .052 + (z0 - z)
        place(charge, (0, -.88, zc))
        fil(cable2, (0, -.88, zc + .2), (0, -.88, 2.15))
    return maj


MATERIEL = dict(kettlebell=kettlebell, banc=banc, barre=barre, poulie=poulie)


class Scene:
    def __init__(self, c, exo, taille=720, echant=48, fond='#2A3767'):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = self.sc = bpy.context.scene
        self.c, self.exo = c, exo
        M = dict(fonte=mat('fonte', '#2B3044', .45), metal=mat('metal', '#8C97BD', .35, .3), chrome=mat('chrome', '#D5DAE8', .22, 1), cuir=mat('cuir', '#1B2340', .55),
                 clair=mat('clair', '#DDE2F2', .45), mousse=mat('mousse', '#1B2340', .9), cable=mat('cable', '#10162B', .5))
        self._corps(c, exo)
        self.maj = [f for f in (MATERIEL[m](c, M) for m in exo['materiel']) if f]
        self._decor(fond)
        cam = exo['cam']
        a, e = np.radians(cam['az']), np.radians(cam['el'])
        cible = V(*cam['cible'])
        # az : 0 = de face, 90 = son côté gauche, 180 = de dos
        pos = cible + cam['dist'] * V(np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e))
        cd = bpy.data.cameras.new('cam')
        cd.lens = 70
        co = bpy.data.objects.new('cam', cd)
        sc.collection.objects.link(co)
        co.location = pos
        co.rotation_euler = Vector(cible - pos).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = co
        # lumières placées par rapport à la caméra : même éclairage pour tous les exercices
        for da, el, d, w, s in ((-50, 50, 4.5, 190, 2.0), (50, 20, 5, 35, 3), (160, 62, 4.5, 130, 1.6)):
            aa, ee = a + np.radians(da), np.radians(el)
            ld = bpy.data.lights.new('l', 'AREA')
            ld.energy, ld.size = w, s
            ld.use_shadow = da != 160  # contre-jour : pas d'ombre parasite au sol
            lo = bpy.data.objects.new('l', ld)
            sc.collection.objects.link(lo)
            p = V(0, 0, .9) + d * V(np.sin(aa) * np.cos(ee), -np.cos(aa) * np.cos(ee), np.sin(ee))
            lo.location = p
            lo.rotation_euler = Vector(V(0, 0, .8) - p).to_track_quat('-Z', 'Y').to_euler()
        r = sc.render
        r.engine = 'CYCLES'
        sc.cycles.samples = echant
        sc.cycles.use_adaptive_sampling = True
        sc.cycles.use_denoising = True
        sc.cycles.denoising_prefilter = sc.cycles.denoising_quality = 'FAST'
        sc.cycles.max_bounces = 4
        r.use_persistent_data = True
        r.resolution_x = r.resolution_y = taille
        r.image_settings.media_type = 'MULTI_LAYER_IMAGE'
        r.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
        sc.view_layers[0].aovs.add().name = 'muscle'
        sc.view_settings.view_transform = 'Standard'

    def _decor(self, fond):
        w = bpy.data.worlds.new('w')
        self.sc.world = w
        w.use_nodes = True
        bg = w.node_tree.nodes['Background']
        bg.inputs[0].default_value = (*lin('#A9B6E6'), 1)
        bg.inputs[1].default_value = .28
        # fond uni exact (couleur de la carte) ; le sol ne fait que recevoir l'ombre
        self.fond = lin(fond)
        self.sc.render.film_transparent = True
        bpy.ops.mesh.primitive_plane_add(size=30)
        bpy.context.object.is_shadow_catcher = True

    def _corps(self, c, exo):
        me = bpy.data.meshes.new('corps')
        me.from_pydata(c.v.tolist(), [], c.faces)
        nor = np.zeros(len(c.v) * 3, np.float32)
        me.vertices.foreach_get('normal', nor)
        ch = cheveux(c.v)
        self.repos = c.v + nor.reshape(-1, 3) * (lisse(-.004, .022, ch) * .011)[:, None]
        self.extra = [self._chaussures(c)] + ([self._queue(c)] if c.sexe == 'F' else [])
        for p in me.polygons:
            p.use_smooth = True
        J, v = c.J, c.v
        at = me.attributes.new('repos', 'FLOAT_VECTOR', 'POINT')
        at.data.foreach_set('vector', v.astype(np.float32).ravel())
        h = me.attributes.new('muscle', 'FLOAT', 'POINT')
        h.data.foreach_set('value', muscles(c, exo['hot']).astype(np.float32))
        tr = me.attributes.new('tronc', 'FLOAT', 'POINT')  # 1 sur le tronc et les jambes, 0 sur les bras : pas de tissu sur les mains
        bras = sum(c.W[:, i] for i, s in enumerate(c.segs) if s.split('.')[0] in ('upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'hand') or s.startswith('finger'))
        tr.data.foreach_set('value', (1 - bras).astype(np.float32))
        hh = me.attributes.new('cheveux', 'FLOAT', 'POINT')
        hh.data.foreach_set('value', np.clip(ch, -.05, .05).astype(np.float32))
        me.materials.append(self._peau(c))
        me.materials.append(mat('oeil', '#3A4467', .25))
        for p, g in zip(me.polygons, c.fgroup):
            p.material_index = 0 if g == 'body' else 1
        o = self.obj = bpy.data.objects.new('corps', me)
        self.sc.collection.objects.link(o)
        s = o.modifiers.new('s', 'SUBSURF')
        s.levels = s.render_levels = 2

    def _peau(self, c):
        m = mat('peau', '#DDE2F2', .5)
        nt = m.node_tree
        N, L = nt.nodes, nt.links
        b = N['Principled BSDF']
        attr = lambda n: (lambda x: (setattr(x, 'attribute_name', n), x)[1])(N.new('ShaderNodeAttribute'))
        sep = N.new('ShaderNodeSeparateXYZ')
        L.new(attr('repos').outputs['Vector'], sep.inputs[0])

        def seuil(sortie, a, bb):
            r = N.new('ShaderNodeMapRange')
            r.inputs[1].default_value, r.inputs[2].default_value = a, bb
            L.new(sortie, r.inputs[0])
            return r.outputs[0]

        def op(o, x, y):
            n = N.new('ShaderNodeMath')
            n.operation = o
            for i, z in enumerate((x, y)):
                if isinstance(z, (int, float)):
                    n.inputs[i].default_value = z
                else:
                    L.new(z, n.inputs[i])
            return n.outputs[0]
        z, e = sep.outputs[2], .0015
        zh = c.J['hip.L'][2]
        tr = seuil(attr('tronc').outputs['Fac'], .5, .52)

        def bande(bas, haut):
            return op('MULTIPLY', op('MULTIPLY', seuil(z, bas - e, bas + e), seuil(z, haut + e, haut - e)), tr)
        bas = zh - (.20 if c.sexe == 'M' else .15)
        tissu = bande(bas, zh + .115)
        lis = op('MAXIMUM', bande(bas, bas + .012), bande(zh + .085, zh + .115))
        if c.sexe == 'F':
            # brassière : du bas de la poitrine aux clavicules, bretelles
            y, ax = sep.outputs[1], op('ABSOLUTE', sep.outputs[0], 0)
            corpsb = bande(1.135, 1.345)
            bret = op('MULTIPLY', bande(1.34, 1.50), op('MULTIPLY', seuil(ax, .060, .063), seuil(ax, .112, .109)))
            tissu = op('MAXIMUM', tissu, op('MAXIMUM', corpsb, bret))
            lis = op('MAXIMUM', lis, bande(1.135, 1.155))

        def melange(fac, x, hexa):
            n = N.new('ShaderNodeMix')
            n.data_type = 'RGBA'
            L.new(fac, n.inputs[0])
            if isinstance(x, tuple):
                n.inputs[6].default_value = x
            else:
                L.new(x, n.inputs[6])
            n.inputs[7].default_value = (*lin(hexa), 1)
            return n.outputs[2]
        # Le muscle n'est pas peint ici : son masque sort à part (rouge = peau, vert = tissu) et monter.py le colore.
        # Changer de couleur ne redemande donc aucun calcul d'image.
        mus = attr('muscle').outputs['Fac']
        pas_lis = op('SUBTRACT', 1, lis)
        aov = N.new('ShaderNodeOutputAOV')
        aov.aov_name = 'muscle'
        c2 = N.new('ShaderNodeCombineColor')
        L.new(op('MULTIPLY', op('MULTIPLY', mus, op('SUBTRACT', 1, tissu)), pas_lis), c2.inputs[0])
        L.new(op('MULTIPLY', op('MULTIPLY', mus, tissu), pas_lis), c2.inputs[1])
        L.new(c2.outputs[0], aov.inputs['Color'])
        col, tis = N.new('ShaderNodeRGB'), N.new('ShaderNodeRGB')
        col.outputs[0].default_value = (*lin(PEAU), 1)
        tis.outputs[0].default_value = (*lin(TISSU), 1)
        col, tis = col.outputs[0], tis.outputs[0]
        n = N.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        L.new(tissu, n.inputs[0]); L.new(col, n.inputs[6]); L.new(tis, n.inputs[7])
        chv = seuil(attr('cheveux').outputs['Fac'], -.0008, .0008)
        L.new(melange(chv, melange(lis, n.outputs[2], '#DDE2F2'), '#3A3340'), b.inputs['Base Color'])
        L.new(op('ADD', op('MULTIPLY', tissu, .3), .48), b.inputs['Roughness'])
        # épaisseur du tissu
        bp = N.new('ShaderNodeBump')
        bp.inputs['Distance'].default_value = .004
        L.new(tissu, bp.inputs['Height'])
        L.new(bp.outputs[0], b.inputs['Normal'])
        return m

    def _porte(self, nom, pts, faces, m, W, niv=1):
        me = bpy.data.meshes.new(nom)
        me.from_pydata(pts.tolist(), [], faces)
        o = objet(me, nom, m[0])
        for x in m[1:]:
            me.materials.append(x)
        if niv:
            o.modifiers.new('s', 'SUBSURF').render_levels = niv
        return o, pts, W

    def _chaussures(self, c):
        """Le pied gonflé puis remaillé : une basket simple, qui se plie avec les orteils"""
        from scipy.spatial import cKDTree
        pied = sum(c.W[:, c.segs.index(f'{n}.{s}')] for n in ('foot', 'toes') for s in 'LR')
        ok = (pied > .4) & (c.v[:, 2] < .105)
        fs = [f for f in c.faces if all(ok[i] for i in f)]
        me = bpy.data.meshes.new('ch')
        me.from_pydata(c.v.tolist(), [], fs)
        o = objet(me, 'ch', mat('chaussure', '#EEF1F8', .6))
        bpy.context.view_layer.objects.active = o
        for typ, kw in (('SOLIDIFY', dict(thickness=.018, offset=0)), ('REMESH', dict(mode='VOXEL', voxel_size=.005)), ('SMOOTH', dict(factor=.6, iterations=14))):
            md = o.modifiers.new('x', typ)
            for k, x in kw.items():
                setattr(md, k, x)
        dg = bpy.context.evaluated_depsgraph_get()
        ev = o.evaluated_get(dg).to_mesh()
        p = np.array([x.co[:] for x in ev.vertices])
        f = [list(q.vertices) for q in ev.polygons]
        bpy.data.objects.remove(o)
        p[:, 2] = np.maximum(p[:, 2], .0)
        d, i = cKDTree(c.v).query(p, k=6)
        w = 1 / (d + .004)
        W = (c.W[i] * (w / w.sum(1, keepdims=True))[..., None]).sum(1)
        o = self._porte('chaussures', p, f, [mat('tige', '#28345F', .6), mat('semelle', '#EEF1F8', .6), mat('talon', '#8C97BD', .5)], W, 0)
        for q in o[0].data.polygons:
            z = np.mean([p[k][2] for k in q.vertices])
            q.material_index = 1 if z < .022 else 2 if z > .092 else 0
        return o

    def _queue(self, c):
        """Queue de cheval"""
        y0 = c.v[(c.v[:, 2] > 1.67) & (c.v[:, 2] < 1.69), 1].max()
        axe = [V(0, y0 - .005, 1.683), V(0, y0 + .035, 1.69), V(0, y0 + .062, 1.66), V(0, y0 + .066, 1.60), V(0, y0 + .060, 1.54), V(0, y0 + .056, 1.49)]
        ray = [.014, .021, .031, .030, .021, .004]
        n, pts, fs = 10, [], []
        for i, (a, r) in enumerate(zip(axe, ray)):
            d = unit(axe[min(i + 1, 5)] - axe[max(i - 1, 0)])
            u = np.cross(d, V(1, 0, 0))
            pts += [a + r * (np.cos(k) * V(1, 0, 0) + np.sin(k) * u) for k in np.linspace(0, 2 * np.pi, n, endpoint=False)]
        for i in range(5):
            fs += [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for k in range(n)]
        fs.append(list(range(5 * n, 6 * n)))
        W = np.zeros((len(pts), len(c.segs)))
        W[:, c.segs.index('head')] = 1
        o = self._porte('queue', np.array(pts), fs, [mat('cheveux', '#3A3340', .55), mat('elastique', '#DDE2F2', .5)], W, 2)
        for q in o[0].data.polygons[:n]:
            q.material_index = 1
        return o

    def pose(self, t):
        S, Q = self.c.pose(self.exo['pose'](self.c, t))
        v = self.c.deforme(S)
        for o, p, W in [(self.obj, self.repos, self.c.W)] + self.extra:
            o.data.vertices.foreach_set('co', self.c.deforme(S, p, W).astype(np.float32).ravel())
            o.data.update()
        for f in self.maj:
            f(Q, t)
        return v, Q

    def image(self, chemin):
        """Rendu posé sur le fond uni (chemin.png, sans couleur de muscle) et masque des muscles (chemin.m.png)"""
        import OpenEXR
        from PIL import Image
        exr = chemin + '.exr'
        self.sc.render.filepath = exr
        bpy.ops.render.render(write_still=True)
        ch = {k: v for p in OpenEXR.File(exr, separate_channels=True).parts for k, v in p.channels.items()}
        lire = lambda nom, cs: np.stack([ch[next(k for k in ch if k.endswith(f'{nom}.{c}'))].pixels for c in cs], -1)
        im, m = lire('Combined', 'RGBA'), lire('muscle', 'RG')
        im = im[..., :3] + (1 - im[..., 3:]) * np.array(self.fond)
        Image.fromarray(srgb(im)).save(chemin + '.png')
        Image.fromarray((np.clip(np.dstack([m, m[..., :1] * 0]), 0, 1) * 255 + .5).astype(np.uint8)).save(chemin + '.m.png')
        os.remove(exr)
