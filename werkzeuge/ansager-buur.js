'use strict';
// Soll, wer selbst Trumpf angesagt hat, im ersten Stich den Buur anspielen?
//
//   node werkzeuge/ansager-buur.js <anzahl> [start] [tiefe=schnell] [--json]
//
// Nimmt Verteilungen, in denen Vorhand selbst eine Farbe als Trumpf ansagt
// (Ansage wie in der App, ohne Schieben) und den Buur hat. Jede Verteilung
// wird zweimal gespielt, alle vier Plätze Schwer, gleicher Zufall:
//   frei      der erste Ausspiel, wie Schwer ihn ohne die Regel wählt
//             (ansagerBuur: false)
//   buur      der erste Ausspiel ist der Buur
// Verglichen werden nur Verteilungen, in denen Schwer frei keinen Trumpf
// anspielt. Ausgabe: Ø Punkte des ansagenden Teams, Unterschied ± Fehler,
// aufgeteilt nach Anzahl Trümpfe und ob der Nell dabei ist.
// Mehrere Prozesse mit verschiedenem [start] laufen lassen und zusammenzählen
// (--json gibt die Einzelwerte aus).
//
// Anlass: Partie pmx4t6w094jov, Runde 3 – Ben sagt Schaufel an (Buur, Nell,
// König, kein Seiten-Ass) und spielt die blanke Herz 10 an. Dort: Die
// Rechnung sah Herz 10 rund 9 Punkte vorne; zu Ende gespielt (200 Welten,
// werkzeuge/stelle-nachrechnen.js) Buur +0,7 ± 1,4 – gleich gut. Auf der
// echten Verteilung (Partner ohne Trumpf, 6 Trümpfe bei den Gegnern) war
// Herz 10 klar besser (Ø 98 gegen 68).
//
// Ergebnis (1.12.2026, Tiefe schnell, 4 × 150, Start 0–60000): 600 Ansagen
// mit Buur, Schwer spielt in 351 schon Trumpf an. In den übrigen 249:
//   alle                        +1,6 ± 1,3  (108,8 → 110,5)
//   3 Trümpfe        (124)      +0,7 ± 2,0
//   4 Trümpfe        (105)      +2,8 ± 1,8
//   mit Seiten-Ass   (124)      +2,8 ± 1,8
//   ohne Seiten-Ass  (125)      +0,5 ± 1,9
//   3 Trümpfe, kein Seiten-Ass  (50)  −1,9 ± 3,4
// Neutral bis leicht besser – als Konvention übernommen (jass-bot.js,
// ANSAGER_BUUR).
const J = require('../jass-engine.js');
const B = require('../jass-bot.js');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const JSON_AUS = process.argv.includes('--json');
const [nStr = '50', startStr = '0', tiefe = 'schnell'] = args;
const N = Number(nStr), START = Number(startStr);
const T_CODES = ['T0', 'T1', 'T2', 'T3'];
const regeln = J.regelnMitStandard({ weisen: false, stoeck: false, matchBonus: false, multiplikatoren: false });

function spieleZuEnde(spiel, seed, erster) {
  const r = spiel.runde;
  const rng = J.zufall(seed);
  let nr = 0;
  while (r.phase === 'spiel') {
    const s = r.amZug;
    const k = nr === 0 ? erster : B.schwerZug(spiel, s, Object.assign({ rng }, B.rechentiefe(tiefe))).karte;
    J.spiele(spiel, s, k);
    nr++;
  }
  return r.abrechnung.total;
}

const faelle = [];
let verteilungen = 0, passend = 0, freiTrumpf = 0;
for (let i = START; passend < N && i < START + N * 60; i++) {
  verteilungen++;
  const neu = () => J.neuesSpiel(regeln, { seed: 900000 + i, ersterAnsager: 0 });
  const spiel = neu();
  const a0 = B.waehleAnsage(spiel, 0, 'schwer', { rng: J.zufall(i) });
  if (!T_CODES.includes(a0.code)) continue;
  const T = J.MODI[a0.code].trumpf;
  const hand = spiel.runde.haende[0];
  const buur = J.karte(T, J.WB);
  if (!hand.includes(buur)) continue;
  passend++;
  const A = neu(); J.ansagen(A, a0.code);
  const ersteFrei = B.schwerZug(A, 0, Object.assign({ rng: J.zufall(i * 3 + 1), ansagerBuur: false }, B.rechentiefe(tiefe))).karte;
  if (J.farbeVon(ersteFrei) === T) { freiTrumpf++; continue; }
  const pFrei = spieleZuEnde(A, i * 3 + 2, ersteFrei)[0];
  const Bs = neu(); J.ansagen(Bs, a0.code);
  const pBuur = spieleZuEnde(Bs, i * 3 + 2, buur)[0];
  const trumpf = hand.filter((k) => J.farbeVon(k) === T).length;
  const nell = hand.includes(J.karte(T, J.W9));
  const asse = hand.filter((k) => J.farbeVon(k) !== T && J.wertVon(k) === J.WA).length;
  faelle.push({ i, trumpf, nell, asse, frei: pFrei, buur: pBuur, d: pBuur - pFrei });
}

function zeile(name, l) {
  if (!l.length) return `${name.padEnd(22)} –`;
  const m = l.reduce((a, b) => a + b.d, 0) / l.length;
  const sd = Math.sqrt(l.reduce((a, b) => a + (b.d - m) ** 2, 0) / Math.max(1, l.length - 1));
  const f = l.reduce((a, b) => a + b.frei, 0) / l.length;
  return `${name.padEnd(22)} n=${String(l.length).padStart(4)}  frei ${f.toFixed(1)}  buur ${(f + m).toFixed(1)}  Unterschied ${m >= 0 ? '+' : ''}${m.toFixed(1)} ± ${(sd / Math.sqrt(l.length)).toFixed(1)}`;
}

if (JSON_AUS) {
  console.log(JSON.stringify({ start: START, tiefe, verteilungen, passend, freiTrumpf, faelle }));
} else {
  console.log(`Verteilungen ${verteilungen}, Ansage mit Buur ${passend}, Schwer spielt schon Trumpf an ${freiTrumpf}`);
  console.log(zeile('alle', faelle));
  for (const n of [2, 3, 4, 5]) console.log(zeile(n < 5 ? `${n} Trümpfe` : '5+ Trümpfe', faelle.filter((x) => (n < 5 ? x.trumpf === n : x.trumpf >= 5))));
  console.log(zeile('mit Nell', faelle.filter((x) => x.nell)));
  console.log(zeile('mit Nell, 3 Trümpfe', faelle.filter((x) => x.nell && x.trumpf === 3)));
  console.log(zeile('ohne Seiten-Ass', faelle.filter((x) => !x.asse)));
}
