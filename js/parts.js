/* MessApp – Einbauten im Raum, Dachflächenfenster, Außenräume (ab 0.7)
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).

   Einbau (r.parts): Rechteck im Raum, ausgerichtet an einer Bezugswand (wall).
     x  Abstand längs der Wand ab Ecke ref ('a' = Wandanfang, 'b' = Wandende) bis zur nahen Kante
     d  Abstand von der Wand (Innenseite) bis zur nahen Kante
     l  Länge längs der Wand, t Tiefe quer zur Wand
     h  Höhe (Wand, Stütze; leer = bis zur Decke), z0/z1 Höhe der Unterseite einer Schräge an den Enden
   Arten: wall (Innenwand, Vormauerung, Schornstein), col (Stütze, Pfeiler), slope (Schräge im Raum, z. B.
   Unterseite einer Treppe), void (Bodenöffnung: Treppenauge, Luftraum).
   Wirkung: Schrägen sind eine weitere Ebene der Decke (roof.js, wie eine Dachschräge, nur im Rechteck).
   Wände, Stützen und Bodenöffnungen werden von Fläche/Wohnfläche abgezogen (Stützen erst ab 0,1 m² und
   1,5 m Höhe, WoFlV § 3), Wände und Stützen auch vom Volumen.
   Dachfenster: Öffnung type 'roofwin' an einer Wand mit Schräge: Breite w, Länge in der Schräge h,
   Unterkante über Boden sill; liegt in der Dachfläche dieser Wand.
   Außenraum (r.outside): Balkon, Terrasse, Dachterrasse; ohne Decke und Volumen, Wohnfläche anteilig (r.outF). */
'use strict';

const PART_KINDS = {wall: 'Wand', col: 'Stütze', slope: 'Schräge', void: 'Bodenöffnung'};
const PART_RHINO = {wall: 'Innenwand', col: 'Stuetze', slope: 'Schraege', void: 'Bodenoeffnung'};
const PART_EST = {wall: {l: 1.0, t: 0.115}, col: {l: 0.24, t: 0.24}, slope: {l: 2.5, t: 1.0, z0: 0.3, z1: 2.4}, void: {l: 2.5, t: 1.0}};
const PART_COL = {wall: '#5f574c', col: '#5f574c', slope: '#2b8a3e', void: '#c2255c'};
const PART_NOTE = {
  wall: 'Innenwand, Vormauerung oder Schornstein. Zählt nicht zur Fläche (bei weniger als 1,5 m Höhe schon) und wird vom Volumen abgezogen.',
  col: 'Stütze oder Pfeiler. Wird nach WoFlV erst ab 0,1 m² Grundfläche und 1,5 m Höhe von der Fläche abgezogen, vom Volumen immer.',
  slope: 'Schräge im Raum, die kein Dach ist (z. B. Unterseite einer Treppe). Sie begrenzt die Höhe wie eine Dachschräge: Höhenlinien, Wohnfläche und Volumen berücksichtigen sie.',
  void: 'Treppenauge oder Luftraum. Zählt nicht zur Grundfläche und Wohnfläche; das Volumen darüber bleibt beim Raum.'};

