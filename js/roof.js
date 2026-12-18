/* MessApp – room model: ceiling from all slopes, dormers and purlins; volume, height lines, living area, meshes
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md).

   Model: every wall with a slope has a profile z(d) (knee wall, pitch, kinks; d = distance from the
   wall inwards). Every segment is a plane. The plan is split into pieces (dormers,
   kink strips, purlin strips); within each piece exactly one plane applies per wall. The ceiling there is
   the lower envelope of these planes and the flat ceiling: z(p) = min(top, z_1(p), z_2(p), …).
   This way slopes intersect by themselves (hip, ridge, valley, mansard). */
'use strict';

const planeZ = (pl, p) => pl.A * p[0] + pl.B * p[1] + pl.C;
// Clip a polygon to the half-plane a·x + b·y + c <= 0 (Sutherland–Hodgman)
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
const okPoly = q => { const c = cleanPoly(q); return c.length && Math.abs(polyArea(c)) > 1e-7 ? c : null; };
function polyCentroidA(poly) {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], k = a[0] * b[1] - b[0] * a[1]; A += k; cx += (a[0] + b[0]) * k; cy += (a[1] + b[1]) * k; }
  if (Math.abs(A) < 1e-12) return poly.length ? poly[0] : [0, 0];
  return [cx / (3 * A), cy / (3 * A)];
}
// Faces of the lower envelope above a plan polygon: per plane the part where it is the lowest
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
// ∫ z dA over the faces (z is linear on each face: area · height at the centroid)
const facesVolume = faces => faces.reduce((v, f) => v + Math.abs(polyArea(f.poly)) * f.z(polyCentroidA(f.poly)), 0);
// Part of the polygon where the ceiling is at least h high
function regionAbove(base, planes, top, h) {
  if (top < h - 1e-9) return [];
  let q = base.slice();
  planes.forEach(o => { if (q.length) q = clipHalf(q, -o.A, -o.B, h - o.C); });
  return cleanPoly(q);
}
// Split a polygon at the line p·n = k
function splitLine(poly, n, k) { return [okPoly(clipHalf(poly, n[0], n[1], -k)), okPoly(clipHalf(poly, -n[0], -n[1], k))].filter(Boolean); }
// Split a polygon by a convex polygon F: [[poly, inside?], …]
function splitConvex(poly, F) {
  const Q = polyArea(F) < 0 ? F.slice().reverse() : F, H = Q.map((p, k) => { const e = sub(Q[(k + 1) % Q.length], p); return [e[1], -e[0], e[0] * p[1] - e[1] * p[0]]; });   // inside: a·x+b·y+c <= 0
  const out = [];
  let ins = poly;
  H.forEach(h => { if (ins.length) ins = clipHalf(ins, h[0], h[1], h[2]); });
  const pin = okPoly(ins); if (pin) out.push([pin, true]);
  H.forEach((h, k) => {
    let q = clipHalf(poly, -h[0], -h[1], -h[2]);
    for (let j = 0; j < k && q.length; j++) q = clipHalf(q, H[j][0], H[j][1], H[j][2]);
    const pq = okPoly(q); if (pq) out.push([pq, false]);
  });
  return out;
}
// Plane of a profile segment at a wall (inner normal inw, d = p·inw − c)
function segPlane(inw, c, sg, extra) { return Object.assign({A: inw[0] * sg.t, B: inw[1] * sg.t, C: sg.z0 - sg.t * (c + sg.d0)}, extra || {}); }
// flat ceiling: measured/estimated (room height), otherwise open with opposite slopes (ridge), otherwise default height
function roofTopInfo(r, sides) {
  if (mv(r.h) != null) return {top: mv(r.h), est: false};
  if (r.hE != null) return {top: r.hE, est: true};
  if (sides.length && sides.some((a, i) => sides.some((b, j) => j > i && dot(a.inw, b.inw) < -0.5))) return {top: Infinity, est: false};
  return {top: P.settings.roomH, est: true};
}
// Pieces of the plan with their planes
function buildPieces(base, sides, zones, strips, slopes) {
  let pcs = [{poly: base, prof: Object.fromEntries(sides.map(sd => [sd.wall, sd.pf])), zone: null}];
  zones.forEach(z => { pcs = pcs.flatMap(pc => splitConvex(pc.poly, z.F).map(([poly, inside]) => inside ? {poly, prof: Object.assign({}, pc.prof, {[z.wall]: z.pf}), zone: z} : {poly, prof: pc.prof, zone: pc.zone})); });
  pcs = pcs.flatMap(pc => {
    let polys = [pc.poly];
    // Wall line (d = 0): behind it (only at re-entrant corners inside the room) this wall's slope does not apply
    Object.values(pc.prof).forEach(pf => { polys = polys.flatMap(q => splitLine(q, pf.inw, pf.c)); pf.list.slice(0, -1).forEach(e => { polys = polys.flatMap(q => splitLine(q, pf.inw, pf.c + e.d1)); }); });
    return polys.map(poly => {
      const cen = polyCentroidA(poly);
      return {poly, zone: pc.zone, planes: Object.values(pc.prof).map(pf => { const d = dot(cen, pf.inw) - pf.c; if (d < -1e-7) return null; return (pf.list.find(e => d <= e.d1 + 1e-9) || pf.list[pf.list.length - 1]).plane; }).filter(Boolean)};
    });
  });
  // Slopes inside the room (built-in "slope", e.g. under the stairs): further plane within the rectangle
  (slopes || []).forEach(sl => { pcs = pcs.flatMap(pc => splitConvex(pc.poly, sl.F).map(([poly, inside]) => Object.assign({}, pc, {poly, planes: inside ? pc.planes.concat([sl.pl]) : pc.planes}))); });
  strips.forEach(st => {
    const [a, b] = st.inw;
    pcs = pcs.flatMap(pc => {
      const lo = okPoly(clipHalf(pc.poly, a, b, -st.c - st.d0)), hi = okPoly(clipHalf(pc.poly, -a, -b, st.c + st.d1));
      const mid = okPoly(clipHalf(clipHalf(pc.poly, -a, -b, st.c + st.d0), a, b, -st.c - st.d1));
      return [lo && {poly: lo, planes: pc.planes, zone: pc.zone}, hi && {poly: hi, planes: pc.planes, zone: pc.zone},
        mid && {poly: mid, planes: pc.planes.concat([{A: 0, B: 0, C: st.z, beam: st.bm.id}]), zone: pc.zone, strip: st}].filter(Boolean);
    });
  });
  return pcs;
}
const facesOf = (pcs, top) => pcs.flatMap(pc => envelopeFaces(pc.poly, pc.planes, top).map(f => Object.assign(f, {piece: pc})));
// Everything about the ceiling of a room, cached
const roofCache = new Map();
function roomRoof(r) {
  const sol = solveRoom(r);
  const key = JSON.stringify([sol.pts, r.walls.map(w => w.roof || 0), r.beams || [], r.openings, r.h, r.hE, P.settings.roomH, r.parts || [], !!r.outside, r.outF]);
  const c = roofCache.get(r.id); if (c && c.key === key && c.r === r) return c.res;
  let base = sol.pts.map(p => p.slice()); if (polyArea(base) < 0) base.reverse();
  const sides = [], out = !!r.outside;   // Outdoor space: no roof and no ceiling
  if (!out) r.walls.forEach((w, i) => {
    const rv = roofVals(r, i); if (!rv) return;
    const fr = wallFrame(r, i);
    sides.push(Object.assign(rv, {inw: fr.inw, c: fr.c, pf: {inw: fr.inw, c: fr.c, list: rv.segs.map(sg => ({d0: sg.d0, d1: sg.d1, plane: segPlane(fr.inw, fr.c, sg, {wall: i})}))}}));
  });
  const ti = out ? {top: 0, est: false} : roofTopInfo(r, sides), top = ti.top;
  // Dormers: plan up to where it meets the slope, the dormer profile applies there
  const zones = r.openings.filter(o => o.type === 'dormer' && !out).map(o => {
    const sd = sides.find(x => x.wall === o.wall); if (!sd) return null;
    const dg = dormerGeom(r, o); if (!(dg.gh > dg.hk + 1e-3)) return null;
    const g = dg.sp.g, F = [g.at(dg.sp.s0), g.at(dg.sp.s1), add(g.at(dg.sp.s1), mul(sd.inw, dg.xg)), add(g.at(dg.sp.s0), mul(sd.inw, dg.xg))];
    const segs = dg.segs.filter(sg => sg.d0 < dg.xg - 1e-9);
    return {o, F, wall: o.wall, dg, est: dg.est, pf: {inw: sd.inw, c: sd.c, list: segs.map(sg => ({d0: sg.d0, d1: sg.d1, plane: segPlane(sd.inw, sd.c, sg, {wall: o.wall, dormer: o.id})}))}};
  }).filter(Boolean);
  // Purlins as strips parallel to their wall
  const strips = (r.beams || []).filter(bm => bm.wall < r.walls.length && !out && !isCross(bm)).map(bm => {
    const bv = beamVals(bm), fr = wallFrame(r, bm.wall);
    return {bm, wall: bm.wall, inw: fr.inw, c: fr.c, d0: bv.x, d1: bv.x + bv.b, z: bv.z, est: bv.est};
  });
  const slopes = out ? [] : partSlopes(r);   // Built-ins "slope" (parts.js)
  const pieces0 = buildPieces(base, sides, zones, [], slopes), pieces = strips.length ? buildPieces(base, sides, zones, strips, slopes) : pieces0;
  const piecesMain = zones.length ? buildPieces(base, sides, [], [], slopes) : pieces0;
  const faces0 = facesOf(pieces0, top), faces = strips.length ? facesOf(pieces, top) : faces0;
  const gross = Math.abs(polyArea(base));
  // Subtract built-ins (walls, columns, floor openings) from area, height ranges and volume
  const ded = partDeduct(r, pieces0, top), area = Math.max(0, gross - ded.area);
  // Areas by height: up to the roof plane or ceiling, purlins are not taken into account
  const above = (h, k) => clamp(pieces0.reduce((s, pc) => s + Math.abs(polyArea(regionAbove(pc.poly, pc.planes, top, h))), 0) - ded[k], 0, area);
  const a1 = out ? area : above(1, 'a1'), a15 = out ? area : above(1.5, 'a15'), a2 = out ? area : above(2, 'a2');
  const kehl = out ? [] : (r.beams || []).filter(bm => isCross(bm) && bm.wall < r.walls.length).map(bm => kehlGeom(r, bm, {base, pieces0, top}));   // Cross beams (kehl.js)
  const kvol = kehl.reduce((a, k) => a + k.vol, 0);
  const vol = out ? 0 : Math.max(0, facesVolume(faces) - ded.vol - kvol), vol0 = out ? 0 : strips.length ? Math.max(0, facesVolume(faces0) - ded.vol) : vol;   // vol: air volume (purlins subtracted), vol0: up to the roof plane
  const maxZ = Math.max(0, ...faces0.flatMap(f => f.poly.map(p => f.z(p))));
  const est = sides.some(s => s.est.hk || s.est.a || s.est.kinks) || zones.some(z => z.est.gh || z.est.ga || z.est.kinks) || (isFinite(top) && ti.est);
  const res = {base, sides, top, topEst: isFinite(top) && ti.est, pieces, pieces0, piecesMain, faces, faces0, strips, kehl, zones, slopes, vol, vol0, area, gross, ded, a1, a15, a2, maxZ,
    woflv: out ? area * (r.outF || 0.25) : a2 + 0.5 * (a1 - a2), est, sloped: sides.length > 0 || slopes.length > 0, outside: out};
  roofCache.set(r.id, {key, res, r});
  return res;
}
// Height of the ceiling above point p
function roofZ(rf, p, pcs) {
  const pc = (pcs || rf.pieces).find(q => pointInPoly(p, q.poly)); if (!pc) return NaN;
  return Math.min(rf.top, ...pc.planes.map(pl => planeZ(pl, p)));
}

