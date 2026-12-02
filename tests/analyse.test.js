'use strict';
// «Meinen Zug analysieren» im Verlauf: die Lage vor einem eigenen Zug
// wieder aufbauen und darauf den Tipp rechnen.
const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../jass-engine.js');
const B = require('../jass-bot.js');
const V = require('../jass-verlauf.js');

// Aus einer Partie (pmx4t6w094jov, Runde 3): Ben sagt Schaufel an, Ben spielt aus.
const regeln = J.regelnMitStandard({ weisen: false, stoeck: false, matchBonus: false, multiplikatoren: false, ersterAnsager: 'sitz0' });
const runde = {
  nr: 2, ansager: 2,
  haende: [[12, 11, 20, 22, 10, 30, 35, 28, 19], [8, 0, 24, 2, 9, 23, 26, 27, 17], [13, 7, 3, 25, 32, 29, 5, 18, 33], [21, 4, 34, 14, 16, 6, 1, 31, 15]],
  ansagen: [{ s: 2, wahl: 'T0', stufe: 'schwer' }],
  zuege: [[2, 13], [3, 16], [0, 11], [1, 17], [1, 26], [2, 18], [3, 21], [0, 19], [1, 9], [2, 29], [3, 15], [0, 12]]
    .map(([s, k], i) => ({ s, k, stich: Math.floor(i / 4), stufe: s === 0 ? 'mensch' : 'schwer' })),
};

test('Lage vor einem Zug: dieselben Karten, der Stich bis dahin, ich am Zug', () => {
  // Stich 2: Anna Kreuz Ass, Ben Kreuz 6, Clara Kreuz 9 – dann ich
  const s = V.lageVorZug(regeln, runde, 1, 0);
  assert.ok(s);
  assert.equal(s.runde.code, 'T0');
  assert.equal(s.runde.amZug, 0);
  assert.equal(s.runde.stichNr, 1);
  assert.deepEqual(s.runde.stich, [26, 18, 21]);
  assert.equal(s.runde.haende[0].length, 8);
  assert.ok(!s.runde.haende[0].includes(11), 'Herz 8 ist schon gespielt');
  assert.ok(s.runde.haende[0].includes(19), 'Kreuz 7 noch in der Hand');
  // Ganz am Anfang: Ben spielt aus
  const a = V.lageVorZug(regeln, runde, 0, 2);
  assert.equal(a.runde.amZug, 2);
  assert.deepEqual(a.runde.stich, []);
  // Einen Zug, den es nicht gibt, kann man nicht aufbauen
  assert.equal(V.lageVorZug(regeln, runde, 5, 0), null);
  assert.equal(V.lageVorZug(regeln, { haende: runde.haende }, 0, 2), null);
});

test('Auf der Lage rechnet der Tipp eine erlaubte Karte mit Begründung', () => {
  const s = V.lageVorZug(regeln, runde, 2, 0);   // Stich 3: Anna Herz 6, Ben Ecke 8, Clara Herz Dame – ich
  const legal = J.erlaubteFuer(s, 0);
  assert.ok(legal.length > 1);
  const t = B.schwerZug(s, 0, Object.assign({ rng: J.zufall(5), menschen: [0] }, B.rechentiefe('schnell')));
  assert.ok(legal.includes(t.karte));
  assert.ok(t.grund && t.grund.length > 10);
  assert.ok(t.werte.some((w) => w.karte === 12), 'die gespielte Herz 9 ist mitgerechnet');
});