/* ---------- Einbauten: Werte und Lage ---------- */
function partVals(pt) {
  const e = PART_EST[pt.kind] || PART_EST.col, v = k => or3(pt[k], pt[k + 'E'], e[k] != null ? e[k] : 0);
  const h = mv(pt.h) != null ? mv(pt.h) : pt.hE != null ? pt.hE : null;
  return {x: v('x'), d: Math.max(0, v('d')), l: Math.max(0.01, v('l')), t: Math.max(0.01, v('t')), h, z0: v('z0'), z1: v('z1'),
    est: {x: mv(pt.x) == null, d: mv(pt.d) == null, l: mv(pt.l) == null, t: mv(pt.t) == null, h: mv(pt.h) == null, z0: mv(pt.z0) == null, z1: mv(pt.z1) == null}};
}
function partGeom(r, pt) {
  const pv = partVals(pt), fr = wallFrame(r, pt.wall), g = fr.g;
  const s0 = pt.ref === 'b' ? g.L - pv.x - pv.l : pv.x, s1 = s0 + pv.l;
  const P0 = add(g.at(s0), mul(fr.inw, pv.d)), P1 = add(g.at(s1), mul(fr.inw, pv.d));
  const F = [P0, P1, add(P1, mul(fr.inw, pv.t)), add(P0, mul(fr.inw, pv.t))];
  return {pv, g, fr, s0, s1, F, area: pv.l * pv.t};
}
const partName = (r, pt) => PART_KINDS[pt.kind] + ' ' + ((r.parts || []).filter(x => x.kind === pt.kind).indexOf(pt) + 1);
const partOrder = pt => pt.kind === 'slope' ? ['l', 't', 'd', 'x', 'z0', 'z1'] : ['l', 't', 'd', 'x'];
// Ebene der Unterseite einer Schräge (steigt längs der Bezugswand von z0 nach z1)
function partPlane(pg, pt) {
  const {pv, g, s0} = pg, k = (pv.z1 - pv.z0) / pv.l;
  return {A: k * g.d[0], B: k * g.d[1], C: pv.z0 - k * (dot(g.a, g.d) + s0), part: pt.id};
}
// für roof.js: Schrägen als zusätzliche Ebenen im Rechteck
function partSlopes(r) {
  return (r.parts || []).filter(pt => pt.kind === 'slope' && pt.wall < r.walls.length).map(pt => { const pg = partGeom(r, pt); return {pt, F: pg.F, pl: partPlane(pg, pt)}; });
}
// Teil eines Polygons im konvexen Polygon F
function clipConvex(poly, F) {
  const Q = polyArea(F) < 0 ? F.slice().reverse() : F;
  let q = poly;
  Q.forEach((p, k) => { if (!q.length) return; const e = sub(Q[(k + 1) % Q.length], p); q = clipHalf(q, e[1], -e[0], e[0] * p[1] - e[1] * p[0]); });
  return okPoly(q);
}
// für roof.js: Abzüge von Fläche, Höhenbereichen und Volumen
function partDeduct(r, pcs, top) {
  const out = {area: 0, a1: 0, a15: 0, a2: 0, vol: 0, list: []};
  (r.parts || []).forEach(pt => {
    if (pt.kind === 'slope' || !(pt.wall < r.walls.length)) return;
    const pg = partGeom(r, pt), hh = pt.kind === 'void' ? Infinity : (pg.pv.h != null ? pg.pv.h : Infinity);
    const counts = pt.kind === 'void' || (hh > 1.5 && (pt.kind === 'wall' || pg.area > 0.1 + 1e-9));
    const s = {area: 0, a1: 0, a15: 0, a2: 0, vol: 0};
    pcs.forEach(pc => {
      const q = clipConvex(pc.poly, pg.F); if (!q) return;
      s.area += Math.abs(polyArea(q));
      [[1, 'a1'], [1.5, 'a15'], [2, 'a2']].forEach(([h, k]) => { s[k] += Math.abs(polyArea(regionAbove(q, pc.planes, top, h))); });
      if (pt.kind !== 'void') s.vol += facesVolume(envelopeFaces(q, pc.planes, Math.min(top, hh)));
    });
    if (counts) ['area', 'a1', 'a15', 'a2'].forEach(k => { out[k] += s[k]; });
    out.vol += s.vol;
    out.list.push({pt, area: s.area, counts, vol: s.vol});
  });
  return out;
}
// Höhe der Decke über der Mitte eines Einbaus (Schätzwert für „bis Decke“)
function partTopZ(r, pt) {
  const rf = roomRoof(r), pg = partGeom(r, pt), c = polyCentroidA(pg.F);
  const z = roofZ(rf, c, rf.pieces0);
  return isFinite(z) ? z : isFinite(rf.top) ? rf.top : roomH(r);
}
function partField(r, pt, b) {
  const nm = partName(r, pt), wn = wallName(r, pt.wall), ref = pt.ref || 'a', e = PART_EST[pt.kind] || {};
  const la = refLetter(r, pt.wall, 'a'), lb = refLetter(r, pt.wall, 'b');
  const L = {x: ['Abstand längs ab Ecke ' + refLetter(r, pt.wall, ref), 'Abstand ab Ecke ' + refLetter(r, pt.wall, ref)], d: ['Abstand von Wand ' + wn, 'Abstand von Wand'],
    l: ['Länge längs Wand ' + wn, 'Länge längs'], t: ['Tiefe quer zur Wand', 'Tiefe quer'], h: ['Höhe (leer = bis Decke)', 'Höhe'],
    z0: ['Unterseite: Höhe am Ende Richtung ' + la, 'Höhe Ende ' + la], z1: ['Unterseite: Höhe am Ende Richtung ' + lb, 'Höhe Ende ' + lb]}[b];
  if (!L) return null;
  if ((b === 'z0' || b === 'z1') && pt.kind !== 'slope') return null;
  if (b === 'h' && (pt.kind === 'slope' || pt.kind === 'void')) return null;
  return {kind: 'len', label: nm + ': ' + L[0], short: L[1], get: () => pt[b], set: m => { pt[b] = m; },
    est: () => pt[b + 'E'] != null ? pt[b + 'E'] : b === 'h' ? partTopZ(r, pt) : e[b] != null ? e[b] : b === 'x' || b === 'd' ? partVals(pt)[b] : null};
}
function partNextField(r, pt, cur) {
  const order = partOrder(pt), i = order.indexOf(cur);
  for (let k = i + 1; k < order.length; k++) { const p = 'e:' + r.id + ':' + pt.id + ':' + order[k]; if (field(p) && !field(p).get()) return p; }
  return null;
}

