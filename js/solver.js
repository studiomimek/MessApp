/* MessApp – Form-Berechnung (Ausgleich), Andocken, Wandbezug für Öffnungen und Schnitte
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   4  Form-Berechnung (Ausgleich nach kleinsten Quadraten)
   ========================================================= */
// Löst A x = b (A quadratisch) mit Spaltenpivotsuche
function gaussSolve(A, b) {
  const n = b.length, M2 = A.map((row, i) => row.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M2[r][c]) > Math.abs(M2[p][c])) p = r;
    if (Math.abs(M2[p][c]) < 1e-300) return null;
    [M2[c], M2[p]] = [M2[p], M2[c]];
    for (let r = c + 1; r < n; r++) { const f = M2[r][c] / M2[c][c]; if (f) for (let k = c; k <= n; k++) M2[r][k] -= f * M2[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M2[r][n]; for (let k = r + 1; k < n; k++) s -= M2[r][k] * x[k]; x[r] = s / M2[r][r]; }
  return x;
}
// Rang einer Zeilenmenge (Zeilen werden normiert)
function rankOf(rows) {
  const R = rows.map(r => { const l = Math.hypot(...r); return l > 1e-12 ? r.map(v => v / l) : null; }).filter(Boolean);
  if (!R.length) return 0;
  const m = R.length, n = R[0].length;
  let rank = 0;
  for (let c = 0; c < n && rank < m; c++) {
    let p = rank; for (let r = rank + 1; r < m; r++) if (Math.abs(R[r][c]) > Math.abs(R[p][c])) p = r;
    if (Math.abs(R[p][c]) < 1e-7) continue;
    [R[rank], R[p]] = [R[p], R[rank]];
    for (let r = rank + 1; r < m; r++) { const f = R[r][c] / R[rank][c]; if (f) for (let k = c; k < n; k++) R[r][k] -= f * R[rank][k]; }
    rank++;
  }
  return rank;
}
const SIG = {len: 0.001, ang: 0.5 * DEG, soft: 0.5, softAng: 15 * DEG, gauge: 1e-5};

function cornerTargets(r) {
  const S = r.sketch, n = S.length, Q = 45 * DEG;
  return r.corners.map((c, i) => {
    const ts = wrapPi(vang(sub(S[(i + 1) % n], S[i])) - vang(sub(S[i], S[(i - 1 + n) % n])));
    if (c.mode === 'fix' && c.ang != null) return {t: wrapPi(Math.PI - c.ang * DEG), hard: true, user: true};
    if (c.mode === 'free') return {t: ts, hard: false};
    const sn = Math.round(ts / Q) * Q;
    if (Math.abs(ts - sn) < 3 * DEG) return {t: sn, hard: true};
    return {t: ts, hard: false};
  });
}

