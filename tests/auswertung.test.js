'use strict';
// Auswertung Mensch gegen Computer (werkzeuge/auswertung.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../werkzeuge/auswertung.js');
const J = require('../jass-engine.js');
const O = require('../jass-optimieren.js');

// Eine Runde, wie sie aufgezeichnet wird: Sitz 0 ist ein Mensch.
function partie(id) {
  const haende = J.verteile(J.zufall(4242));
  const aufzeichnung = { nr: 0, ansager: 0, haende, ansagen: [{ s: 0, wahl: 'T2', stufe: 'mensch' }], zuege: [] };
  const lauf = O.nachspielen({}, aufzeichnung, 'schnell');
  const zuege = lauf.zuege.map((z) => Object.assign({}, z, { stufe: z.s === 0 ? 'mensch' : 'schwer' }));
  return {
    format: 'jass-partie', version: 1, id, start: 1, ende: 2, regeln: {}, rechnen: 'normal',
    spieler: [{ name: 'Mia', typ: 'mensch' }, { name: 'Anna', typ: 'schwer' }, { name: 'Ben', typ: 'schwer' }, { name: 'Clara', typ: 'schwer' }],
    runden: [Object.assign({}, aufzeichnung, { zuege, code: 'T2', abrechnung: lauf.abrechnung })], summe: lauf.punkte,
    herkunft: { uid: 'u1', konto: 'mia@beispiel.ch' },
  };
}

test('Export lesen: Liste, einzelne Partie, doppelte Runden nur einmal', () => {
  const p = partie('p1');
  assert.equal(A.partienAus([p, { format: 'anderes' }]).length, 1);
  assert.equal(A.partienAus(p).length, 1);
  const r = A.runden([p, p]);
  assert.equal(r.length, 1, 'dieselbe Partie zweimal (zwei Konten) zählt einmal');
  assert.equal(r[0].team, 0);
  assert.deepEqual(r[0].menschen, [0]);
  assert.equal(r[0].gespielt, p.runden[0].abrechnung.total[0]);
  // ohne Menschen oder unfertig: nicht auswertbar
  const ohne = JSON.parse(JSON.stringify(p));
  ohne.spieler[0].typ = 'schwer';
  assert.equal(A.runden([ohne]).length, 0);
  const halb = JSON.parse(JSON.stringify(p));
  halb.runden[0].zuege = halb.runden[0].zuege.slice(0, 20);
  assert.equal(A.runden([halb]).length, 0);
  // online: das Team des eigenen Platzes
  const online = JSON.parse(JSON.stringify(p));
  online.ich = 3;
  assert.equal(A.runden([online])[0].team, 1);
});

test('Züge der Menschen im Format von zug-daten.js', () => {
  const p = partie('p2');
  const zeilen = A.zugZeilen(p, p.runden[0]);
  assert.ok(zeilen.length >= 4 && zeilen.length <= 9, 'höchstens neun eigene Züge, nur mit Auswahl');
  for (const z of zeilen) {
    assert.equal(z.s, 0);
    assert.ok(z.h.includes(z.k), 'die gespielte Karte ist in der Hand');
    assert.equal(z.c, 'T2');
    assert.ok(z.g.length === z.n * 4 + z.st.length, 'gespielt = fertige Stiche + laufender Stich');
  }
  assert.ok(A.zugZeilen(p, p.runden[0], true).length > zeilen.length, 'mit allen Sitzen mehr');
  const s = A.schaetzungMessen(zeilen);
  assert.equal(s.n, zeilen.length);
  assert.ok(s.computer.treffer >= 0 && s.computer.treffer <= 1);
  assert.ok(s.computer.logP <= 0 && s.zufall.logP < 0);
});

test('Statistik, Verlust, Links und Bericht', () => {
  const st = A.statistik([80, 100, 90, 110]);
  assert.equal(st.schnitt, 95);
  assert.equal(st.min, 80);
  assert.equal(st.max, 110);
  assert.ok(Math.abs(st.se - st.sd / 2) < 1e-9);
  assert.equal(A.verlust([{ karte: 1, wert: 10 }, { karte: 2, wert: 4 }], 1, 2), 3);
  const p = partie('p3');
  assert.equal(A.link('https://jass.alae.app', p, p.runden[0], 4), 'https://jass.alae.app/verlauf.html?konto=u1&p=p3&runde=0&stich=4&von=admin');
  const x = A.runden([p])[0];
  const md = A.bericht({
    erstellt: 1, laeufe: 8, rechnen: 'normal', schwelle: 15, schaetzung: A.schaetzungMessen(A.zugZeilen(p, p.runden[0])),
    runden: [{ x, stat: A.statistik([x.gespielt - 30, x.gespielt - 20]), diff: 25, zuege: [{ stich: 2, s: 0, k: 5, tipp: 6, grund: 'Weil.', verlust: 2 }], ansage: { s: 0, wahl: 'T2', werte: [{ c: 'T2', p: 90 }, { c: 'OBE', p: 80 }], beste: 'T2', verlust: 0 } }],
  });
  assert.match(md, /## Deutlich besser als der Computer \(1\)/);
  assert.match(md, /Mia \(mia@beispiel\.ch\)/);
  assert.match(md, /Stich 3, Mia: \*\*.+\*\* statt .+ – nach seiner Rechnung 2\.0 Punkte schlechter/);
  assert.match(md, /Ansage von Mia: \*\*Kreuz Trumpf\*\* – wie der Computer/);
});
