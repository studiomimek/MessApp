/* MessApp – roof per wall, dormers, purlins and sections
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md).

   Since version 0.5 knee wall, pitch and kinks belong to the wall (r.walls[i].roof) and apply
   perpendicular to it. Purlins belong to the room (r.beams) with reference to a wall. A section is
   only a view: it shows the true section through the room model (roof.js). */
'use strict';

/* =========================================================
   6  Roof per wall, dormers, purlins, sections
   ========================================================= */
// measured, otherwise dragged estimate, otherwise default
const or3 = (m, e, d) => mv(m) != null ? mv(m) : e != null ? e : d;
function wallRoof(r, i) { const w = r.walls[i]; return w && w.roof && w.roof.on ? w.roof : null; }
function ensureRoof(r, i) {
  const w = r.walls[i]; if (!w.roof) w.roof = {on: false, hk: null, a: null, kinks: []};
  w.roof.kinks = w.roof.kinks || []; return w.roof;
}
// Kink: position via the height z (default) or via the distance d from the wall (by: 'd', for flat pieces, e.g. a flat dormer roof)
const kinkKey = k => k && k.by === 'd' ? 'd' : 'z';
const kinkOpen = k => mv(k[kinkKey(k)]) == null || mv(k.a) == null;   // not fully measured yet
// Profile z(d) over the distance d from the wall: segments {d0, d1, z0, t, a, kink}; kink = kink at the upper end
function profileSegs(z0, a0, kinks, minA) {
  const left = (kinks || []).map(k => ({k, by: kinkKey(k), z: or3(k.z, k.zE, null), d: or3(k.d, k.dE, null), a: or3(k.a, k.aE, null)}))
    .filter(k => k.a != null && (k.by === 'd' ? k.d != null : k.z != null));
  const tn = (a, k) => Math.tan(clamp(a, k ? -60 : minA, 89.5) * DEG);   // after a kink also falling (negative)
  const segs = []; let d = 0, z = z0, a = a0, kn = false;
  while (left.length) {   // always take the next reachable kink
    const t = tn(a, kn); let best = null, bd = Infinity;
    left.forEach(k => {
      const dp = k.by === 'd' ? k.d : (t < 1e-9 || k.z <= z + 1e-6 ? NaN : d + (k.z - z) / t);   // Height behind a flat piece: not reachable
      if (dp > d + 1e-6 && dp < bd) { bd = dp; best = k; }
    });
    if (!best) break;
    segs.push({d0: d, d1: bd, z0: z, t, a, kink: best.k});
    z += (bd - d) * t; d = bd; a = best.a; kn = true; left.splice(left.indexOf(best), 1);
  }
  segs.push({d0: d, d1: Infinity, z0: z, t: tn(a, kn), a, kink: null});
  return segs;
}
const segZ = (sg, d) => sg.z0 + (d - sg.d0) * sg.t;
function profZ(segs, d) { const sg = segs.find(s => d <= s.d1 + 1e-12) || segs[segs.length - 1]; return segZ(sg, Math.max(0, d)); }
// Values of a wall with a slope (estimates where not measured) or null
function roofVals(r, i) {
  const rf = wallRoof(r, i); if (!rf) return null;
  const hk = or3(rf.hk, rf.hkE, EST.hk), a = or3(rf.a, rf.aE, EST.slope);
  const kest = (rf.kinks || []).some(kinkOpen);
  return {wall: i, hk, a, segs: profileSegs(hk, a, rf.kinks, 0.5), est: {hk: mv(rf.hk) == null, a: mv(rf.a) == null, kinks: kest}, roof: rf};
}
// Position of a point on wall i (distance from corner i)
function posOnWall(r, i, p) { const g = wallGeom(r, i); return dot(sub(p, g.a), g.d); }
// Dormer in the plan that the section hits on side k ('L' or 'R')
function sectionDormer(r, s, ln, k) {
  if (!ln) return null;
  const wall = k === 'L' ? s.wall : ln.wallEnd, pos = k === 'L' ? ln.pos : posOnWall(r, ln.wallEnd, ln.E);
  return r.openings.find(o => { if (o.type !== 'dormer' || o.wall !== wall) return false; const sp = openingSpan(r, o); return pos >= sp.s0 - 0.01 && pos <= sp.s1 + 0.01; }) || null;
}
// first distance d > 0 at which profile g (dormer, starts higher) meets profile f (roof)
function profilesMeet(g, f) {
  const ds = [...new Set([0, ...g.map(s => s.d1), ...f.map(s => s.d1)].filter(isFinite))].sort((x, y) => x - y);
  ds.push(ds[ds.length - 1] + 50);
  for (let k = 0; k < ds.length - 1; k++) {
    const d0 = ds[k], d1 = ds[k + 1], h0 = profZ(g, d0) - profZ(f, d0), h1 = profZ(g, d1) - profZ(f, d1);
    if (h0 > 0 && h1 <= 0) return d0 + (d1 - d0) * h0 / (h0 - h1);
    if (h0 <= 0) return k === 0 ? null : d0;
  }
  return null;
}
function dormerVals(o) {
  const gh = or3(o.gh, o.ghE, EST.gh), ga = or3(o.ga, o.gaE, EST.ga);
  return {gh, ga, segs: profileSegs(gh, ga, o.kinks, 0), est: {gh: mv(o.gh) == null, ga: mv(o.ga) == null, kinks: (o.kinks || []).some(kinkOpen)}};
}
// Room shape of a dormer: depth up to where it meets the roof slope
function dormerGeom(r, o) {
  const sp = openingSpan(r, o), rv = roofVals(r, o.wall), dv = dormerVals(o);
  const hk = rv ? rv.hk : EST.hk, a = rv ? rv.a : EST.slope, main = rv ? rv.segs : profileSegs(hk, a, [], 0.5);
  let xg = dv.gh > hk + 1e-3 ? profilesMeet(dv.segs, main) : null;
  xg = clamp(xg == null ? 1.0 : xg, 0.05, 8);
  return {sp, gh: dv.gh, ga: dv.ga, hk, a, xg, zg: profZ(dv.segs, xg), roofKnown: !!rv, segs: dv.segs, main, est: dv.est};
}
// Purlins / beams: horizontal distance x from their wall to the near side, width b, underside z
const BEAM_KINDS = ['Pfette', 'Fußpfette', 'Mittelpfette', 'Firstpfette', 'Kehlbalken', 'Balken', 'Unterzug'];
function beamVals(bm) {
  return {x: Math.max(0, or3(bm.x, bm.xE, 1)), b: clamp(or3(bm.b, bm.bE, EST.beamB), 0.02, 3), z: or3(bm.z, bm.zE, 2.2),
    est: {x: mv(bm.x) == null, b: mv(bm.b) == null, z: mv(bm.z) == null}};
}
function beamName(r, bm) { const k = bm.kind || 'Pfette', same = (r.beams || []).filter(x => (x.kind || 'Pfette') === k); return k + (same.length > 1 ? ' ' + (same.indexOf(bm) + 1) : ''); }
// Wall with distance: inner normal and reference for d(p) = p·inw − c
function wallFrame(r, i) { const g = wallGeom(r, i), inw = mul(g.n, -1); return {g, inw, c: dot(g.a, inw)}; }

