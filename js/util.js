/* MessApp – Hilfsfunktionen: Zahlen, Formatierung, DOM-Kürzel, Messwerte
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

const APP_VERSION = '0.10';
const FORMAT_VERSION = 2;   // 2 (0.5): Dach je Wand (walls[i].roof), Pfetten je Raum (r.beams), Decke = r.h

/* =========================================================
   1  Hilfsfunktionen
   ========================================================= */
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;
const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const median = a => { const b = a.slice().sort((x, y) => x - y); const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
function fmt(v, d) {
  if (v == null || !isFinite(v)) return '–';
  return v.toLocaleString('de-DE', {minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false});
}
const fmtM = v => fmt(v, P.settings.decimals);
const fmtA = v => fmt(v, 1);
const fmtDot = (v, d) => (v == null || !isFinite(v)) ? '' : v.toFixed(d);   // für Rhino (Punkt als Dezimalzeichen)
function parseNum(s) {
  s = String(s == null ? '' : s).trim().replace(/\s/g, '').replace(',', '.');
  if (!s) return null;
  const v = Number(s);
  return isFinite(v) ? v : NaN;
}
const letter = i => i < 26 ? String.fromCharCode(65 + i) : 'Z' + (i - 25);

// Vektoren [x, y]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const vlen = a => Math.hypot(a[0], a[1]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const norm = a => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l]; };
const rot = (a, t) => { const c = Math.cos(t), s = Math.sin(t); return [a[0] * c - a[1] * s, a[0] * s + a[1] * c]; };
const vang = a => Math.atan2(a[1], a[0]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
