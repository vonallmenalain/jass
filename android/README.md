# «Jass Widget» – das Widget «Was trumpfst du?» für Android

Chrome auf Android kennt keine Widgets für Web-Apps (das `widgets`-Feld im
Manifest gibt es nur bei Edge unter Windows). Darum gibt es hier eine kleine
Zusatz-App «Jass Widget» neben der installierten Web-App «Jass». Sie bringt
das Widget mit und öffnet https://jass.alae.app als **Trusted Web Activity**
(«Details» im Widget, das App-Symbol) – im Chrome, ohne Adressleiste, mit
denselben Einstellungen und Daten wie die Web-App, denn beide leben in Chrome.

Wie man so ein Widget für eine andere Web-App nachbaut (Aufbau, Checkliste,
Stolperfallen, iPhone): [WIDGET-BAUPLAN.md](WIDGET-BAUPLAN.md).

## Das Widget

Wie Quick Trumpf auf der Startseite: neun Karten (Kartenbild «Unsere Karten»),
darunter Schaufel, Herz, Kreuz, Ecke, Obenabe, Undenufe.

- **Ansage tippen** → gleich im Widget: «✓ Wie der Computer: Herz Trumpf» oder
  «Der Computer: Obenabe – du: Herz Trumpf», die Punkte im Schnitt und die
  Faustregel zur Wahl des Computers. Dazu:
  - **Nächstes Blatt** → neue Karten, wieder mit den Knöpfen.
  - **Details** (oder auf Text und Karten tippen) → Jass öffnet
    `index.html?quick=<Karten>&wahl=<Ansage>`: alle Ansagen mit Punkten,
    umwählen, ausspielen.
- **Auf die Karten tippen** (vor der Wahl) → dieselbe Hand in Jass, dort wählen.
- **↻** → neue Karten ohne Antwort.

Der Computer im Widget ist derselbe wie auf der Website: Der Build legt
`jass-engine.js`, `jass-bot.js` und `app/src/main/js/widget-rechnung.js` unter
`assets/widget/` ab, und `Computer.java` lässt sie in der JavaScript-Sandbox
von Android System WebView laufen (`androidx.javascriptengine`, ohne Fenster).
Gerechnet wird wie Quick Trumpf: Standardregeln, ohne Schieben, Rechentiefe
«maximal» – die Einstellungen der Web-App liegen in Chrome und gelten hier
nicht. Jede neue Hand wird gleich im Hintergrund gerechnet; meist steht die
Antwort schon bereit, wenn man wählt. Ohne Sandbox (WebView zu alt) sagt das
Widget das und «Details» zeigt die Antwort in Jass.

Ändert sich `jass-bot.js`, rechnet das Widget erst nach einer neuen APK mit
(siehe unten); `tests/widget-rechnung.test.js` prüft bei jedem PR, dass
`widget-rechnung.js` zum Computer passt.

Die Grösse: 4 × 3 Felder. Wird es niedriger gezogen, kommt die kompakte
Ansicht ohne Titel (`TrumpfWidget.kompakt`, `layout/widget_trumpf_kompakt.xml`).

## Installieren

Ab Android 8.

1. Auf dem Telefon: Jass → ⚙ Einstellungen → «Widget-App installieren»
   (`https://jass.alae.app/downloads/jass-widget.apk`, sobald der Netlify-Deploy
   veröffentlicht ist – sonst direkt von GitHub:
   `https://github.com/vonallmenalain/jass/raw/main/downloads/jass-widget.apk`).
2. Die Datei öffnen, «Installation aus dieser Quelle» erlauben, installieren.
3. Startbildschirm lange drücken → Widgets → Jass Widget → «Was trumpfst du?» hinziehen.

Deinstallieren: nur «Jass Widget» entfernen – die Web-App «Jass» und ihre
Daten bleiben. Bietet Chrome danach an, die Daten von jass.alae.app zu
löschen, ablehnen: Das sind auch die Daten der Web-App.

Damit die App ohne Adressleiste läuft, prüft Chrome `/.well-known/assetlinks.json`
auf jass.alae.app: Dort steht der Fingerabdruck des Signierschlüssels. Solange
diese Datei nicht live ist (Netlify veröffentlicht von Hand), zeigt die App
oben eine schmale Adressleiste – sonst funktioniert alles.

## Bauen und testen

Braucht JDK 17+ und das Android-SDK (Plattform 36).

```sh
cd android
./gradlew testDebugUnitTest   # Logik, Knöpfe, Antwort, Layout; Bilder in app/build/widget/
./gradlew assembleDebug       # app/build/outputs/apk/debug/app-debug.apk
```

`WidgetTest.bild` rendert das Widget mit echter Android-Grafik (Robolectric)
als PNG – Frage, Antwort, «rechnet» –, so sieht man Änderungen am Layout ohne
Telefon. Die Sandbox gibt es in Robolectric nicht: `NodeRechner` rechnet in den
Tests mit Node, genau mit den Skripten aus den Assets und demselben Aufruf
(`WidgetTest.mitDemEchtenComputer`, übersprungen ohne `node`). Die CI
(`.github/workflows/android.yml`) läuft bei Änderungen in `android/`,
`jass-engine.js` und `jass-bot.js` und legt
die Bilder als Artefakt ab.

Die Kartenbilder und Icons kommen aus `karten/foto/` und `icons/`:
`python3 werkzeuge/android-bilder.py` erzeugt sie neu.

## Signieren und veröffentlichen

Der Schlüssel liegt **nie** im Repo (das Repo ist öffentlich). Ein Update lässt
sich nur über eine App mit demselben Schlüssel installieren – geht er verloren,
muss man die App einmal deinstallieren und mit dem neuen Schlüssel neu
installieren; dann gehört auch sein Fingerabdruck in `assetlinks.json`.

Fingerabdruck (SHA-256) des aktuellen Schlüssels (Alias `jass`):
`E3:44:04:C6:BF:22:E7:1B:89:BC:A0:BF:36:64:03:D9:CD:95:CB:18:CE:E5:73:3F:18:91:87:FA:DC:34:CE:66`

Eine neue Version:

1. `def versionNr` in `app/build.gradle` um eins erhöhen.
2. `JASS_KEYSTORE=/pfad/jass-widget.keystore JASS_KEYSTORE_PASSWORT=… ./gradlew assembleRelease`
   und `app/build/outputs/apk/release/app-release.apk` als
   `downloads/jass-widget.apk` (im Repo-Hauptordner) einchecken – von dort
   holen sie die Einstellungen.
3. Wahlweise zusätzlich als GitHub-Release: Secrets `JASS_KEYSTORE_B64` (die
   Keystore-Datei base64) und `JASS_KEYSTORE_PASSWORT` anlegen, dann unter
   Actions → «Android-Widget» → «Run workflow».
