// Spielt die Regeln der Realtime Database (database.rules.json) im Emulator
// durch: für jede Rolle, was sie darf und was nicht.
//
//   cd werkzeuge && npm run test:regeln
//
// Der Emulator nimmt fehlerhafte Regeln stumm an und verweigert dann alles –
// die «darf»-Fälle fangen das.
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ref, set, get, update, remove } from 'firebase/database';

const [host, port] = (process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000').split(':');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-jass',
    database: { host, port: Number(port), rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8') },
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearDatabase(); });

const CODE = 'K7QM2P';
const pfad = (rest) => `jass/${CODE}${rest ? '/' + rest : ''}`;
const db = (uid) => (uid ? env.authenticatedContext(uid).database() : env.unauthenticatedContext().database());

const REGELN = {
  modi: { T: true, OBE: true, UNE: true, SLO: false, SLU: false, MIS: false },
  schieben: true, spielende: 'runden', runden: 8, zielPunkte: 1000, letzterStich: 5,
  weisen: false, stoeck: false, stoeckPunkte: 20, matchBonus: false, matchPunkte: 100,
  multiplikatoren: false, faktoren: { T0: 2, T1: 1, T2: 2, T3: 1, OBE: 3, UNE: 3, SLO: 4, SLU: 4, MIS: 1 },
  untertrumpfen: false, puurFrei: true, ersterAnsager: 'ecke7', ausspiel: 'vorhand',
};

function tischDaten(hostUid) {
  return {
    [pfad('info')]: { name: 'Familienjass', host: hostUid, hostSitz: '0', erstellt: 1, status: 'lobby', spielNr: 0, regeln: REGELN, tipps: true },
    [pfad('sitze/0')]: { typ: 'mensch', uid: hostUid, name: 'Papa', online: true },
    [pfad('sitze/1')]: { typ: 'mittel', name: 'Anna' },
    [pfad('sitze/2')]: { typ: 'mensch', name: 'Offen' },
    [pfad('sitze/3')]: { typ: 'mensch', name: 'Offen' },
  };
}

async function tischMitGast() {
  await assertSucceeds(update(ref(db('papa')), tischDaten('papa')));
  await assertSucceeds(set(ref(db('mia'), pfad('sitze/2')), { typ: 'mensch', uid: 'mia', name: 'Mia', online: true }));
}

test('Ohne Anmeldung ist alles zu', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await update(ref(c.database()), tischDaten('papa')); });
  await assertFails(get(ref(db(null), pfad('info'))));
  await assertFails(set(ref(db(null), pfad('log/0')), { t: 'p', s: 0 }));
  await assertFails(get(ref(db('papa'), 'jass')));
});

test('Tisch eröffnen: nur als eigener Gastgeber, nur mit gültigem Code', async () => {
  await assertSucceeds(update(ref(db('papa')), tischDaten('papa')));
  await assertFails(update(ref(db('mia')), { [pfad('info/host')]: 'mia' }));
  const fremd = tischDaten('jemand');
  await assertFails(update(ref(db('mia')), Object.fromEntries(Object.entries(fremd).map(([k, v]) => [k.replace(CODE, 'ABCDEF'), v]))));
  const falsch = Object.fromEntries(Object.entries(tischDaten('mia')).map(([k, v]) => [k.replace(CODE, 'abc'), v]));
  await assertFails(update(ref(db('mia')), falsch));
});

test('Regeln mit fremden Feldern werden abgelehnt', async () => {
  const d = tischDaten('papa');
  d[pfad('info')] = Object.assign({}, d[pfad('info')], { regeln: Object.assign({}, REGELN, { muell: 'x'.repeat(1000) }) });
  await assertFails(update(ref(db('papa')), d));
});

