/*
 * jass-konto.js – freiwillig anmelden, den Verlauf im Konto speichern.
 * ---------------------------------------------------------------------------
 * Ohne Konto geht alles wie bisher: Das Gerät meldet sich anonym bei
 * Firebase an (wie beim Online-Spiel). Wer sich anmeldet – mit Google, mit
 * E-Mail und Passwort oder mit einem Link per E-Mail –, behält dabei seinen
 * Verlauf: Ein anonymes Konto wird mit der Anmeldung verknüpft.
 *
 * Gespeichert wird in der Realtime Database (Regeln: database.rules.json,
 * mehr in FIREBASE.md):
 *   verlaufIndex/<uid>/<id>   Kurzfassung jeder Partie (JassVerlauf.indexEintrag)
 *   verlaufDaten/<uid>/<id>   die ganze Partie als JSON-Text
 *   trainer/<uid>/<id>        eine angeschaute Hand im Trumpf-Trainer (JSON-Text)
 *   helfer/<uid>/<id>         eine angeschaute Hand im Trumpf-Helfer (JSON-Text)
 *   fotos/<uid>/<id>          ein Foto aus dem Trumpf-Helfer (JPEG als data-URL)
 *   fotoLabels/<uid>/<id>     was darauf erkannt wurde und was stimmte (JSON-Text,
 *                             jass-fotoprobe.js) – fürs Nachtrainieren der Erkennung
 *   konten/<uid>              anonym oder E-Mail, zuletzt gesehen
 *   profil/<uid>              { spielername, zeit } – der eigene Name aus den
 *                             Einstellungen, auf allen Geräten derselbe
 *   admins/<uid>              true für den Admin – nur in der Firebase-Console zu setzen
 * Jeder liest und schreibt nur seinen eigenen Teil, der Admin liest alles.
 *
 * Abgeglichen wird, was sich im Browser geändert hat: Zu jeder Partie und
 * jeder Hand aus Trainer und Helfer merkt sich das Gerät eine Prüfsumme
 * dessen, was schon oben ist. Ereignisse von jass-verlauf.js, dem Trainer
 * und dem Helfer stossen das an.
 *
 *   JassKonto.bereit                Promise, sobald angemeldet (anonym oder echt)
 *   JassKonto.zustand()             { uid, anonym, email, name, admin, fehler }
 *   JassKonto.mitGoogle() · kontoErstellen(email, pw) · anmelden(email, pw)
 *   JassKonto.linkSenden(email) · linkAbschliessen() · passwortVergessen(email)
 *   JassKonto.abmelden()
 *   JassKonto.meineIndex() · partieLaden(uid, id) · trainerHolen() · helferHolen()
 *   JassKonto.fotoMerken({ id, zeit, label, bild?, breite?, hoehe? })  → { bild: hochgeladen? }
 *   JassKonto.alleKonten() · alleIndex() · alleTrainer() · alleHelfer()   (nur Admin)
 *   JassKonto.alleFotoLabels() · fotoLaden(uid, id) · fotoLoeschen(uid, id)   (nur Admin)
 *   window-Ereignis 'jass-konto' bei jeder Änderung des Zustands
 *
 * Mit ?emulator=1 (nur auf localhost) gegen die Emulatoren von Firebase.
 */
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInAnonymously, signOut, connectAuthEmulator,
  GoogleAuthProvider, EmailAuthProvider, linkWithPopup, signInWithPopup, signInWithCredential, linkWithCredential,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendSignInLinkToEmail, isSignInWithEmailLink,
  signInWithEmailLink, sendPasswordResetEmail,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getDatabase, ref, get, update, remove, connectDatabaseEmulator } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const KONFIG = {
  apiKey: 'AIzaSyDRCQE0-G9SGEx9Ia_r5Xq7eb1-rfBlFdI',
  authDomain: 'jassen-bc258.firebaseapp.com',
  databaseURL: 'https://jassen-bc258-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'jassen-bc258',
  storageBucket: 'jassen-bc258.firebasestorage.app',
  messagingSenderId: '812109155835',
  appId: '1:812109155835:web:062f3e23eba6ff1e9c4f5e',
};