const solveCache = new Map();
const solveKey = r => JSON.stringify([r.sketch, r.walls.map(w => mv(w.len)), r.corners, r.diags.map(d => [d.a, d.b, mv(d.len)])]);
function solveLocal(r) {
  const key = solveKey(r);
  const c = solveCache.get(r.id);
  if (c && c.key === key) return c.res;
  const res = solveRoomRaw(r, c && c.res && c.res.pts.length === r.sketch.length ? c.res.pts : null);
  solveCache.set(r.id, {key, res});
  return res;
}
// Form eines Raums; ein angedockter Raum wird starr an die Wand seines Nachbarn gesetzt (er wandert mit, wenn sich dort etwas ändert)
let dockDepth = 0;
function solveRoom(r) {
  const res = solveLocal(r);
  if (!r.dock || dockDepth > 20) return res;
  dockDepth++;
  let pl = null;
  try { pl = dockPlacement(r, res); } finally { dockDepth--; }
  if (!pl || (Math.abs(pl.theta) < 1e-9 && vlen(pl.T) < 1e-7)) return res;
  const tf = p => add(rot(p, pl.theta), pl.T);
  r.sketch = r.sketch.map(tf);
  const res2 = Object.assign({}, res, {pts: res.pts.map(tf)});
  solveCache.set(r.id, {key: solveKey(r), res: res2});
  return res2;
}
// Lage eines angedockten Raums: Drehung theta und Verschiebung T für seine (lokal gelöste) Form
function dockPlacement(r, res) {
  const dk = r.dock, par = roomById(dk.to);
  if (!par || par === r) return null;
  const ps = solveRoom(par), n = ps.pts.length, j = dk.toWall, m = res.pts.length, i = dk.wall;
  if (j >= n || i >= m) return null;
  const ap = ps.pts[j], bp = ps.pts[(j + 1) % n], dp = norm(sub(bp, ap)), np = outN(dp);
  const ac = res.pts[i], bc = res.pts[(i + 1) % m], dc = norm(sub(bc, ac)), Lc = dist(ac, bc);
  const theta = wrapPi(vang(mul(dp, -1)) - vang(dc));
  const e = dockOffset(r, par, Lc);
  const target = add(add(ap, mul(np, dockT(r))), mul(dp, e));
  return {theta, T: sub(target, rot(bc, theta)), e, dp};
}
// Versatz entlang der Wand: Ecke (wall+1) des angedockten Raums gegenüber Ecke toWall des Nachbarn.
// Mit gemeinsamer Tür (in beiden Räumen eingemessen) ergibt er sich aus der Tür, sonst ist er frei (ziehen oder eintippen).
function dockAnchor(r) {
  const dk = r.dock; if (!dk || !dk.door) return null;
  const oc = r.openings.find(o => o.id === dk.door), par = roomById(dk.to);
  const po = oc && par && par.openings.find(o => o.id === oc.link);
  if (!oc || !po || !(oc.pos.ref && mv(oc.pos.d) != null) || po.wall !== dk.toWall) return null;
  return {oc, po, par};
}
function dockOffset(r, par, Lc) {
  const an = dockAnchor(r);
  if (!an) return r.dock.e || 0;
  const sp = openingSpan(par, an.po), w = sp.w, sP = (sp.s0 + sp.s1) / 2;
  const d = mv(an.oc.pos.d), sC = an.oc.pos.ref === 'a' ? d + w / 2 : Lc - d - w / 2;
  return sP - Lc + sC;
}
const linkedOf = (r, o) => { if (!o.link) return null; const par = r.dock && roomById(r.dock.to); return par ? par.openings.find(x => x.id === o.link) || null : null; };

