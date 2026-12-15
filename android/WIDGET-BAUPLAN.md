# Bauplan: ein Android-Widget für eine Web-App

Wie das Widget «Was trumpfst du?» gebaut ist, damit man dasselbe für eine
andere Web-App (PWA) nachbauen kann. In einem anderen Repo genügt im Auftrag
der Hinweis: *«Bau das Widget wie in vonallmenalain/jass, siehe
android/WIDGET-BAUPLAN.md»*. Das Repo ist öffentlich, der Code darf
übernommen werden.

Was zum Jass-Widget selbst gehört (Bedienung, Installation, Signieren), steht
in [README.md](README.md). Hier geht es um das Muster und um die Fehler, die
schon einmal passiert sind.

## 1. Das Prinzip

Eine Web-App kann auf Android kein Widget mitbringen. Chrome kennt kein
Widget im Web-App-Manifest (das Feld `widgets` gibt es nur bei Edge unter
Windows), und die WebAPK, die Chrome beim «Installieren» erzeugt, enthält nur
die Web-App. Darum kommt eine **kleine native Zusatz-App** dazu:

```
 Startbildschirm
 ├─ «Jass»          Web-App aus Chrome (WebAPK) ─────────┐
 └─ «Jass Widget»   eigene APK (android/)                │ dieselbe Website,
     ├─ Widget      AppWidgetProvider + RemoteViews      │ dieselben Daten
     │              (nativ, Java), rechnet selbst        │ (localStorage,
     └─ App-Symbol  Trusted Web Activity (TWA) ──────────┘ IndexedDB in Chrome)
                    öffnet die Website in Chrome, ohne Adressleiste
```

- **Widget:** ein `AppWidgetProvider` mit einem XML-Layout. Android zeigt es
  als `RemoteViews` im Startbildschirm an; kein HTML, keine WebView.
- **Trusted Web Activity:** Tippt man im Widget auf «Details», öffnet die
  Zusatz-App die Website als TWA. Das ist Chrome im Vollbild, ohne
  Adressleiste. Die Seite läuft im selben Chrome-Profil wie die Web-App und
  sieht also dieselben Einstellungen und Daten. Bibliothek:
  `com.google.androidbrowserhelper:androidbrowserhelper`.
- **Digital Asset Links:** Damit Chrome die Adressleiste weglässt, bestätigt
  die Website die App (`/.well-known/assetlinks.json` mit dem Fingerabdruck
  des Signierschlüssels), und die App bestätigt die Website (`asset_statements`
  in `strings.xml`).
- **Rechnen im Widget (optional):** Die JavaScript-Dateien der Website laufen
  in der JavaScript-Sandbox von Android System WebView
  (`androidx.javascriptengine`). So rechnet das Widget genau wie die Website,
  ohne dass Code doppelt in Java geschrieben wird.

Es sind also zwei Apps auf dem Telefon. Die Zusatz-App bekommt einen
eindeutigen Namen («Jass Widget»), damit man beim Deinstallieren nicht die
falsche erwischt.

## 2. Was man übernimmt

| Datei | Wozu | Anpassen |
|---|---|---|
| `android/settings.gradle`, `build.gradle`, `gradle.properties`, `gradle/wrapper/*`, `gradlew*`, `.gitignore` | Gradle-Gerüst (AGP 8.13, Gradle 8.14, Java 17) | `rootProject.name` |
| `app/build.gradle` | Version, Signieren aus Umgebungsvariablen, R8, Tests, Kopieren der Website-Skripte | `namespace`, `applicationId`, `versionNr`, Skriptliste in `widgetSkripte` (oder den Block weglassen) |
| `app/proguard-rules.pro` | R8 still zu Guava aus der TWA-Bibliothek | – |
| `app/src/main/AndroidManifest.xml` | TWA-Activity, die **zwei Pflicht-Activities** der Bibliothek, FileProvider, Widget-Receiver | Klassenname des Widgets |
| `StartActivity.java` | TWA, ohne absichtlichen Absturz bei Chrome-Qualitätsmeldungen | nur das Paket |
| `res/values/strings.xml` | `app_name`, `start_url`, `datei_anbieter`, `asset_statements` | alle vier |
| `res/values/colors.xml`, `themes.xml`, `xml/dateipfade.xml` | Farben, Startbild an Chrome | Farben |
| `res/xml/widget_trumpf_info.xml` | Grösse, Vorschau, kein Zeit-Update | Grösse, Texte |
| `res/layout/widget_trumpf*.xml`, `drawable/knopf*.xml` | Layout normal und kompakt, Knöpfe | Vorlage, neu gestalten |
| `TrumpfWidget.java` | Zustand pro Widget, Knöpfe, Rechnen im Hintergrund | Vorlage, eigene Logik |
| `Computer.java`, `src/main/js/widget-rechnung.js` | Website-JS im Widget rechnen lassen | nur wenn gebraucht (Abschnitt 5) |
| `app/src/test/…` | Robolectric-Tests, Bilder des Widgets, strenge Paketverwaltung | Abschnitt 6 |
| `.github/workflows/android.yml` | CI: Tests, Lint, Debug-APK, Bilder als Artefakt | Pfade, Secret-Namen |
| `/.well-known/assetlinks.json` (Website) | Website bestätigt die App | Paket, Fingerabdruck |
| `einstellungen.html` (Block `#widgetApp`) | Download-Link, nur auf Android sichtbar | Texte, Dateiname |
| `werkzeuge/android-bilder.py` | Icons, Startbild, Bilder fürs Widget aus vorhandenen Bildern (Pillow) | Quellen |