/* ---------- Einbauten anlegen, wählen, ziehen ---------- */
// Tipp mit Werkzeug „Einbau“: Rechteck mittig auf den Punkt, Bezug = nächste Wand und nächste Ecke
function addPartAt(r, w, kind) {
  const pts = solveRoom(r).pts, n = pts.length; let best = null;
  pts.forEach((a, i) => { const sd = segDist(w, a, pts[(i + 1) % n]); if (!best || sd.d < best.d) best = {i, d: sd.d}; });
  kind = kind || UI.partKind || 'col';
  const e = PART_EST[kind], fr = wallFrame(r, best.i), g = fr.g, s = dot(sub(w, g.a), g.d), dd = dot(w, fr.inw) - fr.c;
  const sn = v => snapOn() ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
  const ref = s < g.L / 2 ? 'a' : 'b', x = ref === 'a' ? s - e.l / 2 : g.L - s - e.l / 2;
  const pt = {id: uid(), kind, wall: best.i, ref, x: null, d: null, l: null, t: null, h: null, xE: Math.max(0, sn(x)), dE: Math.max(0, sn(dd - e.t / 2)), lE: e.l, tE: e.t};
  if (kind === 'slope') Object.assign(pt, {z0: null, z1: null, z0E: e.z0, z1E: e.z1});
  r.parts = r.parts || []; r.parts.push(pt);
  UI.room = r.id; UI.partKind = kind;
  if (UI.tool !== 'select') setTool('select');
  UI.sel = {kind: 'part', id: pt.id}; UI.active = 'e:' + r.id + ':' + pt.id + ':l';
  commit(); renderAll();
  toast(partName(r, pt) + ' gesetzt (Bezug Wand ' + wallName(r, pt.wall) + '). Art rechts wählen, dann Größe und Abstände messen.');
  return pt;
}
function partHit(r, p) {
  if (!(r.parts || []).length) return null;
  const w = s2w(p);
  for (let k = r.parts.length - 1; k >= 0; k--) {
    const pt = r.parts[k], pg = partGeom(r, pt), S = pg.F.map(w2s);
    if (UI.sel && UI.sel.kind === 'part' && UI.sel.id === pt.id && r.id === UI.room && dist(p, S[pt.ref === 'b' ? 3 : 2]) < 18) return {room: r.id, kind: 'part', id: pt.id, size: true};
    if (pointInPoly(w, pg.F) || S.some((a, j) => segDist(p, a, S[(j + 1) % 4]).d < 9)) return {room: r.id, kind: 'part', id: pt.id};
  }
  return null;
}
function startPartDrag(h, p0) {
  const r = roomById(h.room), pt = r && (r.parts || []).find(x => x.id === h.id); if (!pt) return null;
  const pg = partGeom(r, pt);
  if (h.size) {
    if (mv(pt.l) != null && mv(pt.t) != null) { toast('Länge und Tiefe sind gemessen (🔒). Zum Ändern einen Wert löschen.'); return null; }
    return {kind: 'dragPartSize', room: r.id, id: pt.id, w0: s2w(p0), l0: pg.pv.l, t0: pg.pv.t, g: pg.g, inw: pg.fr.inw};
  }
  const fx = mv(pt.x) != null, fd = mv(pt.d) != null;
  if (fx && fd) { toast('Lage ist gemessen (🔒). Zum Verschieben einen Abstand löschen.'); return null; }
  if (fx || fd) toast((fx ? 'Abstand längs' : 'Abstand von der Wand') + ' ist gemessen: ' + partName(r, pt) + ' wandert nur noch ' + (fx ? 'quer zur Wand' : 'längs der Wand') + '.');
  return {kind: 'dragPart', room: r.id, id: pt.id, w0: s2w(p0), x0: pg.pv.x, d0: pg.pv.d, g: pg.g, inw: pg.fr.inw, fx, fd};
}
function partDragMove(p) {
  const r = roomById(G.room), pt = r && (r.parts || []).find(x => x.id === G.id); if (!pt) return;
  const dw = sub(s2w(p), G.w0), sg = pt.ref === 'b' ? -1 : 1, sn = v => snapOn() ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
  if (G.kind === 'dragPartSize') {
    if (mv(pt.l) == null) pt.lE = clamp(sn(G.l0 + dot(dw, G.g.d) * sg), 0.02, 40);
    if (mv(pt.t) == null) pt.tE = clamp(sn(G.t0 + dot(dw, G.inw)), 0.02, 40);
    const pv = partVals(pt); G.lbl = {p: s2w(p), t: partName(r, pt) + ' ≈' + fmt(pv.l, 2) + ' × ' + fmt(pv.t, 2) + ' m'};
  } else {
    if (!G.fx) pt.xE = Math.max(0, sn(G.x0 + dot(dw, G.g.d) * sg));
    if (!G.fd) pt.dE = Math.max(0, sn(G.d0 + dot(dw, G.inw)));
    const pv = partVals(pt); G.lbl = {p: s2w(p), t: 'längs ≈' + fmt(pv.x, 2) + ' · von Wand ≈' + fmt(pv.d, 2) + ' m'};
  }
  draw();
}

