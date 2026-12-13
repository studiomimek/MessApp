/* MessApp – Balken quer zur Wand: Kehlbalken offen im Raum (ab 0.8)
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).

   Ein Balken mit dir 'x' (r.beams) läuft quer zu seiner Bezugswand (meist die Traufwand) durch den Raum,
   wie ein Kehlbalken von Sparren zu Sparren. Werte (Messwert oder Schätzwert …E):
     x  Abstand längs der Wand ab Ecke ref ('a' | 'b') bis zur nahen Seite des Balkens
     b  Breite, hb Höhe des Balkens, z Unterkante über Boden
   Sichtbar ist der Balken, wo die Decke höher als seine Unterkante ist (dort endet er in der Schräge).
   Wirkung: vom Raumvolumen abgezogen; Fläche und Wohnfläche bleiben (wie bei Pfetten).
   Pfetten (parallel zur Wand) stehen weiter in section.js / roof.js (Streifen bis zur Dachfläche). */
'use strict';

const isCross = bm => !!bm && bm.dir === 'x';
const PURLINS = ['Pfette', 'Fußpfette', 'Mittelpfette', 'Firstpfette'];
const beamOrder = bm => isCross(bm) ? ['z', 'x', 'b', 'hb'] : ['z', 'x', 'b'];
function kehlVals(bm) {
  return {x: Math.max(0, or3(bm.x, bm.xE, 1)), b: clamp(or3(bm.b, bm.bE, EST.kehlB), 0.02, 2), z: or3(bm.z, bm.zE, 2.2), hb: clamp(or3(bm.hb, bm.hbE, EST.kehlH), 0.02, 2),
    est: {x: mv(bm.x) == null, b: mv(bm.b) == null, z: mv(bm.z) == null, hb: mv(bm.hb) == null}};
}
// Lage im Grundriss: s0..s1 längs der Wand, sichtbare Stücke runs [{d0, d1, F}] über den Abstand d von der Wand, Volumen
function kehlGeom(r, bm, rf) {
  const kv = kehlVals(bm), fr = wallFrame(r, bm.wall), g = fr.g, inw = fr.inw;
  const s0 = bm.ref === 'b' ? g.L - kv.x - kv.b : kv.x, s1 = s0 + kv.b, A = g.at((s0 + s1) / 2);
  const runs = []; let vol = 0;
  segInside(add(A, mul(inw, -0.01)), add(A, mul(inw, 60)), rf.base).forEach(([p, q]) => {
    const da = dot(sub(p, A), inw);
    profileAlong(rf.pieces0, rf.top, p, q, 1e-6).forEach(sg => {
      const f0 = sg.z0 - kv.z, f1 = sg.z1 - kv.z; if (f0 <= 1e-4 && f1 <= 1e-4) return;
      let t0 = sg.t0, t1 = sg.t1;
      if (f0 <= 1e-4) t0 = sg.t0 + (sg.t1 - sg.t0) * (-f0) / (f1 - f0);
      if (f1 <= 1e-4) t1 = sg.t0 + (sg.t1 - sg.t0) * f0 / (f0 - f1);
      const zAt = t => sg.z0 + (sg.z1 - sg.z0) * (t - sg.t0) / ((sg.t1 - sg.t0) || 1), N = 12;
      for (let k = 0; k < N; k++) { const ta = t0 + (t1 - t0) * k / N, tb = t0 + (t1 - t0) * (k + 1) / N; vol += kv.b * (tb - ta) * (clamp(zAt(ta) - kv.z, 0, kv.hb) + clamp(zAt(tb) - kv.z, 0, kv.hb)) / 2; }
      const last = runs[runs.length - 1], d0 = da + t0, d1 = da + t1;
      if (last && Math.abs(last.d1 - d0) < 1e-6) last.d1 = d1; else runs.push({d0, d1});
    });
  });
  runs.forEach(rn => { rn.F = [add(g.at(s0), mul(inw, rn.d0)), add(g.at(s1), mul(inw, rn.d0)), add(g.at(s1), mul(inw, rn.d1)), add(g.at(s0), mul(inw, rn.d1))]; });
  return {bm, kv, g, inw, fr, s0, s1, runs, vol, z: kv.z, est: kv.est};
}
const kehlOf = (r, bm) => (roomRoof(r).kehl || []).find(k => k.bm === bm) || null;
// Werkzeug „Balken“: Kehlbalken quer zur nächsten Wand mit Schräge (sonst zur nächsten Wand) durch den angetippten Punkt
function addKehlAt(r, w) {
  const pts = solveRoom(r).pts, n = pts.length; let best = null;
  pts.forEach((a, i) => { const sd = segDist(w, a, pts[(i + 1) % n]), sc = sd.d + (wallRoof(r, i) ? 0 : 1000); if (!best || sc < best.sc) best = {i, sc}; });
  const g = wallGeom(r, best.i), s = dot(sub(w, g.a), g.d), ref = s < g.L / 2 ? 'a' : 'b', b = EST.kehlB;
  const sn = v => snapOn() ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
  const x = Math.max(0, sn(ref === 'a' ? s - b / 2 : g.L - s - b / 2));
  return addKehl(r, best.i, ref, x, kehlGuessZ(r));
}
function kehlGuessZ(r) {
  const rf = roomRoof(r), top = isFinite(rf.top) ? rf.top : rf.maxZ;
  return Math.round(clamp(Math.min(rf.maxZ - 0.4, top - 0.25, 2.4), 1.6, 8) * 20) / 20;
}
function addKehl(r, wall, ref, x, z) {
  const bm = {id: uid(), wall, kind: 'Kehlbalken', dir: 'x', ref, x: null, b: null, z: null, hb: null, xE: x, bE: EST.kehlB, zE: z, hbE: EST.kehlH};
  r.beams = r.beams || []; r.beams.push(bm);
  UI.room = r.id; UI.active = 'b:' + r.id + ':' + bm.id + ':z';
  if (UI.tool !== 'select') setTool('select');
  if (UI.view.startsWith('sec:')) UI.ssel = {kind: 'beam', id: bm.id}; else UI.sel = {kind: 'beam', id: bm.id};
  commit(); renderAll();
  toast(beamName(r, bm) + ' quer zu Wand ' + wallName(r, wall) + ': Unterkante, Abstand längs der Wand, Breite und Höhe messen.');
  return bm;
}
// Richtung umschalten: parallel (Pfette) ↔ quer (Kehlbalken); Lage als Schätzwert neu
function setBeamDir(r, bm, cross) {
  if (isCross(bm) === cross) return;
  if (cross) {
    const g = wallGeom(r, bm.wall); bm.dir = 'x'; bm.ref = 'a'; bm.x = null; bm.xE = Math.round((g.L / 2 - EST.kehlB / 2) * 1000) / 1000;
    if (mv(bm.b) == null) bm.bE = EST.kehlB; if (bm.hbE == null) bm.hbE = EST.kehlH;
  } else {
    delete bm.dir; delete bm.ref; bm.x = null; bm.xE = beamGuess(r, bm.wall, null).x;
    if (mv(bm.b) == null) bm.bE = EST.beamB;
  }
}

