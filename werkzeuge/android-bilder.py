#!/usr/bin/env python3
"""
android-bilder.py – Bilder für die Android-App mit dem Widget (android/).

Aus unseren Kartenfotos (karten/foto/, wie Kartenbild «foto» in der App) und
den Icons (icons/) entstehen die Ressourcen in android/app/src/main/res/:

  drawable-nodpi/karte_NN.webp     ganze Karte (die rechte im Fächer)
  drawable-nodpi/streifen_NN.webp  linker Teil (62 %) mit dem Schatten der
                                   nächsten Karte – so liegen die Karten im
                                   Widget überlappend wie auf der Startseite
  drawable-nodpi/splash.png        Startbild (Logo)
  mipmap-*/ic_launcher.png         App-Icon, dazu ic_launcher_vorne (adaptiv)

NN = Farbe × 9 + Wert wie in jass-engine.js (0 = Schaufel 6 … 35 = Ecke Ass).
Aufruf aus dem Repo:  python3 werkzeuge/android-bilder.py   (braucht Pillow)
"""
import os
from PIL import Image, ImageDraw, ImageFilter

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(REPO, 'android', 'app', 'src', 'main', 'res')
FARBE = ['schaufel', 'herz', 'kreuz', 'ecke']
WERT = ['6', '7', '8', '9', '10', 'bauer', 'dame', 'koenig', 'ass']

# Wie .quick-karten in index.html: die nächste Karte deckt 38 % zu.
SICHTBAR = 0.62
BREITE, HOEHE = 240, 375  # Seitenverhältnis der Fotos 400 × 625
HINTERGRUND = (12, 14, 19)  # #0c0e13


def ordner(name):
    pfad = os.path.join(RES, name)
    os.makedirs(pfad, exist_ok=True)
    return pfad


def schatten_rechts(streifen):
    """Schatten der nächsten Karte (drop-shadow nach links) am rechten Rand."""
    w, h = streifen.size
    breite = max(4, round(w * 0.07))
    verlauf = Image.new('L', (w, h), 0)
    zeichnen = ImageDraw.Draw(verlauf)
    for i in range(breite):
        # nach rechts dunkler, höchstens 38 % Schwarz
        zeichnen.line([(w - breite + i, 0), (w - breite + i, h)], fill=round(97 * ((i + 1) / breite) ** 1.6))
    verlauf = verlauf.filter(ImageFilter.GaussianBlur(0.6))
    # nur wo die Karte ist (die runden Ecken bleiben durchsichtig)
    alpha = streifen.getchannel('A')
    maske = Image.composite(verlauf, Image.new('L', (w, h), 0), alpha)
    schwarz = Image.new('RGBA', (w, h), (0, 0, 0, 255))
    ergebnis = streifen.copy()
    ergebnis.paste(schwarz, (0, 0), maske)
    ergebnis.putalpha(alpha)
    return ergebnis


def karten():
    ziel = ordner('drawable-nodpi')
    for f, farbe in enumerate(FARBE):
        for w, wert in enumerate(WERT):
            nr = f * 9 + w
            bild = Image.open(os.path.join(REPO, 'karten', 'foto', f'{farbe}-{wert}.webp')).convert('RGBA')
            bild = bild.resize((BREITE, HOEHE), Image.LANCZOS)
            bild.save(os.path.join(ziel, f'karte_{nr:02d}.webp'), 'WEBP', quality=86, method=6)
            streifen = bild.crop((0, 0, round(BREITE * SICHTBAR), HOEHE))
            schatten_rechts(streifen).save(os.path.join(ziel, f'streifen_{nr:02d}.webp'), 'WEBP', quality=86, method=6)


def icons():
    rund = Image.open(os.path.join(REPO, 'icons', 'icon-512.png')).convert('RGBA')
    maskierbar = Image.open(os.path.join(REPO, 'icons', 'icon-maskable-512.png')).convert('RGBA')
    for name, faktor in [('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)]:
        ziel = ordner('mipmap-' + name)
        rund.resize((round(48 * faktor),) * 2, Image.LANCZOS).save(os.path.join(ziel, 'ic_launcher.png'))
        # adaptiv: 108 dp, sichtbar ist die Mitte (72 dp) – dort liegt das ganze
        # maskierbare Icon, rundherum dieselbe Hintergrundfarbe.
        seite = round(108 * faktor)
        vorne = Image.new('RGBA', (seite, seite), HINTERGRUND + (255,))
        innen = round(72 * faktor)
        vorne.paste(maskierbar.resize((innen, innen), Image.LANCZOS), ((seite - innen) // 2,) * 2)
        vorne.save(os.path.join(ziel, 'ic_launcher_vorne.png'))
    rund.resize((288, 288), Image.LANCZOS).save(os.path.join(ordner('drawable-nodpi'), 'splash.png'))


if __name__ == '__main__':
    karten()
    icons()
    print('Bilder erzeugt in', RES)
