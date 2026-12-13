/* MessApp – Foto-Ansicht: Foto beschriften, skizzieren und vermaßen
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).
   Die Foto-Ansicht liegt als eigene Zeichenfläche (#pv) über der Hauptzeichenfläche. Werkzeugleiste und
   Seitenleiste der App zeigen solange die Foto-Werkzeuge bzw. die Maße des Fotos (Einhängepunkte in
   renderTools, renderPanel, renderTabs, setView, drawNow).
   Markierungen (ph.marks), Koordinaten in Pixeln des gespeicherten Bilds (x nach rechts, y nach unten):
     {id, t: 'line', a, b, len: Messwert|null}           Strecke; gemessen = Bezug für den Maßstab
     {id, t: 'rect', q: [4 Punkte], w, h: Messwert|null}  Bezugsrechteck (Entzerrung): q[0]→q[1] Breite, q[1]→q[2] Höhe
     {id, t: 'pen', pts, c, w}                             Stiftstrich (Farbe, Strichbreite in Pixeln)
     {id, t: 'text', p, text, c, size}                     Text (Schriftgröße in Pixeln)
   Messfelder: p:<foto>:<markierung>:len | w | h (wie alle anderen Felder über field(), also auch per Laser). */
'use strict';

const PV = {id: null, tool: 'select', color: '#e03131', T: {s: 1, ox: 0, oy: 0}, sel: null, G: null, tmp: null, ptrs: new Map(), loupe: null, W: 0, H: 0};
const PV_COLORS = ['#e03131', '#f59f00', '#1c7ed6', '#2f9e44', '#ffffff', '#1d1d1f'];
const PV_TOOLS = [['back', 'Grundriss'], '-', ['select', 'Auswahl'], ['line', 'Strecke'], ['rect', 'Bezug'], '-', ['pen', 'Stift'], ['text', 'Text'], ['erase', 'Radierer'], '-', ['fit', 'Einpassen']];
const PV_HINTS = {select: 'Markierung antippen zum Wählen, Punkte ziehen zum Verschieben, Zahl antippen zum Messen oder Eintippen', line: 'Strecke ziehen. Die erste Strecke mit dem Laser messen: daraus ergibt sich der Maßstab',
  rect: 'Bezug: die 4 Ecken einer Fläche mit bekannten Maßen antippen (Fenster, Tür, Fliesenfeld). Dann Breite und Höhe messen', pen: 'Mit dem Stift auf dem Foto skizzieren',
  text: 'Auf das Foto tippen, um einen Text zu setzen', erase: 'Über Skizzen und Texte wischen, um sie zu löschen'};
Object.assign(IC, {
  pv_back: '<path d="M10 5l-6 7 6 7"/><path d="M4 12h16"/>',
  pv_select: IC.select,
  pv_line: '<path d="M4 18L20 6"/><path d="M2.5 16l3 4M18.5 4l3 4"/>',
  pv_rect: '<path d="M5 6l14 2-1 11-12-2z" stroke-dasharray="3 2"/><circle cx="5" cy="6" r="1.6"/><circle cx="19" cy="8" r="1.6"/><circle cx="18" cy="19" r="1.6"/><circle cx="6" cy="17" r="1.6"/>',
  pv_pen: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
  pv_text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  pv_erase: '<path d="M8 20h12"/><path d="M4.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L12 18H7z"/>',
});
const pvOpen = () => !!(PV.id && P && photoById(PV.id));
const pvPhoto = () => photoById(PV.id);
const pvMark = (ph, id) => (ph && ph.marks || []).find(m => m.id === id) || null;

/* ---------- Oberfläche ---------- */
const pvEl = document.createElement('div');
pvEl.id = 'pv';
pvEl.innerHTML = '<canvas id="pvc"></canvas><div id="pvhint"></div><div id="pvbar"></div>';
$('#stage').insertBefore(pvEl, $('#target'));
const pvc = pvEl.querySelector('#pvc'), pg = pvc.getContext('2d');