/* ---------- Grundriss ---------- */
function drawKehlPlan(r) {
  const rf = roomRoof(r); if (!(rf.kehl || []).length) return;
  ctx.save();
  rf.kehl.forEach(kg => {
    const bm = kg.bm, sel = UI.sel && UI.sel.kind === 'beam' && UI.sel.id === bm.id && r.id === UI.room;
    const act = UI.active && UI.active.startsWith('b:' + r.id + ':' + bm.id + ':'), col = act ? '#e8590c' : sel ? '#e8590c' : '#8d6e63';
    let best = null;
    kg.runs.forEach(rn => {
      const S = rn.F.map(w2s);
      ctx.beginPath(); poly(S); ctx.fillStyle = sel ? 'rgba(232,89,12,.14)' : 'rgba(141,110,99,.08)'; ctx.fill();
      ctx.setLineDash([12, 4, 2, 4]); ctx.strokeStyle = col; ctx.lineWidth = sel ? 2.2 : 1.4;
      ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[3][0], S[3][1]); ctx.moveTo(S[1][0], S[1][1]); ctx.lineTo(S[2][0], S[2][1]); ctx.stroke();
      ctx.setLineDash([]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[1][0], S[1][1]); ctx.moveTo(S[2][0], S[2][1]); ctx.lineTo(S[3][0], S[3][1]); ctx.stroke();
      if (!best || rn.d1 - rn.d0 > best.d1 - best.d0) best = rn;
    });
    if (best) {
      const A = w2s(lerp(best.F[0], best.F[1], .5)), B = w2s(lerp(best.F[3], best.F[2], .5));
      if (dist(A, B) > 60) {
        const m = lerp(A, B, .5), n = norm([B[1] - A[1], A[0] - B[0]]), wpx = kg.kv.b * V.s / 2 + 10;
        const zt = (kg.est.z ? '≈' : bm.z && bm.z.src === 'lock' ? '🔒' : '') + fmt(kg.z, 2);
        label(beamName(r, bm) + ' UK ' + zt, m[0] + n[0] * wpx, m[1] + n[1] * wpx, {size: 10, weight: 600, color: col, bg: 'rgba(255,253,249,.92)', rot: readableRot(B[0] - A[0], B[1] - A[1])});
      }
      // Abstand längs der Wand ab Ecke: fest immer, geschätzt nur gewählt
      if (sel || act || mv(bm.x) != null) {
        const g = kg.g, sc = bm.ref === 'b' ? g.L : 0, se = bm.ref === 'b' ? kg.s1 : kg.s0, off = best.d0 + Math.min(0.35, (best.d1 - best.d0) / 3);
        if (Math.abs(se - sc) > 0.005) partDim(add(g.at(sc), mul(kg.inw, off)), add(g.at(se), mul(kg.inw, off)), mv(bm.x) != null ? (bm.x && bm.x.src === 'lock' ? '🔒' : '') + fmtM(mv(bm.x)) : '≈' + fmt(kg.kv.x, 2), '#1c6fd1', mv(bm.x) != null);
      }
    } else if (sel) {
      const g = kg.g, c = w2s(add(g.at((kg.s0 + kg.s1) / 2), mul(kg.inw, 0.5)));
      label(beamName(r, bm) + ': liegt über der Decke', c[0], c[1], {size: 11, color: '#d6336c', bg: 'rgba(255,253,249,.92)'});
    }
  });
  ctx.restore();
}
function kehlHit(r, p) {
  const rf = roomRoof(r), w = s2w(p);
  for (const kg of rf.kehl || []) for (const rn of kg.runs) {
    const S = rn.F.map(w2s);
    if (pointInPoly(w, rn.F) || S.some((a, j) => segDist(p, a, S[(j + 1) % 4]).d < 8)) return {room: r.id, kind: 'beam', id: kg.bm.id};
  }
  return null;
}

