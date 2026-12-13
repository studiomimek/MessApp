/* MessApp – Schnittprofil: Dachschrägen, Kehlbalken, Gauben
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   6  Schnittprofil (Dachschrägen, Kehlbalken, Gauben)
   ========================================================= */
function sideVals(sd, dormer) {
  const hk = mv(sd.hk), a = mv(sd.a);
  // Gaube: aus dem Grundriss (Öffnung vom Typ Gaube, die der Schnitt trifft) oder alt im Schnitt selbst eingetragen
  const src = dormer || sd, gh = mv(src.gh), ga = mv(src.ga);
  const or = (v, e, d) => v != null ? v : e != null ? e : d;   // gemessen, sonst im Schnitt gezogener Schätzwert, sonst Standard
  return {on: sd.on, hk: or(hk, sd.hkE, EST.hk), a: or(a, sd.aE, EST.slope), g: !!(dormer || sd.g), gh: or(gh, src.ghE, EST.gh), ga: or(ga, src.gaE, EST.ga),
    dormer: dormer || null, est: {hk: hk == null, a: a == null, gh: gh == null, ga: ga == null}};
}
// Lage eines Punkts auf Wand i (Abstand ab Ecke i)
function posOnWall(r, i, p) { const g = wallGeom(r, i); return dot(sub(p, g.a), g.d); }
// Gaube im Grundriss, die der Schnitt auf der Seite k ('L' oder 'R') trifft
function sectionDormer(r, s, ln, k) {
  if (!ln) return null;
  const wall = k === 'L' ? s.wall : ln.wallEnd, pos = k === 'L' ? ln.pos : posOnWall(r, ln.wallEnd, ln.E);
  return r.openings.find(o => { if (o.type !== 'dormer' || o.wall !== wall) return false; const sp = openingSpan(r, o); return pos >= sp.s0 - 0.01 && pos <= sp.s1 + 0.01; }) || null;
}
// Dachschräge an Wand 'wall' aus einem Schnitt, dessen Seite dort liegt (möglichst nah an 'pos')
function roofSideFor(r, wall, pos) {
  let best = null;
  r.sections.forEach(s => {
    const ln = sectionLine(r, s); if (!ln) return;
    [['L', s.wall, ln.pos], ['R', ln.wallEnd, posOnWall(r, ln.wallEnd, ln.E)]].forEach(([k, w, p]) => {
      if (w !== wall || !s[k].on) return;
      const d = pos != null ? Math.abs(p - pos) : 0;
      if (!best || d < best.d) best = {s, k, d};
    });
  });
  return best;
}
// Raumform einer Gaube: Tiefe bis zum Anschluss an die Dachschräge
function dormerGeom(r, o) {
  const sp = openingSpan(r, o), rs = roofSideFor(r, o.wall, (sp.s0 + sp.s1) / 2);
  const gh = mv(o.gh) != null ? mv(o.gh) : o.ghE != null ? o.ghE : EST.gh, ga = mv(o.ga) != null ? mv(o.ga) : o.gaE != null ? o.gaE : EST.ga;
  const sv = rs ? sideVals(rs.s[rs.k], null) : null, hk = sv ? sv.hk : EST.hk, a = sv ? sv.a : EST.slope;
  const tm = Math.tan(clamp(a, 0.5, 89.5) * DEG), tg = Math.tan(clamp(ga, 0, 60) * DEG);
  let xg = tm > tg + 1e-6 ? (gh - hk) / (tm - tg) : 1.0;
  xg = clamp(xg, 0.05, 8);
  return {sp, gh, ga, hk, a, xg, zg: gh + xg * tg, roofKnown: !!rs};
}
function sectionTop(r, s) { return mv(s.top); }
// Pfette / Balken im Schnitt: Abstand der Vorderkante von der Wand ihrer Seite, Breite, Höhe der Unterkante
const beamVal = (bm, k, d) => mv(bm[k]) != null ? mv(bm[k]) : bm[k + 'E'] != null ? bm[k + 'E'] : d;
function beamSpan(bm, W) {
  const x0 = clamp(beamVal(bm, 'x', 1), 0.01, W - 0.02), b = clamp(beamVal(bm, 'b', EST.beamB), 0.02, W), z = beamVal(bm, 'z', 2.2);
  const xa = bm.side === 'R' ? Math.max(0.01, W - x0 - b) : x0, xb = Math.min(W - 0.01, bm.side === 'R' ? W - x0 : x0 + b);
  return {xa, xb, z, est: {x: mv(bm.x) == null, b: mv(bm.b) == null, z: mv(bm.z) == null}};
}
// Linienzug [x, z] (x aufsteigend, senkrechte Stücke erlaubt) zwischen xa und xb auf höchstens z absenken (Kerbe mit senkrechten Kanten)
function notchLine(top, xa, xb, zb) {
  const zAt = x => { for (let i = 0; i < top.length - 1; i++) { const a = top[i], b = top[i + 1]; if (b[0] - a[0] > 1e-9 && x >= a[0] - 1e-9 && x <= b[0] + 1e-9) return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return null; };
  const za = zAt(xa), zb2 = zAt(xb); if (za == null || zb2 == null || xb - xa < 1e-6) return top;
  const inner = [[xa, za], ...top.filter(p => p[0] > xa + 1e-9 && p[0] < xb - 1e-9), [xb, zb2]], cut = [];
  inner.forEach((p, i) => {
    if (i > 0) { const q = inner[i - 1]; if ((q[1] - zb) * (p[1] - zb) < 0) { const t = (zb - q[1]) / (p[1] - q[1]); cut.push([q[0] + (p[0] - q[0]) * t, zb]); } }
    cut.push([p[0], Math.min(p[1], zb)]);
  });
  return [...top.filter(p => p[0] < xa - 1e-9), [xa, za], ...cut, [xb, zb2], ...top.filter(p => p[0] > xb + 1e-9)];
}
// Liefert Profilpunkte [s, z] von links unten im Uhrzeigersinn bis rechts unten sowie markante Stellen
function sectionProfile(r, s, W) {
  const ln = sectionLine(r, s);
  const L = sideVals(s.L, sectionDormer(r, s, ln, 'L')), R = sideVals(s.R, sectionDormer(r, s, ln, 'R'));
  const topM = mv(s.top);
  const anySlope = L.on || R.on;
  let top = topM != null ? topM : s.topE != null ? s.topE : (anySlope ? null : roomH(r));
  if (top == null && (!L.on || !R.on)) top = roomH(r);
  // Höhe der Decke an der Stelle x (ohne Gaube)
  const tl = L.on ? Math.tan(clamp(L.a, 0.5, 89.5) * DEG) : 0, tr = R.on ? Math.tan(clamp(R.a, 0.5, 89.5) * DEG) : 0;
  const zl = x => L.on ? L.hk + x * tl : Infinity;
  const zr = x => R.on ? R.hk + (W - x) * tr : Infinity;
  const ztop = top != null ? top : Infinity;
  const z = x => Math.min(zl(x), zr(x), ztop);
  // Knickstellen sammeln
  const xs = new Set([0, W]);
  if (L.on && top != null) xs.add(clamp((top - L.hk) / tl, 0, W));
  if (R.on && top != null) xs.add(clamp(W - (top - R.hk) / tr, 0, W));
  if (L.on && R.on) { const xr = (R.hk + W * tr - L.hk) / (tl + tr); if (xr > 0 && xr < W) xs.add(xr); }
  const sorted = [...xs].sort((a, b) => a - b);
  let top2 = [];
  sorted.forEach(x => { const zz = z(x); if (isFinite(zz)) top2.push([x, zz]); });
  // Wände an den Enden: Kniestock oder Deckenhöhe
  const leftH = L.on ? Math.min(L.hk, ztop) : ztop, rightH = R.on ? Math.min(R.hk, ztop) : ztop;
  // Gauben: senkrechte Gaubenwand, dann Gaubendecke bis zur Schräge
  const marks = {};
  function dormer(side, sv, x0, dir, tmain, h0) {
    if (!sv.on || !sv.g || sv.gh <= h0 + 1e-3) return null;
    const tg = Math.tan(clamp(sv.ga, 0, 60) * DEG);
    if (tmain <= tg + 1e-6) return null;
    const xg = (sv.gh - sv.hk) / (tmain - tg);      // Abstand von der Wand bis zum Anschluss an die Schräge
    const zg = sv.gh + xg * tg;
    if (xg <= 0 || xg >= W || zg > ztop) return null;
    marks[side] = {xg, zg};
    return [[x0, sv.gh], [x0 + dir * xg, zg]];
  }
  const dl = dormer('L', L, 0, 1, tl, leftH);
  const dr = dormer('R', R, W, -1, tr, rightH);
  let pts = [[0, 0]];
  if (dl) { pts.push(dl[0], dl[1]); top2 = top2.filter(p => p[0] > dl[1][0] + 1e-6); }
  else pts.push([0, leftH]);
  let mid = top2.filter(p => p[0] > 1e-6 && p[0] < W - 1e-6);
  if (dr) mid = mid.filter(p => p[0] < dr[1][0] - 1e-6);
  pts = pts.concat(mid);
  if (dr) pts.push(dr[1], dr[0]); else pts.push([W, rightH]);
  pts.push([W, 0]);
  // Pfetten / Balken: Kerbe in der Decke, Querschnitt für die Darstellung
  const beams = [];
  (s.beams || []).forEach(bm => {
    const sp = beamSpan(bm, W), top0 = pts.slice(1, -1), top1 = notchLine(top0, sp.xa, sp.xb, sp.z);
    const zAt = (line, x) => { for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1]; if (b[0] - a[0] > 1e-9 && x >= a[0] - 1e-9 && x <= b[0] + 1e-9) return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return null; };
    const upper = [[sp.xa, zAt(top0, sp.xa)], ...top0.filter(p => p[0] > sp.xa + 1e-9 && p[0] < sp.xb - 1e-9), [sp.xb, zAt(top0, sp.xb)]];
    const lower = upper.map(p => [p[0], Math.min(p[1], sp.z)]);
    beams.push({bm, ...sp, W, poly: upper.concat(lower.reverse()), visible: upper.some(p => p[1] > sp.z + 1e-6)});
    pts = [pts[0], ...top1, pts[pts.length - 1]];
  });
  // doppelte Punkte entfernen
  pts = pts.filter((q, i) => i === 0 || dist(q, pts[i - 1]) > 1e-6);
  for (let i = pts.length - 2; i >= 1; i--) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    if (Math.abs(cross(sub(b, a), sub(c, b))) < 1e-9 && dot(sub(b, a), sub(c, b)) > 0) pts.splice(i, 1);
  }
  const maxZ = Math.max(...pts.map(q => q[1]));
  return {pts, L, R, top, topEst: topM == null, leftH, rightH, maxZ, marks, W, beams};
}
