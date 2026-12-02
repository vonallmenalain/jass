'use strict';
// Bausteine für werkzeuge/partien-auswerten.js – Partien von Menschen gegen
// den Computer auswerten (Export: Admin → Alle Partien → Herunterladen).
//
//   partienAus(daten)          Export (Liste), eine Partie oder { partien } → Liste
//   runden(partien)            die Runden, in denen ein Mensch gespielt hat
//   statistik(werte)           { n, schnitt, sd, se, min, max }
//   zugZeilen(p, r)            Züge der Menschen (mit Auswahl) im Format von
//                              werkzeuge/zug-daten.js → zug-modell.js
//   schaetzungMessen(zeilen)   wie gut die Kartenschätzung des Computers
//                              diese Züge vorhersagt
//   bericht(ergebnis, o)       Markdown
//
// Reine Funktionen; das Rechnen (Nachspielen, Züge, Ansagen) macht das Skript.
if (typeof global.localStorage === 'undefined') {
  global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
}
const J = require('../jass-engine.js');
const B = require('../jass-bot.js');
const O = require('../jass-optimieren.js');

const istPartie = (p) => !!p && p.format === 'jass-partie' && Array.isArray(p.runden) && Array.isArray(p.spieler);

function partienAus(daten) {
  if (Array.isArray(daten)) return daten.filter(istPartie);
  if (istPartie(daten)) return [daten];
  if (daten && Array.isArray(daten.partien)) return daten.partien.filter(istPartie);
  return [];
}

const menschen = (p) => [0, 1, 2, 3].filter((s) => p.spieler[s] && p.spieler[s].typ === 'mensch');

// Eine Runde lässt sich auswerten, wenn sie fertig ist, eine Ansage hat und
// ein Mensch mitgespielt hat (optimierte Läufe selbst zählen nicht).
const auswertbar = (p, r) => !p.optimiertVon && !!r && !!r.abrechnung && (r.zuege || []).length === 36
  && (r.ansagen || []).some((a) => a.wahl !== 'SCHIEBEN') && menschen(p).length > 0;

// Das Team, um das es geht: online der eigene Platz (p.ich), sonst das Team des Menschen.
const teamVon = (p) => (p.ich != null ? p.ich % 2 : menschen(p)[0] % 2);

function runden(partien) {
  const gesehen = new Set();
  const aus = [];
  for (const p of partien) {
    for (const r of p.runden) {
      const schluessel = p.id + '|' + r.nr;
      if (gesehen.has(schluessel) || !auswertbar(p, r)) continue;
      gesehen.add(schluessel);
      const team = teamVon(p);
      aus.push({ p, r, schluessel, team, menschen: menschen(p), gespielt: r.abrechnung.total[team] });
    }
  }
  return aus;
}

function statistik(werte) {
  const n = werte.length;
  if (!n) return { n: 0, schnitt: null, sd: null, se: null, min: null, max: null };
  const schnitt = werte.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(werte.reduce((a, b) => a + (b - schnitt) ** 2, 0) / (n - 1)) : 0;
  return { n, schnitt, sd, se: sd / Math.sqrt(n), min: Math.min(...werte), max: Math.max(...werte) };
}

