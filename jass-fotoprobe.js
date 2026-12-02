/*
 * jass-fotoprobe.js – was auf einem Foto der Hand wirklich lag.
 * ---------------------------------------------------------------------------
 * Der Trumpf-Helfer erkennt die Karten auf einem Foto (jass-erkennung.js).
 * Danach kann man jede Karte bestätigen, durch die richtige ersetzen oder
 * entfernen. Eine «Probe» hält fest, was erkannt wurde und was am Ende
 * stimmte – im Hintergrund kommt sie mit dem Foto in die Datenbank
 * (jass-konto.js) und hilft später beim Nachtrainieren der Erkennung
 * (Admin → Fotos → Herunterladen, werkzeuge/erkennung/fotos-auspacken.py).
 *
 *   JassFotoProbe.neu(id, erkannt, alle)   erkannt: [{ karte, wert, x, y }]
 *   JassFotoProbe.bestaetige(probe, karte)
 *   JassFotoProbe.alleBestaetigen(probe)   «Alle Karten stimmen» → wie viele neu bestätigt
 *   JassFotoProbe.ersetze(probe, alt, neu)
 *   JassFotoProbe.entferne(probe, karte)
 *   JassFotoProbe.fuegeHinzu(probe, karte)
 *   JassFotoProbe.status(probe)    'korrekt' (nichts geändert) | 'angepasst'
 *   JassFotoProbe.label(probe)     kurz, für die Datenbank (fotoLabels)
 *   JassFotoProbe.kurz(karte)      'E10', 'KB' … wie werkzeuge/erkennung/train.py
 *
 * Reine Funktionen, laufen auch in Node (tests/fotoprobe.test.js).
 */
(function (root) {
  'use strict';

  const runde = (x, n) => Math.round(x * 10 ** n) / 10 ** n;

  // karten: was jetzt in der Hand liegt, je mit seiner Herkunft:
  //   status 'erkannt'     so erkannt, nicht angefasst
  //          'bestaetigt'  erkannt und als richtig bestätigt
  //          'ersetzt'     erkannt war «von», richtig ist «karte»
  //          'neu'         von Hand dazugenommen (nicht erkannt)
  function neu(id, erkannt, alle) {
    const liste = (erkannt || []).map((k) => ({ karte: k.karte, wert: runde(k.wert, 3), x: runde(k.x, 3), y: runde(k.y, 3) }));
    return {
      id, zeit: Date.now(), geaendert: Date.now(),
      erkannt: liste,
      alle: Array.isArray(alle) ? alle.map((w) => runde(w, 3)) : null,
      karten: liste.map((k) => ({ karte: k.karte, von: k.karte, status: 'erkannt' })),
      entfernt: [],
    };
  }

  const finde = (probe, karte) => probe.karten.find((k) => k.karte === karte);

  function bestaetige(probe, karte) {
    const k = finde(probe, karte);
    if (!k) return false;
    if (k.status === 'erkannt') k.status = 'bestaetigt';
    probe.geaendert = Date.now();
    return true;
  }

  // «Alle Karten stimmen»: was noch nicht angefasst ist, gilt als bestätigt;
  // ersetzte und dazugenommene Karten bleiben, wie sie sind.
  function alleBestaetigen(probe) {
    let n = 0;
    for (const k of probe.karten) if (k.status === 'erkannt') { k.status = 'bestaetigt'; n++; }
    probe.geaendert = Date.now();
    return n;
  }

  function ersetze(probe, alt, neueKarte) {
    const k = finde(probe, alt);
    if (!k || alt === neueKarte || finde(probe, neueKarte)) return false;
    k.karte = neueKarte;
    if (k.von == null) k.status = 'neu';
    else k.status = k.von === neueKarte ? 'bestaetigt' : 'ersetzt';
    probe.geaendert = Date.now();
    return true;
  }

  function entferne(probe, karte) {
    const i = probe.karten.findIndex((k) => k.karte === karte);
    if (i < 0) return false;
    const [k] = probe.karten.splice(i, 1);
    if (k.von != null) probe.entfernt.push(k.von);
    probe.geaendert = Date.now();
    return true;
  }

  function fuegeHinzu(probe, karte) {
    if (finde(probe, karte)) return false;
    probe.karten.push({ karte, von: null, status: 'neu' });
    probe.geaendert = Date.now();
    return true;
  }

  const angepasst = (probe) => probe.entfernt.length > 0 || probe.karten.some((k) => k.status === 'ersetzt' || k.status === 'neu');
  const status = (probe) => (angepasst(probe) ? 'angepasst' : 'korrekt');

  // Für die Datenbank: kurz und ohne Doppeltes.
  //   erkannt  [[karte, wert, x, y], …]  wie das Netz sie fand
  //   soll     die Karten, die am Ende in der Hand lagen
  //   ersetzt  [[von, zu], …] · entfernt [von, …] · neu [karte, …]
  //   bestaetigt [karte, …]  ausdrücklich bestätigt
  //   geprueft   jede Karte der Hand bestätigt, ersetzt oder von Hand gewählt
  function label(probe) {
    return {
      v: 1, zeit: probe.zeit, geaendert: probe.geaendert, status: status(probe),
      geprueft: probe.karten.length > 0 && probe.karten.every((k) => k.status !== 'erkannt'),
      erkannt: probe.erkannt.map((k) => [k.karte, k.wert, k.x, k.y]),
      soll: probe.karten.map((k) => k.karte),
      bestaetigt: probe.karten.filter((k) => k.status === 'bestaetigt').map((k) => k.karte),
      ersetzt: probe.karten.filter((k) => k.status === 'ersetzt').map((k) => [k.von, k.karte]),
      entfernt: probe.entfernt.slice(),
      neu: probe.karten.filter((k) => k.status === 'neu').map((k) => k.karte),
      alle: probe.alle,
    };
  }

  // Kartenname wie in werkzeuge/erkennung/train.py: Farbe S H K E, Wert 6…A.
  const FARBEN = ['S', 'H', 'K', 'E'];
  const WERTE = ['6', '7', '8', '9', '10', 'B', 'D', 'K', 'A'];
  const kurz = (karte) => FARBEN[Math.floor(karte / 9)] + WERTE[karte % 9];

  const api = { neu, bestaetige, alleBestaetigen, ersetze, entferne, fuegeHinzu, status, label, kurz };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JassFotoProbe = api;
})(typeof self !== 'undefined' ? self : this);
