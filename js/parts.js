/* MessApp – built-ins in the room, roof windows, outdoor spaces (since 0.7)
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md).

   Built-in (r.parts): rectangle in the room, aligned to a reference wall (wall).
     x  distance along the wall from corner ref ('a' = wall start, 'b' = wall end) to the near edge
     d  distance from the wall (inner face) to the near edge
     l  length along the wall, t depth across the wall
     h  height (wall, column; empty = up to the ceiling), z0/z1 height of the underside of a slope at the ends
   Kinds: wall (interior wall, lining wall, chimney), col (column, pillar), slope (slope inside the room, e.g.
   underside of a staircase), void (floor opening: stairwell, void).
   Effect: slopes are a further plane of the ceiling (roof.js, like a roof slope, only within the rectangle).
   Walls, columns and floor openings are subtracted from area/living area (columns only from 0.1 m² and
   1.5 m height, WoFlV § 3), walls and columns also from the volume.
   Roof window: opening type 'roofwin' on a wall with a slope: width w, length in the slope h,
   lower edge above the floor sill; lies in the roof plane of that wall.
   Outdoor space (r.outside): balcony, terrace, roof terrace; no ceiling and volume, living area pro rata (r.outF). */
'use strict';

const PART_KINDS = {wall: 'Wand', col: 'Stütze', slope: 'Schräge', void: 'Bodenöffnung', obj: 'Objekt'};
const PART_RHINO = {wall: 'Innenwand', col: 'Stuetze', slope: 'Schraege', void: 'Bodenoeffnung', obj: 'Objekt'};
const PART_EST = {wall: {l: 1.0, t: 0.115}, col: {l: 0.24, t: 0.24}, slope: {l: 2.5, t: 1.0, z0: 0.3, z1: 2.4}, void: {l: 2.5, t: 1.0}, obj: {l: 0.6, t: 0.6, h: 1.0, zb: 0}};
const PART_COL = {wall: '#5f574c', col: '#5f574c', slope: '#2b8a3e', void: '#c2255c', obj: '#0b7285'};
const PART_SHAPES = {box: 'Quader', cyl: 'Zylinder'};
const PART_NOTE = {
  wall: 'Innenwand, Vormauerung oder Schornstein. Zählt nicht zur Fläche (bei weniger als 1,5 m Höhe schon) und wird vom Volumen abgezogen.',
  col: 'Stütze oder Pfeiler. Wird nach WoFlV erst ab 0,1 m² Grundfläche und 1,5 m Höhe von der Fläche abgezogen, vom Volumen immer.',
  slope: 'Schräge im Raum, die kein Dach ist (z. B. Unterseite einer Treppe). Sie begrenzt die Höhe wie eine Dachschräge: Höhenlinien, Wohnfläche und Volumen berücksichtigen sie.',
  void: 'Treppenauge oder Luftraum. Zählt nicht zur Grundfläche und Wohnfläche; das Volumen darüber bleibt beim Raum.',
  obj: 'Freies Objekt für alles, was sonst nicht passt (z. B. Kamin, Einbauschrank, Podest, Lüftungskanal, Heizung): Quader oder Zylinder mit Länge, Breite, Höhe und Höhe über Boden. Zählt nur dann nicht zur Fläche, wenn „abziehen“ gewählt ist.'};

/* ---------- Built-ins: values and position ---------- */
function partVals(pt) {
  const e = PART_EST[pt.kind] || PART_EST.col, v = k => or3(pt[k], pt[k + 'E'], e[k] != null ? e[k] : 0);
  const h = mv(pt.h) != null ? mv(pt.h) : pt.hE != null ? pt.hE : null;
  return {x: v('x'), d: Math.max(0, v('d')), l: Math.max(0.01, v('l')), t: Math.max(0.01, v('t')), h, z0: v('z0'), z1: v('z1'), zb: pt.kind === 'obj' ? Math.max(0, v('zb')) : 0,
    est: {x: mv(pt.x) == null, d: mv(pt.d) == null, l: mv(pt.l) == null, t: mv(pt.t) == null, h: mv(pt.h) == null, z0: mv(pt.z0) == null, z1: mv(pt.z1) == null, zb: mv(pt.zb) == null}};
}
function partGeom(r, pt) {
  if (pt.kind === 'wall') return partGeomWall(r, pt);
  const pv = partVals(pt), fr = wallFrame(r, pt.wall), g = fr.g;
  const s0 = pt.ref === 'b' ? g.L - pv.x - pv.l : pv.x, s1 = s0 + pv.l;
  const P0 = add(g.at(s0), mul(fr.inw, pv.d)), P1 = add(g.at(s1), mul(fr.inw, pv.d));
  const Rc = [P0, P1, add(P1, mul(fr.inw, pv.t)), add(P0, mul(fr.inw, pv.t))];
  if (pt.kind === 'obj' && pt.shape === 'cyl') {   // Cylinder: ellipse in the rectangle (48 vertices)
    const c = lerp(Rc[0], Rc[2], .5), F = [];
    for (let k = 0; k < 48; k++) { const a = k / 48 * 2 * Math.PI; F.push(add(c, add(mul(g.d, Math.cos(a) * pv.l / 2), mul(fr.inw, Math.sin(a) * pv.t / 2)))); }
    return {pv, g, fr, s0, s1, R: Rc, F, Fs: [F], area: Math.abs(polyArea(F))};
  }
  return {pv, g, fr, s0, s1, R: Rc, F: Rc, Fs: [Rc], area: pv.l * pv.t};
}
const partZ0 = pg => pg.pv.zb || 0;   // Underside (object: height above floor, otherwise floor)
const partName0 = pt => pt.kind === 'obj' && pt.name ? pt.name : null;
/* Wall as polyline (since 0.8): start V0 = (x along from corner ref, d from the wall), pieces with length l and
   direction a (degrees to the reference wall: 0 = along from corner a to b, 90 = across into the room), further pieces in pt.segs.
   The drawn line is one face of the wall, the thickness t lies on one side (pt.side 'L'/'R' relative to the direction of travel).
   Old walls (0.7, one rectangle) give the same position with the defaults. */
