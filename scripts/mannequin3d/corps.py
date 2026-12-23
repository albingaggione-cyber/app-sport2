"""Le corps du mannequin : forme (homme / femme), squelette, pose et déformation.

Données : maillage, morphologies et poids MakeHuman/MPFB2, licence CC0 (domaine public),
prises dans le paquet PyPI `anny` (dossier anny/data/mpfb2, voir LICENSE.md dedans).
Repère : x = gauche du mannequin, il regarde vers -y, z vers le haut, en mètres.
"""
import gzip, json, os
from collections import namedtuple
from functools import lru_cache
import numpy as np

DATA = os.environ.get('MPFB2', '/tmp/anny/anny/data/mpfb2')
TAILLE = 1.75  # homme et femme à la même taille : une pose écrite une fois sert aux deux
N_PEAU = 13380
V = lambda *a: np.array(a, float)


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-12)


def rot(axis, deg):
    a, t = unit(axis), np.radians(deg)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def frame(d, f):
    """Repère orthonormé : axe d, face f (rendue perpendiculaire à d)"""
    d = unit(d)
    f = unit(np.asarray(f, float) - np.dot(f, d) * d)
    return np.stack([d, f, np.cross(d, f)], 1)


def rotvec(R):
    c = np.clip((np.trace(R) - 1) / 2, -1, 1)
    t = np.arccos(c)
    if t < 1e-6:
        return np.zeros(3)
    if np.pi - t < 1e-4:
        i = int(np.argmax(np.diag(R)))
        return unit((R + np.eye(3))[:, i]) * t
    return V(R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]) / (2 * np.sin(t)) * t


def slerp(A, B, t):
    r = rotvec(A.T @ B)
    n = np.linalg.norm(r)
    return A if n < 1e-9 else A @ rot(r / n, np.degrees(n) * t)


def align(a, b):
    """Plus petite rotation qui amène a sur b"""
    a, b = unit(a), unit(b)
    c = np.cross(a, b)
    s = np.linalg.norm(c)
    if s < 1e-9:
        return np.eye(3) if a @ b > 0 else rot(np.cross(a, [0, 0, 1]) + 1e-6, 180)
    return rot(c / s, np.degrees(np.arctan2(s, a @ b)))


def _target(path, k, v):
    with gzip.open(os.path.join(DATA, 'targets', path + '.target.gz'), 'rt') as f:
        for line in f:
            p = line.split()
            if len(p) == 4 and p[0].isdigit():
                v[int(p[0])] += k * V(*map(float, p[1:]))


DOIGTS = [f'finger{i}-{j}' for i in range(1, 6) for j in range(1, 4)]


