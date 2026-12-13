/* MessApp – Bearbeiten in 3D (ab 0.10)
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).

   In der 3D-Ansicht ein Bauteil antippen: Es wird gewählt und hervorgehoben, rechts erscheint seine Karte
   (dieselbe wie im Grundriss) zum Messen und Eintippen. Dazu Knöpfe für den Sprung in den Grundriss,
   in einen Schnitt durch das Bauteil oder zum Anlegen eines solchen Schnitts. Kein freies Ziehen in 3D.

   Beim Zeichnen (draw_3d.js) merkt sich jede Fläche ihren Besitzer (own3). Ein Tipp schickt einen Strahl
   von der Kamera durch den Finger, sucht alle getroffenen Flächen und sortiert sie:
     Klasse 1: Bauteile im Raum (Fenster, Türen, Dachfenster, Einbauten, Objekte, Balken),
     Klasse 2: Dach- und Deckenflächen, Boden, Wände, deren Innenseite zur Kamera zeigt, Schnitte,
     Klasse 3: Wände, die man von außen sieht (sie sind fast durchsichtig).
   Innerhalb einer Klasse gewinnt die nächste Fläche. Nochmal an dieselbe Stelle tippen wählt die nächste. */
'use strict';

let PICK3 = [];       // Flächen der letzten 3D-Zeichnung: {room, own, cls, key, W (Welt), S (Bild)}
let OWN3 = null;      // Besitzer der gerade gezeichneten Flächen
let TAP3 = null;      // letzter Tipp in 3D (Bildpunkt) für „nochmal tippen = dahinter“
let TIP3 = false;     // Hinweis „nochmal tippen“ schon gezeigt

function key3(room, own) { return room + '|' + own.kind + ':' + (own.id != null ? own.id : own.i != null ? own.i : ''); }
function own3(r, own, cls) { OWN3 = r && own ? {room: r.id, own, cls: cls || 1} : null; }
function rec3(W, S) { if (OWN3) PICK3.push({room: OWN3.room, own: OWN3.own, cls: OWN3.cls, key: key3(OWN3.room, OWN3.own), W, S}); }

// Gewähltes Bauteil (aus UI.sel) als 3D-Besitzer
function sel3Own() {
  const s = UI.sel; if (!s || !UI.room) return null;
  if (s.kind === 'wall') return s.roof ? {kind: 'roof', i: s.i} : {kind: 'wall', i: s.i};
  if (s.kind === 'room') return s.top ? {kind: 'top'} : {kind: 'room'};
  if (['opening', 'part', 'beam', 'section'].includes(s.kind)) return {kind: s.kind, id: s.id};
  return null;
}
function sel3Key() { const o = sel3Own(); return o ? key3(UI.room, o) : null; }

// Auswahl in der Zeichnung hervorheben (nach allen Räumen gezeichnet)
function drawSel3D() {
  const k = sel3Key(); if (!k) return;
  ctx.save();
  PICK3.filter(e => e.key === k).forEach(e => {
    ctx.beginPath(); poly(e.S, true);
    ctx.fillStyle = 'rgba(232,89,12,.16)'; ctx.fill();
    ctx.strokeStyle = '#e8590c'; ctx.lineWidth = e.S.length === 4 ? 2 : 2.6; ctx.stroke();
  });
  ctx.restore();
}