const LOKAL = ['localhost', '127.0.0.1'].includes(location.hostname);
try { if (LOKAL && new URLSearchParams(location.search).has('emulator')) sessionStorage.setItem('jass-emulator', '1'); } catch (e) { /* egal */ }
const EMULATOR = LOKAL && (() => { try { return sessionStorage.getItem('jass-emulator') === '1'; } catch (e) { return false; } })();

const app = getApps()[0] || initializeApp(KONFIG);
const auth = getAuth(app);
const db = getDatabase(app);
if (EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectDatabaseEmulator(db, '127.0.0.1', 9000);
}

const KEY_SYNC = 'jass-konto-sync-v1';
const KEY_LOESCHEN = 'jass-konto-loeschen-v1';          // von jass-verlauf.js
const KEY_TRAINER = 'jass-trainer-historie-v1';         // von trumpf-trainer.html
const KEY_TRAINER_LEEREN = 'jass-konto-trainer-leeren-v1';
// Listen angeschauter Hände: lokaler Schlüssel → Pfad oben
const HAENDE = [
  { pfad: 'trainer', key: KEY_TRAINER, leeren: KEY_TRAINER_LEEREN },
  { pfad: 'helfer', key: 'jass-helfer-historie-v1', leeren: 'jass-konto-helfer-leeren-v1' },   // von trumpf-helfer.html
];
const KEY_ABGEMELDET = 'jass-konto-abgemeldet-v1';
const KEY_EMAIL_LINK = 'jass-konto-email-link-v1';
const ID_OK = /^[A-Za-z0-9_-]{1,40}$/;
const KEY_SPIELER = 'jass-lernen-spieler-v1';        // der eigene Name (jass-einstellungen.js)
const KEY_NAME_ZEIT = 'jass-spielername-zeit-v1';

const lese = (k) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } };
const schreibe = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* voll */ } };
const weg = (k) => { try { localStorage.removeItem(k); } catch (e) { /* egal */ } };

let benutzer = null;
let admin = false;
let fehler = null;
let anonymLaeuft = false;
let bereitOk;
const bereit = new Promise((ok) => { bereitOk = ok; });

function zustand() {
  return {
    uid: benutzer ? benutzer.uid : null,
    anonym: !benutzer || benutzer.isAnonymous,
    email: benutzer && !benutzer.isAnonymous ? (benutzer.email || '') : '',
    name: benutzer && !benutzer.isAnonymous ? (benutzer.displayName || '') : '',
    anbieter: benutzer && benutzer.providerData && benutzer.providerData[0] ? benutzer.providerData[0].providerId : (benutzer ? 'anonym' : ''),
    admin,
    fehler,
  };
}

function melde() {
  zeichneMenue();
  try { window.dispatchEvent(new CustomEvent('jass-konto', { detail: zustand() })); } catch (e) { /* egal */ }
}

// Nach jeder Anmeldung (auch nach dem Verknüpfen, das keinen Wechsel auslöst).
async function nachAnmeldung(u) {
  benutzer = u;
  admin = false;
  if (u && !u.isAnonymous) {
    try { admin = (await get(ref(db, 'admins/' + u.uid))).val() === true; } catch (e) { admin = false; }
  }
  fehler = null;
  melde();
  bereitOk(zustand());
  plane(500);
}

onAuthStateChanged(auth, (u) => {
  if (u) { nachAnmeldung(u); return; }
  benutzer = null;
  admin = false;
  melde();
  if (anonymLaeuft) return;
  anonymLaeuft = true;
  signInAnonymously(auth).catch((e) => {
    fehler = fehlerText(e);
    melde();
    bereitOk(zustand());
  }).finally(() => { anonymLaeuft = false; });
});

// ----------------------------------------------------------- Anmelden

