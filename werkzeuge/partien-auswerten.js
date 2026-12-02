'use strict';
// Partien von Menschen gegen den Computer auswerten: Wo spielt ein Mensch
// besser als der Computer – und was lässt sich daraus lernen?
//
//   node werkzeuge/partien-auswerten.js <export.json …> [optionen]
//
//   export.json   Admin → Alle Partien → «Herunterladen» (oder eine Partie
//                 aus «Gespielte Partien → Als Datei»)
//   --laeufe 8          so oft spielt der Computer jede Runde nach
//   --rechnen <tiefe>   Rechentiefe des Computers (schnell, normal, gruendlich,
//                       maximal); ohne: so tief wie die Partie gespielt wurde
//   --schwelle 15       ab so vielen Punkten Unterschied gilt «deutlich»
//   --parallel <n>      so viele Rechner nebeneinander (Standard: Kerne − 1)
//   --aus auswertung    Ordner für Bericht und Daten
//   --basis <url>       Adresse der App für die Links (https://jass.alae.app/)
//   --nur-zuege         nur die Züge herausschreiben, nichts nachspielen
//
// Was herauskommt (im Ordner --aus):
//   bericht.md            Übersicht je Spieler, die Runden, in denen ein Mensch
//                         deutlich besser war (mit seinen Zügen, die anders waren
//                         als der Computer, und dem Vergleich der Ansage), und
//                         die Runden, in denen er deutlich schlechter war
//   auswertung.json       alle Zahlen
//   menschen-zuege.jsonl  die Züge der Menschen für werkzeuge/zug-modell.js
//   cache.json            schon gerechnete Runden – ein zweiter Lauf mit einem
//                         neueren Export rechnet nur, was neu ist
//
// Dauer: Ein Nachspielen braucht etwa 20 s (normal) bis 1 min (maximal) auf
// einem Kern; je Runde --laeufe davon, verteilt auf --parallel Rechner.
const { Worker, isMainThread, parentPort } = require('worker_threads');

if (!isMainThread) {
  if (typeof global.localStorage === 'undefined') global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const B = require('../jass-bot.js');
  const O = require('../jass-optimieren.js');
  const V = require('../jass-verlauf.js');
  parentPort.on('message', (a) => {
    try {
      if (a.art === 'lauf') {
        const erg = O.nachspielen(a.regeln, a.runde, a.rechnen);
        parentPort.postMessage({ id: a.id, ergebnis: { punkte: erg.punkte } });
      } else if (a.art === 'zug') {
        const spiel = V.lageVorZug(a.regeln, a.runde, a.stich, a.sitz);
        if (!spiel) throw new Error('Stelle lässt sich nicht aufbauen');
        const t = B.schwerZug(spiel, a.sitz, Object.assign({ menschen: a.menschen }, B.rechentiefe(a.rechnen)));
        parentPort.postMessage({ id: a.id, ergebnis: { karte: t.karte, grund: t.grund || '', werte: (t.werte || []).map((w) => ({ karte: w.karte, wert: w.wert })) } });
      } else if (a.art === 'ansage') {
        const b = B.bewertung(a.hand, a.regeln, { geschoben: a.geschoben });
        while (b.gemacht < a.ziel) b.schritt(5);
        parentPort.postMessage({ id: a.id, ergebnis: b.ergebnis().map((x) => ({ c: x.code, p: Math.round(x.punkte * 10) / 10 })) });
      } else throw new Error('unbekannt: ' + a.art);
    } catch (e) {
      parentPort.postMessage({ id: a.id, fehler: String((e && e.message) || e) });
    }
  });
  return;
}

const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('./auswertung.js');
const B = require('../jass-bot.js');

const args = process.argv.slice(2);
const opt = (name, std) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : std; };
const hat = (name) => args.includes('--' + name);
const MIT_WERT = ['laeufe', 'rechnen', 'schwelle', 'parallel', 'aus', 'basis'];
const dateien = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && MIT_WERT.includes(args[i - 1].slice(2))));
if (!dateien.length) {
  console.error('Aufruf: node werkzeuge/partien-auswerten.js <export.json …> [--laeufe 8] [--rechnen normal] [--schwelle 15] [--parallel 3] [--aus auswertung]');
  process.exit(1);
}
const LAEUFE = Math.max(1, Number(opt('laeufe', 8)));
const RECHNEN = opt('rechnen', null);
const SCHWELLE = Number(opt('schwelle', 15));
const PARALLEL = Math.max(1, Number(opt('parallel', Math.max(1, os.cpus().length - 1))));
const AUS = opt('aus', 'auswertung');
const BASIS = opt('basis', 'https://jass.alae.app/');
fs.mkdirSync(AUS, { recursive: true });