/* ---------- Schnitt ---------- */
// Lage der Balken im Schnitt: längs geschnitten ('cut'), dahinter sichtbar ('view') oder quer geschnitten ('cross'); Flächen [t, z]
function kehlSection(r, pr) {
  const out = [], {ln, W} = pr, rf = pr.rf;
  (rf.kehl || []).forEach(kg => {
    if (!kg.runs.length) return;
    const wa = wallAlong(r, kg.bm.wall, ln), gd = kg.g.d, su = dot(ln.u, gd), sS = dot(sub(ln.S, kg.g.a), gd);
    const top = t => Math.min(kg.z + kg.kv.hb, segsEval(pr.prof0, t));
    const area = (ta, tb) => {   // Fläche zwischen Unterkante und min(Oberkante, Decke)
      ta = clamp(ta, 0, W); tb = clamp(tb, 0, W); if (tb - ta < 1e-4) return null;
      const N = 24, up = [];
      for (let k = 0; k <= N; k++) { const t = ta + (tb - ta) * k / N; up.push([t, Math.max(kg.z, top(t))]); }
      const pg = up.concat([[tb, kg.z], [ta, kg.z]]);
      return Math.abs(polyArea(pg)) > 1e-6 ? pg : null;
    };
    if (Math.abs(wa.k) > 0.85) {   // Schnitt läuft längs des Balkens
      const sm = sS + su * (W / 2), cut = sm >= kg.s0 - 0.02 && sm <= kg.s1 + 0.02;
      const polys = kg.runs.map(rn => { const t1 = (rn.d0 - wa.dS) / wa.k, t2 = (rn.d1 - wa.dS) / wa.k; return area(Math.min(t1, t2), Math.max(t1, t2)); }).filter(Boolean);
      if (polys.length) { const ts = polys[0].map(q => q[0]); out.push({kg, kind: cut ? 'cut' : 'view', polys, tc: (Math.min(...ts) + Math.max(...ts)) / 2}); }
    } else if (Math.abs(su) > 0.5) {   // Schnitt kreuzt den Balken
      const tm = ((kg.s0 + kg.s1) / 2 - sS) / su, dm = wa.dS + wa.k * tm, hw = kg.kv.b / Math.abs(su) / 2;
      if (tm < 0 || tm > W || !kg.runs.some(rn => dm >= rn.d0 - 1e-6 && dm <= rn.d1 + 1e-6)) return;
      const z1 = top(tm); if (!(z1 > kg.z + 1e-4)) return;
      out.push({kg, kind: 'cross', polys: [[[tm - hw, kg.z], [tm + hw, kg.z], [tm + hw, z1], [tm - hw, z1]]], tc: tm});
    }
  });
  return out;
}
function drawKehlSection(r, pr, D) {
  const {X, Z, tlab, dimV} = D, pt = q => [X(q[0]), Z(q[1])];
  kehlSection(r, pr).forEach(it => {
    const bm = it.kg.bm, own = {kind: 'beam', id: bm.id}, sl = UI.ssel && UI.ssel.kind === 'beam' && UI.ssel.id === bm.id;
    it.polys.forEach(pg0 => {
      const q = pg0.map(pt);
      if (it.kind === 'view') {
        ctx.beginPath(); poly(q); ctx.fillStyle = sl ? 'rgba(232,89,12,.10)' : 'rgba(141,110,99,.06)'; ctx.fill();
        ctx.setLineDash([6, 4]); ctx.strokeStyle = sl ? SEL_COL : '#8d6e63'; ctx.lineWidth = sl ? 2 : 1.2; ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.save(); ctx.beginPath(); poly(q); ctx.fillStyle = sl ? '#f6d9c2' : '#eadfce'; ctx.fill(); ctx.clip();
        const xs = q.map(v => v[0]), ys = q.map(v => v[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        ctx.beginPath();
        if (it.kind === 'cross') { ctx.moveTo(x0, y1); ctx.lineTo(x1, y0); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); }
        else for (let k = x0 - (y1 - y0); k < x1; k += 7) { ctx.moveTo(k, y1); ctx.lineTo(k + (y1 - y0), y0); }   // längs geschnitten: Holzschraffur
        ctx.strokeStyle = '#b08968'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
        ctx.beginPath(); poly(q); ctx.strokeStyle = sl ? SEL_COL : '#8d6e63'; ctx.lineWidth = sl ? 2.5 : 1.5; ctx.stroke();
      }
      secHits.push({own, poly: q, score: it.kind === 'view' ? 5 : 0});
    });
    if (it.kind !== 'view' || sl) {
      const pb = 'b:' + r.id + ':' + bm.id + ':', kv = it.kg.kv;
      dimV(it.tc, 0, it.kg.z, beamName(r, bm) + ' UK ' + (kv.est.z ? '≈' : '') + fmtM(it.kg.z), pb + 'z', own, kv.est.z, 0.3, 1);
      if (it.kind === 'cut' || sl) tlab('h ' + (kv.est.hb ? '≈' : '') + fmtM(kv.hb), X(it.tc), Z(it.kg.z + kv.hb) - 12, pb + 'hb', own, kv.est.hb, 'center', '#8d6e63', 10);
    }
    if (it.kind === 'view' && !sl) { const q = it.polys[0], m = [(q[0][0] + q[q.length - 1][0]) / 2, it.kg.z]; label(beamName(r, bm) + ' (dahinter)', X(m[0]), Z(m[1]) + 11, {size: 10, color: '#8d6e63', bg: 'rgba(255,253,249,.85)'}); }
  });
}
// Kreis zum Ziehen (Unterkante), wenn gewählt und nicht gemessen
function kehlHandles(r, pr, X, Z, bm) {
  if (mv(bm.z) != null) return [];
  const it = kehlSection(r, pr).find(q => q.kg.bm === bm); if (!it) return [];
  return [{kind: 'bk', x: X(it.tc), y: Z(it.kg.z), t: it.tc, z: it.kg.z, own: {kind: 'beam', id: bm.id}, bm}];
}
// Im Schnitt anlegen: Kehlbalken längs des Schnitts, an seiner Stelle, Unterkante = Tipp
function secAddKehl(r, s, pr, z) {
  const g = wallGeom(r, s.wall), b = EST.kehlB, ref = pr.ln.pos < g.L / 2 ? 'a' : 'b';
  const x = Math.max(0, Math.round((ref === 'a' ? pr.ln.pos - b / 2 : g.L - pr.ln.pos - b / 2) * 1000) / 1000);
  const sn = v => snapOn() ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
  return addKehl(r, s.wall, ref, x, sn(clamp(z, 0.3, pr.maxZ)));
}

/* ---------- 3D, Export ---------- */
function drawKehl3D(r, line3) {
  (roomRoof(r).kehl || []).forEach(kg => kg.runs.forEach(rn => {
    const z0 = kg.z, z1 = kg.z + kg.kv.hb, F = rn.F;
    own3(r, {kind: 'beam', id: kg.bm.id}, 1);   // antippbar in 3D (edit_3d.js)
    for (let k = 0; k < 4; k++) { const a = F[k], b = F[(k + 1) % 4]; if (line3([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], true)) { ctx.fillStyle = 'rgba(141,110,99,.25)'; ctx.fill(); ctx.strokeStyle = 'rgba(141,110,99,.8)'; ctx.lineWidth = 1; ctx.stroke(); } }
  }));
  own3(null);
}
// geschlossene Körper je sichtbarem Stück (für den Rhino-Export)
function kehlSolids(r) {
  return (roomRoof(r).kehl || []).flatMap(kg => kg.runs.map(rn => {
    const z0 = kg.z, z1 = kg.z + kg.kv.hb, F = polyArea(rn.F) < 0 ? rn.F.slice().reverse() : rn.F, polys = [F.map(p => [p[0], p[1], z0]).reverse(), F.map(p => [p[0], p[1], z1])];
    F.forEach((a, k) => { const b = F[(k + 1) % 4]; polys.push([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]]); });
    return {kg, rn, mesh: meshFromPolys(polys)};
  }));
}

