"""Assemble les images d'un exercice en une boucle vidéo : python3 monter.py <exo> <dossier d'images> <sortie.mp4>"""
import os, subprocess, sys, tempfile
import numpy as np
from exercices import EXOS, IPS, temps

exo, src, out = sys.argv[1:4]
e = EXOS[exo]
ts = temps(e)
d, h1, u, h2 = e['tempo']


def phase(n):
    x = np.arange(n) / n
    return x * x * (3 - 2 * x)


suite = np.r_[phase(round(d * IPS)), np.ones(round(h1 * IPS)), 1 - phase(round(u * IPS)), np.zeros(round(h2 * IPS))]
with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False) as f:
    for t in suite:
        i = int(np.abs(ts - t).argmin())
        f.write(f"file '{os.path.abspath(src)}/{i:03d}.png'\nduration {1 / IPS}\n")
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', f.name, '-r', str(IPS), '-c:v', 'libx264', '-preset', 'veryslow',
                '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', out], check=True)
os.unlink(f.name)
print(out, os.path.getsize(out) // 1024, 'Ko', len(suite) / IPS, 's')