function openPhotoView(id) {
  const ph = photoById(id); if (!ph) return;
  PV.id = id; PV.sel = null; PV.tmp = null; PV.G = null; PV.tool = (ph.marks || []).length ? 'select' : 'line';
  UI.photo = id; UI.editing = null; UI.sel = null; TOOLSTATE = null;
  $('#stage').classList.add('pv');
  pvResize(true); pvFit();
  renderAll();
}
function closePhotoView(silent) {
  if (!PV.id) return;
  if (UI.active && UI.active.startsWith('p:')) UI.active = null;
  if (UI.editing && UI.editing.startsWith('p:')) UI.editing = null;
  if (typeof QE !== 'undefined' && QE.path && QE.path.startsWith('p:')) closeQE();
  PV.id = null; PV.tmp = null; PV.G = null; PV.ptrs.clear();
  $('#stage').classList.remove('pv');
  if (!silent) renderAll();
}
function pvSetTool(t) {
  if (t === 'back') { closePhotoView(); return; }
  if (t === 'fit') { pvFit(); pvDraw(); return; }
  PV.tool = t; PV.tmp = null;
  if (t !== 'select') PV.sel = null;
  renderAll();
}
function pvRenderTools() {
  const tl = $('#tools'); tl.classList.remove('hide');
  tl.innerHTML = PV_TOOLS.map(t => t === '-' ? '<hr>' : '<button data-pvtool="' + t[0] + '" class="' + (PV.tool === t[0] ? 'on' : '') + '">' + svgI(t[0] === 'fit' ? 'fit' : 'pv_' + t[0]) + (t[0] === 'back' ? pvBackLabel() : t[1]) + '</button>').join('');
}
// Zurück führt in die Ansicht, aus der das Foto geöffnet wurde (Grundriss oder Schnitt)
function pvBackLabel() { const fs = UI.view.startsWith('sec:') && findSection(UI.view.slice(4)); return fs ? 'Schnitt ' + fs.s.name : 'Grundriss'; }
function pvRenderTabs() {
  const ph = pvPhoto();
  const fs = UI.view.startsWith('sec:') && findSection(UI.view.slice(4));   // aus einem Schnitt geöffnet: dessen Reiter bleibt
  const secTab = fs ? '<button data-view="' + UI.view + '"><span class="dot" style="background:' + SEC_COLORS[sectionIndex(fs.s) % SEC_COLORS.length] + '"></span>' + esc(fs.s.name) + '</button>' : '';
  $('#tabs').innerHTML = '<button data-view="plan">Grundriss</button><button data-view="3d">3D</button>' + secTab + '<button class="on" data-pvtab="1"><span class="dot" style="background:' + PH_COL + '"></span>' + esc(photoTitle(ph)) + '</button>';
}
function pvRenderBar() {
  const ph = pvPhoto(), b = $('#pvbar'), h = $('#pvhint'); if (!ph) return;
  let s = '';
  const m = PV.sel && pvMark(ph, PV.sel);
  if (PV.tool === 'pen' || PV.tool === 'text' || (m && (m.t === 'pen' || m.t === 'text'))) s += '<span class="sw">' + PV_COLORS.map(c => '<button data-pvc="' + c + '" class="' + ((m && m.c ? m.c : PV.color) === c ? 'on' : '') + '" style="background:' + c + '"></button>').join('') + '</span>';
  if (PV.tool === 'rect' && PV.tmp && PV.tmp.pts && PV.tmp.pts.length) s += '<button data-pvb="rectBack">Letzte Ecke weg</button><button data-pvb="rectCancel">Abbrechen</button>';
  if (m) { if (m.t === 'text') s += '<button data-pvb="editText">Text ändern</button>'; s += '<button data-pvb="del" class="dng">' + markName(ph, m) + ' löschen</button>'; }
  b.innerHTML = s; b.classList.toggle('on', !!s);
  const hint = PV.tool === 'rect' && PV.tmp && PV.tmp.pts ? 'Bezug: Ecke ' + (PV.tmp.pts.length + 1) + ' von 4 antippen (zum genauen Setzen drücken und ziehen)' : PV_HINTS[PV.tool] || '';
  h.textContent = hint; h.classList.toggle('on', !!hint);
}
$('#tools').addEventListener('click', e => { const b = e.target.closest('[data-pvtool]'); if (b) pvSetTool(b.dataset.pvtool); });
$('#tabs').addEventListener('click', e => { if (e.target.closest('[data-pvtab]')) pvFit(), pvDraw(); });
pvEl.addEventListener('click', async e => {
  const c = e.target.closest('[data-pvc]'), ph = pvPhoto(); if (!ph) return;
  if (c) {
    PV.color = c.dataset.pvc; const m = PV.sel && pvMark(ph, PV.sel);
    if (m && (m.t === 'pen' || m.t === 'text')) { m.c = PV.color; commit(); }
    renderAll(); return;
  }
  const b = e.target.closest('[data-pvb]'); if (!b) return;
  const k = b.dataset.pvb;
  if (k === 'rectBack' && PV.tmp && PV.tmp.pts) { PV.tmp.pts.pop(); if (!PV.tmp.pts.length) PV.tmp = null; renderAll(); }
  if (k === 'rectCancel') { PV.tmp = null; renderAll(); }
  if (k === 'del' && PV.sel) pvDelete(PV.sel);
  if (k === 'editText') { const m = pvMark(ph, PV.sel); if (m) pvEditText(m); }
});
function pvDelete(id) {
  const ph = pvPhoto(); if (!ph) return;
  ph.marks = (ph.marks || []).filter(m => m.id !== id);
  if (PV.sel === id) PV.sel = null;
  if (UI.active && UI.active.startsWith('p:' + ph.id + ':' + id)) UI.active = null;
  commit(); renderAll();
}
async function pvEditText(m) {
  const t = await askText('Text ändern (leer = löschen)', m.text);
  if (t === null) return;
  if (!t.trim()) { pvDelete(m.id); return; }
  m.text = t; commit(); renderAll();
}