// ---- Partien laden
const partien = [];
for (const d of dateien) partien.push(...A.partienAus(JSON.parse(fs.readFileSync(d, 'utf8'))));
const liste = A.runden(partien);
console.log(`${partien.length} Partien, ${liste.length} Runden mit einem Menschen.`);

// ---- Züge der Menschen (für die Kartenschätzung)
const zeilen = [];
for (const x of liste) {
  try { zeilen.push(...A.zugZeilen(x.p, x.r)); } catch (e) { console.warn(`  ${x.schluessel}: Züge lassen sich nicht nachspielen (${e.message})`); }
}
fs.writeFileSync(path.join(AUS, 'menschen-zuege.jsonl'), zeilen.map((z) => JSON.stringify(z)).join('\n') + (zeilen.length ? '\n' : ''));
const schaetzung = A.schaetzungMessen(zeilen);
console.log(`${zeilen.length} Züge von Menschen → ${path.join(AUS, 'menschen-zuege.jsonl')}`);
if (schaetzung.n) {
  console.log(`Kartenschätzung: Treffer ${(100 * schaetzung.computer.treffer).toFixed(1)} % (Computer-Gewichte), ${(100 * schaetzung.mensch.treffer).toFixed(1)} % (mit Anpassung für Menschen)`);
}
if (hat('nur-zuege')) process.exit(0);

// ---- Rechner
const warteschlange = [];
const offen = new Map();
let naechsteId = 1;
const freie = [];
const rechner = Array.from({ length: PARALLEL }, () => {
  const w = new Worker(__filename);
  w.on('message', (m) => {
    const f = offen.get(m.id);
    offen.delete(m.id);
    freie.push(w);
    if (m.fehler) f.nein(new Error(m.fehler)); else f.ja(m.ergebnis);
    weiter();
  });
  w.on('error', (e) => { console.error('Rechner:', e); process.exit(1); });
  freie.push(w);
  return w;
});
function weiter() {
  while (freie.length && warteschlange.length) {
    const w = freie.pop();
    const a = warteschlange.shift();
    offen.set(a.auftrag.id, a);
    w.postMessage(a.auftrag);
  }
}
function rechne(auftrag) {
  return new Promise((ja, nein) => {
    auftrag.id = naechsteId++;
    warteschlange.push({ auftrag, ja, nein });
    weiter();
  });
}

// ---- Cache: schon gerechnete Läufe, Züge und Ansagen je Runde und Rechentiefe
const CACHE = path.join(AUS, 'cache.json');
const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
const merkeCache = () => fs.writeFileSync(CACHE, JSON.stringify(cache));

const tiefeVon = (p) => RECHNEN || (p.rechnen && B.RECHENTIEFE[p.rechnen] ? p.rechnen : 'maximal');
const tiefen = new Set(liste.map((x) => tiefeVon(x.p)));