/* ---------- Einbauten zeichnen (Grundriss) ---------- */
function partDim(A, B, txt, col, fixed) {   // Maßlinie zwischen zwei Weltpunkten
  const a = w2s(A), b = w2s(B); if (dist(a, b) < 4) return;
  ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = col; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  [a, b].forEach(q => { ctx.beginPath(); ctx.arc(q[0], q[1], 2.5, 0, 7); ctx.fillStyle = col; ctx.fill(); });
  const m = lerp(a, b, .5);
  label(txt, m[0], m[1], {size: 10, weight: fixed ? 600 : 400, italic: !fixed, color: fixed ? col : '#8f8f94', bg: 'rgba(255,253,249,.92)', rot: readableRot(b[0] - a[0], b[1] - a[1])});
  ctx.restore();
}
function drawPartsPlan(r, selected) {
  (r.parts || []).forEach(pt => {
    if (!(pt.wall < r.walls.length)) return;
    const pg = partGeom(r, pt), pv = pg.pv, S = pg.F.map(w2s), g = pg.g, inw = pg.fr.inw;
    const isSel = selected && UI.sel && UI.sel.kind === 'part' && UI.sel.id === pt.id;
    const act = UI.active && UI.active.startsWith('e:' + r.id + ':' + pt.id + ':');
    const col = act ? '#e8590c' : isSel ? '#1c6fd1' : PART_COL[pt.kind];
    ctx.save();
    ctx.beginPath(); poly(S);
    if (pt.kind === 'wall' || pt.kind === 'col') {
      ctx.fillStyle = pv.h != null && pv.h <= 1.5 ? '#ebe7df' : '#d9d4ca'; ctx.fill();
      if (pt.kind === 'col') { ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[2][0], S[2][1]); ctx.moveTo(S[1][0], S[1][1]); ctx.lineTo(S[3][0], S[3][1]); ctx.strokeStyle = 'rgba(95,87,76,.55)'; ctx.lineWidth = 1; ctx.stroke(); }
      ctx.beginPath(); poly(S); ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.5 : 1.6; ctx.stroke();
    } else if (pt.kind === 'void') {
      ctx.fillStyle = 'rgba(194,37,92,.06)'; ctx.fill();
      ctx.setLineDash([7, 4]); ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.5 : 1.5; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[2][0], S[2][1]); ctx.moveTo(S[1][0], S[1][1]); ctx.lineTo(S[3][0], S[3][1]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    } else {   // Schräge: Pfeil steigt von z0 nach z1
      ctx.fillStyle = 'rgba(43,138,62,.08)'; ctx.fill();
      ctx.setLineDash([10, 3, 2, 3]); ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.5 : 1.5; ctx.stroke(); ctx.setLineDash([]);
      const lo = pv.z0 <= pv.z1, a = w2s(lerp(pg.F[lo ? 0 : 1], pg.F[lo ? 3 : 2], .5)), b = w2s(lerp(pg.F[lo ? 1 : 0], pg.F[lo ? 2 : 3], .5));
      const u = norm(sub(b, a)), A2 = add(a, mul(u, 6)), B2 = sub(b, mul(u, 6));
      ctx.beginPath(); ctx.moveTo(A2[0], A2[1]); ctx.lineTo(B2[0], B2[1]); ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke();
      const nn = [-u[1], u[0]]; ctx.beginPath(); ctx.moveTo(B2[0], B2[1]); ctx.lineTo(B2[0] - u[0] * 9 + nn[0] * 5, B2[1] - u[1] * 9 + nn[1] * 5); ctx.lineTo(B2[0] - u[0] * 9 - nn[0] * 5, B2[1] - u[1] * 9 - nn[1] * 5); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      if (dist(a, b) > 50) {
        const lk = m => m && m.src === 'lock' ? '🔒' : '';
        const za = lo ? pt.z0 : pt.z1, zb = lo ? pt.z1 : pt.z0, va = lo ? pv.z0 : pv.z1, vb = lo ? pv.z1 : pv.z0;
        label((mv(za) != null ? lk(za) : '≈') + fmt(va, 2), a[0] + u[0] * 2, a[1] + u[1] * 2 + 12, {size: 10, weight: 600, color: mv(za) != null ? '#1c6fd1' : '#8f8f94', bg: 'rgba(255,253,249,.9)'});
        label((mv(zb) != null ? lk(zb) : '≈') + fmt(vb, 2), b[0] - u[0] * 2, b[1] - u[1] * 2 + 12, {size: 10, weight: 600, color: mv(zb) != null ? '#1c6fd1' : '#8f8f94', bg: 'rgba(255,253,249,.9)'});
      }
    }
    // Name
    const c = w2s(polyCentroidA(pg.F)), wpx = pv.l * V.s, tpx = pv.t * V.s;
    if (Math.min(wpx, tpx) > 22 && Math.max(wpx, tpx) > 60) label(partName(r, pt), c[0], c[1] - (pt.kind === 'slope' ? 10 : 0), {size: 10, weight: 700, color: col, bg: 'rgba(255,253,249,.85)'});
    else if (isSel || V.s > 60) { const q = sv2(inw); label(partName(r, pt), c[0] + q[0] * (tpx / 2 + 12), c[1] + q[1] * (tpx / 2 + 12), {size: 10, weight: 700, color: col, bg: 'rgba(255,253,249,.85)'}); }
    // Maße: feste immer, geschätzte bei gewähltem Einbau
    const show = k => isSel || act || (mv(pt[k]) != null);
    const txt = k => mv(pt[k]) != null ? (pt[k].src === 'lock' ? '🔒' : '') + fmtM(mv(pt[k])) : '≈' + fmt(pv[k], 2);
    const dc = mv(pt.x) != null || mv(pt.d) != null ? '#1c6fd1' : '#1c6fd1';
    const sm = (pg.s0 + pg.s1) / 2;
    if (show('d') && pv.d > 0.005) partDim(g.at(sm), add(g.at(sm), mul(inw, pv.d)), txt('d'), dc, mv(pt.d) != null);
    if (show('x')) { const sc = pt.ref === 'b' ? g.L : 0, se = pt.ref === 'b' ? pg.s1 : pg.s0, off = pv.d + pv.t / 2; if (Math.abs(se - sc) > 0.005) partDim(add(g.at(sc), mul(inw, off)), add(g.at(se), mul(inw, off)), txt('x'), dc, mv(pt.x) != null); }
    if (show('l') && wpx > 26) { const A = pg.F[3], B = pg.F[2], q = mul(inw, 14 / V.s); partDim(add(A, q), add(B, q), txt('l'), dc, mv(pt.l) != null); }
    if (show('t') && tpx > 26) { const sgn = pt.ref === 'b' ? -1 : 1, q = mul(g.d, sgn * 14 / V.s), A = pt.ref === 'b' ? pg.F[0] : pg.F[1], B = pt.ref === 'b' ? pg.F[3] : pg.F[2]; partDim(add(A, q), add(B, q), txt('t'), dc, mv(pt.t) != null); }
    if (isSel && (mv(pt.l) == null || mv(pt.t) == null)) { const hp = S[pt.ref === 'b' ? 3 : 2]; ctx.beginPath(); ctx.arc(hp[0], hp[1], 8, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = SEL_COL; ctx.lineWidth = 2.5; ctx.stroke(); }
    ctx.restore();
  });
}