const partWallDefA = pt => pt.ref === 'b' ? 180 : 0;
const partSideL = pt => pt.side ? pt.side === 'L' : pt.ref !== 'b';
function partSegs(pt) {
  const e = PART_EST.wall, a0 = partWallDefA(pt);
  const one = (o, key, id) => ({o, key, id, l: Math.max(0.01, or3(o.l, o.lE, e.l)), a: or3(o.a, o.aE, a0), estL: mv(o.l) == null, estA: mv(o.a) == null});
  return [one(pt, '', null)].concat((pt.segs || []).map(sg => one(sg, 'S' + sg.id + '_', sg.id)));
}
const partDir = (g, inw, a) => add(mul(g.d, Math.cos(a * DEG)), mul(inw, Math.sin(a * DEG)));
const partLeft = (g, inw, a) => add(mul(g.d, -Math.sin(a * DEG)), mul(inw, Math.cos(a * DEG)));
function convexQuad(Q) {
  let sg = 0;
  for (let k = 0; k < 4; k++) { const a = Q[k], b = Q[(k + 1) % 4], c = Q[(k + 2) % 4], cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(cr) < 1e-12) continue; const s1 = Math.sign(cr); if (sg && s1 !== sg) return false; sg = s1; }
  return true;
}
function partGeomWall(r, pt) {
  const pv = partVals(pt), fr = wallFrame(r, pt.wall), g = fr.g, inw = fr.inw, t = pv.t;
  const s0 = pt.ref === 'b' ? g.L - pv.x : pv.x, segs = partSegs(pt), sd = partSideL(pt) ? 1 : -1;
  const V = [add(g.at(s0), mul(inw, pv.d))], D = [], N = [];
  segs.forEach(s => { const d = partDir(g, inw, s.a); D.push(d); N.push(mul(partLeft(g, inw, s.a), sd)); V.push(add(V[V.length - 1], mul(d, s.l))); });
  const n = segs.length;
  const W = V.map((v, k) => {   // Opposite side with mitre
    if (k === 0) return add(v, mul(N[0], t));
    if (k === n) return add(v, mul(N[n - 1], t));
    const c = dot(N[k - 1], N[k]);
    if (1 + c < 0.12) return add(v, mul(N[k - 1], t));
    return add(v, mul(add(N[k - 1], N[k]), t / (1 + c)));
  });
  const Fs = segs.map((s, k) => {
    const Q = [V[k], V[k + 1], W[k + 1], W[k]];
    return convexQuad(Q) ? Q : [V[k], V[k + 1], add(V[k + 1], mul(N[k], t)), add(V[k], mul(N[k], t))];
  });
  const F = V.concat(W.slice().reverse());
  return {pv, g, fr, s0, s1: s0, F, Fs, V, W, D, N, segs, wall: true, area: Fs.reduce((a, Q) => a + Math.abs(polyArea(Q)), 0)};
}
const partName = (r, pt) => partName0(pt) || PART_KINDS[pt.kind] + ' ' + ((r.parts || []).filter(x => x.kind === pt.kind).indexOf(pt) + 1);
const partOrder = pt => pt.kind === 'slope' ? ['l', 't', 'd', 'x', 'z0', 'z1'] : pt.kind === 'obj' ? ['l', 't', 'h', 'd', 'x', 'zb'] : pt.kind === 'wall' ? ['l'].concat((pt.segs || []).map(sg => 'S' + sg.id + '_l'), ['t', 'd', 'x']) : ['l', 't', 'd', 'x'];
// all fields of a built-in for lists (dimension list, estimated): for walls with direction per piece, and height
const partListKeys = pt => pt.kind === 'wall' ? ['l', 'a'].concat(...(pt.segs || []).map(sg => ['S' + sg.id + '_l', 'S' + sg.id + '_a']), ['t', 'd', 'x', 'h']) : partOrder(pt).concat(pt.kind === 'col' ? ['h'] : []);   // Object: h and zb are already in partOrder
// Plane of the underside of a slope (rises along the reference wall from z0 to z1)
function partPlane(pg, pt) {
  const {pv, g, s0} = pg, k = (pv.z1 - pv.z0) / pv.l;
  return {A: k * g.d[0], B: k * g.d[1], C: pv.z0 - k * (dot(g.a, g.d) + s0), part: pt.id};
}
// for roof.js: slopes as additional planes within the rectangle
function partSlopes(r) {
  return (r.parts || []).filter(pt => pt.kind === 'slope' && pt.wall < r.walls.length).map(pt => { const pg = partGeom(r, pt); return {pt, F: pg.F, pl: partPlane(pg, pt)}; });
}
// Part of a polygon inside the convex polygon F
function clipConvex(poly, F) {
  const Q = polyArea(F) < 0 ? F.slice().reverse() : F;
  let q = poly;
  Q.forEach((p, k) => { if (!q.length) return; const e = sub(Q[(k + 1) % Q.length], p); q = clipHalf(q, e[1], -e[0], e[0] * p[1] - e[1] * p[0]); });
  return okPoly(q);
}
// for roof.js: deductions from area, height ranges and volume
function partDeduct(r, pcs, top) {
  const out = {area: 0, a1: 0, a15: 0, a2: 0, vol: 0, list: []};
  (r.parts || []).forEach(pt => {
    if (pt.kind === 'slope' || !(pt.wall < r.walls.length) || (pt.kind === 'obj' && !pt.ded)) return;
    const pg = partGeom(r, pt), z0 = partZ0(pg), hh = pt.kind === 'void' ? Infinity : (pg.pv.h != null ? z0 + pg.pv.h : Infinity);
    const counts = pt.kind === 'void' || pt.kind === 'obj' || (hh > 1.5 && (pt.kind === 'wall' || pg.area > 0.1 + 1e-9));
    const s = {area: 0, a1: 0, a15: 0, a2: 0, vol: 0};
    pcs.forEach(pc => pg.Fs.forEach(Q => {
      const q = clipConvex(pc.poly, Q); if (!q) return;
      s.area += Math.abs(polyArea(q));
      [[1, 'a1'], [1.5, 'a15'], [2, 'a2']].forEach(([h, k]) => { s[k] += Math.abs(polyArea(regionAbove(q, pc.planes, top, h))); });
      if (pt.kind !== 'void') s.vol += facesVolume(envelopeFaces(q, pc.planes, Math.min(top, hh))) - (z0 > 0 ? facesVolume(envelopeFaces(q, pc.planes, Math.min(top, z0))) : 0);
    }));
    if (counts) ['area', 'a1', 'a15', 'a2'].forEach(k => { out[k] += s[k]; });
    out.vol += s.vol;
    out.list.push({pt, area: s.area, counts, vol: s.vol});
  });
  return out;
}
// Height of the ceiling above the centre of a built-in (estimate for "up to the ceiling")
function partTopZ(r, pt) {
  const rf = roomRoof(r), pg = partGeom(r, pt), c = polyCentroidA(pg.Fs[0]);
  const z = roofZ(rf, c, rf.pieces0);
  return isFinite(z) ? z : isFinite(rf.top) ? rf.top : roomH(r);
}
function partField(r, pt, b) {
  const nm = partName(r, pt), wn = wallName(r, pt.wall), ref = pt.ref || 'a', e = PART_EST[pt.kind] || {};
  const la = refLetter(r, pt.wall, 'a'), lb = refLetter(r, pt.wall, 'b');
  if (pt.kind === 'wall') {   // Polyline: piece 1 = l/a on the built-in, further pieces S<id>_l / S<id>_a
    const m = /^(?:S([^_]+)_)?(l|a)$/.exec(b);
    if (m) {
      const sgs = partSegs(pt), k = m[1] ? sgs.findIndex(q => q.id === m[1]) : 0; if (k < 0) return null;
      const o = sgs[k].o, q = m[2], st = 'Stück ' + (k + 1) + ': ';
      if (q === 'l') return {kind: 'len', label: nm + ': ' + st + 'Länge', short: st + 'Länge', get: () => o.l, set: v => { o.l = v; }, est: () => o.lE != null ? o.lE : e.l};
      return {kind: 'ang', label: nm + ': ' + st + 'Richtung zu Wand ' + wn + ' (0° = Richtung ' + la + '→' + lb + ')', short: st + 'Richtung', get: () => o.a, set: v => { o.a = v; }, est: () => o.aE != null ? o.aE : partWallDefA(pt)};
    }
    if (b === 'x' || b === 'd' || b === 't') {
      const L = {x: ['Anfang: Abstand längs ab Ecke ' + refLetter(r, pt.wall, ref), 'Anfang ab Ecke ' + refLetter(r, pt.wall, ref)], d: ['Anfang: Abstand von Wand ' + wn, 'Anfang von Wand'], t: ['Stärke', 'Stärke']}[b];
      return {kind: 'len', label: nm + ': ' + L[0], short: L[1], get: () => pt[b], set: v => { pt[b] = v; }, est: () => pt[b + 'E'] != null ? pt[b + 'E'] : e[b] != null ? e[b] : partVals(pt)[b]};
    }
  }
  const L = {x: ['Abstand längs ab Ecke ' + refLetter(r, pt.wall, ref), 'Abstand ab Ecke ' + refLetter(r, pt.wall, ref)], d: ['Abstand von Wand ' + wn, 'Abstand von Wand'],
    l: ['Länge längs Wand ' + wn, 'Länge längs'], t: ['Tiefe quer zur Wand', 'Tiefe quer'], h: ['Höhe (leer = bis Decke)', 'Höhe'],
    z0: ['Unterseite: Höhe am Ende Richtung ' + la, 'Höhe Ende ' + la], z1: ['Unterseite: Höhe am Ende Richtung ' + lb, 'Höhe Ende ' + lb], zb: [' ', ' ']}[b];
  if (!L) return null;
  if (b === 'zb' && pt.kind !== 'obj') return null;
  if ((b === 'z0' || b === 'z1') && pt.kind !== 'slope') return null;
  if (b === 'h' && (pt.kind === 'slope' || pt.kind === 'void')) return null;
  if (pt.kind === 'obj') {   // Object: length along, width across, height, height above floor
    const LO = {l: ['Länge längs Wand ' + wn, 'Länge'], t: ['Breite quer zur Wand', 'Breite'], h: ['Höhe', 'Höhe'], zb: ['Höhe über Boden (Unterkante)', 'über Boden'], x: L && L, d: L && L}[b];
    if (b === 'zb') return {kind: 'len', label: nm + ': ' + LO[0], short: LO[1], get: () => pt.zb, set: m => { pt.zb = m; }, est: () => pt.zbE != null ? pt.zbE : 0};
    if (LO && LO[0]) return {kind: 'len', label: nm + ': ' + LO[0], short: LO[1], get: () => pt[b], set: m => { pt[b] = m; }, est: () => pt[b + 'E'] != null ? pt[b + 'E'] : e[b] != null ? e[b] : partVals(pt)[b]};
  }
  return {kind: 'len', label: nm + ': ' + L[0], short: L[1], get: () => pt[b], set: m => { pt[b] = m; },
    est: () => pt[b + 'E'] != null ? pt[b + 'E'] : b === 'h' ? partTopZ(r, pt) : e[b] != null ? e[b] : b === 'x' || b === 'd' ? partVals(pt)[b] : null};
}
function partNextField(r, pt, cur) {
  const order = partOrder(pt), i = order.indexOf(cur);
  for (let k = i + 1; k < order.length; k++) { const p = 'e:' + r.id + ':' + pt.id + ':' + order[k]; if (field(p) && !field(p).get()) return p; }
  return null;
}