/* ---------- Seitenleiste ---------- */
function markName(ph, m) {
  const same = (ph.marks || []).filter(x => x.t === m.t), k = same.indexOf(m) + 1;
  return {line: 'Strecke ', rect: 'Bezug ', pen: 'Skizze ', text: 'Text '}[m.t] + k;
}
function pvPanelHtml() {
  const ph = pvPhoto(), C = pvCalc(ph), marks = ph.marks || [];
  const rooms = P.rooms.filter(r => r.floor === (ph.floor || P.floors[0].id));
  let h = '<div class="card ph"><h3>Foto F' + ph.n + '<span class="act"><button class="btn sm" data-pvtool="back">Zurück: ' + esc(pvBackLabel()) + '</button></span></h3>';
  h += '<div class="row"><input class="txt" data-pvin="name" value="' + esc(ph.name || '') + '" placeholder="Bezeichnung (z. B. Gaube Nord)"></div>';
  h += '<div class="row"><label>Gehört zu Raum</label><select class="txt" data-pvin="room" style="width:170px"><option value="">– keinem –</option>' + rooms.map(r => '<option value="' + r.id + '"' + (r.id === ph.room ? ' selected' : '') + '>' + esc(r.name || 'Raum') + '</option>').join('') + '</select></div>';
  h += '<label class="chk"><input type="checkbox" data-pvin="pdf"' + (ph.pdf !== false ? ' checked' : '') + '> Im Aufmaßblatt (PDF) zeigen</label></div>';
  // Maße
  h += '<div class="card"><h3>Maße auf dem Foto</h3>';
  const lines = marks.filter(m => m.t === 'line'), rects = marks.filter(m => m.t === 'rect');
  if (C.rects.length) h += '<div class="st ok">Entzerrt über ' + C.rects.map(x => markName(ph, x.m)).join(', ') + '. Strecken in dieser Fläche werden umgerechnet, auch wenn das Foto schräg aufgenommen ist.</div>';
  else if (C.scale) h += '<div class="st info">Maßstab aus ' + lines.filter(m => mv(m.len)).map(m => markName(ph, m)).join(', ') + '. Gilt nur für Strecken in derselben, gerade fotografierten Fläche. Für schräge Fotos ein Bezugsrechteck setzen.</div>';
  else h += '<div class="st info">Noch kein Bezug. Eine <b>Strecke</b> ziehen und mit dem Laser messen, oder einen <b>Bezug</b> (Rechteck mit bekannter Breite und Höhe, z. B. ein Fenster) setzen. Weitere Strecken rechnet die App dann um.</div>';
  rects.forEach(m => {
    h += '<div class="pvm' + (PV.sel === m.id ? ' sel' : '') + '" data-pvsel="' + m.id + '"><span><i class="pvdot" style="background:#2f9e44"></i>' + markName(ph, m) + ' (Rechteck)</span><button class="x" data-pvdel="' + m.id + '">✕</button></div>';
    h += fld('p:' + ph.id + ':' + m.id + ':w', {label: 'Breite (oben)', lock: false}) + fld('p:' + ph.id + ':' + m.id + ':h', {label: 'Höhe (rechts)', lock: false});
  });
  lines.forEach(m => {
    const v = C.val[m.id] || {};
    h += '<div class="pvm' + (PV.sel === m.id ? ' sel' : '') + '" data-pvsel="' + m.id + '"><span><i class="pvdot" style="background:' + (v.st === 'meas' ? '#1c7ed6' : '#f59f00') + '"></i>' + markName(ph, m) + (v.st === 'meas' ? ' (gemessen)' : v.st === 'calc' ? ' (umgerechnet)' : '') + '</span><button class="x" data-pvdel="' + m.id + '">✕</button></div>';
    h += fld('p:' + ph.id + ':' + m.id + ':len', {label: 'Länge', calc: v.st === 'calc' ? v.v : null, lock: false});
    if (v.st === 'meas' && v.calc != null && v.via === 'rect') {
      const d = (v.calc - v.v) * 100;
      h += '<div class="note">Kontrolle über den Bezug: ' + fmt(v.calc, 2) + ' m (' + (Math.abs(d) < 0.5 ? 'passt' : 'Abweichung ' + fmt(Math.abs(d), 0) + ' cm') + ')</div>';
    }
  });
  if (!lines.length && !rects.length) h += '<div class="note">Werkzeug <b>Strecke</b> wählen und auf dem Foto ziehen.</div>';
  h += '</div>';
  const sk = marks.filter(m => m.t === 'pen' || m.t === 'text');
  if (sk.length) h += '<div class="card"><h3>Skizzen und Texte<span class="act"><button class="btn sm" data-pvclear="1">Alle löschen</button></span></h3><div class="facts">' + sk.filter(m => m.t === 'pen').length + ' Skizzen, ' + sk.filter(m => m.t === 'text').length + ' Texte</div></div>';
  h += '<div class="card"><h3>So geht es</h3><div class="note">Strecke ziehen, dann am Laser messen: der Wert landet in der orange markierten Strecke. Weitere Strecken in derselben Fläche rechnet die App aus dem Maßstab um.</div>' +
    '<div class="note">Bei schräg fotografierten Wänden genauer: mit <b>Bezug</b> die vier Ecken eines Rechtecks antippen, dessen Breite und Höhe gemessen sind. Die App entzerrt das Foto für diese Fläche. Gilt nur für Punkte in derselben Ebene, ersetzt das Messen also nicht.</div>' +
    '<div class="note">Zwei Finger verschieben und zoomen. Mit Apple Pencil zeichnet der Stift, ein Finger verschiebt.</div></div>';
  return h;
}
$('#panel').addEventListener('click', e => {
  if (!pvOpen()) return;
  const d = e.target.closest('[data-pvdel]'); if (d) { pvDelete(d.dataset.pvdel); return; }
  const tb = e.target.closest('[data-pvtool]'); if (tb) { pvSetTool(tb.dataset.pvtool); return; }
  const cl = e.target.closest('[data-pvclear]');
  if (cl) { ask('Alle Skizzen und Texte auf diesem Foto löschen?', 'Löschen').then(ok => { if (!ok) return; const ph = pvPhoto(); ph.marks = ph.marks.filter(m => m.t !== 'pen' && m.t !== 'text'); PV.sel = null; commit(); renderAll(); }); return; }
  const s = e.target.closest('[data-pvsel]'); if (s) { PV.sel = s.dataset.pvsel; PV.tool = 'select'; renderAll(); }
});

/* ---------- Messfelder p:<foto>:<markierung>:len|w|h ---------- */
function photoField(path) {
  const [, pid, mid, k] = path.split(':'), ph = photoById(pid), m = pvMark(ph, mid);
  if (!m) return null;
  const nm = markName(ph, m);
  if (m.t === 'line' && k === 'len') return {kind: 'len', label: 'F' + ph.n + ': ' + nm, short: nm, get: () => m.len, set: v => { m.len = v; }};
  if (m.t === 'rect' && (k === 'w' || k === 'h')) return {kind: 'len', label: 'F' + ph.n + ': ' + nm + ' ' + (k === 'w' ? 'Breite' : 'Höhe'), short: k === 'w' ? 'Breite' : 'Höhe', get: () => m[k], set: v => { m[k] = v; }};
  return null;
}
function photoNextField(path) {
  const [, pid, mid, k] = path.split(':'), ph = photoById(pid), m = pvMark(ph, mid);
  if (m && m.t === 'rect' && k === 'w' && !mv(m.h)) return 'p:' + pid + ':' + mid + ':h';
  return null;
}

