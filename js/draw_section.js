/* MessApp – Zeichnen: Schnittansicht
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).

   Ab 0.5 ist der Schnitt der echte Schnitt durch das Raummodell (roof.js). Die Werte gehören zu Wand,
   Gaube, Pfette oder Raum. Zahl antippen = Schnell-Eingabe (messen oder eintippen), Bauteil antippen =
   wählen; Kreise zum Ziehen erscheinen nur am gewählten Bauteil. */
'use strict';

let secHits = [];   // Auswahlflächen im Schnitt: {own, a, b} (Linie) | {own, poly, score} (Fläche)

// Fenster und Türen, die der Schnitt an seinen beiden Enden trifft
function sectionOpenings(r, s, ln) {
  const out = [];
  [['L', s.wall, ln.pos], ['R', ln.wallEnd, posOnWall(r, ln.wallEnd, ln.E)]].forEach(([k, w, pos]) => {
    r.openings.forEach(o => {
      if (o.type === 'dormer' || o.type === 'roofwin' || o.wall !== w) return;
      const sp = openingSpan(r, o); if (pos < sp.s0 - 0.005 || pos > sp.s1 + 0.005) return;
      const src = sp.linked || o, type = src.type;
      const sill = type === 'window' ? (mv(src.sill) != null ? mv(src.sill) : EST.window[2]) : 0, h = mv(src.h) != null ? mv(src.h) : EST[type][1];
      out.push({k, o, type, sill, h, est: {sill: mv(src.sill) == null, h: mv(src.h) == null}});
    });
  });
  return out;
}
const SEL_COL = '#e8590c';
function drawSection(id) {
  secTargets = []; secHandles = []; secHits = [];
  const f = findSection(id); if (!f) return;
  const {r, s} = f, pr = sectionProfile(r, s);
  if (!pr) { label('Dieser Schnitt trifft keine gegenüberliegende Wand. Im Grundriss neu ziehen.', CW / 2, CH / 2, {color: '#d6336c'}); return; }
  const {ln, W, rf} = pr, E = pr.ends;
  const thick = k => { const t = wallT(r, E[k].wall); return Math.min(t / E[k].cos, 3 * t); };   // schräg geschnittene Wand wirkt dicker
  const tL = thick('L'), tR = thick('R');
  const col = SEC_COLORS[sectionIndex(s) % SEC_COLORS.length];
  let T = SV[id];
  if (!T || T.W !== W || T.cw !== CW || T.ch !== CH) {
    const x0 = -tL - 0.6, x1 = W + tR + 0.6, z0 = -0.5, z1 = pr.maxZ + 0.7 + P.settings.roofT;
    const sc = Math.min((CW - 120) / (x1 - x0), (CH - 110) / (z1 - z0));
    T = SV[id] = {s: sc, ox: CW / 2 - (x0 + x1) / 2 * sc, oy: CH / 2 + (z0 + z1) / 2 * sc + 10, W, cw: CW, ch: CH};
  }
  const X = x => T.ox + x * T.s, Z = z => T.oy - z * T.s, pt = p => [X(p[0]), Z(p[1])];
  const selK = ownKey(UI.ssel), isSel = o => !!selK && ownKey(o) === selK;
  const est = b => b ? '≈' : '';
  const RID = r.id;
  // Beschriftung, die man antippen kann (öffnet die Schnell-Eingabe); weicht bereits gesetzten Beschriftungen senkrecht aus
  const placed = [];
  const tlab = (txt, x, y, path, own, isEst, align = 'center', color = '#1c6fd1', size = 12) => {
    const act = UI.active === path || QE.path === path;
    { let fm = null; try { const f = path && field(path); fm = f && f.get(); } catch (e) {} if (fm && fm.src === 'lock' && !txt.includes('🔒')) txt = '🔒' + txt; }   // gesperrte Werte immer erkennbar
    ctx.font = (isEst ? 'italic ' : '') + (isEst ? 400 : 700) + ' ' + size + 'px -apple-system, Segoe UI, sans-serif';
    const w0 = ctx.measureText(txt).width + 8, x0 = align === 'left' ? x - 4 : align === 'right' ? x - w0 + 4 : x - w0 / 2;
    const hit = yy => placed.some(q => x0 < q[2] && x0 + w0 > q[0] && yy - 11 < q[3] && yy + 11 > q[1]);
    const dy = [0, -22, 22, -44, 44, -66].find(d => !hit(y + d)); if (dy) y += dy;
    placed.push([x0, y - 11, x0 + w0, y + 11]);
    const w = label(txt, x, y, {align, size, italic: isEst, weight: isEst ? 400 : 700, color: isEst ? '#8f8f94' : color,
      bg: act ? '#fff1e8' : 'rgba(255,255,255,.92)', border: act ? SEL_COL : isSel(own) ? 'rgba(232,89,12,.45)' : null});
    const cx = align === 'left' ? x + w / 2 : align === 'right' ? x - w / 2 : x;
    secTargets.push({path, own, x: cx, y, w: w + 12, h: 24});
  };
  const dimV = (t, z0, z1, txt, path, own, isEst, fr = 0.5, side = 1) => {
    const xx = X(t), a = Z(z0), b = Z(z1);
    ctx.beginPath(); ctx.moveTo(xx, a); ctx.lineTo(xx, b); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1; ctx.stroke();
    [a, b].forEach(y => { ctx.beginPath(); ctx.moveTo(xx - 5, y); ctx.lineTo(xx + 5, y); ctx.stroke(); });
    tlab(txt, xx + 6 * side, a + (b - a) * fr, path, own, isEst, side > 0 ? 'left' : 'right');
  };
  const dimH = (t0, t1, z, txt, path, own, isEst, below) => {
    const a = X(clamp(Math.min(t0, t1), -1, W + 1)), b = X(clamp(Math.max(t0, t1), -1, W + 1)), y = Z(z);
    ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(b, y); ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 1; ctx.stroke();
    [a, b].forEach(x => { ctx.beginPath(); ctx.moveTo(x - 3, y + 3); ctx.lineTo(x + 3, y - 3); ctx.stroke(); });
    tlab(txt, (a + b) / 2, y + (below ? 13 : -11), path, own, isEst, 'center', '#8d6e63', 11);
  };
  // Boden und Hilfslinien
  ctx.fillStyle = '#e7e3db'; ctx.fillRect(X(-tL - 0.6), Z(0), (W + tL + tR + 1.2) * T.s, 0.22 * T.s);
  ctx.beginPath(); ctx.moveTo(X(-tL - 0.6), Z(0)); ctx.lineTo(X(W + tR + 0.6), Z(0)); ctx.strokeStyle = '#1d1d1f'; ctx.lineWidth = 2; ctx.stroke();
  if (mv(r.fz) != null) { const dz = roomDz(r); label('Fußboden ' + (dz >= 0 ? '+' : '−') + fmtM(Math.abs(dz)) + ' zu ' + (floorOf(r).name || 'Geschoss'), X(-tL - 0.6) + 4, Z(0) + 0.11 * T.s, {size: 11, weight: 600, color: '#fff', bg: '#7048e8', align: 'left'}); }
  const opsSec = sectionOpenings(r, s, ln), hlLeft = !opsSec.some(op => op.k === 'L');   // Beschriftung der Hilfslinien dort, wo keine Fenstermaße stehen
  [1, 2].forEach(h => {
    ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.moveTo(X(0), Z(h)); ctx.lineTo(X(W), Z(h)); ctx.strokeStyle = '#c9c4ba'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    if (hlLeft) label(fmt(h, 2) + ' m', X(-tL) - 8, Z(h), {size: 10, color: '#a09a90', align: 'right', weight: 500});
    else label(fmt(h, 2) + ' m', X(W) + tR * T.s + 8, Z(h), {size: 10, color: '#a09a90', align: 'left', weight: 500});
  });
  // Raum
  const pp = pr.pts.map(pt);
  ctx.beginPath(); poly(pp); ctx.fillStyle = '#fffdf9'; ctx.fill(); ctx.fillStyle = hexA(col, 0.06); ctx.fill();
  // Gauben: Fläche über dem Hauptdach, Hauptdach gestrichelt
  pr.dormers.forEach(pg => {
    const tm = (Math.min(...pg.map(q => q[0])) + Math.max(...pg.map(q => q[0]))) / 2, sg = pr.prof0.find(x => tm >= x.t0 && tm <= x.t1);
    const own = sg ? segOwner(rf, sg.pl) : null;
    ctx.beginPath(); poly(pg.map(pt)); ctx.fillStyle = isSel(own) ? 'rgba(232,89,12,.16)' : 'rgba(160,82,45,.12)'; ctx.fill();
    const ta = Math.min(...pg.map(q => q[0])), tb = Math.max(...pg.map(q => q[0])), lm = segsToLine(clipSegs(pr.profM, ta, tb));
    if (lm.length > 1) { ctx.beginPath(); poly(lm.map(pt), false); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#b08968'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]); }
    if (own && own.kind === 'dormer') secHits.push({own: {kind: 'dormer', id: own.id}, poly: pg.map(pt), score: 6});
  });
  // Dachstärke: Band über Dach, Gaubendach und Decke (wie die Wandstärke), Außenkante dünn
  const band = roofBand(r, pr, tL, tR);
  if (band) {
    ctx.beginPath(); poly(band.poly.map(pt)); ctx.fillStyle = '#ddd6c8'; ctx.fill();
    ctx.save(); ctx.clip(); ctx.beginPath();
    for (let k = -CW; k < CW + CH; k += 7) { ctx.moveTo(k, 0); ctx.lineTo(k + CH, CH); }
    ctx.strokeStyle = 'rgba(155,149,138,.35)'; ctx.lineWidth = 0.8; ctx.stroke(); ctx.restore();
    ctx.beginPath(); poly(band.outer.map(pt), false); ctx.strokeStyle = '#8a8478'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // geschnittene Wände
  const hL = pr.pts[1][1], hR = pr.pts[pr.pts.length - 2][1];
  [['L', -tL, tL, hL], ['R', W, tR, hR]].forEach(([k, xa, tw, hh]) => {
    const own = {kind: 'roof', wall: E[k].wall};
    ctx.fillStyle = isSel(own) ? '#c98b5e' : '#9b958a'; ctx.fillRect(X(xa), Z(hh), tw * T.s, hh * T.s);
    secHits.push({own, poly: [[X(xa), Z(hh)], [X(xa + tw), Z(hh)], [X(xa + tw), Z(0)], [X(xa), Z(0)]], score: 9});
  });
  // geschnittene Fenster und Türen in diesen Wänden
  opsSec.forEach(op => {
    const xa = op.k === 'L' ? -tL : W, tw = op.k === 'L' ? tL : tR, z0 = op.sill, z1 = Math.min(op.sill + op.h, op.k === 'L' ? hL : hR);
    if (z1 <= z0) return;
    const own = {kind: 'opening', id: op.o.id}, sl = isSel(own);
    ctx.fillStyle = sl ? '#fff1e8' : '#fffdf9'; ctx.fillRect(X(xa), Z(z1), tw * T.s, (z1 - z0) * T.s);
    ctx.strokeStyle = sl ? SEL_COL : op.type === 'window' ? '#1c7ed6' : '#8d6e63'; ctx.lineWidth = sl ? 2.2 : 1.2;
    ctx.strokeRect(X(xa), Z(z1), tw * T.s, (z1 - z0) * T.s);
    if (op.type === 'window') { const xm = xa + tw / 2; [-0.012, 0.012].forEach(dx => { ctx.beginPath(); ctx.moveTo(X(xm + dx), Z(z0)); ctx.lineTo(X(xm + dx), Z(z1)); ctx.stroke(); }); }
    else { ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(X(xa + tw / 2), Z(z0)); ctx.lineTo(X(xa + tw / 2), Z(z1)); ctx.stroke(); ctx.setLineDash([]); }
    secHits.push({own, poly: [[X(xa) - 4, Z(z1)], [X(xa + tw) + 4, Z(z1)], [X(xa + tw) + 4, Z(z0)], [X(xa) - 4, Z(z0)]], score: 1});
    // Maße außen neben der Wand: Brüstung und Höhe
    const xo = op.k === 'L' ? -tL - 0.18 : W + tR + 0.18, al = op.k === 'L' ? 'right' : 'left', sx = op.k === 'L' ? -8 : 8;
    const pth = 'o:' + RID + ':' + op.o.id + ':';
    const dim = (za, zb, txt, key, e) => {
      const a = Z(za), b = Z(zb), xx = X(xo);
      ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xx, a); ctx.lineTo(xx, b); ctx.stroke();
      [a, b].forEach(y => { ctx.beginPath(); ctx.moveTo(xx - 4, y); ctx.lineTo(xx + 4, y); ctx.stroke(); });
      tlab(txt, xx + sx, (a + b) / 2, pth + key, own, e, al, '#1c6fd1', 11);
    };
    if (op.type === 'window' && op.sill > 0.01) dim(0, op.sill, 'Brüstung ' + est(op.est.sill) + fmtM(op.sill), 'sill', op.est.sill);
    dim(z0, z0 + op.h, openingName(r, op.o) + ' ' + est(op.est.h) + fmtM(op.h), 'h', op.est.h);
  });
  // Pfetten / Balken im Querschnitt (geschnitten: Holz mit Kreuz)
  pr.beams.forEach(bp => {
    const own = {kind: 'beam', id: bp.bm.id}, sl = isSel(own);
    bp.polys.forEach(pg => {
      const q = pg.map(pt);
      ctx.save(); ctx.beginPath(); poly(q); ctx.fillStyle = sl ? '#f6d9c2' : '#eadfce'; ctx.fill(); ctx.clip();
      const xs = q.map(v => v[0]), ys = q.map(v => v[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      ctx.beginPath(); ctx.moveTo(x0, y1); ctx.lineTo(x1, y0); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = '#b08968'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
      ctx.beginPath(); poly(q); ctx.strokeStyle = sl ? SEL_COL : '#8d6e63'; ctx.lineWidth = sl ? 2.5 : 1.5; ctx.stroke();
      secHits.push({own, poly: q, score: 0});
    });
  });
  // Decke (Profil) und Auswahl
  ctx.beginPath(); poly(pp, false); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
  pr.prof.forEach(sg => {
    const own = segOwner(rf, sg.pl), A = pt([sg.t0, sg.z0]), B = pt([sg.t1, sg.z1]);
    secHits.push({own: own.kind === 'roof' ? {kind: 'roof', wall: own.wall} : own.kind === 'dormer' ? {kind: 'dormer', id: own.id} : own, a: A, b: B});
    if (isSel(own)) { ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = SEL_COL; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt'; }
  });

  // --- Beschriftung an den Enden: Kniestock bzw. Gaubenwand ---
  ['L', 'R'].forEach(k => {
    const e = E[k], sg = k === 'L' ? pr.prof0[0] : pr.prof0[pr.prof0.length - 1]; if (!sg || !e.rv) return;
    const o = segOwner(rf, sg.pl), x0 = e.x0, dir = e.dir, xd = x0 + dir * Math.min(0.25, W / 6), rown = {kind: 'roof', wall: e.wall};
    const pk = 'rf:' + RID + ':' + e.wall + ':hk';
    if (o.kind === 'roof' && o.wall === e.wall && o.seg === 0) dimV(xd, 0, e.rv.hk, 'Kniestock ' + est(e.rv.est.hk) + fmtM(e.rv.hk), pk, rown, e.rv.est.hk, 0.5, dir);
    else if (o.kind === 'dormer' && e.dormer && o.id === e.dormer.id) {
      const dv = dormerVals(e.dormer);
      dimV(xd, 0, dv.gh, openingName(r, e.dormer) + ' ' + est(dv.est.gh) + fmtM(dv.gh), 'o:' + RID + ':' + e.dormer.id + ':gh', {kind: 'dormer', id: e.dormer.id}, dv.est.gh, 0.5, dir);
      if (e.rv.hk < dv.gh - 0.05) {
        ctx.beginPath(); ctx.arc(X(x0), Z(e.rv.hk), 3.5, 0, 7); ctx.fillStyle = '#b08968'; ctx.fill();
        tlab('Kniestock ' + est(e.rv.est.hk) + fmtM(e.rv.hk), X(x0) + dir * 10, Z(e.rv.hk) + 13, pk, rown, e.rv.est.hk, dir > 0 ? 'left' : 'right', '#1c6fd1', 11);
      }
    }
  });
  drawPartsSection(r, pr, {X, Z, tlab, s: T.s});
  drawKehlSection(r, pr, {X, Z, tlab, dimV, s: T.s});   // Balken quer, z. B. Kehlbalken (kehl.js)   // Einbauten und Dachfenster (parts.js), unter den Beschriftungen
  // --- Beschriftung je Abschnitt: Neigungen, Knicke, Decke, Gaubendach ---
  const groups = new Map();
  pr.prof0.forEach(sg => { const o = segOwner(rf, sg.pl), key = ownKey(o) + '#' + (o.seg || 0); if (!groups.has(key)) groups.set(key, {o, list: []}); groups.get(key).list.push(sg); });
  const endWalls = [E.L.wall, E.R.wall];
  groups.forEach(({o, list}) => {
    const sg = list.reduce((m, x) => (x.t1 - x.t0) > (m.t1 - m.t0) ? x : m);
    if ((sg.t1 - sg.t0) * T.s < 14) return;
    if (o.kind === 'top') {
      const tm = (sg.t0 + sg.t1) / 2;
      dimV(tm, 0, sg.z0, (P.settings && r.walls.some(w => w.roof && w.roof.on) ? 'Decke ' : 'Raumhöhe ') + est(pr.topEst) + fmtM(sg.z0), 'h:' + RID, {kind: 'top'}, pr.topEst, 0.5, 1);
      return;
    }
    let vals = null, own, pre;
    if (o.kind === 'roof') {
      const rv = roofVals(r, o.wall); if (!rv) return;
      own = {kind: 'roof', wall: o.wall}; pre = 'rf:' + RID + ':' + o.wall + ':';
      vals = {segs: rv.segs, a: rv.a, aEst: rv.est.a, src: rv.roof};
    } else if (o.kind === 'dormer') {
      const ob = r.openings.find(x => x.id === o.id); if (!ob) return;
      const dv = dormerVals(ob);
      own = {kind: 'dormer', id: o.id}; pre = 'o:' + RID + ':' + o.id + ':';
      vals = {segs: dv.segs, a: dv.ga, aEst: dv.est.ga, src: ob, dormer: ob};
    } else return;
    const j = o.seg || 0, kink = j > 0 && vals.segs[j - 1] ? vals.segs[j - 1].kink : null;
    const aVal = j === 0 ? vals.a : vals.segs[j] ? vals.segs[j].a : vals.a;
    const aEst = j === 0 ? vals.aEst : kink ? mv(kink.a) == null : true;
    const aPath = j === 0 ? pre + (vals.dormer ? 'ga' : 'a') : pre + 'K' + kink.id + '_a';
    const m = (sg.z1 - sg.z0) / (sg.t1 - sg.t0), up = m >= 0;
    const lo = up ? [sg.t0, sg.z0] : [sg.t1, sg.z1], dir = up ? 1 : -1, th = Math.atan(Math.abs(m));
    const oblique = o.kind === 'roof' && (!endWalls.includes(o.wall) || E[endWalls[0] === o.wall ? 'L' : 'R'].cos < 0.985);
    const txt = (vals.dormer && j === 0 ? 'Gaubendach ' : '') + est(aEst) + fmtA(aVal) + '°' + (oblique ? ' · Wand ' + wallName(r, o.wall) : '');
    const C = pt(lo), slen = Math.hypot(sg.t1 - sg.t0, sg.z1 - sg.z0) * T.s;
    if (th > 0.03 && slen > 40) {
      const R = Math.min(44, slen * 0.6);
      ctx.beginPath(); if (dir > 0) ctx.arc(C[0], C[1], R, -th, 0); else ctx.arc(C[0], C[1], R, Math.PI, Math.PI + th);
      ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1; ctx.stroke();
      tlab(txt, C[0] + dir * (R + 12) * Math.cos(th / 2), C[1] - (R + 6) * Math.sin(th / 2), aPath, own, aEst, dir > 0 ? 'left' : 'right');
    } else {
      const M = pt([(sg.t0 + sg.t1) / 2, (sg.z0 + sg.z1) / 2]);
      tlab(txt, M[0], M[1] - 16, aPath, own, aEst);
    }
    if (kink) {   // Knick: Punkt und Höhe bzw. Abstand von der Wand
      const ks = vals.segs[j], wa = wallAlong(r, o.kind === 'roof' ? o.wall : vals.dormer.wall, ln);
      const tk = Math.abs(wa.k) > 0.05 ? (ks.d0 - wa.dS) / wa.k : NaN;
      if (isFinite(tk) && tk > -0.02 && tk < W + 0.02) {
        const K = pt([tk, ks.z0]), kd = kinkKey(kink) === 'd', kEst = kd ? mv(kink.d) == null : mv(kink.z) == null;
        ctx.beginPath(); ctx.arc(K[0], K[1], 4, 0, 7); ctx.fillStyle = col; ctx.fill();
        const kTxt = kd ? 'Knick ab ' + est(kEst) + fmtM(ks.d0) : 'Knick ' + est(kEst) + fmtM(ks.z0);
        tlab(kTxt, K[0] - dir * 8, K[1] + 14, pre + 'K' + kink.id + '_' + kinkKey(kink), own, kEst, dir > 0 ? 'right' : 'left', '#1c6fd1', 11);
      }
    }
    if (vals.dormer && j === 0 && !(E.L.dormer && E.L.dormer.id === o.id) && !(E.R.dormer && E.R.dormer.id === o.id)) {
      const dv = dormerVals(vals.dormer), A = pt([sg.t0, sg.z0]);
      tlab(openingName(r, vals.dormer) + ' Wand ' + est(dv.est.gh) + fmtM(dv.gh), A[0], A[1] + 16, pre + 'gh', own, dv.est.gh, 'center', DORMER_COL, 11);
    }
  });
  // --- Pfetten: Unterkante, Abstand von ihrer Wand, Breite ---
  pr.beams.forEach(bp => {
    const st = bp.st, bm = bp.bm, own = {kind: 'beam', id: bm.id}, pb = 'b:' + RID + ':' + bm.id + ':', nm = beamName(r, bm), bv = beamVals(bm);
    const wa = wallAlong(r, st.wall, ln), tOf = d => (d - wa.dS) / wa.k, tc = (bp.ta + bp.tb) / 2;
    dimV(tc, 0, st.z, nm + ' UK ' + est(bv.est.z) + fmtM(st.z), pb + 'z', own, bv.est.z, 0.3, 1);
    const zl = Math.max(0.15, st.z - 0.22);
    if (Math.abs(wa.k) > 0.05) {
      const tw = tOf(0);
      if (tw > -0.02 && tw < W + 0.02) dimH(tw, tOf(st.d0), zl, est(bv.est.x) + fmtM(bv.x), pb + 'x', own, bv.est.x, false);
      dimH(tOf(st.d0), tOf(st.d1), zl, est(bv.est.b) + fmtM(bv.b), pb + 'b', own, bv.est.b, true);
    }
    if (!bp.visible) label(nm + ' liegt über der Decke', X(tc), Z(st.z) - 12, {size: 11, color: '#d6336c'});
  });
  // Breite (aus dem Grundriss)
  const yb = Z(0) + 0.22 * T.s + 18;
  ctx.beginPath(); ctx.moveTo(X(0), yb); ctx.lineTo(X(W), yb); ctx.strokeStyle = '#555'; ctx.lineWidth = 1; ctx.stroke();
  [0, W].forEach(x => { ctx.beginPath(); ctx.moveTo(X(x), yb - 6); ctx.lineTo(X(x), yb + 6); ctx.stroke(); });
  label(fmtM(W) + ' (aus Grundriss)', X(W / 2), yb + 14, {size: 12, weight: 500, color: '#555'});
  // waagrechte Lage der Knicke
  const kx = pr.line0.filter(p => p[1] > 0 && p[0] > 1e-3 && p[0] < W - 1e-3).map(p => p[0]).filter((x, i, A) => i === 0 || x - A[i - 1] > 1e-3);
  if (kx.length) {
    const xs = [0, ...kx, W], yk = Z(band ? Math.max(pr.maxZ, ...band.outer.filter(q => q[0] >= 0 && q[0] <= W).map(q => q[1])) : pr.maxZ) - 16;
    ctx.beginPath(); ctx.moveTo(X(0), yk); ctx.lineTo(X(W), yk); ctx.strokeStyle = '#b3ada3'; ctx.lineWidth = 1; ctx.stroke();
    xs.forEach(x => { ctx.beginPath(); ctx.moveTo(X(x), yk - 4); ctx.lineTo(X(x), yk + 4); ctx.stroke(); });
    for (let i = 0; i < xs.length - 1; i++) if ((xs[i + 1] - xs[i]) * T.s > 40) label(fmt(xs[i + 1] - xs[i], 2), X((xs[i] + xs[i + 1]) / 2), yk - 10, {size: 11, weight: 500, color: '#8a847a'});
  }
  // Kreise zum Ziehen: nur am gewählten Bauteil und nur für noch nicht gemessene Werte
  secHandles = sectionHandles(r, pr, X, Z);
  secHandles.forEach(hh => { ctx.beginPath(); ctx.arc(hh.x, hh.y, 8, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = SEL_COL; ctx.lineWidth = 2.5; ctx.stroke(); });
  if (typeof drawPhotosSection === 'function') drawPhotosSection(s, pr);   // [Fotos] Fotos im Schnitt (unter den Notizen)
  drawNotes();
  drawToolOverlay();
  if (typeof G !== 'undefined' && G && G.kind === 'dragSec' && G.lbl) label(G.lbl, G.lp[0], G.lp[1] - 26, {size: 12, bg: '#1c6fd1', color: '#fff'});
  $('#status3').textContent = s.name + ' · ' + r.name + ' · von Wand ' + wallName(r, s.wall) + ' bis Wand ' + wallName(r, ln.wallEnd) +
    (UI.ssel ? (secHandles.length ? ' · Kreise ziehen zum Schätzen' : '') : ' · Bauteil antippen zum Bearbeiten, Zahl antippen zum Messen');
}
// Griffe des gewählten Bauteils (Lage im Schnitt über den Abstand zu seiner Wand)
function sectionHandles(r, pr, X, Z) {
  const sel = UI.ssel, out = []; if (!sel) return out;
  const {ln, W} = pr;
  const H = (kind, t, z, extra) => { if (!isFinite(t) || t < -0.05 || t > W + 0.05) return; out.push(Object.assign({kind, x: X(t), y: Z(z), t, z, own: sel}, extra)); };
  const profHandles = (segs, base, z0m, a0m, kinds, extra) => {   // Kniestock/Gaubenwand, Neigung, Knicke
    const wa = wallAlong(r, base, pr.ln); if (Math.abs(wa.k) < 0.05) return;
    const tOf = d => (d - wa.dS) / wa.k, ex = Object.assign({wa}, extra);
    if (z0m) H(kinds[0], tOf(0), segs[0].z0, ex);
    segs.forEach((sg, j) => {
      const len = isFinite(sg.d1) ? sg.d1 - sg.d0 : 1.5, dh = sg.d0 + Math.min(len * 0.6, 1.0), kink = j > 0 ? segs[j - 1].kink : null;
      if (j === 0 ? a0m : mv(kink.a) == null) H(kinds[1], tOf(dh), segZ(sg, dh), Object.assign({d0: sg.d0, z0: sg.z0, kink}, ex));
      if (kink && kinkKey(kink) === 'd') { if (mv(kink.d) == null) H('kd', tOf(sg.d0), sg.z0, Object.assign({kink, dMin: segs[j - 1].d0}, ex)); }
      else if (kink && mv(kink.z) == null) H('kz', tOf(sg.d0), sg.z0, Object.assign({kink, zMin: segs[j - 1].z0}, ex));
    });
  };
  if (sel.kind === 'roof') {
    const rv = roofVals(r, sel.wall); if (!rv) return out;
    profHandles(rv.segs, sel.wall, mv(rv.roof.hk) == null, mv(rv.roof.a) == null, ['hk', 'a'], {wall: sel.wall});
  } else if (sel.kind === 'dormer') {
    const o = r.openings.find(x => x.id === sel.id); if (!o) return out;
    const dv = dormerVals(o);
    profHandles(dv.segs, o.wall, mv(o.gh) == null, mv(o.ga) == null, ['gh', 'ga'], {dormer: o.id});
  } else if (sel.kind === 'top') {
    if (mv(r.h) != null) return out;
    const tops = pr.prof.filter(sg => !sg.pl); if (!tops.length) return out;
    const sg = tops.reduce((m, x) => (x.t1 - x.t0) > (m.t1 - m.t0) ? x : m);
    H('top', (sg.t0 + sg.t1) / 2, sg.z0, {});
  } else if (sel.kind === 'beam') {
    const bm = (r.beams || []).find(x => x.id === sel.id); if (!bm) return out;
    if (isCross(bm)) return kehlHandles(r, pr, X, Z, bm);
    const bv = beamVals(bm), wa = wallAlong(r, bm.wall, pr.ln); if (Math.abs(wa.k) < 0.05) { if (mv(bm.z) == null) H('bm', pr.W / 2, bv.z, {bm, wa, bv}); return out; }
    const tOf = d => (d - wa.dS) / wa.k;
    if (mv(bm.x) == null || mv(bm.z) == null) H('bm', clamp(tOf(bv.x + bv.b / 2), 0, pr.W), bv.z, {bm, wa, bv});
    if (mv(bm.b) == null) H('bb', tOf(bv.x + bv.b), bv.z, {bm, wa, bv});
  }
  return out;
}
// Bauteil unter dem Finger im Schnitt
function secHitAt(p) {
  let best = null, bs = 16;
  secHits.forEach(h => {
    let sc;
    if (h.poly) sc = pointInPoly(p, h.poly) ? h.score : 1e9;
    else sc = segDist(p, h.a, h.b).d;
    if (sc < bs) { bs = sc; best = h.own; }
  });
  return best;
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
