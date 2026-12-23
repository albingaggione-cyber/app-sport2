"""Colore les muscles et assemble la boucle : python3 monter.py <dossier des images calculées> <dossier de sortie> [peau tissu]
Refait <exo>_<h|f>.mp4 et les vignettes _0.jpg (départ) et _1.jpg (arrivée). Changer de couleur ne demande que cette étape."""
import os, subprocess, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image
from exercices import EXOS, fixes, ips, temps
from gestes import phase
from couleur import colore

COULEUR = ('#F26A1B', '#C94A06')  # orange du club


def lire(f, L=720, H=540):
    r = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.uint8).reshape(-1, H, L, 3)


def suite(e):
    """Numéros des images à montrer, dans l'ordre"""
    ts = temps(e)
    if 'cycle' in e:
        return np.arange(len(ts))
    n = round(sum(e['tempo']) * ips(e))
    return np.array([np.abs(ts - phase(e['tempo'], i / n)).argmin() for i in range(n)])


def monte(a):
    src, out, nom, sexe, coul = a
    e, base = EXOS[nom], f'{src}/{nom}_{sexe}'
    im = np.stack([colore(i, m, *coul) for i, m in zip(lire(base + '.mkv'), lire(base + '.m.mkv'))])
    v = im[suite(e)]
    if e.get('fondu'):  # la fin ne ressemble pas au début : fondu
        k = 7
        v = np.concatenate([v] + [(v[-1:] * (1 - x) + v[:1] * x).astype(np.uint8) for x in np.linspace(0, 1, k + 2)[1:-1]])
    f = f'{out}/{nom}_{"h" if sexe == "M" else "f"}'
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '720x540', '-r', str(ips(e)), '-i', '-', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '25',
                          '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', f + '.mp4'], stdin=subprocess.PIPE)
    p.communicate(v.tobytes())
    assert p.returncode == 0, f
    ts = temps(e)
    for i, t in enumerate(fixes(e)):
        Image.fromarray(im[np.abs(ts - t).argmin()]).resize((360, 270), Image.LANCZOS).save(f'{f}_{i}.jpg', quality=80, optimize=True)
    return os.path.getsize(f + '.mp4') + os.path.getsize(f + '_0.jpg') + os.path.getsize(f + '_1.jpg')


if __name__ == '__main__':
    src, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    T = [(src, out, n, s, tuple(sys.argv[3:5]) or COULEUR) for n in EXOS for s in 'MF' if os.path.exists(f'{src}/{n}_{s}.m.mkv')]
    with Pool(3) as p:
        t = p.map(monte, T, chunksize=1)
    # Metro veut un require écrit en toutes lettres par fichier
    noms = [n for n in EXOS if all(os.path.exists(f'{out}/{n}_{s}.mp4') for s in 'fh')]
    ligne = lambda n: f"  {n}: [" + ', '.join('[' + ', '.join(f"require('../../../assets/renfo/{n}_{s}{x}')" for x in ('.mp4', '_0.jpg', '_1.jpg')) + ']' for s in 'fh') + '],\n'
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/lib/renfo/mannequins.ts'), 'w') as f:
        f.write('// Écrit par scripts/mannequin3d/monter.py : [femme, homme], chacun [vidéo, départ, arrivée]\nexport const MANNEQUINS: Record<string, [number, number, number][]> = {\n' + ''.join(map(ligne, noms)) + '};\n')
    print(len(t), 'boucles,', sum(t) // 1024, 'Ko')
