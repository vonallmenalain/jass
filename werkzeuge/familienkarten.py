#!/usr/bin/env python3
"""
familienkarten.py – Kartenbild «Familie von Allmen» (karten/familie/).

Aus der PDF-Vorlage «Jass Bildkarten» (12 Seiten, eine Bildkarte pro Seite,
Reihenfolge Herz, Ecke, Schaufel, Kreuz – je Bauer, Dame, König) entstehen
zwölf WebP 400 × 625 mit Alpha, passend zu unseren Karten (karten/foto/):

- Die Rahmenlinie der Vorlage liegt genau dort, wo sie bei den Fotos liegt
  (23 px vom Rand); das Seitenverhältnis des Rahmens ist bei beiden 0.61.
- Papier wie bei den Fotos (Weiss → 248), Ecken gerundet (Radius 16 px).

Aufruf:  python3 werkzeuge/familienkarten.py /pfad/zu/V2.pdf
Braucht pdftoppm (poppler-utils) und Pillow.
"""
import os
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ZIEL = os.path.join(REPO, 'karten', 'familie')
SEITEN = [('herz', 'bauer'), ('herz', 'dame'), ('herz', 'koenig'),
          ('ecke', 'bauer'), ('ecke', 'dame'), ('ecke', 'koenig'),
          ('schaufel', 'bauer'), ('schaufel', 'dame'), ('schaufel', 'koenig'),
          ('kreuz', 'bauer'), ('kreuz', 'dame'), ('kreuz', 'koenig')]

BREITE, HOEHE = 400, 625
RAHMEN_PT = 18.99      # Rahmenlinie in der Vorlage, vom oberen und linken Seitenrand
RAHMEN_PX = 23         # Rahmenlinie bei den Fotos, vom Kartenrand
MASS = 2.51            # Pixel pro Punkt: Rahmen 140.6 pt breit → 354 px wie bei den Fotos
DPI = 361.44           # zweimal so fein rendern, dann verkleinern
PAPIER = 248


def maske():
    g = 4
    m = Image.new('L', (BREITE * g, HOEHE * g), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, BREITE * g - 1, HOEHE * g - 1), radius=16 * g, fill=255)
    return m.resize((BREITE, HOEHE), Image.LANCZOS)


def main(pdf):
    os.makedirs(ZIEL, exist_ok=True)
    px = DPI / 72
    rand_pt = RAHMEN_PT - RAHMEN_PX / MASS
    box = (round(rand_pt * px), round(rand_pt * px),
           round((rand_pt + BREITE / MASS) * px), round((rand_pt + HOEHE / MASS) * px))
    m = maske()
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['pdftoppm', '-r', str(DPI), '-png', pdf, os.path.join(tmp, 's')], check=True)
        dateien = sorted(f for f in os.listdir(tmp) if f.endswith('.png'))
        if len(dateien) != len(SEITEN):
            sys.exit(f'Die Vorlage hat {len(dateien)} Seiten, erwartet sind {len(SEITEN)}.')
        for datei, (farbe, wert) in zip(dateien, SEITEN):
            bild = Image.open(os.path.join(tmp, datei)).convert('RGB')
            karte = bild.crop(box).resize((BREITE, HOEHE), Image.LANCZOS)
            karte = karte.point(lambda v: round(v * PAPIER / 255)).convert('RGBA')
            karte.putalpha(m)
            karte.save(os.path.join(ZIEL, f'{farbe}-{wert}.webp'), 'WEBP', quality=88, method=6)
    print('12 Karten in', ZIEL)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