function fehlerText(e) {
  const c = (e && e.code) || '';
  const t = {
    'auth/popup-blocked': 'Das Anmeldefenster wurde blockiert. Erlaube Popups für diese Seite und versuche es nochmals.',
    'auth/popup-closed-by-user': 'Das Anmeldefenster wurde geschlossen.',
    'auth/cancelled-popup-request': 'Das Anmeldefenster wurde geschlossen.',
    'auth/unauthorized-domain': 'Diese Adresse ist in Firebase noch nicht freigegeben (Authentication → Einstellungen → Autorisierte Domains).',
    'auth/operation-not-allowed': 'Diese Anmeldeart ist in Firebase nicht eingeschaltet.',
    'auth/admin-restricted-operation': 'Die anonyme Anmeldung ist in Firebase nicht eingeschaltet.',
    'auth/invalid-email': 'Diese E-Mail-Adresse stimmt nicht.',
    'auth/missing-email': 'Bitte eine E-Mail-Adresse eingeben.',
    'auth/missing-password': 'Bitte ein Passwort eingeben.',
    'auth/weak-password': 'Das Passwort ist zu kurz – mindestens 6 Zeichen.',
    'auth/email-already-in-use': 'Für diese E-Mail gibt es schon ein Konto. Melde dich damit an.',
    'auth/credential-already-in-use': 'Dieses Konto ist schon mit einem anderen verknüpft.',
    'auth/invalid-credential': 'E-Mail oder Passwort stimmt nicht.',
    'auth/wrong-password': 'E-Mail oder Passwort stimmt nicht.',
    'auth/user-not-found': 'Für diese E-Mail gibt es kein Konto.',
    'auth/invalid-action-code': 'Dieser Link ist abgelaufen oder wurde schon benutzt. Fordere einen neuen an.',
    'auth/expired-action-code': 'Dieser Link ist abgelaufen. Fordere einen neuen an.',
    'auth/too-many-requests': 'Zu viele Versuche. Warte einen Moment.',
    'auth/network-request-failed': 'Keine Verbindung zum Internet.',
  }[c];
  return t || 'Das ging nicht' + (c ? ' (' + c + ')' : '') + '.';
}

// Anonym → verknüpfen (uid bleibt, der Verlauf ist schon da). Gibt es das
// Konto schon, wird dorthin gewechselt; der Verlauf dieses Geräts geht mit.
async function mitGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const u = auth.currentUser;
  try {
    if (u && u.isAnonymous) await linkWithPopup(u, provider);
    else await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code !== 'auth/credential-already-in-use' && e.code !== 'auth/email-already-in-use') throw e;
    const c = GoogleAuthProvider.credentialFromError(e);
    if (!c) throw e;
    await signInWithCredential(auth, c);
  }
  await auth.currentUser.reload();
  await nachAnmeldung(auth.currentUser);
}

async function kontoErstellen(email, passwort) {
  const u = auth.currentUser;
  if (u && u.isAnonymous) await linkWithCredential(u, EmailAuthProvider.credential(email, passwort));
  else await createUserWithEmailAndPassword(auth, email, passwort);
  await auth.currentUser.reload();
  await nachAnmeldung(auth.currentUser);
}

async function anmelden(email, passwort) {
  await signInWithEmailAndPassword(auth, email, passwort);
}

function kontoSeite() {
  return location.origin + location.pathname.replace(/[^/]*$/, '') + 'konto.html';
}

async function linkSenden(email) {
  await sendSignInLinkToEmail(auth, email, { url: kontoSeite(), handleCodeInApp: true });
  schreibe(KEY_EMAIL_LINK, email);
}

// Auf konto.html: Kommt man über den Link aus der E-Mail, anmelden.
// → true (angemeldet), false (kein Link), wirft bei Fehlern.
async function linkAbschliessen(emailEingabe) {
  const href = location.href;
  if (!isSignInWithEmailLink(auth, href)) return false;
  await bereit;
  const email = emailEingabe || lese(KEY_EMAIL_LINK);
  if (!email) { const e = new Error('E-Mail fehlt'); e.code = 'jass/email-fehlt'; throw e; }
  const u = auth.currentUser;
  let verknuepft = false;
  if (u && u.isAnonymous) {
    try { await linkWithCredential(u, EmailAuthProvider.credentialWithLink(email, href)); verknuepft = true; } catch (e) { /* gibt es schon: anmelden */ }
  }
  if (!verknuepft) await signInWithEmailLink(auth, email, href);
  weg(KEY_EMAIL_LINK);
  history.replaceState(null, '', location.pathname);
  await auth.currentUser.reload();
  await nachAnmeldung(auth.currentUser);
  return true;
}