function solveRoomRaw(r, prev) {
  const S = r.sketch, n = S.length, p = 2 * n;
  const sl = i => dist(S[i], S[(i + 1) % n]);
  const meas = r.walls.map(w => mv(w.len));
  const ratios = meas.map((v, i) => v != null && sl(i) > 1e-6 ? v / sl(i) : null).filter(x => x != null);
  const k = ratios.length ? clamp(median(ratios), 0.2, 5) : 1;
  const tg = cornerTargets(r);
  const diags = r.diags.filter(d => mv(d.len) != null && d.a !== d.b && d.a < n && d.b < n);
  const a0 = vang(sub(S[1], S[0]));
  const pt = (X, i) => [X[2 * (i % n)], X[2 * (i % n) + 1]];
  const turn = (X, i) => wrapPi(vang(sub(pt(X, i + 1), pt(X, i))) - vang(sub(pt(X, i), pt(X, i - 1 + n))));
  // Residuen-Liste mit Art (hard/soft) für die Auswertung
  const kinds = [];
  kinds.push('g', 'g', 'g');
  for (let i = 0; i < n; i++) kinds.push(meas[i] != null ? 'w' : 'ws');
  diags.forEach(() => kinds.push('d'));
  for (let i = 0; i < n; i++) kinds.push(tg[i].hard ? 'c' : 'cs');
  function res(X) {
    const out = [];
    out.push((X[0] - S[0][0]) / SIG.gauge * 1e-1, (X[1] - S[0][1]) / SIG.gauge * 1e-1);
    out.push(wrapPi(vang(sub(pt(X, 1), pt(X, 0))) - a0) / SIG.gauge);
    for (let i = 0; i < n; i++) {
      const L = dist(pt(X, i), pt(X, i + 1));
      out.push(meas[i] != null ? (L - meas[i]) / SIG.len : (L - k * sl(i)) / SIG.soft);
    }
    diags.forEach(d => out.push((dist(pt(X, d.a), pt(X, d.b)) - mv(d.len)) / SIG.len));
    for (let i = 0; i < n; i++) out.push(wrapPi(turn(X, i) - tg[i].t) / (tg[i].hard ? SIG.ang : SIG.softAng));
    return out;
  }
  function jac(X, r0) {
    const J = r0.map(() => new Array(p).fill(0)), h = 1e-6;
    for (let j = 0; j < p; j++) {
      const xp = X.slice(), xm = X.slice(); xp[j] += h; xm[j] -= h;
      const rp = res(xp), rm = res(xm);
      for (let i = 0; i < r0.length; i++) J[i][j] = (rp[i] - rm[i]) / (2 * h);
    }
    return J;
  }
  let X = [];
  if (prev) prev.forEach(q => X.push(q[0], q[1]));
  else S.forEach(q => X.push(S[0][0] + (q[0] - S[0][0]) * k, S[0][1] + (q[1] - S[0][1]) * k));
  let rr = res(X), cost = dot2(rr), lam = 1e-3, J = null;
  for (let it = 0; it < 80; it++) {
    J = jac(X, rr);
    const A = [], g = new Array(p).fill(0);
    for (let a = 0; a < p; a++) { A.push(new Array(p).fill(0)); }
    for (let i = 0; i < rr.length; i++) { const Ji = J[i]; for (let a = 0; a < p; a++) { if (!Ji[a]) continue; g[a] += Ji[a] * rr[i]; for (let b = a; b < p; b++) A[a][b] += Ji[a] * Ji[b]; } }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) A[a][b] = A[b][a];
    let improved = false, step = 0;
    for (let tries = 0; tries < 12; tries++) {
      const Aa = A.map((row, a) => row.map((v, b) => a === b ? v * (1 + lam) + 1e-9 : v));
      const d = gaussSolve(Aa, g.map(v => -v));
      if (!d) { lam *= 10; continue; }
      const Xn = X.map((v, j) => v + d[j]);
      const rn = res(Xn), cn = dot2(rn);
      if (cn < cost) { X = Xn; rr = rn; step = Math.max(...d.map(Math.abs)); improved = cost - cn > 1e-12 * cost; cost = cn; lam = Math.max(lam / 4, 1e-12); break; }
      lam *= 6;
    }
    if (!improved || step < 1e-10) break;
  }
  J = jac(X, rr);
  const pts = []; for (let i = 0; i < n; i++) pts.push([X[2 * i], X[2 * i + 1]]);

  // --- Auswertung ---
  const hardRows = J.filter((row, i) => kinds[i] === 'g' || kinds[i] === 'w' || kinds[i] === 'd' || kinds[i] === 'c');
  const rank = rankOf(hardRows);
  const deficiency = p - rank;
  const redundancy = hardRows.length - rank;
  const wallRow = i => J[3 + i];
  const diagRow = (a, b) => {
    const row = new Array(p).fill(0), u = norm(sub(pts[a], pts[b]));
    row[2 * a] = u[0]; row[2 * a + 1] = u[1]; row[2 * b] = -u[0]; row[2 * b + 1] = -u[1];
    return row;
  };
  // Welche ungemessenen Wände sind schon bestimmt, welche würden helfen?
  const wallState = meas.map((v, i) => {
    if (v != null) return 'meas';
    return rankOf(hardRows.concat([wallRow(i)])) === rank ? 'calc' : 'est';
  });
  const sugg = [];
  if (deficiency > 0) {
    meas.forEach((v, i) => { if (v == null && wallState[i] === 'est') sugg.push({type: 'wall', i}); });
    if (!sugg.length) {
      for (let a = 0; a < n; a++) for (let b = a + 2; b < n; b++) {
        if (a === 0 && b === n - 1) continue;
        if (rankOf(hardRows.concat([diagRow(a, b)])) > rank) sugg.push({type: 'diag', a, b});
      }
    }
  }
  const lens = []; for (let i = 0; i < n; i++) lens.push(dist(pts[i], pts[(i + 1) % n]));
  const lenRes = meas.map((v, i) => v != null ? lens[i] - v : 0);
  const diagRes = diags.map(d => ({id: d.id, r: dist(pts[d.a], pts[d.b]) - mv(d.len)}));
  const angles = []; for (let i = 0; i < n; i++) angles.push(180 - turn(X, i) / DEG);   // Innenwinkel
  const angDev = tg.map((t, i) => t.hard ? wrapPi(turn(X, i) - t.t) / DEG : 0);
  // Schlussfehler: Umlauf mit gemessenen Längen und Sollwinkeln
  let gap = null;
  if (meas.every(v => v != null) && tg.every(t => t.hard)) {
    let th = a0, x = 0, y = 0;
    for (let i = 0; i < n; i++) { if (i > 0) th += tg[i].t; x += meas[i] * Math.cos(th); y += meas[i] * Math.sin(th); }
    gap = Math.hypot(x, y);
  }
  // längste noch nicht gemessene Diagonale als Vorschlag
  let diagSug = null;
  if (n >= 4) {
    let best = 0;
    for (let a = 0; a < n; a++) for (let b = a + 2; b < n; b++) {
      if (a === 0 && b === n - 1) continue;
      if (r.diags.some(d => (d.a === a && d.b === b) || (d.a === b && d.b === a))) continue;
      const L = dist(pts[a], pts[b]); if (L > best) { best = L; diagSug = {a, b}; }
    }
  }
  return {pts, lens, angles, angDev, wallState, deficiency, redundancy, sugg, gap, lenRes, diagRes, diagSug, k,
    area: polyArea(pts), perim: polyPerim(pts), measured: meas.filter(v => v != null).length, n};
}
function dot2(a) { let s = 0; for (const v of a) s += v * v; return s; }