/* ---------- Strahl und Treffer ---------- */
function ray3(p) {
  const B = camBasis(), foc = Math.min(CW, CH) * 1.1, a = (p[0] - CW / 2) / foc, b = (CH / 2 - p[1]) / foc;
  return {eye: B.eye, dir: [0, 1, 2].map(j => B.f[j] + B.rgt[j] * a + B.up[j] * b)};
}
function newell3(W) {
  const n = [0, 0, 0];
  for (let i = 0; i < W.length; i++) {
    const a = W[i], b = W[(i + 1) % W.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}
// Abstand Bildpunkt – Rand eines Polygons (für dünne oder schräg gesehene Flächen)
function edgeDist2(p, S) {
  let d = Infinity;
  for (let i = 0; i < S.length; i++) d = Math.min(d, segDist(p, S[i], S[(i + 1) % S.length]).d);
  return d;
}
// alle getroffenen Bauteile, sortiert (je Bauteil die beste Fläche)
function hits3(p) {
  const R = ray3(p), best = new Map();
  PICK3.forEach(e => {
    if (e.S.length < 3) return;
    if (!pointInPoly(p, e.S) && edgeDist2(p, e.S) > 6) return;
    const n = newell3(e.W), nl = Math.hypot(n[0], n[1], n[2]), dn = dot3(n, R.dir);
    let t;
    if (nl > 1e-9 && Math.abs(dn) > 0.02 * nl) t = dot3(n, [0, 1, 2].map(j => e.W[0][j] - R.eye[j])) / dn;
    else t = e.S.reduce((s, q) => s + q[2], 0) / e.S.length;   // von der Kante gesehen: mittlere Tiefe
    if (!(t > 0)) return;
    const pt = [0, 1, 2].map(j => R.eye[j] + R.dir[j] * t), sc = e.cls * 1e4 + t;
    const o = best.get(e.key); if (!o || o.sc > sc) best.set(e.key, {e, sc, pt});
  });
  return [...best.values()].sort((a, b) => a.sc - b.sc);
}

/* ---------- Tippen in 3D ---------- */
function tap3D(p) {
  const list = hits3(p);
  if (!list.length) { TAP3 = null; if (UI.sel) { UI.sel = null; UI.active = null; renderAll(); } return; }
  let k = 0;
  if (TAP3 && dist(TAP3, p) < 14) { const j = list.findIndex(h => h.e.key === sel3Key()); if (j >= 0) k = (j + 1) % list.length; }
  TAP3 = p.slice();
  pick3(list[k].e, list[k].pt);
  if (list.length > 1 && !TIP3) { TIP3 = true; toast('Nochmal an dieselbe Stelle tippen wählt das Teil dahinter.'); }
}
function pick3(e, pt) {
  const r = roomById(e.room); if (!r) return;
  if (r.floor !== UI.floor) { UI.floor = r.floor; if (UI.overlay === r.floor) UI.overlay = null; P.ui = {floor: UI.floor, overlay: UI.overlay}; scheduleSave(); }
  const o = e.own;
  if (!UI.panelOpen) { UI.panelOpen = true; setTimeout(resize, 0); }   // Karte muss sichtbar sein
  UI.room = r.id; UI.note = null; UI.msel = []; UI.photo = null; UI.hit3 = pt ? {key: e.key, pt} : null;
  if (o.kind === 'room' || o.kind === 'top') {
    UI.sel = o.kind === 'top' ? {kind: 'room', top: true} : {kind: 'room'};
    const hp = 'h:' + r.id; UI.active = o.kind === 'top' && field(hp) && !field(hp).get() ? hp : null;
    renderAll(); return;
  }
  if (o.kind === 'roof') {
    UI.sel = {kind: 'wall', i: o.i, roof: true};
    const hp = 'rf:' + r.id + ':' + o.i + ':hk'; UI.active = field(hp) && !field(hp).get() ? hp : null;
    renderAll(); return;
  }
  selectItem(r, o.kind === 'wall' ? {kind: 'wall', i: o.i} : {kind: o.kind, id: o.id});
}

/* ---------- Name und Lage des gewählten Bauteils ---------- */
function sel3Name(r, s) {
  if (s.kind === 'wall') return (s.roof ? 'Dach an Wand ' : 'Wand ') + wallName(r, s.i);
  if (s.kind === 'room') return s.top ? 'Decke' : 'Raum';
  if (s.kind === 'opening') { const o = r.openings.find(x => x.id === s.id); return o ? openingName(r, o) : ''; }
  if (s.kind === 'part') { const pt = (r.parts || []).find(x => x.id === s.id); return pt ? partName(r, pt) : ''; }
  if (s.kind === 'beam') { const bm = (r.beams || []).find(x => x.id === s.id); return bm ? beamName(r, bm) : ''; }
  if (s.kind === 'section') { const sc = r.sections.find(x => x.id === s.id); return sc ? 'Schnitt ' + sc.name : ''; }
  if (s.kind === 'corner') return 'Ecke ' + letter(s.i);
  if (s.kind === 'diag') return 'Diagonale';
  return '';
}
// Grundriss-Umriss des Bauteils (aus den gezeichneten Flächen)
function sel3Foot() {
  const k = sel3Key(); if (!k) return [];
  return PICK3.filter(e => e.key === k).map(e => e.W.map(q => [q[0], q[1]]));
}
function segSegDist(A, B, a, b) {
  const d1 = sub(B, A), d2 = sub(b, a), c = cross(d1, d2);
  if (Math.abs(c) > 1e-12) {
    const t = cross(sub(a, A), d2) / c, u = cross(sub(a, A), d1) / c;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.min(segDist(A, a, b).d, segDist(B, a, b).d, segDist(a, A, B).d, segDist(b, A, B).d);
}
function segHitsPoly(A, B, P2, tol) {
  if (P2.length >= 3 && Math.abs(polyArea(P2)) > 1e-6 && (pointInPoly(A, P2) || pointInPoly(B, P2) || pointInPoly(lerp(A, B, 0.5), P2))) return true;
  for (let k = 0; k < P2.length; k++) if (segSegDist(A, B, P2[k], P2[(k + 1) % P2.length]) < tol) return true;
  return false;
}
// Schnitte des Raums, die das Bauteil treffen (Raum und Decke: alle)
function sel3Sections(r, s) {
  if (s.kind === 'room' || s.kind === 'section') return s.kind === 'room' ? r.sections.slice() : [];
  const foot = sel3Foot();
  return r.sections.filter(sc => { const ln = sectionLine(r, sc); return ln && foot.some(P2 => segHitsPoly(ln.S, ln.E, P2, 0.03)); });
}
// Wand und Stelle für einen neuen Schnitt durch das Bauteil
function sel3NewSec(r, s) {
  const onWall = (w, pt) => { const g = wallGeom(r, w); return {wall: w, t: clamp(dot(sub(pt, g.a), g.d) / g.L, 0.05, 0.95)}; };
  const foot = sel3Foot().flat(), c = foot.length ? mul(foot.reduce((a, q) => add(a, q), [0, 0]), 1 / foot.length) : null;
  const hp = UI.hit3 && UI.hit3.key === sel3Key() ? [UI.hit3.pt[0], UI.hit3.pt[1]] : c;
  if (s.kind === 'wall') return hp ? onWall(s.i, hp) : {wall: s.i, t: 0.5};
  if (s.kind === 'opening') {
    const o = r.openings.find(x => x.id === s.id); if (!o) return null;
    const sp = openingSpan(r, o);   // Schnitt senkrecht zur Wand durch die Mitte der Öffnung
    return {wall: o.wall, t: clamp((sp.s0 + sp.w / 2) / sp.g.L, 0.02, 0.98)};
  }
  if (s.kind === 'part') { const pt = (r.parts || []).find(x => x.id === s.id); return pt && c ? onWall(pt.wall, c) : null; }
  if (s.kind === 'beam') { const bm = (r.beams || []).find(x => x.id === s.id); return bm && (hp || c) ? onWall(bm.wall, hp || c) : null; }
  return null;
}

/* ---------- Seitenleiste in 3D ---------- */
function panel3DSel() {
  const r = roomById(UI.room), s = UI.sel; if (!r || !s) return '';
  let card;
  if (s.kind === 'room') card = s.top ? topCard(r) : roomCard(r);
  else if (s.kind === 'wall' && s.roof) card = roofCard(r, s.i, false);
  else card = detailCard(r);
  if (!card) return '';
  const secs = sel3Sections(r, s), ns = sel3NewSec(r, s);
  let h = '<div class="card j3"><h3><span>' + esc(sel3Name(r, s)) + ' · ' + esc(r.name || 'Raum') + '</span><button class="btn" data-act="desel">✕</button></h3><div class="btns">';
  h += '<button class="btn" data-act="go3:plan">Im Grundriss</button>';
  if (s.kind === 'wall' && s.roof) h += '<button class="btn" data-act="sel3wall:' + s.i + '">Wand ' + wallName(r, s.i) + '</button>';
  secs.slice(0, 4).forEach(sc => { h += '<button class="btn" data-act="go3:sec:' + sc.id + '">Schnitt ' + esc(sc.name) + '</button>'; });
  if (ns) h += '<button class="btn" data-act="go3:newsec">+ Schnitt hier</button>';
  h += '<button class="btn" data-act="go3:zoom">Heranzoomen</button></div>';
  h += '<div class="note">Werte hier messen oder eintippen. Verschieben und Zeichnen im Grundriss oder Schnitt.</div></div>';
  return h + card;
}
// Was im Schnitt gewählt sein soll
function sel3Ssel(r, s) {
  if (s.kind === 'wall') return s.roof || wallRoof(r, s.i) ? {kind: 'roof', wall: s.i} : null;
  if (s.kind === 'room') return s.top ? {kind: 'top'} : null;
  if (s.kind === 'opening') { const o = r.openings.find(x => x.id === s.id); return o ? {kind: o.type === 'dormer' ? 'dormer' : 'opening', id: o.id} : null; }
  if (s.kind === 'beam' || s.kind === 'part') return {kind: s.kind, id: s.id};
  return null;
}
function act3(arg) {
  const r = roomById(UI.room), s = UI.sel; if (!r || !s) return;
  if (arg === 'zoom') {
    const k = sel3Key(), W = PICK3.filter(e => e.key === k).flatMap(e => e.W);
    if (!W.length) return;
    const lo = [0, 1, 2].map(j => Math.min(...W.map(q => q[j]))), hi = [0, 1, 2].map(j => Math.max(...W.map(q => q[j])));
    CAM.t = [0, 1, 2].map(j => (lo[j] + hi[j]) / 2);
    CAM.dist = clamp(Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 2.6 + 1.2, 1.5, 200);
    draw(); return;
  }
  CAM.keep = true;   // zurück in 3D: gleiche Ansicht
  if (arg === 'plan') {
    const foot = sel3Foot().flat();
    setView('plan');
    if (foot.length) {
      const S = foot.map(w2s), out = S.some(q => q[0] < 20 || q[1] < 20 || q[0] > CW - 20 || q[1] > CH - 20);
      if (out) { fitPlan(); const S2 = foot.map(w2s); if (S2.some(q => q[0] < 0 || q[1] < 0 || q[0] > CW || q[1] > CH)) { const c = mul(foot.reduce((a, q) => add(a, q), [0, 0]), 1 / foot.length); V.ox = CW / 2 - c[0] * V.s; V.oy = CH / 2 + c[1] * V.s; } }
    }
    renderAll(); return;
  }
  const ss = sel3Ssel(r, s);
  if (arg.startsWith('sec:')) { setView(arg); UI.ssel = ss; renderAll(); return; }
  if (arg === 'newsec') {
    const ns = sel3NewSec(r, s); if (!ns) return;
    addSection(r, ns.wall, ns.t, 90, {noRoof: true});
    if (ss) { UI.ssel = ss; renderAll(); }
  }
}