## 3. Schritt für Schritt

1. **Namen festlegen.**
   - Paket, z. B. `app.alae.<app>`. Es bleibt für immer: Updates gehen nur mit
     demselben Paket und demselben Schlüssel.
   - App-Name «‹App› Widget».
2. **Gerüst kopieren.**
   - `android/` ohne `build/`, `.gradle/` und die Jass-Bilder übernehmen.
   - Den Java-Ordner (`app/src/main/java/app/alae/jass`) aufs neue Paket
     umbenennen.
   - `namespace` und `applicationId` anpassen. Wer will, benennt auch die
     Umgebungsvariablen `JASS_KEYSTORE…` um.
3. **`strings.xml`:**
   - `app_name`
   - `start_url` (die Startseite der Web-App)
   - `datei_anbieter` (`<paket>.fileprovider`)
   - in `asset_statements` die Website (`https://<host>`)
4. **Schlüssel erzeugen.** Er gehört nie ins Repo und wird gesichert, etwa im
   Passwortmanager. Geht er verloren, gibt es keine Updates mehr; man muss
   dann deinstallieren und neu installieren.
   ```sh
   keytool -genkeypair -keystore <app>-widget.keystore -alias <app> \
     -keyalg RSA -keysize 2048 -validity 10000 -storetype PKCS12
   keytool -list -v -keystore <app>-widget.keystore -alias <app> | grep SHA256
   ```
   Bei PKCS12 ist das Schlüsselpasswort gleich dem Keystore-Passwort, darum
   nimmt `build.gradle` für beides dieselbe Variable.
5. **`/.well-known/assetlinks.json` auf die Website** mit Paket und
   Fingerabdruck (Vorlage: die von Jass). Sobald sie live ist, prüfen:
   ```sh
   curl -s 'https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://<host>&relation=delegate_permission/common.handle_all_urls'
   ```
   Bis sie live ist (Netlify: Deploy von Hand veröffentlichen), zeigt die App
   eine schmale Adressleiste. Sonst funktioniert alles.
6. **Das Widget bauen** (Abschnitt 4), wenn nötig mit Rechnen (Abschnitt 5).
7. **Website anpassen.**
   - Deep-Link: Das Widget öffnet die Seite mit Parametern, die Seite liest
     sie mit `URLSearchParams`. Bei Jass ist das `index.html?quick=<Karten>&wahl=<Ansage>`,
     ausgewertet in `index.html` bei `link.get('quick')`.
   - Download-Link: nur auf Android zeigen
     (`$('widgetApp').hidden = !/Android/i.test(navigator.userAgent)`).
8. **Tests und CI** (Abschnitt 6).
9. **Release.** Die nötigen Befehle:
   ```sh
   cd android
   JASS_KEYSTORE=/pfad/<app>-widget.keystore JASS_KEYSTORE_PASSWORT=… ./gradlew assembleRelease
   cp app/build/outputs/apk/release/app-release.apk ../downloads/<app>-widget.apk
   ```
   Danach PR und Merge, den Deploy veröffentlichen und die App auf dem
   Telefon über den Link in den Einstellungen installieren.

**Bauumgebung:**

- JDK 17 und Android-SDK mit Plattform 36 und Build-Tools. In einer
  Claude-Cloud-Session das SDK mit den `cmdline-tools` nach `/opt/android-sdk`
  installieren und `sdk.dir` in `android/local.properties` eintragen. Die
  Datei ist ignoriert.
