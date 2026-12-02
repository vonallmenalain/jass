#!/usr/bin/env python3
"""Fotos aus dem Admin-Bereich (📷 Fotos → «für Training herunterladen») auspacken.

    python fotos-auspacken.py jass-fotos-….json <ordner> [--nur korrekt|angepasst]

Schreibt je Foto <ordner>/<id>.jpg und ergänzt <ordner>/soll.json im Format,
das train.py mit ERKENNUNG_FOTOS=<ordner> liest:
    {"<id>": ["E10", "KB", …]}   – die Karten, die am Ende stimmten.
Dazu <ordner>/angaben.json mit allem, was die Seite festhielt (erkannt mit
Sicherheit und Fundstelle, bestätigt, ersetzt, entfernt, dazugenommen).
"""
import base64
import json
import os
import sys


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    nur = None
    if '--nur' in sys.argv:
        nur = sys.argv[sys.argv.index('--nur') + 1]
        args = [a for a in args if a != nur]
    if len(args) != 2:
        print(__doc__)
        sys.exit(1)
    datei, ordner = args
    with open(datei, encoding='utf-8') as f:
        daten = json.load(f)
    if daten.get('format') != 'jass-fotos':
        sys.exit('Keine Datei aus «📷 Fotos» (format jass-fotos).')
    os.makedirs(ordner, exist_ok=True)
    pfad_soll = os.path.join(ordner, 'soll.json')
    pfad_angaben = os.path.join(ordner, 'angaben.json')
    soll = json.load(open(pfad_soll, encoding='utf-8')) if os.path.exists(pfad_soll) else {}
    angaben = json.load(open(pfad_angaben, encoding='utf-8')) if os.path.exists(pfad_angaben) else {}
    n = 0
    for foto in daten.get('fotos', []):
        if nur and foto.get('status') != nur:
            continue
        kopf, _, roh = foto['bild'].partition(',')
        if not kopf.startswith('data:image/jpeg'):
            continue
        with open(os.path.join(ordner, foto['id'] + '.jpg'), 'wb') as f:
            f.write(base64.b64decode(roh))
        soll[foto['id']] = foto['soll']
        angaben[foto['id']] = {k: v for k, v in foto.items() if k != 'bild'}
        n += 1
    with open(pfad_soll, 'w', encoding='utf-8') as f:
        json.dump(soll, f, ensure_ascii=False, indent=1)
    with open(pfad_angaben, 'w', encoding='utf-8') as f:
        json.dump(angaben, f, ensure_ascii=False, indent=1)
    print(f'{n} Fotos nach {ordner} – soll.json hat jetzt {len(soll)} Einträge.')


if __name__ == '__main__':
    main()