// Die Runde nachspielen und vor jedem Zug eines Menschen festhalten, was er
// wusste (Format von werkzeuge/zug-daten.js): c Spielart, n Stich, st/ss
// Karten und Sitze im Stich, s Sitz, h Hand, g schon gespielte Karten (mit
// dem laufenden Stich), a wie oft s schon abgeworfen hat, k gespielte Karte.
function zugZeilen(p, r, alle) {
  const spiel = O.vorbereiten(p.regeln, r);
  const ru = spiel.runde;
  const zeilen = [];
  for (const z of r.zuege) {
    if (ru.phase !== 'spiel' || ru.amZug !== z.s) break;   // Aufzeichnung passt nicht
    const s = z.s;
    const mensch = z.stufe === 'mensch' || (z.stufe == null && p.spieler[s] && p.spieler[s].typ === 'mensch');
    const legal = J.erlaubteFuer(spiel, s);
    if (legal.length > 1 && (alle || mensch)) {
      let a = 0;
      const stiche = ru.stiche.map((st, i) => ({ karten: st.karten, sitze: st.sitze, nr: i })).concat([{ karten: ru.stich, sitze: ru.stichSitze, nr: ru.stichNr }]);
      for (const st of stiche) {
        const T = J.trumpfVon(J.effModus(ru.code, st.nr));
        st.karten.forEach((x, i) => { if (i > 0 && st.sitze[i] === s && J.farbeVon(x) !== J.farbeVon(st.karten[0]) && J.farbeVon(x) !== T) a++; });
      }
      const gespielt = [];
      for (const st of ru.stiche) gespielt.push(...st.karten);
      zeilen.push({ c: ru.code, n: ru.stichNr, st: ru.stich.slice(), ss: ru.stichSitze.slice(), s, h: ru.haende[s].slice(), g: gespielt.concat(ru.stich), a, k: z.k, mensch });
    }
    J.spiele(spiel, s, z.k);
  }
  return zeilen;
}

// Treffer und Ø log-Wahrscheinlichkeit der gespielten Karte – mit den
// Gewichten des Computers und mit der Anpassung für Menschen
// (JassBot.menschGewichte), dazu «zufällig unter den erlaubten Karten».
function schaetzungMessen(zeilen) {
  const regeln = J.regelnMitStandard();
  const gewichte = { computer: B.ZUG_GEWICHTE, mensch: B.menschGewichte(B.ZUG_GEWICHTE) };
  const summe = { computer: { ll: 0, treffer: 0 }, mensch: { ll: 0, treffer: 0 }, zufall: 0 };
  let n = 0;
  for (const z of zeilen) {
    const g = new Uint8Array(36);
    for (const k of z.g) g[k] = 1;
    const lage = { code: z.c, stichNr: z.n, stich: z.st, stichSitze: z.ss, sitz: z.s, gespielt: g, abgeworfen: z.a || 0 };
    const legal = J.erlaubteKarten(z.h, z.st, J.effModus(z.c, z.n), regeln);
    const y = legal.indexOf(z.k);
    if (legal.length < 2 || y < 0) continue;
    const X = legal.map((k) => B.zugMerkmale(k, z.h, lage));
    for (const art of ['computer', 'mensch']) {
      const w = gewichte[art];
      const s = X.map((x) => { let t = 0; for (let i = 0; i < x.length; i++) t += w[i] * x[i]; return t; });
      const m = Math.max(...s);
      const lse = m + Math.log(s.reduce((a, v) => a + Math.exp(v - m), 0));
      summe[art].ll += s[y] - lse;
      if (s.indexOf(m) === y) summe[art].treffer++;
    }
    summe.zufall += -Math.log(legal.length);
    n++;
  }
  const q = (x) => (n ? x / n : null);
  return {
    n,
    computer: { treffer: q(summe.computer.treffer), logP: q(summe.computer.ll) },
    mensch: { treffer: q(summe.mensch.treffer), logP: q(summe.mensch.ll) },
    zufall: { logP: q(summe.zufall) },
  };
}

// Wie viele Punkte die gespielte Karte nach der Rechnung des Computers
// weniger bringt als seine (werte: Ø Punkte Vorsprung → eigene Punkte, /2).
function verlust(werte, tippKarte, karte) {
  const beste = (werte || []).find((w) => w.karte === tippKarte);
  const meine = (werte || []).find((w) => w.karte === karte);
  return beste && meine ? Math.round(((beste.wert - meine.wert) / 2) * 10) / 10 : null;
}