async function passwortVergessen(email) {
  await sendPasswordResetEmail(auth, email);
}

// Abmelden: danach wieder anonym. Was schon im Browser liegt, gehört dem
// abgemeldeten Konto – es wird für das neue anonyme Konto nicht nochmals
// hochgeladen.
async function abmelden() {
  schreibe(KEY_ABGEMELDET, true);
  await signOut(auth);
}

// ----------------------------------------------------- Abgleichen

function signatur(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return text.length + ':' + (h >>> 0).toString(36);
}

function syncStand(uid) {
  const s = lese(KEY_SYNC);
  if (s && s.uid === uid) { for (const l of HAENDE) s[l.pfad] = s[l.pfad] || {}; return s; }
  const neu = { uid, partien: {}, trainer: {}, helfer: {}, profil: 0, basis: !!lese(KEY_ABGEMELDET) };
  weg(KEY_ABGEMELDET);
  return neu;
}

let timer = null;
let laeuft = false;
let nochmal = false;
let erstesWarten = 0;
function plane(ms) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; abgleichen(); }, ms);
}

async function abgleichen() {
  const u = benutzer;
  if (!u) return;
  if (laeuft) { nochmal = true; return; }
  laeuft = true;
  erstesWarten = 0;
  try {
    const uid = u.uid;
    const stand = syncStand(uid);
    const V = window.JassVerlauf;
    const merke = () => schreibe(KEY_SYNC, stand);
    // von Hand gelöschte Partien
    const geloescht = (lese(KEY_LOESCHEN) || []).filter((id) => ID_OK.test(id));
    if (geloescht.length) {
      const w = {};
      for (const id of geloescht) { w[`verlaufIndex/${uid}/${id}`] = null; w[`verlaufDaten/${uid}/${id}`] = null; delete stand.partien[id]; }
      await update(ref(db), w);
      schreibe(KEY_LOESCHEN, []);
      merke();
    }
    try { await nameAbgleichen(uid); } catch (e) { /* der Name ist nicht so wichtig wie die Partien */ }
    // Partien
    if (V) {
      for (const p of V.alle()) {
        if (!p || !ID_OK.test(String(p.id))) continue;
        const json = JSON.stringify(p);
        const sig = signatur(json);
        if (stand.partien[p.id] === sig) continue;
        if (!stand.basis) {
          await update(ref(db), { [`verlaufIndex/${uid}/${p.id}`]: V.indexEintrag(p, json), [`verlaufDaten/${uid}/${p.id}`]: json });
        }
        stand.partien[p.id] = sig;
        merke();
      }
    }
    // Angeschaute Hände (Trainer, Helfer)
    for (const liste of HAENDE) {
      const st = stand[liste.pfad];
      // Liste geleert → auch oben
      if (lese(liste.leeren)) {
        await remove(ref(db, `${liste.pfad}/${uid}`));
        stand[liste.pfad] = {};
        weg(liste.leeren);
        merke();
      }
      const haende = lese(liste.key);
      for (const e of Array.isArray(haende) ? haende : []) {
        if (!e || !ID_OK.test(String(e.id))) continue;
        const json = JSON.stringify(e);
        const sig = signatur(json);
        if (st[e.id] === sig) continue;
        if (!stand.basis && json.length <= 20000) await update(ref(db), { [`${liste.pfad}/${uid}/${e.id}`]: json });
        st[e.id] = sig;
        merke();
      }
    }
    stand.basis = false;
    // Wer ist das? (für die Übersicht des Admins) – höchstens alle 6 Stunden.
    // Anonyme Geräte erst, wenn sie etwas gespielt haben.
    const z = zustand();
    const profil = { zuletzt: Date.now(), anonym: z.anonym };
    if (!z.anonym) { profil.email = z.email.slice(0, 200); profil.name = z.name.slice(0, 100); profil.anbieter = z.anbieter.slice(0, 40); }
    const sigProfil = JSON.stringify([profil.anonym, profil.email, profil.name]);
    const hatDaten = Object.keys(stand.partien).length || HAENDE.some((l) => Object.keys(stand[l.pfad] || {}).length) || stand.fotos;
    if ((!z.anonym || hatDaten) && (stand.profilSig !== sigProfil || Date.now() - (stand.profil || 0) > 6 * 3600e3)) {
      await update(ref(db), { [`konten/${uid}`]: profil });
      stand.profil = profil.zuletzt;
      stand.profilSig = sigProfil;
    }
    merke();
  } catch (e) {
    // offline oder abgewiesen: beim nächsten Mal
    if (typeof console !== 'undefined') console.warn('Konto-Abgleich:', e && (e.code || e.message));
  } finally {
    laeuft = false;
    if (nochmal) { nochmal = false; plane(2000); }
  }
}

