'use strict';
// Die Rechnung im Android-Widget (android/app/src/main/js/widget-rechnung.js):
// so geladen wie in der App – drei Skripte nacheinander in einem leeren
// JavaScript-Kontext, ohne module/require, ohne Fenster.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const WURZEL = path.join(__dirname, '..');
const SKRIPTE = ['jass-engine.js', 'jass-bot.js', 'android/app/src/main/js/widget-rechnung.js'];

function sandbox() {
  const ctx = vm.createContext({});
  for (const datei of SKRIPTE) vm.runInContext(fs.readFileSync(path.join(WURZEL, datei), 'utf8'), ctx, { filename: datei });
  return ctx;
}

test('Widget: der Computer rechnet ohne Browser wie Quick Trumpf', () => {
  const ctx = sandbox();
  assert.equal(typeof ctx.widgetRechnung, 'function');
  const J = ctx.JassEngine, B = ctx.JassBot;
  // Fünf Herz mit Buur, Nell und Ass – Herz Trumpf liegt klar vorn.
  const hand = [J.karte(1, J.WB), J.karte(1, J.W9), J.karte(1, J.WA), J.karte(1, J.W10), J.karte(1, J.W6), J.karte(0, J.W7), J.karte(2, J.W8), J.karte(3, J.WD), J.karte(3, J.W6)];
  // so ruft Computer.java auf: widgetRechnung([…]) als Ausdruck, Ergebnis als Text
  const text = vm.runInContext(`widgetRechnung([${hand.join(',')}], { ziel: 120 })`, ctx);
  assert.equal(typeof text, 'string');
  const r = JSON.parse(text);
  assert.deepEqual(r.liste.map((x) => x.c).sort(), ['OBE', 'T0', 'T1', 'T2', 'T3', 'UNE']);
  for (let i = 1; i < r.liste.length; i++) assert.ok(r.liste[i - 1].p >= r.liste[i].p, 'beste zuerst');
  for (const x of r.liste) {
    assert.equal(x.name, J.MODI[x.c].lang);
    assert.equal(Math.round(x.p * 10) / 10, x.p);
  }
  assert.equal(r.liste[0].c, 'T1');
  assert.equal(r.grund, B.faustregel(hand, 'T1'));
  assert.ok(r.n >= 120);
});

test('Widget: ohne Vorgabe so gründlich wie die Startseite («maximal»)', () => {
  const ctx = sandbox();
  const B = ctx.JassBot;
  assert.equal(Math.max(200, B.rechentiefe('maximal').ansage * 4), 2400);
  const hand = ctx.JassEngine.verteile(ctx.JassEngine.zufall(7))[0];
  // nur mit kurzer Zeitgrenze, damit der Test schnell bleibt
  const r = JSON.parse(ctx.widgetRechnung(hand, { zeitMs: 1 }));
  assert.ok(r.n >= 5 && r.n < 2400);
  assert.ok(r.grund.length > 0);
});