/* ---------- Built-ins: create, select, drag ---------- */
// Tap with the "built-in" tool: rectangle centred on the point, reference = nearest wall and nearest corner
function addPartAt(r, w, kind) {
  const pts = solveRoom(r).pts, n = pts.length; let best = null;
  pts.forEach((a, i) => { const sd = segDist(w, a, pts[(i + 1) % n]); if (!best || sd.d < best.d) best = {i, d: sd.d}; });
  kind = kind || UI.partKind || 'col';
  const e = PART_EST[kind], fr = wallFrame(r, best.i), g = fr.g, s = dot(sub(w, g.a), g.d), dd = dot(w, fr.inw) - fr.c;
  const sn = v => snapOn() ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
  const ref = s < g.L / 2 ? 'a' : 'b', x = ref === 'a' ? s - e.l / 2 : g.L - s - e.l / 2;
  const pt = {id: uid(), kind, wall: best.i, ref, x: null, d: null, l: null, t: null, h: null, xE: Math.max(0, sn(x)), dE: Math.max(0, sn(dd - e.t / 2)), lE: e.l, tE: e.t};
  if (kind === 'slope') Object.assign(pt, {z0: null, z1: null, z0E: e.z0, z1E: e.z1});
  if (kind === 'obj') Object.assign(pt, {shape: 'box', hE: e.h, zb: null, zbE: 0, ded: false, name: ''});
  r.parts = r.parts || []; r.parts.push(pt);
  UI.room = r.id; UI.partKind = kind;
  if (UI.tool !== 'select') setTool('select');
  UI.sel = {kind: 'part', id: pt.id}; UI.active = 'e:' + r.id + ':' + pt.id + ':l';
  commit(); renderAll();
  toast(partName(r, pt) + ' gesetzt (Bezug Wand ' + wallName(r, pt.wall) + ').' + (kind === 'obj' ? ' Rechts Namen und Form eintragen, dann Maße messen.' : ' Art rechts wählen, dann Größe und Abstände messen.'));
  return pt;
}
function partHit(r, p) {
  if (!(r.parts || []).length) return null;
  const w = s2w(p);
  for (let k = r.parts.length - 1; k >= 0; k--) {
    const pt = r.parts[k]; if (!(pt.wall < r.walls.length)) continue;
    const pg = partGeom(r, pt), S = pg.F.map(w2s), sel = UI.sel && UI.sel.kind === 'part' && UI.sel.id === pt.id && r.id === UI.room;
    if (sel && pg.wall) { for (let j = pg.V.length - 1; j >= 1; j--) if (dist(p, w2s(pg.V[j])) < 18) return {room: r.id, kind: 'part', id: pt.id, vtx: j}; }
    else if (sel && dist(p, w2s(pg.R[pt.ref === 'b' ? 3 : 2])) < 18) return {room: r.id, kind: 'part', id: pt.id, size: true};
    if (pointInPoly(w, pg.F) || S.some((a, j) => segDist(p, a, S[(j + 1) % S.length]).d < 9)) return {room: r.id, kind: 'part', id: pt.id};
  }
  return null;
}
function startPartDrag(h, p0) {
  const r = roomById(h.room), pt = r && (r.parts || []).find(x => x.id === h.id); if (!pt) return null;
  const pg = partGeom(r, pt);
  if (h.vtx) {   // Kink point of a wall: length and direction of the piece before it (estimates only)
    const s = pg.segs[h.vtx - 1];
    if (!s.estL && !s.estA) { toast('Länge und Richtung dieses Stücks sind gemessen (🔒). Zum Ändern einen Wert löschen.'); return null; }
    return {kind: 'dragPartVtx', room: r.id, id: pt.id, vtx: h.vtx, w0: s2w(p0), g: pg.g, inw: pg.fr.inw};
  }
  if (h.size) {
    if (mv(pt.l) != null && mv(pt.t) != null) { toast('Länge und Tiefe sind gemessen (🔒). Zum Ändern einen Wert löschen.'); return null; }
    return {kind: 'dragPartSize', room: r.id, id: pt.id, w0: s2w(p0), l0: pg.pv.l, t0: pg.pv.t, g: pg.g, inw: pg.fr.inw};
  }
  const fx = mv(pt.x) != null, fd = mv(pt.d) != null;
  if (fx && fd) { toast('Lage ist gemessen (🔒). Zum Verschieben einen Abstand löschen.'); return null; }
  if (fx || fd) toast((fx ? 'Abstand längs' : 'Abstand von der Wand') + ' ist gemessen: ' + partName(r, pt) + ' wandert nur noch ' + (fx ? 'quer zur Wand' : 'längs der Wand') + '.');
  return {kind: 'dragPart', room: r.id, id: pt.id, w0: s2w(p0), x0: pg.pv.x, d0: pg.pv.d, g: pg.g, inw: pg.fr.inw, fx, fd};
}
const normDeg = a => { a = ((a % 360) + 360) % 360; return a > 180 + 1e-9 ? a - 360 : a; };
// Direction (degrees to the reference wall) and length of a piece from A to B, with snap to 45° and 5 cm
function partSegFrom(g, inw, A, B, snap) {
  const v = sub(B, A); let a = Math.atan2(dot(v, inw), dot(v, g.d)) / DEG, l = Math.hypot(v[0], v[1]);
  if (snap) { const q = Math.round(a / 45) * 45; if (Math.abs(a - q) < 8) a = q; l = Math.round(l * 20) / 20; }
  return {a: normDeg(Math.round(a * 10) / 10), l: Math.round(l * 1000) / 1000};
}
function partDragMove(p) {
  const r = roomById(G.room), pt = r && (r.parts || []).find(x => x.id === G.id); if (!pt) return;
  const dw = sub(s2w(p), G.w0), sg = pt.ref === 'b' ? -1 : 1, sn = v => snapOn() ? Math.round(v * 20) / 20 : Math.round(v * 1000) / 1000;
  if (G.kind === 'dragPartVtx') {
    const pg = partGeom(r, pt), s = pg.segs[G.vtx - 1], A = pg.V[G.vtx - 1], q = partSegFrom(G.g, G.inw, A, s2w(p), snapOn());
    if (s.estA) s.o.aE = q.a;
    if (s.estL) s.o.lE = clamp(s.estA ? q.l : sn(dot(sub(s2w(p), A), partDir(G.g, G.inw, s.a))), 0.02, 40);
    const s2 = partSegs(pt)[G.vtx - 1];
    G.lbl = {p: s2w(p), t: 'Stück ' + G.vtx + ' ' + (s2.estL ? '≈' : '') + fmt(s2.l, 2) + ' m · ' + (s2.estA ? '≈' : '') + fmt(s2.a, 1) + '°'};
  } else if (G.kind === 'dragPartSize') {
    if (mv(pt.l) == null) pt.lE = clamp(sn(G.l0 + dot(dw, G.g.d) * sg), 0.02, 40);
    if (mv(pt.t) == null) pt.tE = clamp(sn(G.t0 + dot(dw, G.inw)), 0.02, 40);
    const pv = partVals(pt); G.lbl = {p: s2w(p), t: partName(r, pt) + ' ≈' + fmt(pv.l, 2) + ' × ' + fmt(pv.t, 2) + ' m'};
  } else {
    if (!G.fx) pt.xE = Math.max(0, sn(G.x0 + dot(dw, G.g.d) * sg));
    if (!G.fd) pt.dE = Math.max(0, sn(G.d0 + dot(dw, G.inw)));
    const pv = partVals(pt); G.lbl = {p: s2w(p), t: 'längs ≈' + fmt(pv.x, 2) + ' · von Wand ≈' + fmt(pv.d, 2) + ' m'};
  }
  draw();
}