const modus = (c) => (c === 'SCHIEBEN' ? 'Schieben' : J.MODI[c] ? J.MODI[c].lang : String(c));
const datum = (ms) => (ms ? new Date(ms).toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '–');
const rund = (x, n = 0) => (x == null ? '–' : (Math.round(x * 10 ** n) / 10 ** n).toFixed(n));
const vz = (x) => (x == null ? '–' : (x > 0 ? '+' : '') + Math.round(x));

// Wo die Stelle in der App zu sehen ist (Admin: fremde Partie nur lesen).
function link(basis, p, r, stich) {
  const b = (basis || '').replace(/\/?$/, '/');
  const konto = p.herkunft && p.herkunft.uid;
  const q = konto
    ? `verlauf.html?konto=${encodeURIComponent(konto)}&p=${encodeURIComponent(p.id)}&runde=${r.nr}${stich != null ? '&stich=' + stich : ''}&von=admin`
    : `verlauf.html?p=${encodeURIComponent(p.id)}`;
  return b + q;
}

// «Alain (mia@beispiel.ch)» – der Name in der Partie, dazu das Konto (Export des Admins).
const spielerName = (x) => {
  const namen = x.menschen.map((s) => x.p.spieler[s].name).join(', ');
  const konto = x.p.herkunft && x.p.herkunft.konto;
  return konto ? `${namen} (${konto})` : namen;
};