// Der eigene Name: auf allen Geräten des Kontos derselbe. Der zuletzt
// geänderte gilt; ein Gerät ohne eigenen Namen («Spieler») übernimmt den
// aus dem Konto, ebenso ein Name von früher (ohne Zeit).
function lokalerName() {
  const l = lese(KEY_SPIELER);
  const n = Array.isArray(l) && l[0] && typeof l[0].name === 'string' ? l[0].name.trim() : '';
  return /^(du|spieler)?$/i.test(n) ? '' : n.slice(0, 16);
}
async function nameAbgleichen(uid) {
  const lokal = lokalerName();
  let zeit = Number(lese(KEY_NAME_ZEIT)) || 0;
  const oben = (await get(ref(db, `profil/${uid}`))).val();
  const obenName = oben && typeof oben.spielername === 'string' ? oben.spielername.trim().slice(0, 16) : '';
  const obenZeit = (oben && Number(oben.zeit)) || 0;
  if (obenName && (!lokal || obenZeit > zeit)) {
    if (obenName !== lokal || zeit !== obenZeit) {
      if (window.JassEinstellungen && window.JassEinstellungen.setzeSpielerName) {
        window.JassEinstellungen.setzeSpielerName(obenName, { zeit: obenZeit, vonKonto: true });
      } else {
        const l = Array.isArray(lese(KEY_SPIELER)) ? lese(KEY_SPIELER) : [];
        l[0] = Object.assign({}, l[0] || {}, { name: obenName, typ: 'mensch' });
        schreibe(KEY_SPIELER, l);
        schreibe(KEY_NAME_ZEIT, obenZeit);
        window.dispatchEvent(new CustomEvent('jass-spielername', { detail: { name: obenName, vonKonto: true } }));
      }
    }
    return;
  }
  if (!lokal || (obenName === lokal && obenZeit >= zeit)) return;
  if (!zeit) { zeit = 1; schreibe(KEY_NAME_ZEIT, zeit); }   // Name von früher: jeder neuere geht vor
  await update(ref(db), { [`profil/${uid}`]: { spielername: lokal, zeit } });
}
window.addEventListener('jass-spielername', (e) => { if (!(e.detail && e.detail.vonKonto)) plane(1500); });

// Während einer Partie wird nach jedem Zug gespeichert: hochladen erst,
// wenn eine halbe Minute Ruhe ist – oder spätestens beim Verlassen der Seite.
window.addEventListener('jass-verlauf-gespeichert', () => {
  if (!erstesWarten) erstesWarten = Date.now();
  plane(Date.now() - erstesWarten > 120e3 ? 0 : 30000);
});
window.addEventListener('jass-verlauf-geloescht', () => plane(1000));
window.addEventListener('jass-trainer-gespeichert', () => plane(2000));
window.addEventListener('jass-helfer-gespeichert', () => plane(2000));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (timer) clearTimeout(timer); timer = null; abgleichen(); } });

// ------------------------------------------------------- Lesen

