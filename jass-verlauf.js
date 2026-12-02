/*
 * jass-verlauf.js – Gespielte Partien gegen den Computer aufzeichnen.
 * ---------------------------------------------------------------------------
 * Jede Partie wird mit allem gespeichert, was man braucht, um einen Zug
 * später nachzuvollziehen: die Karten aller vier zu Beginn jeder Runde, jede
 * Ansage und jeder Zug in der Reihenfolge, bei den Computern mit Stufe und
 * Begründung, bei «Schwer» dazu die durchgerechneten Werte der Karten.
 *
 * Auch die im Trumpf-Trainer ausgespielten Hände landen hier (quelle
 * 'trainer'), zusammen mit dem, was der Trainer für jede Ansage errechnet
 * hatte. Behalten werden die letzten 40 Partien und die letzten 60
 * Trainer-Hände.
 *
 *   p = JassVerlauf.neu(spiel, spieler, { rechnen, quelle, trainer })
 *   JassVerlauf.ansage(p, runde, sitz, wahl, info)
 *   JassVerlauf.karte(p, runde, sitz, karte, info)
 *   JassVerlauf.rundeFertig(p, runde, abrechnung)
 *   JassVerlauf.spielFertig(p, spiel)
 *   JassVerlauf.speichere(p)     → im Browser (localStorage), die letzten 40
 *   JassVerlauf.annahmenText(zug, name, code) → die Annahmen eines Computers als Sätze
 *   JassVerlauf.indexEintrag(p)  → Kurzfassung fürs Konto (jass-konto.js)
 *   JassVerlauf.lageVorZug(regeln, runde, stich, sitz) → das Spiel, wie es vor
 *                                diesem Zug stand (für «Meinen Zug analysieren»)
 *
 * Markierungen (🚩, Notiz zu einem Stich) sammeln sich als Fragen zur
 * Analyse: markierungenOffen() zählt die noch nicht heruntergeladenen,
 * markierungsDatei() packt alle Runden mit offenen Markierungen in eine
 * Datei, markiereHeruntergeladen(datei) hakt sie ab – die nächste Datei
 * beginnt wieder neu. Partien mit offenen Markierungen fallen nicht weg.
 *
 * Exportiert wird dasselbe Objekt als JSON-Datei; werkzeuge/analyse.js liest
 * sie und rechnet einzelne Züge nach.
 */
