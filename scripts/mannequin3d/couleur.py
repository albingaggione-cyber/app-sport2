"""Couleurs, sans Blender : monter.py s'en sert pour teinter les muscles après le calcul des images"""
import numpy as np

PEAU, TISSU = '#D3D3DD', '#28345F'


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


def colore(im, masque, peau, tissu):
    """Teinte les muscles : l'image est linéaire en couleur de surface, il suffit de changer le rapport"""
    x = im / 255.
    x = np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
    m = masque[..., :2] / 255.
    rp, rt = np.array(lin(peau)) / np.array(lin(PEAU)) - 1, np.array(lin(tissu)) / np.array(lin(TISSU)) - 1
    return srgb(x * (1 + m[..., :1] * rp + m[..., 1:] * rt))


def srgb(x):
    x = np.clip(x, 0, 1)
    return (np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055) * 255 + .5).astype(np.uint8)
