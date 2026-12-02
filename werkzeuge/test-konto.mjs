// Konto und Verlauf gegen die Emulatoren (Auth + Realtime Database):
//
//   cd werkzeuge && npm run test:konto
//
// Gerät A spielt anonym (eine Partie mit Markierung), erstellt dann ein
// Konto mit E-Mail und Passwort – der Verlauf bleibt im selben Konto.
// Gerät B spielt anonym, meldet sich mit demselben Konto an: Seine Partie
// kommt ins Konto, und die von A erscheint im Verlauf («Im Konto»).
// Der Admin sieht alle Partien und Markierungen, auch die eines anonymen
// Geräts C; C selbst kommt nicht in den Admin-Bereich. Nach dem Abmelden
// lädt B nichts nochmals hoch. Bilder: werkzeuge/bilder-konto/.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.resolve(HIER, '..');
const BILDER = path.join(HIER, 'bilder-konto');
fs.mkdirSync(BILDER, { recursive: true });
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };

const [dbHost, dbPort] = (process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000').split(':');
const NS = 'jassen-bc258-default-rtdb';
const regeln = fs.readFileSync(path.join(WURZEL, 'database.rules.json'), 'utf8');
const r = await fetch(`http://${dbHost}:${dbPort}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: regeln });
if (!r.ok) throw new Error('Regeln nicht geladen: ' + r.status + ' ' + await r.text());
const lies = async (p) => (await fetch(`http://${dbHost}:${dbPort}/${p}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json();
const setze = async (p, wert) => {
  const a = await fetch(`http://${dbHost}:${dbPort}/${p}.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(wert) });
  if (!a.ok) throw new Error('setzen ging nicht: ' + a.status);
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const datei = path.join(WURZEL, p);
  if (!datei.startsWith(WURZEL) || !fs.existsSync(datei) || fs.statSync(datei).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPEN[path.extname(datei)] || 'application/octet-stream' });
  fs.createReadStream(datei).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const BASIS = `http://127.0.0.1:${server.address().port}/`;

// Eine kleine Partie: eine Runde, ein Stich, eine Markierung.
function partie(id, notiz) {
  const haende = [[12, 11, 20, 22, 10, 30, 35, 28, 19], [8, 0, 24, 2, 9, 23, 26, 27, 17], [13, 7, 3, 25, 32, 29, 5, 18, 33], [21, 4, 34, 14, 16, 6, 1, 31, 15]];
  return {
    format: 'jass-partie', version: 1, id, start: Date.now() - 60000, ende: Date.now(),
    regeln: { ersterAnsager: 'sitz0', weisen: false, stoeck: false }, rechnen: 'schnell', welten: 120,
    spieler: [{ name: 'Spieler', typ: 'mensch' }, { name: 'Anna', typ: 'schwer' }, { name: 'Ben', typ: 'schwer' }, { name: 'Clara', typ: 'schwer' }],
    runden: [{ nr: 0, ansager: 2, haende, code: 'T0', ansagen: [{ s: 2, wahl: 'T0', stufe: 'schwer' }],
      zuege: [{ s: 2, k: 13, stich: 0, stufe: 'schwer' }, { s: 3, k: 16, stich: 0, stufe: 'schwer' }, { s: 0, k: 11, stich: 0, stufe: 'mensch' }, { s: 1, k: 17, stich: 0, stufe: 'schwer' }] }],
    summe: [0, 25], notizen: notiz ? [{ zeit: Date.now(), runde: 0, stich: 0, text: notiz }] : [],
  };
}

const browser = await chromium.launch();
const fehler = [];
async function geraet(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const seite = await ctx.newPage();
  seite.on('pageerror', (e) => fehler.push(name + ': ' + e.message));
  seite.on('console', (m) => { if (m.type() === 'error' && !/serviceworker|favicon|permission_denied/i.test(m.text())) fehler.push(name + ' (console): ' + m.text()); });
  return seite;
}
const uidVon = (s) => s.waitForFunction(() => window.JassKonto && window.JassKonto.zustand().uid, null, { timeout: 30000 }).then((h) => h.jsonValue());
const angemeldetAls = (s, uid) => s.waitForFunction((u) => window.JassKonto && !window.JassKonto.zustand().anonym && (!u || window.JassKonto.zustand().uid === u), uid, { timeout: 30000 });
async function warteBis(pruefe, was) {
  for (let i = 0; i < 60; i++) { if (await pruefe()) return; await new Promise((ok) => setTimeout(ok, 500)); }
  throw new Error('Zeit um: ' + was);
}

// --- Gerät A: anonym spielen, dann Konto erstellen
const a = await geraet('A');
await a.goto(BASIS + 'index.html?emulator=1');
const uidA = await uidVon(a);
await a.evaluate((p) => { window.JassVerlauf.speichere(p); return window.JassKonto.abgleichen(); }, partie('pA1', 'Warum Herz 10?'));
const idxA = await lies(`verlaufIndex/${uidA}/pA1`);
assert.equal(idxA.n, 1, 'Markierung in der Kurzfassung');
assert.match(idxA.titel, /Spieler & Ben 0 : 25 Anna & Clara/);
assert.equal(typeof await lies(`verlaufDaten/${uidA}/pA1`), 'string');
assert.equal((await lies(`konten/${uidA}`)).anonym, true);
console.log('A anonym, Partie im Konto:', uidA.slice(0, 6));
await a.click('#kontoKnopf');
await a.waitForSelector('#kontoListe:not([hidden])');
await a.screenshot({ path: path.join(BILDER, '1-menue-anonym.png') });

await a.goto(BASIS + 'konto.html');
await a.waitForSelector('#anmelden:not([hidden])');
await a.screenshot({ path: path.join(BILDER, '2-konto-anonym.png'), fullPage: true });
await a.fill('#email', 'mia@beispiel.ch');
await a.fill('#passwort', 'geheim123');
await a.click('#emailErstellen');
await angemeldetAls(a, uidA);
console.log('A: Konto erstellt, gleiche uid');
await warteBis(async () => (await lies(`konten/${uidA}`) || {}).anonym === false, 'Profil angemeldet');
assert.equal((await lies(`konten/${uidA}`)).email, 'mia@beispiel.ch');
// der eigene Name in den Einstellungen – kommt ins Konto
await a.goto(BASIS + 'einstellungen.html');
await a.fill('#spielerName', 'Mia');
await warteBis(async () => ((await lies(`profil/${uidA}`)) || {}).spielername === 'Mia', 'Name im Konto');
console.log('A: Name «Mia» im Konto');
await a.goto(BASIS + 'konto.html');
await a.waitForFunction(() => window.JassKonto && window.JassKonto.zustand().uid);
// eine angeschaute Hand im Trainer
await a.evaluate(() => {
  const e = { id: 'hA1', zeit: Date.now(), hand: [12, 11, 20, 22, 10, 30, 35, 28, 19], geschoben: false, wahl: 'T1', sterne: 3, verlust: 0, liste: [{ code: 'T1', punkte: 90, diff: 23 }] };
  localStorage.setItem('jass-trainer-historie-v1', JSON.stringify([e]));
  return window.JassKonto.abgleichen();
});
assert.equal(typeof await lies(`trainer/${uidA}/hA1`), 'string');
// und eine im Trumpf-Helfer (vom Foto)
await a.evaluate(() => {
  const e = { id: 'fA1', zeit: Date.now(), hand: [12, 11, 20, 22, 10, 30, 35, 28, 19], lage: 'vorhand', schieben: true, quelle: 'foto', werte: [{ c: 'T1', p: 90 }, { c: 'OBE', p: 70 }], n: 200, ausgespielt: null };
  localStorage.setItem('jass-helfer-historie-v1', JSON.stringify([e]));
  return window.JassKonto.abgleichen();
});
assert.equal(JSON.parse(await lies(`helfer/${uidA}/fA1`)).quelle, 'foto');
// Foto im Trumpf-Helfer (Erkennung vorgetäuscht): eine Karte bestätigen, eine
// ersetzen – Foto und Angaben landen im Hintergrund in der Datenbank.
await a.goto(BASIS + 'trumpf-helfer.html');
await a.waitForSelector('#auswahl [data-karte]');
await a.evaluate(() => {
  window.JassErkennung.vorladen = () => Promise.resolve(true);
  window.JassErkennung.erkenne = async () => ({ karten: [0, 1, 2, 9, 10, 11, 19, 20, 21].map((karte, i) => ({ karte, wert: i === 8 ? 0.3 : 0.95, x: 0.08 + i * 0.1, y: 0.5 })), alle: new Array(36).fill(0.1) });
});
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await a.setInputFiles('#kamera', { name: 'hand.png', mimeType: 'image/png', buffer: PNG });
await a.waitForSelector('#hand button.unsicher[data-weg="21"]');
await a.click('#hand [data-weg="0"]');
await a.click('#pruefJa');
await a.waitForSelector('#hand button.bestaetigt[data-weg="0"]');
await a.click('#hand [data-weg="21"]');
await a.click('#pruefAndere');
await a.click('[data-ersatz="22"]');
await a.waitForSelector('#hand [data-weg="22"]');
assert.equal(await a.$('#alleStimmen'), null, '«Alle Karten stimmen» gibt es nur im Trainer');
// Das Auge blendet die Zuordnung im Foto aus und wieder ein
await a.click('#fotoAuge');
assert.equal(await a.getAttribute('#fotoAuge', 'aria-pressed'), 'false');
await a.click('#fotoAuge');
let fotoId = null;
await warteBis(async () => {
  const l = (await lies(`fotoLabels/${uidA}`)) || {};
  const [id, t] = Object.entries(l)[0] || [];
  if (!t || JSON.parse(t).status !== 'angepasst') return false;
  fotoId = id;
  return true;
}, 'Angaben zum Foto');
const fotoLabel = JSON.parse(await lies(`fotoLabels/${uidA}/${fotoId}`));
assert.deepEqual(fotoLabel.ersetzt, [[21, 22]]);
assert.deepEqual(fotoLabel.bestaetigt, [0]);
assert.equal(fotoLabel.geprueft, false);
assert.ok(String((await lies(`fotos/${uidA}/${fotoId}`)).bild).startsWith('data:image/jpeg;base64,'), 'Foto als JPEG oben');
console.log('Helfer: Foto und Korrekturen im Hintergrund gespeichert');
await a.screenshot({ path: path.join(BILDER, '3-konto-angemeldet.png'), fullPage: true });

// --- Gerät B: anonym spielen, dann mit demselben Konto anmelden
const b = await geraet('B');
await b.goto(BASIS + 'konto.html?emulator=1');
const uidB = await uidVon(b);
assert.notEqual(uidB, uidA);
await b.evaluate((p) => { window.JassVerlauf.speichere(p); }, partie('pB1'));
await b.fill('#email', 'mia@beispiel.ch');
await b.fill('#passwort', 'geheim123');
await b.click('#emailAnmelden');
await angemeldetAls(b, uidA);
await warteBis(async () => !!(await lies(`verlaufIndex/${uidA}/pB1`)), 'Partie von B im Konto');
console.log('B angemeldet, seine Partie ist im Konto');
// B hatte keinen Namen («Spieler») – übernimmt den aus dem Konto
await b.waitForFunction(() => { const l = JSON.parse(localStorage.getItem('jass-lernen-spieler-v1') || '[]'); return !!l[0] && l[0].name === 'Mia'; }, null, { timeout: 30000 });
await b.goto(BASIS + 'einstellungen.html');
await b.waitForFunction(() => document.getElementById('spielerName').value === 'Mia', null, { timeout: 30000 });
console.log('B übernimmt den Namen «Mia» aus dem Konto');
await b.goto(BASIS + 'verlauf.html');
await b.waitForSelector('[data-konto-id="pA1"]', { timeout: 30000 });
await b.screenshot({ path: path.join(BILDER, '4-verlauf-im-konto.png'), fullPage: true });
await b.click('[data-konto-id="pA1"]');
await b.waitForSelector('.stich-zeile');
assert.ok(await b.evaluate(() => !!window.JassVerlauf.lade('pA1')), 'Partie auf B abgelegt');
console.log('B öffnet die Partie von A');
// die Helfer-Hand von A steht auch auf B in der Liste
await b.goto(BASIS + 'trumpf-helfer.html?historie=1');
await b.waitForSelector('.historie-zeile[data-historie="fA1"][data-quelle="foto"]', { timeout: 30000 });
console.log('B sieht die Helfer-Hand von A (Foto)');

// --- Gerät C: anonym, mit Markierung
const c = await geraet('C');
await c.goto(BASIS + 'index.html?emulator=1');
const uidC = await uidVon(c);
await c.evaluate((p) => { window.JassVerlauf.speichere(p); return window.JassKonto.abgleichen(); }, partie('pC1', 'Clara spielt komisch'));
await c.goto(BASIS + 'admin.html');
await c.waitForSelector('text=Kein Zugriff');
console.log('C (anonym) kommt nicht in den Admin-Bereich');

// --- Admin: A wird Admin (wie in der Firebase-Console)
await setze(`admins/${uidA}`, true);
await a.goto(BASIS + 'konto.html');
await a.waitForSelector('#adminLink:not([hidden])', { timeout: 30000 });
await a.goto(BASIS + 'index.html');
await a.click('#kontoKnopf');
await a.waitForSelector('#adminLink:not([hidden])');
await a.screenshot({ path: path.join(BILDER, '5-menue-admin.png') });
await a.goto(BASIS + 'admin.html');
await a.waitForSelector('.eintrag');
const texte = await a.$$eval('.eintrag', (l) => l.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
assert.ok(texte.some((t) => t.includes('Clara spielt komisch') && t.includes('anonym')), 'Markierung von C');
assert.ok(texte.some((t) => t.includes('Warum Herz 10?') && t.includes('mia@beispiel.ch')), 'Markierung von A');
await a.screenshot({ path: path.join(BILDER, '6-admin-markierungen.png'), fullPage: true });
await a.click('[data-ansicht="partien"]');
const partien = await a.$$eval('.eintrag', (l) => l.length);
assert.equal(partien, 3, 'drei Partien (A, B im Konto, C)');
await a.screenshot({ path: path.join(BILDER, '7-admin-partien.png'), fullPage: true });
// Alle Partien herunterladen (für werkzeuge/partien-auswerten.js)
const [laden] = await Promise.all([a.waitForEvent('download'), a.click('#partienLaden')]);
const exportiert = JSON.parse(fs.readFileSync(await laden.path(), 'utf8'));
assert.equal(exportiert.length, 3, 'drei Partien in der Datei');
assert.ok(exportiert.every((p) => p.format === 'jass-partie' && p.herkunft && p.herkunft.uid), 'mit Herkunft');
assert.ok(exportiert.some((p) => p.herkunft.konto === 'mia@beispiel.ch'));
console.log('Admin lädt alle Partien herunter');
await a.click('[data-ansicht="markierungen"]');
await a.click('.eintrag >> text=Clara spielt komisch');
await a.waitForSelector('.stich-zeile.offen');
assert.equal(await a.$$eval('[data-markieren]', (l) => l.length), 0, 'fremde Partie: nicht markieren');
await a.screenshot({ path: path.join(BILDER, '8-admin-fremde-partie.png'), fullPage: true });
console.log('Admin sieht alles und öffnet die markierte Stelle');
await a.goto(BASIS + 'admin.html');
await a.waitForSelector('[data-ansicht="fotos"]');
await a.click('[data-ansicht="fotos"]');
await a.click('[data-foto-filter="angepasst"]');
await a.waitForSelector('.foto-eintrag');
assert.match(await a.textContent(".foto-eintrag"), /ersetzt: ♣9 → ♣10/);
await a.click('.foto-eintrag');
await a.waitForSelector('.foto-eintrag canvas', { timeout: 30000 });
await a.click('.foto-eintrag .foto-auge');
assert.match(await a.textContent('.foto-eintrag .foto-auge'), /Zuordnung ein/);
await a.screenshot({ path: path.join(BILDER, '9-admin-fotos.png'), fullPage: true });
console.log('Admin sieht das Foto mit der Korrektur');

// Trumpf-Helfer-Trainer (nur Admin): Ausschnitt, Vorschlag, Ort von Hand, speichern
await a.goto(BASIS + 'helfer-trainer.html');
await a.waitForSelector('#kamera', { state: 'attached', timeout: 30000 });
await a.evaluate(() => {
  window.JassErkennung.vorladen = () => Promise.resolve(true);
  // Herz Bauer doppelt erkannt (Bauer und König an derselben Stelle), Ecke 7 erst auf Platz 10
  window.JassErkennung.erkenne = async () => ({
    karten: [0, 1, 2, 9, 10, 14, 15, 19, 20, 28].map((karte, i) => ({ karte, wert: i === 6 ? 0.3 : 0.95, x: i === 6 ? 0.52 : 0.08 + i * 0.09, y: 0.5 })),
    alle: new Array(36).fill(0.1),
  });
});
await a.setInputFiles('#kamera', { name: 'hand.png', mimeType: 'image/png', buffer: PNG });
await a.waitForSelector('#hand [data-karte]');
await a.click('#hand [data-karte="15"]');
await a.waitForSelector('#detail canvas#ausschnitt');
await a.click('#dAndere');
await a.click('[data-vorschlag="28"]');
await a.waitForSelector('#hand [data-karte="28"]');
// eine Karte: Ort von Hand ins Foto tippen
await a.click('#hand [data-karte="0"]');
await a.click('#dOrt');
await a.waitForSelector('#ortHinweis:not([hidden])');
const foto = await a.$('#foto');
const box = await foto.boundingBox();
await a.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.75);
await a.waitForSelector('#hand button.ort[data-karte="0"]');
await a.click('#alleKorrekt');
await a.click('#speichern');
await a.waitForSelector('#zaehler .ok-text', { timeout: 30000 });
let trainingsLabel = null;
await warteBis(async () => {
  const l = (await lies(`fotoLabels/${uidA}`)) || {};
  trainingsLabel = Object.values(l).map((t) => JSON.parse(t)).find((x) => x.quelle === 'training') || null;
  return !!trainingsLabel;
}, 'Trainingsfoto gespeichert');
assert.deepEqual(trainingsLabel.ersetzt, [[15, 28]]);
assert.equal(trainingsLabel.geprueft, true);
assert.deepEqual(trainingsLabel.orte.map((o) => o[0]).sort((x, y) => x - y), [0, 28], 'Ort von Hand und vom Vorschlag');
assert.ok(Math.abs(trainingsLabel.orte.find((o) => o[0] === 0)[1] - 0.25) < 0.02);
await a.goto(BASIS + 'admin.html');
await a.waitForSelector('[data-ansicht="fotos"]');
await a.click('[data-ansicht="fotos"]');
await a.click('[data-foto-filter="training"]');
await a.waitForSelector('.foto-eintrag');
assert.match(await a.textContent('.foto-eintrag'), /Training.*2 Orte von Hand/);
console.log('Trumpf-Helfer-Trainer: korrigiert, Orte gesetzt, gespeichert');

// --- B meldet sich ab: wieder anonym, nichts doppelt hochladen
await b.goto(BASIS + 'konto.html');
await b.waitForSelector('#angemeldet:not([hidden])');
await b.click('#abmelden');
await b.waitForFunction((u) => window.JassKonto.zustand().anonym && window.JassKonto.zustand().uid && window.JassKonto.zustand().uid !== u, uidA, { timeout: 30000 });
const uidB2 = await b.evaluate(() => window.JassKonto.zustand().uid);
await b.evaluate(() => window.JassKonto.abgleichen());
assert.equal(await lies(`verlaufIndex/${uidB2}`), null, 'nach dem Abmelden nichts nochmals hochgeladen');
console.log('B abgemeldet, wieder anonym, nichts doppelt');

await browser.close();
server.close();
if (fehler.length) { console.error('Fehler im Browser:\n' + fehler.join('\n')); process.exit(1); }
console.log('Alles gut.');
