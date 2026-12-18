/* MessApp – drawing: plan and room status
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md). */
'use strict';

/* ---------- Plan ---------- */
function drawPlan() {
  if (V.s > 140) grid(0.1, '#efede8');
  grid(1, '#e2dfd8');
  if (!P.rooms.length && !TOOLSTATE) {
    label('Werkzeug „Skizze“, „Ecken“ oder „Rechteck“ wählen und einen Raum zeichnen', CW / 2, CH / 2, {color: '#8a8a8f', weight: 500, size: 15});
  }
  if (UI.overlay) P.rooms.filter(r => r.floor === UI.overlay).forEach(drawGhost);
  const sel = roomById(UI.room);
  planRooms().filter(r => r !== sel).forEach(r => drawRoom(r, false));
  if (sel && !sel.hidden && sel.floor === UI.floor) drawRoom(sel, true);
  drawVoidsAbove();   // Void: floor openings in the storey above (parts.js)
  drawPhotosPlan();   // [Photos]
  drawNotes();
  drawToolOverlay();
}
// other storey semi-transparent (as in Archicad)
function drawGhost(r) {
  const sol = solveRoom(r), S = sol.pts.map(w2s);
  const outer = bandPoly(sol.pts, r.walls.map((w, i) => wallT(r, i))).map(w2s);
  ctx.save(); ctx.globalAlpha = 0.45;
  ctx.beginPath(); poly(outer); poly(S.slice().reverse()); ctx.fillStyle = '#b9c7d8'; ctx.fill('evenodd');
  ctx.beginPath(); poly(S); ctx.strokeStyle = '#5b7699'; ctx.lineWidth = 1; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
  const c = w2s(polyCentroid(sol.pts));
  label(r.name, c[0], c[1], {size: 11, weight: 500, color: '#5b7699'});
  ctx.restore();
}
function drawNotes() {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  floorNotes().forEach(nt => {
    if (nt.type === 'text') {
      const q = w2s(nt.p), hot = nt.id === (TOOLSTATE && TOOLSTATE.hot), sel = nt.id === UI.note;
      if (sel || UI.notesSel.includes(nt.id)) { ctx.font = '600 ' + (nt.size || 15) + 'px -apple-system, Segoe UI, sans-serif'; const ls = String(nt.text || '').split('\n'), w = Math.max(...ls.map(l => ctx.measureText(l).width)); ctx.fillStyle = 'rgba(28,111,209,.12)'; ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1.5; roundRect(q[0] - 5, q[1] - 5, w + 10, ls.length * ((nt.size || 15) + 4) + 8, 6); ctx.fill(); ctx.stroke(); }
      ctx.font = '600 ' + (nt.size || 15) + 'px -apple-system, Segoe UI, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      String(nt.text || '').split('\n').forEach((ln, k) => { ctx.fillStyle = hot ? '#e03131' : '#2b4c7e'; ctx.fillText(ln, q[0], q[1] + k * ((nt.size || 15) + 4)); });
      return;
    }
    if (!nt.pts || nt.pts.length < 2) return;
    if (nt.id === UI.note || UI.notesSel.includes(nt.id)) { ctx.beginPath(); poly(nt.pts.map(w2s), false); ctx.strokeStyle = 'rgba(28,111,209,.3)'; ctx.lineWidth = 10; ctx.stroke(); }
    ctx.beginPath(); poly(nt.pts.map(w2s), false);
    ctx.strokeStyle = nt.id === (TOOLSTATE && TOOLSTATE.hot) ? '#e03131' : (nt.color || '#2b4c7e'); ctx.lineWidth = 2.2; ctx.stroke();
  });
  ctx.restore();
}
const HL_COL = {1: '#e8590c', 1.5: '#e0a100', 2: '#2b8a3e'};
function drawHeightLines(r) {
  if (!roomRoof(r).sloped) return;
  ctx.save(); ctx.lineWidth = 1.3; ctx.setLineDash([7, 4]);
  [1, 1.5, 2].forEach(h => {
    const segs = heightLines(r, h); if (!segs.length) return;
    ctx.strokeStyle = HL_COL[h]; ctx.beginPath();
    segs.forEach(([a, b]) => { const A = w2s(a), B = w2s(b); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); });
    ctx.stroke();
    const lg = segs.reduce((m, s) => dist(s[0], s[1]) > dist(m[0], m[1]) ? s : m), A = w2s(lg[0]), B = w2s(lg[1]);
    if (dist(A, B) > 50) { const m = lerp(A, B, .5); ctx.setLineDash([]); label(fmt(h, 1) + ' m', m[0], m[1], {size: 10, weight: 600, color: HL_COL[h], bg: 'rgba(255,253,249,.92)', rot: readableRot(B[0] - A[0], B[1] - A[1])}); ctx.setLineDash([7, 4]); }
  });
  ctx.restore();
}
// Purlins in the plan: edges of the underside dash-dotted (element above the cutting plane)
function drawBeamsPlan(r) {
  const rf = roomRoof(r); if (!rf.strips.length) return;
  ctx.save();
  rf.strips.forEach(st => {
    const sel = UI.sel && UI.sel.kind === 'beam' && UI.sel.id === st.bm.id && r.id === UI.room;
    const col = sel ? '#e8590c' : '#8d6e63';
    ctx.lineWidth = sel ? 2.2 : 1.4; ctx.setLineDash([12, 4, 2, 4]); ctx.strokeStyle = col;
    let best = null;
    [st.d0, st.d1].forEach((dd, k) => {
      const L = stripLine(rf.base, st.inw, st.c + dd);
      segInside(L.a, L.b, rf.base).forEach(([a, b]) => {
        const A = w2s(a), B = w2s(b); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
        if (k === 1 && (!best || dist(A, B) > dist(best[0], best[1]))) best = [A, B];
      });
    });
    if (sel) {   // light fill for the strip
      const pc = okPoly(clipHalf(clipHalf(rf.base, -st.inw[0], -st.inw[1], st.c + st.d0), st.inw[0], st.inw[1], -st.c - st.d1));
      if (pc) { ctx.setLineDash([]); ctx.beginPath(); poly(pc.map(w2s)); ctx.fillStyle = 'rgba(232,89,12,.12)'; ctx.fill(); }
    }
    if (mv(st.bm.x) != null) {   // fixed distance from the wall: dimension line perpendicular to the wall
      const g = wallGeom(r, st.bm.wall), p0 = g.at(g.L * 0.3), p1 = add(p0, mul(st.inw, st.d0)), A0 = w2s(p0), A1 = w2s(p1);
      ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = col; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(A0[0], A0[1]); ctx.lineTo(A1[0], A1[1]); ctx.stroke();
      [A0, A1].forEach(p => { ctx.beginPath(); ctx.arc(p[0], p[1], 2.5, 0, 7); ctx.fillStyle = col; ctx.fill(); });
      const mm = lerp(A0, A1, .5);
      label((st.bm.x && st.bm.x.src === 'lock' ? '🔒' : '') + fmtM(mv(st.bm.x)), mm[0], mm[1], {size: 10, weight: 600, color: col, bg: 'rgba(255,253,249,.92)', rot: readableRot(A1[0] - A0[0], A1[1] - A0[1])});
      ctx.restore();
    }
    if (best && dist(best[0], best[1]) > 70) {
      const [A, B] = best, m = lerp(A, B, .5), n = norm([B[1] - A[1], A[0] - B[0]]), toIn = dot(n, sv2(st.inw)) > 0 ? 1 : -1;
      ctx.setLineDash([]);
      label(beamName(r, st.bm) + ' UK ' + (st.est.z ? '≈' : st.bm.z && st.bm.z.src === 'lock' ? '🔒' : '') + fmt(st.z, 2), m[0] + n[0] * 10 * toIn, m[1] + n[1] * 10 * toIn, {size: 10, weight: 600, color: col, bg: 'rgba(255,253,249,.92)', rot: readableRot(B[0] - A[0], B[1] - A[1])});
    }
  });
  ctx.restore();
}
// Parts of segment a–b inside the polygon
function segInside(a, b, poly) {
  const d = sub(b, a), ts = [0, 1];
  poly.forEach((p, k) => {
    const q = poly[(k + 1) % poly.length], e = sub(q, p), c = cross(d, e); if (Math.abs(c) < 1e-14) return;
    const t = cross(sub(p, a), e) / c, u = cross(sub(p, a), d) / c; if (t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
  });
  ts.sort((x, y) => x - y);
  const out = [];
  for (let k = 0; k < ts.length - 1; k++) { const p = add(a, mul(d, ts[k])), q = add(a, mul(d, ts[k + 1])); if (dist(p, q) > 1e-6 && pointInPoly(lerp(p, q, .5), poly)) out.push([p, q]); }
  return out;
}
function wallLabelText(r, sol, i) {
  const m = r.walls[i].len, v = mv(m);
  if (v != null) return {t: (m && m.src === 'lock' ? '🔒' : '') + fmtM(v), st: 'meas'};
  if (sol.wallState[i] === 'calc') return {t: fmtM(sol.lens[i]), st: 'calc'};
  return {t: '≈' + fmt(sol.lens[i], 2), st: 'est'};
}
function drawRoom(r, selected) {
  const sol = solveRoom(r), pts = sol.pts, n = pts.length;
  const S = pts.map(w2s);
  const offs = r.walls.map((w, i) => wallT(r, i));
  const outer = bandPoly(pts, offs).map(w2s);
  ctx.save();
  if (!selected) ctx.globalAlpha = 0.55;
  // Wall band
  ctx.beginPath(); poly(outer); poly(S.slice().reverse());
  ctx.fillStyle = '#d9d4ca'; ctx.fill('evenodd');
  // Floor
  ctx.beginPath(); poly(S); ctx.fillStyle = r.outside ? (selected ? '#eef7ee' : '#f2f8f1') : selected ? '#fffdf9' : '#fbfaf7'; ctx.fill();   // Outdoor space greenish
  // Openings (cut the wall band)
  r.openings.forEach(o => drawOpening(r, o, selected));
  // Height lines under slopes (1.0 / 1.5 / 2.0 m)
  if (P.settings.heightLines !== false) drawHeightLines(r);
  drawBeamsPlan(r);
  drawKehlPlan(r);   // Beams across the wall (kehl.js)
  drawPartsPlan(r, selected);   // Built-ins (parts.js)
  // Outlines
  ctx.beginPath(); poly(outer); ctx.strokeStyle = '#9b958a'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); poly(S); ctx.strokeStyle = '#1d1d1f'; ctx.lineWidth = 2; ctx.stroke();
  // Highlights
  const act = UI.active && UI.active.split(':');
  for (let i = 0; i < n; i++) {
    const a = S[i], b = S[(i + 1) % n];
    const isAct = act && act[0] === 'w' && act[1] === r.id && +act[2] === i;
    const isSel = selected && UI.sel && UI.sel.kind === 'wall' && UI.sel.i === i;
    if (isAct || isSel) {
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = isAct ? '#e8590c' : '#1c6fd1'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
    }
  }
  // Diagonals
  r.diags.forEach(d => {
    if (d.a >= n || d.b >= n) return;
    const a = S[d.a], b = S[d.b], isAct = UI.active === 'd:' + r.id + ':' + d.id, isSel = selected && UI.sel && UI.sel.kind === 'diag' && UI.sel.id === d.id;
    ctx.setLineDash([7, 5]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = isAct ? '#e8590c' : isSel ? '#1c6fd1' : '#5c7cfa'; ctx.lineWidth = isAct || isSel ? 3 : 1.5; ctx.stroke(); ctx.setLineDash([]);
    const m = lerp(a, b, 0.5), v = mv(d.len);
    label(v != null ? fmtM(v) : '?', m[0], m[1], {bg: isAct ? '#fff1e8' : '#eef2ff', border: isAct ? '#e8590c' : null, color: '#364fc7', size: 12, rot: readableRot(b[0] - a[0], b[1] - a[1])});
  });
  // Section lines
  r.sections.forEach((s, k) => drawSectionLine(r, s, selected));
  // Wall dimensions
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], d = norm(sub(b, a)), inN = mul(outN(d), -1);
    const A = S[i], B = S[(i + 1) % n], lt = wallLabelText(r, sol, i);
    if (dist(A, B) < (lt.st === 'meas' ? 6 : 24)) continue;   // fixed dimensions also on short walls
    const q = sv2(inN), m = lerp(A, B, freeSpot(r, i, sol.lens[i]));
    const isAct = act && act[0] === 'w' && act[1] === r.id && +act[2] === i;
    label(lt.t, m[0] + q[0] * 17, m[1] + q[1] * 17, {rot: readableRot(B[0] - A[0], B[1] - A[1]), color: lt.st === 'est' ? '#9a9a9f' : '#1d1d1f',
      italic: lt.st !== 'meas', weight: lt.st === 'meas' ? 700 : 500, bg: isAct ? '#fff1e8' : 'rgba(255,253,249,.85)', border: isAct ? '#e8590c' : null});
  }
  // Corners
  if (selected) {
    for (let i = 0; i < n; i++) {
      const dp = norm(sub(pts[i], pts[(i - 1 + n) % n])), dn = norm(sub(pts[(i + 1) % n], pts[i]));
      let bis = norm(add(outN(dp), outN(dn))); if (vlen(add(outN(dp), outN(dn))) < 1e-6) bis = outN(dn);
      const q = sv2(bis), tt = Math.max(offs[i], offs[(i - 1 + n) % n]) * V.s;
      const isSel = UI.sel && UI.sel.kind === 'corner' && UI.sel.i === i;
      const x = S[i][0] + q[0] * (tt + 14), y = S[i][1] + q[1] * (tt + 14);
      ctx.beginPath(); ctx.arc(x, y, 10, 0, 2 * Math.PI); ctx.fillStyle = isSel ? '#1c6fd1' : '#fff'; ctx.fill();
      ctx.strokeStyle = isSel ? '#1c6fd1' : '#9b958a'; ctx.lineWidth = 1; ctx.stroke();
      label(letter(i), x, y, {size: 11, color: isSel ? '#fff' : '#555'});
      ctx.beginPath(); ctx.arc(S[i][0], S[i][1], 3, 0, 2 * Math.PI); ctx.fillStyle = '#1d1d1f'; ctx.fill();
      if (r.corners[i].mode === 'fix') label(fmt(r.corners[i].ang, 1) + '°', x + q[0] * 20, y + q[1] * 20, {size: 11, color: '#1c6fd1'});
    }
  } else {   // fixed angles also when the room is not selected
    for (let i = 0; i < n; i++) {
      if (r.corners[i].mode !== 'fix') continue;
      const dp = norm(sub(pts[i], pts[(i - 1 + n) % n])), dn = norm(sub(pts[(i + 1) % n], pts[i]));
      let bis = norm(add(outN(dp), outN(dn))); if (vlen(add(outN(dp), outN(dn))) < 1e-6) bis = outN(dn);
      const q = sv2(bis), tt = Math.max(offs[i], offs[(i - 1 + n) % n]) * V.s;
      label(fmt(r.corners[i].ang, 1) + '°', S[i][0] + q[0] * (tt + 16), S[i][1] + q[1] * (tt + 16), {size: 10, color: '#1c6fd1'});
    }
  }
  // docked wall: thickness inside the wall strip
  if (r.dock && r.dock.wall < n) {
    const i = r.dock.wall, a = pts[i], b = pts[(i + 1) % n], o = outN(norm(sub(b, a))), t = wallT(r, i);
    const m = w2s(add(lerp(a, b, .5), mul(o, t / 2)));
    if (t * V.s > 9) label(fmt(t * 100, 1).replace(/,0$/, '') + ' cm', m[0], m[1], {size: 10, weight: 600, color: '#fff', bg: mv(r.dock.t) != null ? '#1c6fd1' : '#9b958a', rot: readableRot(S[(i + 1) % n][0] - S[i][0], S[(i + 1) % n][1] - S[i][1])});
  }
  // Room name and area
  const c = w2s(polyCentroid(pts));
  label((r.name || 'Raum') + (r.outside ? ' (außen)' : ''), c[0], c[1] - 9, {size: 14, weight: 700});
  const st = roomStatus(r), rfA = roomRoof(r), net = rfA.ded && rfA.ded.area > 1e-4;
  label(fmt(net ? rfA.area : sol.area, 2) + ' m²' + (net ? ' netto' : '') + (st.level === 'ok' ? '  ✓' : st.level === 'err' || st.level === 'warn' ? '  ⚠' : ''), c[0], c[1] + 9,
    {size: 12, weight: 500, color: st.level === 'err' ? '#d6336c' : st.level === 'warn' ? '#c77700' : '#555'});
  if (mv(r.fz) != null) { const dz = roomDz(r); label('Fußboden ' + (dz >= 0 ? '+' : '−') + fmtM(Math.abs(dz)), c[0], c[1] + 26, {size: 11, weight: 600, color: '#fff', bg: '#7048e8'}); }   // Split level / steps (0.8)
  ctx.restore();
}
// Position on the wall (0..1) for the wall dimension, preferably not above an opening
function freeSpot(r, i, L) {
  const spans = r.openings.filter(o => o.wall === i && o.type !== 'roofwin').map(o => { const sp = openingSpan(r, o); return [sp.s0 - 0.15, sp.s1 + 0.15]; }).sort((a, b) => a[0] - b[0]);
  if (!spans.length || L <= 0) return 0.5;
  let best = null, cur = 0;
  const consider = (a, b) => { if (b - a > (best ? best[1] - best[0] : -1)) best = [a, b]; };
  spans.forEach(([a, b]) => { consider(cur, Math.max(cur, a)); cur = Math.max(cur, b); });
  consider(cur, L);
  if (!best || best[1] - best[0] < 0.4) return 0.5;
  return clamp((best[0] + best[1]) / 2 / L, 0.05, 0.95);
}
function drawOpening(r, o, selected) {
  const sp = openingSpan(r, o), g = sp.g, t = wallT(r, o.wall);
  const a = g.at(Math.max(sp.s0, 0)), b = g.at(Math.min(sp.s1, g.L)), out = g.n, inw = mul(out, -1);
  const A = w2s(a), B = w2s(b), Ao = w2s(add(a, mul(out, t))), Bo = w2s(add(b, mul(out, t)));
  const isSel = selected && UI.sel && UI.sel.kind === 'opening' && UI.sel.id === o.id;
  const act = UI.active && UI.active.startsWith('o:' + r.id + ':' + o.id);
  const col = act ? '#e8590c' : isSel ? '#1c6fd1' : '#1d1d1f';
  if (o.type === 'roofwin') { drawRoofWinPlan(r, o, sp, isSel, act); return; }   // Roof window lies in the roof plane (parts.js)
  if (o.type !== 'dormer') {
    ctx.beginPath(); poly([A, B, Bo, Ao]); ctx.fillStyle = '#fffdf9'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(Ao[0], Ao[1]); ctx.moveTo(B[0], B[1]); ctx.lineTo(Bo[0], Bo[1]);
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke();
  }
  if (o.type === 'window') {
    ctx.beginPath();
    [0.4, 0.6].forEach(f => { const p = w2s(add(a, mul(out, t * f))), q = w2s(add(b, mul(out, t * f))); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); });
    ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke();
  } else if (o.type === 'door' && sp.linked) {
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = col; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
  } else if (o.type === 'door') {
    const w = sp.w, hingeA = (o.hinge || 'a') === 'a', outw = o.swing === 'out';
    const base = outw ? t : 0, H = add(hingeA ? a : b, mul(out, base)), F = add(hingeA ? b : a, mul(out, base));
    const Hs = w2s(H), Fs = w2s(F), leaf = w2s(add(H, mul(outw ? out : inw, w)));
    ctx.beginPath(); ctx.moveTo(Hs[0], Hs[1]); ctx.lineTo(leaf[0], leaf[1]); ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke();
    const a0 = Math.atan2(Fs[1] - Hs[1], Fs[0] - Hs[0]), a1 = Math.atan2(leaf[1] - Hs[1], leaf[0] - Hs[0]);
    ctx.beginPath(); ctx.arc(Hs[0], Hs[1], w * V.s, a0, a1, wrapPi(a1 - a0) < 0); ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(Hs[0], Hs[1], 3, 0, 7); ctx.fillStyle = col; ctx.fill();
  } else if (o.type === 'dormer') {
    const dg = dormerGeom(r, o), dc = act || isSel ? col : DORMER_COL;
    const c1 = w2s(add(a, mul(inw, dg.xg))), c2 = w2s(add(b, mul(inw, dg.xg)));
    ctx.save();
    ctx.beginPath(); poly([A, B, c2, c1]); ctx.fillStyle = 'rgba(160,82,45,.10)'; ctx.fill();
    ctx.clip();
    ctx.beginPath();   // Hatching
    const span = dist(A, c2) + dist(B, c1);
    const dirS = norm(sub(B, A)), nrm = norm(sub(c1, A));
    for (let k = -span; k < span; k += 9) { const p0 = add(A, mul(dirS, k)); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p0[0] + (nrm[0] + dirS[0]) * span, p0[1] + (nrm[1] + dirS[1]) * span); }
    ctx.strokeStyle = 'rgba(160,82,45,.28)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    ctx.beginPath(); poly([A, B, c2, c1]); ctx.strokeStyle = dc; ctx.lineWidth = 2; ctx.setLineDash([8, 4]); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = dc; ctx.lineWidth = 3; ctx.stroke();
    const m = lerp(c1, c2, 0.5), mm = lerp(lerp(A, B, .5), m, .5), wv = mv(o.w);
    label(openingName(r, o), mm[0], mm[1] - 9, {size: 12, color: '#fff', bg: DORMER_COL, weight: 700});
    label(wv != null ? (o.w && o.w.src === 'lock' ? '🔒' : '') + fmtM(wv) : '≈' + fmt(sp.w, 2), mm[0], mm[1] + 11, {size: 11, color: wv != null ? '#1c6fd1' : '#9a9a9f', italic: wv == null, bg: 'rgba(255,253,249,.85)'});
  }
  if (isSel || act) {
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.stroke();
  }
  // Width and fixed distance: fixed (measured or locked) values always, estimated ones only when zoomed in enough
  {
    const q = sv2(inw), m = lerp(A, B, 0.5), w = mv(o.w), lk = mm => mm && mm.src === 'lock' ? '🔒' : '';
    if (o.type !== 'dormer' && (V.s > 35 || w != null)) label((w != null ? lk(o.w) + fmtM(w) : '≈' + fmt(sp.w, 2)), m[0] + q[0] * 36, m[1] + q[1] * 36, {size: 11, weight: w != null ? 600 : 400, italic: w == null, color: w != null ? '#1c6fd1' : '#9a9a9f', rot: readableRot(B[0] - A[0], B[1] - A[1])});
    if (sp.locked && mv(o.pos.d) != null) dimAlongWall(g, o.pos.ref === 'a' ? 0 : g.L, o.pos.ref === 'a' ? sp.s0 : sp.s1, t + 14 / V.s, lk(o.pos.d) + fmtM(mv(o.pos.d)), '#1c6fd1');
  }
}
// Dimension line outside wall g, from s0 to s1 (position on the wall), at distance off
function dimAlongWall(g, s0, s1, off, txt, col) {
  const out = g.n, P0 = w2s(add(g.at(s0), mul(out, off))), P1 = w2s(add(g.at(s1), mul(out, off)));
  ctx.save(); ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.moveTo(P0[0], P0[1]); ctx.lineTo(P1[0], P1[1]); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
  [P0, P1].forEach(p => { ctx.beginPath(); ctx.arc(p[0], p[1], 2.5, 0, 7); ctx.fillStyle = col; ctx.fill(); });
  const mm = lerp(P0, P1, .5), qo = sv2(out), big = dist(P0, P1) > 30;
  label(txt, mm[0] + qo[0] * (big ? 10 : 22), mm[1] + qo[1] * (big ? 10 : 22), {size: 11, color: col, bg: 'rgba(246,245,242,.9)', rot: readableRot(P1[0] - P0[0], P1[1] - P0[1])});
  ctx.restore();
}
function drawSectionLine(r, s, selected) {
  const ln = sectionLine(r, s); if (!ln) return;
  const k = sectionIndex(s), col = SEC_COLORS[k % SEC_COLORS.length];
  const A = w2s(ln.S), B = w2s(ln.E), isSel = selected && UI.sel && UI.sel.kind === 'section' && UI.sel.id === s.id;
  ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = col; ctx.lineWidth = isSel ? 4 : 2; ctx.setLineDash([14, 4, 3, 4]); ctx.stroke(); ctx.setLineDash([]);
  const v = sv2(rot(ln.u, Math.PI / 2));
  [A, B].forEach(p => {
    const q = [p[0] + v[0] * 18, p[1] + v[1] * 18];
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
    const h = norm([q[0] - p[0], q[1] - p[1]]), w = [-h[1], h[0]];
    ctx.beginPath(); ctx.moveTo(q[0] + h[0] * 6, q[1] + h[1] * 6); ctx.lineTo(q[0] + w[0] * 5, q[1] + w[1] * 5); ctx.lineTo(q[0] - w[0] * 5, q[1] - w[1] * 5); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  });
  const u = sv2(ln.u);
  if (s.pos && s.pos.d && mv(s.pos.d) != null) {   // fixed position of the section on the wall: always show
    const g = wallGeom(r, s.wall), st = posOnWall(r, s.wall, ln.S);
    dimAlongWall(g, s.pos.ref === 'b' ? g.L : 0, st, wallT(r, s.wall) + 30 / V.s, (s.pos.d && s.pos.d.src === 'lock' ? '🔒' : '') + fmtM(mv(s.pos.d)), col);
  }
  label(s.name, A[0] - u[0] * 16, A[1] - u[1] * 16, {size: 12, color: '#fff', bg: col});
  label(s.name, B[0] + u[0] * 16, B[1] + u[1] * 16, {size: 12, color: '#fff', bg: col});
}
const sectionIndex = s => { let k = 0; for (const r of P.rooms) for (const x of r.sections) { if (x === s) return k; k++; } return k; };
function drawToolOverlay() {
  const g = typeof G !== 'undefined' ? G : null;
  if (UI.view === 'plan') drawSelExtras();
  if (g && /^(dragWall|dragVertex|dragBeam|rotRoom|rotSection|dragMulti|dragPart|dragPartSize|dragPartVtx)$/.test(g.kind) && g.lbl) { const q = w2s(g.lbl.p); label(g.lbl.t, q[0], q[1] - 26, {size: 12, bg: '#1c6fd1', color: '#fff'}); }
  if (UI.view === 'plan' && UI.msel.length) {   // corners selected with the marquee
    ctx.save();
    mselPts().forEach(q => { const s = w2s(q); ctx.beginPath(); ctx.arc(s[0], s[1], 7, 0, 7); ctx.fillStyle = 'rgba(28,111,209,.25)'; ctx.fill(); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 2; ctx.stroke(); });
    const bb = mselBox(); if (bb && UI.msel.length > 1) { ctx.setLineDash([6, 4]); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1.2; ctx.strokeRect(bb[0] - 14, bb[1] - 14, bb[2] - bb[0] + 28, bb[3] - bb[1] + 28); }
    ctx.restore();
  }
  if (g && g.kind === 'fence') {
    const a = w2s(g.a), b = w2s(g.b);
    ctx.save(); ctx.setLineDash([5, 4]); ctx.fillStyle = 'rgba(28,111,209,.08)'; ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1.5;
    ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); ctx.restore();
  }
  if (g && ghostMark && UI.view === 'plan') { const q = w2s(ghostMark); ctx.beginPath(); ctx.arc(q[0], q[1], 9, 0, 7); ctx.strokeStyle = '#c2255c'; ctx.lineWidth = 2.5; ctx.stroke(); }
  // notes selected with the rectangle
  if (UI.tool === 'note' && UI.noteMode === 'box' && UI.notesSel.length) {
    const bb = notesSelBox();
    if (bb) { ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1.5; ctx.strokeRect(bb[0] - 8, bb[1] - 8, bb[2] - bb[0] + 16, bb[3] - bb[1] + 16); ctx.restore(); }
  }
  const T = TOOLSTATE; if (!T) return;
  ctx.save();
  if (T.kind === 'nbox') {
    const a = w2s(T.a), b = w2s(T.b);
    ctx.setLineDash([5, 4]); ctx.fillStyle = 'rgba(28,111,209,.08)'; ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1.5;
    ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); ctx.setLineDash([]);
  }
  if (T.kind === 'stroke' && T.pts.length > 1) {
    ctx.beginPath(); poly(T.pts.map(w2s), false); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
  }
  if (T.kind === 'corners' && T.pts.length) {
    const S = T.pts.map(w2s);
    ctx.beginPath(); poly(S, false); if (T.hover) ctx.lineTo(...w2s(T.hover)); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 2; ctx.stroke();
    S.forEach((p, i) => { ctx.beginPath(); ctx.arc(p[0], p[1], i === 0 ? 9 : 5, 0, 7); ctx.fillStyle = i === 0 ? 'rgba(28,111,209,.25)' : '#1c6fd1'; ctx.fill(); });
    if (T.hover) { const L = dist(T.pts[T.pts.length - 1], T.hover); const h = w2s(T.hover); label('≈' + fmt(L, 2) + ' m', h[0] + 14, h[1] - 14, {size: 12, align: 'left', bg: '#fff'}); }
  }
  if (T.kind === 'pwall' && T.pts.length) drawPWallTool(T);
  if (T.kind === 'rect' && T.b) {
    const a = w2s(T.a), b = w2s(T.b);
    ctx.setLineDash([6, 4]); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 2; ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); ctx.setLineDash([]);
    label('≈' + fmt(Math.abs(T.b[0] - T.a[0]), 2) + ' × ' + fmt(Math.abs(T.b[1] - T.a[1]), 2) + ' m', b[0] + 10, b[1] + 16, {size: 12, align: 'left', bg: '#fff'});
  }
  if (T.kind === 'note' && T.pts.length > 1) {
    ctx.beginPath(); poly(T.pts.map(w2s), false); ctx.strokeStyle = '#2b4c7e'; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
  }
  if (T.kind === 'section' && T.b) {
    const a = w2s(T.a), b = w2s(T.b);
    ctx.setLineDash([12, 4, 3, 4]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.strokeStyle = '#7b3fe4'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
  }
  if (T.kind === 'diag' && T.a != null) {
    const r = roomById(T.room); if (r) { const p = w2s(solveRoom(r).pts[T.a]); ctx.beginPath(); ctx.arc(p[0], p[1], 12, 0, 7); ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 3; ctx.stroke(); }
  }
  ctx.restore();
}