test('Platz nehmen: nur einen freien Menschenplatz, nur für sich', async () => {
  await assertSucceeds(update(ref(db('papa')), tischDaten('papa')));
  await assertSucceeds(set(ref(db('mia'), pfad('sitze/2')), { typ: 'mensch', uid: 'mia', name: 'Mia', online: true }));
  await assertFails(set(ref(db('tim'), pfad('sitze/2')), { typ: 'mensch', uid: 'tim', name: 'Tim' }), 'besetzt');
  await assertFails(set(ref(db('tim'), pfad('sitze/1')), { typ: 'mensch', uid: 'tim', name: 'Tim' }), 'Computerplatz');
  await assertFails(set(ref(db('tim'), pfad('sitze/3')), { typ: 'mensch', uid: 'mia', name: 'Tim' }), 'für jemand anderen');
  await assertSucceeds(set(ref(db('mia'), pfad('sitze/2/online')), false));
  await assertSucceeds(set(ref(db('mia'), pfad('sitze/2/bereit')), 3));
  await assertFails(set(ref(db('mia'), pfad('sitze/2/typ')), 'schwer'), 'Typ ändert nur der Gastgeber');
  await assertSucceeds(set(ref(db('papa'), pfad('sitze/1/typ')), 'schwer'));
});

test('Mitlesen: Info, Plätze und Verlauf ja – fremde Karten nein', async () => {
  await tischMitGast();
  await assertSucceeds(set(ref(db('papa'), pfad('haende/2')), { nr: 0, karten: [0, 1, 2, 3, 4, 5, 6, 7, 8] }));
  await assertSucceeds(set(ref(db('papa'), pfad('haende/3')), { nr: 0, karten: [9, 10, 11, 12, 13, 14, 15, 16, 17] }));
  await assertSucceeds(get(ref(db('tim'), pfad('info'))));
  await assertSucceeds(get(ref(db('tim'), pfad('sitze'))));
  await assertSucceeds(get(ref(db('tim'), pfad('log'))));
  await assertSucceeds(get(ref(db('mia'), pfad('haende/2'))), 'eigene Karten');
  await assertFails(get(ref(db('mia'), pfad('haende/3'))), 'fremde Karten');
  await assertFails(get(ref(db('mia'), pfad('haende'))), 'alle Karten');
  await assertSucceeds(get(ref(db('papa'), pfad('haende/3'))), 'der Gastgeber teilt aus');
  await assertFails(set(ref(db('mia'), pfad('haende/2')), { nr: 0, karten: [35, 34, 33, 32, 31, 30, 29, 28, 27] }), 'nur der Gastgeber teilt aus');
});

test('Züge: nur für den eigenen Platz, nur einmal, nur in gültiger Form', async () => {
  await tischMitGast();
  await assertSucceeds(set(ref(db('papa'), pfad('log/0')), { t: 'r', nr: 0, a: 2 }));
  await assertFails(set(ref(db('mia'), pfad('log/1')), { t: 'r', nr: 1, a: 3 }), 'austeilen nur der Gastgeber');
  await assertSucceeds(set(ref(db('mia'), pfad('log/1')), { t: 'a', s: 2, c: 'T1' }));
  await assertFails(set(ref(db('papa'), pfad('log/1')), { t: 'a', s: 0, c: 'OBE' }), 'überschreiben');
  await assertFails(set(ref(db('mia'), pfad('log/2')), { t: 'k', s: 0, k: 5 }), 'für fremden Platz');
  await assertFails(set(ref(db('mia'), pfad('log/2')), { t: 'k', s: 2, k: 40 }), 'keine Karte');
  await assertFails(set(ref(db('mia'), pfad('log/2')), { t: 'k', s: 2, k: 5, extra: 1 }), 'fremdes Feld');
  await assertFails(set(ref(db('mia'), pfad('log/2')), { t: 'a', s: 2, c: 'XYZ' }), 'keine Ansage');
  await assertSucceeds(set(ref(db('mia'), pfad('log/2')), { t: 'k', s: 2, k: 5, w: [[0, 1, 2]], st: 1 }));
  await assertSucceeds(set(ref(db('papa'), pfad('log/3')), { t: 'k', s: 1, k: 9 }), 'Gastgeber spielt für den Computer');
  await assertFails(set(ref(db('tim'), pfad('log/4')), { t: 'k', s: 3, k: 7 }), 'wer nicht am Tisch sitzt');
});