- Ist Maven Central gesperrt, hilft der Google-Spiegel
  `https://maven-central.storage-download.googleapis.com/maven2`. Er geht in
  ein Gradle-Init-Skript unter `~/.gradle/init.d/` für `pluginManagement`,
  `dependencyResolutionManagement` und die Robolectric-Eigenschaften
  `robolectric.dependency.repo.url`/`.id`.
- Einen Emulator braucht es nicht (Abschnitt 6).

## 4. Das Widget selbst

- **Nur, was RemoteViews kann.** Erlaubt sind `FrameLayout`, `LinearLayout`,
  `RelativeLayout`, `GridLayout`, `TextView`, `ImageView`, `Button`,
  `ImageButton`, `ProgressBar` und Verwandte. Nicht erlaubt sind eigene Views
  und `ConstraintLayout`. Statt Layouts auszutauschen, schaltet man Teile mit
  `setViewVisibility` ein und aus (bei Jass `wahl` ↔ `antwort` im selben
  `FrameLayout`). Fett und Farbe im Text gehen über `SpannableStringBuilder`
  (`Computer.Antwort.text`). Langer Text passt sich mit
  `autoSizeTextType="uniform"` an.
- **Zustand pro Widget-ID** in `SharedPreferences`: `hand_<id>`, `wahl_<id>`,
  `computer_<id>`. In `onDeleted` wird er wieder gelöscht. Man kann mehrere
  Widgets gleichzeitig haben.
- **Knöpfe** sind Broadcasts an den eigenen Receiver, mit Aktion, Widget-ID
  und Extra. Zwei Regeln dabei:
  - Jeder `PendingIntent` braucht einen **eigenen requestCode** pro Widget und
    Knopf (`code(id, nr) = id * 16 + nr`). Sonst überschreibt einer den
    anderen, und alle Knöpfe tun dasselbe.
  - Immer `FLAG_IMMUTABLE | FLAG_UPDATE_CURRENT` setzen.
- **App öffnen** mit `ACTION_VIEW` und der Ziel-URL als Data an die
  `StartActivity`. Die `LauncherActivity` der Bibliothek öffnet genau diese
  Adresse. Mit `NEW_TASK | CLEAR_TASK` zeigt auch eine schon offene App
  sofort die neue Seite.
- **Kein Zeit-Update:** `updatePeriodMillis="0"`. Neu gezeichnet wird nur nach
  einem Tipp, das schont den Akku.
- **Grösse:**
  - `targetCellWidth`/`targetCellHeight` geben die Startgrösse an (ab
    Android 12), `minWidth`/`minHeight` gelten für ältere Versionen.
  - In `onAppWidgetOptionsChanged` liest das Widget die neue Grösse
    (`OPTION_APPWIDGET_MIN_WIDTH`, `…_MAX_HEIGHT`) und wählt die kompakte
    Ansicht (`TrumpfWidget.kompakt`).
- **Vorschau in der Widget-Auswahl:** `previewLayout` gilt ab Android 12,
  `previewImage` als PNG für ältere Versionen. Das PNG kommt aus dem Test
  `WidgetTest.bild`.
- **Arbeit im Hintergrund:**
  - Ein Receiver darf nicht lange blockieren. Darum `goAsync()` und ein
    `Executor` mit **einem** Thread, am Ende `finish()`.
  - Offen bleiben darf der Receiver nur begrenzt: als Broadcast im
    Hintergrund (Knöpfe des Widgets) rund eine Minute, im Vordergrund nur
    10 s. Darum hört `widget-rechnung.js` nach 15 s von selbst auf. Für
    längere Arbeit `WorkManager` nehmen.
  - Das Ergebnis wird mit der Hand gespeichert, zu der es gehört. Hat jemand
    inzwischen «Nächstes Blatt» getippt, wird es verworfen
    (`TrumpfWidget.rechne`).
- **Im Voraus rechnen:** Jede neue Hand wird gleich gerechnet. Wenn man
  wählt, steht die Antwort meist schon bereit.

## 5. Rechnen wie die Website (optional)

Nur nötig, wenn das Widget selbst etwas ausrechnen soll. Zeigt es nur Daten
oder öffnet die App, fällt der Abschnitt weg, und ein tieferes `minSdk`
genügt.

- **Bibliothek:** `androidx.javascriptengine:javascriptengine:1.1.1`. Sie
  braucht `minSdk 26` (Android 8) und ein aktuelles Android System WebView.
  `JavaScriptSandbox.isSupported()` prüft das, sonst zeigt das Widget einen
  Hinweis und «Details» öffnet die Website.