/* ---------- Drawing a wall as a polyline ("built-in" tool, kind wall) ---------- */
function setPartKind(k) {
  UI.partKind = k;
  if (TOOLSTATE && TOOLSTATE.kind === 'pwall' && k !== 'wall') TOOLSTATE = null;
  toast(k === 'wall' ? 'Wand: Anfang und jeden Knick antippen, zum Schluss den letzten Punkt noch einmal antippen oder „Fertig“' : PART_KINDS[k] + ': in den Raum tippen, wo sie liegt');
}
// Point with snap: onto the room wall (when close), 45° to the nearest wall, lengths in 5 cm
function snapPWall(r, w, last) {
  if (!snapOn()) return w;
  const pts = solveRoom(r).pts, n = pts.length, tol = 14 / V.s;
  let best = null; pts.forEach((a, i) => { const sd = segDist(w, a, pts[(i + 1) % n]); if (!best || sd.d < best.d) best = {i, d: sd.d}; });
  const fr = wallFrame(r, best.i), g = fr.g;
  if (!last) {   // Start: on the wall or on a 5 cm grid in the wall direction
    const s = clamp(Math.round(dot(sub(w, g.a), g.d) * 20) / 20, 0, g.L), d = best.d < tol ? 0 : Math.round((dot(w, fr.inw) - fr.c) * 20) / 20;
    return add(g.at(s), mul(fr.inw, d));
  }
  const T = TOOLSTATE, f0 = T && T.fr ? T.fr : fr, q = partSegFrom(f0.g, f0.inw, last, w, true), dir = partDir(f0.g, f0.inw, q.a);
  let e = add(last, mul(dir, q.l));
  if (best.d < tol) {   // End on a room wall: ray up to the wall
    const a = pts[best.i], b = pts[(best.i + 1) % n], wd = sub(b, a), den = dir[0] * wd[1] - dir[1] * wd[0];
    if (Math.abs(den) > 1e-6) { const tt = ((a[0] - last[0]) * wd[1] - (a[1] - last[1]) * wd[0]) / den; if (tt > 0.02) { const hp = add(last, mul(dir, tt)); if (dist(hp, w) < tol * 2) e = hp; } }
  }
  return e;
}
function pwallTap(p) {
  const w = s2w(p);
  if (!TOOLSTATE || TOOLSTATE.kind !== 'pwall') {
    const r = planRooms().find(x => pointInPoly(w, solveRoom(x).pts) || solveRoom(x).pts.some((a, i, A) => segDist(w, a, A[(i + 1) % A.length]).d < 14 / V.s));
    if (!r) { toast('Den Anfang der Wand im Raum antippen'); return; }
    const pts = solveRoom(r).pts, n = pts.length; let best = null;
    pts.forEach((a, i) => { const sd = segDist(w, a, pts[(i + 1) % n]); if (!best || sd.d < best.d) best = {i, d: sd.d}; });
    UI.room = r.id;
    TOOLSTATE = {kind: 'pwall', room: r.id, fr: wallFrame(r, best.i), wall: best.i, pts: [snapPWall(r, w, null)]};
    renderActbar(); draw(); return;
  }
  const T = TOOLSTATE, r = roomById(T.room); if (!r) { TOOLSTATE = null; return; }
  const last = T.pts[T.pts.length - 1];
  if (dist(p, w2s(last)) < 22) { if (T.pts.length >= 2) finishPartWall(); else toast('Jetzt das Ende des ersten Stücks antippen'); return; }
  T.pts.push(snapPWall(r, w, last)); T.hover = null; renderActbar(); draw();
}
function finishPartWall(keepTool) {
  const T = TOOLSTATE; TOOLSTATE = null;
  const r = T && roomById(T.room);
  if (!r || T.pts.length < 2) { renderActbar(); draw(); return null; }
  const i = T.wall < r.walls.length ? T.wall : 0, fr = wallFrame(r, i), g = fr.g, V0 = T.pts[0], s = dot(sub(V0, g.a), g.d);
  const ref = s <= g.L / 2 ? 'a' : 'b', r3 = v => Math.round(v * 1000) / 1000;
  const sq = T.pts.slice(1).map((q, k) => partSegFrom(g, fr.inw, T.pts[k], q, false)).filter(q => q.l > 0.005);
  if (!sq.length) { renderActbar(); draw(); return null; }
  const a0 = sq[0].a, sc = side => { const nl = partLeft(g, fr.inw, a0), nn = side === 'L' ? nl : mul(nl, -1); return dot(nn, fr.inw) + 0.5 * dot(nn, ref === 'b' ? mul(g.d, -1) : g.d); };
  const pt = {id: uid(), kind: 'wall', wall: i, ref, x: null, d: null, l: null, t: null, h: null, a: null,
    xE: r3(Math.max(0, ref === 'a' ? s : g.L - s)), dE: r3(Math.max(0, dot(V0, fr.inw) - fr.c)), lE: sq[0].l, aE: a0, tE: PART_EST.wall.t,
    side: sc('L') >= sc('R') ? 'L' : 'R', segs: sq.slice(1).map(q => ({id: uid(), l: null, lE: q.l, a: null, aE: q.a}))};
  r.parts = r.parts || []; r.parts.push(pt);
  UI.room = r.id; UI.partKind = 'wall';
  if (!keepTool && UI.tool !== 'select') setTool('select');
  UI.sel = {kind: 'part', id: pt.id}; UI.active = 'e:' + r.id + ':' + pt.id + ':l';
  commit(); renderAll();
  toast(partName(r, pt) + ' gezeichnet (' + sq.length + ' Stück' + (sq.length > 1 ? 'e' : '') + ', Bezug Wand ' + wallName(r, i) + '). Jetzt Längen, Stärke und Abstände messen.');
  return pt;
}
function drawPWallTool(T) {
  const S = T.pts.map(w2s), hv = T.hover;
  ctx.beginPath(); poly(S, false); if (hv) ctx.lineTo(...w2s(hv)); ctx.strokeStyle = 'rgba(95,87,76,.35)'; ctx.lineWidth = Math.max(3, PART_EST.wall.t * V.s); ctx.lineJoin = 'miter'; ctx.stroke();
  ctx.beginPath(); poly(S, false); if (hv) { ctx.setLineDash([6, 4]); ctx.lineTo(...w2s(hv)); } ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
  S.forEach((q, i) => { ctx.beginPath(); ctx.arc(q[0], q[1], i === S.length - 1 ? 9 : 5, 0, 7); ctx.fillStyle = i === S.length - 1 ? 'rgba(28,111,209,.25)' : '#1c6fd1'; ctx.fill(); });
  const A = T.pts[T.pts.length - 1], B = hv || (T.pts.length > 1 ? A : null), A0 = hv ? A : T.pts[T.pts.length - 2];
  if (B && A0) { const L = dist(A0, B), q = w2s(B); if (L > 0.01) label('≈' + fmt(L, 2) + ' m', q[0] + 14, q[1] - 14, {size: 12, align: 'left', bg: '#fff'}); }
}

/* ---------- Drawing built-ins (plan) ---------- */
function partDim(A, B, txt, col, fixed) {   // Dimension line between two world points
  const a = w2s(A), b = w2s(B); if (dist(a, b) < 4) return;
  ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = col; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  [a, b].forEach(q => { ctx.beginPath(); ctx.arc(q[0], q[1], 2.5, 0, 7); ctx.fillStyle = col; ctx.fill(); });
  const m = lerp(a, b, .5);
  label(txt, m[0], m[1], {size: 10, weight: fixed ? 600 : 400, italic: !fixed, color: fixed ? col : '#8f8f94', bg: 'rgba(255,253,249,.92)', rot: readableRot(b[0] - a[0], b[1] - a[1])});
  ctx.restore();
}
function drawPartsPlan(r, selected) {
  (r.parts || []).forEach(pt => {
    if (!(pt.wall < r.walls.length)) return;
    const pg = partGeom(r, pt), pv = pg.pv, S = pg.F.map(w2s), g = pg.g, inw = pg.fr.inw;
    const isSel = selected && UI.sel && UI.sel.kind === 'part' && UI.sel.id === pt.id;
    const act = UI.active && UI.active.startsWith('e:' + r.id + ':' + pt.id + ':');
    const col = act ? '#e8590c' : isSel ? '#1c6fd1' : PART_COL[pt.kind];
    if (pg.wall) { drawPartWallPlan(r, pt, pg, isSel, act, col); return; }
    ctx.save();
    ctx.beginPath(); poly(S);
    if (pt.kind === 'wall' || pt.kind === 'col') {
      ctx.fillStyle = pv.h != null && pv.h <= 1.5 ? '#ebe7df' : '#d9d4ca'; ctx.fill();
      if (pt.kind === 'col') { ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[2][0], S[2][1]); ctx.moveTo(S[1][0], S[1][1]); ctx.lineTo(S[3][0], S[3][1]); ctx.strokeStyle = 'rgba(95,87,76,.55)'; ctx.lineWidth = 1; ctx.stroke(); }
      ctx.beginPath(); poly(S); ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.5 : 1.6; ctx.stroke();
    } else if (pt.kind === 'obj') {   // Object: outline, height and underside as text
      ctx.fillStyle = pg.pv.zb > 0.005 ? 'rgba(11,114,133,.05)' : 'rgba(11,114,133,.12)'; ctx.fill();
      if (pg.pv.zb > 0.005) ctx.setLineDash([8, 4]);   // floating: dashed (as above the cutting plane)
      ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.5 : 1.6; ctx.stroke(); ctx.setLineDash([]);
    } else if (pt.kind === 'void') {
      ctx.fillStyle = 'rgba(194,37,92,.06)'; ctx.fill();
      ctx.setLineDash([7, 4]); ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.5 : 1.5; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[2][0], S[2][1]); ctx.moveTo(S[1][0], S[1][1]); ctx.lineTo(S[3][0], S[3][1]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    } else {   // Slope: arrow rises from z0 to z1
      ctx.fillStyle = 'rgba(43,138,62,.08)'; ctx.fill();
      ctx.setLineDash([10, 3, 2, 3]); ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.5 : 1.5; ctx.stroke(); ctx.setLineDash([]);
      const lo = pv.z0 <= pv.z1, a = w2s(lerp(pg.R[lo ? 0 : 1], pg.R[lo ? 3 : 2], .5)), b = w2s(lerp(pg.R[lo ? 1 : 0], pg.R[lo ? 2 : 3], .5));
      const u = norm(sub(b, a)), A2 = add(a, mul(u, 6)), B2 = sub(b, mul(u, 6));
      ctx.beginPath(); ctx.moveTo(A2[0], A2[1]); ctx.lineTo(B2[0], B2[1]); ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.stroke();
      const nn = [-u[1], u[0]]; ctx.beginPath(); ctx.moveTo(B2[0], B2[1]); ctx.lineTo(B2[0] - u[0] * 9 + nn[0] * 5, B2[1] - u[1] * 9 + nn[1] * 5); ctx.lineTo(B2[0] - u[0] * 9 - nn[0] * 5, B2[1] - u[1] * 9 - nn[1] * 5); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      if (dist(a, b) > 50) {
        const lk = m => m && m.src === 'lock' ? '🔒' : '';
        const za = lo ? pt.z0 : pt.z1, zb = lo ? pt.z1 : pt.z0, va = lo ? pv.z0 : pv.z1, vb = lo ? pv.z1 : pv.z0;
        label((mv(za) != null ? lk(za) : '≈') + fmt(va, 2), a[0] + u[0] * 2, a[1] + u[1] * 2 + 12, {size: 10, weight: 600, color: mv(za) != null ? '#1c6fd1' : '#8f8f94', bg: 'rgba(255,253,249,.9)'});
        label((mv(zb) != null ? lk(zb) : '≈') + fmt(vb, 2), b[0] - u[0] * 2, b[1] - u[1] * 2 + 12, {size: 10, weight: 600, color: mv(zb) != null ? '#1c6fd1' : '#8f8f94', bg: 'rgba(255,253,249,.9)'});
      }
    }
    // Name
    const c = w2s(polyCentroidA(pg.F)), wpx = pv.l * V.s, tpx = pv.t * V.s;
    const big = Math.min(wpx, tpx) > 22 && Math.max(wpx, tpx) > 60, q0 = sv2(inw), cl = big ? c : [c[0] + q0[0] * (tpx / 2 + 12), c[1] + q0[1] * (tpx / 2 + 12)];
    if (big || isSel || V.s > 60) label(partName(r, pt), cl[0], cl[1] - (pt.kind === 'slope' || pt.kind === 'obj' ? 7 : 0), {size: 10, weight: 700, color: col, bg: 'rgba(255,253,249,.85)'});
    if (pt.kind === 'obj' && (big || isSel || V.s > 60)) {   // Height and underside
      const hs = (pv.est.h ? '≈' : '') + fmt(pv.h != null ? pv.h : 0, 2), zs = pv.zb > 0.005 || !pv.est.zb ? ' · UK ' + (pv.est.zb ? '≈' : '') + fmt(pv.zb, 2) : '';
      label('h ' + hs + zs, cl[0], cl[1] + 8, {size: 9, weight: 500, italic: pv.est.h, color: pv.est.h ? '#8f8f94' : '#1c6fd1', bg: 'rgba(255,253,249,.85)'});
    }
    // Dimensions: fixed always, estimated when the built-in is selected
    const show = k => isSel || act || (mv(pt[k]) != null);
    const txt = k => mv(pt[k]) != null ? (pt[k] && pt[k].src === 'lock' ? '🔒' : '') + fmtM(mv(pt[k])) : '≈' + fmt(pv[k], 2);
    const dc = mv(pt.x) != null || mv(pt.d) != null ? '#1c6fd1' : '#1c6fd1';
    const sm = (pg.s0 + pg.s1) / 2;
    if (show('d') && pv.d > 0.005) partDim(g.at(sm), add(g.at(sm), mul(inw, pv.d)), txt('d'), dc, mv(pt.d) != null);
    if (show('x')) { const sc = pt.ref === 'b' ? g.L : 0, se = pt.ref === 'b' ? pg.s1 : pg.s0, off = pv.d + pv.t / 2; if (Math.abs(se - sc) > 0.005) partDim(add(g.at(sc), mul(inw, off)), add(g.at(se), mul(inw, off)), txt('x'), dc, mv(pt.x) != null); }
    if (show('l') && wpx > 26) { const A = pg.R[3], B = pg.R[2], q = mul(inw, 14 / V.s); partDim(add(A, q), add(B, q), txt('l'), dc, mv(pt.l) != null); }
    if (show('t') && tpx > 26) { const sgn = pt.ref === 'b' ? -1 : 1, q = mul(g.d, sgn * 14 / V.s), A = pt.ref === 'b' ? pg.R[0] : pg.R[1], B = pt.ref === 'b' ? pg.R[3] : pg.R[2]; partDim(add(A, q), add(B, q), txt('t'), dc, mv(pt.t) != null); }
    if (isSel && (mv(pt.l) == null || mv(pt.t) == null)) { const hp = w2s(pg.R[pt.ref === 'b' ? 3 : 2]); ctx.beginPath(); ctx.arc(hp[0], hp[1], 8, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = SEL_COL; ctx.lineWidth = 2.5; ctx.stroke(); }
    ctx.restore();
  });
}