/* ---------- Ceiling along a segment (section, wall, step) ---------- */
// Segments {t0, t1, z0, z1} along a→b; sample points offset sideways by off (left positive)
function profileAlong(pcs, top, a, b, off) {
  const L = dist(a, b); if (L < 1e-9) return [];
  const d = mul(sub(b, a), 1 / L), nl = [-d[1], d[0]], P0 = t => add(a, mul(d, t));
  const ts = [0, L];
  pcs.forEach(pc => pc.poly.forEach((p, k) => {
    const q = pc.poly[(k + 1) % pc.poly.length], e = sub(q, p), c = cross(d, e); if (Math.abs(c) < 1e-12) return;
    const t = cross(sub(p, a), e) / c, u = cross(sub(p, a), d) / c;
    if (t > 1e-9 && t < L - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
  }));
  ts.sort((x, y) => x - y);
  const out = [];
  for (let k = 0; k < ts.length - 1; k++) {
    const t0 = ts[k], t1 = ts[k + 1]; if (t1 - t0 < 1e-9) continue;
    const m = add(P0((t0 + t1) / 2), mul(nl, off || 0)), pc = pcs.find(q => pointInPoly(m, q.poly)); if (!pc) continue;
    const fns = pc.planes.map(pl => [planeZ(pl, P0(t0)), pl.A * d[0] + pl.B * d[1], pl]); if (isFinite(top)) fns.push([top, 0, null]);
    if (!fns.length) continue;
    const us = [t0, t1];
    for (let i = 0; i < fns.length; i++) for (let j = i + 1; j < fns.length; j++) {
      const dk = fns[i][1] - fns[j][1]; if (Math.abs(dk) < 1e-12) continue;
      const u = t0 + (fns[j][0] - fns[i][0]) / dk; if (u > t0 + 1e-9 && u < t1 - 1e-9) us.push(u);
    }
    us.sort((x, y) => x - y);
    for (let j = 0; j < us.length - 1; j++) {
      const u0 = us[j], u1 = us[j + 1]; if (u1 - u0 < 1e-9) continue;
      const um = (u0 + u1) / 2, f = fns.reduce((bst, fn) => fn[0] + fn[1] * (um - t0) < bst[0] + bst[1] * (um - t0) ? fn : bst);
      out.push({t0: u0, t1: u1, z0: f[0] + f[1] * (u0 - t0), z1: f[0] + f[1] * (u1 - t0), pl: f[2]});
    }
  }
  // merge equal pitch without a jump
  const res = [];
  out.forEach(s => { const p = res[res.length - 1]; if (p && p.pl === s.pl && Math.abs(p.t1 - s.t0) < 1e-9 && Math.abs(p.z1 - s.z0) < 1e-9 && Math.abs((p.z1 - p.z0) / (p.t1 - p.t0) - (s.z1 - s.z0) / (s.t1 - s.t0)) < 1e-9) { p.t1 = s.t1; p.z1 = s.z1; } else res.push(Object.assign({}, s)); });
  return res;
}
// Segments as polyline [t, z] (jumps become vertical pieces)
function segsToLine(segs) {
  const out = [];
  segs.forEach(s => [[s.t0, s.z0], [s.t1, s.z1]].forEach(q => { const p = out[out.length - 1]; if (!p || Math.abs(p[0] - q[0]) > 1e-9 || Math.abs(p[1] - q[1]) > 1e-9) out.push(q); }));
  for (let i = out.length - 2; i >= 1; i--) { const A = out[i - 1], B = out[i], C = out[i + 1]; if (Math.abs(cross(sub(B, A), sub(C, B))) < 1e-12 && dot(sub(B, A), sub(C, B)) > 0) out.splice(i, 1); }
  return out;
}
function segsEval(segs, t) { const s = segs.find(x => t >= x.t0 - 1e-9 && t <= x.t1 + 1e-9); return s ? s.z0 + (s.z1 - s.z0) * (t - s.t0) / ((s.t1 - s.t0) || 1) : NaN; }
function clipSegs(segs, ta, tb) {
  const f = (s, t) => s.z0 + (s.z1 - s.z0) * (t - s.t0) / ((s.t1 - s.t0) || 1);
  return segs.filter(s => s.t1 > ta + 1e-9 && s.t0 < tb - 1e-9).map(s => { const t0 = Math.max(s.t0, ta), t1 = Math.min(s.t1, tb); return {t0, t1, z0: f(s, t0), z1: f(s, t1), pl: s.pl}; });
}
// Areas [t, z] where the upper polyline lies above the lower one
function regionBetween(U, Lw) {
  const ts = [...new Set(U.concat(Lw).flatMap(s => [s.t0, s.t1]).map(t => Math.round(t * 1e9) / 1e9))].sort((a, b) => a - b);
  const on = (S, t0, t1) => { const m = (t0 + t1) / 2, s = S.find(x => m >= x.t0 - 1e-12 && m <= x.t1 + 1e-12); if (!s) return null; return t => s.z0 + (s.z1 - s.z0) * (t - s.t0) / ((s.t1 - s.t0) || 1); };
  const out = [], eps = 1e-6; let run = null;
  const flush = () => {
    if (!run) return;
    const poly = run.up.concat(run.lo.reverse()).filter((q, i, A) => i === 0 || Math.abs(q[0] - A[i - 1][0]) > 1e-9 || Math.abs(q[1] - A[i - 1][1]) > 1e-9);
    if (poly.length >= 3 && Math.abs(polyArea(poly)) > 1e-8) out.push(poly);
    run = null;
  };
  for (let k = 0; k < ts.length - 1; k++) {
    const t0 = ts[k], t1 = ts[k + 1]; if (t1 - t0 < 1e-9) continue;
    const u = on(U, t0, t1), l = on(Lw, t0, t1);
    if (!u || !l) { flush(); continue; }
    const h0 = u(t0) - l(t0), h1 = u(t1) - l(t1);
    if (h0 <= eps && h1 <= eps) { flush(); continue; }
    let a = t0, b = t1;
    if (h0 <= eps) a = t0 + (t1 - t0) * (-h0) / (h1 - h0);
    if (h1 <= eps) b = t0 + (t1 - t0) * h0 / (h0 - h1);
    if (!run || Math.abs(run.tEnd - a) > 1e-9) { flush(); run = {up: [], lo: []}; }
    run.up.push([a, u(a)], [b, u(b)]); run.lo.push([a, l(a)], [b, l(b)]); run.tEnd = b;
    if (b < t1 - 1e-9) flush();
  }
  flush();
  return out;
}
// Top edge of a wall a→b (room on the left): kink points [t, z]
function wallTopProfile(rf, a, b, noBeams) { return segsToLine(profileAlong(noBeams ? rf.pieces0 : rf.pieces, rf.top, a, b, 1e-5)); }
// Line p·inw = k across the whole plan
function stripLine(base, inw, k) {
  const p0 = mul(inw, k), dir = [-inw[1], inw[0]], ts = base.map(p => dot(sub(p, p0), dir));
  return {a: add(p0, mul(dir, Math.min(...ts) - 0.1)), b: add(p0, mul(dir, Math.max(...ts) + 0.1))};
}
// vertical steps in the ceiling (sides of dormers and purlins) as 3D polygons
function stepFaces(rf, pcs, withBeams) {
  const lines = [];
  rf.zones.forEach(z => z.F.forEach((a, k) => lines.push({a, b: z.F[(k + 1) % z.F.length], kind: 'dormer'})));
  (rf.slopes || []).forEach(sl => sl.F.forEach((a, k) => lines.push({a, b: sl.F[(k + 1) % sl.F.length], kind: 'part'})));
  rf.sides.forEach(sd => lines.push(Object.assign(stripLine(rf.base, sd.inw, sd.c), {kind: 'eave'})));   // Step behind re-entrant walls
  if (withBeams) rf.strips.forEach(st => [st.d0, st.d1].forEach(dd => lines.push(Object.assign(stripLine(rf.base, st.inw, st.c + dd), {kind: 'beam', st}))));
  const out = [];
  lines.forEach(ln => {
    const L = dist(ln.a, ln.b); if (L < 1e-9) return;
    const up = profileAlong(pcs, rf.top, ln.a, ln.b, 1e-5), dn = profileAlong(pcs, rf.top, ln.a, ln.b, -1e-5);
    const d = mul(sub(ln.b, ln.a), 1 / L), P3 = q => { const p = add(ln.a, mul(d, q[0])); return [p[0], p[1], q[1]]; };
    regionBetween(up, dn).concat(regionBetween(dn, up)).forEach(poly => out.push({poly: poly.map(P3), kind: ln.kind, st: ln.st}));
  });
  return out;
}
// Parts of segment a–b that lie outside the polygon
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
    const p = add(a, mul(d, ts[k])), q = add(a, mul(d, ts[k + 1]));
    if (!pointInPoly(lerp(p, q, .5), poly)) out.push([p, q]);
  }
  return out;
}
// Height lines: borders of the areas with clear height ≥ h (without wall pieces), purlins are not taken into account
function heightLines(r, h) {
  const rf = roomRoof(r); if (!rf.sloped || rf.top < h) return [];
  const onBorder = (m, poly) => poly.some((a, k) => segDist(m, a, poly[(k + 1) % poly.length]).d < 1e-4);
  const Ms = rf.pieces0.map(pc => regionAbove(pc.poly, pc.planes, rf.top, h)).filter(m => m.length > 2), segs = [];
  Ms.forEach((M, mi) => M.forEach((a, k) => {
    const b = M[(k + 1) % M.length]; if (dist(a, b) < 1e-6) return;
    const m = lerp(a, b, .5); if (onBorder(m, rf.base)) return;
    const e = norm(sub(b, a)), o = add(m, mul([e[1], -e[0]], 1e-4 * (polyArea(M) > 0 ? 1 : -1)));
    if (Ms.some((M2, j) => j !== mi && pointInPoly(o, M2))) return;   // Border between two pieces, no height jump
    segs.push([a, b]);
  }));
  return segs;
}

