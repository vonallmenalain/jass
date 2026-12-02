/*
 * jass-design.js – das gewählte Design auf jeder Seite (früh im <head>).
 * ---------------------------------------------------------------------------
 * Liest das Design aus den gespeicherten Einstellungen (jass-lernen-anzeige-v1,
 * Feld «design») und setzt es als <html data-design="…">; jass-design.css
 * färbt danach die Seite um. Standard ist «nacht» (Nacht & Koralle) – dafür
 * braucht es keine Überschreibung. Ausserdem auf jeder Seite: kein Text
 * markieren, kein Kontextmenü (ausser in Eingabefeldern).
 *
 * Und der Kopf: Auf jeder Seite ausser der Startseite steht ganz oben das
 * Logo mit «Jass» (führt zur Startseite), darunter der Kopf der Seite. Der
 * Knopf «←» (.topbar a.icon-btn mit aria-label «Zurück») geht einen Schritt
 * zurück, wenn man aus der App kommt – sonst wie bisher zu seinem Ziel.
 * Seiten mit eigenen Schritten (verlauf.html) fangen den Klick selbst ab.
 *
 *   JassDesign.DESIGNS            [[id, Name, Teppich], …]
 *   JassDesign.setze(id)          sofort umschalten (Einstellungen)
 *   JassDesign.ladeSchrift(id)    Schriften eines Designs laden (Vorschau)
 */
(function (root) {
  'use strict';
  const DESIGNS = [
    ['nacht', 'Nacht & Koralle', 'alae'],
    ['stube', 'Jassstube', 'ecken'],
    ['raster', 'Schweizer Raster', 'kreuz'],
    ['gold', 'Mitternacht & Gold', 'trumpf'],
  ];
  const SCHRIFTEN = {
    stube: 'family=Zilla+Slab:wght@600;700&family=Nunito+Sans:wght@400;600;700;800',
    raster: 'family=Archivo:wght@500;600;700;800;900',
    gold: 'family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=Manrope:wght@400;600;700;800',
  };
  const FARBE = { nacht: '#0c0e13', stube: '#0f3b29', raster: '#ffffff', gold: '#0b1630' };

  function gespeichert() {
    try {
      const a = JSON.parse(root.localStorage.getItem('jass-lernen-anzeige-v1') || '{}');
      return DESIGNS.some((d) => d[0] === a.design) ? a.design : 'nacht';
    } catch (e) { return 'nacht'; }
  }

  function ladeSchrift(d) {
    if (!SCHRIFTEN[d] || root.document.querySelector(`link[data-design-schrift="${d}"]`)) return;
    const l = root.document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?' + SCHRIFTEN[d] + '&display=swap';
    l.dataset.designSchrift = d;
    root.document.head.appendChild(l);
  }

  function setze(id) {
    const d = DESIGNS.some((x) => x[0] === id) ? id : 'nacht';
    const html = root.document.documentElement;
    if (d === 'nacht') html.removeAttribute('data-design'); else html.setAttribute('data-design', d);
    ladeSchrift(d);
    const meta = root.document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', FARBE[d]);
  }

  if (root.document) {
    setze(gespeichert());
    // Kein Kontextmenü (Bild speichern, Link öffnen, Suche …) ausser in
    // Eingabefeldern – siehe jass-design.css.
    root.document.addEventListener('contextmenu', (e) => {
      if (!(e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]'))) e.preventDefault();
    });
    root.document.addEventListener('dragstart', (e) => {
      if (e.target && e.target.tagName === 'IMG') e.preventDefault();
    });
  }
  // ------------------------------------------------- Kopf und Zurück

  const LOGO = '<svg class="logo" viewBox="0 0 1120 631.81" aria-hidden="true"><path fill="#ECEDF2" d="M65.03 509.42L294.2 82.33A42.36 42.36 0 0 1 368.85 82.33L483.44 295.87A42.36 42.36 0 0 1 466.14 353.23A42.36 42.36 0 0 1 408.78 335.93L331.53 191.95L139.69 549.47A42.36 42.36 0 0 1 82.33 566.77A42.36 42.36 0 0 1 65.03 509.42Z"/><path fill="#FE7971" d="M521.98 509.42L751.15 82.33A42.36 42.36 0 0 1 825.8 82.33L1054.97 509.42A42.36 42.36 0 0 1 1037.67 566.77A42.36 42.36 0 0 1 980.31 549.47L788.47 191.95L596.63 549.47A42.36 42.36 0 0 1 539.28 566.77A42.36 42.36 0 0 1 521.98 509.42Z"/></svg>';
  const STIL = `
    .jass-marke { display: flex; width: fit-content; align-items: center; gap: 10px; text-decoration: none; color: var(--text, #eceef3); -webkit-tap-highlight-color: transparent; }
    .jass-marke .logo { width: 44px; height: 25px; display: block; }
    .jass-marke span { font-family: "Space Grotesk", "Inter", system-ui, sans-serif; font-weight: 700; font-size: 24px; letter-spacing: -0.01em; }
    .jass-marke ~ .screen { margin-top: 12px; }
    html[data-design="raster"] .jass-marke .logo path:first-child { fill: #121212; }
    .mit-jass-marke .brand-badge, .mit-jass-marke .topbar a.icon-btn[aria-label="Zur Startseite"] { display: none !important; }`;

  const istStartseite = () => /\/(index\.html)?$/.test(root.location.pathname);

  function marke() {
    const d = root.document;
    if (istStartseite() || d.querySelector('.jass-marke')) return;
    const app = d.querySelector('.app');
    if (!app) return;
    const a = d.createElement('a');
    a.className = 'jass-marke';
    a.href = 'index.html';
    a.setAttribute('aria-label', 'Jass – zur Startseite');
    a.innerHTML = LOGO + '<span>Jass</span>';
    app.insertBefore(a, app.firstChild);
    d.documentElement.classList.add('mit-jass-marke');
  }

  // Kommt man von einer anderen Seite dieser App? Dann ist «Zurück» der
  // letzte Schritt im Browser – nicht ein festes Ziel.
  function ausDerApp() {
    try {
      if (root.history.length < 2 || !root.document.referrer) return false;
      return new URL(root.document.referrer).origin === root.location.origin;
    } catch (e) { return false; }
  }

  if (root.document && root.location) {
    const stil = root.document.createElement('style');
    stil.textContent = STIL;
    root.document.head.appendChild(stil);
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', marke);
    else marke();
    root.document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const z = e.target.closest && e.target.closest('.topbar a.icon-btn[aria-label="Zurück"]');
      if (!z || !ausDerApp()) return;
      e.preventDefault();
      root.history.back();
    });
  }

  root.JassDesign = { DESIGNS, setze, gespeichert, ladeSchrift };
})(typeof self !== 'undefined' ? self : globalThis);