async function lies(pfad) {
  await bereit;
  return (await get(ref(db, pfad))).val();
}
async function meineIndex() { await bereit; return benutzer ? (await lies('verlaufIndex/' + benutzer.uid)) || {} : {}; }
async function partieLaden(uid, id) {
  const t = await lies(`verlaufDaten/${uid}/${id}`);
  return t ? JSON.parse(t) : null;
}
async function haendeHolen(pfad) {
  await bereit;
  if (!benutzer) return [];
  const alle = (await lies(pfad + '/' + benutzer.uid)) || {};
  return Object.values(alle).map((t) => { try { return JSON.parse(t); } catch (e) { return null; } }).filter(Boolean);
}
const trainerHolen = () => haendeHolen('trainer');
const helferHolen = () => haendeHolen('helfer');
async function alleKonten() { return (await lies('konten')) || {}; }
async function alleIndex() { return (await lies('verlaufIndex')) || {}; }
async function alleTrainer() { return (await lies('trainer')) || {}; }
async function alleHelfer() { return (await lies('helfer')) || {}; }

// ------------------------------------------- Fotos aus dem Trumpf-Helfer
// Im Hintergrund: das Foto einmal, die Angaben dazu bei jeder Änderung.
async function fotoMerken(p) {
  await bereit;
  if (!benutzer || !p || !ID_OK.test(String(p.id))) return { bild: false };
  const uid = benutzer.uid;
  const w = {};
  if (p.bild) w[`fotos/${uid}/${p.id}`] = { zeit: Number(p.zeit) || Date.now(), bild: String(p.bild), breite: Number(p.breite) || 0, hoehe: Number(p.hoehe) || 0 };
  if (p.label) w[`fotoLabels/${uid}/${p.id}`] = JSON.stringify(p.label);
  if (!Object.keys(w).length) return { bild: false };
  await update(ref(db), w);
  // damit der Admin sieht, von welchem Gerät die Fotos kommen
  const stand = syncStand(uid);
  if (!stand.fotos) { stand.fotos = true; schreibe(KEY_SYNC, stand); plane(2000); }
  return { bild: !!p.bild };
}
async function alleFotoLabels() { return (await lies('fotoLabels')) || {}; }
async function fotoLaden(uid, id) { return lies(`fotos/${uid}/${id}`); }
async function fotoLoeschen(uid, id) {
  await bereit;
  await update(ref(db), { [`fotos/${uid}/${id}`]: null, [`fotoLabels/${uid}/${id}`]: null });
}

// ------------------------------------------- Menü auf der Startseite
// index.html hat einen Knopf (#kontoKnopf) mit Menü (#kontoListe); hier
// nur, was sich mit der Anmeldung ändert.

function zeichneMenue() {
  const z = zustand();
  const wer = document.getElementById('kontoWer');
  if (wer) wer.textContent = z.anonym ? 'Ohne Konto (anonym)' : 'Angemeldet: ' + (z.email || z.name || 'Konto');
  const link = document.getElementById('kontoLink');
  if (link) link.textContent = z.anonym ? '👤 Anmelden / Konto erstellen' : '👤 Mein Konto';
  const adminLink = document.getElementById('adminLink');
  if (adminLink) adminLink.hidden = !z.admin;
  const ab = document.getElementById('kontoAbmelden');
  if (ab) ab.hidden = z.anonym;
  const knopf = document.getElementById('kontoKnopf');
  if (knopf) knopf.classList.toggle('angemeldet', !z.anonym);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('#kontoAbmelden');
  if (b) abmelden();
});

window.JassKonto = {
  bereit, zustand, fehlerText,
  mitGoogle, kontoErstellen, anmelden, linkSenden, linkAbschliessen, passwortVergessen, abmelden,
  abgleichen,
  meineIndex, partieLaden, trainerHolen, helferHolen, alleKonten, alleIndex, alleTrainer, alleHelfer,
  fotoMerken, alleFotoLabels, fotoLaden, fotoLoeschen,
  KEY_TRAINER_LEEREN,
};
melde();