// ergebnis: { erstellt, laeufe, rechnen, schwelle, runden: [{ x, stat, diff, zuege?, ansage? }], schaetzung, zeilen }
function bericht(e, o) {
  const opt = o || {};
  const basis = opt.basis || 'https://jass.alae.app/';
  const zeilen = [];
  const besser = e.runden.filter((y) => y.diff != null && y.diff >= e.schwelle).sort((a, b) => b.diff - a.diff);
  const schlechter = e.runden.filter((y) => y.diff != null && y.diff <= -e.schwelle);
  zeilen.push('# Mensch gegen Computer – Auswertung', '');
  zeilen.push(`Stand ${new Date(e.erstellt).toLocaleString('de-CH')} · ${new Set(e.runden.map((y) => y.x.p.id)).size} Partien · ${e.runden.length} Runden mit einem Menschen · je Runde ${e.laeufe} Läufe des Computers (Rechentiefe ${e.rechnen}).`, '');
  zeilen.push(`Verglichen wird die gespielte Runde mit derselben Runde, in der der Computer auf allen vier Plätzen spielt – dieselben Karten, dieselbe Ansage. Ein einzelner Lauf streut stark (etwa ±20 Punkte); «deutlich» heisst hier mindestens ${e.schwelle} Punkte über oder unter dem Schnitt der Läufe.`, '');

  // Übersicht je Spieler
  const nachSpieler = new Map();
  for (const y of e.runden) {
    if (y.diff == null) continue;
    const k = spielerName(y.x);
    if (!nachSpieler.has(k)) nachSpieler.set(k, []);
    nachSpieler.get(k).push(y);
  }
  zeilen.push('## Übersicht', '', '| Spieler | Runden | Ø gespielt | Ø Computer | Ø Unterschied | deutlich besser | deutlich schlechter |', '|---|---:|---:|---:|---:|---:|---:|');
  for (const [k, l] of [...nachSpieler.entries()].sort((a, b) => b[1].length - a[1].length)) {
    const g = statistik(l.map((y) => y.x.gespielt)).schnitt;
    const c = statistik(l.map((y) => y.stat.schnitt)).schnitt;
    zeilen.push(`| ${k} | ${l.length} | ${rund(g)} | ${rund(c)} | ${vz(g - c)} | ${l.filter((y) => y.diff >= e.schwelle).length} | ${l.filter((y) => y.diff <= -e.schwelle).length} |`);
  }
  zeilen.push('');

  // Kartenschätzung
  if (e.schaetzung && e.schaetzung.n) {
    const s = e.schaetzung;
    zeilen.push('## Kartenschätzung an Zügen von Menschen', '');
    zeilen.push(`${s.n} Züge, bei denen es etwas zu wählen gab. Wie gut sagt das Modell des Computers voraus, welche Karte ein Mensch spielt?`, '');
    zeilen.push('| Gewichte | Treffer | Ø log P |', '|---|---:|---:|');
    zeilen.push(`| Computer (gelernt aus Partien Computer gegen Computer) | ${rund(100 * s.computer.treffer, 1)} % | ${rund(s.computer.logP, 3)} |`);
    zeilen.push(`| mit Anpassung für Menschen (menschGewichte) | ${rund(100 * s.mensch.treffer, 1)} % | ${rund(s.mensch.logP, 3)} |`);
    zeilen.push(`| zufällig unter den erlaubten Karten | – | ${rund(s.zufall.logP, 3)} |`, '');
    zeilen.push('Die Züge liegen in `menschen-zuege.jsonl` – im Format von `zug-daten.js`, also direkt für `node werkzeuge/zug-modell.js auswertung/menschen-zuege.jsonl` (siehe werkzeuge/AUSWERTUNG.md).', '');
  }

  zeilen.push(`## Deutlich besser als der Computer (${besser.length})`, '');
  if (!besser.length) zeilen.push('Keine Runde.', '');
  besser.forEach((y, i) => {
    const { p, r } = y.x;
    zeilen.push(`### ${i + 1}. ${spielerName(y.x)} · ${datum(p.start)} · Runde ${r.nr + 1} · ${modus(r.code)} · ${vz(y.diff)}`, '');
    zeilen.push(`Gespielt **${y.x.gespielt}** · Computer Ø **${rund(y.stat.schnitt)}** (${y.stat.n} Läufe, ${y.stat.min}–${y.stat.max}, ± ${rund(y.stat.se, 1)}) · [Runde öffnen](${link(basis, p, r)})`, '');
    if (y.ansage) {
      const a = y.ansage;
      const liste = a.werte.slice().sort((u, v) => v.p - u.p).map((w) => `${modus(w.c)} ${Math.round(w.p)}`).join(' · ');
      zeilen.push(`Ansage von ${p.spieler[a.s].name}: **${modus(a.wahl)}**${a.verlust > 0.5 ? ` – der Computer hätte ${modus(a.beste)} gewählt (rechnet ${Math.round(a.verlust)} Punkte mehr)` : ' – wie der Computer'}. Rechnung: ${liste}.`, '');
    }
    if (y.zuege) {
      const anders = y.zuege.filter((z) => z.tipp !== z.k);
      zeilen.push(`Züge des Menschen: ${y.zuege.length} mit Auswahl, davon ${anders.length} anders als der Computer.`, '');
      for (const z of anders) {
        const v = z.verlust != null ? ` – nach seiner Rechnung ${z.verlust > 0 ? rund(z.verlust, 1) + ' Punkte schlechter' : 'gleich gut'}` : '';
        zeilen.push(`- Stich ${z.stich + 1}, ${p.spieler[z.s].name}: **${J.kurzName(z.k)}** statt ${J.kurzName(z.tipp)}${v}. Computer: «${z.grund || '–'}» · [Stelle öffnen](${link(basis, p, r, z.stich)})`);
      }
      zeilen.push('');
    }
  });
  zeilen.push(`## Deutlich schlechter als der Computer (${schlechter.length})`, '');
  zeilen.push(schlechter.length ? schlechter.sort((a, b) => a.diff - b.diff).map((y) => `- ${spielerName(y.x)} · ${datum(y.x.p.start)} · Runde ${y.x.r.nr + 1} · ${modus(y.x.r.code)}: gespielt ${y.x.gespielt}, Computer Ø ${rund(y.stat.schnitt)} (${vz(y.diff)}) · [öffnen](${link(basis, y.x.p, y.x.r)})`).join('\n') : 'Keine Runde.', '');
  return zeilen.join('\n');
}

module.exports = { partienAus, menschen, auswertbar, teamVon, runden, statistik, zugZeilen, schaetzungMessen, verlust, link, bericht };
