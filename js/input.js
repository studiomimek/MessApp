/* MessApp – Eingabe: Stift, Finger, Maus
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   13  Eingabe: Stift, Finger, Maus
   ========================================================= */
const ptrs = new Map(), ptrType = new Map();
let G = null, penSeen = false, noteFlushT = null;
// Notiz-Striche: Speichern und volle Neuzeichnung erst nach einer kurzen Schreibpause (flüssige Handschrift)
function flushNotes() {
  if (!noteFlushT) return;
  clearTimeout(noteFlushT);
  if (TOOLSTATE && TOOLSTATE.kind === 'note') { noteFlushT = setTimeout(flushNotes, 400); return; }   // schreibt gerade weiter
  noteFlushT = null; commit(); renderActbar(); draw();
}
const cpos = e => { const rc = cv.getBoundingClientRect(); return [e.clientX - rc.left, e.clientY - rc.top]; };

const snapStep = () => curT().s > 140 ? 0.05 : 0.1;
const snapOn = () => P.settings.snap !== false;
const snapV = v => Math.round(v / snapStep()) * snapStep();
const snapPt = w => snapOn() ? (ghostSnapPt(w) || [snapV(w[0]), snapV(w[1])]) : w;
// Notiz unter dem Finger (oberste zuerst)
function noteAt(p) {
  const ns = floorNotes();
  for (let k = ns.length - 1; k >= 0; k--) {
    const nt = ns[k];
    if (nt.type === 'text') { if (textHit(nt, p)) return nt; continue; }
    const S = (nt.pts || []).map(w2s);
    for (let j = 0; j < S.length - 1; j++) if (segDist(p, S[j], S[j + 1]).d < 11) return nt;
    if (S.length === 1 && dist(S[0], p) < 11) return nt;
  }
  return null;
}
function hitPlan(p) {
  const rh = rotHandle(); if (rh && dist(p, rh.p) < 22) return {room: rh.room, kind: 'rot', what: rh.what, id: rh.id};
  const ph = photoHitPlan(p); if (ph) return ph;   // [Fotos] Fotos liegen über den Räumen
  const order = planRooms().sort((a, b) => (b.id === UI.room) - (a.id === UI.room));
  let inside = null;
  for (const r of order) {
    const sol = solveRoom(r), S = sol.pts.map(w2s), n = S.length, cur = r.id === UI.room;
    if (cur) for (let i = 0; i < n; i++) if (dist(S[i], p) < 20) return {room: r.id, kind: 'corner', i};
    // Fenster und Türen vor Gauben: ein Fenster in oder neben der Gaube bleibt antippbar
    let dorm = null;
    for (const o of r.openings) {
      const sp = openingSpan(r, o), A = w2s(sp.g.at(sp.s0)), B = w2s(sp.g.at(sp.s1)), C = lerp(A, B, .5);
      const inw = sv2(mul(sp.g.n, -1));
      if (o.type === 'roofwin') { if (roofWinHit(r, o, p)) return {room: r.id, kind: 'opening', id: o.id}; continue; }   // Dachfenster: in der Dachfläche
      if (o.type !== 'dormer') { if (segDist(p, A, B).d < 14 || dist(p, [C[0] + inw[0] * 18, C[1] + inw[1] * 18]) < 16) return {room: r.id, kind: 'opening', id: o.id}; }
      else if (!dorm && (segDist(p, A, B).d < 10 || segDist(p, w2s(add(sp.g.at(sp.s0 + sp.w / 2), mul(sp.g.n, -0.5))), C).d < 14)) dorm = {room: r.id, kind: 'opening', id: o.id};
    }
    if (dorm) return dorm;
    for (const s of r.sections) { const ln = sectionLine(r, s); if (ln && segDist(p, w2s(ln.S), w2s(ln.E)).d < 12) return {room: r.id, kind: 'section', id: s.id}; }
    const ph2 = partHit(r, p); if (ph2) return ph2;   // Einbauten (parts.js)
    const bh = beamHit(r, p); if (bh) return bh;
    for (const d of r.diags) if (d.a < n && d.b < n && segDist(p, S[d.a], S[d.b]).d < 12) return {room: r.id, kind: 'diag', id: d.id};
    let bw = -1, bd = 1e9, lbl = false;
    for (let i = 0; i < n; i++) {
      const d = segDist(p, S[i], S[(i + 1) % n]).d;
      // Wandmaß-Beschriftung liegt innen neben der Wand
      const a = sol.pts[i], b = sol.pts[(i + 1) % n], q = sv2(mul(outN(norm(sub(b, a))), -1)), m = lerp(S[i], S[(i + 1) % n], freeSpot(r, i, sol.lens[i]));
      const dl = dist(p, [m[0] + q[0] * 17, m[1] + q[1] * 17]);
      const dd = Math.min(d, dl < 22 ? 0 : 1e9);
      if (dd < bd) { bd = dd; bw = i; lbl = dl < 22; }
    }
    if (bd < 18) return {room: r.id, kind: 'wall', i: bw, lbl};
    if (!inside && pointInPoly(s2w(p), sol.pts)) inside = {room: r.id, kind: 'room'};
  }
  const nt = noteAt(p);
  if (nt) return {kind: 'note', id: nt.id};
  return inside;
}
// Pfette im Grundriss: Kanten (strichpunktiert) oder Fläche des Streifens
function beamHit(r, p) {
  if (!(r.beams || []).length) return null;
  const kh = kehlHit(r, p); if (kh) return kh;   // Balken quer (kehl.js)
  const rf = roomRoof(r), w = s2w(p);
  for (const st of rf.strips) {
    for (const dd of [st.d0, st.d1]) {
      const L = stripLine(rf.base, st.inw, st.c + dd);
      if (segInside(L.a, L.b, rf.base).some(([a, b]) => segDist(p, w2s(a), w2s(b)).d < 9)) return {room: r.id, kind: 'beam', id: st.bm.id};
    }
    const d = dot(w, st.inw) - st.c;
    if (d >= st.d0 && d <= st.d1 && pointInPoly(w, rf.base)) return {room: r.id, kind: 'beam', id: st.bm.id};
  }
  return null;
}
// Ist das getroffene Element schon gewählt? Nur dann lässt es sich ziehen (erst antippen, dann ziehen).
function hitIsSelected(h) {
  const s = UI.sel;
  if (h.kind === 'note') return UI.note === h.id;
  if (h.kind === 'rot') return true;
  if (h.room !== UI.room || !s) return false;
  const r = roomById(h.room), n = r.sketch.length;
  if (h.kind === 'corner') return (s.kind === 'corner' && s.i === h.i) || (s.kind === 'wall' && (s.i === h.i || (s.i + 1) % n === h.i)) || s.kind === 'room';
  if (h.kind === 'wall') return s.kind === 'wall' && s.i === h.i;
  if (h.kind === 'room') return s.kind === 'room';
  return s.kind === h.kind && s.id === h.id;
}
// Drehgriff am gewählten Raum bzw. Schnitt
function rotHandle() {
  if (UI.view !== 'plan' || UI.tool !== 'select' || !UI.sel) return null;
  const r = roomById(UI.room); if (!r || r.hidden || r.floor !== UI.floor) return null;
  if (UI.sel.kind === 'section') {
    const s = r.sections.find(x => x.id === UI.sel.id), ln = s && sectionLine(r, s); if (!ln) return null;
    const B = w2s(ln.E), u = sv2(ln.u); return {what: 'section', room: r.id, id: s.id, p: [B[0] + u[0] * 44, B[1] + u[1] * 44], c: B};
  }
  if (UI.sel.kind === 'room') {
    const pts = solveRoom(r).pts, S = pts.map(w2s), c = w2s(polyCentroid(pts)), ymin = Math.min(...S.map(q => q[1]));
    return {what: 'room', room: r.id, p: [c[0], ymin - 34], c};
  }
  return null;
}
function nearestWall(p, maxPx) {
  let best = null;
  const order = planRooms().sort((a, b) => (b.id === UI.room) - (a.id === UI.room));
  for (const r of order) {
    const sol = solveRoom(r), S = sol.pts.map(w2s), n = S.length;
    for (let i = 0; i < n; i++) { const sd = segDist(p, S[i], S[(i + 1) % n]); if (sd.d < maxPx && (!best || sd.d < best.d - 2)) best = {r, i, t: sd.t, d: sd.d}; }
    if (best && best.r === r) break;
  }
  return best;
}
function nearestCorner(p, maxPx, roomId) {
  let best = null;
  for (const r of P.rooms) {
    if ((roomId && r.id !== roomId) || r.hidden || r.floor !== UI.floor) continue;
    solveRoom(r).pts.forEach((q, i) => { const d = dist(w2s(q), p); if (d < maxPx && (!best || d < best.d)) best = {r, i, d}; });
  }
  return best;
}

cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  // Stift hat Vorrang: Handballen und Finger, die beim Schreiben aufliegen, brechen keinen Strich ab
  if (e.pointerType === 'touch' && [...ptrType.values()].includes('pen')) return;
  if (e.pointerType === 'pen' && [...ptrType.values()].some(t => t !== 'pen')) {
    [...ptrType.keys()].forEach(id => { if (ptrType.get(id) !== 'pen') { ptrs.delete(id); ptrType.delete(id); } });
    if (G && G.lp) clearTimeout(G.lp);
    if (G && /^drag|^rot/.test(G.kind)) commit();
    G = null; if (TOOLSTATE && ['stroke', 'note', 'nbox'].includes(TOOLSTATE.kind)) TOOLSTATE = null;
  }
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  if (e.pointerType === 'pen') penSeen = true;
  ptrType.set(e.pointerId, e.pointerType);
  if (actx && actx.state === 'suspended') actx.resume();
  const p = cpos(e);
  ptrs.set(e.pointerId, p);
  if (QE.path) closeQE();
  if (ptrs.size === 2) {
    if (TOOLSTATE && ['stroke', 'rect', 'section', 'note', 'nbox'].includes(TOOLSTATE.kind)) TOOLSTATE = null;
    if (G && /^drag|^rot/.test(G.kind)) { commit(); }
    const [a, b] = [...ptrs.values()];
    G = {kind: 'pinch', d0: Math.max(dist(a, b), 10), m0: lerp(a, b, .5), V0: {...V}, cam: {dist: CAM.dist, t: CAM.t.slice()}, sv: UI.view.startsWith('sec:') && SV[UI.view.slice(4)] ? {...SV[UI.view.slice(4)]} : null};
    draw(); return;
  }
  if (ptrs.size > 2) return;
  G = {kind: 'press', p0: p, moved: false, type: e.pointerType};
  if (UI.view === '3d') return;
  const sec = UI.view.startsWith('sec:');
  if (sec) G.sh = secHandles.reduce((best, h) => { const d = dist([h.x, h.y], p); return d < 24 && (!best || d < dist([best.x, best.y], p)) ? h : best; }, null);
  const fingerPans = e.pointerType === 'touch' && penSeen;
  if (UI.tool === 'select' && !sec && UI.view === 'plan') {   // Rahmen: lange drücken (Finger) oder mit dem Stift auf leerer Fläche ziehen
    G.msel = mselHit(p);
    if (!G.msel) { const p0 = p; G.lp = setTimeout(() => { if (G && G.kind === 'press' && !G.moved && ptrs.size === 1) { G = {kind: 'fence', a: s2w(p0), b: s2w(p0), moved: true}; draw(); } }, 420); }
  }
  if (UI.tool === 'select') { if (sec) { const nt = noteAt(p); G.hit = (typeof photoHitSection === 'function' && photoHitSection(p)) || (nt ? {kind: 'note', id: nt.id} : null); } else G.hit = hitPlan(p); }   // [Fotos] Fotos im Schnitt
  else if (UI.tool === 'movefloor' && !sec && e.button === 0) {
    G = {kind: 'dragFloor', p0: p, w0: s2w(p), moved: false,
      rooms: P.rooms.filter(r => r.floor === UI.floor && !r.dock).map(r => { rebaseSketch(r); return {r, base: r.sketch.map(q => q.slice())}; }),
      notes: floorNotes().map(nt => ({nt, base: nt.type === 'text' ? nt.p.slice() : nt.pts.map(q => q.slice())})),
      photos: floorPhotos().filter(ph => !ph.room || !roomById(ph.room)).map(ph => ({ph, base: photoCenter(ph).slice()}))};   // [Fotos] lose Fotos wandern mit
  }
  else if (UI.tool === 'note' && UI.noteMode === 'text') { /* Tippen legt Text an (onTap) */ }
  else if (UI.tool === 'note' && UI.noteMode === 'box' && !fingerPans && e.button === 0) {
    const bb = notesSelBox();
    if (bb && p[0] > bb[0] - 12 && p[0] < bb[2] + 12 && p[1] > bb[1] - 12 && p[1] < bb[3] + 12) G = {kind: 'dragNotes', p0: p, w0: s2w(p), list: notesBase(UI.notesSel)};
    else { TOOLSTATE = {kind: 'nbox', a: s2w(p), b: s2w(p)}; G.kind = 'tool'; }
  }
  else if (UI.tool === 'note' && !fingerPans && e.button === 0) {
    if (UI.noteMode === 'erase') { G.kind = 'erase'; eraseAt(p); }
    else {
      TOOLSTATE = {kind: 'note', pts: [s2w(p)]}; G.kind = 'tool';
      if (!inkDot(p, '#2b4c7e', 2.2)) draw();
    }
  }
  else if (!sec && ['sketch', 'rect', 'section'].includes(UI.tool) && !fingerPans && e.button === 0) {
    const w = s2w(p);
    TOOLSTATE = UI.tool === 'sketch' ? {kind: 'stroke', pts: [w]} : {kind: UI.tool, a: snapPt(w), b: null};
    G.kind = 'tool';
  }
});
cv.addEventListener('pointermove', e => {
  const p = cpos(e);
  if (!ptrs.has(e.pointerId)) {
    if (UI.view === 'plan' && UI.tool === 'corners' && TOOLSTATE && TOOLSTATE.kind === 'corners' && TOOLSTATE.pts.length) { TOOLSTATE.hover = snapCorner(s2w(p)); draw(); }
    if (UI.view === 'plan' && UI.tool === 'part' && TOOLSTATE && TOOLSTATE.kind === 'pwall' && TOOLSTATE.pts.length) { const r = roomById(TOOLSTATE.room); if (r) { TOOLSTATE.hover = snapPWall(r, s2w(p), TOOLSTATE.pts[TOOLSTATE.pts.length - 1]); draw(); } }
    return;
  }
  e.preventDefault();
  ptrs.set(e.pointerId, p);
  if (!G) return;
  if (G.kind === 'pinch') { if (ptrs.size >= 2) pinch(); return; }
  if (G.kind === 'erase') { eraseAt(p); return; }
  if (G.kind === 'dragFloor') {
    let d = sub(s2w(p), G.w0); if (snapOn()) d = ghostSnapMove(G.rooms.flatMap(x => x.base), d) || [snapV(d[0]), snapV(d[1])];
    G.moved = true;
    G.rooms.forEach(x => { x.r.sketch = x.base.map(q => add(q, d)); solveCache.delete(x.r.id); });
    P.rooms.filter(r => r.floor === UI.floor && r.dock).forEach(r => solveCache.delete(r.id));
    G.notes.forEach(x => { if (x.nt.type === 'text') x.nt.p = add(x.base, d); else x.nt.pts = x.base.map(q => add(q, d)); });
    (G.photos || []).forEach(x => setPhotoCenter(x.ph, add(x.base, d)));   // [Fotos]
    draw(); return;
  }
  if (G.kind === 'tool') {
    const w = s2w(p);
    if (TOOLSTATE.kind === 'stroke' || TOOLSTATE.kind === 'note') {
      // alle Zwischenpunkte des Stifts (iPad liefert sie gebündelt), nur das neue Stück auf die Strich-Ebene zeichnen
      const rc = cv.getBoundingClientRect(), evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const qs = (evs.length ? evs : [e]).map(ev => [ev.clientX - rc.left, ev.clientY - rc.top]);
      const note = TOOLSTATE.kind === 'note', col = note ? '#2b4c7e' : '#1c6fd1', lw = note ? 2.2 : 2.5;
      let ok = true;
      qs.forEach(q => {
        const last = w2s(TOOLSTATE.pts[TOOLSTATE.pts.length - 1]);
        if (dist(last, q) > 1.2) { TOOLSTATE.pts.push(s2w(q)); ok = inkSeg(last, q, col, lw) && ok; }
      });
      if (!ok) draw();
      return;
    }
    else if (TOOLSTATE.kind === 'nbox') TOOLSTATE.b = w;
    else TOOLSTATE.b = TOOLSTATE.kind === 'section' ? snapSectionEnd(TOOLSTATE.a, w) : snapPt(w);
    draw(); return;
  }
  if (G.kind === 'press') {
    if (dist(p, G.p0) < 7) return;
    G.moved = true;
    const h = G.hit, sel = h && UI.tool === 'select' && hitIsSelected(h);
    const pan = () => { G = {kind: 'pan', p0: G.p0, V0: {...V}}; };
    if (G.lp) clearTimeout(G.lp);
    if (UI.view === 'plan' && G.msel) { G = startMultiDrag(G.p0); }
    else if (UI.view === 'plan' && UI.tool === 'select' && G.type === 'pen' && !sel && !(h && h.kind === 'photo')) G = {kind: 'fence', a: s2w(G.p0), b: s2w(G.p0), moved: true};
    else if (UI.view === 'plan') {
      if (UI.tool === 'select' && h && h.kind === 'photo') G = startPhotoDrag(h, G.p0);   // [Fotos] erst wählen, dann ziehen
      else if (sel && h.kind === 'rot') {
        const r = roomById(h.room);
        if (h.what === 'room') {
          if (r.dock) { toast('Angedockter Raum: er dreht sich mit dem Nachbarraum'); pan(); }
          else { rebaseSketch(r); const c = polyCentroid(r.sketch); G = {kind: 'rotRoom', room: r.id, c, a0: vang(sub(s2w(G.p0), c)), base: r.sketch.map(q => q.slice())}; }
        } else G = {kind: 'rotSection', room: r.id, id: h.id};
      }
      else if (sel && h.kind === 'corner') startVertexDrag(roomById(h.room), h.i);
      else if (sel && h.kind === 'note') {
        const nt = P.notes.find(x => x.id === h.id);
        G = {kind: 'dragNote', nt, w0: s2w(G.p0), base: nt.type === 'text' ? nt.p.slice() : nt.pts.map(q => q.slice())};
      }
      else if (sel && h.kind === 'opening') {
        const r = roomById(h.room), o = r.openings.find(x => x.id === h.id), sp = openingSpan(r, o);
        if (sp.locked) { toast('Lage ist gemessen (🔒). Zum Verschieben den Abstand löschen.'); pan(); }
        else G = {kind: 'dragOpening', room: r.id, id: o.id, off: (sp.s0 + sp.w / 2) - dot(sub(s2w(G.p0), sp.g.a), sp.g.d)};
      }
      else if (sel && h.kind === 'section') {
        const r = roomById(h.room), s = r.sections.find(x => x.id === h.id), ln = sectionLine(r, s);
        if (s.pos.ref && mv(s.pos.d) != null) { toast('Lage des Schnitts ist gemessen (🔒).'); pan(); }
        else G = {kind: 'dragSection', room: r.id, id: s.id, off: ln.pos - dot(sub(s2w(G.p0), ln.g.a), ln.g.d)};
      }
      else if (sel && h.kind === 'part') { const g2 = startPartDrag(h, G.p0); if (g2) G = g2; else pan(); }
      else if (sel && h.kind === 'beam') {
        const r = roomById(h.room), bm = r.beams.find(x => x.id === h.id);
        if (mv(bm.x) != null) { toast('Abstand ' + (isCross(bm) ? 'des Balkens' : 'der Pfette') + ' ist gemessen. Zum Verschieben den Wert löschen.'); pan(); }
        else if (isCross(bm)) G = {kind: 'dragBeam', room: r.id, id: bm.id, w0: s2w(G.p0), x0: kehlVals(bm).x, inw: mul(wallGeom(r, bm.wall).d, bm.ref === 'b' ? -1 : 1), cross: true};   // längs der Wand
        else G = {kind: 'dragBeam', room: r.id, id: bm.id, w0: s2w(G.p0), x0: beamVals(bm).x, inw: wallFrame(r, bm.wall).inw};
      }
      else if (sel && h.kind === 'wall') {
        const r = roomById(h.room), n = r.walls.length, i = h.i;
        rebaseSketch(r);
        const fixed = [(i - 1 + n) % n, (i + 1) % n].filter(j => mv(r.walls[j].len) != null);
        if (fixed.length) toast('Hinweis: Wand ' + fixed.map(j => wallName(r, j)).join(' und ') + ' hat ein festes Maß – die Wand bleibt deshalb wo sie ist. Schloss lösen zum Verschieben.');
        G = {kind: 'dragWall', room: r.id, i, w0: s2w(G.p0), base: r.sketch.map(q => q.slice())};
      }
      else if (sel && h.kind === 'room' && roomById(h.room).dock) {
        const r = roomById(h.room);
        if (dockAnchor(r)) { toast('Lage ist über die gemeinsame Tür festgelegt'); pan(); }
        else { const pl = dockPlacement(r, solveLocal(r)); G = {kind: 'dragDock', room: r.id, w0: s2w(G.p0), e0: r.dock.e || 0, dp: pl ? pl.dp : [1, 0]}; }
      }
      else if (sel && h.kind === 'room') { const r = roomById(h.room); rebaseSketch(r); G = {kind: 'dragRoom', room: r.id, w0: s2w(G.p0), base: r.sketch.map(q => q.slice())}; }
      else pan();
    } else if (UI.view === '3d') G = {kind: 'orbit', p0: G.p0, yaw0: CAM.yaw, pitch0: CAM.pitch};
    else if (G.sh) G = {kind: 'dragSec', h: G.sh, p0: G.p0};
    else if (h && h.kind === 'photo' && typeof startPhotoDrag === 'function') G = startPhotoDrag(h, G.p0);   // [Fotos] im Schnitt
    else if (sel && h.kind === 'note') { const nt = P.notes.find(x => x.id === h.id); G = {kind: 'dragNote', nt, w0: s2w(G.p0), base: nt.type === 'text' ? nt.p.slice() : nt.pts.map(q => q.slice())}; }
    else { const T = SV[UI.view.slice(4)]; G = {kind: 'panSec', p0: G.p0, T0: T ? {...T} : null}; }
  }
  const dx = p[0] - (G.p0 ? G.p0[0] : 0), dy = p[1] - (G.p0 ? G.p0[1] : 0);
  if (G.kind === 'fence') { G.b = s2w(p); draw(); return; }
  if (G.kind === 'dragMulti') { dragMulti(p); return; }
  if (G.kind === 'pan') { V.ox = G.V0.ox + dx; V.oy = G.V0.oy + dy; draw(); }
  else if (G.kind === 'orbit') { CAM.yaw = G.yaw0 - dx * 0.008; CAM.pitch = clamp(G.pitch0 + dy * 0.008, -0.2, 1.5); draw(); }
  else if (G.kind === 'panSec' && G.T0) { const T = SV[UI.view.slice(4)]; if (T) { T.ox = G.T0.ox + dx; T.oy = G.T0.oy + dy; draw(); } }
  else if (G.kind === 'dragVertex') dragVertex(p);
  else if (G.kind === 'dragSec') dragSec(p);
  else if (G.kind === 'dragNote') {
    let d = sub(s2w(p), G.w0); if (snapOn()) d = [snapV(d[0]), snapV(d[1])];
    if (G.nt.type === 'text') G.nt.p = add(G.base, d); else G.nt.pts = G.base.map(q => add(q, d));
    draw();
  }
  else if (G.kind === 'dragNotes') {
    let d = sub(s2w(p), G.w0); if (snapOn()) d = [snapV(d[0]), snapV(d[1])];
    G.list.forEach(x => { if (x.nt.type === 'text') x.nt.p = add(x.base, d); else x.nt.pts = x.base.map(q => add(q, d)); });
    draw();
  }
  else if (G.kind === 'dragWall') dragWall(p);
  else if (G.kind === 'dragPhoto') photoDragMove(p);   // [Fotos]
  else if (G.kind === 'dragDock') {
    const r = roomById(G.room); let e = G.e0 + dot(sub(s2w(p), G.w0), G.dp);
    if (snapOn()) e = Math.round(e / 0.05) * 0.05;
    r.dock.e = Math.round(e * 1000) / 1000; draw();
  }
  else if (G.kind === 'dragOpening') {
    const r = roomById(G.room), o = r.openings.find(x => x.id === G.id), sp = openingSpan(r, o);
    let s = dot(sub(s2w(p), sp.g.a), sp.g.d) + G.off;
    if (snapOn()) s = sp.w / 2 + Math.round((s - sp.w / 2) / 0.05) * 0.05;   // Abstand zur Ecke in 5-cm-Schritten
    o.pos = {t: clamp(s / sp.g.L, Math.min(.5, sp.w / 2 / sp.g.L), Math.max(.5, 1 - sp.w / 2 / sp.g.L))}; draw();
  }
  else if (G.kind === 'dragSection') {
    const r = roomById(G.room), s = r.sections.find(x => x.id === G.id), g = wallGeom(r, s.wall);
    let v = dot(sub(s2w(p), g.a), g.d) + G.off; if (snapOn()) v = Math.round(v / 0.05) * 0.05;
    s.pos = {t: clamp(v / g.L, 0.01, 0.99)}; draw();
  }
  else if (G.kind === 'dragPart' || G.kind === 'dragPartSize' || G.kind === 'dragPartVtx') partDragMove(p);
  else if (G.kind === 'dragBeam') {
    const r = roomById(G.room), bm = r.beams.find(x => x.id === G.id);
    let x = G.x0 + dot(sub(s2w(p), G.w0), G.inw); if (snapOn()) x = Math.round(x * 20) / 20;
    bm.xE = Math.round(clamp(x, 0, 60) * 1000) / 1000;
    G.lbl = {p: s2w(p), t: beamName(r, bm) + ': Abstand ' + (G.cross ? 'längs ' : '') + '≈' + fmt(bm.xE, 2) + ' m'}; draw();
  }
  else if (G.kind === 'dragRoom') {
    const r = roomById(G.room); let d = sub(s2w(p), G.w0);
    if (snapOn()) d = ghostSnapMove(G.base, d) || [snapV(d[0]), snapV(d[1])];
    r.sketch = G.base.map(q => [q[0] + d[0], q[1] + d[1]]); solveCache.delete(r.id); draw();
  }
  else if (G.kind === 'rotRoom') rotRoomDrag(p);
  else if (G.kind === 'rotSection') rotSectionDrag(p);
}, {passive: false});
function endPointer(e, cancel) {
  const p = cpos(e);
  if (!ptrs.has(e.pointerId)) return;   // nicht verfolgter Zeiger (z. B. Handballen beim Schreiben)
  ptrs.delete(e.pointerId); ptrType.delete(e.pointerId);
  ghostMark = null;
  if (!G) return;
  if (G.kind === 'pinch') { if (!ptrs.size) G = null; else { const q = [...ptrs.values()][0]; G = UI.view === 'plan' ? {kind: 'pan', p0: q, V0: {...V}} : null; } return; }
  const g = G; G = null;
  if (g.lp) clearTimeout(g.lp);
  if (g.kind === 'fence') { if (!cancel) finishFence(g); draw(); return; }
  if (g.kind === 'tool') { if (cancel && !(TOOLSTATE && TOOLSTATE.kind === 'note')) { TOOLSTATE = null; draw(); } else finishTool(); return; }   // abgebrochener Notiz-Strich bleibt
  if (g.kind === 'erase') { if (g.erased) commit(); TOOLSTATE = null; draw(); return; }
  if (g.kind === 'dragFloor') { if (g.moved) { commit(); renderAll(); } return; }
  if (g.kind === 'press' && !g.moved && !cancel) { onTap(g.p0, g.hit); return; }
  if (g.kind === 'dragVertex') endVertexDrag(g);
  if (g.kind === 'rotRoom') { const r = roomById(g.room); if (r) { r.sketch = r.sketch.map(q => [Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4]); solveCache.delete(r.id); } }
  if (/^drag|^rot/.test(g.kind)) { commit(); renderAll(); }
}
cv.addEventListener('pointerup', e => endPointer(e, false));
cv.addEventListener('pointercancel', e => endPointer(e, true));
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const p = cpos(e), k = Math.exp(-e.deltaY * 0.0015);
  if (UI.view === 'plan') zoomAt(V, p, k);
  else if (UI.view === '3d') CAM.dist = clamp(CAM.dist / k, 1, 200);
  else { const T = SV[UI.view.slice(4)]; if (T) zoomAt(T, p, k); }
  draw();
}, {passive: false});
function zoomAt(T, p, k) {
  const s = clamp(T.s * k, 5, 1500), wx = (p[0] - T.ox) / T.s, wy = (T.oy - p[1]) / T.s;
  T.s = s; T.ox = p[0] - wx * s; T.oy = p[1] + wy * s;
}
function pinch() {
  const [a, b] = [...ptrs.values()], d = dist(a, b), m = lerp(a, b, .5), k = d / G.d0;
  if (UI.view === 'plan' || (UI.view.startsWith('sec:') && G.sv)) {
    const T = UI.view === 'plan' ? V : SV[UI.view.slice(4)], T0 = UI.view === 'plan' ? G.V0 : G.sv;
    const wx = (G.m0[0] - T0.ox) / T0.s, wy = (T0.oy - G.m0[1]) / T0.s, s = clamp(T0.s * k, 5, 1500);
    T.s = s; T.ox = m[0] - wx * s; T.oy = m[1] + wy * s;
  } else if (UI.view === '3d') {
    CAM.dist = clamp(G.cam.dist / k, 1, 200);
    const B = camBasis(), f = CAM.dist / (Math.min(CW, CH) * 1.1), dx = m[0] - G.m0[0], dy = m[1] - G.m0[1];
    CAM.t = [0, 1, 2].map(j => G.cam.t[j] - (B.rgt[j] * dx - B.up[j] * dy) * f);
  }
  draw();
}
// Ecke ziehen: nur diese Ecke bewegt sich, alle anderen bleiben liegen.
// Gemessene Wände und Diagonalen an der Ecke behalten ihre Länge, eingegebene Winkel der Nachbarecken bleiben.
function vertexLoci(r, i) {
  const S = r.sketch, n = S.length, out = [], pv = (i - 1 + n) % n, nx = (i + 1) % n;
  const m1 = mv(r.walls[pv].len), m2 = mv(r.walls[i].len);
  if (m1 != null) out.push({t: 'c', c: S[pv], R: m1, why: 'Wand ' + wallName(r, pv)});
  if (m2 != null) out.push({t: 'c', c: S[nx], R: m2, why: 'Wand ' + wallName(r, i)});
  r.diags.forEach(d => { const v = mv(d.len); if (v == null) return; const o = d.a === i ? d.b : d.b === i ? d.a : -1; if (o >= 0 && o < n) out.push({t: 'c', c: S[o], R: v, why: 'Diagonale'}); });
  const cp = r.corners[pv], cn = r.corners[nx];
  if (n > 3 && cp && cp.mode === 'fix' && cp.ang != null) { const dIn = norm(sub(S[pv], S[(i - 2 + n) % n])); out.push({t: 'l', p: S[pv], d: rot(dIn, wrapPi(Math.PI - cp.ang * DEG)), why: 'Winkel ' + letter(pv)}); }
  if (n > 3 && cn && cn.mode === 'fix' && cn.ang != null) { const dOut = norm(sub(S[(i + 2) % n], S[nx])); out.push({t: 'l', p: S[nx], d: rot(dOut, -wrapPi(Math.PI - cn.ang * DEG)), why: 'Winkel ' + letter(nx)}); }
  return out;
}
function projLocus(L, w) {
  if (L.t === 'c') { const v = sub(w, L.c), l = vlen(v); return add(L.c, mul(l > 1e-9 ? mul(v, 1 / l) : [1, 0], L.R)); }
  return add(L.p, mul(L.d, dot(sub(w, L.p), L.d)));
}
function locusX(A, B) {
  if (A.t === 'l' && B.t === 'l') { const x = lineX(A.p, A.d, B.p, B.d); return x ? [x] : []; }
  if (A.t === 'l') return locusX(B, A);
  if (B.t === 'l') {                       // Kreis–Gerade
    const f = sub(B.p, A.c), b = dot(f, B.d), c = dot(f, f) - A.R * A.R, D = b * b - c;
    if (D < 0) return [];
    const r0 = Math.sqrt(D); return [add(B.p, mul(B.d, -b - r0)), add(B.p, mul(B.d, -b + r0))];
  }
  const d = dist(A.c, B.c); if (d < 1e-9 || d > A.R + B.R || d < Math.abs(A.R - B.R)) return [];
  const a = (A.R * A.R - B.R * B.R + d * d) / (2 * d), h = Math.sqrt(Math.max(0, A.R * A.R - a * a)), u = mul(sub(B.c, A.c), 1 / d), m = add(A.c, mul(u, a)), q = [-u[1], u[0]];
  return [add(m, mul(q, h)), add(m, mul(q, -h))];
}
function startVertexDrag(r, i) {
  rebaseSketch(r);
  const n = r.sketch.length, idx = [(i - 1 + n) % n, i, (i + 1) % n];
  const modes = idx.map(j => r.corners[j].mode);
  idx.forEach(j => { if (r.corners[j].mode === 'auto') r.corners[j].mode = 'free'; });   // während des Ziehens nichts einrasten lassen
  const loci = vertexLoci(r, i);
  if (loci.length >= 2) toast('Ecke ' + letter(i) + ' hängt an ' + loci.slice(0, 2).map(l => l.why).join(' und ') + ' (gemessen bzw. fest). Sie kann nur dorthin, wo beide passen.');
  else if (loci.length === 1) toast(loci[0].why + ' ist gemessen bzw. fest – Ecke ' + letter(i) + ' bewegt sich nur so, dass das passt.');
  G = {kind: 'dragVertex', room: r.id, i, idx, modes, loci, last: r.sketch[i].slice()};
}
function endVertexDrag(g) {
  const r = roomById(g.room); if (!r) return;
  const S = r.sketch, n = S.length, Q = 45 * DEG;
  g.idx.forEach((j, k) => {
    if (g.modes[k] !== 'auto') return;
    const ts = wrapPi(vang(sub(S[(j + 1) % n], S[j])) - vang(sub(S[j], S[(j - 1 + n) % n]))), dv = Math.abs(ts - Math.round(ts / Q) * Q);
    r.corners[j].mode = dv < 0.05 * DEG || dv > 3 * DEG ? 'auto' : 'free';   // knapp neben 90°/45°: Ecke bleibt frei, damit nichts nachrutscht
  });
  solveCache.delete(r.id);
}
function dragVertex(p) {
  const r = roomById(G.room), S = r.sketch, n = S.length, i = G.i;
  let w = s2w(p);
  const pv = S[(i - 1 + n) % n], nx = S[(i + 1) % n], Q = 45 * DEG;
  if (snapOn()) {
    const gs = ghostSnapPt(w);
    if (gs) w = gs;
    else {
      // Winkel an den Nachbarecken in 45°-Schritten (bezogen auf die jeweils andere Wand)
      const dIn = norm(sub(pv, S[(i - 2 + n) % n])), dOut = norm(sub(S[(i + 2) % n], nx));
      const relLine = (from, ref, sign) => {
        const v = sub(w, from); if (vlen(v) < 1e-6) return null;
        let t = wrapPi(sign * (vang(v) - vang(ref))); const sn = Math.round(t / Q) * Q;
        if (Math.abs(t - sn) > 6 * DEG || Math.abs(Math.abs(sn) - Math.PI) < 1e-6 || Math.abs(sn) < 1e-6) return null;
        return {p: from, d: rot(ref, sign * sn)};
      };
      const L1 = n > 3 ? relLine(pv, dIn, 1) : null, L2 = n > 3 ? relLine(nx, mul(dOut, -1), 1) : null;
      const pr = L => add(L.p, mul(L.d, dot(sub(w, L.p), L.d)));
      if (L1 && L2) { const x = lineX(L1.p, L1.d, L2.p, L2.d); w = x && dist(x, w) < 40 / V.s ? x : (dist(pr(L1), w) < dist(pr(L2), w) ? pr(L1) : pr(L2)); }
      else if (L1) { w = pr(L1); const L = dot(sub(w, L1.p), L1.d); w = add(L1.p, mul(L1.d, snapV(L))); }
      else if (L2) { w = pr(L2); const L = dot(sub(w, L2.p), L2.d); w = add(L2.p, mul(L2.d, snapV(L))); }
      else w = snapPt(w);
    }
  }
  const lo = G.loci;
  if (lo.length === 1) w = projLocus(lo[0], w);
  else if (lo.length >= 2) {
    const xs = locusX(lo[0], lo[1]);
    w = xs.length ? xs.reduce((a, b) => dist(a, w) <= dist(b, w) ? a : b) : G.last;
  }
  G.last = w;
  S[i] = [Math.round(w[0] * 1000) / 1000, Math.round(w[1] * 1000) / 1000];
  G.lbl = {p: S[i], t: wallName(r, (i - 1 + n) % n) + ' ' + fmt(dist(pv, S[i]), 2) + ' · ' + wallName(r, i) + ' ' + fmt(dist(S[i], nx), 2)};
  solveCache.delete(r.id); draw();
}
// Fang auf das halbtransparent eingeblendete Geschoss: Ecken, sonst Wände (Treffer wird kurz markiert)
let ghostMark = null;
function ghostOn() { return !!UI.overlay && snapOn() && P.settings.snapGhost !== false; }
function ghostGeo() {
  return P.rooms.filter(r => r.floor === UI.overlay && !r.hidden).map(r => solveRoom(r).pts);
}
function ghostSnapPt(w, px) {
  if (!ghostOn()) return null;
  const tolC = (px || 20) / V.s, tolW = 12 / V.s;
  let best = null, bd = tolC;
  ghostGeo().forEach(pts => pts.forEach(q => { const d = dist(q, w); if (d < bd) { bd = d; best = q.slice(); } }));
  if (!best) {
    bd = tolW;
    ghostGeo().forEach(pts => pts.forEach((a, k) => { const b = pts[(k + 1) % pts.length], sd = segDist(w, a, b); if (sd.d < bd) { bd = sd.d; best = lerp(a, b, clamp(sd.t, 0, 1)); } }));
  }
  if (best) ghostMark = best.slice();
  return best;
}
// Verschiebung d so anpassen, dass eine bewegte Ecke auf einer Ecke (sonst Wand) des eingeblendeten Geschosses landet
function ghostSnapMove(base, d) {
  if (!ghostOn()) return null;
  const tol = 20 / V.s, geo = ghostGeo(), G2 = geo.flat();
  let best = null, bd = tol, mk = null;
  base.forEach(q => { const m = add(q, d); G2.forEach(g => { const e = dist(m, g); if (e < bd) { bd = e; best = sub(g, q); mk = g; } }); });
  if (!best) {
    bd = 12 / V.s;
    base.forEach(q => { const m = add(q, d); geo.forEach(pts => pts.forEach((a, k) => { const b = pts[(k + 1) % pts.length], sd = segDist(m, a, b); if (sd.d < bd && sd.t > 0 && sd.t < 1) { bd = sd.d; const f = lerp(a, b, sd.t); best = add(d, sub(f, m)); mk = f; } })); });
  }
  if (mk) ghostMark = mk.slice();
  return best;
}
// Schnitt bearbeiten: Werte des gewählten Bauteils an den Kreisen ziehen (setzt Schätzwerte, Messwerte bleiben)
function dragSec(p) {
  const f = findSection(UI.view.slice(4)); if (!f) return;
  const {r} = f, T = SV[f.s.id], h = G.h; if (!T) return;
  const t = (p[0] - T.ox) / T.s, z = (T.oy - p[1]) / T.s;
  const snapL = v => snapOn() ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
  const snapA = v => snapOn() ? Math.round(v) : Math.round(v * 10) / 10;
  const dOf = tt => h.wa.dS + h.wa.k * tt;
  const o = h.dormer ? r.openings.find(q => q.id === h.dormer) : null;
  let txt = '';
  if (h.kind === 'hk') { const rf = ensureRoof(r, h.wall); rf.hkE = clamp(snapL(z), 0, 6); txt = 'Kniestock ≈' + fmtM(rf.hkE); }
  else if (h.kind === 'gh' && o) { o.ghE = clamp(snapL(z), 0.3, 6); txt = 'Gaubenwand ≈' + fmtM(o.ghE); }
  else if (h.kind === 'top') { r.hE = clamp(snapL(z), 0.5, 10); txt = 'Decke ≈' + fmtM(r.hE); }
  else if (h.kind === 'kz') { h.kink.zE = clamp(snapL(z), h.zMin + 0.05, 12); txt = 'Knick ≈' + fmtM(h.kink.zE); }
  else if (h.kind === 'kd') { h.kink.dE = clamp(snapL(dOf(t)), h.dMin + 0.05, 20); txt = 'Knick ab ≈' + fmtM(h.kink.dE); }
  else if (h.kind === 'a' || h.kind === 'ga') {
    const dd = dOf(t) - h.d0; if (dd < 0.02) return;
    const v0 = Math.atan2(z - h.z0, dd) / DEG, flat = h.kind === 'ga' || !!h.kink;
    const v = clamp(snapA(v0), h.kink ? -60 : flat ? 0 : 3, 85);   // nach einem Knick auch fallend
    if (h.kink) h.kink.aE = v;
    else if (h.kind === 'a') ensureRoof(r, h.wall).aE = v;
    else if (o) o.gaE = v;
    txt = (h.kind === 'ga' && !h.kink ? 'Gaubendach ≈' : 'Neigung ≈') + fmtA(v) + '°';
  }
  else if (h.kind === 'bk') { const bm = h.bm; bm.zE = clamp(snapL(z), 0.3, 12); txt = beamName(r, bm) + ' UK ≈' + fmtM(bm.zE); }   // Balken quer: Unterkante
  else if (h.kind === 'bm' || h.kind === 'bb') {
    const bm = h.bm, z0w = (T.oy - G.p0[1]) / T.s, t0w = (G.p0[0] - T.ox) / T.s, dd = Math.abs(h.wa.k) > 0.05 ? dOf(t) - dOf(t0w) : 0;
    if (h.kind === 'bm') {
      if (mv(bm.z) == null) bm.zE = clamp(snapL(h.bv.z + z - z0w), 0.3, 10);
      if (mv(bm.x) == null && dd) bm.xE = clamp(snapL(h.bv.x + dd), 0, 30);
      const bv = beamVals(bm); txt = beamName(r, bm) + ' UK ≈' + fmtM(bv.z) + ' · Abstand ≈' + fmtM(bv.x);
    } else { bm.bE = clamp(snapL(h.bv.b + dd), 0.04, 2); txt = beamName(r, bm) + ' Breite ≈' + fmtM(bm.bE); }
  }
  G.lbl = txt; G.lp = p; draw();
}
// Raum um seinen Schwerpunkt drehen (Fang: 15°-Schritte, sonst 1°)
function rotRoomDrag(p) {
  const r = roomById(G.room); if (!r) return;
  let a = wrapPi(vang(sub(s2w(p), G.c)) - G.a0) / DEG;
  if (snapOn()) { const s15 = Math.round(a / 15) * 15; a = Math.abs(a - s15) < 3 ? s15 : Math.round(a); } else a = Math.round(a * 10) / 10;
  r.sketch = G.base.map(q => add(G.c, rot(sub(q, G.c), a * DEG)));
  solveCache.delete(r.id); P.rooms.filter(c => c.dock).forEach(c => solveCache.delete(c.id));
  G.lbl = {p: G.c, t: 'Drehung ' + fmt(a, Number.isInteger(a) ? 0 : 1) + '°'}; draw();
}
// Schnittlinie um ihren Startpunkt drehen; rastet bei 90°/45° zur Startwand und senkrecht zu jeder anderen Wand ein
function rotSectionDrag(p) {
  const r = roomById(G.room), s = r && r.sections.find(x => x.id === G.id); if (!s) return;
  const ln = sectionLine(r, s), g = ln ? ln.g : wallGeom(r, s.wall), S = ln ? ln.S : g.at(g.L / 2);
  let rel = wrapPi(vang(sub(s2w(p), S)) - vang(g.d)) / DEG; if (rel < 0) rel += 180;
  rel = clamp(rel, 3, 177);
  let txt = '';
  if (snapOn()) {
    const cand = [[90, ''], [45, ''], [135, '']];
    const a0 = s.ang;   // nur Wände, die der Schnitt mit diesem Winkel auch trifft
    r.walls.forEach((w, j) => { if (j === s.wall) return; const gj = wallGeom(r, j); let a = wrapPi(vang(gj.n) - vang(g.d)) / DEG; if (!(a > 3 && a < 177)) return; s.ang = a; const l2 = sectionLine(r, s); if (l2 && l2.wallEnd === j) cand.push([a, ' · senkrecht zu Wand ' + wallName(r, j)]); });
    s.ang = a0;
    const best = cand.reduce((m, c) => Math.abs(c[0] - rel) < Math.abs(m[0] - rel) ? c : m);
    if (Math.abs(best[0] - rel) < 4) { rel = best[0]; txt = best[1]; } else rel = Math.round(rel);
  }
  s.ang = Math.round(rel * 10) / 10;
  G.lbl = {p: S, t: s.name + ': ' + fmt(s.ang, 1) + '° zu Wand ' + wallName(r, s.wall) + txt}; draw();
}
function snapCorner(w) {
  if (!snapOn()) return w;
  const gs = ghostSnapPt(w); if (gs) return gs;
  const T = TOOLSTATE; if (!T || !T.pts.length) return snapPt(w);
  const last = T.pts[T.pts.length - 1], a = vang(sub(w, last)), Q = 45 * DEG, sn = Math.round(a / Q) * Q;
  if (Math.abs(wrapPi(a - sn)) < 8 * DEG) { const L = snapV(dist(w, last)); w = add(last, [Math.cos(sn) * L, Math.sin(sn) * L]); }
  return w;
}
// Schnittlinie beim Ziehen: mit Fang senkrecht (oder 45°) zur getroffenen Wand und Lage in 5-cm-Schritten
function snapSectionEnd(a, w) {
  if (!snapOn()) return w;
  const r = planRooms().find(x => pointInPoly(lerp(a, w, .5), solveRoom(x).pts)) || roomById(UI.room);
  const hit = r && sectionHit(r, a, w);
  if (!hit) return snapPt(w);
  const sol = solveRoom(r), n = sol.pts.length, wd = norm(sub(sol.pts[(hit.j + 1) % n], sol.pts[hit.j]));
  const rel = snapSectionAngle(hit.rel);
  const L = dist(a, w), u = rot(wd, rel * DEG), sgn = dot(u, sub(w, a)) >= 0 ? 1 : -1;
  return add(a, mul(u, sgn * L));
}
function snapSectionAngle(rel) {
  if (!snapOn()) return Math.round(rel);
  if (Math.abs(rel - 90) < 20) return 90;
  const s45 = Math.round(rel / 45) * 45;
  return (Math.abs(rel - s45) < 12 && s45 > 0 && s45 < 180) ? s45 : Math.round(rel);
}
// Wand, von der aus ein Schnitt startet (die dem Startpunkt nächste gekreuzte Wand)
function sectionHit(r, a, b) {
  const sol = solveRoom(r), n = sol.pts.length, d = norm(sub(b, a));
  let best = null;
  for (let j = 0; j < n; j++) {
    const A = sol.pts[j], e = sub(sol.pts[(j + 1) % n], A), c = cross(d, e);
    if (Math.abs(c) < 1e-9) continue;
    const lam = cross(sub(A, a), e) / c, mu = cross(sub(A, a), d) / c;
    if (mu >= -0.02 && mu <= 1.02 && (!best || Math.abs(lam) < Math.abs(best.lam))) best = {j, mu, lam};
  }
  if (!best) return null;
  const wd = norm(sub(sol.pts[(best.j + 1) % n], sol.pts[best.j]));
  let rel = wrapPi(vang(d) - vang(wd)); if (rel < 0) rel += Math.PI;
  return {...best, rel: rel / DEG, L: dist(sol.pts[best.j], sol.pts[(best.j + 1) % n])};
}
function dragWall(p) {
  const r = roomById(G.room), B = G.base, n = B.length, i = G.i, j = (i + 1) % n;
  const a = B[i], b = B[j], d = norm(sub(b, a)), nn = outN(d);
  let off = dot(sub(s2w(p), G.w0), nn), snapped = false;
  if (ghostOn()) {   // Wand auf eine parallele Wand oder Ecke des eingeblendeten Geschosses legen
    let bd = 16 / V.s, best = null, mk = null;
    ghostGeo().forEach(pts => pts.forEach((q, k) => {
      const q2 = pts[(k + 1) % pts.length], dq = norm(sub(q2, q));
      [q].concat(Math.abs(cross(d, dq)) < 0.03 ? [lerp(q, q2, .5)] : []).forEach(c => { const o2 = dot(sub(c, a), nn); if (Math.abs(o2 - off) < bd) { bd = Math.abs(o2 - off); best = o2; mk = c; } });
    }));
    if (best != null) { off = best; snapped = true; ghostMark = mk.slice(); }
  }
  if (!snapped && snapOn()) off = snapV(off);
  const a2 = add(a, mul(nn, off)), b2 = add(b, mul(nn, off));
  const pa = B[(i - 1 + n) % n], nb = B[(j + 1) % n];
  const da = norm(sub(a, pa)), db = norm(sub(nb, b));
  const xa = Math.abs(cross(d, da)) > 0.1 ? lineX(a2, d, pa, da) : null, xb = Math.abs(cross(d, db)) > 0.1 ? lineX(a2, d, nb, db) : null;
  const R3 = q => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000];
  r.sketch = B.map(q => q.slice());
  r.sketch[i] = R3(xa || a2); r.sketch[j] = R3(xb || b2);
  G.lbl = {p: lerp(r.sketch[i], r.sketch[j], .5), t: (off >= 0 ? '+' : '−') + fmt(Math.abs(off), 2) + ' m'};
  solveCache.delete(r.id); draw();
}
function textHit(nt, p) {
  const q = w2s(nt.p), sz = nt.size || 15, lines = String(nt.text || '').split('\n');
  ctx.font = '600 ' + sz + 'px -apple-system, Segoe UI, sans-serif';
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)), h = lines.length * (sz + 4);
  return p[0] >= q[0] - 6 && p[0] <= q[0] + w + 6 && p[1] >= q[1] - 6 && p[1] <= q[1] + h + 6;
}
// neue Notiz gehört zum Geschoss, im Schnitt zusätzlich zum Schnitt (Koordinaten im Schnittbild)
const noteBase = () => UI.view.startsWith('sec:') ? {floor: UI.floor, sec: UI.view.slice(4)} : {floor: UI.floor};
async function textNoteAt(p) {
  const hit = floorNotes().find(nt => nt.type === 'text' && textHit(nt, p));
  const txt = await askText(hit ? 'Text ändern (leer = löschen)' : 'Text für die Notiz', hit ? hit.text : '');
  if (txt === null) return;
  if (hit) { if (txt.trim()) hit.text = txt; else P.notes = P.notes.filter(x => x !== hit); }
  else if (txt.trim()) P.notes.push(Object.assign({id: uid(), type: 'text'}, noteBase(), {p: s2w(p), text: txt, size: 15}));
  commit(); renderActbar(); draw();
}
function eraseAt(p) {
  const before = P.notes.length, ids = new Set(floorNotes().map(n => n.id));
  P.notes = P.notes.filter(nt => {
    if (!ids.has(nt.id)) return true;
    if (nt.type === 'text') return !textHit(nt, p);
    const S = nt.pts.map(w2s); for (let k = 0; k < S.length - 1; k++) if (segDist(p, S[k], S[k + 1]).d < 12) return false; return S.length !== 1 || dist(S[0], p) > 12; });
  if (P.notes.length !== before) { if (G) G.erased = true; draw(); }
}
// Mehrere Notizen: Auswahlrechteck (Bildschirm-Rahmen der gewählten) und Ausgangslage zum Verschieben
function noteBox(nt) {
  if (nt.type === 'text') {
    const q = w2s(nt.p), sz = nt.size || 15, lines = String(nt.text || '').split('\n');
    ctx.font = '600 ' + sz + 'px -apple-system, Segoe UI, sans-serif';
    const w = Math.max(...lines.map(l => ctx.measureText(l).width));
    return [q[0], q[1], q[0] + w, q[1] + lines.length * (sz + 4)];
  }
  const S = (nt.pts || []).map(w2s);
  return [Math.min(...S.map(q => q[0])), Math.min(...S.map(q => q[1])), Math.max(...S.map(q => q[0])), Math.max(...S.map(q => q[1]))];
}
function notesSelBox() {
  const ns = floorNotes().filter(n => (UI.notesSel || []).includes(n.id)); if (!ns.length) return null;
  const bs = ns.map(noteBox);
  return [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];
}
const notesBase = ids => floorNotes().filter(n => ids.includes(n.id)).map(nt => ({nt, base: nt.type === 'text' ? nt.p.slice() : nt.pts.map(q => q.slice())}));
function finishNoteBox(T) {
  const a = w2s(T.a), b = w2s(T.b), x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  if (x1 - x0 < 6 && y1 - y0 < 6) { UI.notesSel = []; renderActbar(); draw(); return; }
  UI.notesSel = floorNotes().filter(nt => { const bb = noteBox(nt); return bb[0] >= x0 && bb[2] <= x1 && bb[1] >= y0 && bb[3] <= y1; }).map(n => n.id);
  toast(UI.notesSel.length ? UI.notesSel.length + ' Notiz' + (UI.notesSel.length > 1 ? 'en' : '') + ' gewählt: im Rahmen ziehen zum Verschieben' : 'Keine Notiz ganz im Rechteck');
  renderActbar(); draw();
}
function finishCorners() {
  const T = TOOLSTATE; TOOLSTATE = null;
  if (!T || T.pts.length < 3) { renderActbar(); draw(); return; }
  let sk;
  if (snapOn()) sk = straighten(T.pts, 0, 0.05);
  else { sk = T.pts.map(q => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000]); if (polyArea(sk) < 0) sk.reverse(); if (Math.abs(polyArea(sk)) < 0.2) sk = null; }
  if (!sk) { toast('Aus diesen Ecken ließ sich kein Raum bilden'); renderActbar(); draw(); return; }
  addRoom(sk);
}
function finishTool() {
  const T = TOOLSTATE; TOOLSTATE = null;
  if (!T) return;
  if (T.kind === 'stroke') {
    if (T.pts.length < 5) { draw(); return; }
    let sk = straighten(T.pts, 14 / V.s, 28 / V.s);
    if (!sk || Math.abs(polyArea(sk)) < 0.5) { toast('Kein Raum erkannt: Umriss geschlossen und mit deutlichen Ecken zeichnen'); draw(); return; }
    if (ghostOn()) sk = sk.map(q => ghostSnapPt(q, 24) || q);   // Ecken auf das eingeblendete Geschoss
    addRoom(sk); return;
  }
  if (T.kind === 'rect' && T.b) {
    const x0 = Math.min(T.a[0], T.b[0]), x1 = Math.max(T.a[0], T.b[0]), y0 = Math.min(T.a[1], T.b[1]), y1 = Math.max(T.a[1], T.b[1]);
    if (x1 - x0 < 0.3 || y1 - y0 < 0.3) { draw(); return; }
    const R = v => Math.round(v * 1000) / 1000;
    addRoom([[R(x0), R(y0)], [R(x1), R(y0)], [R(x1), R(y1)], [R(x0), R(y1)]]); return;
  }
  if (T.kind === 'section' && T.b) { finishSection(T.a, T.b); return; }
  if (T.kind === 'nbox') { finishNoteBox(T); return; }
  if (T.kind === 'note') {
    const R = q => [Math.round(q[0] * 10000) / 10000, Math.round(q[1] * 10000) / 10000];
    let pts = T.pts.length < 2 ? [T.pts[0], add(T.pts[0], [0.6 / curT().s, 0])] : rdp(T.pts, 0.6 / curT().s);   // kurzer Tupfer (i-Punkt) bleibt als Punkt
    pts = pts.map(R); if (pts.length < 2) pts.push(add(pts[0], [0.0005, 0]));
    P.notes.push(Object.assign({id: uid()}, noteBase(), {pts}));
    if (noteFlushT) clearTimeout(noteFlushT);
    noteFlushT = setTimeout(flushNotes, 650);   // Strich bleibt bis dahin auf der Strich-Ebene stehen
    return;
  }
  draw();
}
function finishSection(a, b) {
  draw();
  if (dist(a, b) * V.s < 30) return;
  const mid = lerp(a, b, .5);
  const r = planRooms().find(x => pointInPoly(mid, solveRoom(x).pts)) || roomById(UI.room);
  if (!r) { toast('Den Schnitt quer durch einen Raum ziehen'); return; }
  const hit = sectionHit(r, a, b);
  if (!hit) { toast('Der Schnitt muss eine Wand kreuzen'); return; }
  let t = clamp(hit.mu, 0.02, 0.98);
  if (snapOn() && hit.L > 0.1) t = clamp(Math.round(t * hit.L / 0.05) * 0.05 / hit.L, 0.02, 0.98);
  addSection(r, hit.j, t, snapSectionAngle(hit.rel));
}
function onTap(p, hit) {
  if (UI.view === '3d') { tap3D(p); return; }   // Bauteil wählen (edit_3d.js)
  if (UI.view === 'plan') {
    const t = UI.tool;
    if (t === 'select') return tapSelect(hit, p);
    if (t === 'dock') {
      const T = TOOLSTATE, w = nearestWall(p, 34), r = T && roomById(T.room);
      if (!r) { setTool('select'); return; }
      if (!w || w.r === r) { toast('Bitte die passende Wand des Nachbarraums antippen'); return; }
      createDock(r, T.wall, w.r, w.i); return;
    }
    if (t === 'note' && UI.noteMode === 'text') { textNoteAt(p); return; }
    if (t === 'corners') {
      if (!TOOLSTATE || TOOLSTATE.kind !== 'corners') TOOLSTATE = {kind: 'corners', pts: []};
      if (TOOLSTATE.pts.length >= 3 && dist(p, w2s(TOOLSTATE.pts[0])) < 26) { finishCorners(); return; }
      TOOLSTATE.pts.push(snapCorner(s2w(p))); TOOLSTATE.hover = null; renderActbar(); draw(); return;
    }
    if (t === 'door' || t === 'window' || t === 'dormer') {
      const w = nearestWall(p, 34);
      if (!w) { toast('Bitte direkt auf eine Wand tippen'); return; }
      UI.room = w.r.id; addOpening(w.r, t, w.i, clamp(w.t, 0.05, 0.95)); return;
    }
    if (t === 'part' && (UI.partKind || 'wall') === 'wall') { pwallTap(p); return; }   // Wand als Linienzug (parts.js)
    if (t === 'part') {
      const w = s2w(p), r = planRooms().find(x => pointInPoly(w, solveRoom(x).pts));
      if (!r) { toast('In den Raum tippen, wo die Wand, Stütze, Schräge oder Bodenöffnung liegt'); return; }
      addPartAt(r, w); return;
    }
    if (t === 'beam') {
      const w = s2w(p), r = planRooms().find(x => pointInPoly(w, solveRoom(x).pts));
      if (!r) { toast(UI.beamKind === 'kb' ? 'In den Raum tippen, wo der Balken liegt' : 'In den Raum tippen, neben die Wand, zu der die Pfette parallel läuft'); return; }
      if (UI.beamKind === 'kb') { addKehlAt(r, w); return; }   // Kehlbalken quer zur Wand (kehl.js)
      const pts = solveRoom(r).pts, n = pts.length; let best = null;
      pts.forEach((a, i) => { const sd = segDist(w, a, pts[(i + 1) % n]); if (!best || sd.d < best.d) best = {i, d: sd.d}; });
      const fr = wallFrame(r, best.i), x = Math.max(0, dot(w, fr.inw) - fr.c);
      addBeam(r, best.i, snapOn() ? Math.round(x * 20) / 20 : Math.round(x * 1000) / 1000); return;
    }
    if (t === 'diag') {
      const T = TOOLSTATE && TOOLSTATE.kind === 'diag' ? TOOLSTATE : null;
      const c = nearestCorner(p, 30, T ? T.room : null);
      if (!c) { toast('Bitte eine Ecke antippen'); return; }
      if (!T) { TOOLSTATE = {kind: 'diag', room: c.r.id, a: c.i}; UI.room = c.r.id; renderActbar(); draw(); return; }
      const n = c.r.sketch.length, a = T.a, b = c.i;
      if (a === b || (a + 1) % n === b || (b + 1) % n === a) { toast('Bitte eine nicht benachbarte Ecke wählen'); return; }
      const ex = c.r.diags.find(d => (d.a === a && d.b === b) || (d.a === b && d.b === a));
      TOOLSTATE = null;
      if (ex) { setTool('select'); selectItem(c.r, {kind: 'diag', id: ex.id}); return; }
      const d = {id: uid(), a: Math.min(a, b), b: Math.max(a, b), len: null};
      c.r.diags.push(d); commit(); setTool('select'); selectItem(c.r, {kind: 'diag', id: d.id});
      toast('Diagonale ' + letter(d.a) + '–' + letter(d.b) + ' angelegt. Jetzt messen.');
      return;
    }
    return;
  }
  if (UI.view.startsWith('sec:')) {
    const f = findSection(UI.view.slice(4)); if (!f) return;
    if (UI.tool === 'select' && typeof photoTapSection === 'function' && photoTapSection(p)) return;   // [Fotos] Fotos im Schnitt
    if (UI.tool === 'note') { if (UI.noteMode === 'text') textNoteAt(p); return; }
    if (['door', 'window', 'dormer', 'beam'].includes(UI.tool)) { secCreate(f.r, f.s, UI.tool, p); return; }
    const tg = secTargets.find(t => Math.abs(p[0] - t.x) < t.w / 2 + 6 && Math.abs(p[1] - t.y) < t.h / 2 + 6);
    if (tg && field(tg.path)) {
      const fd = field(tg.path);
      if (UI.chip && fd.kind === 'len') { useChip(UI.chip, tg.path); return; }
      UI.note = null; if (tg.own) UI.ssel = tg.own;
      QE.path = tg.path; renderAll(); openQE(tg.path, p); return;
    }
    const nt = noteAt(p);
    if (nt) { UI.note = nt.id; UI.ssel = null; renderAll(); return; }
    const own = secHitAt(p);
    if (!own && !UI.ssel && !UI.note) return;
    UI.note = null; UI.ssel = own;
    if (own && own.kind === 'beam') { const bm = (f.r.beams || []).find(x => x.id === own.id); UI.active = firstOpen('b:' + f.r.id + ':' + own.id + ':', bm ? beamOrder(bm) : ['z', 'x', 'b']); }
    renderAll();
  }
}
/* ---------- Mehrfachauswahl im Grundriss (Rahmen): mehrere Ecken zusammen verschieben ---------- */
const mselPts = () => UI.msel.map(m => { const r = roomById(m.room); return r ? solveRoom(r).pts[m.i] : null; }).filter(Boolean);
function mselBox() {
  const q = mselPts().map(w2s); if (!q.length) return null;
  return [Math.min(...q.map(v => v[0])), Math.min(...q.map(v => v[1])), Math.max(...q.map(v => v[0])), Math.max(...q.map(v => v[1]))];
}
function mselHit(p) {   // Finger auf einer gewählten Ecke oder im Rahmen der Auswahl
  if (!UI.msel.length) return false;
  if (mselPts().some(q => dist(w2s(q), p) < 22)) return true;
  const b = mselBox(); return !!b && p[0] > b[0] - 14 && p[0] < b[2] + 14 && p[1] > b[1] - 14 && p[1] < b[3] + 14;
}
function finishFence(g) {
  const x0 = Math.min(g.a[0], g.b[0]), x1 = Math.max(g.a[0], g.b[0]), y0 = Math.min(g.a[1], g.b[1]), y1 = Math.max(g.a[1], g.b[1]);
  const out = [], docked = [];
  planRooms().forEach(r => solveRoom(r).pts.forEach((q, i) => {
    if (q[0] < x0 || q[0] > x1 || q[1] < y0 || q[1] > y1) return;
    if (r.dock) { if (!docked.includes(r.name)) docked.push(r.name); return; }
    out.push({room: r.id, i});
  }));
  UI.msel = out; UI.sel = null; UI.note = null;
  if (out.length) { UI.room = out[0].room; toast(out.length + (out.length === 1 ? ' Ecke' : ' Ecken') + ' gewählt. An einer gewählten Ecke ziehen verschiebt alle.' + (docked.length ? ' Angedockte Räume wandern mit ihrem Nachbarn.' : '')); }
  else if (docked.length) toast('Angedockte Räume wandern mit ihrem Nachbarraum und lassen sich nicht einzeln wählen.');
  renderAll();
}
function startMultiDrag(p0) {
  const ids = [...new Set(UI.msel.map(m => m.room))], rooms = [], warn = [];
  ids.forEach(id => {
    const r = roomById(id); if (!r) return;
    rebaseSketch(r);
    const idx = UI.msel.filter(m => m.room === id).map(m => m.i), n = r.sketch.length;
    r.walls.forEach((w, i) => { const a = idx.includes(i), b = idx.includes((i + 1) % n); if (a !== b && mv(w.len) != null) warn.push(wallName(r, i)); });
    rooms.push({r, idx, base: r.sketch.map(q => q.slice())});
  });
  if (warn.length) toast('Hinweis: Wand ' + warn.join(', ') + ' hat ein festes Maß und hält ihre Länge.');
  return {kind: 'dragMulti', w0: s2w(p0), rooms};
}
function dragMulti(p) {
  let d = sub(s2w(p), G.w0);
  if (snapOn()) d = ghostSnapMove(G.rooms.flatMap(x => x.idx.map(i => x.base[i])), d) || [snapV(d[0]), snapV(d[1])];
  const R3 = q => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000];
  G.rooms.forEach(({r, idx, base}) => {
    const n = base.length, S = base.map(q => q.slice()), on = i => idx.includes(((i % n) + n) % n);
    idx.forEach(i => { S[i] = add(base[i], d); });
    if (idx.length < n) {
      // zusammenhängende Läufe gewählter Ecken: Endecken gleiten auf der Nachbarwand (wie Wand parallel verschieben)
      idx.forEach(i => {
        const prevSel = on(i - 1), nextSel = on(i + 1);
        if (prevSel === nextSel) return;   // Mitte eines Laufs oder einzelne Ecke: nur verschieben
        const j = prevSel ? (i - 1 + n) % n : (i + 1) % n, k = prevSel ? (i + 1) % n : (i - 1 + n) % n;   // j: Nachbar im Lauf, k: fester Nachbar
        const dr = norm(sub(base[i], base[j])), dk = norm(sub(base[i], base[k]));
        if (Math.abs(cross(dr, dk)) > 0.1) { const x = lineX(add(base[i], d), dr, base[k], dk); if (x) S[i] = x; }
      });
    }
    r.sketch = S.map(R3); solveCache.delete(r.id);
  });
  G.lbl = {p: add(G.w0, d), t: fmt(Math.hypot(d[0], d[1]), 2) + ' m'};
  draw();
}
// Im Schnitt anlegen: Tür/Fenster/Gaube an der linken oder rechten Wand (dort, wo der Schnitt sie trifft), Pfette an der angetippten Stelle
function secCreate(r, s, t, p) {
  const pr = sectionProfile(r, s); if (!pr) return;
  const w = s2w(p), tt = clamp(w[0], 0, pr.W), z = Math.max(0, w[1]);
  if (t === 'beam' && UI.beamKind === 'kb') { secAddKehl(r, s, pr, z); return; }   // Kehlbalken längs des Schnitts
  if (t === 'beam') {
    const sg = pr.prof.find(q => tt >= q.t0 - 1e-6 && tt <= q.t1 + 1e-6), o = sg ? segOwner(pr.rf, sg.pl) : null;
    let wall = o && (o.kind === 'roof' || o.kind === 'dormer') ? o.wall : pr.ends[tt < pr.W / 2 ? 'L' : 'R'].wall;
    let wa = wallAlong(r, wall, pr.ln);
    if (Math.abs(wa.k) < 0.05) { wall = pr.ends[tt < pr.W / 2 ? 'L' : 'R'].wall; wa = wallAlong(r, wall, pr.ln); }
    const sn = v => snapOn() ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
    const x = Math.max(0, sn(wa.dS + wa.k * tt - EST.beamB / 2));
    addBeam(r, wall, x);
    const bm = r.beams[r.beams.length - 1]; bm.zE = sn(clamp(z, 0.3, pr.maxZ)); commit(); renderAll();
    return;
  }
  if (t === 'window') {   // auf die Dachschräge getippt (über dem Kniestock): Dachflächenfenster
    const sg = pr.prof0.find(q => tt >= q.t0 - 1e-6 && tt <= q.t1 + 1e-6), o = sg ? segOwner(pr.rf, sg.pl) : null;
    if (o && o.kind === 'roof' && Math.abs(segsEval(pr.prof0, tt) - z) < 0.6) {
      const ln = pr.ln, at = add(ln.S, mul(ln.u, tt)), g2 = wallGeom(r, o.wall);
      UI.room = r.id; const nw = addOpening(r, 'roofwin', o.wall, clamp(posOnWall(r, o.wall, at) / g2.L, 0.05, 0.95));
      if (nw) { nw.sillE = Math.round(Math.max(0, z) * 20) / 20; commit(); renderAll(); }
      return;
    }
  }
  const k = tt < pr.W / 2 ? 'L' : 'R', e = pr.ends[k], wall = e.wall, g = wallGeom(r, wall);
  const at = posOnWall(r, wall, k === 'L' ? pr.ln.S : pr.ln.E) / g.L;
  if (t === 'dormer' && !wallRoof(r, wall)) { toast('An Wand ' + wallName(r, wall) + ' ist keine Schräge. Erst die Schräge antippen und einschalten.'); return; }
  UI.room = r.id; addOpening(r, t, wall, clamp(at, 0.05, 0.95));
}
const firstOpen = (pre, keys) => { const k = keys.find(q => field(pre + q) && !field(pre + q).get()); return k ? pre + k : UI.active; };
function tapSelect(hit, p) {
  if (UI.msel.length) { UI.msel = []; renderAll(); if (!hit) return; }
  if (photoTapSelect(hit)) return;   // [Fotos]
  const hadNote = !!UI.note; UI.note = null;
  if (hit && hit.kind === 'rot') return;
  if (hit && hit.kind === 'note') { UI.note = hit.id; UI.sel = null; renderAll(); return; }
  if (!hit) { if (UI.sel || hadNote) { UI.sel = null; renderAll(); } return; }
  const r = roomById(hit.room);
  if (UI.chip && (hit.kind === 'wall' || hit.kind === 'diag')) { UI.room = r.id; useChip(UI.chip, hit.kind === 'wall' ? 'w:' + r.id + ':' + hit.i : 'd:' + r.id + ':' + hit.id); return; }
  if (hit.kind === 'room') { UI.room = r.id; UI.sel = {kind: 'room'}; renderAll(); return; }
  selectItem(r, {kind: hit.kind, i: hit.i, id: hit.id});
  if (hit.kind === 'wall' && hit.lbl) openQE('w:' + r.id + ':' + hit.i, p);
}
// Pfette an Wand anlegen; x = Abstand von der Wand (leer: aus der Schräge geschätzt)
function beamGuess(r, wall, x) {
  const rf = roomRoof(r), rv = roofVals(r, wall), top = isFinite(rf.top) ? rf.top : rf.maxZ;
  if (x == null) {
    x = 1;
    if (rv) {
      const z = clamp(Math.min(rf.maxZ - 0.3, 2.2), rv.hk + 0.2, 8), sg = rv.segs.find(q => !isFinite(q.d1) || segZ(q, q.d1) >= z) || rv.segs[rv.segs.length - 1];
      if (sg.t > 1e-6) x = Math.max(0.1, sg.d0 + (z - sg.z0) / sg.t);
    }
    x = Math.round(x * 20) / 20;
  }
  const g = wallGeom(r, wall), fr = wallFrame(r, wall);
  let z = roofZ(rf, add(g.at(g.L / 2), mul(fr.inw, x + 0.01)), rf.pieces0);
  if (!isFinite(z)) z = isFinite(top) ? top : 2.4;
  z = Math.min(z - 0.03, isFinite(top) ? top - 0.15 : 99);
  return {x, z: clamp(Math.floor(z * 20 + 1e-9) / 20, 0.3, 12)};
}
function addBeam(r, wall, x) {
  const gs = beamGuess(r, wall, x);
  const bm = {id: uid(), wall, kind: 'Pfette', x: null, b: null, z: null, xE: gs.x, bE: EST.beamB, zE: gs.z};
  r.beams = r.beams || []; r.beams.push(bm);
  UI.room = r.id; UI.active = 'b:' + r.id + ':' + bm.id + ':z';
  if (UI.tool !== 'select') setTool('select');
  if (UI.view.startsWith('sec:')) UI.ssel = {kind: 'beam', id: bm.id}; else UI.sel = {kind: 'beam', id: bm.id};
  commit(); renderAll();
  toast(beamName(r, bm) + ' an Wand ' + wallName(r, wall) + ': Unterkante, Abstand von der Wand und Breite messen. Art rechts wählen.');
  return bm;
}