test('Neues Spiel: nur der Gastgeber räumt Verlauf und Karten', async () => {
  await tischMitGast();
  await assertSucceeds(set(ref(db('papa'), pfad('log/0')), { t: 'r', nr: 0, a: 2 }));
  await assertFails(remove(ref(db('mia'), pfad('log'))));
  await assertSucceeds(update(ref(db('papa'), pfad()), { log: null, haende: null, 'info/spielNr': 1, 'info/status': 'spiel' }));
});

test('Gastgeber übernehmen: nur wenn er offline ist, nur wer am Tisch sitzt', async () => {
  await tischMitGast();
  const neu = { name: 'Familienjass', host: 'mia', hostSitz: '2', erstellt: 1, status: 'spiel', spielNr: 0, regeln: REGELN, tipps: true };
  await assertFails(set(ref(db('mia'), pfad('info')), neu), 'Gastgeber ist noch da');
  await assertSucceeds(set(ref(db('papa'), pfad('sitze/0/online')), false));
  await assertFails(set(ref(db('tim'), pfad('info')), Object.assign({}, neu, { host: 'tim', hostSitz: '3' })), 'sitzt nicht am Tisch');
  await assertSucceeds(set(ref(db('mia'), pfad('info')), neu));
  await assertSucceeds(get(ref(db('mia'), pfad('haende/0'))), 'neuer Gastgeber liest die Karten');
});

test('Tisch löschen: nur der Gastgeber', async () => {
  await tischMitGast();
  await assertFails(remove(ref(db('mia'), pfad())));
  await assertSucceeds(remove(ref(db('papa'), pfad())));
});

test('Öffentlich: nur als Ja/Nein, nur vom Gastgeber', async () => {
  await tischMitGast();
  await assertSucceeds(update(ref(db('papa'), pfad('info')), { oeffentlich: false }));
  await assertFails(update(ref(db('papa'), pfad('info')), { oeffentlich: 'ja' }));
  await assertFails(update(ref(db('mia'), pfad('info')), { oeffentlich: true }));
});

const EINTRAG = { name: 'Familienjass', gastgeber: 'Papa', frei: 2, zeit: 1, regeln: '8 Runden · Trumpf, Obenabe, Undenufe' };

test('Offene Tische: nur der Gastgeber trägt ein, alle Angemeldeten lesen', async () => {
  await tischMitGast();
  await assertSucceeds(set(ref(db('papa'), 'offen/' + CODE), EINTRAG));
  await assertFails(set(ref(db('mia'), 'offen/' + CODE), EINTRAG), 'nicht Gastgeber');
  await assertFails(set(ref(db('papa'), 'offen/ABCDEF'), EINTRAG), 'fremder Tisch');
  await assertSucceeds(get(ref(db('tim'), 'offen')));
  await assertFails(get(ref(db(null), 'offen')));
  await assertFails(set(ref(db('papa'), 'offen/' + CODE), Object.assign({}, EINTRAG, { frei: 0 })), 'kein Platz frei');
  await assertFails(set(ref(db('papa'), 'offen/' + CODE), Object.assign({}, EINTRAG, { muell: 'x' })), 'fremdes Feld');
  await assertFails(set(ref(db('papa'), 'offen/' + CODE), { name: 'x' }), 'unvollständig');
  await assertFails(remove(ref(db('mia'), 'offen/' + CODE)), 'Tisch wartet noch in der Lobby');
  await assertSucceeds(remove(ref(db('papa'), 'offen/' + CODE)));
});

test('Offene Tische: verwaiste Einträge darf jeder wegräumen', async () => {
  await tischMitGast();
  await assertSucceeds(set(ref(db('papa'), 'offen/' + CODE), EINTRAG));
  await assertSucceeds(update(ref(db('papa'), pfad('info')), { status: 'spiel' }));
  await assertSucceeds(remove(ref(db('mia'), 'offen/' + CODE)), 'Spiel läuft schon');
  await env.withSecurityRulesDisabled(async (c) => { await set(ref(c.database(), 'offen/ABCDEF'), EINTRAG); });
  await assertSucceeds(remove(ref(db('tim'), 'offen/ABCDEF')), 'Tisch gibt es nicht');
});