/* ---------- Einbauten: Seitenleiste ---------- */
function partCard(r, pt, sec) {
  const p = 'e:' + r.id + ':' + pt.id + ':', ref = pt.ref || 'a';
  let h = '<div class="card sel"><h3>' + esc(partName(r, pt)) + '<button class="btn" data-act="' + (sec ? 'sdesel' : 'desel') + '">✕</button></h3>';
  h += '<div class="row"><div class="seg wrap">' + Object.keys(PART_KINDS).map(k => '<button data-act="pkind:' + pt.id + ':' + k + '" class="' + (pt.kind === k ? 'on' : '') + '">' + PART_KINDS[k] + '</button>').join('') + '</div></div>';
  h += '<div class="row"><label>Bezugswand</label><select class="txt" style="width:120px" data-in="partWall" data-id="' + pt.id + '">' + r.walls.map((w, i) => '<option value="' + i + '"' + (i === pt.wall ? ' selected' : '') + '>' + wallName(r, i) + '</option>').join('') + '</select></div>';
  h += '<div class="row"><label>Abstand längs ab</label><div class="seg">' + ['a', 'b'].map(k => '<button data-act="pref:' + pt.id + ':' + k + '" class="' + (ref === k ? 'on' : '') + '">Ecke ' + refLetter(r, pt.wall, k) + '</button>').join('') + '</div></div>';
  h += fld(p + 'l') + fld(p + 't') + fld(p + 'd') + fld(p + 'x');
  if (pt.kind === 'wall' || pt.kind === 'col') h += fld(p + 'h');
  if (pt.kind === 'slope') h += fld(p + 'z0') + fld(p + 'z1');
  h += '<div class="note">' + PART_NOTE[pt.kind] + ' Abstände bis zur nahen Kante. Gewählt ziehen verschiebt, der Kreis an der Ecke ändert die Größe (nur Schätzwerte).</div>';
  h += '<div class="btns"><button class="btn dng" data-act="delPart:' + pt.id + '">Löschen</button></div></div>';
  return h;
}
function partListHtml(r) {
  const ps = r.parts || [];
  let h = '<div class="card">' + foldHead('parts', 'Einbauten (Wände, Stützen, Schrägen, Öffnungen im Boden)', ps.length, '<button class="btn sm" data-tool="part">+ Einbau</button>');
  if (UI.unfold.parts) h += ps.length ? '<div class="list">' + ps.map(pt => { const pv = partVals(pt); return '<div class="it pick" data-pick="part:' + pt.id + '"><span class="k">' + esc(partName(r, pt)) + ' · Wand ' + wallName(r, pt.wall) + '</span><span>' + (pv.est.l || pv.est.t ? '≈' : '') + fmt(pv.l, 2) + ' × ' + fmt(pv.t, 2) + '</span></div>'; }).join('') + '</div>'
    : '<div class="note">Werkzeug „Einbau“ wählen und in den Raum tippen: Innenwand, Stütze, Schräge (z. B. unter der Treppe) oder Bodenöffnung (Treppenauge, Luftraum).</div>';
  return h + '</div>';
}
// Aktionen aus der Seitenleiste; true = erledigt
function partAct(k, x, y, r) {
  if (!r) return false;
  const pt = (r.parts || []).find(q => q.id === x);
  if (k === 'pkind' && pt) {
    const old = PART_EST[pt.kind], ne = PART_EST[y];
    ['l', 't'].forEach(q => { if (mv(pt[q]) == null && (pt[q + 'E'] == null || Math.abs(pt[q + 'E'] - old[q]) < 1e-9)) pt[q + 'E'] = ne[q]; });
    if (y === 'slope') { if (pt.z0E == null) pt.z0E = ne.z0; if (pt.z1E == null) pt.z1E = ne.z1; }
    pt.kind = y; UI.partKind = y; commit(); renderAll(); return true;
  }
  if (k === 'pref' && pt) {
    if ((pt.ref || 'a') !== y) {
      const pg = partGeom(r, pt), nx = y === 'a' ? pg.s0 : pg.g.L - pg.s1;
      if (mv(pt.x) != null) { pt.x = M(Math.round(nx * 1000) / 1000, pt.x.src); toast('Abstand auf Ecke ' + refLetter(r, pt.wall, y) + ' umgerechnet'); }
      pt.xE = Math.round(nx * 1000) / 1000; pt.ref = y;
    }
    commit(); renderAll(); return true;
  }
  if (k === 'delPart') {
    r.parts = (r.parts || []).filter(q => q.id !== x);
    if (UI.active && UI.active.startsWith('e:' + r.id + ':' + x + ':')) UI.active = null;
    if (UI.sel && UI.sel.kind === 'part') UI.sel = null; if (UI.ssel && UI.ssel.kind === 'part') UI.ssel = null;
    commit(); renderAll(); return true;
  }
  if (k === 'routside') { r.outside = y === '1'; if (r.outside && !r.outF) r.outF = 0.25; commit(); renderAll(); return true; }
  if (k === 'routf') { r.outF = +y; commit(); renderAll(); return true; }
  return false;
}
function partWallChange(r, id, v) {
  const pt = (r.parts || []).find(q => q.id === id); if (!pt) return;
  const c = polyCentroidA(partGeom(r, pt).F), pv = partVals(pt);
  pt.wall = v; const fr = wallFrame(r, v), g = fr.g, s = dot(sub(c, g.a), g.d), dd = dot(c, fr.inw) - fr.c;
  const xa = s - pv.l / 2; pt.xE = Math.round(Math.max(0, pt.ref === 'b' ? g.L - xa - pv.l : xa) * 1000) / 1000; pt.dE = Math.round(Math.max(0, dd - pv.t / 2) * 1000) / 1000;
  if (mv(pt.x) != null || mv(pt.d) != null) { pt.x = null; pt.d = null; toast('Neue Bezugswand: Abstände bitte neu messen.'); }
  commit(); renderAll();
}