/* ---------- Closed meshes (export) ---------- */
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Solid above plan pieces: floor at zF, ceiling from the pieces, outer walls, steps
function buildSolid(rf, pcs, zF, withBeams) {
  const top = rf.top, polys = [];
  pcs.forEach(pc => {
    polys.push(pc.poly.map(p => [p[0], p[1], zF]));
    envelopeFaces(pc.poly, pc.planes, top).forEach(f => polys.push(f.poly.map(p => [p[0], p[1], f.z(p)])));
  });
  const allPts = pcs.flatMap(q => q.poly);
  pcs.forEach(pc => {
    const ccw = polyArea(pc.poly) > 0;
    pc.poly.forEach((a0, k) => {
      const b0 = pc.poly[(k + 1) % pc.poly.length], L0 = dist(a0, b0); if (L0 < 1e-7) return;
      // Split an edge at corners of other pieces (an edge can be partly outer wall, partly border to the neighbouring piece)
      const d0 = mul(sub(b0, a0), 1 / L0), ts = [0, L0];
      allPts.forEach(p => { const t = dot(sub(p, a0), d0); if (t > 1e-6 && t < L0 - 1e-6 && Math.abs(cross(d0, sub(p, a0))) < 1e-7) ts.push(t); });
      ts.sort((x, y) => x - y);
      for (let j = 0; j < ts.length - 1; j++) {
        if (ts[j + 1] - ts[j] < 1e-6) continue;
        const a = add(a0, mul(d0, ts[j])), b = add(a0, mul(d0, ts[j + 1])), d = d0;
        const out = ccw ? [d[1], -d[0]] : [-d[1], d[0]], m = add(lerp(a, b, .5), mul(out, 1e-5));
        if (pcs.some(q => pointInPoly(m, q.poly))) continue;   // Neighbouring piece, not an outer wall
        const prof = segsToLine(profileAlong(pcs, top, a, b, ccw ? 1e-5 : -1e-5)).filter(q => q[1] > zF + 1e-9);
        if (!prof.length) continue;
        const P3 = q => { const p = add(a, mul(d, q[0])); return [p[0], p[1], q[1]]; };
        polys.push([[a[0], a[1], zF], [b[0], b[1], zF], ...prof.slice().reverse().map(P3)]);
      }
    });
  });
  stepFaces(rf, pcs, withBeams).forEach(s => polys.push(s.poly));
  return meshFromPolys(polys);
}
// Polygons → triangle mesh: close T-junctions, triangulate, weld vertices, orient consistently
function meshFromPolys(polys) {
  const key = p => p.map(v => Math.round(v * 1e5)).join(',');
  const uniq = new Map(); polys.forEach(pl => pl.forEach(p => uniq.set(key(p), p)));
  const VV = [...uniq.values()];
  const fixed = polys.map(pl => {
    const out = [];
    pl.forEach((a, k) => {
      const b = pl[(k + 1) % pl.length], ab = sub3(b, a), L2 = dot3(ab, ab); out.push(a); if (L2 < 1e-14) return;
      const ins = [];
      VV.forEach(v => { const t = dot3(sub3(v, a), ab) / L2; if (t <= 1e-6 || t >= 1 - 1e-6) return; const q = [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]; if (dot3(sub3(q, v), sub3(q, v)) < 4e-10) ins.push([t, v]); });
      ins.sort((x, y) => x[0] - y[0]).forEach(x => out.push(x[1]));
    });
    return out.filter((p, i) => key(p) !== key(out[(i + 1) % out.length]));
  });
  const V = [], vid = new Map(), F = [], grp = [];
  const id = p => { const k = key(p); if (!vid.has(k)) { vid.set(k, V.length); V.push(p); } return vid.get(k); };
  fixed.forEach((q, gi) => {
    if (q.length < 3) return;
    let nx = 0, ny = 0, nz = 0;
    q.forEach((a, i) => { const b = q[(i + 1) % q.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); });
    const ax = Math.abs(nx) >= Math.abs(ny) && Math.abs(nx) >= Math.abs(nz) ? 0 : Math.abs(ny) >= Math.abs(nz) ? 1 : 2;
    const p2 = q.map(p => ax === 0 ? [p[1], p[2]] : ax === 1 ? [p[2], p[0]] : [p[0], p[1]]);
    if (Math.abs(polyArea(p2)) < 1e-10) return;
    triangulate(p2).forEach(t => { const ia = id(q[t[0]]), ib = id(q[t[1]]), ic = id(q[t[2]]); if (ia === ib || ib === ic || ia === ic) return; F.push([ia, ib, ic]); grp.push(gi); });
  });
  // orient consistently (via shared edges), then outwards (positive volume)
  const ek = (a, b) => a < b ? a + ',' + b : b + ',' + a, E = new Map();
  F.forEach((f, fi) => [[0, 1], [1, 2], [2, 0]].forEach(([x, y]) => { const k = ek(f[x], f[y]); if (!E.has(k)) E.set(k, []); E.get(k).push(fi); }));
  const done = new Array(F.length).fill(false);
  for (let s = 0; s < F.length; s++) {
    if (done[s]) continue; done[s] = true; const stack = [s];
    while (stack.length) {
      const fi = stack.pop(), f = F[fi];
      [[0, 1], [1, 2], [2, 0]].forEach(([x, y]) => {
        const a = f[x], b = f[y];
        E.get(ek(a, b)).forEach(gi => {
          if (gi === fi || done[gi]) return;
          const g = F[gi]; if ([[0, 1], [1, 2], [2, 0]].some(([p, q]) => g[p] === a && g[q] === b)) F[gi] = [g[0], g[2], g[1]];
          done[gi] = true; stack.push(gi);
        });
      });
    }
  }
  let vol = 0; F.forEach(f => { vol += dot3(V[f[0]], cross3(V[f[1]], V[f[2]])) / 6; });
  if (vol < 0) { F.forEach((f, i) => { F[i] = [f[0], f[2], f[1]]; }); vol = -vol; }
  const open = [...E.values()].filter(x => x.length !== 2).length;
  return {V, F, grp, vol, closed: open === 0};
}
// Room volume (up to the roof plane, with dormers) as a closed mesh
function roomVolumeMesh(r) { const rf = roomRoof(r); return buildSolid(rf, rf.pieces0, 0, false); }
// Purlins as solids: strip in the room between underside and roof plane
function beamSolids(r) {
  const rf = roomRoof(r);
  return rf.strips.map(st => {
    const [a, b] = st.inw;
    const pcs = rf.pieces0.map(pc => {
      const q = okPoly(clipHalf(clipHalf(pc.poly, -a, -b, st.c + st.d0), a, b, -st.c - st.d1)); if (!q) return null;
      const up = okPoly(regionAbove(q, pc.planes, rf.top, st.z + 1e-6)); return up ? {poly: up, planes: pc.planes, zone: pc.zone} : null;
    }).filter(Boolean);
    return pcs.length ? {st, mesh: buildSolid(rf, pcs, st.z, false)} : null;
  }).filter(Boolean);
}
