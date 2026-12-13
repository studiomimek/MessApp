/* MessApp – Dachflächen, Raumvolumen, Höhenlinien und Wohnfläche
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).

   Modell: Jede Schräge ist eine Ebene z = hk + d·tan(a), d = Abstand von ihrer Wand nach innen.
   Die Decke eines Raums ist die untere Hülle aller Schrägen und der flachen Decke (Kehlbalken):
   z(p) = min(oben, z_1(p), z_2(p), …). Dadurch verschneiden sich die Schrägen von selbst
   (Grat, First, Kehle). Gauben heben die Decke in ihrem Grundriss bis zur Gaubendecke an. */
'use strict';

// Schrägen eines Raums als Ebenen z = A·x + B·y + C (gleiche Ebenen nur einmal)
function roofPlanes(r) {
  const out = [], n = r.walls.length;
  for (let i = 0; i < n; i++) {
    const rs = roofSideFor(r, i, null); if (!rs) continue;
    const sv = sideVals(rs.s[rs.k], null), g = wallGeom(r, i), inw = mul(g.n, -1), t = Math.tan(clamp(sv.a, 0.5, 89.5) * DEG);
    const pl = {wall: i, hk: sv.hk, a: sv.a, est: sv.est.hk || sv.est.a, A: inw[0] * t, B: inw[1] * t, C: sv.hk - dot(g.a, inw) * t};
    if (!out.some(q => Math.abs(q.A - pl.A) < 1e-9 && Math.abs(q.B - pl.B) < 1e-9 && Math.abs(q.C - pl.C) < 1e-6)) out.push(pl);
  }
  return out;
}
const planeZ = (pl, p) => pl.A * p[0] + pl.B * p[1] + pl.C;
// Höhe der flachen Decke: kleinste gemessene Decke der Schnitte, sonst höchster Punkt der Schnitte, ohne Schnitte die Raumhöhe
function roofTop(r, planes) {
  const tops = r.sections.map(s => mv(s.top) != null ? mv(s.top) : s.topE).filter(v => v != null);
  if (tops.length) return Math.min(...tops);
  if (!planes.length) return roomH(r);
  let mx = 0;
  r.sections.forEach(s => { const ln = sectionLine(r, s); if (ln) mx = Math.max(mx, sectionProfile(r, s, ln.W).maxZ); });
  return mx > 0 ? mx : roomH(r);
}
// Polygon auf die Halbebene a·x + b·y + c <= 0 beschneiden (Sutherland–Hodgman)
function clipHalf(poly, a, b, c) {
  const out = [], n = poly.length, f = p => a * p[0] + b * p[1] + c;
  for (let i = 0; i < n; i++) {
    const P1 = poly[i], P2 = poly[(i + 1) % n], f1 = f(P1), f2 = f(P2);
    if (f1 <= 0) out.push(P1);
    if ((f1 < 0 && f2 > 0) || (f1 > 0 && f2 < 0)) { const t = f1 / (f1 - f2); out.push([P1[0] + (P2[0] - P1[0]) * t, P1[1] + (P2[1] - P1[1]) * t]); }
  }
  return out;
}
function cleanPoly(poly) {
  let q = poly.filter((p, i) => dist(p, poly[(i + 1) % poly.length]) > 1e-7);
  let changed = true;
  while (changed && q.length > 2) {
    changed = false;
    for (let i = 0; i < q.length; i++) {
      const a = q[(i - 1 + q.length) % q.length], b = q[i], c = q[(i + 1) % q.length];
      if (Math.abs(cross(sub(b, a), sub(c, b))) < 1e-10) { q.splice(i, 1); changed = true; break; }
    }
  }
  return q.length >= 3 ? q : [];
}
function polyCentroidA(poly) {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], k = a[0] * b[1] - b[0] * a[1]; A += k; cx += (a[0] + b[0]) * k; cy += (a[1] + b[1]) * k; }
  if (Math.abs(A) < 1e-12) return poly.length ? poly[0] : [0, 0];
  return [cx / (3 * A), cy / (3 * A)];
}
// Flächen der unteren Hülle über einem Grundriss-Polygon: je Ebene der Teil, in dem sie die niedrigste ist
function envelopeFaces(base, planes, top) {
  const faces = [];
  planes.forEach((pl, i) => {
    let q = base.slice();
    planes.forEach((o, j) => { if (j !== i && q.length) q = clipHalf(q, pl.A - o.A, pl.B - o.B, pl.C - o.C - (j < i ? 1e-12 : 0)); });
    if (q.length && isFinite(top)) q = clipHalf(q, pl.A, pl.B, pl.C - top);
    q = cleanPoly(q);
    if (q.length && Math.abs(polyArea(q)) > 1e-7) faces.push({poly: q, pl});
  });
  if (isFinite(top)) {
    let q = base.slice();
    planes.forEach(o => { if (q.length) q = clipHalf(q, -o.A, -o.B, top - o.C); });
    q = cleanPoly(q);
    if (q.length && Math.abs(polyArea(q)) > 1e-7) faces.push({poly: q, pl: null, top});
  }
  faces.forEach(f => { f.z = p => f.pl ? planeZ(f.pl, p) : f.top; });
  return faces;
}
// ∫ z dA über die Flächen (z ist auf jeder Fläche linear: Fläche · Höhe im Schwerpunkt)
const facesVolume = faces => faces.reduce((v, f) => v + Math.abs(polyArea(f.poly)) * f.z(polyCentroidA(f.poly)), 0);
// Teil des Polygons, in dem die Decke mindestens h hoch ist
function regionAbove(base, planes, top, h) {
  if (top < h - 1e-9) return [];
  let q = base.slice();
  planes.forEach(o => { if (q.length) q = clipHalf(q, -o.A, -o.B, h - o.C); });
  return cleanPoly(q);
}
// Gauben: Grundriss bis zum Anschluss an die Schräge und Ebenen dort (Gaubendecke statt Schräge der Gaubenwand)
function dormerZones(r, planes, top) {
  return r.openings.filter(o => o.type === 'dormer').map(o => {
    const dg = dormerGeom(r, o), wp = planes.find(pl => pl.wall === o.wall);
    if (!wp || !(dg.gh > dg.hk + 1e-3)) return null;
    const g = dg.sp.g, inw = mul(g.n, -1), tg = Math.tan(clamp(dg.ga, 0, 60) * DEG);
    const F = [g.at(dg.sp.s0), g.at(dg.sp.s1), add(g.at(dg.sp.s1), mul(inw, dg.xg)), add(g.at(dg.sp.s0), mul(inw, dg.xg))];
    const dp = {wall: o.wall, dormer: o.id, A: inw[0] * tg, B: inw[1] * tg, C: dg.gh - dot(g.a, inw) * tg};
    return {o, F, planes: planes.filter(pl => pl !== wp).concat([dp])};
  }).filter(Boolean);
}
// Pfetten / Balken als Streifen parallel zu ihrer Wand: Abstand d0..d1 von der Wand, Unterkante z
function beamStrips(r) {
  const out = [];
  r.sections.forEach(s => {
    if (!s.beams || !s.beams.length) return;
    const ln = sectionLine(r, s); if (!ln) return;
    s.beams.forEach(bm => {
      const sp = beamSpan(bm, ln.W), w = bm.side === 'R' ? ln.wallEnd : s.wall, g = wallGeom(r, w), inw = mul(g.n, -1), c = dot(g.a, inw);
      const da = dot(add(ln.S, mul(ln.u, sp.xa)), inw) - c, db = dot(add(ln.S, mul(ln.u, sp.xb)), inw) - c;
      out.push({bm, s, wall: w, inw, c, d0: Math.min(da, db), d1: Math.max(da, db), z: sp.z, est: sp.est});
    });
  });
  return out;
}
// Grundriss in Stücke teilen: außerhalb und innerhalb jedes Pfettenstreifens (innen kommt die Unterkante als flache Ebene dazu)
function splitByStrips(base, planes, strips) {
  let pieces = [{poly: base, planes}];
  const ok = q => { const c = cleanPoly(q); return c.length && Math.abs(polyArea(c)) > 1e-7 ? c : null; };
  strips.forEach(st => {
    const [a, b] = st.inw;
    pieces = pieces.flatMap(pc => {
      const lo = ok(clipHalf(pc.poly, a, b, -st.c - st.d0)), hi = ok(clipHalf(pc.poly, -a, -b, st.c + st.d1));
      const mid = ok(clipHalf(clipHalf(pc.poly, -a, -b, st.c + st.d0), a, b, -st.c - st.d1));
      return [lo && {poly: lo, planes: pc.planes}, hi && {poly: hi, planes: pc.planes}, mid && {poly: mid, planes: pc.planes.concat([{A: 0, B: 0, C: st.z, beam: true}])}].filter(Boolean);
    });
  });
  return pieces;
}
// Alles zur Decke eines Raums, mit Zwischenspeicher
const roofCache = new Map();
function roomRoof(r) {
  const sol = solveRoom(r);
  const key = JSON.stringify([sol.pts, r.sections, r.openings, r.h, P.settings.roomH]);
  const c = roofCache.get(r.id); if (c && c.key === key) return c.res;
  let base = sol.pts.map(p => p.slice()); if (polyArea(base) < 0) base.reverse();
  const planes = roofPlanes(r), top = roofTop(r, planes), strips = beamStrips(r);
  const pieces = splitByStrips(base, planes, strips);
  const faces = pieces.flatMap(pc => envelopeFaces(pc.poly, pc.planes, top));
  const faces0 = strips.length ? envelopeFaces(base, planes, top) : faces;   // ohne Pfetten (für das geschlossene Netz)
  const zones = dormerZones(r, planes, top);
  const dz = zones.reduce((s, z) => s + facesVolume(envelopeFaces(z.F, z.planes, top)) - facesVolume(envelopeFaces(z.F, planes, top)), 0);
  const vol = facesVolume(faces) + dz, vol0 = strips.length ? facesVolume(faces0) + dz : vol;   // vol: ohne Pfetten-Querschnitt (Luftraum), vol0: bis zur Dachfläche
  const area = Math.abs(polyArea(base));
  // Flächen nach Höhe: gemessen bis zur Dachfläche bzw. Decke, Pfetten bleiben außer Betracht
  const above = h => {
    let a = Math.abs(polyArea(regionAbove(base, planes, top, h)));
    zones.forEach(z => { a += Math.abs(polyArea(regionAbove(z.F, z.planes, top, h))) - Math.abs(polyArea(regionAbove(z.F, planes, top, h))); });
    return clamp(a, 0, area);
  };
  const a1 = above(1), a15 = above(1.5), a2 = above(2);
  const est = planes.some(pl => pl.est) || (!planes.length && mv(r.h) == null && !r.sections.some(s => mv(s.top) != null));
  const res = {base, planes, top, faces, faces0, pieces, strips, zones, vol, vol0, area, a1, a15, a2, woflv: a2 + 0.5 * (a1 - a2), est, sloped: planes.length > 0};
  roofCache.set(r.id, {key, res});
  return res;
}
const roofZ = (rf, p) => {
  let z = Math.min(rf.top, ...rf.planes.map(pl => planeZ(pl, p)));
  (rf.strips || []).forEach(st => { const d = dot(p, st.inw) - st.c; if (d >= st.d0 - 1e-9 && d <= st.d1 + 1e-9) z = Math.min(z, st.z); });
  return z;
};
// Oberkante einer Wand: Knickpunkte [t, z] von Ecke i bis Ecke i+1
function wallTopProfile(rf, a, b) {
  const L = dist(a, b), d = L > 1e-9 ? mul(sub(b, a), 1 / L) : [1, 0];
  const fns = rf.planes.map(pl => [planeZ(pl, a), pl.A * d[0] + pl.B * d[1]]);   // z = z0 + k·t
  if (isFinite(rf.top)) fns.push([rf.top, 0]);
  const ts = [0, L];
  for (let i = 0; i < fns.length; i++) for (let j = i + 1; j < fns.length; j++) {
    const dk = fns[i][1] - fns[j][1]; if (Math.abs(dk) < 1e-12) continue;
    const t = (fns[j][0] - fns[i][0]) / dk; if (t > 1e-7 && t < L - 1e-7) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  let pts = ts.map(t => [t, Math.min(...fns.map(f => f[0] + f[1] * t))]);
  pts = pts.filter((q, k) => k === 0 || q[0] - pts[k - 1][0] > 1e-7);
  for (let k = pts.length - 2; k >= 1; k--) { const A = pts[k - 1], B = pts[k], C = pts[k + 1]; if (Math.abs(cross(sub(B, A), sub(C, B))) < 1e-10 && B[0] > A[0] && C[0] > B[0]) pts.splice(k, 1); }
  // Pfetten, die diese Wand kreuzen: Kerbe
  (rf.strips || []).forEach(st => {
    const d0 = dot(a, st.inw) - st.c, k = dot(d, st.inw);
    let ta, tb;
    if (Math.abs(k) < 1e-9) { if (d0 < st.d0 - 1e-9 || d0 > st.d1 + 1e-9) return; ta = 0; tb = L; }
    else { const t1 = (st.d0 - d0) / k, t2 = (st.d1 - d0) / k; ta = clamp(Math.min(t1, t2), 0, L); tb = clamp(Math.max(t1, t2), 0, L); }
    if (tb - ta < 1e-6) return;
    pts = notchLine(pts, ta, tb, st.z);
    if (pts.length > 1 && Math.abs(pts[1][0] - pts[0][0]) < 1e-9 && ta < 1e-6) pts.shift();
    if (pts.length > 1 && Math.abs(pts[pts.length - 1][0] - pts[pts.length - 2][0]) < 1e-9 && tb > L - 1e-6) pts.pop();
  });
  return pts;
}
// Seitenflächen der Pfetten (für 3D): senkrecht zwischen Unterkante und Decke ohne Pfette, entlang beider Streifenränder
function beamSides(rf) {
  const out = [], rf0 = {planes: rf.planes, top: rf.top, strips: []}, B = rf.base;
  (rf.strips || []).forEach(st => [st.d0, st.d1].forEach(dd => {
    // Gerade d(p) = dd: Punkt und Richtung
    const p0 = add(mul(st.inw, st.c + dd), [0, 0]), dir = [-st.inw[1], st.inw[0]];
    const ts = [];
    B.forEach((a, k) => { const b = B[(k + 1) % B.length], e = sub(b, a), cr = cross(dir, e); if (Math.abs(cr) < 1e-12) return; const t = cross(sub(a, p0), e) / cr, u = cross(sub(a, p0), dir) / cr; if (u >= -1e-9 && u <= 1 + 1e-9) ts.push(t); });
    ts.sort((x, y) => x - y);
    for (let k = 0; k < ts.length - 1; k++) {
      if (ts[k + 1] - ts[k] < 1e-6) continue;
      const P = add(p0, mul(dir, ts[k])), Q = add(p0, mul(dir, ts[k + 1]));
      if (!pointInPoly(lerp(P, Q, .5), B)) continue;
      const prof = wallTopProfile(rf0, P, Q), L = dist(P, Q), dq = mul(sub(Q, P), 1 / L);
      if (!prof.some(q => q[1] > st.z + 1e-6)) continue;
      const P3 = q => { const p = add(P, mul(dq, q[0])); return [p[0], p[1], q[1]]; };
      out.push({st, poly: prof.map(q => P3([q[0], Math.min(q[1], st.z)])).concat(prof.slice().reverse().map(P3)), bottom: [P3([0, st.z]), P3([L, st.z])]});
    }
  }));
  return out;
}
// Teile der Strecke a–b, die außerhalb des Polygons liegen
function segOutside(a, b, poly) {
  if (poly.length < 3) return [[a, b]];
  const d = sub(b, a), ts = [0, 1];
  poly.forEach((p, k) => {
    const q = poly[(k + 1) % poly.length], e = sub(q, p), c = cross(d, e);
    if (Math.abs(c) < 1e-14) return;
    const t = cross(sub(p, a), e) / c, u = cross(sub(p, a), d) / c;
    if (t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
  });
  ts.sort((x, y) => x - y);
  const out = [];
  for (let k = 0; k < ts.length - 1; k++) {
    if (ts[k + 1] - ts[k] < 1e-9) continue;
    const m = add(a, mul(d, (ts[k] + ts[k + 1]) / 2));
    const onB = poly.some((p, j) => segDist(m, p, poly[(j + 1) % poly.length]).d < 1e-6);
    if (onB || !pointInPoly(m, poly)) out.push([add(a, mul(d, ts[k])), add(a, mul(d, ts[k + 1]))]);
  }
  return out;
}
// Höhenlinien bei h: Linienstücke im Grundriss (ohne Stücke auf den Wänden); Gauben heben die Linie in ihrem Bereich an
function heightLines(r, h) {
  const rf = roomRoof(r); if (!rf.sloped || rf.top < h) return [];
  const onBorder = (m, poly) => poly.some((a, k) => segDist(m, a, poly[(k + 1) % poly.length]).d < 1e-4);
  const Ms = [regionAbove(rf.base, rf.planes, rf.top, h)].filter(m => m.length > 2), segs = [];   // ohne Pfetten, wie die Flächen
  const Ds = rf.zones.map(z => ({F: z.F, D: regionAbove(z.F, z.planes, rf.top, h)}));
  Ms.forEach((M, mi) => M.forEach((a, k) => {
    const b = M[(k + 1) % M.length]; if (dist(a, b) < 1e-6) return;
    const m = lerp(a, b, .5); if (onBorder(m, rf.base)) return;
    const e = norm(sub(b, a)), o = add(m, mul([e[1], -e[0]], 1e-4 * (polyArea(M) > 0 ? 1 : -1)));
    if (Ms.some((M2, j) => j !== mi && pointInPoly(o, M2))) return;   // Grenze zwischen zwei Stücken, kein Höhensprung
    let parts = [[a, b]];
    Ds.forEach(x => { parts = parts.flatMap(([p, q]) => segOutside(p, q, x.F)); });   // im Gaubenbereich gilt die Gaubenlinie
    parts.forEach(sg => { if (dist(sg[0], sg[1]) > 1e-6) segs.push(sg); });
  }));
  Ds.forEach(x => x.D.forEach((a, k) => {
    const b = x.D[(k + 1) % x.D.length];
    if (dist(a, b) < 1e-6 || onBorder(lerp(a, b, .5), rf.base)) return;
    let parts = [[a, b]];
    Ms.forEach(M => { parts = parts.flatMap(([p, q]) => segOutside(p, q, M)).filter(([p, q]) => !onBorder(lerp(p, q, .5), M)); });
    parts.forEach(sg => { if (dist(sg[0], sg[1]) > 1e-6) segs.push(sg); });
  }));
  return segs;
}
// Geschlossenes Volumen als Dreiecke (für den Export): Boden, Wände, Decke; Gauben als eigene Körper
function roomVolumeMesh(r) {
  const rf0 = roomRoof(r), rf = Object.assign({}, rf0, {faces: rf0.faces0, strips: []}), V = [], F = [], key = new Map();
  const vid = p => { const k = p.map(v => Math.round(v * 1e5)).join(','); if (!key.has(k)) { key.set(k, V.length); V.push(p); } return key.get(k); };
  const tri = (a, b, c, want) => {
    const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    if (Math.hypot(...n) < 1e-12) return;
    const ia = vid(a), ib = vid(b), ic = vid(c); if (ia === ib || ib === ic || ia === ic) return;
    F.push(n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0 ? [ia, ib, ic] : [ia, ic, ib]);
  };
  const fill2 = (poly2, lift, want) => triangulate(poly2).forEach(t => tri(lift(poly2[t[0]]), lift(poly2[t[1]]), lift(poly2[t[2]]), want));
  fill2(rf.base, p => [p[0], p[1], 0], [0, 0, -1]);
  rf.faces.forEach(f => {
    // Deckenfläche: Ecken auf den Wänden kommen auch in der Wand vor (gleiche Punkte = geschlossenes Netz)
    fill2(f.poly, p => [p[0], p[1], f.z(p)], [0, 0, 1]);
  });
  const n = rf.base.length;
  for (let i = 0; i < n; i++) {
    const a = rf.base[i], b = rf.base[(i + 1) % n], L = dist(a, b); if (L < 1e-9) continue;
    const d = mul(sub(b, a), 1 / L), out = [d[1], -d[0]];
    const prof = wallTopProfile(rf, a, b);
    // Deckenpunkte auf dieser Wand ergänzen, damit Wand und Decke dieselben Knoten haben
    const extra = [];
    rf.faces.forEach(f => f.poly.forEach(p => { const sd = segDist(p, a, b); if (sd.d < 1e-6 && sd.t > 1e-7 && sd.t < 1 - 1e-7) extra.push(sd.t * L); }));
    const ts = [...new Set(prof.map(q => q[0]).concat(extra).map(t => Math.round(t * 1e7) / 1e7))].sort((x, y) => x - y);
    const top = ts.map(t => [t, roofZ(rf, add(a, mul(d, t)))]);
    const poly2 = [[0, 0], [L, 0]].concat(top.slice().reverse());
    const want = polyArea(rf.base) > 0 ? [out[0], out[1], 0] : [-out[0], -out[1], 0];
    fill2(poly2, q => { const p = add(a, mul(d, q[0])); return [p[0], p[1], q[1]]; }, want);
  }
  // Gauben als eigene geschlossene Körper (Prisma zwischen Schräge und Gaubendecke)
  const extras = rf.zones.map(z => {
    const dg = dormerGeom(r, z.o), g = dg.sp.g, inw = mul(g.n, -1), P3 = (s, x, zz) => { const q = add(g.at(s), mul(inw, x)); return [q[0], q[1], zz]; };
    const s0 = dg.sp.s0, s1 = dg.sp.s1, hk = Math.min(dg.hk, dg.gh);
    const pts = [P3(s0, 0, hk), P3(s0, 0, dg.gh), P3(s0, dg.xg, dg.zg), P3(s1, 0, hk), P3(s1, 0, dg.gh), P3(s1, dg.xg, dg.zg)];
    return {pts, faces: [[0, 2, 1], [3, 4, 5], [0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [0, 3, 5], [0, 5, 2]], name: openingName(r, z.o)};
  });
  return {V, F, extras};
}
