# Jass für Android – mit dem Widget «Was trumpfst du?»

Chrome auf Android kennt keine Widgets für Web-Apps (das `widgets`-Feld im
Manifest gibt es nur bei Edge unter Windows). Darum gibt es hier eine kleine
Android-App: Sie öffnet https://jass.alae.app als **Trusted Web Activity** –
im Chrome, ohne Adressleiste, mit denselben Einstellungen und Daten wie die
installierte Web-App – und bringt das Widget mit.

## Das Widget

Wie Quick Trumpf auf der Startseite: neun Karten (Kartenbild «Unsere Karten»),
darunter Schaufel, Herz, Kreuz, Ecke, Obenabe, Undenufe.

- **Ansage tippen** → die App öffnet `index.html?quick=<Karten>&wahl=<Ansage>`:
  genau diese Hand, die Wahl ist getroffen, der Computer rechnet und zeigt, was
  er getrumpft hätte und wie viele Punkte jede Wahl im Schnitt bringt.
- **Auf die Karten tippen** → dieselbe Hand in der App, dort wählen.
- **↻** → neue Karten. Nach jeder Wahl liegen ohnehin neue Karten im Widget.

Die Analyse rechnet die Web-App (jass-bot.js) – im Widget selbst läuft keine
Spiellogik, darum bleiben Widget und App immer gleich klug. Die Hand steht im
Link wie bei `jass-spiel.html?hand=` (`JassEngine.handAusText`).

Die Grösse: 4 × 3 Felder. Wird es niedriger gezogen, kommt die kompakte
Ansicht ohne Titel (`TrumpfWidget.kompakt`, `layout/widget_trumpf_kompakt.xml`).

## Installieren

1. Auf dem Telefon: Jass → ⚙ Einstellungen → «Android-App herunterladen»
   (`https://jass.alae.app/downloads/jass-widget.apk`, sobald der Netlify-Deploy
   veröffentlicht ist – sonst direkt von GitHub:
   `https://github.com/vonallmenalain/jass/raw/main/downloads/jass-widget.apk`).
2. Die Datei öffnen, «Installation aus dieser Quelle» erlauben, installieren.
3. Startbildschirm lange drücken → Widgets → Jass → «Was trumpfst du?» hinziehen.

Damit die App ohne Adressleiste läuft, prüft Chrome `/.well-known/assetlinks.json`
auf jass.alae.app: Dort steht der Fingerabdruck des Signierschlüssels. Solange
diese Datei nicht live ist (Netlify veröffentlicht von Hand), zeigt die App
oben eine schmale Adressleiste – sonst funktioniert alles.

## Bauen und testen

Braucht JDK 17+ und das Android-SDK (Plattform 36).

```sh
cd android
./gradlew testDebugUnitTest   # Logik, Knöpfe, Layout; Bilder in app/build/widget/
./gradlew assembleDebug       # app/build/outputs/apk/debug/app-debug.apk
```

`WidgetTest.bild` rendert das Widget mit echter Android-Grafik (Robolectric)
als PNG – so sieht man Änderungen am Layout ohne Telefon. Die CI
(`.github/workflows/android.yml`) läuft bei Änderungen in `android/` und legt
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