/* ---------- Rechnen: Maßstab und Entzerrung ---------- */
function solveLinear(A, b) {
  const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// Projektive Abbildung (3×3, zeilenweise) von 4 Bildpunkten auf 4 Ebenenpunkte
function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solveLinear(A, b); return h ? h.concat([1]) : null;
}
function applyH(H, p) { const w = H[6] * p[0] + H[7] * p[1] + H[8]; return [(H[0] * p[0] + H[1] * p[1] + H[2]) / w, (H[3] * p[0] + H[4] * p[1] + H[5]) / w]; }
function invH(H) {
  const [a, b, c, d, e, f, g, h, i] = H, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) return null;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map(v => v / det);
}
// 4 Ecken ordnen: oben links, oben rechts, unten rechts, unten links
function orderQuad(q) {
  const c = [q.reduce((s, p) => s + p[0], 0) / 4, q.reduce((s, p) => s + p[1], 0) / 4];
  const s = q.slice().sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
  let k = 0; s.forEach((p, i) => { if (p[0] + p[1] < s[k][0] + s[k][1]) k = i; });
  return s.slice(k).concat(s.slice(0, k));
}
function quadDist(p, q) { if (pointInPoly(p, q)) return 0; return Math.min(...q.map((a, i) => segDist(p, a, q[(i + 1) % 4]).d)); }
function pvCalc(ph) {
  const marks = ph && ph.marks || [], res = {rects: [], scale: null, val: {}};
  marks.filter(m => m.t === 'rect').forEach(m => {
    const w = mv(m.w), h = mv(m.h);
    if (w && h && m.q && m.q.length === 4) { const H = homography(m.q, [[0, 0], [w, 0], [w, h], [0, h]]); if (H) res.rects.push({m, H, Hi: invH(H)}); }
  });
  const refs = marks.filter(m => m.t === 'line' && mv(m.len) && dist(m.a, m.b) > 1);
  if (refs.length) res.scale = median(refs.map(m => mv(m.len) / dist(m.a, m.b)));
  marks.filter(m => m.t === 'line').forEach(m => {
    const meas = mv(m.len), mid = lerp(m.a, m.b, .5);
    // Bezugsrechteck, in dem die Strecke liegt, sonst das nächste (die Entzerrung gilt für die ganze Ebene); ohne Rechteck der Maßstab
    const rr = res.rects.length ? res.rects.reduce((a, x) => quadDist(mid, x.m.q) < quadDist(mid, a.m.q) ? x : a) : null;
    let calc = null, via = null;
    if (rr) { calc = dist(applyH(rr.H, m.a), applyH(rr.H, m.b)); via = 'rect'; }
    else if (res.scale) { calc = dist(m.a, m.b) * res.scale; via = 'scale'; }
    res.val[m.id] = meas != null ? {v: meas, st: 'meas', calc, via} : calc != null ? {v: calc, st: 'calc', via} : {v: null, st: 'none'};
  });
  return res;
}

