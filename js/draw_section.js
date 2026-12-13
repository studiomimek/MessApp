/* MessApp – Zeichnen: Schnittansicht
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* ---------- Schnittansicht ---------- */
// Fenster und Türen, die der Schnitt an seinen beiden Enden trifft
function sectionOpenings(r, s, ln) {
  const out = [];
  [['L', s.wall, ln.pos], ['R', ln.wallEnd, posOnWall(r, ln.wallEnd, ln.E)]].forEach(([k, w, pos]) => {
    r.openings.forEach(o => {
      if (o.type === 'dormer' || o.wall !== w) return;
      const sp = openingSpan(r, o); if (pos < sp.s0 - 0.005 || pos > sp.s1 + 0.005) return;
      const src = sp.linked || o, type = src.type;
      const sill = type === 'window' ? (mv(src.sill) != null ? mv(src.sill) : EST.window[2]) : 0, h = mv(src.h) != null ? mv(src.h) : EST[type][1];
      out.push({k, o, type, sill, h, est: {sill: mv(src.sill) == null, h: mv(src.h) == null}});
    });
  });
  return out;
}
function drawSection(id) {
  secTargets = []; secHandles = [];
  const f = findSection(id); if (!f) return;
  const {r, s} = f, ln = sectionLine(r, s);
  if (!ln) { label('Dieser Schnitt trifft keine gegenüberliegende Wand. Im Grundriss neu ziehen.', CW / 2, CH / 2, {color: '#d6336c'}); return; }
  const pr = sectionProfile(r, s, ln.W), W = ln.W;
  const tL = wallT(r, s.wall), tR = wallT(r, ln.wallEnd);
  const col = SEC_COLORS[sectionIndex(s) % SEC_COLORS.length];
  let T = SV[id];
  if (!T || T.W !== W || T.cw !== CW || T.ch !== CH) {
    const x0 = -tL - 0.6, x1 = W + tR + 0.6, z0 = -0.5, z1 = pr.maxZ + 0.7;
    const sc = Math.min((CW - 120) / (x1 - x0), (CH - 110) / (z1 - z0));
    T = SV[id] = {s: sc, ox: CW / 2 - (x0 + x1) / 2 * sc, oy: CH / 2 + (z0 + z1) / 2 * sc + 10, W, cw: CW, ch: CH};
  }
  const X = x => T.ox + x * T.s, Z = z => T.oy - z * T.s;
  const pt = p => [X(p[0]), Z(p[1])];
  // Boden
  ctx.fillStyle = '#e7e3db'; ctx.fillRect(X(-tL - 0.6), Z(0), (W + tL + tR + 1.2) * T.s, 0.22 * T.s);
  ctx.beginPath(); ctx.moveTo(X(-tL - 0.6), Z(0)); ctx.lineTo(X(W + tR + 0.6), Z(0)); ctx.strokeStyle = '#1d1d1f'; ctx.lineWidth = 2; ctx.stroke();
  // Hilfslinien 1,0 m und 2,0 m
  [1, 2].forEach(h => {
    ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.moveTo(X(0), Z(h)); ctx.lineTo(X(W), Z(h)); ctx.strokeStyle = '#c9c4ba'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    label(fmt(h, 2) + ' m', X(W) + tR * T.s + 8, Z(h), {size: 10, color: '#a09a90', align: 'left', weight: 500});
  });
  // Raum
  const pp = pr.pts.map(pt);
  ctx.beginPath(); poly(pp); ctx.fillStyle = 'rgba(255,253,249,1)'; ctx.fill();
  ctx.fillStyle = hexA(col, 0.06); ctx.fill();
  // geschnittene Wände
  ctx.fillStyle = '#9b958a';
  const hL = pr.pts[1][1], hR = pr.pts[pr.pts.length - 2][1];
  ctx.fillRect(X(-tL), Z(hL), tL * T.s, hL * T.s);
  ctx.fillRect(X(W), Z(hR), tR * T.s, hR * T.s);
  // geschnittene Fenster und Türen in diesen Wänden
  const full0 = p => p.includes(':') ? p : 's:' + r.id + ':' + s.id + ':' + p;
  sectionOpenings(r, s, ln).forEach(op => {
    const xa = op.k === 'L' ? -tL : W, tw = op.k === 'L' ? tL : tR, z0 = op.sill, z1 = Math.min(op.sill + op.h, op.k === 'L' ? hL : hR);
    if (z1 <= z0) return;
    ctx.fillStyle = '#fffdf9'; ctx.fillRect(X(xa), Z(z1), tw * T.s, (z1 - z0) * T.s);
    ctx.strokeStyle = op.type === 'window' ? '#1c7ed6' : '#8d6e63'; ctx.lineWidth = 1.2;
    ctx.strokeRect(X(xa), Z(z1), tw * T.s, (z1 - z0) * T.s);
    if (op.type === 'window') { const xm = xa + tw / 2; [-0.012, 0.012].forEach(dx => { ctx.beginPath(); ctx.moveTo(X(xm + dx), Z(z0)); ctx.lineTo(X(xm + dx), Z(z1)); ctx.stroke(); }); }
    else { ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(X(xa + tw / 2), Z(z0)); ctx.lineTo(X(xa + tw / 2), Z(z1)); ctx.stroke(); ctx.setLineDash([]); }
    // Maße außen neben der Wand: Brüstung und Höhe
    const xo = op.k === 'L' ? -tL - 0.18 : W + tR + 0.18, al = op.k === 'L' ? 'right' : 'left', sx = op.k === 'L' ? -8 : 8;
    const pth = 'o:' + r.id + ':' + op.o.id + ':', act = q => UI.active === q;
    const dim = (za, zb, txt, key, est) => {
      const a = Z(za), b = Z(zb), xx = X(xo);
      ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xx, a); ctx.lineTo(xx, b); ctx.stroke();
      [a, b].forEach(y => { ctx.beginPath(); ctx.moveTo(xx - 4, y); ctx.lineTo(xx + 4, y); ctx.stroke(); });
      const ym = (a + b) / 2;
      label(txt, xx + sx, ym, {align: al, size: 11, italic: est, weight: est ? 400 : 700, color: est ? '#9a9a9f' : '#1c6fd1', bg: act(pth + key) ? '#fff1e8' : 'rgba(255,255,255,.9)', border: act(pth + key) ? '#e8590c' : null});
      secTargets.push({path: pth + key, x: xx + sx * 6, y: ym, w: 90, h: 24});
    };
    if (op.type === 'window' && op.sill > 0.01) dim(0, op.sill, 'Brüstung ' + (op.est.sill ? '≈' : '') + fmtM(op.sill), 'sill', op.est.sill);
    dim(z0, z0 + op.h, openingName(r, op.o) + ' ' + (op.est.h ? '≈' : '') + fmtM(op.h), 'h', op.est.h);
  });
  // Pfetten / Balken im Querschnitt (geschnitten: Holz mit Kreuz)
  pr.beams.forEach(bp => {
    if (!bp.visible) return;
    const q = bp.poly.map(pt);
    ctx.save(); ctx.beginPath(); poly(q); ctx.fillStyle = '#eadfce'; ctx.fill(); ctx.clip();
    const x0 = X(bp.xa), x1 = X(bp.xb), y0 = Math.min(...q.map(v => v[1])), y1 = Z(bp.z);
    ctx.beginPath(); ctx.moveTo(x0, y1); ctx.lineTo(x1, y0); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = '#b08968'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    ctx.beginPath(); poly(q); ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 1.5; ctx.stroke();
  });
  // Profil
  ctx.beginPath(); poly(pp, false); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
  // Dachfläche als dünne Linie verlängern (Dachaufbau angedeutet)
  const full = p => p.includes(':') ? p : 's:' + r.id + ':' + s.id + ':' + p;
  const tgt = (path, x, y, w = 70, h = 26) => secTargets.push({path: full(path), x, y, w, h});
  const isAct = p => UI.active === full(p);
  const dimV = (x, z0, z1, txt, path, est, fr = 0.5) => {
    const xx = X(x), a = Z(z0), b = Z(z1);
    ctx.beginPath(); ctx.moveTo(xx, a); ctx.lineTo(xx, b); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1; ctx.stroke();
    [a, b].forEach(y => { ctx.beginPath(); ctx.moveTo(xx - 5, y); ctx.lineTo(xx + 5, y); ctx.stroke(); });
    const ym = a + (b - a) * fr;
    label(txt, xx + 6, ym, {align: 'left', size: 12, italic: est, weight: est ? 400 : 700, color: est ? '#9a9a9f' : '#1c6fd1', bg: isAct(path) ? '#fff1e8' : 'rgba(255,255,255,.9)', border: isAct(path) ? '#e8590c' : null});
    tgt(path, xx + 40, ym);
  };
  const sides = [['L', pr.L, 0, 1, pr.leftH], ['R', pr.R, W, -1, pr.rightH]];
  sides.forEach(([k, sv, x0, dir, h0]) => {
    if (!sv.on) return;
    const xd = x0 + dir * Math.min(0.25, W / 6);
    const off = k === 'R' ? -90 : 0;
    if (sv.g && pr.marks[k]) {
      const pg = sv.dormer ? 'o:' + r.id + ':' + sv.dormer.id + ':' : k;
      dimV(xd, 0, sv.gh, (sv.dormer ? openingName(r, sv.dormer) : 'Gaube') + ' ' + (sv.est.gh ? '≈' : '') + fmtM(sv.gh), pg + 'gh', sv.est.gh);
      const m = pr.marks[k];
      // Gaube farbig hinterlegen
      const gp = [[x0, Math.min(sv.hk, h0)], [x0, sv.gh], [x0 + dir * m.xg, m.zg]].map(pt);
      ctx.beginPath(); poly(gp); ctx.fillStyle = 'rgba(160,82,45,.13)'; ctx.fill();
      ctx.beginPath(); poly([pt([x0, sv.hk]), pt([x0 + dir * m.xg, m.zg])], false); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#b08968'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
      const gx = X(x0 + dir * m.xg * 0.55), gz = Z((sv.gh + m.zg) / 2) + 20;
      label('Gaubendach ' + (sv.est.ga ? '≈' : '') + fmtA(sv.ga) + '°', gx, gz, {size: 12, italic: sv.est.ga, color: sv.est.ga ? '#9a9a9f' : DORMER_COL, bg: isAct(pg + 'ga') ? '#fff1e8' : 'rgba(255,255,255,.9)', border: isAct(pg + 'ga') ? '#e8590c' : null});
      tgt(pg + 'ga', gx, gz, 120);
      ctx.beginPath(); ctx.arc(X(x0), Z(sv.hk), 3.5, 0, 7); ctx.fillStyle = '#b08968'; ctx.fill();
      const kx = X(x0) + dir * 10;
      label('Kniestock ' + (sv.est.hk ? '≈' : '') + fmtM(sv.hk), kx, Z(sv.hk) + 13, {align: dir > 0 ? 'left' : 'right', size: 11, italic: sv.est.hk, color: sv.est.hk ? '#9a9a9f' : '#1c6fd1', bg: isAct(k + 'hk') ? '#fff1e8' : 'rgba(255,255,255,.85)', border: isAct(k + 'hk') ? '#e8590c' : null});
      tgt(k + 'hk', kx + dir * 45, Z(sv.hk) + 13, 100);
    } else {
      dimV(xd, 0, Math.min(sv.hk, pr.top != null ? pr.top : 99), 'Kniestock ' + (sv.est.hk ? '≈' : '') + fmtM(sv.hk), k + 'hk', sv.est.hk);
    }
    // Neigung: Bogen an der Kniestock-Ecke
    const cx = X(x0), cz = Z(sv.hk), rr = 46;
    if (sv.hk < (pr.top != null ? pr.top : 99) && !(sv.g && pr.marks[k])) {
      const ang = sv.a * DEG;
      ctx.beginPath();
      if (dir > 0) ctx.arc(cx, cz, rr, -ang, 0); else ctx.arc(cx, cz, rr, Math.PI, Math.PI + ang);
      ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 1; ctx.stroke();
      const lx = cx + dir * (rr + 34) * Math.cos(ang / 2), lz = cz - (rr + 8) * Math.sin(ang / 2);
      label((sv.est.a ? '≈' : '') + fmtA(sv.a) + '°', lx, lz, {size: 12, italic: sv.est.a, weight: sv.est.a ? 400 : 700, color: sv.est.a ? '#9a9a9f' : '#1c6fd1', bg: isAct(k + 'a') ? '#fff1e8' : 'rgba(255,255,255,.9)', border: isAct(k + 'a') ? '#e8590c' : null});
      tgt(k + 'a', lx, lz);
    } else if (sv.g && pr.marks[k]) {
      const ax = X(x0 + dir * (pr.marks[k].xg + 0.35)), az = Z(pr.marks[k].zg + 0.35 * Math.tan(sv.a * DEG)) + 20;
      label((sv.est.a ? '≈' : '') + fmtA(sv.a) + '°', ax, az, {size: 12, italic: sv.est.a, color: sv.est.a ? '#9a9a9f' : '#1c6fd1', bg: isAct(k + 'a') ? '#fff1e8' : 'rgba(255,255,255,.9)', border: isAct(k + 'a') ? '#e8590c' : null});
      tgt(k + 'a', ax, az);
    }
  });
  // Decke / Kehlbalken
  const topH = pr.top != null ? pr.top : pr.maxZ;
  const flat = pr.pts.filter(p => Math.abs(p[1] - topH) < 1e-6 && p[1] > 0);
  const xm = flat.length ? (Math.min(...flat.map(p => p[0])) + Math.max(...flat.map(p => p[0]))) / 2 : W / 2;
  dimV(xm, 0, topH, (pr.top != null ? 'Decke ' : 'First ') + (pr.topEst && pr.top != null ? '≈' : '') + fmtM(topH), 'top', pr.topEst && pr.top != null);
  // Pfetten: Unterkante über Boden, Abstand von der Wand und Breite
  const dimH = (xa, xb, z, txt, path, est, below) => {
    const a = X(xa), b = X(xb), y = Z(z);
    ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(b, y); ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 1; ctx.stroke();
    [a, b].forEach(x => { ctx.beginPath(); ctx.moveTo(x - 3, y + 3); ctx.lineTo(x + 3, y - 3); ctx.stroke(); });
    const yl = y + (below ? 13 : -11);
    label(txt, (a + b) / 2, yl, {size: 11, italic: est, weight: est ? 400 : 700, color: est ? '#9a9a9f' : '#8d6e63', bg: isAct(path) ? '#fff1e8' : 'rgba(255,255,255,.9)', border: isAct(path) ? '#e8590c' : null});
    tgt(path, (a + b) / 2, yl, Math.max(60, Math.abs(b - a)), 22);
  };
  pr.beams.forEach(bp => {
    const bm = bp.bm, pb = 'B' + bm.id + '_', nm = beamName(s, bm), xc = (bp.xa + bp.xb) / 2;
    const w = bp.xb - bp.xa, x0 = bm.side === 'R' ? W - bp.xb : bp.xa, zl = Math.max(0.15, bp.z - 0.22);
    dimV(xc, 0, bp.z, nm + ' UK ' + (bp.est.z ? '≈' : '') + fmtM(bp.z), pb + 'z', bp.est.z, 0.3);
    if (bm.side === 'R') dimH(bp.xb, W, zl, (bp.est.x ? '≈' : '') + fmtM(x0), pb + 'x', bp.est.x, false);
    else dimH(0, bp.xa, zl, (bp.est.x ? '≈' : '') + fmtM(x0), pb + 'x', bp.est.x, false);
    dimH(bp.xa, bp.xb, zl, (bp.est.b ? '≈' : '') + fmtM(w), pb + 'b', bp.est.b, true);
    if (!bp.visible) label(nm + ' liegt über der Decke', X(xc), Z(bp.z) - 12, {size: 11, color: '#d6336c'});
  });
  // Breite (aus dem Grundriss)
  const yb = Z(0) + 0.22 * T.s + 18;
  ctx.beginPath(); ctx.moveTo(X(0), yb); ctx.lineTo(X(W), yb); ctx.strokeStyle = '#555'; ctx.lineWidth = 1; ctx.stroke();
  [0, W].forEach(x => { ctx.beginPath(); ctx.moveTo(X(x), yb - 6); ctx.lineTo(X(x), yb + 6); ctx.stroke(); });
  label(fmtM(W) + ' (aus Grundriss)', X(W / 2), yb + 14, {size: 12, weight: 500, color: '#555'});
  // waagrechte Lage der Knicke
  const kinks = pr.pts.filter(p => p[1] > 0 && p[0] > 1e-3 && p[0] < W - 1e-3).map(p => p[0]);
  if (kinks.length) {
    const xs = [0, ...kinks, W], yk = Z(pr.maxZ) - 22;
    ctx.beginPath(); ctx.moveTo(X(0), yk); ctx.lineTo(X(W), yk); ctx.strokeStyle = '#b3ada3'; ctx.stroke();
    xs.forEach(x => { ctx.beginPath(); ctx.moveTo(X(x), yk - 4); ctx.lineTo(X(x), yk + 4); ctx.stroke(); });
    for (let i = 0; i < xs.length - 1; i++) if ((xs[i + 1] - xs[i]) * T.s > 40) label(fmt(xs[i + 1] - xs[i], 2), X((xs[i] + xs[i + 1]) / 2), yk - 10, {size: 11, weight: 500, color: '#8a847a'});
  }
  // Griffe zum Ziehen (nur für noch nicht gemessene Werte)
  const hnd = (kind, side, x, z, path, extra) => {
    const f = field(full(path)); if (!f || f.get()) return;
    secHandles.push(Object.assign({kind, side, x: X(x), y: Z(z), path: full(path)}, extra || {}));
  };
  sides.forEach(([k, sv, x0, dir]) => {
    if (!sv.on) return;
    hnd('hk', k, x0, sv.hk, k + 'hk');
    if (!(sv.g && pr.marks[k])) { const run = Math.min(1.2, W / 3), xa = x0 + dir * run; hnd('a', k, xa, Math.min(sv.hk + run * Math.tan(sv.a * DEG), topH), k + 'a', {px: x0, pz: sv.hk, dir}); }
    else {
      const pg = sv.dormer ? 'o:' + r.id + ':' + sv.dormer.id + ':' : k;
      hnd('gh', k, x0, sv.gh, pg + 'gh', {dormer: sv.dormer && sv.dormer.id});
      const m = pr.marks[k]; hnd('ga', k, x0 + dir * m.xg * 0.6, sv.gh + m.xg * 0.6 * Math.tan(sv.ga * DEG), pg + 'ga', {px: x0, pz: sv.gh, dir, dormer: sv.dormer && sv.dormer.id});
    }
  });
  hnd('top', null, xm, topH, 'top');
  pr.beams.forEach(bp => {
    const bm = bp.bm, pb = full('B' + bm.id + '_'), base = {side: bm.side, bid: bm.id, xa: bp.xa, xb: bp.xb, z: bp.z, W};
    if (!field(pb + 'x').get() || !field(pb + 'z').get()) secHandles.push(Object.assign({kind: 'bm', x: X((bp.xa + bp.xb) / 2), y: Z(bp.z), path: pb + 'z'}, base));
    const half = (bp.xb - bp.xa) / 2 * T.s, off = Math.max(0, 26 - half) * (bm.side === 'R' ? -1 : 1);   // schmale Pfette: Breiten-Griff etwas nach außen
    if (!field(pb + 'b').get()) secHandles.push(Object.assign({kind: 'bb', x: X(bm.side === 'R' ? bp.xa : bp.xb) + off, y: Z(bp.z), path: pb + 'b'}, base));
  });
  secHandles.forEach(hh => {
    ctx.beginPath(); ctx.arc(hh.x, hh.y, 7, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
  });
  if (typeof G !== 'undefined' && G && G.kind === 'dragSec' && G.lbl) label(G.lbl, G.lp[0], G.lp[1] - 24, {size: 12, bg: '#1c6fd1', color: '#fff'});
  $('#status3').textContent = s.name + ' · ' + r.name + ' · von Wand ' + wallName(r, s.wall) + ' bis Wand ' + wallName(r, ln.wallEnd) + (secHandles.length ? ' · Kreise ziehen zum Schätzen' : '');
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