def _segment(b, parents):
    side = b[-2:] if b[-2:] in ('.L', '.R') else ''
    n = b[:-2] if side else b
    if n in ('root', 'pelvis', 'spine05'):
        return 'pelvis'
    if n in ('spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03'):
        return n
    if n == 'breast':
        return 'spine01'
    if n in ('clavicle', 'shoulder01'):
        return 'clav' + side
    if n in ('upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'upperleg01', 'upperleg02', 'foot') or n in DOIGTS:
        return n + side
    if n.startswith('lowerleg'):
        return 'lowerleg' + side
    if n == 'wrist' or n.startswith('metacarpal'):
        return 'hand' + side
    if n.startswith('toe'):
        return 'toes' + side
    return 'head'


# Points du corps au repos -> monde : `bassin(p)` et `torse(p)` ; Rb et Rt pour les directions ;
# `hanche[s]` et `epaule[s]` : positions dans le monde (épaule connue seulement quand on place le bras)
Ctx = namedtuple('Ctx', 'c bassin torse Rb Rt hanche epaule')


class Corps:
    def __init__(self, sexe):
        self.sexe = sexe
        v, faces, grp = [], [], None
        for line in open(os.path.join(DATA, '3dobjs/base.obj')):
            if line.startswith('v '):
                v.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('g '):
                grp = line.split()[1]
            elif line.startswith('f '):
                faces.append((grp, [int(p.split('/')[0]) - 1 for p in line.split()[1:]]))
        v = np.array(v)
        g = 'male' if sexe == 'M' else 'female'
        for race in ('african', 'asian', 'caucasian'):
            _target(f'macrodetails/{race}-{g}-young', 1 / 3, v)
        # Athlète d'endurance : musclé sans être culturiste
        for m, k in (('maxmuscle', 0.95 if sexe == 'M' else 0.75), ('averagemuscle', 0.05 if sexe == 'M' else 0.25)):
            _target(f'macrodetails/universal-{g}-young-{m}-averageweight', k, v)
            _target(f'macrodetails/proportions/{g}-young-{m}-averageweight-idealproportions', k * 0.6, v)
            if sexe == 'F':
                _target(f'breast/female-young-{m}-averageweight-mincup-maxfirmness', k * 0.5, v)
        v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)  # y vers le haut -> z vers le haut
        rig = json.load(open(os.path.join(DATA, 'rigs/standard/rig.default.json')))
        rig = rig.get('bones', rig)
        cubes = {}
        for gname, f in faces:
            if gname.startswith('joint-'):
                cubes.setdefault(gname, set()).update(f)

        def pt(s):
            if s['strategy'] == 'CUBE':
                return v[sorted(cubes[s['cube_name']])].mean(0)
            if s['strategy'] == 'MEAN':
                return v[s['vertex_indices']].mean(0)
            return v[s['vertex_index']].copy()

        peau = v[:N_PEAU]
        z0 = peau[:, 2].min()
        k = TAILLE / (peau[:, 2].max() - z0)
        T = lambda p: (p - V(0, 0, z0)) * k
        self.head = {b: T(pt(s['head'])) for b, s in rig.items()}
        self.tail = {b: T(pt(s['tail'])) for b, s in rig.items()}
        # peau + yeux
        garde = {'body', 'helper-l-eye', 'helper-r-eye'}
        fs = [(gn, f) for gn, f in faces if gn in garde]
        used = sorted({i for _, f in fs for i in f})
        ren = {o: n for n, o in enumerate(used)}
        self.faces = [[ren[i] for i in f] for _, f in fs]
        self.fgroup = [gn for gn, _ in fs]
        self.v = T(v[used])
        self.src = np.array(used)
        self.segs = []
        W = json.load(open(os.path.join(DATA, 'rigs/standard/weights.default.json')))['weights']
        cols = {}
        for b, lst in W.items():
            s = _segment(b, rig)
            c = cols.setdefault(s, np.zeros(len(v)))
            for i, w in lst:
                c[i] += w
        self.segs = sorted(cols)
        M = np.stack([cols[s] for s in self.segs], 1)[used]
        ih = self.segs.index('head')
        M[M.sum(1) < 1e-6, ih] = 1
        for gn in ('helper-l-eye', 'helper-r-eye'):
            idx = sorted({i for g2, f in zip(self.fgroup, self.faces) if g2 == gn for i in f})
            if idx:
                M[idx] = 0
                M[idx, ih] = 1
        self.W = M / M.sum(1, keepdims=True)
        H = self.head
        self.J = dict(
            pelvis=H['spine05'], neck=H['neck01'], skull=H['head'],
            **{f'{n}.{s}': H[f'{b}.{s}'] for s in 'LR' for n, b in dict(hip='upperleg01', knee='lowerleg01', ankle='foot', clav='clavicle', sh='upperarm01', elbow='lowerarm01', wrist='wrist').items()})
        self.toe = {s: H[f'toe2-1.{s}'] for s in 'LR'}
        self.lj = {s: (np.linalg.norm(self.J[f'knee.{s}'] - self.J[f'hip.{s}']), np.linalg.norm(self.J[f'ankle.{s}'] - self.J[f'knee.{s}'])) for s in 'LR'}
        self.lb = {s: (np.linalg.norm(self.J[f'elbow.{s}'] - self.J[f'sh.{s}']), np.linalg.norm(self.J[f'wrist.{s}'] - self.J[f'elbow.{s}'])) for s in 'LR'}
        self.av = np.linalg.norm((self.toe['L'] - self.J['ankle.L'])[:2])  # cheville -> avant du pied
        self.main0 = {}
        for s in 'LR':
            w, mid = self.J[f'wrist.{s}'], H[f'finger3-1.{s}']
            across = H[f'finger2-1.{s}'] - H[f'finger5-1.{s}']
            d = unit(mid - w)
            paume = unit(np.cross(d, across)) * (1 if s == 'L' else -1)
            self.main0[s] = (d, paume, np.linalg.norm(mid - w))
            r = self.v[self.W[:, self.segs.index(f'hand.{s}')] > .8] - w
            self.ep_main = np.percentile(r @ paume, 98)  # épaisseur de la paume, du poignet à la peau

        # pelvis -> dessous des fesses et du dos quand il est couché (la chair s'écrase un peu)
        m = (np.abs(self.v[:, 0]) < .2) & (self.v[:, 2] > .78) & (self.v[:, 2] < 1.45)
        self.couche = self.v[m, 1].max() - self.J['pelvis'][1] - .004

    def dos_y(self, z):
        """Surface du dos (y) à la hauteur z, près de l'axe"""
        m = (np.abs(self.v[:, 2] - z) < 0.03) & (np.abs(self.v[:, 0]) < 0.10)
        return self.v[m, 1].max()

    def ventre_y(self, z):
        m = (np.abs(self.v[:, 2] - z) < 0.03) & (np.abs(self.v[:, 0]) < 0.12)
        return self.v[m, 1].min()

    def pied(self, s, balle, talon, ouvert):
        """Cheville et rotations du pied, l'avant du pied posé en balle=(x, y, hauteur du support)"""
        a0 = self.toe[s] - self.J[f'ankle.{s}']
        yaw0 = np.degrees(np.arctan2(a0[0], -a0[1]))
        Rz = rot([0, 0, 1], (1 if s == 'L' else -1) * ouvert - yaw0)
        Rf = rot(Rz @ rot([0, 0, 1], yaw0) @ V(1, 0, 0), talon) @ Rz
        return V(balle[0], balle[1], self.toe[s][2] + balle[2]) - Rf @ a0, Rf, Rz

    # ---------- Pose ----------
    def pose(self, P):
        """P : dict d'une pose (voir exercices.py). Renvoie {segment: (R, origine repos, origine posée)} et les articulations."""
        J, H, S, Q = self.J, self.head, {}, {}
        Rp = rot([0, 0, 1], P.get('lacet', 0)) @ rot([1, 0, 0], P['bassin'][3]) @ rot([0, 1, 0], P.get('roulis', 0))
        pp = V(*P['bassin'][:3])
        S['pelvis'] = (Rp, J['pelvis'], pp)
        fl, inc, tw = P.get('dos', (0, 0, 0))  # flexion totale, inclinaison, rotation (bassin -> haut du dos)
        R, o, o0 = Rp, pp, J['pelvis']
        for b, k in (('spine04', .3), ('spine03', .25), ('spine02', .25), ('spine01', .2)):
            o = o + R @ (H[b] - o0)
            o0 = H[b]
            R = R @ rot([1, 0, 0], fl * k) @ rot([0, 1, 0], inc * k) @ rot([0, 0, 1], tw * k)
            S[b] = (R, o0, o)
        Rc, oc, oc0 = R, o, o0
        chest = lambda p: oc + Rc @ (V(*p) - oc0)
        Rh = rot([0, 0, 1], P.get('lacet', 0)) @ rot([1, 0, 0], P['regard']) if 'regard' in P else Rc @ rot([1, 0, 0], P.get('tete', 0))
        o, o0, R = chest(H['neck01']), H['neck01'], Rc
        for i, b in enumerate(('neck01', 'neck02', 'neck03', 'head')):
            if i:
                o, o0 = o + R @ (H[b] - o0), H[b]
            R = slerp(Rc, Rh, (i + 1) / 4)
            S[b] = (R, o0, o)
        Q['skull'] = o + R @ V(0, 0, 0.08)
        ctx = Q['ctx'] = Ctx(self, lambda p: pp + Rp @ (V(*p) - J['pelvis']), chest, Rp, Rc,
                             {s: pp + Rp @ (J[f'hip.{s}'] - J['pelvis']) for s in 'LR'}, {})
        for s, sg in (('L', 1), ('R', -1)):
            # --- jambe ---
            hip = ctx.hanche[s]
            ft = P['pied' + s]
            ft = ft(ctx, sg) if callable(ft) else ft
            d0, d1 = J[f'knee.{s}'] - J[f'hip.{s}'], J[f'ankle.{s}'] - J[f'knee.{s}']
            Rf = Rtoe = ft.get('R')
            if 'balle' in ft:  # l'avant du pied est l'appui, le talon tourne autour
                ank, Rf, Rtoe = self.pied(s, ft['balle'], ft.get('talon', 0), ft.get('ouvert', 8))
            else:
                ank = V(*ft['cheville'])
            appui = ank
            knee, ank, n = self.ik(hip, ank, *self.lj[s], V(*ft['genou']))
            av = V(0, -1, 0)
            Rt = frame(knee - hip, np.cross(n, knee - hip)) @ frame(d0, av).T
            Rs = frame(ank - knee, np.cross(n, ank - knee)) @ frame(d1, av).T
            sw = align(Rp @ d0, knee - hip) @ Rp
            S[f'upperleg01.{s}'] = (slerp(sw, Rt, .5), J[f'hip.{s}'], hip)
            S[f'upperleg02.{s}'] = (Rt, J[f'knee.{s}'], knee)
            S[f'lowerleg.{s}'] = (Rs, J[f'knee.{s}'], knee)
            if Rf is None:  # pied en l'air : il suit le tibia, `libre` = pointe tendue de tant de degrés
                Rf = Rtoe = Rs @ rot([1, 0, 0], ft.get('libre', 0))
            S[f'foot.{s}'] = (Rf, J[f'ankle.{s}'], ank)
            S[f'toes.{s}'] = (Rtoe, self.toe[s], ank + Rf @ (self.toe[s] - J[f'ankle.{s}']))
            Q[f'appui.{s}'] = appui
            Q.update({f'hip.{s}': hip, f'knee.{s}': knee, f'ankle.{s}': ank})
            # --- bras ---
            el, pro = P.get('epaule', (0, 0)) if 'epaule' + s not in P else P['epaule' + s]
            Rcl = Rc @ rot([0, 0, 1], -sg * pro) @ rot([0, 1, 0], -sg * el)
            ocl = chest(J[f'clav.{s}'])
            sh = ocl + Rcl @ (J[f'sh.{s}'] - J[f'clav.{s}'])
            S[f'clav.{s}'] = (Rcl, J[f'clav.{s}'], ocl)
            ctx.epaule[s] = sh
            m = P['main' + s]
            m = m(ctx, sg) if callable(m) else m
            d_, paume_, _ = self.main0[s]
            Rm = frame(m['doigts'], m['paume']) @ frame(d_, paume_).T
            prise = m.get('prise', (0.075, 0.03))  # centre de l'objet tenu : le long de la main, côté paume
            wr = V(*m['pos']) - prise[0] * unit(m['doigts']) - prise[1] * (Rm @ paume_)
            Q[f'cible.{s}'] = wr
            elb, wr, n = self.ik(sh, wr, *self.lb[s], V(*m['coude']))
            a0, a1 = J[f'elbow.{s}'] - J[f'sh.{s}'], J[f'wrist.{s}'] - J[f'elbow.{s}']
            n0 = np.cross(J[f'wrist.{s}'] - J[f'sh.{s}'], J[f'elbow.{s}'] - J[f'sh.{s}'])
            Ra = frame(elb - sh, np.cross(n, elb - sh)) @ frame(a0, np.cross(n0, a0)).T
            Rb = frame(wr - elb, np.cross(n, wr - elb)) @ frame(a1, np.cross(n0, a1)).T
            sw = align(Rcl @ a0, elb - sh) @ Rcl
            S[f'upperarm01.{s}'] = (slerp(sw, Ra, .5), J[f'sh.{s}'], sh)
            S[f'upperarm02.{s}'] = (Ra, J[f'elbow.{s}'], elb)
            tors = align(Rm @ a1, wr - elb) @ Rm  # la main ramenée dans l'axe de l'avant-bras : sa torsion
            S[f'lowerarm01.{s}'] = (slerp(Rb, tors, .2), J[f'elbow.{s}'], elb)
            S[f'lowerarm02.{s}'] = (slerp(Rb, tors, .7), J[f'wrist.{s}'], wr)
            S[f'hand.{s}'] = (Rm, J[f'wrist.{s}'], wr)
            axe = unit(np.cross(d_, paume_))  # fait passer les doigts du côté de la paume
            curl = m.get('serre', 0.2)
            for i in range(1, 6):
                R, o, o0 = Rm, wr, J[f'wrist.{s}']
                for j in range(1, 4):
                    b = f'finger{i}-{j}.{s}'
                    o, o0 = o + R @ (H[b] - o0), H[b]
                    if m.get('plat'):  # main posée : chaque phalange ramenée dans le plan de la paume
                        d = unit(self.tail[b] - H[b])
                        S[b] = (Rm @ align(d, d - (d @ paume_) * paume_ * .92), o0, o)
                        R = S[b][0]
                        continue
                    if i == 1:
                        a = unit(np.cross(H[f'finger1-2.{s}'] - H[f'finger1-1.{s}'], paume_)) * -1
                        R = R @ rot(a, -curl * (25, 35, 45)[j - 1])
                    else:
                        R = R @ rot(axe, curl * (75, 95, 60)[j - 1])
                    S[b] = (R, o0, o)
            Q.update({f'Rm.{s}': Rm, f'sh.{s}': sh, f'elbow.{s}': elb, f'wrist.{s}': wr, f'prise.{s}': wr + prise[0] * (Rm @ d_) + prise[1] * (Rm @ paume_)})
        Q['pelvis'], Q['neck'], Q['chest'] = pp, S['neck01'][2], oc
        return S, Q

    @staticmethod
    def ik(a, b, l1, l2, pole):
        u = b - a
        D = np.linalg.norm(u)
        u = u / D
        D = min(D, (l1 + l2) * 0.9995)
        b = a + u * D
        p = unit(pole - (pole @ u) * u)
        c = np.clip((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1)
        return a + l1 * (c * u + np.sqrt(1 - c * c) * p), b, np.cross(u, p)

    # ---------- Déformation : quaternions duaux, pour garder le volume aux articulations ----------
    def deforme(self, S, v=None, W=None):
        v, W = (self.v, self.W) if v is None else (v, W)
        qs, ds = [], []
        for s in self.segs:
            R, o0, o = S[s]
            r = rotvec(R)
            t = np.linalg.norm(r)
            q = np.r_[np.cos(t / 2), np.sin(t / 2) * (r / t if t > 1e-9 else r)]
            tr = o - R @ o0
            w, x = q[0], q[1:]
            d = 0.5 * np.r_[-tr @ x, w * tr + np.cross(tr, x)]
            qs.append(q)
            ds.append(d)
        qs, ds = np.array(qs), np.array(ds)
        dom = W.argmax(1)
        sg = np.sign((qs[dom][:, None, :] * qs[None]).sum(-1))
        sg[sg == 0] = 1
        w = W * sg
        q, d = w @ qs, w @ ds
        n = np.linalg.norm(q, axis=1, keepdims=True)
        q, d = q / n, d / n
        w0, x = q[:, :1], q[:, 1:]
        p = v
        p = p + 2 * np.cross(x, np.cross(x, p) + w0 * p)
        return p + 2 * (w0 * d[:, 1:] - d[:, :1] * x + np.cross(x, d[:, 1:]))


@lru_cache(None)
def corps(sexe):
    return Corps(sexe)


if __name__ == '__main__':
    for x in 'MF':
        c = corps(x)
        print(x, len(c.v), {k: c.J[k].round(3).tolist() for k in c.J if not k.endswith('.R')}, c.lj['L'], c.lb['L'], c.main0['L'])