/* ---------- Section: true section through the room model ---------- */
// End of a section: wall, inclination of the section to it (cos), roof and dormer there
function sectionEnds(r, s, ln) {
  const out = {};
  [['L', s.wall, ln.pos], ['R', ln.wallEnd, posOnWall(r, ln.wallEnd, ln.E)]].forEach(([k, w, pos]) => {
    const fr = wallFrame(r, w), cos = Math.abs(dot(ln.u, fr.inw)), o = sectionDormer(r, s, ln, k);
    out[k] = {k, wall: w, pos, cos: Math.max(cos, 1e-3), rv: roofVals(r, w), dormer: o, dg: o ? dormerGeom(r, o) : null, x0: k === 'L' ? 0 : ln.W, dir: k === 'L' ? 1 : -1};
  });
  return out;
}
// Profile of the section: polyline of the ceiling [t, z] (with and without purlins or dormers), outline, purlin and dormer areas
function sectionProfile(r, s) {
  const ln = sectionLine(r, s); if (!ln) return null;
  const rf = roomRoof(r), W = ln.W, off = 1e-7;
  const prof = profileAlong(rf.pieces, rf.top, ln.S, ln.E, off), prof0 = profileAlong(rf.pieces0, rf.top, ln.S, ln.E, off), profM = profileAlong(rf.piecesMain, rf.top, ln.S, ln.E, off);
  const line = segsToLine(prof), line0 = segsToLine(prof0);
  const pts = line.length ? [[0, 0], ...line, [W, 0]] : [[0, 0], [0, rf.top], [W, rf.top], [W, 0]];
  const maxZ = Math.max(0, ...line.map(q => q[1]));
  const ends = sectionEnds(r, s, ln);
  // Purlins: area between the ceiling without and with purlins within their strip
  const beams = rf.strips.map(st => {
    const dS = dot(ln.S, st.inw) - st.c, k = dot(ln.u, st.inw);
    let ta, tb;
    if (Math.abs(k) < 1e-9) { if (dS < st.d0 - 1e-9 || dS > st.d1 + 1e-9) return null; ta = 0; tb = W; }
    else { const t1 = (st.d0 - dS) / k, t2 = (st.d1 - dS) / k; ta = clamp(Math.min(t1, t2), 0, W); tb = clamp(Math.max(t1, t2), 0, W); }
    if (tb - ta < 1e-6) return null;
    const polys = regionBetween(clipSegs(prof0, ta, tb), clipSegs(prof, ta, tb));
    return {st, bm: st.bm, ta, tb, z: st.z, polys, visible: polys.length > 0, cos: Math.max(Math.abs(k), 1e-3)};
  }).filter(Boolean);
  // Dormers: area between the ceiling with dormer and the main roof
  const dormers = regionBetween(prof0, profM);
  // Kinks of the slopes at the ends: position in the section
  const kinks = [];
  ['L', 'R'].forEach(k => {
    const e = ends[k], segs = e.dormer ? e.dg.segs : e.rv && e.rv.segs;
    if (!segs) return;
    segs.forEach(sg => { if (!sg.kink) return; const t = e.k === 'L' ? sg.d1 / e.cos : W - sg.d1 / e.cos, z = segZ(sg, sg.d1); if (t > 0 && t < W && Math.abs(segsEval(prof0, t) - z) < 1e-3) kinks.push({k, kink: sg.kink, t, z, wall: e.wall, dormer: e.dormer}); });
  });
  return {ln, W, pts, prof, prof0, profM, line, line0, maxZ, ends, beams, dormers, kinks, top: rf.top, topEst: rf.topEst, rf};
}

