# Mannequin 3D des exercices

Fabrique les vidéos des exercices : un corps humain articulé, posé par le calcul, rendu par Blender (gratuit, sans écran, sans clé).

- `corps.py` : forme homme / femme, squelette, pose, déformation de la peau.
- `exercices.py` : les mouvements (un exercice = une fonction de pose, son rythme, ses muscles, son matériel, sa caméra).
- `scene.py` : tenue, muscles colorés, matériel (kettlebell, banc, barre, poulie), lumière.
- `verif.py` : contrôle sans image (équilibre, pieds posés, mains sur la prise, rien sous le sol). À lancer avant chaque rendu.
- `rendu.py` puis `monter.py` : images, puis vidéo en boucle.

```bash
pip install bpy==5.3.1 pillow scipy          # Blender en module Python 3.13
pip download anny==0.6.2 --no-deps -d /tmp/anny && unzip -q /tmp/anny/*.whl 'anny/data/mpfb2/*' -d /tmp/anny
export MPFB2=/tmp/anny/anny/data/mpfb2
python3 verif.py
python3 rendu.py squat_goblet F /tmp/images --taille 720 --echant 14   # environ 5 s par image sur 4 cœurs
python3 monter.py squat_goblet /tmp/images squat_goblet-F.mp4
```

Regarder aussi une pose de profil et de face (`--t 0,1 --az -90`, `--az 0`) : le calcul ne voit pas un geste laid.

Licence : corps, morphologies et poids viennent de MakeHuman / MPFB2, en CC0 (domaine public, usage commercial permis,
sans mention obligatoire). Ne copier ni le code de MakeHuman (AGPL) ni celui de MPFB (GPL).
