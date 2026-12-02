# Kartenerkennung (Trumpf-Helfer «📷 Foto»)

Ein Foto der Hand → die 9 Karten. Das Netz läuft im Browser
(`jass-erkennung.js`, onnxruntime-web vom CDN); die Datei ist
`erkennung/karten-2.onnx` (Gewichte als int8, gerechnet wird in float32).

## Wie es erkennt

- **Netz:** MobileNetV3-Large (ImageNet-Gewichte von torchvision) bis Stufe 32,
  ein kleines FPN, Ausgabe auf Stufe 8: eine Heatmap je Karte (36).
- **Wo es anschlägt:** an jeder Ecke einer Karte, die zu mindestens der Hälfte
  sichtbar ist (bei Bildkarten auch an den Seitenstreifen mit der Figur). Ecken
  zu 20–50 % sichtbar zählen weder als richtig noch als falsch.
- **Auswertung:** pro Karte der höchste Wert im Bild; die 9 höchsten sind die
  Hand. Unter `SICHER` (jass-erkennung.js) bekommt eine Karte in der Seite einen
  gelben Rand.
- **6 oder 9:** Die Ziffer steht im Ecksymbol und dreht mit; aufrecht gelesen
  (Herzspitze unten, Pik- und Kreuzstiel unten, Ziffer über dem Kreuz) stimmt sie.
  Das Netz lernt das aus den gedrehten und auf den Kopf gestellten Karten.

## Trainiert nur mit künstlichen Fächern

`gen.py` legt aus den Kartenbildern Fächer wie in der Hand:
- zufälliger Hintergrund mit Formen, Punktrastern (Tastatur) und Kartenrücken;
- Handfläche, 4–9 Karten (meist 9) um einen Drehpunkt, einzelne Karten auf dem
  Kopf, Schatten und ein Daumen;
- leichte Perspektive, Licht, Farbstich, Spiegelung, Unschärfe, Rauschen und JPEG.

```
python bibliothek.py [weitere Kartenbild-Ordner]   # tex/bibliothek.npz
python gen.py daten 15000 1000 & …                 # 4 × parallel, ~60 Bilder/s
python train.py daten 2400 netz.pt                 # CPU, ~1 h (4 Kerne)
# Nachtrainieren mit grösseren Bildern (so entstand karten-2):
python gen.py daten416 6000 200000 416 & …          # Bilder mit kurzer Seite 416
LR_FAKTOR=0.5 AUFWAERMEN=100 PRUEF_GROESSEN=320,416 \
  python train.py daten416 1500 netz2.pt netz.pt   # CPU, ~1½ h
python export_onnx.py netz2.pt ../../erkennung/karten-2.onnx
node browser-test.mjs                              # im Browser prüfen
```

Stand an den 12 echten Handfotos (im Browser, `browser-test.mjs`):

| Netz | kurze Seite | richtig |
|---|---|---|
| karten-1 | 320 | 96 von 108 (89 %) |
| karten-2 (416 nachtrainiert) | 416 | 104 von 108 (96 %), 8 Fotos ganz richtig |


Mit `ERKENNUNG_FOTOS=<ordner>` (Fotos `<name>.jpg` und `soll.json`) misst
`train.py` alle 1000 Schritte an echten Handfotos. Diese Fotos liegen nicht im
Repo.

## Echte Fotos aus dem Trumpf-Helfer

Jedes Foto im Trumpf-Helfer kommt im Hintergrund in die Datenbank
(`fotos/<uid>/<id>`, JPEG mit langer Seite ≤ 1280), dazu was erkannt wurde und
was am Ende stimmte (`fotoLabels/<uid>/<id>`, `jass-fotoprobe.js`): Nach dem
Foto lässt sich jede Karte bestätigen, ersetzen oder entfernen. Im
Admin-Bereich unter **📷 Fotos** stehen sie getrennt nach «Korrekt» (nichts
ersetzt, entfernt oder dazugenommen) und «Mit Anpassungen»; dort lassen sie
sich ansehen, löschen und als eine Datei herunterladen.

```
python fotos-auspacken.py jass-fotos-alle-….json echte-fotos            # <id>.jpg + soll.json + angaben.json
python fotos-auspacken.py jass-fotos-alle-….json echte-fotos --nur angepasst
ERKENNUNG_FOTOS=echte-fotos python train.py …                         # misst daran
```

**Trumpf-Helfer-Trainer** (`helfer-trainer.html`, nur Admin, Link im
Admin-Bereich): Fotos gezielt fürs Training aufnehmen. Zu jeder Karte zeigt
er den Ausschnitt, aus dem sie erkannt wurde; eine falsche Karte lässt sich
durch einen Vorschlag (weitere Fundstellen der Erkennung, Platz 10–14, mit
ihrem Ort) oder eine beliebige Karte ersetzen und ihr Ort im Foto antippen
(die Ecke mit Zahl und Symbol). «Alle korrekt», dann «Hand speichern» – die
Angaben bekommen `quelle: "training"` und `orte` ([Karte, x, y] von Hand);
in Admin → 📷 Fotos unter «Training».

`angaben.json` hält je Foto auch die Fundstellen der Erkennung fest (`erkannt`:
Karte, Sicherheit, x/y als Anteil des Bildes) und welche davon ersetzt wurden –
an der Fundstelle einer ersetzten Karte liegt die richtige. Damit lassen sich
die Fotos später auch zum Nachtrainieren verwenden, nicht nur zum Messen.

Neues Netz → neuer Dateiname (`karten-2.onnx`) und `MODELL` in
`jass-erkennung.js` anpassen: Der Service Worker legt die Datei beim ersten
Gebrauch ab und fragt sie danach nicht mehr neu an.

Nötig: Python 3 mit `torch torchvision onnx onnxruntime opencv-python-headless
numpy pillow`.