// Wall as polyline: area, dimensions per piece, start (x, d), thickness at the end, kink points for dragging
function drawPartWallPlan(r, pt, pg, isSel, act, col) {
  const pv = pg.pv, g = pg.g, inw = pg.fr.inw, S = pg.F.map(w2s), Vs = pg.V.map(w2s), n = pg.segs.length;
  ctx.save();
  ctx.beginPath(); poly(S); ctx.fillStyle = pv.h != null && pv.h <= 1.5 ? '#ebe7df' : '#d9d4ca'; ctx.fill();
  ctx.save(); ctx.clip(); ctx.beginPath(); const bb = S.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [1e9, 1e9, -1e9, -1e9]);
  for (let k = bb[0] - (bb[3] - bb[1]); k < bb[2]; k += 7) { ctx.moveTo(k, bb[3]); ctx.lineTo(k + (bb[3] - bb[1]), bb[1]); } ctx.strokeStyle = 'rgba(95,87,76,.28)'; ctx.lineWidth = 0.8; ctx.stroke(); ctx.restore();
  ctx.beginPath(); poly(S); ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.5 : 1.6; ctx.lineJoin = 'miter'; ctx.stroke();
  // Name next to the longest piece
  let kL = 0; pg.segs.forEach((s, k) => { if (s.l > pg.segs[kL].l) kL = k; });
  const mL = lerp(pg.V[kL], pg.V[kL + 1], .5), tpx = pv.t * V.s, segPx = pg.segs[kL].l * V.s;
  if (isSel || V.s > 60 || segPx > 90) { const inside = tpx > 14 && segPx > 70, q = w2s(add(mL, mul(pg.N[kL], inside ? pv.t / 2 : -(14 / V.s)))); label(partName(r, pt), q[0], q[1], {size: 10, weight: 700, color: col, bg: inside ? 'rgba(235,231,223,.92)' : 'rgba(255,253,249,.85)', rot: readableRot(...sub(Vs[kL + 1], Vs[kL]))}); }
  const lk = m => m && m.src === 'lock' ? '🔒' : '';
  const show = m => isSel || act || mv(m) != null;
  const txt = (m, v) => mv(m) != null ? lk(m) + fmtM(mv(m)) : '≈' + fmt(v, 2);
  const dc = '#1c6fd1';
  // Start: distance from the wall and along from the corner
  const V0 = pg.V[0], sc = pt.ref === 'b' ? g.L : 0;
  if (show(pt.d) && pv.d > 0.005) partDim(g.at(pg.s0), V0, txt(pt.d, pv.d), dc, mv(pt.d) != null);
  if (show(pt.x) && Math.abs(pg.s0 - sc) > 0.005) {   // Dimension line next to the line, not inside the wall thickness
    const o = (dot(pg.N[0], inw) > 0.3 ? -1 : 1) * 12 / V.s, dd = pv.d + o < 0 ? pv.d + 12 / V.s : pv.d + o;
    partDim(add(g.at(sc), mul(inw, dd)), add(g.at(pg.s0), mul(inw, dd)), txt(pt.x, pv.x), dc, mv(pt.x) != null);
  }
  // Lengths of the pieces (on the thickness side, outside) and direction
  pg.segs.forEach((s, k) => {
    if (show(s.o.l) && s.l * V.s > 26) { const off = pv.t + 14 / V.s; partDim(add(pg.V[k], mul(pg.N[k], off)), add(pg.V[k + 1], mul(pg.N[k], off)), txt(s.o.l, s.l), dc, mv(s.o.l) != null); }
    if ((isSel || act || mv(s.o.a) != null) && s.l * V.s > 40) {
      const q = w2s(add(pg.V[k], add(mul(pg.D[k], Math.min(s.l * 0.3, 40 / V.s)), mul(pg.N[k], -(12 / V.s)))));
      label((mv(s.o.a) != null ? lk(s.o.a) : '≈') + fmt(s.a, 1) + '°', q[0], q[1], {size: 9, weight: mv(s.o.a) != null ? 600 : 400, italic: mv(s.o.a) == null, color: mv(s.o.a) != null ? dc : '#8f8f94', bg: 'rgba(255,253,249,.85)'});
    }
  });
  // Thickness at the end
  if (show(pt.t) && tpx > 12) { const D = pg.D[n - 1], A = add(pg.V[n], mul(D, 14 / V.s)); partDim(A, add(A, mul(pg.N[n - 1], pv.t)), txt(pt.t, pv.t), dc, mv(pt.t) != null); }
  // Mark the start and kink points for dragging
  if (isSel || act) {
    ctx.beginPath(); ctx.arc(Vs[0][0], Vs[0][1], 4, 0, 7); ctx.fillStyle = col; ctx.fill();
    for (let k = 1; k <= n; k++) { const q = Vs[k], s = pg.segs[k - 1]; ctx.beginPath(); ctx.arc(q[0], q[1], 8, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = !s.estL && !s.estA ? '#adb5bd' : SEL_COL; ctx.lineWidth = 2.5; ctx.stroke(); }
  }
  ctx.restore();
}