test('Tisch schliessen: Tisch und Eintrag zusammen, nur der Gastgeber', async () => {
  await tischMitGast();
  await assertSucceeds(set(ref(db('papa'), 'offen/' + CODE), EINTRAG));
  await assertFails(update(ref(db('mia')), { [pfad()]: null, ['offen/' + CODE]: null }));
  await assertSucceeds(update(ref(db('papa')), { [pfad()]: null, ['offen/' + CODE]: null }));
  const weg = await get(ref(db('papa'), 'offen/' + CODE));
  if (weg.exists()) throw new Error('Eintrag noch da');
});

test('Plätze tauschen: der Gastgeber in einem Zug, die anderen nicht', async () => {
  await tischMitGast();
  const papa = { typ: 'mensch', uid: 'papa', name: 'Papa', online: true };
  const mia = { typ: 'mensch', uid: 'mia', name: 'Mia', online: true };
  await assertFails(update(ref(db('mia')), { [pfad('sitze/1')]: mia, [pfad('sitze/2')]: { typ: 'mittel', name: 'Anna' } }), 'Gast tauscht selbst');
  await assertSucceeds(update(ref(db('papa')), { [pfad('sitze/0')]: mia, [pfad('sitze/2')]: papa, [pfad('info/hostSitz')]: '2' }));
  const info = (await get(ref(db('papa'), pfad('info')))).val();
  if (info.hostSitz !== '2') throw new Error('hostSitz nicht mitgezogen');
  // Mia sitzt jetzt auf Platz 0 und darf dort ihren Status setzen, auf 2 nicht mehr.
  await assertSucceeds(set(ref(db('mia'), pfad('sitze/0/online')), false));
  await assertFails(set(ref(db('mia'), pfad('sitze/2/online')), false));
});

test('Andere Pfade bleiben zu', async () => {
  await assertFails(set(ref(db('papa'), 'turniere/x'), { a: 1 }));
  await assertFails(set(ref(db('papa'), pfad('geheim')), { a: 1 }));
  await assertFails(set(ref(db('papa'), 'offen'), { a: 1 }));
});

// ------------------------------------------------ Konten und Verlauf

const INDEX = { zeit: 1, ende: 2, quelle: 'spiel', art: '', titel: 'Spieler & Ben 157 : 0 Anna & Clara', runden: 1, n: 1, notizen: '[{"runde":0,"stich":2,"text":"komisch"}]', groesse: 1234 };

test('Verlauf: jeder schreibt und liest nur seinen eigenen', async () => {
  await assertSucceeds(set(ref(db('mia'), 'verlaufIndex/mia/p1'), INDEX));
  await assertSucceeds(set(ref(db('mia'), 'verlaufDaten/mia/p1'), JSON.stringify({ id: 'p1' })));
  await assertSucceeds(set(ref(db('mia'), 'trainer/mia/h1'), JSON.stringify({ id: 'h1' })));
  await assertSucceeds(set(ref(db('mia'), 'helfer/mia/h1'), JSON.stringify({ id: 'h1', quelle: 'foto' })));
  await assertSucceeds(set(ref(db('mia'), 'konten/mia'), { zuletzt: 1, anonym: true }));
  await assertSucceeds(get(ref(db('mia'), 'verlaufIndex/mia')));
  await assertSucceeds(get(ref(db('mia'), 'verlaufDaten/mia/p1')));
  await assertSucceeds(get(ref(db('mia'), 'trainer/mia')));
  await assertSucceeds(get(ref(db('mia'), 'helfer/mia')));
  await assertSucceeds(get(ref(db('mia'), 'konten/mia')));
  // fremde Daten: weder lesen noch schreiben
  await assertFails(get(ref(db('tim'), 'verlaufIndex/mia')));
  await assertFails(get(ref(db('tim'), 'verlaufDaten/mia/p1')));
  await assertFails(get(ref(db('tim'), 'trainer/mia')));
  await assertFails(get(ref(db('tim'), 'helfer/mia')));
  await assertFails(get(ref(db('tim'), 'konten/mia')));
  await assertFails(set(ref(db('tim'), 'verlaufIndex/mia/p2'), INDEX));
  await assertFails(set(ref(db('tim'), 'verlaufDaten/mia/p2'), '{}'));
  await assertFails(set(ref(db('tim'), 'trainer/mia/h2'), '{}'));
  await assertFails(remove(ref(db('tim'), 'trainer/mia')));
  await assertFails(set(ref(db('tim'), 'helfer/mia/h2'), '{}'));
  await assertFails(remove(ref(db('tim'), 'helfer/mia')));
  await assertFails(get(ref(db('mia'), 'helfer')));
  // ohne Anmeldung nichts, und die ganze Liste nur für den Admin
  await assertFails(set(ref(db(null), 'verlaufIndex/x/p1'), INDEX));
  await assertFails(get(ref(db('mia'), 'verlaufIndex')));
  await assertFails(get(ref(db('mia'), 'konten')));
  // löschen: einzeln, und die Listen von Trainer und Helfer als Ganzes
  await assertSucceeds(update(ref(db('mia')), { 'verlaufIndex/mia/p1': null, 'verlaufDaten/mia/p1': null }));
  await assertSucceeds(remove(ref(db('mia'), 'trainer/mia')));
  await assertSucceeds(remove(ref(db('mia'), 'helfer/mia')));
});

