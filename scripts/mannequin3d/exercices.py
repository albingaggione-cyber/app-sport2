"""Les mouvements : pour chaque exercice, la pose à l'instant t (0 = départ, 1 = arrivée), le matériel, la caméra.

Une pose ne donne que ce qui compte (bassin, dos, prises, appuis) : corps.py en déduit coudes et genoux
par la longueur réelle des membres. Un pied posé reste donc posé, une main reste sur la barre.
"""
import numpy as np
from corps import V, rot, unit

mix = lambda a, b, t: tuple(np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t) if np.ndim(a) else a + (b - a) * t


def debout_z(c, ecart, souple=.995):
    """Hauteur du bassin, debout, genoux déverrouillés"""
    dx = ecart - c.J['hip.L'][0]
    dy = c.J['hip.L'][1] - c.J['pelvis'][1]
    return 0.072 + np.sqrt((sum(c.lj['L']) * souple) ** 2 - dx * dx - dy * dy) - (c.J['hip.L'][2] - c.J['pelvis'][2])


def pieds(ecart, y=0.0, ouvert=12, genou=None, cheville_z=0.072):
    g = np.tan(np.radians(ouvert)) if genou is None else genou
    return {f'pied{s}': dict(cheville=(sg * ecart, y, cheville_z), genou=(sg * g, -1, 0.15), ouvert=ouvert) for s, sg in (('L', 1), ('R', -1))}


def squat_goblet(c, t):
    def main(ctx, sg):
        return dict(pos=ctx.torse((sg * 0.062, -0.235, 1.345)), doigts=ctx.Rt @ V(-sg * 0.25, -1, 0.35), paume=ctx.Rt @ V(-sg, 0.05, 0),
                    coude=ctx.Rt @ V(sg * 0.45, 0.25, -1), serre=0.95)
    z0 = debout_z(c, 0.185)
    return dict(bassin=(0, *mix((0.0, z0), (0.165, 0.45), t), mix(0, 31, t)), dos=(mix(0, -7, t), 0, 0), regard=mix(0, 8, t),
                epaule=(0, 6), mainL=main, mainR=main, **pieds(0.185, 0.0, 22, 0.55))


BANC_H = 0.42


def hip_thrust(c, t):
    p = mix(-47, -91, t)
    appui0 = V(0, c.dos_y(1.27), 1.27)  # bas des omoplates, posé au bord du banc
    pel = V(0, 0, BANC_H) - rot([1, 0, 0], p) @ (appui0 - c.J['pelvis'])

    def main(ctx, sg):
        b = ctx.bassin(BARRE_HANCHE(c))
        return dict(pos=b + V(sg * 0.29, 0, 0), doigts=V(0, -1, -0.55), paume=V(0, 0.45, -1), coude=V(sg * 1, 0.5, 0.1), serre=1)
    haut = V(0, 0, BANC_H) - rot([1, 0, 0], -91) @ (appui0 - c.J['pelvis'])
    return dict(bassin=(*pel, p), dos=(mix(8, 0, t), 0, 0), tete=mix(22, 48, t), epaule=(0, 0), mainL=main, mainR=main,
                **pieds(0.17, haut[1] - c.lj['L'][0] + 0.01, 12, 0.22))


def BARRE_HANCHE(c):
    return V(0, c.ventre_y(c.J['hip.L'][2] + 0.01) - 0.05, c.J['hip.L'][2] + 0.01)


def tirage_vertical(c, t):
    def main(ctx, sg):
        x = 0.40
        return dict(pos=V(sg * x, *BARRE_TIRAGE(t)), doigts=V(-sg * 0.12, mix(-0.25, -0.1, t), 1), paume=V(0, -1, mix(-0.25, -0.1, t)),
                    coude=V(sg * 0.6, mix(-0.1, 0.45, t), -1), serre=1)
    return dict(bassin=(0, 0.0, 0.60, mix(-4, -10, t)), dos=(mix(0, -9, t), 0, 0), regard=mix(-14, -4, t),
                epaule=(mix(20, -4, t), mix(3, -8, t)), mainL=main, mainR=main, **pieds(0.17, -0.43, 8, 0.15))


BARRE_TIRAGE = lambda t: mix((-0.10, 1.60), (-0.14, 1.14), t)

# tempo : secondes vers l'arrivée, tenue, retour, tenue (comme dans l'app)
EXOS = {
    'squat_goblet': dict(pose=squat_goblet, tempo=(2.4, 0.5, 1.2, 0.5), hot={'cuisses': 1, 'fessiers': 1},
                         materiel=['kettlebell'], debout=True, cam=dict(az=-48, el=9, cible=(0, 0.02, 0.87), dist=4.3)),
    'hip_thrust': dict(pose=hip_thrust, tempo=(1.2, 0.9, 1.8, 0.4), hot={'fessiers': 1, 'ischios': .8},
                       materiel=['banc', 'barre'], cam=dict(az=-48, el=16, cible=(0, -0.20, 0.42), dist=3.75)),
    'tirage_vertical': dict(pose=tirage_vertical, tempo=(1.2, 0.6, 2.2, 0.5), hot={'dos': 1, 'biceps': .8},
                            materiel=['poulie'], cam=dict(az=140, el=12, cible=(0, -0.2, 1.05), dist=5.5)),
}

IPS = 24


def temps(e):
    """Positions des images rendues : départ et arrêt en douceur, sur la durée du sens le plus lent"""
    x = np.linspace(0, 1, round(max(e['tempo'][0], e['tempo'][2]) * IPS) + 1)
    return x * x * (3 - 2 * x)