/* ---------- Built-ins: side panel ---------- */
function partCard(r, pt, sec) {
  const p = 'e:' + r.id + ':' + pt.id + ':', ref = pt.ref || 'a';
  let h = '<div class="card sel"><h3>' + esc(partName(r, pt)) + '<button class="btn" data-act="' + (sec ? 'sdesel' : 'desel') + '">✕</button></h3>';
  h += '<div class="row"><div class="seg wrap">' + Object.keys(PART_KINDS).map(k => '<button data-act="pkind:' + pt.id + ':' + k + '" class="' + (pt.kind === k ? 'on' : '') + '">' + PART_KINDS[k] + '</button>').join('') + '</div></div>';
  if (pt.kind === 'obj') {   // Object: name and shape
    h += '<div class="row"><label>Name</label><input class="txt" data-in="partName" data-id="' + pt.id + '" value="' + esc(pt.name || '') + '" placeholder="z. B. Kamin, Schrank" style="width:160px"></div>';
    h += '<div class="row"><label>Form</label><div class="seg">' + Object.keys(PART_SHAPES).map(k => '<button data-act="pshape:' + pt.id + ':' + k + '" class="' + ((pt.shape || 'box') === k ? 'on' : '') + '">' + PART_SHAPES[k] + '</button>').join('') + '</div></div>';
  }
  h += '<div class="row"><label>Bezugswand</label><select class="txt" style="width:120px" data-in="partWall" data-id="' + pt.id + '">' + r.walls.map((w, i) => '<option value="' + i + '"' + (i === pt.wall ? ' selected' : '') + '>' + wallName(r, i) + '</option>').join('') + '</select></div>';
  h += '<div class="row"><label>Abstand längs ab</label><div class="seg">' + ['a', 'b'].map(k => '<button data-act="pref:' + pt.id + ':' + k + '" class="' + (ref === k ? 'on' : '') + '">Ecke ' + refLetter(r, pt.wall, k) + '</button>').join('') + '</div></div>';
  if (pt.kind === 'wall') {   // Polyline
    const sgs = partSegs(pt);
    sgs.forEach((sg, k) => {
      h += '<div class="row" style="margin-top:6px"><label><b>Stück ' + (k + 1) + '</b>' + (k === 0 ? ' (ab Anfang)' : '') + '</label>' + (k > 0 ? '<button class="btn sm" data-act="pdelseg:' + pt.id + ':' + sg.id + '">✕ Stück weg</button>' : '') + '</div>';
      h += fld(p + sg.key + 'l') + fld(p + sg.key + 'a');
    });
    h += '<div class="btns"><button class="btn sm" data-act="paddseg:' + pt.id + '">+ Knick (weiteres Stück)</button></div>';
    h += fld(p + 't') + '<div class="row"><label>Stärke liegt</label><button class="btn sm" data-act="pside:' + pt.id + '">auf der anderen Seite</button></div>';
    h += fld(p + 'd') + fld(p + 'x') + fld(p + 'h');
  } else if (pt.kind === 'obj') {
    h += fld(p + 'l') + fld(p + 't') + fld(p + 'h') + fld(p + 'zb') + fld(p + 'd') + fld(p + 'x');
    h += '<div class="row"><label>Von der Fläche</label><div class="seg"><button data-act="pded:' + pt.id + ':0" class="' + (pt.ded ? '' : 'on') + '">nicht abziehen</button><button data-act="pded:' + pt.id + ':1" class="' + (pt.ded ? 'on' : '') + '">abziehen</button></div></div>';
  } else h += fld(p + 'l') + fld(p + 't') + fld(p + 'd') + fld(p + 'x');
  if (pt.kind === 'col') h += fld(p + 'h');
  if (pt.kind === 'slope') h += fld(p + 'z0') + fld(p + 'z1');
  h += '<div class="note">' + PART_NOTE[pt.kind] + (pt.kind === 'wall' ? ' Die gezeichnete Linie ist eine Wandseite; Anfang (blauer Punkt) mit Abstand von der Wand und längs ab Ecke, dann jedes Stück mit Länge und Richtung (0° = parallel zur Bezugswand, 90° = quer in den Raum). Gewählt ziehen verschiebt, die Kreise an den Knicken ändern Länge und Richtung (nur Schätzwerte).'
    : ' Abstände bis zur nahen Kante. Gewählt ziehen verschiebt, der Kreis an der Ecke ändert die Größe (nur Schätzwerte).') + '</div>';
  h += '<div class="btns"><button class="btn dng" data-act="delPart:' + pt.id + '">Löschen</button></div></div>';
  return h;
}
function partListHtml(r) {
  const ps = r.parts || [];
  let h = '<div class="card">' + foldHead('parts', 'Einbauten (Wände, Stützen, Schrägen, Öffnungen im Boden)', ps.length, '<button class="btn sm" data-tool="part">+ Einbau</button>');
  if (UI.unfold.parts) h += ps.length ? '<div class="list">' + ps.map(pt => { const pv = partVals(pt); return '<div class="it pick" data-pick="part:' + pt.id + '"><span class="k">' + esc(partName(r, pt)) + ' · Wand ' + wallName(r, pt.wall) + '</span><span>' + (pv.est.l || pv.est.t ? '≈' : '') + fmt(pv.l, 2) + ' × ' + fmt(pv.t, 2) + '</span></div>'; }).join('') + '</div>'
    : '<div class="note">Werkzeug „Einbau“ wählen und in den Raum tippen: Innenwand, Stütze, Schräge (z. B. unter der Treppe) oder Bodenöffnung (Treppenauge, Luftraum).</div>';
  return h + '</div>';
}
// Actions from the side panel; true = done
function partAct(k, x, y, r) {
  if (!r) return false;
  const pt = (r.parts || []).find(q => q.id === x);
  if (k === 'paddseg' && pt) {   // further piece at the end, continuing at a right angle (direction estimated)
    const sgs = partSegs(pt), last = sgs[sgs.length - 1];
    pt.segs = pt.segs || []; const sg = {id: uid(), l: null, lE: PART_EST.wall.l, a: null, aE: normDeg(last.a + (partSideL(pt) ? -90 : 90))};
    pt.segs.push(sg); UI.active = 'e:' + r.id + ':' + pt.id + ':S' + sg.id + '_l';
    commit(); renderAll(); toast('Stück ' + (sgs.length + 1) + ' angehängt: Länge messen, Richtung bei Bedarf eintippen'); return true;
  }
  if (k === 'pdelseg' && pt) {
    pt.segs = (pt.segs || []).filter(q => q.id !== y);
    if (UI.active && UI.active.startsWith('e:' + r.id + ':' + pt.id + ':S' + y + '_')) UI.active = null;
    commit(); renderAll(); return true;
  }
  if (k === 'pshape' && pt) { pt.shape = y; commit(); renderAll(); return true; }
  if (k === 'pded' && pt) { pt.ded = y === '1'; commit(); renderAll(); toast(pt.ded ? partName(r, pt) + ' wird von Fläche, Wohnfläche und Volumen abgezogen' : partName(r, pt) + ' zählt nicht als Abzug'); return true; }
  if (k === 'pside' && pt) { pt.side = partSideL(pt) ? 'R' : 'L'; commit(); renderAll(); return true; }
  if (k === 'pkind' && pt) {
    if (pt.kind === 'wall' && y !== 'wall' && (pt.segs || []).length) toast('Nur das erste Stück bleibt als Rechteck');
    const old = PART_EST[pt.kind], ne = PART_EST[y];
    ['l', 't'].forEach(q => { if (mv(pt[q]) == null && (pt[q + 'E'] == null || Math.abs(pt[q + 'E'] - old[q]) < 1e-9)) pt[q + 'E'] = ne[q]; });
    if (y === 'slope') { if (pt.z0E == null) pt.z0E = ne.z0; if (pt.z1E == null) pt.z1E = ne.z1; }
    if (y === 'obj') { if (!pt.shape) pt.shape = 'box'; if (mv(pt.h) == null && pt.hE == null) pt.hE = ne.h; if (pt.zbE == null) pt.zbE = 0; if (pt.ded == null) pt.ded = false; }
    pt.kind = y; UI.partKind = y; commit(); renderAll(); return true;
  }
  if (k === 'pref' && pt && pt.kind === 'wall') {
    if ((pt.ref || 'a') !== y) partWallReref(r, pt, pt.wall, y);
    commit(); renderAll(); return true;
  }
  if (k === 'pref' && pt) {
    if ((pt.ref || 'a') !== y) {
      const pg = partGeom(r, pt), nx = y === 'a' ? pg.s0 : pg.g.L - pg.s1;
      if (mv(pt.x) != null) { pt.x = M(Math.round(nx * 1000) / 1000, pt.x.src); toast('Abstand auf Ecke ' + refLetter(r, pt.wall, y) + ' umgerechnet'); }
      pt.xE = Math.round(nx * 1000) / 1000; pt.ref = y;
    }
    commit(); renderAll(); return true;
  }
  if (k === 'delPart') {
    r.parts = (r.parts || []).filter(q => q.id !== x);
    if (UI.active && UI.active.startsWith('e:' + r.id + ':' + x + ':')) UI.active = null;
    if (UI.sel && UI.sel.kind === 'part') UI.sel = null; if (UI.ssel && UI.ssel.kind === 'part') UI.ssel = null;
    commit(); renderAll(); return true;
  }
  if (k === 'routside') { r.outside = y === '1'; if (r.outside && !r.outF) r.outF = 0.25; commit(); renderAll(); return true; }
  if (k === 'routf') { r.outF = +y; commit(); renderAll(); return true; }
  return false;
}
// Refer a wall (polyline) to another reference wall or corner: position stays, start = the end closer to the corner
function partWallReref(r, pt, wi, ref) {
  const pg = partGeom(r, pt), fr = wallFrame(r, wi), g = fr.g, c = ref === 'b' ? g.L : 0;
  let P = pg.V.slice();
  const sOf = q => dot(sub(q, g.a), g.d), rev = Math.abs(sOf(P[P.length - 1]) - c) + 1e-6 < Math.abs(sOf(P[0]) - c);
  const sideL = partSideL(pt), olds = partSegs(pt);
  if (rev) P = P.reverse();
  const r3 = v => Math.round(v * 1000) / 1000, sq = P.slice(1).map((q, k) => partSegFrom(g, fr.inw, P[k], q, false));
  // Measured lengths move with their piece, directions become estimates (new reference wall)
  const ls = olds.map(s => s.o.l); if (rev) ls.reverse();
  const keepA = wi === pt.wall && !rev;
  const as = olds.map(s => s.o.a);
  const sameStart = !rev && wi === pt.wall;
  pt.wall = wi; pt.ref = ref; pt.side = rev ? (sideL ? 'R' : 'L') : (sideL ? 'L' : 'R');
  const s0 = sOf(P[0]), nx = r3(Math.max(0, ref === 'a' ? s0 : g.L - s0)), nd = r3(Math.max(0, dot(P[0], fr.inw) - fr.c));
  if (sameStart && mv(pt.x) != null) pt.x = M(nx, pt.x.src); else if (mv(pt.x) != null || (!sameStart && mv(pt.d) != null)) { pt.x = null; pt.d = null; toast('Anfang hat sich geändert: Abstände bitte neu messen.'); }
  pt.xE = nx; pt.dE = nd;
  const segs = sq.map((q, k) => ({id: k === 0 ? null : (pt.segs && !rev && pt.segs[k - 1] ? pt.segs[k - 1].id : uid()), l: ls[k] || null, lE: q.l, a: keepA ? as[k] || null : null, aE: q.a}));
  pt.l = segs[0].l; pt.lE = segs[0].lE; pt.a = segs[0].a; pt.aE = segs[0].aE;
  pt.segs = segs.slice(1);
}
function partWallChange(r, id, v) {
  const pt = (r.parts || []).find(q => q.id === id); if (!pt) return;
  if (pt.kind === 'wall') { partWallReref(r, pt, v, pt.ref || 'a'); commit(); renderAll(); return; }
  const c = polyCentroidA(partGeom(r, pt).F), pv = partVals(pt);
  pt.wall = v; const fr = wallFrame(r, v), g = fr.g, s = dot(sub(c, g.a), g.d), dd = dot(c, fr.inw) - fr.c;
  const xa = s - pv.l / 2; pt.xE = Math.round(Math.max(0, pt.ref === 'b' ? g.L - xa - pv.l : xa) * 1000) / 1000; pt.dE = Math.round(Math.max(0, dd - pv.t / 2) * 1000) / 1000;
  if (mv(pt.x) != null || mv(pt.d) != null) { pt.x = null; pt.d = null; toast('Neue Bezugswand: Abstände bitte neu messen.'); }
  commit(); renderAll();
}