test('Verlauf: nur in der erwarteten Form', async () => {
  await assertFails(set(ref(db('mia'), 'verlaufIndex/mia/p1'), { zeit: 1 }), 'quelle fehlt');
  await assertFails(set(ref(db('mia'), 'verlaufIndex/mia/p1'), { ...INDEX, fremd: 'x' }), 'fremdes Feld');
  await assertFails(set(ref(db('mia'), 'verlaufIndex/mia/p@1'), INDEX), 'ungültige Id');
  await assertFails(set(ref(db('mia'), 'verlaufIndex/mia/' + 'x'.repeat(41)), INDEX), 'zu lange Id');
  await assertFails(set(ref(db('mia'), 'verlaufDaten/mia/p1'), { id: 'p1' }), 'kein Text');
  await assertFails(set(ref(db('mia'), 'trainer/mia/h1'), 'x'.repeat(20001)), 'zu gross');
  await assertFails(set(ref(db('mia'), 'helfer/mia/h1'), 'x'.repeat(20001)), 'Helfer: zu gross');
  await assertFails(set(ref(db('mia'), 'helfer/mia/h1'), { id: 'h1' }), 'Helfer: kein Text');
  await assertFails(set(ref(db('mia'), 'helfer/mia/h@1'), '{}'), 'Helfer: ungültige Id');
  await assertFails(set(ref(db('mia'), 'konten/mia'), { zuletzt: 1 }), 'anonym fehlt');
  await assertFails(set(ref(db('mia'), 'konten/mia'), { zuletzt: 1, anonym: false, admin: true }), 'fremdes Feld');
});

const FOTO = { zeit: 1, bild: 'data:image/jpeg;base64,' + 'A'.repeat(1000), breite: 1280, hoehe: 960 };