/* ---------- Seitenleiste ---------- */
function kehlCard(r, bm, sec) {
  const p = 'b:' + r.id + ':' + bm.id + ':', ref = bm.ref || 'a';
  let h = '<div class="card sel"><h3>' + esc(beamName(r, bm)) + '<button class="btn" data-act="' + (sec ? 'sdesel' : 'desel') + '">✕</button></h3>';
  h += '<div class="row"><div class="seg wrap">' + BEAM_KINDS.map(k => '<button data-act="bkind:' + bm.id + ':' + k + '" class="' + ((bm.kind || 'Pfette') === k ? 'on' : '') + '">' + k + '</button>').join('') + '</div></div>';
  h += beamDirRow(bm);
  h += '<div class="row"><label>Quer zu Wand</label><select class="txt" style="width:120px" data-in="beamWall" data-id="' + bm.id + '">' + r.walls.map((w, i) => '<option value="' + i + '"' + (i === bm.wall ? ' selected' : '') + '>' + wallName(r, i) + '</option>').join('') + '</select></div>';
  h += '<div class="row"><label>Abstand längs ab</label><div class="seg">' + ['a', 'b'].map(k => '<button data-act="bref:' + bm.id + ':' + k + '" class="' + (ref === k ? 'on' : '') + '">Ecke ' + refLetter(r, bm.wall, k) + '</button>').join('') + '</div></div>';
  h += fld(p + 'z', {label: 'Unterkante über Boden'}) + fld(p + 'x') + fld(p + 'b', {label: 'Breite'}) + fld(p + 'hb', {label: 'Höhe des Balkens'});
  const kg = kehlOf(r, bm);
  if (kg && !kg.runs.length) h += '<div class="st warn">Mit diesen Werten liegt die Unterkante über der Decke: der Balken ist nicht sichtbar.</div>';
  else if (kg) h += '<div class="kv" style="margin-top:6px"><span>Sichtbare Länge</span><span>≈' + fmt(kg.runs.reduce((a, rn) => a + rn.d1 - rn.d0, 0), 2) + ' m</span></div>';
  h += '<div class="note">Läuft quer zur Wand durch den Raum (z. B. Kehlbalken offen im Raum) und endet in den Schrägen. Abstand längs der Wand bis zur nahen Seite. Vom Volumen abgezogen, Flächen bleiben.</div>';
  h += '<div class="btns"><button class="btn" data-act="bcopy:' + bm.id + '">+ weiterer Balken daneben</button><button class="btn dng" data-act="delBeam:' + bm.id + '">Löschen</button></div></div>';
  return h;
}
function beamDirRow(bm) {
  const x = isCross(bm);
  return '<div class="row"><label>Zur Wand</label><div class="seg"><button data-act="bdir:' + bm.id + ':p" class="' + (!x ? 'on' : '') + '">parallel</button><button data-act="bdir:' + bm.id + ':x" class="' + (x ? 'on' : '') + '">quer</button></div></div>';
}
// Aktionen der Seitenleiste; true = erledigt
function kehlAct(k, x, y, r) {
  if (!r) return false;
  const bm = (r.beams || []).find(q => q.id === x);
  if (k === 'bdir' && bm) { setBeamDir(r, bm, y === 'x'); if (y === 'x' && PURLINS.includes(bm.kind || 'Pfette')) bm.kind = 'Kehlbalken'; if (y === 'p' && bm.kind === 'Kehlbalken') bm.kind = 'Pfette'; commit(); renderAll(); return true; }
  if (k === 'bref' && bm) {
    if ((bm.ref || 'a') !== y) {
      const kg = kehlGeom(r, bm, roomRoof(r)), nx = y === 'a' ? kg.s0 : kg.g.L - kg.s1;
      if (mv(bm.x) != null) { bm.x = M(Math.round(nx * 1000) / 1000, bm.x.src); toast('Abstand auf Ecke ' + refLetter(r, bm.wall, y) + ' umgerechnet'); }
      bm.xE = Math.round(nx * 1000) / 1000; bm.ref = y;
    }
    commit(); renderAll(); return true;
  }
  if (k === 'bcopy' && bm) {   // nächster Balken im üblichen Abstand (0,8 m), Werte als Schätzwerte
    const kv = kehlVals(bm), nb = {id: uid(), wall: bm.wall, kind: bm.kind, dir: 'x', ref: bm.ref || 'a', x: null, b: null, z: null, hb: null, xE: Math.round((kv.x + 0.8) * 1000) / 1000, bE: kv.b, zE: kv.z, hbE: kv.hb};
    r.beams.push(nb); UI.sel = UI.view.startsWith('sec:') ? UI.sel : {kind: 'beam', id: nb.id}; if (UI.view.startsWith('sec:')) UI.ssel = {kind: 'beam', id: nb.id};
    UI.active = 'b:' + r.id + ':' + nb.id + ':x'; commit(); renderAll(); toast('Weiterer Balken 0,80 m daneben: Abstand messen'); return true;
  }
  return false;
}
