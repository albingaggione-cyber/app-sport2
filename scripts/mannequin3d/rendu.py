"""Rend un exercice : python3 rendu.py <exo> <M|F> <dossier> [--t 0,0.5,1] [--taille 720] [--echant 48] [--az 20]
Sans --t : toutes les images du sens le plus lent (20 par seconde), que monter.py assemble en boucle."""
import argparse, os
from corps import corps
from exercices import EXOS, temps
from scene import Scene

a = argparse.ArgumentParser()
a.add_argument('exo'); a.add_argument('sexe'); a.add_argument('dossier')
a.add_argument('--t'); a.add_argument('--taille', type=int, default=720); a.add_argument('--echant', type=int, default=48)
a.add_argument('--az', type=float)
a.add_argument('--part', default='0/1')
o = a.parse_args()
e = dict(EXOS[o.exo])
if o.az is not None:
    e['cam'] = {**e['cam'], 'az': o.az}
s = Scene(corps(o.sexe), o.exo, e, o.taille, o.echant)
os.makedirs(o.dossier, exist_ok=True)
ts = [float(x) for x in o.t.split(',')] if o.t else temps(e)
k, n = map(int, o.part.split('/'))
for i, t in enumerate(ts):
    if i % n == k:
        s.pose(t)
        s.image(os.path.join(o.dossier, f'{i:03d}'))
