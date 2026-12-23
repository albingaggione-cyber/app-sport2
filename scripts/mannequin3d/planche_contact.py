"""Planche de contrôle : python3 planche_contact.py <sortie.jpg> <exo[,exo…]> [M|F] [nb d'images] [az,az…]. Une ligne par exercice."""
import os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw
from corps import corps
from exercices import EXOS, temps
from couleur import colore
from monter import COULEUR
from scene import Scene

out, noms, sexe, n = sys.argv[1], sys.argv[2].split(','), (sys.argv[3:4] or 'M')[0], int((sys.argv[4:5] or [4])[0])
azs = [float(x) for x in sys.argv[5].split(',')] if sys.argv[5:] else [None]
L = 400
lignes = []
for nom in noms:
    for az in azs:
        e = dict(EXOS[nom])
        if az is not None:
            e['cam'] = {**e['cam'], 'az': az}
        s = Scene(corps(sexe), nom, e, L, 5)
        ts = temps(e)
        ts = ts[np.linspace(0, len(ts) * (1 - 1 / n) if 'cycle' in e else len(ts) - 1, n).astype(int)]
        with tempfile.TemporaryDirectory() as d:
            r = []
            for t in ts:
                s.pose(t)
                s.image(d + '/a')
                r.append(colore(np.array(Image.open(d + '/a.png')), np.array(Image.open(d + '/a.m.png')), *COULEUR))
        im = Image.fromarray(np.hstack(r))
        ImageDraw.Draw(im).text((6, 4), f'{nom} {sexe} {az or ""}', fill='white')
        lignes.append(np.array(im))
Image.fromarray(np.vstack(lignes)).save(out, quality=88)
