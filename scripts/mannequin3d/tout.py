"""Calcule toutes les images, homme et femme, sur 4 cœurs : python3 tout.py <dossier> [exo,exo…]. Reprend où il s'est arrêté."""
import os, shutil, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from exercices import EXOS, ips

out = sys.argv[1]
noms = sys.argv[2].split(',') if sys.argv[2:] else list(EXOS)
ici = os.path.dirname(os.path.abspath(__file__))
os.makedirs(out, exist_ok=True)


def un(j):
    nom, sexe = j
    f = f'{out}/{nom}_{sexe}'
    if os.path.exists(f + '.m.mkv'):
        return
    t0, d = time.time(), f'/tmp/mannequin/{nom}_{sexe}'
    shutil.rmtree(d, ignore_errors=True)
    r = subprocess.run([sys.executable, 'rendu.py', nom, sexe, d, '--taille', '720', '--echant', '10'], cwd=ici, capture_output=True, text=True)
    if r.returncode:
        print('ÉCHEC', nom, sexe, r.stderr[-600:], flush=True)
        return
    for ext in ('', '.m'):  # quasi sans perte ; le masque en dernier : sa présence veut dire « fini »
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-r', str(ips(EXOS[nom])), '-i', f'{d}/%03d{ext}.png', '-c:v', 'libx264rgb', '-crf', '8', d + ext + '.mkv'], check=True)
        shutil.move(d + ext + '.mkv', f + ext + '.mkv')
    print(nom, sexe, len(os.listdir(d)) // 2, 'images', round(time.time() - t0), 's', flush=True)
    shutil.rmtree(d)


with ThreadPoolExecutor(4) as p:
    list(p.map(un, [(n, s) for n in noms for s in 'MF']))
