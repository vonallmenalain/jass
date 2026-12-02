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

test('Helfer-Hände: eigene Liste im Konto, mit denselben Regeln wie der Trainer', () => {
  const fs = require('node:fs');
  const pfad = require('node:path');
  const lies = (d) => fs.readFileSync(pfad.join(__dirname, '..', d), 'utf8');
  const regeln = JSON.parse(lies('database.rules.json')).rules;
  assert.deepEqual(regeln.helfer, regeln.trainer);
  // dieselben Schlüssel in der Seite und im Abgleich
  const konto = lies('jass-konto.js');
  const helfer = lies('trumpf-helfer.html');
  assert.match(konto, /pfad: 'helfer', key: 'jass-helfer-historie-v1', leeren: 'jass-konto-helfer-leeren-v1'/);
  assert.match(helfer, /const KEY_HISTORIE = 'jass-helfer-historie-v1'/);
  assert.match(helfer, /'jass-konto-helfer-leeren-v1'/);
  assert.match(konto, /'jass-helfer-gespeichert'/);
  assert.match(helfer, /'jass-helfer-gespeichert'/);
  // eine volle Hand passt locker in die Grenze von 20000 Zeichen
  const eintrag = {
    id: 'mabc123xyz', zeit: Date.now(), hand: [0, 1, 2, 3, 4, 5, 6, 7, 8], lage: 'geschoben', schieben: true, quelle: 'foto',
    werte: ['T0', 'T1', 'T2', 'T3', 'OBE', 'UNE', 'SLO', 'SLU', 'MIS', 'SCHIEBEN'].map((c) => ({ c, p: 123.4 })), n: 1000,
    ausgespielt: { punkte: 157, code: 'T0', geschoben: true, vorhand: 0, partieId: 'p'.repeat(40), lage: 'geschoben' },
  };
  assert.ok(JSON.stringify(eintrag).length < 2000);
});
