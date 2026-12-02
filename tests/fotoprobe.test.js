'use strict';
// Foto im Trumpf-Helfer: was erkannt wurde und was am Ende stimmte.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../jass-fotoprobe.js');

const erkannt = [0, 1, 2, 9, 10, 11, 19, 20, 21].map((karte, i) => ({ karte, wert: i === 8 ? 0.21234 : 0.98765, x: 0.1 * i + 0.05, y: 0.51234 }));

test('nichts angefasst oder nur bestätigt: korrekt', () => {
  const p = P.neu('f1', erkannt, new Array(36).fill(0.5));
  assert.equal(P.status(p), 'korrekt');
  assert.ok(P.bestaetige(p, 21));
  assert.equal(P.status(p), 'korrekt');
  const l = P.label(p);
  assert.deepEqual(l.soll, [0, 1, 2, 9, 10, 11, 19, 20, 21]);
  assert.deepEqual(l.bestaetigt, [21]);
  assert.deepEqual(l.erkannt[8], [21, 0.212, 0.85, 0.512], 'gerundet');
  assert.equal(l.status, 'korrekt');
  assert.ok(JSON.stringify(l).length < 2000, 'klein genug für die Datenbank');
});

test('ersetzen, entfernen, dazunehmen: angepasst', () => {
  const p = P.neu('f2', erkannt, null);
  assert.ok(P.ersetze(p, 21, 22));
  assert.equal(P.ersetze(p, 20, 22), false, 'die Karte liegt schon in der Hand');
  assert.equal(P.status(p), 'angepasst');
  let l = P.label(p);
  assert.deepEqual(l.ersetzt, [[21, 22]]);
  assert.deepEqual(l.soll, [0, 1, 2, 9, 10, 11, 19, 20, 22], 'an derselben Stelle');
  // zurück zur erkannten Karte: dann war sie doch richtig
  assert.ok(P.ersetze(p, 22, 21));
  assert.equal(P.status(p), 'korrekt');
  assert.deepEqual(P.label(p).bestaetigt, [21]);
  // eine Karte weg, eine andere von Hand dazu
  assert.ok(P.entferne(p, 0));
  assert.ok(P.fuegeHinzu(p, 35));
  l = P.label(p);
  assert.deepEqual(l.entfernt, [0]);
  assert.deepEqual(l.neu, [35]);
  assert.equal(l.status, 'angepasst');
  // eine von Hand dazugenommene Karte bleibt «neu», auch ersetzt
  assert.ok(P.ersetze(p, 35, 34));
  assert.deepEqual(P.label(p).neu, [34]);
  assert.deepEqual(P.label(p).ersetzt, []);
});

test('«Alle Karten stimmen»: der Rest bestätigt, Korrekturen bleiben', () => {
  const p = P.neu('f3', erkannt, null);
  assert.equal(P.label(p).geprueft, false);
  P.ersetze(p, 21, 22);
  P.bestaetige(p, 0);
  assert.equal(P.alleBestaetigen(p), 7, 'die übrigen sieben');
  const l = P.label(p);
  assert.equal(l.geprueft, true);
  assert.deepEqual(l.bestaetigt, [0, 1, 2, 9, 10, 11, 19, 20]);
  assert.deepEqual(l.ersetzt, [[21, 22]]);
  assert.equal(l.status, 'angepasst');
  assert.equal(P.alleBestaetigen(p), 0, 'nichts mehr offen');
  // ohne Korrektur: korrekt und geprüft
  const q = P.neu('f4', erkannt, null);
  P.alleBestaetigen(q);
  assert.equal(P.label(q).status, 'korrekt');
  assert.equal(P.label(q).geprueft, true);
  assert.equal(P.label(q).bestaetigt.length, 9);
});

test('Orte von Hand: ersetzte oder dazugenommene Karte im Foto festlegen', () => {
  const p = P.neu('f5', erkannt, null);
  assert.deepEqual(P.ortVon(p, 21), { x: 0.85, y: 0.512, vonHand: false }, 'erkannt: Fundstelle');
  P.ersetze(p, 21, 22);
  assert.deepEqual(P.ortVon(p, 22), { x: 0.85, y: 0.512, vonHand: false }, 'ersetzt: dieselbe Fundstelle');
  assert.ok(P.setzeOrt(p, 22, 0.40123, 0.3));
  assert.deepEqual(P.ortVon(p, 22), { x: 0.401, y: 0.3, vonHand: true });
  P.fuegeHinzu(p, 35);
  assert.equal(P.ortVon(p, 35), null, 'dazugenommen: noch kein Ort');
  assert.equal(P.setzeOrt(p, 35, 1.2, 0.5), false, 'ausserhalb des Fotos');
  P.setzeOrt(p, 35, 0.9, 0.9);
  p.quelle = 'training';
  const l = P.label(p);
  assert.deepEqual(l.orte, [[22, 0.401, 0.3], [35, 0.9, 0.9]]);
  assert.equal(l.quelle, 'training');
  assert.equal(P.label(P.neu('f6', erkannt, null)).orte, undefined, 'ohne Orte kein Feld');
});

test('Kartenname wie beim Training (train.py)', () => {
  assert.equal(P.kurz(0), 'S6');
  assert.equal(P.kurz(13), 'H10');
  assert.equal(P.kurz(23), 'KB');
  assert.equal(P.kurz(35), 'EA');
});
