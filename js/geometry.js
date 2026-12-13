/* MessApp – Geometrie: Vektoren, Polygone, Versatz, Schnittpunkte
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   2  Geometrie
   ========================================================= */
function polyArea(P) { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
function polyPerim(P) { let s = 0; for (let i = 0; i < P.length; i++) s += dist(P[i], P[(i + 1) % P.length]); return s; }
function polyCentroid(P) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], c = p[0] * q[1] - q[0] * p[1]; a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c; }
  if (Math.abs(a) < 1e-9) { const n = P.length; return [P.reduce((s, p) => s + p[0], 0) / n, P.reduce((s, p) => s + p[1], 0) / n]; }
  return [cx / (3 * a), cy / (3 * a)];
}
function pointInPoly(p, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if (((a[1] > p[1]) !== (b[1] > p[1])) && (p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0])) inside = !inside;
  }
  return inside;
}
// Punkt sicher im Inneren (Schwerpunkt, wenn er gut innen liegt; sonst der Punkt mit größtem Abstand zum Rand, Rastersuche)
function innerPoint(P) {
  const edgeD = q => Math.min(...P.map((a, i) => segDist(q, a, P[(i + 1) % P.length]).d));
  const c = polyCentroid(P);
  if (pointInPoly(c, P) && edgeD(c) > 0.25) return c;
  const xs = P.map(q => q[0]), ys = P.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let best = c, bd = pointInPoly(c, P) ? edgeD(c) : -1;
  for (let step = Math.max(x1 - x0, y1 - y0) / 24, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, span = Math.max(x1 - x0, y1 - y0) / 2, k = 0; k < 4; k++, span /= 3, step /= 3) {
    for (let x = cx - span; x <= cx + span + 1e-9; x += step) for (let y = cy - span; y <= cy + span + 1e-9; y += step) {
      const q = [x, y]; if (!pointInPoly(q, P)) continue; const d = edgeD(q); if (d > bd) { bd = d; best = q; }
    }
    cx = best[0]; cy = best[1];
  }
  return best;
}
function segDist(p, a, b) {
  const d = sub(b, a), l2 = dot(d, d);
  const t = l2 ? clamp(dot(sub(p, a), d) / l2, 0, 1) : 0;
  return {d: dist(p, add(a, mul(d, t))), t};
}
// Schnittpunkt zweier Geraden p1 + s*d1 und p2 + u*d2
function lineX(p1, d1, p2, d2) {
  const c = cross(d1, d2);
  if (Math.abs(c) < 1e-12) return null;
  const s = cross(sub(p2, p1), d2) / c;
  return add(p1, mul(d1, s));
}
// Außennormale einer Wand bei Umlauf gegen den Uhrzeigersinn (Raum liegt links)
const outN = d => [d[1], -d[0]];
// Polygon mit je Wand eigenem Versatz nach außen
function offsetPoly(P, offs) {
  const n = P.length, L = [];
  for (let i = 0; i < n; i++) {
    const d = norm(sub(P[(i + 1) % n], P[i])), o = mul(outN(d), offs[i]);
    L.push({p: add(P[i], o), d});
  }
  const Q = [];
  for (let i = 0; i < n; i++) {
    const a = L[(i - 1 + n) % n], b = L[i];
    const x = lineX(a.p, a.d, b.p, b.d);
    Q.push(x || b.p);
  }
  return Q;
}
// Außenkante des Wandbands: wie offsetPoly, aber an spitzen Außenecken abgeschrägt statt einer langen Spitze
function bandPoly(P, offs, limit) {
  const n = P.length, L = [], lim = limit || 2.2;
  for (let i = 0; i < n; i++) {
    const d = norm(sub(P[(i + 1) % n], P[i])), o = mul(outN(d), offs[i]);
    L.push({p: add(P[i], o), d, o});
  }
  const Q = [];
  for (let i = 0; i < n; i++) {
    const k = (i - 1 + n) % n, a = L[k], b = L[i], x = lineX(a.p, a.d, b.p, b.d), t = Math.max(offs[i], offs[k], 1e-3);
    const convex = x && dot(sub(x, P[i]), a.d) > 0;
    if (x && (!convex || dist(x, P[i]) <= lim * t)) Q.push(x);
    else { Q.push(add(P[i], a.o)); Q.push(b.p); }
  }
  return Q;
}
// Ramer-Douglas-Peucker
function rdp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  let idx = 0, md = 0;
  const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i], a, b).d; if (d > md) { md = d; idx = i; } }
  if (md > eps) return rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps));
  return [a, b];
}
// Freihand-Umriss oder Eckenfolge → begradigtes Polygon (Wände auf 45°-Raster), gegen den Uhrzeigersinn
function straighten(raw, eps, minSeg) {
  let P = eps > 0 ? rdp(raw, eps) : raw.slice();
  if (P.length > 3 && dist(P[0], P[P.length - 1]) < Math.max(minSeg * 1.5, eps * 3)) P.pop();
  if (P.length < 3) return null;
  const Q = 45 * DEG;
  let segs = P.map((a, i) => {
    const b = P[(i + 1) % P.length];
    const an = Math.round(vang(sub(b, a)) / Q) * Q;
    return {a, b, an: wrapPi(an), len: dist(a, b), mid: lerp(a, b, .5)};
  }).filter(s => s.len > 1e-6);
  const sameDir = (x, y) => Math.abs(wrapPi(x.an - y.an)) < 1e-6;
  const oppDir = (x, y) => Math.abs(Math.abs(wrapPi(x.an - y.an)) - Math.PI) < 1e-6;
  for (let guard = 0; guard < 200 && segs.length >= 3; guard++) {
    let changed = false;
    for (let i = 0; i < segs.length && segs.length >= 3; i++) {
      const s = segs[i], t = segs[(i + 1) % segs.length];
      if (sameDir(s, t)) {   // gleiche Richtung zusammenfassen
        const L = s.len + t.len;
        segs[i] = {an: s.an, len: L, mid: add(mul(s.mid, s.len / L), mul(t.mid, t.len / L))};
        segs.splice((i + 1) % segs.length, 1); changed = true; break;
      }
      if (oppDir(s, t)) {    // Spitze: kürzere entfernen
        segs.splice(s.len < t.len ? i : (i + 1) % segs.length, 1); changed = true; break;
      }
    }
    if (changed) continue;
    // sehr kurze Stücke (z. B. gerundete Ecken) entfernen, wenn die Nachbarn nicht parallel sind
    let k = -1, kl = Infinity;
    segs.forEach((s, i) => { if (s.len < minSeg && s.len < kl) { kl = s.len; k = i; } });
    if (k >= 0 && segs.length > 3) {
      const pv = segs[(k - 1 + segs.length) % segs.length], nx = segs[(k + 1) % segs.length];
      if (!sameDir(pv, nx) && !oppDir(pv, nx)) { segs.splice(k, 1); continue; }
    }
    break;
  }
  if (segs.length < 3) return null;
  const n = segs.length, V = [];
  for (let i = 0; i < n; i++) {
    const a = segs[(i - 1 + n) % n], b = segs[i];
    const x = lineX(a.mid, [Math.cos(a.an), Math.sin(a.an)], b.mid, [Math.cos(b.an), Math.sin(b.an)]);
    if (!x) return null;
    V.push(x);
  }
  if (polyArea(V) < 0) V.reverse();
  if (Math.abs(polyArea(V)) < 0.2) return null;
  // aufeinanderfallende Ecken entfernen
  for (let i = V.length - 1; i >= 0 && V.length > 3; i--) if (dist(V[i], V[(i + 1) % V.length]) < 1e-4) V.splice(i, 1);
  return V.map(p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
}
// Polygon in Dreiecke zerlegen (Ohrenschneiden); liefert Indexdreiecke, Polygon darf konkav sein
function triangulate(poly) {
  const n = poly.length; if (n < 3) return [];
  let A = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; }
  const idx = [...Array(n).keys()]; if (A < 0) idx.reverse();
  const out = [], cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inTri = (p, a, b, c) => cr(a, b, p) >= -1e-12 && cr(b, c, p) >= -1e-12 && cr(c, a, p) >= -1e-12;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k - 1 + idx.length) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
      const a = poly[i0], b = poly[i1], c = poly[i2];
      if (cr(a, b, c) <= 1e-12) continue;
      let ok = true;
      for (const j of idx) { if (j === i0 || j === i1 || j === i2) continue; const q = poly[j]; if ((q[0] === a[0] && q[1] === a[1]) || (q[0] === c[0] && q[1] === c[1])) continue; if (inTri(q, a, b, c)) { ok = false; break; } }
      if (!ok) continue;
      out.push([i0, i1, i2]); idx.splice(k, 1); cut = true; break;
    }
    if (!cut) { for (let k = 1; k < idx.length - 1; k++) out.push([idx[0], idx[k], idx[k + 1]]); return out; }   // Notlösung: Fächer
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}