// selected room (to move/rotate) and rotation handles
function drawSelExtras() {
  const r = roomById(UI.room);
  if (r && UI.sel && UI.sel.kind === 'room' && !r.hidden && r.floor === UI.floor) {
    ctx.save(); ctx.beginPath(); poly(solveRoom(r).pts.map(w2s)); ctx.setLineDash([8, 5]); ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }
  const h = rotHandle(); if (!h) return;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(h.c[0], h.c[1]); ctx.lineTo(h.p[0], h.p[1]); ctx.strokeStyle = 'rgba(232,89,12,.5)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(h.p[0], h.p[1], 14, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(h.p[0], h.p[1], 7, -2.6, 1.9); ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 1.8; ctx.stroke();
  const ex = h.p[0] + 7 * Math.cos(1.9), ey = h.p[1] + 7 * Math.sin(1.9);
  ctx.beginPath(); ctx.moveTo(ex - 4, ey - 1); ctx.lineTo(ex, ey); ctx.lineTo(ex + 1, ey - 4); ctx.stroke();
  ctx.restore();
}

/* ---------- Status of a room ---------- */
function roomStatus(r) {
  const sol = solveRoom(r), out = {level: 'info', lines: []};
  const n = sol.n, missing = n - sol.measured;
  const maxRes = Math.max(0, ...sol.lenRes.map(Math.abs), ...sol.diagRes.map(d => Math.abs(d.r)));
  const devs = sol.angDev.map((d, i) => ({i, d})).filter(x => Math.abs(x.d) > 0.3).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  if (sol.deficiency > 0) {
    const sg = sol.sugg.slice(0, 2).map(s => s.type === 'wall' ? 'Wand ' + wallName(r, s.i) : 'Diagonale ' + letter(s.a) + '–' + letter(s.b));
    out.lines.push('Noch ' + sol.deficiency + ' Maß' + (sol.deficiency > 1 ? 'e' : '') + ' nötig, damit die Form feststeht' + (sg.length ? ' (z. B. ' + sg.join(' oder ') + ')' : '') + '.');
    out.level = 'info';
  } else if (missing > 0) {
    out.lines.push('Form steht fest. ' + missing + ' Wand' + (missing > 1 ? 'längen sind' : 'länge ist') + ' berechnet; zur Kontrolle ' + (missing > 1 ? 'alle Wände' : 'auch diese Wand') + ' messen.');
    out.level = 'okish';
  }
  if (sol.gap != null) {
    const mm = sol.gap * 1000;
    if (mm < 10) { out.lines.push('Raum schließt: Lücke ' + fmt(mm, 0) + ' mm.'); if (out.level === 'info') out.level = 'ok'; }
    else {
      const hasDiag = r.diags.some(d => mv(d.len) != null);
      if (mm > 300) out.lines.push('Raum schließt nicht: Lücke ' + fmt(mm / 1000, 2) + ' m. Die Maße passen nicht zur Skizze – stimmt die Zuordnung der Werte zu den Wänden?');
      else out.lines.push('Raum schließt nicht: Lücke ' + fmt(mm, 0) + ' mm' + (!hasDiag && sol.diagSug ? '. Bitte Diagonale ' + letter(sol.diagSug.a) + '–' + letter(sol.diagSug.b) + ' messen.' : '.'));
      out.level = mm < 30 ? 'warn' : 'err';
      if (hasDiag) out.level = 'warn';
    }
  }
  if (devs.length && sol.deficiency === 0) {
    out.lines.push('Ecken passen nicht zu den Maßen: ' + devs.slice(0, 3).map(x => {
      const c = r.corners[x.i], soll = c.mode === 'fix' && c.ang != null ? c.ang : sol.angles[x.i] + x.d;
      return letter(x.i) + ' ergibt ' + fmt(sol.angles[x.i], 1) + '° statt ' + fmt(soll, 1) + '°';
    }).join(', ') + '. Ecke auf „Frei“ stellen oder nachmessen.');
  }
  if (maxRes > 0.005 && sol.deficiency === 0) {
    out.lines.push('Maße widersprechen sich um bis zu ' + fmt(maxRes * 1000, 0) + ' mm. Bitte nachmessen.');
    out.level = maxRes > 0.02 ? 'err' : 'warn';
  }
  if (out.level === 'okish') out.level = sol.gap == null ? 'info' : out.level;
  if (!out.lines.length) out.lines.push('Wände messen: Der Wert landet in der orange markierten Wand.');
  return out;
}