/* ---------- Einbauten und Dachfenster im Schnitt ---------- */
function drawPartsSection(r, pr, D) {
  const {ln, W} = pr, {X, Z, tlab} = D;
  const hitT = F => {   // Strecke des Schnitts im konvexen Polygon
    const Q = polyArea(F) < 0 ? F.slice().reverse() : F; let t0 = 0, t1 = W;
    for (let k = 0; k < Q.length; k++) {
      const a = Q[k], b = Q[(k + 1) % Q.length], e = sub(b, a), nIn = [-e[1], e[0]];   // innen links
      const f0 = dot(sub(ln.S, a), nIn), fu = dot(ln.u, nIn);
      if (Math.abs(fu) < 1e-12) { if (f0 < 0) return null; continue; }
      const t = -f0 / fu; if (fu > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    }
    return t1 - t0 > 1e-4 ? [t0, t1] : null;
  };
  (r.parts || []).forEach(pt => {
    if (pt.kind === 'slope' || !(pt.wall < r.walls.length)) return;
    const pg = partGeom(r, pt), iv = hitT(pg.F); if (!iv) return;
    const [ta, tb] = iv, own = {kind: 'part', id: pt.id}, sel = UI.ssel && UI.ssel.kind === 'part' && UI.ssel.id === pt.id, col = sel ? SEL_COL : PART_COL[pt.kind];
    ctx.save();
    if (pt.kind === 'void') {
      ctx.fillStyle = '#fffdf9'; ctx.fillRect(X(ta), Z(0) - 1, (tb - ta) * D.s, 0.22 * D.s + 2);
      ctx.setLineDash([6, 4]); ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.strokeRect(X(ta), Z(0), (tb - ta) * D.s, 0.22 * D.s); ctx.setLineDash([]);
      label(partName(r, pt), X((ta + tb) / 2), Z(0) + 0.11 * D.s, {size: 10, weight: 700, color: col, bg: 'rgba(255,253,249,.9)'});
      secHits.push({own, poly: [[X(ta), Z(0)], [X(tb), Z(0)], [X(tb), Z(0) + 0.22 * D.s], [X(ta), Z(0) + 0.22 * D.s]], score: 2});
    } else {
      const zt = Math.min(pg.pv.h != null ? pg.pv.h : Infinity, segsEval(pr.prof, (ta + tb) / 2)), z1 = isFinite(zt) ? zt : pr.maxZ;
      const P4 = [[X(ta), Z(0)], [X(tb), Z(0)], [X(tb), Z(z1)], [X(ta), Z(z1)]];
      ctx.beginPath(); poly(P4); ctx.fillStyle = '#d9d4ca'; ctx.fill(); ctx.save(); ctx.clip();
      ctx.beginPath(); for (let k = -400; k < 400; k += 8) { ctx.moveTo(X(ta) + k, Z(0)); ctx.lineTo(X(ta) + k + 400, Z(0) - 400); } ctx.strokeStyle = 'rgba(95,87,76,.35)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      ctx.beginPath(); poly(P4); ctx.strokeStyle = col; ctx.lineWidth = sel ? 2.5 : 1.5; ctx.stroke();
      if ((tb - ta) * D.s > 30) label(partName(r, pt), X((ta + tb) / 2), Z(z1 / 2), {size: 10, weight: 700, color: col, bg: 'rgba(255,253,249,.9)'});
      if (pg.pv.h != null) tlab((pg.pv.est.h ? '≈' : '') + fmtM(pg.pv.h), X(tb) + 6, Z(z1) + 10, 'e:' + r.id + ':' + pt.id + ':h', own, pg.pv.est.h, 'left', '#1c6fd1', 11);
      secHits.push({own, poly: P4, score: 3});
    }
    ctx.restore();
  });
  // Schrägen: Beschriftung der Unterseite (die Linie selbst gehört zum Profil)
  pr.prof.forEach(sg => {
    if (!sg.pl || !sg.pl.part || (sg.t1 - sg.t0) * D.s < 30) return;
    const pt = (r.parts || []).find(q => q.id === sg.pl.part); if (!pt) return;
    const own = {kind: 'part', id: pt.id}, m = [(sg.t0 + sg.t1) / 2, (sg.z0 + sg.z1) / 2];
    label(partName(r, pt), X(m[0]), Z(m[1]) + 14, {size: 10, weight: 700, color: PART_COL.slope, bg: 'rgba(255,253,249,.9)'});
    secHits.push({own, a: [X(sg.t0), Z(sg.z0)], b: [X(sg.t1), Z(sg.z1)]});
  });
  // Dachfenster: in der Dachfläche, wo der Schnitt sie trifft
  r.openings.forEach(o => {
    if (o.type !== 'roofwin') return;
    const rg = roofWinGeom(r, o), iv = hitT(rg.Q); if (!iv) return;
    const segs = clipSegs(pr.prof0, iv[0], iv[1]); if (!segs.length) return;
    const own = {kind: 'opening', id: o.id}, sel = UI.ssel && UI.ssel.kind === 'opening' && UI.ssel.id === o.id;
    ctx.save(); ctx.lineCap = 'round';
    segs.forEach(sg => { ctx.beginPath(); ctx.moveTo(X(sg.t0), Z(sg.z0) + 3); ctx.lineTo(X(sg.t1), Z(sg.z1) + 3); ctx.strokeStyle = sel ? SEL_COL : '#1c7ed6'; ctx.lineWidth = 6; ctx.stroke(); secHits.push({own, a: [X(sg.t0), Z(sg.z0)], b: [X(sg.t1), Z(sg.z1)]}); });
    ctx.restore();
    const s0 = segs[0], A = [X(s0.t0), Z(s0.z0)];
    tlab(openingName(r, o) + ' UK ' + (mv(o.sill) == null ? '≈' : '') + fmtM(rg.z0), A[0], A[1] + 22, 'o:' + r.id + ':' + o.id + ':sill', own, mv(o.sill) == null, 'center', '#1c7ed6', 11);
  });
}

/* ---------- Dachflächenfenster ---------- */
function roofWinGeom(r, o) {
  const sp = openingSpan(r, o), fr = wallFrame(r, o.wall), rv = roofVals(r, o.wall);
  const segs = rv ? rv.segs : profileSegs(EST.hk, EST.slope, [], 0.5), e = EST.roofwin;
  const h = or3(o.h, null, e[1]);
  let zb = Math.max(or3(o.sill, o.sillE, e[2]), segs[0].z0), k = segs.findIndex(sg => sg.t > 1e-6 && (!isFinite(sg.d1) || segZ(sg, sg.d1) >= zb - 1e-9));
  if (k < 0) { k = segs.length - 1; zb = segZ(segs[k], segs[k].d0); }
  const sg0 = segs[k], db = sg0.t > 1e-6 ? Math.max(sg0.d0, sg0.d0 + (zb - sg0.z0) / sg0.t) : sg0.d0;
  let rem = h, d = db, j = k;
  while (j < segs.length) {
    const s = segs[j], c = Math.sqrt(1 + s.t * s.t), avail = isFinite(s.d1) ? (s.d1 - d) * c : Infinity;
    if (rem <= avail + 1e-9) { d += rem / c; break; }
    rem -= avail; d = s.d1; j++;
  }
  const dt = d, zt = profZ(segs, dt), z0 = profZ(segs, db), g = sp.g, inw = fr.inw;
  const at = (s, dd) => add(g.at(s), mul(inw, dd));
  const Q = [at(sp.s0, db), at(sp.s1, db), at(sp.s1, dt), at(sp.s0, dt)];
  return {sp, d0: db, d1: dt, z0, z1: zt, Q, Q3: [[...Q[0], z0], [...Q[1], z0], [...Q[2], zt], [...Q[3], zt]], roofKnown: !!rv, a: Math.atan(sg0.t) / DEG};
}
function drawRoofWinPlan(r, o, sp, isSel, act) {
  const rg = roofWinGeom(r, o), S = rg.Q.map(w2s), col = act ? '#e8590c' : isSel ? '#1c6fd1' : '#1c7ed6';
  ctx.save();
  ctx.beginPath(); poly(S); ctx.fillStyle = 'rgba(77,171,247,.14)'; ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.6 : 1.6; ctx.setLineDash([6, 3]); ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[2][0], S[2][1]); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
  const c = lerp(lerp(S[0], S[1], .5), lerp(S[2], S[3], .5), .5), w = mv(o.w), lk = m => m && m.src === 'lock' ? '🔒' : '';
  label(openingName(r, o), c[0], c[1] - 8, {size: 10, weight: 700, color: '#fff', bg: col});
  if (V.s > 35 || w != null) label((w != null ? lk(o.w) + fmtM(w) : '≈' + fmt(sp.w, 2)) + ' · UK ' + (mv(o.sill) != null ? lk(o.sill) + fmtM(rg.z0) : '≈' + fmt(rg.z0, 2)), c[0], c[1] + 10, {size: 10, weight: w != null ? 600 : 400, italic: w == null, color: w != null ? '#1c6fd1' : '#8f8f94', bg: 'rgba(255,253,249,.88)'});
  if (!rg.roofKnown) label('Wand ' + wallName(r, o.wall) + ' hat keine Schräge', c[0], c[1] + 26, {size: 10, color: '#d6336c', bg: 'rgba(255,253,249,.9)'});
  if (sp.locked && mv(o.pos.d) != null) dimAlongWall(sp.g, o.pos.ref === 'a' ? 0 : sp.g.L, o.pos.ref === 'a' ? sp.s0 : sp.s1, wallT(r, o.wall) + 14 / V.s, lk(o.pos.d) + fmtM(mv(o.pos.d)), '#1c6fd1');
  ctx.restore();
}
function roofWinHit(r, o, p) {
  const Q = roofWinGeom(r, o).Q, S = Q.map(w2s);
  return pointInPoly(s2w(p), Q) || S.some((a, j) => segDist(p, a, S[(j + 1) % 4]).d < 9);
}