/* ---------- Zeichnen (auch für die Vorschau im Grundriss) ---------- */
function pvLabel(g, txt, x, y, o = {}) {
  g.save(); g.translate(x, y); if (o.rot) g.rotate(o.rot);
  g.font = (o.italic ? 'italic ' : '') + (o.weight || 700) + ' ' + (o.size || 13) + 'px -apple-system, Segoe UI, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(txt).width, hh = (o.size || 13) * 0.8 + 4;
  if (o.bg) { g.fillStyle = o.bg; g.beginPath(); const r = 5, x0 = -w / 2 - 5, y0 = -hh, W = w + 10, H = hh * 2; g.moveTo(x0 + r, y0); g.arcTo(x0 + W, y0, x0 + W, y0 + H, r); g.arcTo(x0 + W, y0 + H, x0, y0 + H, r); g.arcTo(x0, y0 + H, x0, y0, r); g.arcTo(x0, y0, x0 + W, y0, r); g.fill(); if (o.border) { g.strokeStyle = o.border; g.lineWidth = 2; g.stroke(); } }
  g.fillStyle = o.color || '#1d1d1f'; g.fillText(txt, 0, 0.5);
  g.restore();
}
const lumi = c => { const [r, gg, b] = pdfRGB(c); return 0.3 * r + 0.59 * gg + 0.11 * b; };
// tf: Bildpixel → Bildschirm {s, ox, oy}; o.small = kleine Vorschau, o.sel = gewählte Markierung, o.view = Foto-Ansicht
function drawMarks(g, ph, tf, o = {}) {
  const S = p => [tf.ox + p[0] * tf.s, tf.oy + p[1] * tf.s], C = pvCalc(ph), act = UI.active || '';
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  (ph.marks || []).forEach(m => {
    const isSel = o.sel === m.id;
    if (m.t === 'pen' && m.pts && m.pts.length > 1) {
      const P2 = m.pts.map(S);
      if (isSel) { g.beginPath(); P2.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.strokeStyle = 'rgba(28,111,209,.45)'; g.lineWidth = Math.max(1, m.w * tf.s) + 8; g.stroke(); }
      g.beginPath(); P2.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
      g.strokeStyle = m.c || '#e03131'; g.lineWidth = Math.max(o.small ? 0.8 : 1.2, m.w * tf.s); g.stroke();
    }
    if (m.t === 'text') {
      const q = S(m.p), sz = Math.max(o.small ? 4 : 9, m.size * tf.s);
      if (o.small && sz < 5) return;
      g.font = '700 ' + sz + 'px -apple-system, Segoe UI, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
      const ls = String(m.text || '').split('\n');
      if (isSel) { const w = Math.max(...ls.map(l => g.measureText(l).width)); g.fillStyle = 'rgba(28,111,209,.25)'; g.fillRect(q[0] - 4, q[1] - 4, w + 8, ls.length * sz * 1.2 + 8); }
      ls.forEach((l, k) => { g.lineWidth = Math.max(2, sz / 6); g.strokeStyle = lumi(m.c || '#e03131') > 0.6 ? 'rgba(0,0,0,.65)' : 'rgba(255,255,255,.85)'; g.strokeText(l, q[0], q[1] + k * sz * 1.2); g.fillStyle = m.c || '#e03131'; g.fillText(l, q[0], q[1] + k * sz * 1.2); });
    }
    if (m.t === 'rect' && m.q && m.q.length === 4) {
      const Q = m.q.map(S), rr = C.rects.find(x => x.m === m), col = '#40c057';
      if (rr && rr.Hi && o.view) {   // Raster der entzerrten Fläche (zur Kontrolle)
        const w = mv(m.w), h = mv(m.h), st = Math.max(w, h) > 3 ? 0.5 : Math.max(w, h) > 1.2 ? 0.25 : 0.1;
        g.beginPath();
        for (let x = st; x < w - 1e-6; x += st) { const a = S(applyH(rr.Hi, [x, 0])), b = S(applyH(rr.Hi, [x, h])); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
        for (let y = st; y < h - 1e-6; y += st) { const a = S(applyH(rr.Hi, [0, y])), b = S(applyH(rr.Hi, [w, y])); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
        g.strokeStyle = 'rgba(64,192,87,.45)'; g.lineWidth = 1; g.stroke();
      }
      g.beginPath(); Q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
      g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = o.small ? 2 : 4; g.stroke();
      g.strokeStyle = isSel ? '#1c6fd1' : col; g.lineWidth = o.small ? 1 : 2; g.setLineDash(o.small ? [] : [8, 5]); g.stroke(); g.setLineDash([]);
      if (!o.small) {
        [['w', 0, 1], ['h', 1, 2]].forEach(([k, i, j]) => {
          const a = Q[i], b = Q[j], mm = lerp(a, b, .5), n = norm([b[1] - a[1], a[0] - b[0]]), v = mv(m[k]), isAct = act === 'p:' + ph.id + ':' + m.id + ':' + k;
          pvLabel(g, (k === 'w' ? 'B ' : 'H ') + (v != null ? fmtM(v) : '?'), mm[0] - n[0] * 16, mm[1] - n[1] * 16, {size: 12, bg: isAct ? '#fff1e8' : 'rgba(255,255,255,.92)', border: isAct ? '#e8590c' : null, color: v != null ? '#2b8a3e' : '#868e96', rot: readableRot(b[0] - a[0], b[1] - a[1])});
        });
      }
    }
    if (m.t === 'line') {
      const A = S(m.a), B = S(m.b), v = C.val[m.id] || {}, path = 'p:' + ph.id + ':' + m.id + ':len', isAct = act === path;
      const col = isAct ? '#e8590c' : isSel ? '#1c6fd1' : v.st === 'meas' ? '#4dabf7' : '#ffd43b';
      const d = norm(sub(B, A)), n = [-d[1], d[0]], tk = o.small ? 3 : 7;
      g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]);
      [A, B].forEach(p => { g.moveTo(p[0] + n[0] * tk, p[1] + n[1] * tk); g.lineTo(p[0] - n[0] * tk, p[1] - n[1] * tk); });
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = o.small ? 2.5 : 5; g.stroke();
      g.strokeStyle = col; g.lineWidth = o.small ? 1.2 : 2.4; g.stroke();
      if (!o.small || dist(A, B) > 40) {
        const mm = lerp(A, B, .5), txt = v.st === 'meas' ? fmtM(v.v) + ' m' : v.st === 'calc' ? '≈' + fmt(v.v, 2) + ' m' : '?';
        pvLabel(g, txt, mm[0] + n[0] * (o.small ? 8 : 16), mm[1] + n[1] * (o.small ? 8 : 16), {size: o.small ? 9 : 13, italic: v.st === 'calc', weight: v.st === 'meas' ? 700 : 600,
          color: v.st === 'meas' ? '#1864ab' : v.st === 'calc' ? '#5c3c00' : '#868e96', bg: isAct ? '#fff1e8' : 'rgba(255,255,255,.92)', border: isAct ? '#e8590c' : null, rot: readableRot(B[0] - A[0], B[1] - A[1])});
      }
    }
  });
  // Griffe der gewählten Markierung
  const sm = o.sel && pvMark(ph, o.sel);
  if (sm && o.view) pvHandles(ph, sm).forEach(hd => { const p = S(hd.p); g.beginPath(); g.arc(p[0], p[1], 9, 0, 7); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill(); g.strokeStyle = '#1c6fd1'; g.lineWidth = 2.5; g.stroke(); });
  g.restore();
}
function pvHandles(ph, m) {
  if (m.t === 'line') return [{p: m.a, k: 'a'}, {p: m.b, k: 'b'}];
  if (m.t === 'rect') return m.q.map((p, i) => ({p, k: i}));
  if (m.t === 'text') return [{p: m.p, k: 'p'}];
  return [];
}

