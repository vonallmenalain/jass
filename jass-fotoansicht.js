/*
 * jass-fotoansicht.js – ein Foto der Hand mit den Fundstellen der Karten
 * zeichnen (Trumpf-Helfer, Trumpf-Helfer-Trainer, Admin → Fotos).
 * ---------------------------------------------------------------------------
 *   JassFotoAnsicht.zeichne(canvas, bild, marken, { sichtbar, maxSeite, markiert })
 *       marken: [{ karte, x, y, art }] – x/y als Anteil von Breite/Höhe,
 *       art: 'sicher' (dunkel), 'unsicher' (gelb), 'ok' (grün, bestätigt),
 *            'ort' (blau, von Hand gesetzt), 'weg' (grau, entfernt)
 *       markiert: diese Karte bekommt einen Ring
 *   JassFotoAnsicht.ausschnitt(canvas, bild, x, y, marken, { groesse, anteil })
 *       ein Ausschnitt um die Fundstelle (Fadenkreuz), mit den Marken darin
 *   JassFotoAnsicht.bildDaten(bild, maxSeite)  → { bild: JPEG data-URL, breite, hoehe } | null
 *   JassFotoAnsicht.punkt(canvas, ereignis)    → { x, y } als Anteil (Klick ins Foto)
 *   JassFotoAnsicht.naechste(marken, x, y, canvas) → die Marke nahe beim Klick | null
 */
(function (root) {
  'use strict';
  const FARBE = {
    sicher: ['rgba(15, 23, 42, .85)', '#fff'],
    unsicher: ['rgba(251, 191, 36, .95)', '#111827'],
    ok: ['rgba(22, 163, 74, .92)', '#fff'],
    ort: ['rgba(37, 99, 235, .92)', '#fff'],
    weg: ['rgba(100, 116, 139, .75)', '#e2e8f0'],
  };
  const groesseVon = (bild) => [bild.naturalWidth || bild.width, bild.naturalHeight || bild.height];
  const name = (m) => (m.art === 'ok' ? '✓ ' : m.art === 'ort' ? '📍 ' : m.art === 'weg' ? '✕ ' : '') + root.JassEngine.kurzName(m.karte);

  function marke(ctx, m, x, y, r, ring) {
    const text = name(m);
    const breit = Math.max(r * 2.2, ctx.measureText(text).width + r);
    const [grund, schrift] = FARBE[m.art] || FARBE.sicher;
    if (ring) {
      ctx.save();
      ctx.strokeStyle = '#fe7971';
      ctx.lineWidth = Math.max(3, r * 0.22);
      ctx.beginPath();
      ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = grund;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - breit / 2, y - r * 0.75, breit, r * 1.5, r * 0.5); else ctx.rect(x - breit / 2, y - r * 0.75, breit, r * 1.5);
    ctx.fill();
    ctx.fillStyle = schrift;
    ctx.fillText(text, x, y + 1);
  }

  function zeichne(canvas, bild, marken, o) {
    const opt = o || {};
    const [bw, bh] = groesseVon(bild);
    const s = Math.min(1, (opt.maxSeite || 1100) / Math.max(bw, bh));
    canvas.width = Math.round(bw * s); canvas.height = Math.round(bh * s);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bild, 0, 0, canvas.width, canvas.height);
    if (opt.sichtbar === false) return;
    const r = Math.max(14, canvas.width / 28);
    ctx.font = `800 ${Math.round(r * 0.9)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // Die markierte Karte zuletzt (obenauf)
    const liste = (marken || []).slice().sort((a, b) => (a.karte === opt.markiert) - (b.karte === opt.markiert));
    for (const m of liste) marke(ctx, m, m.x * canvas.width, m.y * canvas.height, r, m.karte === opt.markiert);
  }

  // Ausschnitt um (x, y): ein Quadrat von `anteil` der kürzeren Bildseite.
  function ausschnitt(canvas, bild, x, y, marken, o) {
    const opt = o || {};
    const [bw, bh] = groesseVon(bild);
    const seite = Math.round(Math.min(bw, bh) * (opt.anteil || 0.32));
    const sx = Math.max(0, Math.min(bw - seite, Math.round(x * bw - seite / 2)));
    const sy = Math.max(0, Math.min(bh - seite, Math.round(y * bh - seite / 2)));
    const px = (opt.groesse || 240) * 2;
    canvas.width = px; canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bild, sx, sy, seite, seite, 0, 0, px, px);
    const f = px / seite;
    // Fadenkreuz an der Fundstelle
    const cx = (x * bw - sx) * f, cy = (y * bh - sy) * f;
    ctx.strokeStyle = 'rgba(254, 121, 113, .95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, px * 0.07, 0, Math.PI * 2);
    ctx.moveTo(cx - px * 0.13, cy); ctx.lineTo(cx - px * 0.08, cy);
    ctx.moveTo(cx + px * 0.08, cy); ctx.lineTo(cx + px * 0.13, cy);
    ctx.moveTo(cx, cy - px * 0.13); ctx.lineTo(cx, cy - px * 0.08);
    ctx.moveTo(cx, cy + px * 0.08); ctx.lineTo(cx, cy + px * 0.13);
    ctx.stroke();
    // weitere Marken im Ausschnitt, an ihrer Stelle (z. B. zwei Karten aus derselben Karte)
    const r = px / 16;
    ctx.font = `800 ${Math.round(r * 0.9)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const m of marken || []) {
      const mx = (m.x * bw - sx) * f, my = (m.y * bh - sy) * f;
      if (mx < 0 || my < 0 || mx > px || my > px) continue;
      marke(ctx, m, mx, my, r * 0.8, false);
    }
  }

  function bildDaten(bild, maxSeite) {
    const [bw, bh] = groesseVon(bild);
    if (!bw || !bh) return null;
    const s = Math.min(1, (maxSeite || 1280) / Math.max(bw, bh));
    const c = root.document.createElement('canvas');
    c.width = Math.round(bw * s); c.height = Math.round(bh * s);
    c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
    let url = c.toDataURL('image/jpeg', 0.85);
    if (url.length > 2900000) url = c.toDataURL('image/jpeg', 0.6);
    return url.startsWith('data:image/jpeg') && url.length <= 2900000 ? { bild: url, breite: c.width, hoehe: c.height } : null;
  }

  function punkt(canvas, e) {
    const b = canvas.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) };
  }

  // Die Marke am nächsten beim Klick – höchstens eine Markenbreite entfernt.
  function naechste(marken, x, y, canvas) {
    const verh = canvas.height / canvas.width;
    let beste = null, d = Infinity;
    for (const m of marken || []) {
      const dd = Math.hypot(m.x - x, (m.y - y) * verh);
      if (dd < d) { d = dd; beste = m; }
    }
    return d < 0.07 ? beste : null;
  }

  root.JassFotoAnsicht = { zeichne, ausschnitt, bildDaten, punkt, naechste };
})(typeof window !== 'undefined' ? window : globalThis);