- **Die Skripte der Website müssen ohne Browser laufen.**
  - Sie brauchen ein UMD-Muster mit `(typeof self !== 'undefined' ? self : this)`.
  - Sie dürfen kein `window`, `document`, `localStorage` oder `fetch`
    verwenden.
  - `Math.random` und `Date.now` gibt es in der Sandbox.
- **Ein kleines Klebe-Skript** (`src/main/js/widget-rechnung.js`):
  - Es macht eine einzige globale Funktion, die nur Zahlen bekommt und einen
    JSON-String zurückgibt. Die Sandbox gibt nur Strings zurück.
  - Es begrenzt die Rechenzeit selbst.
- **Der Build kopiert** die Website-Dateien und das Klebe-Skript nach
  `assets/widget/`: Task `widgetSkripte` in `app/build.gradle`, über
  `variant.sources.assets.addGeneratedSourceDirectory`. So gibt es keine Kopie
  im Repo, die veralten kann.
- **`Computer.java`:**
  - Ablauf: Sandbox verbinden → Isolate → Skripte der Reihe nach auswerten →
    Funktion aufrufen, jeweils mit Zeitlimit.
  - Es gibt **nur eine Sandbox-Verbindung zur selben Zeit**, darum der
    Executor mit einem Thread.
  - Scheitert das Verbinden, das Future mit `cancel(true)` abbrechen. Sonst
    hängt die Bindung, und die nächste Rechnung scheitert mit «Binding to
    already bound service».
- **R8:** Die Bibliothek braucht keine eigenen Regeln, weil sie keine
  Reflexion verwendet.
- **Website und Widget auseinanderhalten.** Die Einstellungen der Web-App
  liegen in Chrome; das Widget kennt sie nicht. Es rechnet mit
  Standardregeln, und das steht auch so in der Doku.
- **Ändert sich das JavaScript, braucht es eine neue APK.** Die CI läuft
  darum auch bei Änderungen an diesen Dateien (Pfade in `android.yml`). Ein
  Node-Test der Website (`tests/widget-rechnung.test.js`) prüft, dass das
  Klebe-Skript zu den Website-Dateien passt.

## 6. Testen ohne Telefon

- **Robolectric** (`org.robolectric:robolectric`, `sdk=35` in
  `robolectric.properties`) führt Widget und Activity auf der JVM aus:
  `./gradlew testDebugUnitTest`.
- **Bilder des Widgets:** Mit `@GraphicsMode(NATIVE)` zeichnet
  `WidgetTest.bild` die `RemoteViews` mit echter Android-Grafik als PNG nach
  `app/build/widget/`. Die CI legt sie als Artefakt ab. So sieht man jede
  Layout-Änderung, auch langen Text in der kleinsten Grösse, ohne Telefon.
- **Strenge Paketverwaltung** (`StrengerePaketverwaltung.java`):
  - Robolectric merkt sich `setComponentEnabledSetting` für jede Klasse, ein
    Telefon wirft bei einer Klasse, die nicht im Manifest steht.
  - Genau so rutschte der Absturz von Version 1 durch die Tests. Mit dieser
    Shadow-Klasse prüft `StartTest`, dass die App startet, auch vom Widget aus.
- **Kein echtes WebView:** Die Sandbox gibt es in Robolectric nicht.
  `Computer.rechner` ist darum ein Interface:
  - `FesterRechner` liefert feste Antworten für Layout und Logik.
  - `NodeRechner` lässt dieselben Assets mit demselben Aufruf in Node laufen.
    Damit testet `WidgetTest.mitDemEchtenComputer` die echte Rechnung; ohne
    `node` wird der Test übersprungen.
- **`lintRelease`** läuft in der CI mit. Typische Funde sind API-Level-Fehler,
  z. B. `List.of`, das es erst ab Android 11 gibt.

Was nur ein Telefon zeigt: die Sandbox selbst, die Prüfung der Asset Links und
gerätespezifische Eigenheiten (z. B. MIUI).

## 7. Verteilen über die Website

Statt über den Play Store installiert man direkt von der eigenen Website:

- Die APK liegt in `downloads/` im Repo und wird mit der Website ausgeliefert.
  In den Einstellungen der Web-App steht ein Link mit `download`, nur auf
  Android sichtbar.
- Beim ersten Mal fragt Android nach «Installation aus dieser Quelle
  erlauben» für Chrome.
- **Update:** `versionNr` in `build.gradle` erhöhen und mit **demselben
  Schlüssel** signieren. Die neue Version installiert sich dann über die alte,
  das Widget bleibt auf dem Startbildschirm.
- Der Service Worker cacht die APK nicht. Sonst bekäme man nach einem Update
  noch die alte Datei.