/* ---------- Built-ins and roof windows in the section ---------- */
function drawPartsSection(r, pr, D) {
  const {ln, W} = pr, {X, Z, tlab} = D;
  const hitT = F => sectionHitT(ln, W, F);
  (r.parts || []).forEach(pt => {
    if (pt.kind === 'slope' || !(pt.wall < r.walls.length)) return;
    const pg = partGeom(r, pt), ivs = mergeIv(pg.Fs.map(hitT).filter(Boolean));
    ivs.forEach(iv => drawOne(pt, pg, iv));
  });
  function drawOne(pt, pg, iv) {
    const [ta, tb] = iv, own = {kind: 'part', id: pt.id}, sel = UI.ssel && UI.ssel.kind === 'part' && UI.ssel.id === pt.id, col = sel ? SEL_COL : PART_COL[pt.kind];
    ctx.save();
    if (pt.kind === 'void') {
      ctx.fillStyle = '#fffdf9'; ctx.fillRect(X(ta), Z(0) - 1, (tb - ta) * D.s, 0.22 * D.s + 2);
      ctx.setLineDash([6, 4]); ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.strokeRect(X(ta), Z(0), (tb - ta) * D.s, 0.22 * D.s); ctx.setLineDash([]);
      label(partName(r, pt), X((ta + tb) / 2), Z(0) + 0.11 * D.s, {size: 10, weight: 700, color: col, bg: 'rgba(255,253,249,.9)'});
      secHits.push({own, poly: [[X(ta), Z(0)], [X(tb), Z(0)], [X(tb), Z(0) + 0.22 * D.s], [X(ta), Z(0) + 0.22 * D.s]], score: 2});
    } else {
      const zb = partZ0(pg), zt = pt.kind === 'obj' && pg.pv.h != null ? zb + pg.pv.h : Math.min(pg.pv.h != null ? zb + pg.pv.h : Infinity, segsEval(pr.prof, (ta + tb) / 2)), z1 = isFinite(zt) ? zt : pr.maxZ;   // Object: as measured, even if it sticks into the slope
      const P4 = [[X(ta), Z(zb)], [X(tb), Z(zb)], [X(tb), Z(z1)], [X(ta), Z(z1)]], obj = pt.kind === 'obj';
      ctx.beginPath(); poly(P4); ctx.fillStyle = obj ? 'rgba(11,114,133,.16)' : '#d9d4ca'; ctx.fill(); ctx.save(); ctx.clip();
      ctx.beginPath(); for (let k = -400; k < 400; k += 8) { ctx.moveTo(X(ta) + k, Z(zb)); ctx.lineTo(X(ta) + k + 400, Z(zb) - 400); } ctx.strokeStyle = obj ? 'rgba(11,114,133,.3)' : 'rgba(95,87,76,.35)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      ctx.beginPath(); poly(P4); ctx.strokeStyle = col; ctx.lineWidth = sel ? 2.5 : 1.5; ctx.stroke();
      if ((tb - ta) * D.s > 30) label(partName(r, pt), X((ta + tb) / 2), Z((zb + z1) / 2), {size: 10, weight: 700, color: col, bg: 'rgba(255,253,249,.9)'});
      if (pg.pv.h != null) tlab((pg.pv.est.h ? '≈' : '') + fmtM(pg.pv.h), X(tb) + 6, Z(z1) + 10, 'e:' + r.id + ':' + pt.id + ':h', own, pg.pv.est.h, 'left', '#1c6fd1', 11);
      if (obj && zb > 0.005) tlab('UK ' + (pg.pv.est.zb ? '≈' : '') + fmtM(zb), X(tb) + 6, Z(zb) - 2, 'e:' + r.id + ':' + pt.id + ':zb', own, pg.pv.est.zb, 'left', '#1c6fd1', 11);
      secHits.push({own, poly: P4, score: 3});
    }
    ctx.restore();
  }
  // Slopes: label of the underside (the line itself belongs to the profile)
  pr.prof.forEach(sg => {
    if (!sg.pl || !sg.pl.part || (sg.t1 - sg.t0) * D.s < 30) return;
    const pt = (r.parts || []).find(q => q.id === sg.pl.part); if (!pt) return;
    const own = {kind: 'part', id: pt.id}, m = [(sg.t0 + sg.t1) / 2, (sg.z0 + sg.z1) / 2];
    label(partName(r, pt), X(m[0]), Z(m[1]) + 14, {size: 10, weight: 700, color: PART_COL.slope, bg: 'rgba(255,253,249,.9)'});
    secHits.push({own, a: [X(sg.t0), Z(sg.z0)], b: [X(sg.t1), Z(sg.z1)]});
  });
  // Roof windows: in the roof plane, where the section hits them (sits in the roof thickness)
  roofWinSection(r, pr).forEach(({o, quads, segs}) => {
    const own = {kind: 'opening', id: o.id}, sel = UI.ssel && UI.ssel.kind === 'opening' && UI.ssel.id === o.id;
    ctx.save();
    quads.forEach(qw => {
      const q = qw.map(v => [X(v[0]), Z(v[1])]);
      ctx.beginPath(); poly(q); ctx.fillStyle = sel ? 'rgba(232,89,12,.25)' : 'rgba(77,171,247,.45)'; ctx.fill(); ctx.strokeStyle = sel ? SEL_COL : '#1c7ed6'; ctx.lineWidth = sel ? 2.4 : 1.4; ctx.stroke();
      const m0 = lerp(q[0], q[3], .5), m1 = lerp(q[1], q[2], .5); ctx.beginPath(); ctx.moveTo(m0[0], m0[1]); ctx.lineTo(m1[0], m1[1]); ctx.lineWidth = 1; ctx.stroke();   // Glass plane
      secHits.push({own, a: q[0], b: q[1]}); secHits.push({own, poly: q, score: 2});
    });
    ctx.restore();
    const rg = roofWinGeom(r, o), A = [X(segs[0].t0), Z(segs[0].z0)];
    tlab(openingName(r, o) + ' UK ' + (mv(o.sill) == null ? '≈' : '') + fmtM(rg.z0), A[0], A[1] + 22, 'o:' + r.id + ':' + o.id + ':sill', own, mv(o.sill) == null, 'center', '#1c7ed6', 11);
  });
}
// Merge segments [t0, t1] that touch each other
function mergeIv(ivs) {
  const out = [];
  ivs.slice().sort((a, b) => a[0] - b[0]).forEach(iv => { const l = out[out.length - 1]; if (l && iv[0] <= l[1] + 1e-6) l[1] = Math.max(l[1], iv[1]); else out.push(iv.slice()); });
  return out;
}
// Roof windows in the section: quadrilaterals [t, z] through the roof thickness
function roofWinSection(r, pr) {
  const out = [];
  r.openings.forEach(o => {
    if (o.type !== 'roofwin') return;
    const rg = roofWinGeom(r, o), iv = sectionHitT(pr.ln, pr.W, rg.Q); if (!iv) return;
    const segs = clipSegs(pr.prof0, iv[0], iv[1]).filter(sg => sg.pl && sg.pl.wall === o.wall && !sg.pl.dormer && !sg.pl.part && !sg.pl.beam); if (!segs.length) return;   // only in the roof plane of its wall
    const th = Math.max(roofTh(r, o.wall), 0.04);
    out.push({o, segs, quads: segs.map(sg => { const a = [sg.t0, sg.z0], b = [sg.t1, sg.z1], d = norm(sub(b, a)), n = [-d[1], d[0]]; return [a, b, add(b, mul(n, th)), add(a, mul(n, th))]; })});
  });
  return out;
}
// Segment t0..t1 of the section inside the convex polygon F (or null)
function sectionHitT(ln, W, F) {
  const Q = polyArea(F) < 0 ? F.slice().reverse() : F; let t0 = 0, t1 = W;
  for (let k = 0; k < Q.length; k++) {
    const a = Q[k], b = Q[(k + 1) % Q.length], e = sub(b, a), nIn = [-e[1], e[0]];   // inside left
    const f0 = dot(sub(ln.S, a), nIn), fu = dot(ln.u, nIn);
    if (Math.abs(fu) < 1e-12) { if (f0 < 0) return null; continue; }
    const t = -f0 / fu; if (fu > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t1 - t0 > 1e-4 ? [t0, t1] : null;
}

/* ---------- Roof windows ---------- */
function roofWinGeom(r, o) {
  const sp = openingSpan(r, o), fr = wallFrame(r, o.wall), rv = roofVals(r, o.wall);
  const segs = rv ? rv.segs : profileSegs(EST.hk, EST.slope, [], 0.5), e = EST.roofwin;
  const h = or3(o.h, null, e[1]);
  let zb = Math.max(or3(o.sill, o.sillE, e[2]), segs[0].z0), k = segs.findIndex(sg => sg.t > 1e-6 && (!isFinite(sg.d1) || segZ(sg, sg.d1) >= zb - 1e-9));
  if (k < 0) { k = segs.length - 1; zb = segZ(segs[k], segs[k].d0); }
  const sg0 = segs[k], db = sg0.t > 1e-6 ? Math.max(sg0.d0, sg0.d0 + (zb - sg0.z0) / sg0.t) : sg0.d0;
  let rem = h, d = db, j = k;
  while (j < segs.length) {
    const s = segs[j], c = Math.sqrt(1 + s.t * s.t), avail = isFinite(s.d1) ? (s.d1 - d) * c : Infinity;
    if (rem <= avail + 1e-9) { d += rem / c; break; }
    rem -= avail; d = s.d1; j++;
  }
  const dt = d, zt = profZ(segs, dt), z0 = profZ(segs, db), g = sp.g, inw = fr.inw;
  const at = (s, dd) => add(g.at(s), mul(inw, dd));
  const Q = [at(sp.s0, db), at(sp.s1, db), at(sp.s1, dt), at(sp.s0, dt)];
  return {sp, d0: db, d1: dt, z0, z1: zt, Q, Q3: [[...Q[0], z0], [...Q[1], z0], [...Q[2], zt], [...Q[3], zt]], roofKnown: !!rv, a: Math.atan(sg0.t) / DEG};
}
function drawRoofWinPlan(r, o, sp, isSel, act) {
  const rg = roofWinGeom(r, o), S = rg.Q.map(w2s), col = act ? '#e8590c' : isSel ? '#1c6fd1' : '#1c7ed6';
  ctx.save();
  ctx.beginPath(); poly(S); ctx.fillStyle = 'rgba(77,171,247,.14)'; ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = isSel || act ? 2.6 : 1.6; ctx.setLineDash([6, 3]); ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[2][0], S[2][1]); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
  const c = lerp(lerp(S[0], S[1], .5), lerp(S[2], S[3], .5), .5), w = mv(o.w), lk = m => m && m.src === 'lock' ? '🔒' : '';
  label(openingName(r, o), c[0], c[1] - 8, {size: 10, weight: 700, color: '#fff', bg: col});
  if (V.s > 35 || w != null) label((w != null ? lk(o.w) + fmtM(w) : '≈' + fmt(sp.w, 2)) + ' · UK ' + (mv(o.sill) != null ? lk(o.sill) + fmtM(rg.z0) : '≈' + fmt(rg.z0, 2)), c[0], c[1] + 10, {size: 10, weight: w != null ? 600 : 400, italic: w == null, color: w != null ? '#1c6fd1' : '#8f8f94', bg: 'rgba(255,253,249,.88)'});
  if (!rg.roofKnown) label('Wand ' + wallName(r, o.wall) + ' hat keine Schräge', c[0], c[1] + 26, {size: 10, color: '#d6336c', bg: 'rgba(255,253,249,.9)'});
  if (sp.locked && mv(o.pos.d) != null) dimAlongWall(sp.g, o.pos.ref === 'a' ? 0 : sp.g.L, o.pos.ref === 'a' ? sp.s0 : sp.s1, wallT(r, o.wall) + 14 / V.s, lk(o.pos.d) + fmtM(mv(o.pos.d)), '#1c6fd1');
  ctx.restore();
}
function roofWinHit(r, o, p) {
  const Q = roofWinGeom(r, o).Q, S = Q.map(w2s);
  return pointInPoly(s2w(p), Q) || S.some((a, j) => segDist(p, a, S[(j + 1) % 4]).d < 9);
}

/* ---------- 3D: built-ins and roof windows ---------- */
function drawParts3D(r, line3) {
  (r.parts || []).forEach(pt => {
    if (!(pt.wall < r.walls.length)) return;
    const pg = partGeom(r, pt), F = pg.F;
    own3(r, {kind: 'part', id: pt.id}, 1);   // tappable in 3D (edit_3d.js)
    if (pt.kind === 'void') { if (line3(F.map(p => [p[0], p[1], 0.002]), true)) { ctx.fillStyle = 'rgba(194,37,92,.12)'; ctx.fill(); ctx.setLineDash([5, 4]); ctx.strokeStyle = PART_COL.void; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); } return; }
    if (pt.kind === 'slope') return;   // is part of the room model
    const z0 = partZ0(pg), h = z0 + (pg.pv.h != null ? pg.pv.h : partTopZ(r, pt)), obj = pt.kind === 'obj', cyl = obj && pt.shape === 'cyl';
    const fs = obj ? 'rgba(11,114,133,.14)' : 'rgba(95,87,76,.16)', st = obj ? 'rgba(11,114,133,.75)' : 'rgba(95,87,76,.7)';
    for (let k = 0; k < F.length; k++) { const a = F[k], b = F[(k + 1) % F.length]; if (line3([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], h], [a[0], a[1], h]], true)) { ctx.fillStyle = fs; ctx.fill(); if (!cyl) { ctx.strokeStyle = st; ctx.lineWidth = 1; ctx.stroke(); } } }
    if (line3(F.map(p => [p[0], p[1], h]), true)) { ctx.fillStyle = obj ? 'rgba(11,114,133,.24)' : 'rgba(95,87,76,.28)'; ctx.fill(); ctx.strokeStyle = st; ctx.lineWidth = 1; ctx.stroke(); }
    if (z0 > 0.005 && line3(F.map(p => [p[0], p[1], z0]), true)) { ctx.strokeStyle = st; ctx.lineWidth = 1; ctx.stroke(); }
  });
  own3(null);
}

