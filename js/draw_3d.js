/* MessApp – Zeichnen: 3D-Kontrollansicht
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* ---------- 3D-Kontrollansicht ---------- */
function fit3D() {
  const pts = []; let hmax = 2.5;
  let zmin = Infinity;
  visRooms().forEach(r => { const z = roomZ0(r); zmin = Math.min(zmin, z); solveRoom(r).pts.forEach(p => pts.push(p)); hmax = Math.max(hmax, z + roomMaxH(r)); });
  if (!isFinite(zmin)) zmin = 0;
  if (!pts.length) { CAM.t = [0, 0, 1.2]; CAM.dist = 12; return; }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  CAM.t = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, (zmin + hmax) / 2];
  CAM.dist = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), hmax - zmin) * 1.9 + 2;
  CAM.init = true;
}
function camBasis() {
  const cp = Math.cos(CAM.pitch), sp = Math.sin(CAM.pitch), cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw);
  const eye = [CAM.t[0] + CAM.dist * cp * cy, CAM.t[1] + CAM.dist * cp * sy, CAM.t[2] + CAM.dist * sp];
  const f = [-cp * cy, -cp * sy, -sp];
  let rgt = [f[1], -f[0], 0]; const rl = Math.hypot(rgt[0], rgt[1]) || 1; rgt = [rgt[0] / rl, rgt[1] / rl, 0];
  const up = [rgt[1] * f[2] - rgt[2] * f[1], rgt[2] * f[0] - rgt[0] * f[2], rgt[0] * f[1] - rgt[1] * f[0]];
  return {eye, f, rgt, up};
}
function proj3(B, p) {
  const d = [p[0] - B.eye[0], p[1] - B.eye[1], p[2] - B.eye[2]];
  const zc = d[0] * B.f[0] + d[1] * B.f[1] + d[2] * B.f[2];
  if (zc < 0.05) return null;
  const xc = d[0] * B.rgt[0] + d[1] * B.rgt[1] + d[2] * B.rgt[2], yc = d[0] * B.up[0] + d[1] * B.up[1] + d[2] * B.up[2];
  const foc = Math.min(CW, CH) * 1.1;
  return [CW / 2 + xc / zc * foc, CH / 2 - yc / zc * foc, zc];
}
function roomMaxH(r) { const rf = roomRoof(r); return rf.sloped ? rf.maxZ : (isFinite(rf.top) ? rf.top : roomH(r)); }
// Raumhülle räumlich: Wände bis unter die Decke, Decke aus dem Raummodell (Schrägen verschneiden sich, Gauben, Pfetten)
function drawRoof3D(r, line3) {
  const rf = roomRoof(r), n = rf.base.length, eye = camBasis().eye, ccw = polyArea(rf.base) > 0;
  if (rf.est) ctx.setLineDash([5, 4]);
  for (let i = 0; i < n; i++) {
    const a = rf.base[i], b = rf.base[(i + 1) % n], L = dist(a, b); if (L < 1e-6) continue;
    const d = mul(sub(b, a), 1 / L), prof = wallTopProfile(rf, a, b);
    const inw = ccw ? [-d[1], d[0]] : [d[1], -d[0]];   // Innenseite zur Kamera: Klasse 2, sonst (von außen gesehen) Klasse 3
    own3(r, {kind: 'wall', i}, dot(sub([eye[0], eye[1]], a), inw) > 0 ? 2 : 3);
    const Q = [[a[0], a[1], 0], [b[0], b[1], 0]].concat(prof.slice().reverse().map(q => { const p = add(a, mul(d, q[0])); return [p[0], p[1], q[1]]; }));
    if (line3(Q, true)) { ctx.fillStyle = 'rgba(155,149,138,.06)'; ctx.fill(); ctx.strokeStyle = 'rgba(120,114,104,.4)'; ctx.lineWidth = 1; ctx.stroke(); }
  }
  rf.faces.forEach(f => {
    const Q = f.poly.map(p => [p[0], p[1], f.z(p)]), beam = f.pl && f.pl.beam, dorm = f.piece && f.piece.zone && !beam, prt = f.pl && f.pl.part;
    const pl = f.pl || {};
    own3(r, pl.beam ? {kind: 'beam', id: pl.beam} : pl.part ? {kind: 'part', id: pl.part} : pl.dormer ? {kind: 'opening', id: pl.dormer} : pl.wall != null ? {kind: 'roof', i: pl.wall} : {kind: 'top'}, pl.beam ? 1 : 2);
    if (line3(Q, true)) {
      ctx.fillStyle = prt ? 'rgba(43,138,62,.16)' : beam ? 'rgba(176,137,104,.35)' : dorm ? 'rgba(160,82,45,.16)' : f.pl ? 'rgba(155,149,138,.16)' : 'rgba(155,149,138,.09)'; ctx.fill();
      ctx.strokeStyle = prt ? 'rgba(43,138,62,.7)' : beam ? '#8d6e63' : dorm ? 'rgba(160,82,45,.6)' : 'rgba(110,104,94,.65)'; ctx.lineWidth = 1; ctx.stroke();
    }
  });
  own3(null);
  stepFaces(rf, rf.pieces, true).forEach(sf => {
    if (line3(sf.poly, true)) { ctx.fillStyle = sf.kind === 'beam' ? 'rgba(176,137,104,.28)' : sf.kind === 'part' ? 'rgba(43,138,62,.14)' : 'rgba(160,82,45,.22)'; ctx.fill(); ctx.strokeStyle = sf.kind === 'beam' ? '#8d6e63' : sf.kind === 'part' ? PART_COL.slope : DORMER_COL; ctx.lineWidth = 1.2; ctx.stroke(); }
  });
  ctx.setLineDash([]);
}
function draw3D() {
  if (!CAM.init) fit3D();
  const B = camBasis();
  PICK3 = []; OWN3 = null;   // antippbare Flächen (edit_3d.js)
  const line3b = (pts, close) => {
    const q = pts.map(p => proj3(B, p)); if (q.some(x => !x)) return false;
    if (close) rec3(pts, q);
    ctx.beginPath(); poly(q, close); return true;
  };
  const line3 = line3b;
  // Raster
  const pts = []; visRooms().forEach(r => solveRoom(r).pts.forEach(p => pts.push(p)));
  if (pts.length) {
    const x0 = Math.floor(Math.min(...pts.map(p => p[0]))) - 1, x1 = Math.ceil(Math.max(...pts.map(p => p[0]))) + 1;
    const y0 = Math.floor(Math.min(...pts.map(p => p[1]))) - 1, y1 = Math.ceil(Math.max(...pts.map(p => p[1]))) + 1;
    ctx.strokeStyle = '#e2dfd8'; ctx.lineWidth = 1;
    for (let x = x0; x <= x1; x++) if (line3([[x, y0, 0], [x, y1, 0]])) ctx.stroke();
    for (let y = y0; y <= y1; y++) if (line3([[x0, y, 0], [x1, y, 0]])) ctx.stroke();
  }
  visRooms().forEach(r => {
    const sol = solveRoom(r), z = roomZ0(r);
    const F = sol.pts.map(p => [p[0], p[1], 0]);
    const line3 = (pts, close) => line3b(pts.map(p => [p[0], p[1], p[2] + z]), close);
    own3(r, {kind: 'room'}, 2);
    if (line3(F, true)) { ctx.fillStyle = r.id === UI.room ? 'rgba(255,248,235,.9)' : 'rgba(250,248,244,.8)'; ctx.fill(); ctx.strokeStyle = '#1d1d1f'; ctx.lineWidth = 2; ctx.stroke(); }
    drawRoof3D(r, line3);
    r.openings.forEach(o => {
      if (o.type === 'dormer') return;   // Gauben stecken im Raummodell
      own3(r, {kind: 'opening', id: o.id}, 1);
      if (o.type === 'roofwin') { const rg = roofWinGeom(r, o); if (line3(rg.Q3, true)) { ctx.fillStyle = 'rgba(77,171,247,.3)'; ctx.fill(); ctx.strokeStyle = '#1c7ed6'; ctx.lineWidth = 1.5; ctx.stroke(); } return; }
      const sp = openingSpan(r, o), g = sp.g;
      const a = g.at(sp.s0), b = g.at(sp.s1), z0 = o.type === 'window' ? (mv(o.sill) != null ? mv(o.sill) : EST.window[2]) : 0;
      const h = mv(o.h) != null ? mv(o.h) : EST[o.type][1];
      if (line3([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z0 + h], [a[0], a[1], z0 + h]], true)) {
        ctx.fillStyle = o.type === 'window' ? 'rgba(77,171,247,.25)' : 'rgba(176,137,104,.25)'; ctx.fill();
        ctx.strokeStyle = o.type === 'window' ? '#1c7ed6' : '#8d6e63'; ctx.lineWidth = 1.5; ctx.stroke();
      }
    });
    drawParts3D(r, line3);   // Einbauten (parts.js)
    drawKehl3D(r, line3);    // Balken quer (kehl.js)
    r.sections.forEach(s => {
      const ln = sectionLine(r, s); if (!ln) return;
      own3(r, {kind: 'section', id: s.id}, 2);
      const pr = sectionProfile(r, s), col = SEC_COLORS[sectionIndex(s) % SEC_COLORS.length];
      const Q = pr.pts.map(p => { const q = add(ln.S, mul(ln.u, p[0])); return [q[0], q[1], p[1]]; });
      if (line3(Q, true)) { ctx.fillStyle = hexA(col, 0.08); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke(); }
    });
    own3(null);
    const c = polyCentroid(sol.pts), q = proj3(B, [c[0], c[1], z]);
    if (q) label(r.name, q[0], q[1], {size: 12, bg: 'rgba(255,255,255,.8)'});
  });
  own3(null);
  drawSel3D();   // gewähltes Bauteil hervorheben (edit_3d.js)
  $('#status3').textContent = '3D · Bauteil antippen zum Bearbeiten, nochmal tippen wählt das dahinter · ein Finger dreht, zwei Finger zoomen und verschieben';
}
