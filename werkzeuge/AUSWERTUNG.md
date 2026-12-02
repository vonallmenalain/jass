# Partien von Menschen auswerten

Jede Partie gegen den Computer wird gespeichert und – auch ohne Konto,
anonym – in die Datenbank geladen (`verlaufDaten/<uid>/<id>`, siehe
FIREBASE.md): alle vier Hände zu Beginn, die Ansage, jeder Zug. Damit lässt
sich zweierlei lernen:

1. **Wo spielt ein Mensch besser als der Computer?** Dieselbe Runde – dieselben
   Karten, dieselbe Ansage – spielt der Computer mehrmals auf allen vier
   Plätzen nach. Liegt der Mensch deutlich über dem Schnitt, zeigt die
   Auswertung seine Züge, die anders waren als die des Computers im selben
   Moment, und vergleicht seine Ansage mit der Rechnung des Computers.
2. **Die Kartenschätzung des Computers.** Der Computer schätzt die Karten der
   anderen mit einem kleinen gelernten Modell (`jass-bot.js`, ZUG_GEWICHTE),
   bisher nur aus Partien Computer gegen Computer gelernt. Wie stark Züge von
   Menschen zählen (MENSCH_GEWICHT, KONVENTION_MENSCH) ist geschätzt – jetzt
   gibt es Züge von Menschen mit bekannten Karten, um es zu messen und
   nachzutrainieren.

## So geht's

1. **Admin → Alle Partien** (Quelle z. B. «Gegen Computer») → «⬇︎ … Partien
   herunterladen». Die Datei (`jass-partien-….json`) enthält die Partien und,
   aus welchem Konto sie kommen. **Nicht ins Repo legen** – `.gitignore`
   schliesst `jass-partien-*.json` und `auswertung/` aus.
2. Auswerten:

   ```
   node werkzeuge/partien-auswerten.js jass-partien-spiel-….json
   node werkzeuge/partien-auswerten.js jass-partien-….json --rechnen normal --laeufe 8   # schneller
   ```

   | Option | Standard | |
   |---|---|---|
   | `--laeufe` | 8 | so oft spielt der Computer jede Runde nach |
   | `--rechnen` | wie gespielt | Rechentiefe des Computers (`normal` ist etwa 3× schneller als `maximal`) |
   | `--schwelle` | 15 | ab so vielen Punkten Unterschied gilt «deutlich» (ein Lauf streut etwa ±20, der Schnitt aus 8 etwa ±7) |
   | `--parallel` | Kerne − 1 | so viele Rechner nebeneinander |
   | `--aus` | `auswertung` | Ordner für die Ergebnisse |
   | `--nur-zuege` | | nur die Züge für die Kartenschätzung, nichts nachspielen |

   Dauer: ein Nachspielen etwa 20 s (normal) bis 1 min (maximal) auf einem
   Kern. Bei 8 Läufen und 4 Kernen also etwa 1–2 min je Runde – eine
   Partie mit 8 Runden ist in einer Viertelstunde durch, viele Partien über
   Nacht. Schon gerechnete Runden liegen in `auswertung/cache.json`: Ein
   neuerer Export rechnet nur noch das Neue.
3. Ergebnisse in `auswertung/`:
   - `bericht.md` – Übersicht je Spieler; die Runden, in denen ein Mensch
     deutlich besser war, mit Ansage und Zügen und Links zur Stelle in der
     App (als Admin öffnen); die Runden, in denen er deutlich schlechter war.
   - `auswertung.json` – alle Zahlen.
   - `menschen-zuege.jsonl` – die Züge der Menschen im Format von
     `zug-daten.js`.

## Kartenschätzung nachtrainieren

Der Bericht zeigt, wie gut das Modell die Züge der Menschen trifft – mit den
Gewichten des Computers und mit der Anpassung für Menschen. Daraus lässt
sich ablesen, ob `MENSCH_GEWICHT` und `KONVENTION_MENSCH` in `jass-bot.js`
stimmen.

Ein eigenes Modell für Menschen braucht viele Züge – mit einigen hundert
Zügen lernt es vor allem Zufall (48 Gewichte). Ab einigen tausend Zügen:

```
node werkzeuge/zug-modell.js auswertung/menschen-zuege.jsonl --aus werkzeuge/zug-modell-menschen.json
```

und die Treffer auf den zurückgehaltenen Zügen mit denen der
Computer-Gewichte vergleichen, bevor etwas in `jass-bot.js` übernommen wird.
