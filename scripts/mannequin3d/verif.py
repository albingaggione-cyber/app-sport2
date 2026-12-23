"""Contrôle des mouvements sans rendu : python3 verif.py. Échoue si une pose est physiquement fausse."""
import sys
import numpy as np
from corps import corps, V
from exercices import EXOS

# part de la masse du corps par segment (de Leva 1996, arrondi)
MASSE = {'head': .07, 'spine02': .17, 'spine04': .13, 'pelvis': .13, 'upperarm': .027, 'lowerarm': .022, 'upperleg': .142, 'lowerleg': .043, 'foot': .014}


def centre(Q):
    m = lambda a, b, k: Q[a] * (1 - k) + Q[b] * k
    pts = [(Q['skull'], .07), (m('pelvis', 'neck', .72), .17), (m('pelvis', 'neck', .40), .13), (Q['pelvis'], .13)]
    for s in 'LR':
        pts += [(m(f'sh.{s}', f'elbow.{s}', .5), .027), (m(f'elbow.{s}', f'wrist.{s}', .6), .022), (m(f'hip.{s}', f'knee.{s}', .4), .142), (m(f'knee.{s}', f'ankle.{s}', .45), .043), (Q[f'ankle.{s}'], .014)]
    return sum(p * w for p, w in pts) / sum(w for _, w in pts)


def angle(a, b, c):
    u, v = a - b, c - b
    return np.degrees(np.arccos(u @ v / np.linalg.norm(u) / np.linalg.norm(v)))


faux = 0
for nom, e in EXOS.items():
    for sexe in 'MF':
        c = corps(sexe)
        prev = pied0 = None
        for t in np.linspace(0, 1, 21):
            P = e['pose'](c, t)
            S, Q = c.pose(P)
            v = c.deforme(S)
            err = []
            if v[:, 2].min() < -.012:
                err.append(f'passe sous le sol de {-v[:, 2].min() * 100:.1f} cm')
            for s in 'LR':
                m = P['main' + s]
                cible = (m(Q['ctx'], 1 if s == 'L' else -1) if callable(m) else m)['pos']
                d = np.linalg.norm(Q[f'prise.{s}'] - cible)
                if d > .01:
                    err.append(f'main {s} à {d * 100:.1f} cm de sa prise')
                d = np.linalg.norm(Q[f'ankle.{s}'] - V(*P['pied' + s]['cheville']))
                if d > .01:
                    err.append(f'pied {s} à {d * 100:.1f} cm de son appui')
            if e.get('debout'):
                pied = v[c.W[:, c.segs.index('foot.L')] + c.W[:, c.segs.index('toes.L')] > .5]
                y = centre(Q)[1]
                if not pied[:, 1].min() + .03 < y < pied[:, 1].max():
                    err.append(f'déséquilibre : masse à y={y:.2f}, pied de {pied[:, 1].min():.2f} à {pied[:, 1].max():.2f}')
            if prev is not None and np.abs(v - prev).max() > .12:
                err.append(f'saut de {np.abs(v - prev).max() * 100:.0f} cm entre deux images')
            prev = v
            if t in (0, 1):
                print(nom, sexe, t, 'genou %.0f°' % angle(Q['hip.L'], Q['knee.L'], Q['ankle.L']), 'hanche %.0f°' % angle(Q['neck'], Q['hip.L'], Q['knee.L']), 'coude %.0f°' % angle(Q['sh.L'], Q['elbow.L'], Q['wrist.L']),
                      'cuisse %.0f° sous l\'horizontale' % np.degrees(np.arcsin((Q['knee.L'] - Q['hip.L'])[2] / c.lj['L'][0])), 'masse y=%.2f' % centre(Q)[1])
            for x in err:
                faux += 1
                print('  FAUX', nom, sexe, f't={t:.2f}', x)
sys.exit(1 if faux else 0)
