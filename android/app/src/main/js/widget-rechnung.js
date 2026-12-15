/*
 * widget-rechnung.js – Was der Computer im Android-Widget «Was trumpfst du?»
 * ansagt. Läuft in der App ohne Browserfenster (androidx.javascriptengine,
 * Computer.java), nach jass-engine.js und jass-bot.js – denselben Dateien wie
 * auf der Website; der Build legt alle drei unter assets/widget/ ab.
 *
 * Dieselbe Rechnung wie Quick Trumpf auf der Startseite (index.html, rechne()
 * und zeigeErgebnis()): Standardregeln, ohne Schieben, Rechentiefe «maximal»
 * (die Voreinstellung unter ⚙), dazu die Faustregel zur besten Ansage. Die
 * Einstellungen der Web-App kennt das Widget nicht – die liegen in Chrome.
 *
 * widgetRechnung([9 Karten]) → JSON { liste: [{ c, p, name }], grund, n }:
 * alle Ansagen, die beste zuerst, p = Punkte im Schnitt, n = durchgespielt.
 * Getestet in tests/widget-rechnung.test.js.
 */
(function (root) {
  'use strict';

  function widgetRechnung(hand, optionen) {
    const J = root.JassEngine, B = root.JassBot;
    const o = optionen || {};
    const regeln = J.regelnMitStandard({});
    const b = B.bewertung(hand, regeln, { ohneSchieben: true });
    const ziel = o.ziel || Math.max(200, B.rechentiefe('maximal').ansage * 4);
    // ein langsames Telefon rechnet lieber etwas weniger als gar nicht fertig
    const bis = Date.now() + (o.zeitMs || 15000);
    while (b.gemacht < ziel && Date.now() < bis) b.schritt(5);
    const liste = b.ergebnis();
    return JSON.stringify({
      liste: liste.map((x) => ({ c: x.code, p: Math.round(x.punkte * 10) / 10, name: J.MODI[x.code].lang })),
      grund: B.faustregel(hand, liste[0].code),
      n: b.gemacht,
    });
  }

  root.widgetRechnung = widgetRechnung;
})(typeof self !== 'undefined' ? self : this);