async function werteRundeAus(x, i) {
  const rechnen = tiefeVon(x.p);
  const c = cache[x.schluessel + '|' + rechnen] || (cache[x.schluessel + '|' + rechnen] = { laeufe: [] });
  const fehlen = LAEUFE - c.laeufe.length;
  if (fehlen > 0) {
    const neu = await Promise.all(Array.from({ length: fehlen }, () => rechne({ art: 'lauf', regeln: x.p.regeln, runde: x.r, rechnen })));
    c.laeufe.push(...neu.map((e) => e.punkte[x.team]));
    merkeCache();
  }
  const stat = A.statistik(c.laeufe.slice(0, Math.max(LAEUFE, c.laeufe.length)));
  const diff = x.gespielt - stat.schnitt;
  const y = { x, stat, diff, rechnen };
  // Deutlich besser: die Züge des Menschen und seine Ansage genauer anschauen.
  if (diff >= SCHWELLE) {
    if (!c.zuege) {
      const eigene = x.r.zuege.filter((z) => z.stufe === 'mensch');
      const legalBei = A.zugZeilen(x.p, x.r).map((z) => z.n + '|' + z.s);
      const mitWahl = eigene.filter((z) => legalBei.includes(z.stich + '|' + z.s));
      c.zuege = await Promise.all(mitWahl.map((z) => rechne({ art: 'zug', regeln: x.p.regeln, runde: x.r, stich: z.stich, sitz: z.s, menschen: x.menschen, rechnen })
        .then((t) => ({ stich: z.stich, s: z.s, k: z.k, tipp: t.karte, grund: t.grund, verlust: A.verlust(t.werte, t.karte, z.k) }))
        .catch(() => null)));
      c.zuege = c.zuege.filter(Boolean);
      merkeCache();
    }
    y.zuege = c.zuege;
    const wahl = x.r.ansagen.find((a) => x.menschen.includes(a.s));
    if (wahl && c.ansage === undefined) {
      const geschoben = x.r.ansagen.indexOf(wahl) > 0;   // nach dem Schieben des Partners
      const ziel = Math.max(200, B.rechentiefe(rechnen).ansage * 4);
      try {
        const werte = await rechne({ art: 'ansage', hand: x.r.haende[wahl.s], regeln: x.p.regeln, geschoben, ziel });
        const beste = werte.reduce((a, b) => (b.p > a.p ? b : a));
        const meine = werte.find((w) => w.c === wahl.wahl);
        c.ansage = { s: wahl.s, wahl: wahl.wahl, werte, beste: beste.c, verlust: meine ? Math.round((beste.p - meine.p) * 10) / 10 : null };
      } catch (e) { c.ansage = null; }
      merkeCache();
    }
    y.ansage = c.ansage || null;
  }
  const name = x.menschen.map((s) => x.p.spieler[s].name).join(', ');
  console.log(`[${i + 1}/${liste.length}] ${name} · Runde ${x.r.nr + 1}: gespielt ${x.gespielt}, Computer Ø ${Math.round(stat.schnitt)} (${stat.min}–${stat.max}) → ${diff >= 0 ? '+' : ''}${Math.round(diff)}${diff >= SCHWELLE ? '  ★ deutlich besser' : diff <= -SCHWELLE ? '  ▼ deutlich schlechter' : ''}`);
  return y;
}

(async () => {
  console.log(`Je Runde ${LAEUFE} Läufe, Rechentiefe ${[...tiefen].join(', ')}, ${PARALLEL} Rechner nebeneinander.`);
  const t0 = Date.now();
  const ergebnisse = [];
  // Runde für Runde – die Läufe einer Runde laufen nebeneinander.
  for (let i = 0; i < liste.length; i++) ergebnisse.push(await werteRundeAus(liste[i], i));
  rechner.forEach((w) => w.terminate());
  const e = { erstellt: Date.now(), laeufe: LAEUFE, rechnen: [...tiefen].join(', '), schwelle: SCHWELLE, runden: ergebnisse, schaetzung };
  fs.writeFileSync(path.join(AUS, 'bericht.md'), A.bericht(e, { basis: BASIS }));
  fs.writeFileSync(path.join(AUS, 'auswertung.json'), JSON.stringify({
    erstellt: e.erstellt, laeufe: LAEUFE, rechnen: e.rechnen, schwelle: SCHWELLE, schaetzung,
    runden: ergebnisse.map((y) => ({
      partie: y.x.p.id, konto: y.x.p.herkunft || null, start: y.x.p.start, runde: y.x.r.nr, code: y.x.r.code,
      menschen: y.x.menschen.map((s) => ({ sitz: s, name: y.x.p.spieler[s].name })), team: y.x.team,
      gespielt: y.x.gespielt, computer: y.stat, unterschied: Math.round(y.diff * 10) / 10, rechnen: y.rechnen,
      zuege: y.zuege || null, ansage: y.ansage || null,
      link: A.link(BASIS, y.x.p, y.x.r),
    })),
  }, null, 1));
  const besser = ergebnisse.filter((y) => y.diff >= SCHWELLE).length;
  console.log(`Fertig nach ${Math.round((Date.now() - t0) / 1000)} s: ${besser} von ${ergebnisse.length} Runden deutlich besser als der Computer → ${path.join(AUS, 'bericht.md')}`);
})().catch((e) => { console.error(e); process.exit(1); });