/* =========================================================
   5  Wandbezug für Öffnungen und Schnitte
   ========================================================= */
function wallGeom(r, i) {
  const sol = solveRoom(r), n = sol.pts.length;
  const a = sol.pts[i % n], b = sol.pts[(i + 1) % n], L = dist(a, b), d = norm(sub(b, a));
  return {a, b, L, d, n: outN(d), at: s => add(a, mul(d, s))};
}
// Lage einer Öffnung auf ihrer Wand: Anfang s0 und Ende s1 (ab Ecke a)
function openingSpan(r, o) {
  const g = wallGeom(r, o.wall);
  const lk = linkedOf(r, o), src = lk || o;           // gemeinsame Tür: Breite kommt vom Nachbarraum
  const w = mv(src.w) != null ? mv(src.w) : EST[src.type][0];
  let s0;
  if (o.pos.ref && mv(o.pos.d) != null) s0 = o.pos.ref === 'a' ? mv(o.pos.d) : g.L - mv(o.pos.d) - w;
  else if (lk) {                                       // Lage aus der Tür im Nachbarraum übernehmen
    const par = roomById(r.dock.to), ps = openingSpan(par, lk), c = ps.g.at((ps.s0 + ps.s1) / 2);
    s0 = dot(sub(c, g.a), g.d) - w / 2;
  }
  else s0 = (o.pos.t != null ? o.pos.t : 0.5) * g.L - w / 2;
  return {s0, s1: s0 + w, w, g, locked: !!(o.pos.ref && mv(o.pos.d) != null), linked: lk};
}
// Schnittlinie im Grundriss: Start auf der Bezugswand, Ende an der gegenüberliegenden Wand
function sectionLine(r, s) {
  const g = wallGeom(r, s.wall), sol = solveRoom(r), n = sol.pts.length;
  let pos;
  if (s.pos.ref && mv(s.pos.d) != null) pos = s.pos.ref === 'a' ? mv(s.pos.d) : g.L - mv(s.pos.d);
  else pos = (s.pos.t != null ? s.pos.t : 0.5) * g.L;
  pos = clamp(pos, 0, g.L);
  const S = g.at(pos), u = rot(g.d, (s.ang != null ? s.ang : 90) * DEG);
  let best = null;
  for (let j = 0; j < n; j++) {
    if (j === s.wall) continue;
    const a = sol.pts[j], b = sol.pts[(j + 1) % n], e = sub(b, a), c = cross(u, e);
    if (Math.abs(c) < 1e-12) continue;
    const lam = cross(sub(a, S), e) / c, mu = cross(sub(a, S), u) / c;
    if (lam > 1e-6 && mu >= -1e-9 && mu <= 1 + 1e-9 && (!best || lam < best.lam)) best = {lam, j, mu};
  }
  if (!best) return null;
  return {S, E: add(S, mul(u, best.lam)), u, W: best.lam, wallEnd: best.j, pos, g};
}
