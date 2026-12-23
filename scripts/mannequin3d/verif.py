"""Contrôle des mouvements sans rendu : python3 verif.py [exo,exo…]. Échoue si une pose est physiquement fausse."""
import os, sys
from multiprocessing import Pool
os.environ['OMP_NUM_THREADS'] = '1'  # un calcul par cœur, pas quatre
import numpy as np
from corps import corps, V
from exercices import BARRE_DOS, EXOS, IPS, temps

# part de la masse du corps par segment (de Leva 1996, arrondi)
MASSE = {'head': .07, 'spine02': .17, 'spine04': .13, 'pelvis': .13, 'upperarm': .027, 'lowerarm': .022, 'upperleg': .142, 'lowerleg': .043, 'foot': .014}


def centre(Q, kg=0):
    m = lambda a, b, k: Q[a] * (1 - k) + Q[b] * k
    pts = [(Q['skull'], .07), (m('pelvis', 'neck', .72), .17), (m('pelvis', 'neck', .40), .13), (Q['pelvis'], .13)]
    for s in 'LR':
        pts += [(m(f'sh.{s}', f'elbow.{s}', .5), .027), (m(f'elbow.{s}', f'wrist.{s}', .6), .022), (m(f'hip.{s}', f'knee.{s}', .4), .142), (m(f'knee.{s}', f'ankle.{s}', .45), .043), (Q[f'ankle.{s}'], .014)]
    if kg:  # charge tenue ou sur le dos, pour 70 kg de poids de corps
        pts.append((Q['charge'], kg / 70))
    return sum(p * w for p, w in pts) / sum(w for _, w in pts)


def angle(a, b, c):
    u, v = a - b, c - b
    return np.degrees(np.arccos(u @ v / np.linalg.norm(u) / np.linalg.norm(v)))


def controle(nom):
    out = []
    e = EXOS[nom]
    ts = temps(e)
    if 'cycle' in e:
        ts = ts if e.get('fondu') else np.r_[ts, 1 - 1e-6]  # la fin doit rejoindre le début
    vmax = 9 if e.get('cycle', 9) < 5 else 6  # m/s : au-delà, un membre saute d'une image à l'autre
    for sexe in 'MF':
        c = corps(sexe)
        prev, vus = None, {}
        for t in ts:
            P = e['pose'](c, t)
            S, Q = c.pose(P)
            v = c.deforme(S)
            err = {}
            bas = -v[:, 2].min()
            if bas > .012:
                err['sous le sol'] = bas
            for s in 'LR':
                pied = P['pied' + s]
                pied = pied(Q['ctx'], 1 if s == 'L' else -1) if callable(pied) else pied
                for a, b, n in (('wrist', 'cible', 'main loin de sa prise'), ('ankle', 'appui', 'pied loin de son appui')):
                    d = np.linalg.norm(Q[f'{a}.{s}'] - Q[f'{b}.{s}'])
                    if d > .012 and not (a == 'ankle' and pied.get('air')):  # en l'air, la jambe peut s'arrêter avant
                        err[f'{n} {s}'] = d
                k = angle(Q[f'hip.{s}'], Q[f'knee.{s}'], Q[f'ankle.{s}'])
                if k < 27:
                    err[f'genou trop plié {s} (degrés)'] = k / 100
            if e.get('debout'):
                pied = v[c.W[:, c.segs.index('foot.L')] + c.W[:, c.segs.index('toes.L')] > .5]
                Q['charge'] = Q['ctx'].torse(BARRE_DOS(c)) if 'barre_dos' in e['materiel'] else (Q['prise.L'] + Q['prise.R']) / 2
                y = centre(Q, e.get('charge', 0))[1]
                m = max(pied[:, 1].min() + .03 - y, y - pied[:, 1].max())
                if m > 0:
                    err['déséquilibre'] = m
            if prev is not None:
                d = np.linalg.norm(v - prev, axis=1).max()
                if d * e.get('ips', IPS) > vmax:
                    err["saut d'une image à l'autre"] = d
            prev = v
            for k, d in err.items():
                a, b, m = vus.get(k, (t, t, 0))
                vus[k] = (a, t, max(m, d))
        for k, (a, b, m) in vus.items():
            out.append(f'FAUX {nom} {sexe} : {k}, {m * 100:.1f} (de t={a:.2f} à {b:.2f})')
    return out


if __name__ == '__main__':
    noms = sys.argv[1].split(',') if sys.argv[1:] else list(EXOS)
    with Pool() as p:
        faux = sum(p.imap(controle, noms, chunksize=1), [])
    print(*faux, f'{len(noms)} exercices, {len(faux)} défauts', sep='\n')
    sys.exit(1 if faux else 0)