/* ---------- 3D: Einbauten und Dachfenster ---------- */
function drawParts3D(r, line3) {
  (r.parts || []).forEach(pt => {
    if (!(pt.wall < r.walls.length)) return;
    const pg = partGeom(r, pt), F = pg.F;
    if (pt.kind === 'void') { if (line3(F.map(p => [p[0], p[1], 0.002]), true)) { ctx.fillStyle = 'rgba(194,37,92,.12)'; ctx.fill(); ctx.setLineDash([5, 4]); ctx.strokeStyle = PART_COL.void; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); } return; }
    if (pt.kind === 'slope') return;   // steckt im Raummodell
    const h = pg.pv.h != null ? pg.pv.h : partTopZ(r, pt);
    for (let k = 0; k < 4; k++) { const a = F[k], b = F[(k + 1) % 4]; if (line3([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], h], [a[0], a[1], h]], true)) { ctx.fillStyle = 'rgba(95,87,76,.16)'; ctx.fill(); ctx.strokeStyle = 'rgba(95,87,76,.7)'; ctx.lineWidth = 1; ctx.stroke(); } }
    if (line3(F.map(p => [p[0], p[1], h]), true)) { ctx.fillStyle = 'rgba(95,87,76,.28)'; ctx.fill(); ctx.stroke(); }
  });
}

/* ---------- Außenräume ---------- */
function outsideHtml(r) {
  const on = !!r.outside, f = r.outF || 0.25;
  let h = '<div class="row"><label>Art</label><div class="seg"><button data-act="routside:' + r.id + ':0" class="' + (on ? '' : 'on') + '">Innenraum</button><button data-act="routside:' + r.id + ':1" class="' + (on ? 'on' : '') + '">Außen</button></div></div>';
  if (on) h += '<div class="row"><label>Wohnfläche zählt</label><div class="seg"><button data-act="routf:' + r.id + ':0.25" class="' + (f === 0.25 ? 'on' : '') + '">1/4</button><button data-act="routf:' + r.id + ':0.5" class="' + (f === 0.5 ? 'on' : '') + '">1/2</button></div></div>' +
    '<div class="note">Balkon, Loggia, Terrasse oder Dachterrasse: ohne Decke und Volumen, Wohnfläche nach WoFlV in der Regel zu einem Viertel, höchstens zur Hälfte. Mit dem Innenraum über die gemeinsame Tür andocken.</div>';
  return h;
}