test('Fotos aus dem Trumpf-Helfer: jeder schreibt nur seine, lesen nur der Admin', async () => {
  await assertSucceeds(set(ref(db('mia'), 'fotos/mia/f1'), FOTO));
  await assertSucceeds(set(ref(db('mia'), 'fotoLabels/mia/f1'), JSON.stringify({ v: 1, status: 'korrekt', soll: [1, 2, 3] })));
  await assertSucceeds(set(ref(db('mia'), 'fotoLabels/mia/f1'), JSON.stringify({ v: 1, status: 'angepasst' })), 'Angaben ändern');
  await assertFails(get(ref(db('mia'), 'fotos/mia')), 'auch die eigenen nicht lesen');
  await assertFails(get(ref(db('mia'), 'fotoLabels/mia')));
  await assertFails(set(ref(db('tim'), 'fotos/mia/f2'), FOTO), 'fremd');
  await assertFails(set(ref(db('tim'), 'fotoLabels/mia/f2'), '{}'), 'fremd');
  await assertFails(set(ref(db(null), 'fotos/x/f1'), FOTO), 'ohne Anmeldung');
  await assertFails(set(ref(db('mia'), 'fotos/mia/f3'), { ...FOTO, bild: 'data:image/png;base64,AAAA' }), 'nur JPEG');
  await assertFails(set(ref(db('mia'), 'fotos/mia/f3'), { ...FOTO, bild: 'data:image/jpeg;base64,' + 'A'.repeat(3000000) }), 'zu gross');
  await assertFails(set(ref(db('mia'), 'fotos/mia/f3'), { ...FOTO, wo: 'Zürich' }), 'fremdes Feld');
  await assertFails(set(ref(db('mia'), 'fotos/mia/f3'), { bild: FOTO.bild }), 'Zeit fehlt');
  await assertFails(set(ref(db('mia'), 'fotos/mia/f@3'), FOTO), 'ungültige Id');
  await assertFails(set(ref(db('mia'), 'fotoLabels/mia/f3'), 'x'.repeat(20001)), 'Angaben zu gross');
  await env.withSecurityRulesDisabled(async (c) => { await update(ref(c.database()), { 'admins/chef': true }); });
  await assertSucceeds(get(ref(db('chef'), 'fotos')));
  await assertSucceeds(get(ref(db('chef'), 'fotoLabels')));
  await assertFails(set(ref(db('chef'), 'fotos/mia/f9'), FOTO), 'Admin schreibt keine fremden Fotos');
  await assertSucceeds(update(ref(db('chef')), { 'fotos/mia/f1': null, 'fotoLabels/mia/f1': null }), 'Admin löscht');
});

test('Profil: der eigene Spielername, nur selbst lesen und schreiben', async () => {
  await assertSucceeds(set(ref(db('mia'), 'profil/mia'), { spielername: 'Mia', zeit: 5 }));
  await assertSucceeds(get(ref(db('mia'), 'profil/mia')));
  await assertFails(get(ref(db('tim'), 'profil/mia')), 'fremd lesen');
  await assertFails(set(ref(db('tim'), 'profil/mia'), { spielername: 'Tim', zeit: 6 }), 'fremd schreiben');
  await assertFails(set(ref(db('mia'), 'profil/mia'), { spielername: '', zeit: 6 }), 'leer');
  await assertFails(set(ref(db('mia'), 'profil/mia'), { spielername: 'x'.repeat(21), zeit: 6 }), 'zu lang');
  await assertFails(set(ref(db('mia'), 'profil/mia'), { spielername: 'Mia' }), 'Zeit fehlt');
  await assertFails(set(ref(db('mia'), 'profil/mia'), { spielername: 'Mia', zeit: 6, admin: true }), 'fremdes Feld');
  await assertFails(get(ref(db('mia'), 'profil')), 'alle nur der Admin');
});

test('Admin: liest alles, darf sich aber nicht selbst ernennen', async () => {
  await assertFails(set(ref(db('mia'), 'admins/mia'), true), 'selbst ernennen');
  await assertSucceeds(get(ref(db('mia'), 'admins/mia')), 'eigenes Flag lesen (leer)');
  await assertFails(get(ref(db('mia'), 'admins/chef')), 'fremdes Flag');
  await env.withSecurityRulesDisabled(async (c) => {
    await update(ref(c.database()), { 'admins/chef': true, 'verlaufIndex/mia/p1': INDEX, 'verlaufDaten/mia/p1': '{}', 'trainer/mia/h1': '{}', 'helfer/mia/h1': '{}', 'konten/mia': { zuletzt: 1, anonym: true } });
  });
  await assertSucceeds(get(ref(db('chef'), 'admins/chef')));
  await assertSucceeds(get(ref(db('chef'), 'verlaufIndex')));
  await assertSucceeds(get(ref(db('chef'), 'verlaufDaten/mia/p1')));
  await assertSucceeds(get(ref(db('chef'), 'trainer')));
  await assertSucceeds(get(ref(db('chef'), 'helfer')));
  await assertSucceeds(get(ref(db('chef'), 'konten')));
  // lesen ja, fremde Verläufe schreiben nein
  await assertFails(set(ref(db('chef'), 'verlaufIndex/mia/p2'), INDEX));
  await assertFails(remove(ref(db('chef'), 'verlaufDaten/mia/p1')));
});