/* ---------- Roof thickness in the section (since 0.8): band above the ceiling like the wall thickness ---------- */
const roofTh = (r, i) => { const rf = r.walls[i] && r.walls[i].roof; return rf && rf.th != null ? rf.th : P.settings.roofT; };
const dormerTh = o => o && o.th != null ? o.th : P.settings.roofT;
const ceilTh = r => r.ct != null ? r.ct : P.settings.ceilT;
// Thickness of a ceiling segment (roof, dormer roof, flat ceiling; slopes inside the room and purlins have none)
function segTh(r, pl) {
  if (!pl) return ceilTh(r);
  if (pl.beam || pl.part) return 0;
  if (pl.dormer) return dormerTh(r.openings.find(o => o.id === pl.dormer));
  return pl.wall != null ? roofTh(r, pl.wall) : 0;
}
// Band above the profile: inside = ceiling, outside = offset by the thickness (mitred at kinks), at the ends up to the outer face of the walls
function roofBand(r, pr, tL, tR) {
  const segs = pr.prof0.filter(sg => sg.t1 - sg.t0 > 1e-6); if (!segs.length) return null;
  const E = [];   // Edges {a, b, th}
  segs.forEach(sg => {
    const a = [sg.t0, sg.z0], b = [sg.t1, sg.z1], p = E[E.length - 1];
    if (p && (Math.abs(p.b[0] - a[0]) > 1e-9 || Math.abs(p.b[1] - a[1]) > 1e-6)) { const t2 = segTh(r, sg.pl); E.push({a: p.b, b: a, th: p.th && t2 ? Math.max(p.th, t2) : 0}); }   // Jump: vertical piece (at slopes inside the room without thickness)
    E.push({a, b, th: segTh(r, sg.pl)});
  });
  const dir = e => norm(sub(e.b, e.a)), nrm = e => { const d = dir(e); return [-d[1], d[0]]; };
  const off = e => { const n = nrm(e); return {a: add(e.a, mul(n, e.th)), b: add(e.b, mul(n, e.th))}; };
  const meet = (p, d, q, e) => { const c = cross(d, e); if (Math.abs(c) < 1e-9) return null; return add(p, mul(d, cross(sub(q, p), e) / c)); };
  const atT = (p, d, t) => Math.abs(d[0]) < 1e-9 ? null : add(p, mul(d, (t - p[0]) / d[0]));
  const inner = [], outer = [];
  // Start: extend up to the outer face of the left wall (not for a vertical piece)
  const e0 = E[0], d0 = dir(e0), o0 = off(e0);
  inner.push(atT(e0.a, d0, -tL) || e0.a); outer.push(atT(o0.a, d0, -tL) || o0.a);
  for (let k = 1; k < E.length; k++) {
    const A = E[k - 1], B = E[k], oA = off(A), oB = off(B), dA = dir(A), dB = dir(B);
    inner.push(B.a);
    const m = meet(oA.a, dA, oB.a, dB), mx = 4 * Math.max(A.th, B.th, 0.05);
    if (m && dist(m, B.a) < mx) outer.push(m); else { outer.push(oA.b); outer.push(oB.a); }
  }
  const eN = E[E.length - 1], dN = dir(eN), oN = off(eN);
  inner.push(atT(eN.b, dN, pr.W + tR) || eN.b); outer.push(atT(oN.b, dN, pr.W + tR) || oN.b);
  return {inner, outer, poly: inner.concat(outer.slice().reverse()), edges: E};
}
// Owner of a ceiling segment: roof of a wall (segment seg), dormer, ceiling or purlin
function segOwner(rf, pl) {
  if (!pl) return {kind: 'top'};
  if (pl.beam) return {kind: 'beam', id: pl.beam};
  if (pl.part) return {kind: 'part', id: pl.part};
  if (pl.dormer) { const z = rf.zones.find(q => q.o.id === pl.dormer), j = z ? z.pf.list.findIndex(e => e.plane === pl) : 0; return {kind: 'dormer', id: pl.dormer, wall: pl.wall, seg: Math.max(0, j)}; }
  const sd = rf.sides.find(q => q.wall === pl.wall), j = sd ? sd.pf.list.findIndex(e => e.plane === pl) : 0;
  return {kind: 'roof', wall: pl.wall, seg: Math.max(0, j)};
}
const ownKey = o => !o ? '' : o.kind === 'roof' ? 'roof:' + o.wall : o.kind === 'top' ? 'top' : o.kind + ':' + o.id;
// Distance d from wall w along the section: d(t) = dS + k·t
function wallAlong(r, w, ln) { const fr = wallFrame(r, w); return {fr, dS: dot(ln.S, fr.inw) - fr.c, k: dot(ln.u, fr.inw)}; }
