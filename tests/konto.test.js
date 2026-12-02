'use strict';
// Verlauf im Konto: die Kurzfassung einer Partie (verlaufIndex) und die
// Liste der von Hand gelöschten Partien, die jass-konto.js abholt.
const test = require('node:test');
const assert = require('node:assert/strict');

const speicher = new Map();
global.localStorage = { getItem: (k) => (speicher.has(k) ? speicher.get(k) : null), setItem: (k, v) => speicher.set(k, String(v)), removeItem: (k) => speicher.delete(k) };
const J = require('../jass-engine.js');
const V = require('../jass-verlauf.js');

function partie(id, quelle) {
  const spiel = J.neuesSpiel(J.regelnMitStandard(), { seed: 7 });
  const p = V.neu(spiel, [{ name: 'Du', typ: 'mensch' }, { name: 'Anna', typ: 'schwer' }, { name: 'Ben', typ: 'schwer' }, { name: 'Clara', typ: 'schwer' }], quelle ? { quelle, trainer: { art: 'helfer' } } : {});
  p.id = id;
  p.start = 1000;
  p.summe = [97, 60];
  return p;
}

test('Kurzfassung: Teams, Stand, Quelle und Markierungen', () => {
  const p = partie('abc123');
  p.ende = 2000;
  p.runden = [{ nr: 0 }, { nr: 1 }];
  p.notizen = [{ zeit: 5, runde: 1, stich: 3, text: 'Warum?' }, { zeit: 6, runde: 0, text: 'Ansage komisch' }];
  const e = V.indexEintrag(p);
  assert.equal(e.titel, 'Spieler & Ben 97 : 60 Anna & Clara');
  assert.equal(e.quelle, 'spiel');
  assert.equal(e.zeit, 1000);
  assert.equal(e.ende, 2000);
  assert.equal(e.runden, 2);
  assert.equal(e.n, 2);
  assert.deepEqual(JSON.parse(e.notizen), [{ runde: 1, stich: 3, text: 'Warum?', zeit: 5 }, { runde: 0, stich: null, text: 'Ansage komisch', zeit: 6 }]);
  assert.equal(e.groesse, JSON.stringify(p).length);
  // nur erlaubte Felder (database.rules.json, verlaufIndex)
  assert.deepEqual(Object.keys(e).sort(), ['art', 'ende', 'groesse', 'n', 'notizen', 'quelle', 'runden', 'titel', 'zeit']);
  const t = V.indexEintrag(partie('h1', 'trainer'));
  assert.equal(t.quelle, 'trainer');
  assert.equal(t.art, 'helfer');
  assert.equal(t.notizen, '');
  assert.equal(t.n, 0);
});

test('Kurzfassung bleibt in den Grenzen der Datenbank', () => {
  const p = partie('gross');
  p.spieler[0].name = 'x'.repeat(300);
  p.notizen = Array.from({ length: 400 }, (_, i) => ({ zeit: i, runde: 0, stich: 0, text: 'y'.repeat(800) }));
  const e = V.indexEintrag(p);
  assert.ok(e.titel.length <= 200);
  assert.ok(e.notizen.length <= 100000);
  assert.ok(e.n <= 1000 && e.n === JSON.parse(e.notizen).length);
  assert.ok(JSON.parse(e.notizen).every((n) => n.text.length <= 600));
});

test('Von Hand löschen merkt die Partie fürs Konto vor, Platzmangel nicht', () => {
  speicher.clear();
  V.speichere(partie('weg1'));
  V.speichere(partie('bleibt'));
  V.loesche('weg1');
  assert.deepEqual(JSON.parse(localStorage.getItem('jass-konto-loeschen-v1')), ['weg1']);
  V.loesche('weg1');
  assert.deepEqual(JSON.parse(localStorage.getItem('jass-konto-loeschen-v1')), ['weg1'], 'nur einmal');
  assert.equal(V.lade('weg1'), null);
  assert.ok(V.lade('bleibt'));
});