let pvQueued = false;
function pvDraw() { if (!pvQueued) { pvQueued = true; requestAnimationFrame(() => { pvQueued = false; pvDrawNow(); }); } }
function pvResize(force) {
  const rc = pvEl.getBoundingClientRect();
  if (!force && rc.width === PV.W && rc.height === PV.H) return;
  PV.W = rc.width; PV.H = rc.height; pvc.width = Math.round(rc.width * DPR); pvc.height = Math.round(rc.height * DPR);
}
function pvFit() {
  const ph = pvPhoto(); if (!ph) return;
  pvResize(); const m = 24, s = Math.min((PV.W - 2 * m) / ph.iw, (PV.H - 2 * m - 40) / ph.ih);
  PV.T = {s, ox: (PV.W - ph.iw * s) / 2, oy: (PV.H - ph.ih * s) / 2 + 10};
}
const pvS = p => [PV.T.ox + p[0] * PV.T.s, PV.T.oy + p[1] * PV.T.s];
const pvI = q => [(q[0] - PV.T.ox) / PV.T.s, (q[1] - PV.T.oy) / PV.T.s];
function pvDrawNow() {
  const ph = pvPhoto(); if (!ph) return;
  pvResize();
  pg.setTransform(DPR, 0, 0, DPR, 0, 0);
  pg.fillStyle = '#2a2a2d'; pg.fillRect(0, 0, PV.W, PV.H);
  const im = photoImage(ph.id, true), T = PV.T;
  if (im) pg.drawImage(im, T.ox, T.oy, ph.iw * T.s, ph.ih * T.s);
  else { pg.fillStyle = '#3a3a3e'; pg.fillRect(T.ox, T.oy, ph.iw * T.s, ph.ih * T.s); pvLabel(pg, photoMissing(ph.id) ? 'Bild fehlt (nur in der Projektdatei?)' : 'Bild lädt …', PV.W / 2, PV.H / 2, {color: '#ddd', weight: 500}); }
  drawMarks(pg, ph, T, {sel: PV.sel, view: true});
  // laufende Eingabe
  const t = PV.tmp;
  if (t && t.kind === 'line' && t.b) { const A = pvS(t.a), B = pvS(t.b); pg.beginPath(); pg.moveTo(A[0], A[1]); pg.lineTo(B[0], B[1]); pg.strokeStyle = 'rgba(0,0,0,.6)'; pg.lineWidth = 5; pg.stroke(); pg.strokeStyle = '#ffd43b'; pg.lineWidth = 2.4; pg.stroke(); }
  if (t && t.kind === 'pen' && t.pts.length > 1) { pg.beginPath(); t.pts.map(pvS).forEach((p, i) => i ? pg.lineTo(p[0], p[1]) : pg.moveTo(p[0], p[1])); pg.strokeStyle = PV.color; pg.lineWidth = Math.max(1.2, t.w * T.s); pg.lineCap = 'round'; pg.lineJoin = 'round'; pg.stroke(); }
  if (t && t.kind === 'rect') {
    const Q = t.pts.concat(t.hover ? [t.hover] : []).map(pvS);
    pg.beginPath(); Q.forEach((p, i) => i ? pg.lineTo(p[0], p[1]) : pg.moveTo(p[0], p[1])); if (Q.length === 4) pg.closePath();
    pg.strokeStyle = '#40c057'; pg.lineWidth = 2; pg.setLineDash([8, 5]); pg.stroke(); pg.setLineDash([]);
    Q.forEach((p, i) => { pg.beginPath(); pg.arc(p[0], p[1], i === 0 ? 8 : 6, 0, 7); pg.fillStyle = '#40c057'; pg.fill(); pg.strokeStyle = '#fff'; pg.lineWidth = 1.5; pg.stroke(); });
  }
  if (PV.loupe && im) pvDrawLoupe(im, PV.loupe);
}
// Lupe: vergrößerter Ausschnitt über dem Finger, damit Punkte genau sitzen
function pvDrawLoupe(im, ip) {
  const ph = pvPhoto(), q = pvS(ip), R = 62, z = Math.max(3, PV.T.s * 3) / PV.T.s, cx = clamp(q[0] - 70, R + 4, PV.W - R - 4), cy = q[1] - 110 < R + 4 ? q[1] + 110 : q[1] - 110;
  pg.save(); pg.beginPath(); pg.arc(cx, cy, R, 0, 7); pg.fillStyle = '#222'; pg.fill(); pg.clip();
  const s = PV.T.s * z;
  pg.drawImage(im, cx - ip[0] * s, cy - ip[1] * s, ph.iw * s, ph.ih * s);
  drawMarks(pg, ph, {s, ox: cx - ip[0] * s, oy: cy - ip[1] * s}, {small: false});
  pg.restore();
  pg.beginPath(); pg.arc(cx, cy, R, 0, 7); pg.strokeStyle = '#fff'; pg.lineWidth = 3; pg.stroke();
  pg.beginPath(); pg.moveTo(cx - 12, cy); pg.lineTo(cx + 12, cy); pg.moveTo(cx, cy - 12); pg.lineTo(cx, cy + 12); pg.strokeStyle = '#e03131'; pg.lineWidth = 1.5; pg.stroke();
}
window.addEventListener('resize', () => { if (pvOpen()) { pvResize(true); pvDraw(); } });