(function (root) {
  'use strict';

  const KEY = 'jass-lernen-partien-v1';
  const MAX = { spiel: 40, trainer: 60 };
  const quelleVon = (p) => (p && p.quelle === 'trainer' ? 'trainer' : 'spiel');

  function neu(spiel, spieler, optionen) {
    const o = optionen || {};
    const jetzt = Date.now();
    const p = {
      format: 'jass-partie',
      version: 1,
      id: 'p' + jetzt.toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      start: jetzt,
      ende: null,
      regeln: JSON.parse(JSON.stringify(spiel.regeln)),
      spieler: spieler.map((x) => ({ name: x.name, typ: x.typ })),
      rechnen: o.rechnen || 'normal',
      runden: [],
      summe: [0, 0],
      sieger: null,
      notizen: [],
    };
    if (o.welten) p.welten = o.welten;
    if (o.quelle === 'trainer') {
      p.quelle = 'trainer';
      if (o.trainer) p.trainer = JSON.parse(JSON.stringify(o.trainer));
    }
    return p;
  }

  // Die Aufzeichnung der Runde – beim ersten Zugriff mit den Startkarten.
  function runde(p, r) {
    let x = p.runden.find((y) => y.nr === r.nr);
    if (!x) {
      x = { nr: r.nr, ansager: r.ansager, haende: r.startHaende.map((h) => h.slice()), ansagen: [], zuege: [], abrechnung: null };
      p.runden.push(x);
      p.runden.sort((a, b) => a.nr - b.nr);
    }
    return x;
  }

  function rund(x) { return Math.round(x * 10) / 10; }

  function ansage(p, r, sitz, wahl, info) {
    const i = info || {};
    const e = { s: sitz, wahl };
    if (i.stufe) e.stufe = i.stufe;
    if (i.grund) e.grund = i.grund;
    if (i.liste) e.werte = i.liste.slice(0, 6).map((x) => ({ c: x.code, p: rund(x.punkte) }));
    runde(p, r).ansagen.push(e);
  }

  function karte(p, r, sitz, k, info) {
    const i = info || {};
    const x = runde(p, r);
    const e = { s: sitz, k, stich: r.stichNr };
    if (i.stufe) e.stufe = i.stufe;
    if (i.grund) e.grund = i.grund;
    if (i.tipp != null) e.tipp = i.tipp;
    if (i.werte) e.werte = i.werte.slice(0, 9).map((w) => ({ k: w.karte, w: rund(w.wert) }));
    if (i.annahmen && i.annahmen.length) e.annahmen = i.annahmen;
    if (i.ohne != null) e.ohne = i.ohne;
    x.zuege.push(e);
  }

  function rundeFertig(p, r, abrechnung) {
    const x = runde(p, r);
    x.code = r.code;
    x.angesagtVon = r.angesagtVon;
    x.geschoben = r.geschoben;
    x.abrechnung = JSON.parse(JSON.stringify(abrechnung));
  }

  function spielFertig(p, spiel) {
    p.ende = Date.now();
    p.summe = spiel.summe.slice();
    p.sieger = spiel.sieger;
  }

  function notiz(p, eintrag) {
    p.notizen.push(Object.assign({ zeit: Date.now() }, eintrag));
  }

  // --------------------------------------------------------- Speicher

  function alle() {
    try {
      const raw = root.localStorage && root.localStorage.getItem(KEY);
      const liste = raw ? JSON.parse(raw) : [];
      return Array.isArray(liste) ? liste : [];
    } catch (e) { return []; }
  }

  const hatOffene = (p) => (p.notizen || []).some((n) => !n.exportiert);

  function schreibeAlle(liste) {
    // Je Quelle nur die neusten; wird es zu gross, fallen die ältesten weg –
    // ausser sie haben noch nicht heruntergeladene Markierungen.
    const zaehler = { spiel: 0, trainer: 0 };
    let l = liste.filter((p) => ++zaehler[quelleVon(p)] <= MAX[quelleVon(p)] || hatOffene(p));
    while (l.length) {
      try { root.localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch (e) { l = l.slice(0, -1); }
    }
    return false;
  }

  function speichere(p) {
    const liste = alle().filter((x) => x.id !== p.id);
    liste.unshift(p);
    liste.sort((a, b) => b.start - a.start);
    const ok = schreibeAlle(liste);
    melde('jass-verlauf-gespeichert', p.id);
    return ok;
  }

  function lade(id) { return alle().find((x) => x.id === id) || null; }

  // Wer von Hand löscht, löscht auch im Konto (jass-konto.js holt die Liste
  // ab). Was nur wegen Platzmangel aus dem Browser fällt, bleibt dort.
  const KEY_LOESCHEN = 'jass-konto-loeschen-v1';
  function loesche(id) {
    schreibeAlle(alle().filter((x) => x.id !== id));
    try {
      const l = JSON.parse(root.localStorage.getItem(KEY_LOESCHEN) || '[]');
      if (!l.includes(id)) l.push(id);
      root.localStorage.setItem(KEY_LOESCHEN, JSON.stringify(l.slice(-500)));
    } catch (e) { /* egal */ }
    melde('jass-verlauf-geloescht', id);
  }

  // Den anderen Teilen der Seite sagen, dass sich etwas geändert hat.
  function melde(art, id) {
    try { if (root.dispatchEvent && root.CustomEvent) root.dispatchEvent(new root.CustomEvent(art, { detail: { id } })); } catch (e) { /* egal */ }
  }

  // Kurzfassung einer Partie für das Konto (verlaufIndex): klein genug,
  // dass der Admin alle auf einmal laden kann – mit den Markierungen.
  function indexEintrag(p, json) {
    const spieler = p.spieler || [];
    const team = (t) => [t, t + 2].map((s) => anzeigeName((spieler[s] || {}).name || '?')).join(' & ');
    const summe = p.summe || [0, 0];
    let notizen = (p.notizen || []).map((n) => ({ runde: n.runde, stich: n.stich == null ? null : n.stich, text: String(n.text || '').slice(0, 600), zeit: n.zeit || 0 }));
    while (notizen.length && JSON.stringify(notizen).length > 100000) notizen = notizen.slice(1);
    return {
      zeit: Number(p.start) || 0,
      ende: Number(p.ende) || 0,
      quelle: quelleVon(p),
      art: p.online ? 'online' : String((p.trainer && p.trainer.art) || '').slice(0, 20),
      titel: (team(0) + ' ' + summe[0] + ' : ' + summe[1] + ' ' + team(1)).slice(0, 200),
      runden: Math.min(10000, (p.runden || []).length),
      n: Math.min(1000, notizen.length),
      notizen: notizen.length ? JSON.stringify(notizen) : '',
      groesse: (json || JSON.stringify(p)).length,
    };
  }

  function dateiname(p) {
    const d = new Date(p.start);
    const zwei = (n) => String(n).padStart(2, '0');
    return `jass-${quelleVon(p) === 'trainer' ? 'trainer' : 'partie'}-${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}-${zwei(d.getHours())}${zwei(d.getMinutes())}.json`;
  }

  // ------------------------------------------------------ Markierungen

  function markierungenOffen() {
    return alle().reduce((n, p) => n + (p.notizen || []).filter((x) => !x.exportiert).length, 0);
  }

  // Eine Datei mit allen Runden, die offene Markierungen haben – je Partie
  // Regeln, Spieler, Rechentiefe und nur diese Runden mit allen Zügen.
  function markierungsDatei() {
    const partien = [];
    for (const p of alle()) {
      const offen = (p.notizen || []).filter((x) => !x.exportiert);
      if (!offen.length) continue;
      const runden = new Set(offen.map((x) => x.runde));
      const kopie = JSON.parse(JSON.stringify(p));
      kopie.runden = kopie.runden.filter((r) => runden.has(r.nr));
      kopie.notizen = offen.map((x) => Object.assign({}, x));
      partien.push(kopie);
    }
    const anzahl = partien.reduce((n, p) => n + p.notizen.length, 0);
    return { format: 'jass-markierungen', version: 1, erstellt: Date.now(), anzahl, partien };
  }

  // Die Markierungen dieser Datei als heruntergeladen abhaken.
  function markiereHeruntergeladen(datei) {
    const jetzt = Date.now();
    const schluessel = (id, n) => id + '|' + n.zeit + '|' + n.runde + '|' + n.stich;
    const erledigt = new Set();
    for (const p of datei.partien) for (const n of p.notizen) erledigt.add(schluessel(p.id, n));
    const liste = alle();
    for (const p of liste) for (const n of p.notizen || []) if (erledigt.has(schluessel(p.id, n))) n.exportiert = jetzt;
    return schreibeAlle(liste);
  }

  function markierungsDateiname() {
    const d = new Date();
    const zwei = (n) => String(n).padStart(2, '0');
    return `jass-markierungen-${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}-${zwei(d.getHours())}${zwei(d.getMinutes())}.json`;
  }

  // ------------------------------------------- Gedanken in der Ich-Form

  // Die Begründungen der Computer sind als Tipp an den Menschen formuliert
  // («Du hast die Farbe nicht …»). In den Gedanken eines Computers spricht
  // er von sich: «Ich habe die Farbe nicht …». Unbekanntes bleibt, wie es ist.
  const ICH_FORM = new Map([
    ["Trumpf ziehen: Du hast den höchsten Trumpf, der noch im Spiel ist. So holst du den Gegnern die Trümpfe heraus.", "Trumpf ziehen: Ich habe den höchsten Trumpf, der noch im Spiel ist. So hole ich den Gegnern die Trümpfe heraus."],
    ["Trumpf ziehen: Ihr habt angesagt und du hast viele Trümpfe – spiel einen kleinen, damit die hohen herauskommen.", "Trumpf ziehen: Wir haben angesagt und ich habe viele Trümpfe – ich spiele einen kleinen, damit die hohen herauskommen."],
    ["Du hast nur noch Trümpfe – der höchste macht den Stich sicher.", "Ich habe nur noch Trümpfe – der höchste macht den Stich sicher."],
    ["Du hast nur noch Trümpfe – spiel den kleinsten.", "Ich habe nur noch Trümpfe – ich spiele den kleinsten."],
    ["Bock spielen: Diese Karte ist die höchste ihrer Farbe, die noch im Spiel ist – der Stich gehört euch.", "Bock spielen: Diese Karte ist die höchste ihrer Farbe, die noch im Spiel ist – der Stich gehört uns."],
    ["Dein Partner hat diese Farbe nicht mehr und kann stechen – spiel sie ihm zu.", "Mein Partner hat diese Farbe nicht mehr und kann stechen – ich spiele sie ihm zu."],
    ["Kein sicherer Stich: Spiel eine tiefe Karte aus deiner längsten Farbe aus und schone deine hohen Karten.", "Kein sicherer Stich: Ich spiele eine tiefe Karte aus meiner längsten Farbe aus und schone meine hohen Karten."],
    ["Schmieren: Dein Partner macht diesen Stich sicher – gib ihm Punkte mit.", "Schmieren: Mein Partner macht diesen Stich sicher – ich gebe ihm Punkte mit."],
    ["Dein Partner macht den Stich – du hast keine Punkte zum Schmieren, also gibst du eine tiefe Karte.", "Mein Partner macht den Stich – ich habe keine Punkte zum Schmieren, also gebe ich eine tiefe Karte."],
    ["Dein Partner liegt vorne, aber nicht sicher – mit deinem Bock sicherst du den Stich ab.", "Mein Partner liegt vorne, aber nicht sicher – mit meinem Bock sichere ich den Stich ab."],
    ["Dein Partner liegt vorne – gib eine tiefe Karte und hoffe, dass der Stich hält.", "Mein Partner liegt vorne – ich gebe eine tiefe Karte und hoffe, dass der Stich hält."],
    ["Du bist der Letzte und kannst den Stich machen – nimm ihn.", "Ich spiele zuletzt und kann den Stich machen – ich nehme ihn."],
    ["Du bist der Letzte: Mit einem Trumpf holst du dir die Punkte im Stich.", "Ich spiele zuletzt: Mit einem Trumpf hole ich mir die Punkte im Stich."],
    ["Mit deinem Bock übernimmst du den Stich – höher geht es in dieser Farbe nicht mehr.", "Mit meinem Bock übernehme ich den Stich – höher geht es in dieser Farbe nicht mehr."],
    ["Im Stich liegen viele Punkte – versuch ihn zu übernehmen.", "Im Stich liegen viele Punkte – ich versuche ihn zu übernehmen."],
    ["Du kannst den Stich nicht billig machen – gib die Karte, die am wenigsten wert ist.", "Ich kann den Stich nicht billig machen – ich gebe die Karte, die am wenigsten wert ist."],
    ["Du hast die Farbe nicht und kannst den Stich nicht billig machen – wirf eine Karte weg, die wenig wert ist.", "Ich habe die Farbe nicht und kann den Stich nicht billig machen – ich werfe eine Karte weg, die wenig wert ist."],
    ["Dein Partner hat diese Farbe angezeigt: Er ist dort stark. Spiel sie ihm zurück.", "Mein Partner hat diese Farbe angezeigt: Er ist dort stark. Ich spiele sie ihm zurück."],
    ["Anzeigen: Spiel eine tiefe Karte der Farbe, in der du stark bist – so weiss dein Partner, was er dir zurückspielen soll.", "Anzeigen: Ich spiele eine tiefe Karte der Farbe, in der ich stark bin – so weiss mein Partner, was er mir zurückspielen soll."],
    ["Schmieren mit Zeichen: Gib die höchste Karte dieser Farbe – so weiss dein Partner, dass du dort sehr stark bist, und spielt sie dir später zurück.", "Schmieren mit Zeichen: Ich gebe die höchste Karte dieser Farbe – so weiss mein Partner, dass ich dort sehr stark bin, und spielt sie mir später zurück."],
    ["Gleichwertige Karten: Spiel die höchste zuerst – so weiss dein Partner, dass der Stich sicher ist.", "Gleichwertige Karten: Ich spiele die höchste zuerst – so weiss mein Partner, dass der Stich sicher ist."],
    ["Gleichwertige Karten: Du machst den Stich – spiel die höchste, für die Punkte ist es gleich. So weiss dein Partner, dass der Stich sicher ist.", "Gleichwertige Karten: Ich mache den Stich – ich spiele die höchste, für die Punkte ist es gleich. So weiss mein Partner, dass der Stich sicher ist."],
    ["Gleichwertige Karten: Für die Punkte ist es gleich – spiel die höhere. Sicher ist der Stich damit aber noch nicht.", "Gleichwertige Karten: Für die Punkte ist es gleich – ich spiele die höhere. Sicher ist der Stich damit aber noch nicht."],
    ["Den letzten Trumpf holen: Ihr habt angesagt, nur noch ein Trumpf ist draussen, und du hast den höchsten – zieh ihn heraus.", "Den letzten Trumpf holen: Wir haben angesagt, nur noch ein Trumpf ist draussen, und ich habe den höchsten – ich ziehe ihn heraus."],
    ["Gegnerfarbe meiden: Ein Gegner hat eine Farbe ausgespielt und sucht dort – spiel sie ihm nicht zurück.", "Gegnerfarbe meiden: Ein Gegner hat eine Farbe ausgespielt und sucht dort – ich spiele sie ihm nicht zurück."],
    ["Obenabe, erster Stich: Spiel das Ass, wo dir der König fehlt – hat ihn dein Partner, gibt er ihn dir darauf.", "Obenabe, erster Stich: Ich spiele das Ass, wo mir der König fehlt – hat ihn mein Partner, gibt er ihn mir darauf."],
    ["Undenufe, erster Stich: Spiel die Sechs, wo dir die Sieben fehlt – hat sie dein Partner, gibt er sie dir darauf.", "Undenufe, erster Stich: Ich spiele die Sechs, wo mir die Sieben fehlt – hat sie mein Partner, gibt er sie mir darauf."],
    ["Dein Partner verlangt mit dem Ass den König – gib ihn ihm, dann weiss er, dass die Farbe läuft.", "Mein Partner verlangt mit dem Ass den König – ich gebe ihn ihm, dann weiss er, dass die Farbe läuft."],
    ["Dein Partner verlangt mit der Sechs die Sieben – gib sie ihm, dann weiss er, dass die Farbe läuft.", "Mein Partner verlangt mit der Sechs die Sieben – ich gebe sie ihm, dann weiss er, dass die Farbe läuft."],
    ["Du musst deinen Partner übernehmen und machst den Stich selbst – nimm die tiefste Karte, die reicht, und behalte die hohen für später.", "Ich muss meinen Partner übernehmen und mache den Stich selbst – ich nehme die tiefste Karte, die reicht, und behalte die hohen für später."],
    ["Du musst deinen Partner übernehmen und machst den Stich selbst. Deine Karten sind gleichwertig – spiel die höchste zuerst.", "Ich muss meinen Partner übernehmen und mache den Stich selbst. Meine Karten sind gleichwertig – ich spiele die höchste zuerst."],
    ["Trumpf ziehen: Dein Partner hat nach deinem Schieben angesagt – spiel im ersten Stich deinen höchsten Trumpf. So weiss er, wie stark du im Trumpf bist: Kommt die Sechs, hast du keinen anderen.", "Trumpf ziehen: Mein Partner hat nach meinem Schieben angesagt – ich spiele im ersten Stich meinen höchsten Trumpf. So weiss er, wie stark ich im Trumpf bin: Kommt die Sechs, habe ich keinen anderen."],
    ["Dein Partner hat nach deinem Schieben Obenabe angesagt – spiel zuerst alle deine Asse. So weiss er genau, welche du hast: Kommt kein Ass, hast du keines.", "Mein Partner hat nach meinem Schieben Obenabe angesagt – ich spiele zuerst alle meine Asse. So weiss er genau, welche ich habe: Kommt kein Ass, habe ich keines."],
    ["Dein Partner hat nach deinem Schieben Undenufe angesagt – spiel zuerst alle deine Sechsen. So weiss er genau, welche du hast: Kommt keine Sechs, hast du keine.", "Mein Partner hat nach meinem Schieben Undenufe angesagt – ich spiele zuerst alle meine Sechsen. So weiss er genau, welche ich habe: Kommt keine Sechs, habe ich keine."],
    ["Wegwerfen: Du hast die Farbe nicht, und die Rechnung sieht kaum einen Unterschied – also eine tiefe Karte aus deiner schwächsten Farbe. So weiss dein Partner, wo du nichts hast.", "Wegwerfen: Ich habe die Farbe nicht, und die Rechnung sieht kaum einen Unterschied – also eine tiefe Karte aus meiner schwächsten Farbe. So weiss mein Partner, wo ich nichts habe."],
    ["Trumpf gegen die Ansager: Spiel einen Trumpf aus – jeder Trumpf, den sie jetzt zugeben müssen, fehlt ihnen später zum Stechen.", "Trumpf gegen die Ansager: Ich spiele einen Trumpf aus – jeder Trumpf, den sie jetzt zugeben müssen, fehlt ihnen später zum Stechen."],
    ["Trumpf ziehen: Ihr habt angesagt – spiel einen Trumpf, damit die Gegner ihre Trümpfe zugeben müssen.", "Trumpf ziehen: Wir haben angesagt – ich spiele einen Trumpf, damit die Gegner ihre Trümpfe zugeben müssen."],
    ["Noch nicht Trumpf ziehen: Mit nur drei Trümpfen und ohne Ass in einer anderen Farbe hättest du danach nichts heimzubringen – behalte deine hohen Trümpfe zum Stechen.", "Noch nicht Trumpf ziehen: Mit nur drei Trümpfen und ohne Ass in einer anderen Farbe hätte ich danach nichts heimzubringen – ich behalte meine hohen Trümpfe zum Stechen."],
    ["Noch nicht Trumpf ziehen: Mit nur drei Trümpfen und ohne Ass in einer anderen Farbe hättest du danach nichts heimzubringen. Spiel zuerst deine einzige Karte dieser Farbe – danach kannst du sie mit deinen hohen Trümpfen stechen.", "Noch nicht Trumpf ziehen: Mit nur drei Trümpfen und ohne Ass in einer anderen Farbe hätte ich danach nichts heimzubringen. Ich spiele zuerst meine einzige Karte dieser Farbe – danach kann ich sie mit meinen hohen Trümpfen stechen."],
    ["Bock spielen: Diese Karte ist die höchste ihrer Farbe, die noch im Spiel ist. Ein Gegner könnte sie stechen – die Rechnung nimmt das in Kauf.", "Bock spielen: Diese Karte ist die höchste ihrer Farbe, die noch im Spiel ist. Ein Gegner könnte sie stechen – das nehme ich in Kauf."],
    ["Böcke aufsparen: Deine sicheren Stiche laufen dir nicht davon. Spiel zuerst eine andere Karte – mit den Böcken kommst du später wieder ans Ausspielen.", "Böcke aufsparen: Meine sicheren Stiche laufen mir nicht davon. Ich spiele zuerst eine andere Karte – mit den Böcken komme ich später wieder ans Ausspielen."],
    ["Blanke Zehn: Allein ginge sie später fast sicher verloren. Jetzt kann sie dein Partner mit einer höheren Karte heimholen – und danach kannst du die Farbe stechen.", "Blanke Zehn: Allein ginge sie später fast sicher verloren. Jetzt kann sie mein Partner mit einer höheren Karte heimholen – und danach kann ich die Farbe stechen."],
    ["Blank spielen: Das ist deine einzige Karte dieser Farbe. Danach hast du sie nicht mehr und kannst stechen.", "Blank spielen: Das ist meine einzige Karte dieser Farbe. Danach habe ich sie nicht mehr und kann stechen."],
    ["Kurz machen: Spiel aus deiner kürzesten Farbe – bald hast du sie nicht mehr und kannst dort stechen.", "Kurz machen: Ich spiele aus meiner kürzesten Farbe – bald habe ich sie nicht mehr und kann dort stechen."],
    ["Schmieren auf Risiko: Dein Partner liegt vorne, ganz sicher ist der Stich aber nicht. Die Rechnung sieht ihn trotzdem meist bei euch – gib ihm Punkte mit.", "Schmieren auf Risiko: Mein Partner liegt vorne, ganz sicher ist der Stich aber nicht. Die Rechnung sieht ihn trotzdem meist bei uns – ich gebe ihm Punkte mit."],
    ["Wegwerfen und blank machen: Das ist deine letzte Karte dieser Farbe – danach kannst du sie stechen.", "Wegwerfen und blank machen: Das ist meine letzte Karte dieser Farbe – danach kann ich sie stechen."],
    ["Den Stich selbst nehmen: Dein Partner hätte ihn auch – aber so spielst du danach aus.", "Den Stich selbst nehmen: Mein Partner hätte ihn auch – aber so spiele ich danach aus."],
    ["Absichern: Dein Partner liegt vorne, aber nicht sicher – mit einer höheren Karte übernimmst du selbst.", "Absichern: Mein Partner liegt vorne, aber nicht sicher – mit einer höheren Karte übernehme ich selbst."],
    ["Stechen: Viel ist nicht im Stich – aber sticht keiner über, spielst du danach aus.", "Stechen: Viel ist nicht im Stich – aber sticht keiner über, spiele ich danach aus."],
    ["Übernehmen auf Risiko: Mit dieser Karte liegt ihr vorne. Es sind noch höhere draussen – die Rechnung findet, der Versuch lohnt sich.", "Übernehmen auf Risiko: Mit dieser Karte liegen wir vorne. Es sind noch höhere draussen – die Rechnung findet, der Versuch lohnt sich."],
    ["Vorschmieren: Dein Partner spielt nach dir und kann den Stich noch machen – gib ihm die Punkte schon jetzt.", "Vorschmieren: Mein Partner spielt nach mir und kann den Stich noch machen – ich gebe ihm die Punkte schon jetzt."],
    ["Nicht stechen: Den Trumpf sparst du dir für einen wichtigeren Stich – wirf eine andere Karte weg.", "Nicht stechen: Den Trumpf spare ich mir für einen wichtigeren Stich – ich werfe eine andere Karte weg."],
    ["Stechen: Viel ist nicht im Stich – aber du bist der Letzte, und danach spielst du aus.", "Stechen: Viel ist nicht im Stich – aber ich spiele zuletzt, und danach spiele ich aus."],
    ["Absichern: Dein Partner liegt vorne, aber nicht sicher – mit einem Trumpf übernimmst du den Stich selbst.", "Absichern: Mein Partner liegt vorne, aber nicht sicher – mit einem Trumpf übernehme ich den Stich selbst."],
    ["Misère: Spiel eine tiefe Karte aus, die bestimmt jemand anderes überstechen muss.", "Misère: Ich spiele eine tiefe Karte aus, die bestimmt jemand anderes überstechen muss."],
    ["Misère: Dein Partner hat den Stich – wirf eine hohe Karte ohne Punkte weg.", "Misère: Mein Partner hat den Stich – ich werfe eine hohe Karte ohne Punkte weg."],
    ["Misère: Dein Partner hat den Stich – wirf eine hohe Karte ohne Punkte ab.", "Misère: Mein Partner hat den Stich – ich werfe eine hohe Karte ohne Punkte weg."],
    ["Misère: Der Gegner bekommt den Stich – lade ihm Punkte und hohe Karten auf.", "Misère: Der Gegner bekommt den Stich – ich lade ihm Punkte und hohe Karten auf."],
    ["Misère: Den Stich musst du nehmen – dann wenigstens die gefährlichste Karte los werden.", "Misère: Den Stich muss ich nehmen – dann werde ich wenigstens die gefährlichste Karte los."],
    ["Misère: Du musst überstechen – mit der kleinstmöglichen Karte.", "Misère: Ich muss überstechen – mit der kleinstmöglichen Karte."],
    ["Du hast die Farbe nicht und kannst den Stich nicht billig machen – verwirf eine Karte, die wenig wert ist.", "Ich habe die Farbe nicht und kann den Stich nicht billig machen – ich werfe eine Karte weg, die wenig wert ist."],
    ["Verwerfen: Du hast die Farbe nicht, und die Rechnung sieht kaum einen Unterschied – also eine tiefe Karte aus deiner schwächsten Farbe. So weiss dein Partner, wo du nichts hast.", "Wegwerfen: Ich habe die Farbe nicht, und die Rechnung sieht kaum einen Unterschied – also eine tiefe Karte aus meiner schwächsten Farbe. So weiss mein Partner, wo ich nichts habe."],
    ["Kein sicherer Stich: Spiel eine tiefe Karte aus deiner längsten Farbe an und schone deine hohen Karten.", "Kein sicherer Stich: Ich spiele eine tiefe Karte aus meiner längsten Farbe aus und schone meine hohen Karten."],
    ["Misère: Spiel eine tiefe Karte an, die bestimmt jemand anderes überstechen muss.", "Misère: Ich spiele eine tiefe Karte aus, die bestimmt jemand anderes überstechen muss."]
  ]);
  const ICH_MUSTER = [
    [/^Du bist der Letzte: Mit einem Trumpf holst du dir (\d+) Punkte\.$/, 'Ich spiele zuletzt: Mit einem Trumpf hole ich mir $1 Punkte.'],
    [/^(Ich habe (?:\d+|viele) (?:mögliche )?Kartenverteilungen durchgespielt(?:, die zur Ansage passen)?): Mit dieser Karte macht ihr im Schnitt am meisten Punkte\.$/, '$1: Mit dieser Karte machen wir im Schnitt am meisten Punkte.'],
  ];
  function ichForm(grund) {
    if (!grund) return grund;
    if (ICH_FORM.has(grund)) return ICH_FORM.get(grund);
    for (const [muster, ersatz] of ICH_MUSTER) if (muster.test(grund)) return grund.replace(muster, ersatz);
    return grund;
  }

  // Wer früher «Du» hiess, heisst in der Anzeige «Spieler».
  function anzeigeName(n) {
    return /^du$/i.test(String(n || '').trim()) ? 'Spieler' : String(n || '');
  }

  // ------------------------------------------------- Annahmen als Sätze

  // Was ein Computer über die anderen annahm (schwerZug: annahmen, ohne) –
  // als Sätze, z. B. «Ich nehme an, Clara hat den Herz-König (80 % statt
  // 30 %), weil Clara im 3. Stich die Herz-Sechs ausgespielt hat. Darum die
  // Kreuz-Zehn statt das Herz-Ass.» name(sitz) liefert den Namen (als Text).
  const ARTIKEL = ['die', 'die', 'die', 'die', 'die', 'den', 'die', 'den', 'das'];
  function engine() {
    return typeof module !== 'undefined' && module.exports ? require('./jass-engine.js') : root.JassEngine;
  }

  // ------------------------------------------- Lage vor einem Zug

  // Eine aufgezeichnete Runde bis vor einen Zug wieder aufbauen: dieselben
  // Hände und Ansagen, dann alle Züge bis zu dem von `sitz` im Stich
  // `stich` (0–8). So kann man im Verlauf rechnen lassen, was der Tipp in
  // diesem Moment gesagt hätte. → Spiel (Engine) oder null.
  function lageVorZug(regeln, runde, stich, sitz) {
    const J = engine();
    if (!runde || !runde.haende || !runde.zuege) return null;
    try {
      const r = Object.assign({}, J.regelnMitStandard(regeln), { spielende: 'runden', runden: 1 });
      const spiel = J.neuesSpiel(r, { haende: runde.haende.map((h) => h.slice()), ersterAnsager: runde.ansager });
      for (const a of runde.ansagen || []) {
        if (a.wahl === 'SCHIEBEN') J.schieben(spiel);
        else J.ansagen(spiel, a.wahl);
      }
      if (spiel.runde.phase !== 'spiel') return null;
      for (const z of runde.zuege) {
        if (z.stich === stich && z.s === sitz) return spiel.runde.amZug === sitz ? spiel : null;
        J.spiele(spiel, z.s, z.k);
      }
    } catch (e) { /* Aufzeichnung passt nicht zu den Regeln */ }
    return null;
  }
  function karteMitArtikel(k, code) {
    const J = engine();
    const f = J.farbeVon(k), w = J.wertVon(k);
    const T = code && J.MODI[code] ? J.MODI[code].trumpf : -1;
    if (f === T && w === J.WB) return 'den Buur';
    if (f === T && w === J.W9) return 'das Nell';
    return ARTIKEL[w] + ' ' + J.FARBEN[f].name + '-' + J.WERT_NAMEN[w];
  }
  function annahmenText(z, name, code) {
    const J = engine();
    const saetze = [];
    if (!z || !z.annahmen || !z.annahmen.length) return saetze;
    const wer = (s) => anzeigeName(name(s));
    const hat = () => 'hat';
    const WIE = { angespielt: 'ausgespielt', zugegeben: 'gespielt', gestochen: 'gestochen', abgeworfen: 'weggeworfen', geschmiert: 'geschmiert', zuerstWeg: 'weggeworfen' };
    const prozent = (p, v) => `(${p}\u00a0% statt ${v}\u00a0%)`;
    // «weil Ben im 6. Stich das Herz-Ass weggeworfen hat» – bei zwei Zügen
    // mit demselben Wort: «… und Clara im 3. Stich den Herz-Bauer weggeworfen haben»
    const weil = (gruende, a) => {
      if (!gruende.length) return '';
      // «als Erstes den Ecke-König weggeworfen (nicht Herz)»: wer zuerst
      // wegwirft, nimmt die schwächste Farbe
      const farbeA = a.farbe != null ? a.farbe : J.farbeVon(a.karte);
      if (gruende.some((g) => g.wie === 'zuerstWeg')) {
        return ', weil ' + gruende.map((g) => (g.wie === 'zuerstWeg'
          ? `${wer(g.s)} im ${g.n + 1}. Stich als Erstes ${karteMitArtikel(g.k, code)} weggeworfen ${hat(g.s)} (nicht ${J.FARBEN[farbeA].name})`
          : `${wer(g.s)} im ${g.n + 1}. Stich ${karteMitArtikel(g.k, code)} ${WIE[g.wie] || 'gespielt'} ${hat(g.s)}`)).join(' und ');
      }
      const teil = (g) => `${wer(g.s)} im ${g.n + 1}. Stich ${karteMitArtikel(g.k, code)}`;
      const wort = (g) => WIE[g.wie] || 'gespielt';
      if (gruende.length === 2 && gruende[0].s === gruende[1].s) {
        // dieselbe Person: «weil Anna im 2. Stich die Herz-Dame und im 3. Stich den Herz-König weggeworfen hat»
        const zweiter = `im ${gruende[1].n + 1}. Stich ${karteMitArtikel(gruende[1].k, code)}`;
        return wort(gruende[0]) === wort(gruende[1])
          ? `, weil ${teil(gruende[0])} und ${zweiter} ${wort(gruende[1])} ${hat(gruende[0].s)}`
          : `, weil ${teil(gruende[0])} ${wort(gruende[0])} und ${zweiter} ${wort(gruende[1])} ${hat(gruende[0].s)}`;
      }
      if (gruende.length === 2 && wort(gruende[0]) === wort(gruende[1])) {
        const plural = 'haben';
        return `, weil ${teil(gruende[0])} und ${teil(gruende[1])} ${wort(gruende[0])} ${plural}`;
      }
      return ', weil ' + gruende.map((g) => `${teil(g)} ${wort(g)} ${hat(g.s)}`).join(' und ');
    };
    let darumGesagt = false;
    for (const a of z.annahmen) {
      let was;
      if (a.art === 'hoch') was = `${wer(a.s)} ${hat(a.s)} ${karteMitArtikel(a.karte, code)} ${prozent(a.p, a.v)}`;
      else if (a.art === 'nichtHoch') was = `${wer(a.s)} ${hat(a.s)} ${karteMitArtikel(a.karte, code)} nicht ${prozent(100 - a.p, 100 - a.v)}`;
      else was = `${wer(a.s)} ${hat(a.s)} ${a.farbe === 0 || a.farbe === 3 ? 'keine' : 'kein'} ${J.FARBEN[a.farbe].name} mehr ${prozent(a.p, a.v)}`;
      let satz = 'Ich nehme an, ' + was + weil(a.gruende || (a.zug ? [a.zug] : []), a) + '.';
      if (a.darum && z.ohne != null) {
        satz += ` Darum ${karteMitArtikel(z.k, code)} statt ${karteMitArtikel(z.ohne, code)}.`;
        darumGesagt = true;
      }
      saetze.push(satz);
    }
    if (z.ohne != null && !darumGesagt) saetze.push(`Ohne diese Annahmen hätte ich ${karteMitArtikel(z.ohne, code)} gespielt.`);
    return saetze;
  }

  // Prüft, ob ein eingelesenes Objekt eine Partie ist.
  function istPartie(x) {
    return !!x && x.format === 'jass-partie' && Array.isArray(x.runden) && Array.isArray(x.spieler);
  }

  const api = {
    neu, runde, ansage, karte, rundeFertig, spielFertig, notiz, alle, speichere, lade, loesche, dateiname, istPartie, quelleVon, KEY,
    annahmenText, ichForm, anzeigeName, lageVorZug, indexEintrag,
    markierungenOffen, markierungsDatei, markiereHeruntergeladen, markierungsDateiname,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JassVerlauf = api;
})(typeof self !== 'undefined' ? self : globalThis);
