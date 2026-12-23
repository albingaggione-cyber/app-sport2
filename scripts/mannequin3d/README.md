# Mannequin 3D des exercices

Fabrique les vidéos des exercices : un corps humain articulé, posé par le calcul, rendu par Blender (gratuit, sans écran, sans clé).

- `corps.py` : forme homme / femme, squelette, pose, déformation de la peau.
- `gestes.py` : les briques d'un mouvement (pied posé, main sur une prise, bras pendu, rythme…).
- `exercices.py` : un exercice = une fonction de pose, son rythme, ses muscles, son matériel, sa caméra. Même nom que l'`id` de `src/lib/renfo/exercises.ts`.
- `materiel.py` : kettlebell, haltères, bancs, élastiques, machines.
- `scene.py` : tenue, zones des muscles, lumière, cadrage automatique.
- `verif.py` : contrôle sans image (équilibre, pieds posés, mains sur la prise, rien sous le sol, articulations). 0 défaut avant chaque rendu.
- `planche_contact.py` : quelques images d'un exercice côte à côte, pour le juger à l'œil. Le calcul ne voit pas un geste laid.
- `tout.py` : toutes les images, homme et femme (environ 2 h 30 sur 4 cœurs, reprend où il s'est arrêté).
- `monter.py` : colore les muscles, fait les boucles et les vignettes, écrit `src/lib/renfo/mannequins.ts`. Changer la couleur ne demande que cette étape.

```bash
pip install bpy==5.3.1 pillow scipy OpenEXR   # Blender en module Python 3.13
pip download anny==0.6.2 --no-deps -d /tmp/anny && unzip -q /tmp/anny/*.whl 'anny/data/mpfb2/*' -d /tmp/anny
export MPFB2=/tmp/anny/anny/data/mpfb2
python3 verif.py squat_goblet
python3 planche_contact.py /tmp/planche.jpg squat_goblet F
python3 tout.py /tmp/brut squat_goblet
python3 monter.py /tmp/brut ../../assets/renfo
```

Licence : corps, morphologies et poids viennent de MakeHuman / MPFB2, en CC0 (domaine public, usage commercial permis,
sans mention obligatoire). Ne copier ni le code de MakeHuman (AGPL) ni celui de MPFB (GPL).