/* ---------- Eingabe ---------- */
const pvPos = e => { const rc = pvc.getBoundingClientRect(); return [e.clientX - rc.left, e.clientY - rc.top]; };
function pvHit(ph, q) {   // Markierung unter dem Finger (oben zuerst)
  const ms = ph.marks || [];
  for (let k = ms.length - 1; k >= 0; k--) {
    const m = ms[k];
    if (m.t === 'line' && segDist(q, pvS(m.a), pvS(m.b)).d < 14) return m;
    if (m.t === 'rect') { const Q = m.q.map(pvS); if (Q.some((a, i) => segDist(q, a, Q[(i + 1) % 4]).d < 12)) return m; }
    if (m.t === 'pen') { const S2 = m.pts.map(pvS); for (let i = 0; i < S2.length - 1; i++) if (segDist(q, S2[i], S2[i + 1]).d < 12) return m; }
    if (m.t === 'text') { const p = pvS(m.p), sz = m.size * PV.T.s; pg.font = '700 ' + sz + 'px -apple-system, Segoe UI, sans-serif'; const ls = String(m.text).split('\n'), w = Math.max(...ls.map(l => pg.measureText(l).width)); if (q[0] > p[0] - 8 && q[0] < p[0] + w + 8 && q[1] > p[1] - 8 && q[1] < p[1] + ls.length * sz * 1.2 + 8) return m; }
  }
  return null;
}
pvc.addEventListener('pointerdown', e => {
  e.preventDefault();
  try { pvc.setPointerCapture(e.pointerId); } catch (_) {}
  if (e.pointerType === 'pen') penSeen = true;
  const q = pvPos(e), ph = pvPhoto(); if (!ph) return;
  if (typeof QE !== 'undefined' && QE.path) closeQE();   // Schnellfeld schließt beim nächsten Antippen (wie im Grundriss)
  PV.ptrs.set(e.pointerId, q);
  if (PV.ptrs.size === 2) {
    if (PV.G && PV.G.kind === 'drag') commit();
    if (PV.tmp && PV.tmp.kind !== 'rect') PV.tmp = null;
    PV.loupe = null;
    const [a, b] = [...PV.ptrs.values()];
    PV.G = {kind: 'pinch', d0: Math.max(dist(a, b), 10), m0: lerp(a, b, .5), T0: {...PV.T}};
    pvDraw(); return;
  }
  if (PV.ptrs.size > 2) return;
  const fingerPans = e.pointerType === 'touch' && penSeen, ip = pvI(q);
  PV.G = {kind: 'press', q0: q, moved: false};
  if (PV.tool === 'select' || fingerPans) {
    const sm = PV.sel && pvMark(ph, PV.sel);
    const hd = sm && pvHandles(ph, sm).find(h => dist(pvS(h.p), q) < 20);
    if (hd && !(fingerPans && PV.tool !== 'select')) { PV.G = {kind: 'drag', m: sm, h: hd.k, q0: q, moved: false}; return; }
    PV.G.hit = PV.tool === 'select' ? pvHit(ph, q) : null;
    PV.G.pan = true;
    return;
  }
  if (PV.tool === 'line') { PV.tmp = {kind: 'line', a: ip, b: null}; PV.G.kind = 'tool'; }
  else if (PV.tool === 'pen') { PV.tmp = {kind: 'pen', pts: [ip], w: Math.max(2, Math.round(Math.hypot(ph.iw, ph.ih) * 0.0035))}; PV.G.kind = 'tool'; }
  else if (PV.tool === 'rect') { if (!PV.tmp || PV.tmp.kind !== 'rect') PV.tmp = {kind: 'rect', pts: []}; PV.tmp.hover = ip; PV.G.kind = 'tool'; PV.loupe = ip; }
  else if (PV.tool === 'erase') { PV.G.kind = 'erase'; pvEraseAt(q); }
  pvDraw();
});
pvc.addEventListener('pointermove', e => {
  if (!PV.ptrs.has(e.pointerId)) return;
  e.preventDefault();
  const q = pvPos(e), ph = pvPhoto(); if (!ph || !PV.G) return;
  PV.ptrs.set(e.pointerId, q);
  const G2 = PV.G, ip = pvI(q);
  if (G2.kind === 'pinch') {
    if (PV.ptrs.size < 2) return;
    const [a, b] = [...PV.ptrs.values()], m = lerp(a, b, .5), k = dist(a, b) / G2.d0, T0 = G2.T0;
    const s = clamp(T0.s * k, 0.02, 40);
    PV.T = {s, ox: m[0] - (G2.m0[0] - T0.ox) * s / T0.s, oy: m[1] - (G2.m0[1] - T0.oy) * s / T0.s};
    pvDraw(); return;
  }
  if (G2.kind === 'press') {
    if (dist(q, G2.q0) < 7) return;
    G2.moved = true;
    if (G2.pan) {
      const sm = G2.hit && G2.hit.id === PV.sel ? G2.hit : null;   // erst wählen, dann ziehen
      PV.G = sm ? {kind: 'move', m: sm, i0: pvI(G2.q0), base: JSON.parse(JSON.stringify(sm))} : {kind: 'pan', q0: G2.q0, T0: {...PV.T}};
    }
  }
  const g2 = PV.G;
  if (g2.kind === 'pan') { PV.T.ox = g2.T0.ox + q[0] - g2.q0[0]; PV.T.oy = g2.T0.oy + q[1] - g2.q0[1]; pvDraw(); return; }
  if (g2.kind === 'move') {
    const d = sub(ip, g2.i0), m = g2.m, b = g2.base;
    if (m.t === 'line') { m.a = add(b.a, d); m.b = add(b.b, d); }
    if (m.t === 'rect') m.q = b.q.map(p => add(p, d));
    if (m.t === 'pen') m.pts = b.pts.map(p => add(p, d));
    if (m.t === 'text') m.p = add(b.p, d);
    pvDraw(); return;
  }
  if (g2.kind === 'drag') {
    const m = g2.m, p = pvClampImg(ip);
    if (m.t === 'line') m[g2.h] = p; else if (m.t === 'rect') m.q[g2.h] = p; else if (m.t === 'text') m.p = p;
    g2.moved = true; PV.loupe = m.t === 'text' ? null : p; pvDraw(); return;
  }
  if (g2.kind === 'tool' && PV.tmp) {
    const t = PV.tmp;
    if (t.kind === 'line') { t.b = pvClampImg(ip); PV.loupe = t.b; }
    if (t.kind === 'pen') { if (dist(pvS(t.pts[t.pts.length - 1]), q) > 2) t.pts.push(ip); }
    if (t.kind === 'rect') { t.hover = pvClampImg(ip); PV.loupe = t.hover; }
    pvDraw(); return;
  }
  if (g2.kind === 'erase') pvEraseAt(q);
}, {passive: false});
const pvClampImg = p => { const ph = pvPhoto(); return [Math.round(clamp(p[0], 0, ph.iw) * 10) / 10, Math.round(clamp(p[1], 0, ph.ih) * 10) / 10]; };
function pvEnd(e, cancel) {
  const had = PV.ptrs.delete(e.pointerId); if (!had) return;
  const g2 = PV.G, ph = pvPhoto(); PV.loupe = null;
  if (!g2 || !ph) { pvDraw(); return; }
  if (g2.kind === 'pinch') { PV.G = PV.ptrs.size ? {kind: 'pan', q0: [...PV.ptrs.values()][0], T0: {...PV.T}} : null; return; }
  PV.G = null;
  if (g2.kind === 'press' && !g2.moved && !cancel) { pvTap(g2.q0, g2.hit); return; }
  if (g2.kind === 'move' || (g2.kind === 'drag' && g2.moved)) { commit(); renderAll(); return; }
  if (g2.kind === 'erase') { if (g2.erased) { commit(); renderAll(); } return; }
  if (g2.kind === 'tool' && PV.tmp) {
    const t = PV.tmp;
    if (cancel) { if (t.kind !== 'rect') PV.tmp = null; pvDraw(); return; }
    if (t.kind === 'line') {
      PV.tmp = null;
      if (!t.b || dist(pvS(t.a), pvS(t.b)) < 12) { pvDraw(); return; }
      const m = {id: uid(), t: 'line', a: pvClampImg(t.a), b: t.b, len: null};
      const C = pvCalc(ph), hasRef = C.rects.length || C.scale;
      ph.marks = (ph.marks || []).concat([m]); PV.sel = m.id;
      commit();
      if (!hasRef) { setActive('p:' + ph.id + ':' + m.id + ':len'); toast('Jetzt diese Strecke am Laser messen (oder rechts eintippen)'); }
      renderAll(); return;
    }
    if (t.kind === 'pen') {
      PV.tmp = null; if (t.pts.length < 2) { pvDraw(); return; }
      const pts = rdp(t.pts, 0.7 / PV.T.s).map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
      ph.marks = (ph.marks || []).concat([{id: uid(), t: 'pen', pts, c: PV.color, w: t.w}]); commit(); renderAll(); return;
    }
    if (t.kind === 'rect') {
      if (t.hover) t.pts.push(t.hover); t.hover = null;
      if (t.pts.length < 4) { renderAll(); return; }
      PV.tmp = null;
      const q = orderQuad(t.pts);
      if (Math.abs(polyArea(q)) < 100) { toast('Die vier Ecken liegen zu dicht beieinander'); renderAll(); return; }
      const m = {id: uid(), t: 'rect', q, w: null, h: null};
      ph.marks = (ph.marks || []).concat([m]); PV.sel = m.id; PV.tool = 'select';
      commit(); setActive('p:' + ph.id + ':' + m.id + ':w');
      toast('Bezug gesetzt. Jetzt Breite (obere Kante) und Höhe (rechte Kante) messen');
      renderAll(); return;
    }
  }
  pvDraw();
}
pvc.addEventListener('pointerup', e => pvEnd(e, false));
pvc.addEventListener('pointercancel', e => pvEnd(e, true));
pvc.addEventListener('wheel', e => {
  e.preventDefault();
  const q = pvPos(e), k = Math.exp(-e.deltaY * 0.0015), T = PV.T, s = clamp(T.s * k, 0.02, 40);
  PV.T = {s, ox: q[0] - (q[0] - T.ox) * s / T.s, oy: q[1] - (q[1] - T.oy) * s / T.s}; pvDraw();
}, {passive: false});
async function pvTap(q, hit) {
  const ph = pvPhoto(); if (!ph) return;
  if (PV.tool === 'text') {
    const ex = pvHit(ph, q);
    if (ex && ex.t === 'text') { pvEditText(ex); return; }
    const t = await askText('Text auf dem Foto', ''); if (!t || !t.trim()) return;
    const m = {id: uid(), t: 'text', p: pvClampImg(pvI(q)), text: t, c: PV.color, size: Math.max(14, Math.round(ph.iw * 0.022))};
    ph.marks = (ph.marks || []).concat([m]); commit(); renderAll(); return;
  }
  // Auswahl
  PV.sel = hit ? hit.id : null;
  if (hit && hit.t === 'line') {
    const path = 'p:' + ph.id + ':' + hit.id + ':len'; if (UI.chip) { useChip(UI.chip, path); return; }
    // Zahl antippen (Mitte der Strecke): Schnellfeld wie in Grundriss und Schnitt, Laserwert landet dort
    if (typeof openQE === 'function' && dist(q, pvS(lerp(hit.a, hit.b, .5))) < 40) { UI.active = path; renderAll(); openQE(path, q); return; }
  }
  renderAll();
}
function pvEraseAt(q) {
  const ph = pvPhoto(), before = (ph.marks || []).length;
  ph.marks = (ph.marks || []).filter(m => !((m.t === 'pen' || m.t === 'text') && pvHit({marks: [m]}, q)));
  if (ph.marks.length !== before) { if (PV.G) PV.G.erased = true; pvDraw(); }
}