/* ---------- Void: floor openings of the storey above (since 0.8) ---------- */
function floorAbove(fid) {
  const f = P.floors.find(x => x.id === fid); if (!f) return null;
  return P.floors.filter(x => (x.elev || 0) > (f.elev || 0) + 1e-6).sort((a, b) => (a.elev || 0) - (b.elev || 0))[0] || null;
}
function voidsAbove(fid) {
  const fa = floorAbove(fid); if (!fa) return [];
  return P.rooms.filter(r => r.floor === fa.id && !r.hidden).flatMap(r => (r.parts || []).filter(pt => pt.kind === 'void' && pt.wall < r.walls.length).map(pt => ({r, pt, F: partGeom(r, pt).F, fl: fa})));
}
function drawVoidsAbove() {
  voidsAbove(UI.floor).forEach(v => {
    const S = v.F.map(w2s);
    ctx.save();
    ctx.beginPath(); poly(S); ctx.fillStyle = 'rgba(194,37,92,.05)'; ctx.fill();
    ctx.setLineDash([3, 4]); ctx.strokeStyle = '#c2255c'; ctx.lineWidth = 1.3; ctx.stroke();
    if (S.length === 4) { ctx.beginPath(); ctx.moveTo(S[0][0], S[0][1]); ctx.lineTo(S[2][0], S[2][1]); ctx.moveTo(S[1][0], S[1][1]); ctx.lineTo(S[3][0], S[3][1]); ctx.lineWidth = 0.8; ctx.stroke(); }
    ctx.setLineDash([]);
    const c = w2s(polyCentroidA(v.F));
    label('Luftraum', c[0], c[1] - 7, {size: 11, weight: 700, color: '#c2255c', bg: 'rgba(255,253,249,.9)'});
    label('darüber: ' + partName(v.r, v.pt) + ' (' + (v.fl.name || 'Geschoss') + ')', c[0], c[1] + 9, {size: 9, weight: 500, color: '#c2255c', bg: 'rgba(255,253,249,.9)'});
    ctx.restore();
  });
}

/* ---------- Outdoor spaces ---------- */
function outsideHtml(r) {
  const on = !!r.outside, f = r.outF || 0.25;
  let h = '<div class="row"><label>Art</label><div class="seg"><button data-act="routside:' + r.id + ':0" class="' + (on ? '' : 'on') + '">Innenraum</button><button data-act="routside:' + r.id + ':1" class="' + (on ? 'on' : '') + '">Außen</button></div></div>';
  if (on) h += '<div class="row"><label>Wohnfläche zählt</label><div class="seg"><button data-act="routf:' + r.id + ':0.25" class="' + (f === 0.25 ? 'on' : '') + '">1/4</button><button data-act="routf:' + r.id + ':0.5" class="' + (f === 0.5 ? 'on' : '') + '">1/2</button></div></div>' +
    '<div class="note">Balkon, Loggia, Terrasse oder Dachterrasse: ohne Decke und Volumen, Wohnfläche nach WoFlV in der Regel zu einem Viertel, höchstens zur Hälfte. Mit dem Innenraum über die gemeinsame Tür andocken.</div>';
  return h;
}