- GitHub-Releases als zweiter Weg: Workflow `android.yml` mit
  `workflow_dispatch` und den Secrets `JASS_KEYSTORE_B64` und
  `JASS_KEYSTORE_PASSWORT`.
- Play Store wäre auch möglich, die TWA ist genau dafür gedacht. Das kostet
  aber ein Entwicklerkonto (einmalig 25 US$) und eine Prüfung durch Google.
  Neue private Konten müssen zuerst einen geschlossenen Test mit mehreren
  Testern durchlaufen.

## 8. Stolperfallen

Alle schon einmal passiert:

| Was passierte | Ursache | Lösung |
|---|---|---|
| «Jass wird wiederholt beendet» bei jedem Tipp aufs Widget (Version 1) | `LauncherActivity` schaltet beim Start `ManageDataLauncherActivity` ein; fehlt sie im Manifest, wirft Android «Component class … does not exist» | `ManageDataLauncherActivity` und `FocusActivity` im Manifest deklarieren; Test mit `StrengerePaketverwaltung` |
| Absturz, wenn die Seite 404 liefert, offline ist oder die Asset Links fehlen | Der `QualityEnforcer` der Bibliothek wirft absichtlich | `getCustomTabsCallback()` überschreiben, nur protokollieren (`StartActivity`) |
| «Speicher löschen» der Zusatz-App hätte die Daten der Web-App gelöscht | `android:manageSpaceActivity` leitet auf die Website-Daten in Chrome | Attribut weglassen |
| Beim Deinstallieren bietet Chrome an, die Website-Daten zu löschen | Die TWA nutzt Chromes Daten der Website | Ablehnen, das sind auch die Daten der Web-App (in der Anleitung erwähnen) |
| Zwei Apps mit gleichem Namen auf dem Telefon | `app_name` wie die Web-App | Eigener Name: «‹App› Widget» |
| Adressleiste oben in der App | `assetlinks.json` noch nicht live oder falscher Fingerabdruck | Deploy veröffentlichen, mit der Digital-Asset-Links-API prüfen |
| Alle Knöpfe tun dasselbe | Gleicher requestCode für mehrere `PendingIntent` | Pro Widget und Knopf ein eigener Code |
| Antwort zur falschen Hand | Rechnung fertig, nachdem schon neue Karten da waren | Ergebnis mit der Hand speichern und vergleichen |
| Nächste Rechnung scheitert nach einem Zeitüberschreiten | Sandbox-Verbindung hängt | `cancel(true)` auf das Future; eine Rechnung nach der anderen |
| Lint: `ObsoleteSdkInt` für `mipmap-anydpi-v26` | `minSdk 26` macht `-v26` überflüssig | Trotzdem stehen lassen: ohne `-v26` meldet Lint `IconXmlAndPng` |
| `Files.writeString` kompiliert nicht in den Tests | Tests kompilieren gegen `android.jar` | `Files.write(pfad, bytes)` |
| GitHub-Release liess sich aus der Claude-Session nicht anlegen | Rechte der Session | APK im Repo unter `downloads/` einchecken |

## 9. Und das iPhone?

Das Widget gibt es nur auf Android (ab Android 8). Auf dem iPhone geht dieser
Weg nicht:

- iOS erlaubt Web-Apps vom Home-Bildschirm keine Widgets. Ein Widget braucht
  eine native App mit einer **WidgetKit-Erweiterung** in Swift/SwiftUI. Knöpfe
  im Widget gibt es ab iOS 17 über App Intents.
- Gebaut wird mit **Xcode auf einem Mac**, nicht in einer Linux-Umgebung wie
  der Claude-Cloud-Session.
- Installieren: Mit einer kostenlosen Apple-ID läuft die App auf dem eigenen
  iPhone nur 7 Tage, dann muss man sie neu aufspielen. Dauerhaft geht es nur
  mit dem Apple Developer Program (99 US$ pro Jahr), über TestFlight oder den
  App Store. Eine APK-artige Installation von der eigenen Website gibt es
  nicht; alternative App-Marktplätze gibt es nur in einzelnen Regionen
  (z. B. EU), nicht in der Schweiz.
- Übernehmen liesse sich die Rechnung: JavaScriptCore auf iOS kann dieselben
  Website-Skripte und dasselbe Klebe-Skript ausführen wie die Android-Sandbox.
  Ohne JIT ist es aber langsamer, und Widget-Erweiterungen haben wenig
  Speicher und Zeit. Dort also weniger Durchgänge rechnen.
- «Details» würde auf dem iPhone Safari öffnen, nicht die Web-App vom
  Home-Bildschirm. Die beiden haben getrennte Daten.
