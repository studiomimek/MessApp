/* MessApp – Eingabe: Stift, Finger, Maus
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   13  Eingabe: Stift, Finger, Maus
   ========================================================= */
const ptrs = new Map();
let G = null, penSeen = false;
const cpos = e => { const rc = cv.getBoundingClientRect(); return [e.clientX - rc.left, e.clientY - rc.top]; };

const snapStep = () => V.s > 140 ? 0.05 : 0.1;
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
  const order = planRooms().sort((a, b) => (b.id === UI.room) - (a.id === UI.room));
  let inside = null;
  for (const r of order) {
    const sol = solveRoom(r), S = sol.pts.map(w2s), n = S.length, cur = r.id === UI.room;
    if (cur) for (let i = 0; i < n; i++) if (dist(S[i], p) < 20) return {room: r.id, kind: 'corner', i};
    for (const o of r.openings) {
      const sp = openingSpan(r, o), A = w2s(sp.g.at(sp.s0)), B = w2s(sp.g.at(sp.s1)), C = lerp(A, B, .5);
      const inw = sv2(mul(sp.g.n, -1));
      if (segDist(p, A, B).d < 14 || dist(p, [C[0] + inw[0] * 18, C[1] + inw[1] * 18]) < 16 || (o.type === 'dormer' && segDist(p, w2s(add(sp.g.at(sp.s0 + sp.w / 2), mul(sp.g.n, -0.5))), C).d < 14)) return {room: r.id, kind: 'opening', id: o.id};
    }
    for (const s of r.sections) { const ln = sectionLine(r, s); if (ln && segDist(p, w2s(ln.S), w2s(ln.E)).d < 12) return {room: r.id, kind: 'section', id: s.id}; }
    for (const d of r.diags) if (d.a < n && d.b < n && segDist(p, S[d.a], S[d.b]).d < 12) return {room: r.id, kind: 'diag', id: d.id};
    let bw = -1, bd = 1e9;
    for (let i = 0; i < n; i++) {
      const d = segDist(p, S[i], S[(i + 1) % n]).d;
      // Wandmaß-Beschriftung liegt innen neben der Wand
      const a = sol.pts[i], b = sol.pts[(i + 1) % n], q = sv2(mul(outN(norm(sub(b, a))), -1)), m = lerp(S[i], S[(i + 1) % n], .5);
      const dl = dist(p, [m[0] + q[0] * 17, m[1] + q[1] * 17]);
      const dd = Math.min(d, dl < 22 ? 0 : 1e9);
      if (dd < bd) { bd = dd; bw = i; }
    }
    if (bd < 18) return {room: r.id, kind: 'wall', i: bw};
    if (!inside && pointInPoly(s2w(p), sol.pts)) inside = {room: r.id, kind: 'room'};
  }
  const nt = noteAt(p);
  if (nt) return {kind: 'note', id: nt.id};
  return inside;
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
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  if (e.pointerType === 'pen') penSeen = true;
  if (actx && actx.state === 'suspended') actx.resume();
  const p = cpos(e);
  ptrs.set(e.pointerId, p);
  if (ptrs.size === 2) {
    if (TOOLSTATE && ['stroke', 'rect', 'section', 'note'].includes(TOOLSTATE.kind)) TOOLSTATE = null;
    if (G && /^drag/.test(G.kind)) { commit(); }
    const [a, b] = [...ptrs.values()];
    G = {kind: 'pinch', d0: Math.max(dist(a, b), 10), m0: lerp(a, b, .5), V0: {...V}, cam: {dist: CAM.dist, t: CAM.t.slice()}, sv: UI.view.startsWith('sec:') && SV[UI.view.slice(4)] ? {...SV[UI.view.slice(4)]} : null};
    draw(); return;
  }
  if (ptrs.size > 2) return;
  G = {kind: 'press', p0: p, moved: false, type: e.pointerType};
  if (UI.view.startsWith('sec:')) G.sh = secHandles.reduce((best, h) => { const d = dist([h.x, h.y], p); return d < 22 && (!best || d < dist([best.x, best.y], p)) ? h : best; }, null);
  if (UI.view !== 'plan') return;
  const fingerPans = e.pointerType === 'touch' && penSeen;
  if (UI.tool === 'select') G.hit = hitPlan(p);
  else if (UI.tool === 'movefloor' && e.button === 0) {
    G = {kind: 'dragFloor', p0: p, w0: s2w(p), moved: false,
      rooms: P.rooms.filter(r => r.floor === UI.floor && !r.dock).map(r => { rebaseSketch(r); return {r, base: r.sketch.map(q => q.slice())}; }),
      notes: floorNotes().map(nt => ({nt, base: nt.type === 'text' ? nt.p.slice() : nt.pts.map(q => q.slice())}))};
  }
  else if (UI.tool === 'note' && UI.noteMode === 'text') { /* Tippen legt Text an (onTap) */ }
  else if (UI.tool === 'note' && !fingerPans && e.button === 0) {
    if (UI.noteMode === 'erase') { G.kind = 'erase'; eraseAt(p); }
    else { TOOLSTATE = {kind: 'note', pts: [s2w(p)]}; G.kind = 'tool'; }
  }
  else if (['sketch', 'rect', 'section'].includes(UI.tool) && !fingerPans && e.button === 0) {
    const w = s2w(p);
    TOOLSTATE = UI.tool === 'sketch' ? {kind: 'stroke', pts: [w]} : {kind: UI.tool, a: snapPt(w), b: null};
    G.kind = 'tool';
  }
});
cv.addEventListener('pointermove', e => {
  const p = cpos(e);
  if (!ptrs.has(e.pointerId)) {
    if (UI.view === 'plan' && UI.tool === 'corners' && TOOLSTATE && TOOLSTATE.kind === 'corners' && TOOLSTATE.pts.length) { TOOLSTATE.hover = snapCorner(s2w(p)); draw(); }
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
    draw(); return;
  }
  if (G.kind === 'tool') {
    const w = s2w(p);
    if (TOOLSTATE.kind === 'stroke' || TOOLSTATE.kind === 'note') { if (dist(w2s(TOOLSTATE.pts[TOOLSTATE.pts.length - 1]), p) > 2) TOOLSTATE.pts.push(w); }
    else TOOLSTATE.b = TOOLSTATE.kind === 'section' ? snapSectionEnd(TOOLSTATE.a, w) : snapPt(w);
    draw(); return;
  }
  if (G.kind === 'press') {
    if (dist(p, G.p0) < 7) return;
    G.moved = true;
    const h = G.hit;
    if (UI.view === 'plan') {
      if (UI.tool === 'select' && h && h.kind === 'corner') startVertexDrag(roomById(h.room), h.i);
      else if (UI.tool === 'select' && h && h.kind === 'note') {
        const nt = P.notes.find(x => x.id === h.id); UI.note = nt.id; UI.sel = null;
        G = {kind: 'dragNote', nt, w0: s2w(G.p0), base: nt.type === 'text' ? nt.p.slice() : nt.pts.map(q => q.slice())};
        renderPanel();
      }
      else if (UI.tool === 'select' && h && h.kind === 'opening') {
        const r = roomById(h.room), o = r.openings.find(x => x.id === h.id), sp = openingSpan(r, o);
        if (sp.locked) { toast('Lage ist gemessen (🔒). Zum Verschieben den Abstand löschen.'); G = {kind: 'pan', p0: G.p0, V0: {...V}}; }
        else G = {kind: 'dragOpening', room: r.id, id: o.id, off: (sp.s0 + sp.w / 2) - dot(sub(s2w(G.p0), sp.g.a), sp.g.d)};
        UI.room = r.id; UI.sel = {kind: 'opening', id: o.id};
      }
      else if (UI.tool === 'select' && h && h.kind === 'section') {
        const r = roomById(h.room), s = r.sections.find(x => x.id === h.id), ln = sectionLine(r, s);
        if (s.pos.ref && mv(s.pos.d) != null) { toast('Lage des Schnitts ist gemessen (🔒).'); G = {kind: 'pan', p0: G.p0, V0: {...V}}; }
        else G = {kind: 'dragSection', room: r.id, id: s.id, off: ln.pos - dot(sub(s2w(G.p0), ln.g.a), ln.g.d)};
        UI.room = r.id; UI.sel = {kind: 'section', id: s.id};
      }
      else if (UI.tool === 'select' && h && h.kind === 'wall') {
        const r = roomById(h.room), n = r.walls.length, i = h.i;
        rebaseSketch(r); UI.room = r.id; UI.sel = {kind: 'wall', i};
        const fixed = [(i - 1 + n) % n, (i + 1) % n].filter(j => mv(r.walls[j].len) != null);
        if (fixed.length) toast('Hinweis: Wand ' + fixed.map(j => wallName(r, j)).join(' und ') + ' hat ein festes Maß – die Wand bleibt deshalb wo sie ist. Schloss lösen zum Verschieben.');
        G = {kind: 'dragWall', room: r.id, i, w0: s2w(G.p0), base: r.sketch.map(q => q.slice())};
      }
      else if (UI.tool === 'select' && h && h.kind === 'room' && h.room === UI.room && roomById(h.room).dock) {
        const r = roomById(h.room);
        if (dockAnchor(r)) { toast('Lage ist über die gemeinsame Tür festgelegt'); G = {kind: 'pan', p0: G.p0, V0: {...V}}; }
        else { const pl = dockPlacement(r, solveLocal(r)); G = {kind: 'dragDock', room: r.id, w0: s2w(G.p0), e0: r.dock.e || 0, dp: pl ? pl.dp : [1, 0]}; }
      }
      else if (UI.tool === 'select' && h && h.kind === 'room' && h.room === UI.room) { const r = roomById(h.room); rebaseSketch(r); G = {kind: 'dragRoom', room: r.id, w0: s2w(G.p0), base: r.sketch.map(q => q.slice())}; }
      else G = {kind: 'pan', p0: G.p0, V0: {...V}};
    } else if (UI.view === '3d') G = {kind: 'orbit', p0: G.p0, yaw0: CAM.yaw, pitch0: CAM.pitch};
    else if (G.sh) G = {kind: 'dragSec', h: G.sh, p0: G.p0};
    else { const T = SV[UI.view.slice(4)]; G = {kind: 'panSec', p0: G.p0, T0: T ? {...T} : null}; }
  }
  const dx = p[0] - (G.p0 ? G.p0[0] : 0), dy = p[1] - (G.p0 ? G.p0[1] : 0);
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
  else if (G.kind === 'dragWall') dragWall(p);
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
  else if (G.kind === 'dragRoom') {
    const r = roomById(G.room); let d = sub(s2w(p), G.w0);
    if (snapOn()) d = ghostSnapMove(G.base, d) || [snapV(d[0]), snapV(d[1])];
    r.sketch = G.base.map(q => [q[0] + d[0], q[1] + d[1]]); solveCache.delete(r.id); draw();
  }
}, {passive: false});
function endPointer(e, cancel) {
  const p = cpos(e);
  ptrs.delete(e.pointerId);
  if (!G) return;
  if (G.kind === 'pinch') { if (!ptrs.size) G = null; else { const q = [...ptrs.values()][0]; G = {kind: 'press', p0: q, moved: true}; G = UI.view === 'plan' ? {kind: 'pan', p0: q, V0: {...V}} : null; } return; }
  const g = G; G = null;
  if (g.kind === 'tool') { if (cancel) { TOOLSTATE = null; draw(); } else finishTool(); return; }
  if (g.kind === 'erase') { if (g.erased) commit(); TOOLSTATE = null; draw(); return; }
  if (g.kind === 'dragFloor') { if (g.moved) { commit(); renderAll(); } return; }
  if (g.kind === 'press' && !g.moved && !cancel) { onTap(g.p0, g.hit); return; }
  if (g.kind === 'dragVertex') endVertexDrag(g);
  if (/^drag/.test(g.kind)) { commit(); renderAll(); }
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
// Fang auf das halbtransparent eingeblendete Geschoss: Ecken, sonst Wände
function ghostOn() { return !!UI.overlay && snapOn() && P.settings.snapGhost !== false; }
function ghostGeo() {
  return P.rooms.filter(r => r.floor === UI.overlay && !r.hidden).map(r => solveRoom(r).pts);
}
function ghostSnapPt(w, px) {
  if (!ghostOn()) return null;
  const tolC = (px || 14) / V.s, tolW = 9 / V.s;
  let best = null, bd = tolC;
  ghostGeo().forEach(pts => pts.forEach(q => { const d = dist(q, w); if (d < bd) { bd = d; best = q.slice(); } }));
  if (best) return best;
  bd = tolW;
  ghostGeo().forEach(pts => pts.forEach((a, k) => { const b = pts[(k + 1) % pts.length], sd = segDist(w, a, b); if (sd.d < bd) { bd = sd.d; best = sd.p || lerp(a, b, clamp(sd.t, 0, 1)); } }));
  return best;
}
// Verschiebung d so anpassen, dass eine bewegte Ecke genau auf einer Ecke des eingeblendeten Geschosses landet
function ghostSnapMove(base, d) {
  if (!ghostOn()) return null;
  const tol = 14 / V.s, G2 = ghostGeo().flat();
  let best = null, bd = tol;
  base.forEach(q => { const m = add(q, d); G2.forEach(g => { const e = dist(m, g); if (e < bd) { bd = e; best = sub(g, q); } }); });
  return best;
}
// Schnitt bearbeiten: Kniestock, Neigung, Decke und Gaube direkt im Schnittbild ziehen (setzt Schätzwerte, Messwerte bleiben)
function dragSec(p) {
  const f = findSection(UI.view.slice(4)); if (!f) return;
  const {r, s} = f, T = SV[s.id], h = G.h; if (!T) return;
  const x = (p[0] - T.ox) / T.s, z = (T.oy - p[1]) / T.s;
  const snapL = v => snapOn() ? Math.round(v / 0.05) * 5 / 100 : Math.round(v * 1000) / 1000;
  const snapA = v => snapOn() ? Math.round(v) : Math.round(v * 10) / 10;
  const o = h.dormer ? r.openings.find(q => q.id === h.dormer) : null, side = h.side && s[h.side];
  let txt = '';
  if (h.kind === 'hk') { side.hkE = clamp(snapL(z), 0, 6); txt = 'Kniestock ≈' + fmtM(side.hkE); }
  else if (h.kind === 'top') { s.topE = clamp(snapL(z), 0.5, 10); txt = 'Decke ≈' + fmtM(s.topE); }
  else if (h.kind === 'gh') { const v = clamp(snapL(z), 0.3, 6); if (o) o.ghE = v; else side.ghE = v; txt = 'Gaubenwand ≈' + fmtM(v); }
  else if (h.kind === 'bm' || h.kind === 'bb') {
    const bm = (s.beams || []).find(q => q.id === h.bid); if (!bm) return;
    const x0w = (G.p0[0] - T.ox) / T.s, z0w = (T.oy - G.p0[1]) / T.s, b = h.xb - h.xa;
    if (h.kind === 'bm') {
      if (mv(bm.z) == null) bm.zE = clamp(snapL(h.z + z - z0w), 0.3, 8);
      if (mv(bm.x) == null) { const xa = clamp(h.xa + x - x0w, 0.02, h.W - b - 0.02); bm.xE = clamp(snapL(bm.side === 'R' ? h.W - xa - b : xa), 0.02, h.W); }
      const sp = beamSpan(bm, h.W);
      txt = beamName(s, bm) + ' UK ≈' + fmtM(sp.z) + ' · Abstand ≈' + fmtM(bm.side === 'R' ? h.W - sp.xb : sp.xa);
    } else {
      bm.bE = clamp(snapL(b + (x - x0w) * (bm.side === 'R' ? -1 : 1)), 0.04, 1.5);
      txt = beamName(s, bm) + ' Breite ≈' + fmtM(bm.bE);
    }
  }
  else if (h.kind === 'a' || h.kind === 'ga') {
    const dx = Math.max(1e-3, (x - h.px) * h.dir), v0 = Math.atan2(z - h.pz, dx) / DEG;
    const v = h.kind === 'a' ? clamp(snapA(v0), 3, 85) : clamp(snapA(v0), 0, 45);
    if (h.kind === 'a') side.aE = v; else if (o) o.gaE = v; else side.gaE = v;
    txt = (h.kind === 'a' ? 'Neigung ≈' : 'Gaubendach ≈') + fmtA(v) + '°';
  }
  G.lbl = txt; G.lp = p; draw();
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
  let off = dot(sub(s2w(p), G.w0), nn);
  if (snapOn()) off = snapV(off);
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
async function textNoteAt(p) {
  const hit = floorNotes().find(nt => nt.type === 'text' && textHit(nt, p));
  const txt = await askText(hit ? 'Text ändern (leer = löschen)' : 'Text für die Notiz', hit ? hit.text : '');
  if (txt === null) return;
  if (hit) { if (txt.trim()) hit.text = txt; else P.notes = P.notes.filter(x => x !== hit); }
  else if (txt.trim()) P.notes.push({id: uid(), type: 'text', floor: UI.floor, p: s2w(p), text: txt, size: 15});
  commit(); renderActbar(); draw();
}
function eraseAt(p) {
  const before = P.notes.length;
  P.notes = P.notes.filter(nt => {
    if ((nt.floor || P.floors[0].id) !== UI.floor) return true;
    if (nt.type === 'text') return !textHit(nt, p);
    const S = nt.pts.map(w2s); for (let k = 0; k < S.length - 1; k++) if (segDist(p, S[k], S[k + 1]).d < 12) return false; return S.length !== 1 || dist(S[0], p) > 12; });
  if (P.notes.length !== before) { if (G) G.erased = true; draw(); }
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
    const sk = straighten(T.pts, 14 / V.s, 28 / V.s);
    if (!sk || Math.abs(polyArea(sk)) < 0.5) { toast('Kein Raum erkannt: Umriss geschlossen und mit deutlichen Ecken zeichnen'); draw(); return; }
    addRoom(sk); return;
  }
  if (T.kind === 'rect' && T.b) {
    const x0 = Math.min(T.a[0], T.b[0]), x1 = Math.max(T.a[0], T.b[0]), y0 = Math.min(T.a[1], T.b[1]), y1 = Math.max(T.a[1], T.b[1]);
    if (x1 - x0 < 0.3 || y1 - y0 < 0.3) { draw(); return; }
    const R = v => Math.round(v * 100) / 100;
    addRoom([[R(x0), R(y0)], [R(x1), R(y0)], [R(x1), R(y1)], [R(x0), R(y1)]]); return;
  }
  if (T.kind === 'section' && T.b) { finishSection(T.a, T.b); return; }
  if (T.kind === 'note') {
    if (T.pts.length < 2) { draw(); return; }
    const pts = rdp(T.pts, 0.8 / V.s).map(q => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000]);
    P.notes.push({id: uid(), floor: UI.floor, pts}); commit(); renderActbar(); draw(); return;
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
  if (UI.view === 'plan') {
    const t = UI.tool;
    if (t === 'select') return tapSelect(hit);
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
    const tg = secTargets.find(t => Math.abs(p[0] - t.x) < t.w / 2 + 8 && Math.abs(p[1] - t.y) < t.h / 2 + 8);
    if (!tg) return;
    const path = tg.path, fd = field(path);
    if (!fd) return;
    if (UI.chip && fd.kind === 'len') { useChip(UI.chip, path); return; }
    if (fd.kind === 'ang') { startEdit(path); return; }
    setActive(path); renderPanel(); draw();
  }
}
function tapSelect(hit) {
  const hadNote = !!UI.note; UI.note = null;
  if (hit && hit.kind === 'note') { UI.note = hit.id; UI.sel = null; renderAll(); return; }
  if (!hit) { if (UI.sel || hadNote) { UI.sel = null; renderAll(); } return; }
  const r = roomById(hit.room);
  if (UI.chip && (hit.kind === 'wall' || hit.kind === 'diag')) { UI.room = r.id; useChip(UI.chip, hit.kind === 'wall' ? 'w:' + r.id + ':' + hit.i : 'd:' + r.id + ':' + hit.id); return; }
  if (hit.kind === 'room') { UI.room = r.id; UI.sel = null; renderAll(); return; }
  selectItem(r, {kind: hit.kind, i: hit.i, id: hit.id});
}
