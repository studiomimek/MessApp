/* MessApp – Export nach Rhino (.3dm) mit rhino3dm.js
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   14  Export nach Rhino (.3dm) mit rhino3dm.js
   ========================================================= */
const RHINO_VER = '8.35.0';
const RHINO_SRC = ['rhino3dm/', 'https://cdn.jsdelivr.net/npm/rhino3dm@' + RHINO_VER + '/', 'https://unpkg.com/rhino3dm@' + RHINO_VER + '/'];
let rhinoP = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { s.remove(); rej(new Error('nicht ladbar: ' + src)); }; document.head.appendChild(s); });
}
function loadRhino() {
  if (rhinoP) return rhinoP;
  rhinoP = (async () => {
    let lastErr = null;
    for (const base of RHINO_SRC) {
      try {
        if (typeof window.rhino3dm !== 'function') await loadScript(base + 'rhino3dm.min.js');
        const rh = await Promise.race([window.rhino3dm({locateFile: f => base + f}),
          new Promise((_, rej) => setTimeout(() => rej(new Error('Zeitüberschreitung: ' + base)), 45000))]);
        Laser.log('rhino3dm ' + RHINO_VER + ' geladen von ' + base);
        return rh;
      } catch (e) { lastErr = e; Laser.log('rhino3dm nicht geladen von ' + base + ': ' + (e && e.message || e)); try { delete window.rhino3dm; } catch (_) { window.rhino3dm = undefined; } }
    }
    rhinoP = null;
    throw lastErr || new Error('rhino3dm nicht ladbar');
  })();
  return rhinoP;
}
const RHINO_TYPE = {door: 'Tuer', window: 'Fenster', dormer: 'Gaube', roofwin: 'Dachfenster'};
const UT_PREFIX = 'A_';   // vor jedem User-Text-Schlüssel (Michael 13.12.: Herkunft der Werte erkennbar)
function measuredStats() {
  let laser = 0, hand = 0, lock = 0, last = 0;
  const visit = m => { if (m && isFinite(m.v)) { if (m.src === 'laser') laser++; else if (m.src === 'lock') lock++; else hand++; last = Math.max(last, m.at || 0); } };
  P.rooms.forEach(r => {
    r.walls.forEach(w => { visit(w.len); if (w.roof) { visit(w.roof.hk); visit(w.roof.a); (w.roof.kinks || []).forEach(k => { visit(k.z); visit(k.d); visit(k.a); }); } });
    visit(r.h); visit(r.fz); r.diags.forEach(d => visit(d.len));
    r.openings.forEach(o => { visit(o.w); visit(o.h); visit(o.sill); visit(o.pos.d); visit(o.gh); visit(o.ga); (o.kinks || []).forEach(k => { visit(k.z); visit(k.d); visit(k.a); }); });
    r.sections.forEach(s => visit(s.pos.d));
    (r.beams || []).forEach(bm => { visit(bm.x); visit(bm.b); visit(bm.z); visit(bm.hb); });
    (r.parts || []).forEach(pt => ['x', 'd', 'l', 't', 'h', 'z0', 'z1'].forEach(k => visit(pt[k])));
  });
  return {laser, hand, lock, last: last ? new Date(last) : new Date()};
}
// Kenndaten einer Pfette / eines Balkens
function beamKv(r, bm) {
  const m3 = v => fmtDot(v, 3);
  if (isCross(bm)) {   // Balken quer zur Wand (0.8)
    const kv = kehlVals(bm), est = [['z', 'Unterkante'], ['x', 'Abstand'], ['b', 'Breite'], ['hb', 'Hoehe']].filter(([k]) => kv.est[k]).map(x => x[1]);
    return {typ: bm.kind || 'Balken', name: beamName(r, bm), raum_name: r.name, raum_id: r.id, richtung: 'quer zur Wand', wand: wallName(r, bm.wall).replace('–', '-'),
      unterkante_m: m3(kv.z), abstand_laengs_m: m3(kv.x), abstand_ab_ecke: refLetter(r, bm.wall, bm.ref || 'a'), breite_m: m3(kv.b), hoehe_m: m3(kv.hb), geschaetzt: est.join('; '), app_id: bm.id};
  }
  const bv = beamVals(bm), est = [['z', 'Unterkante'], ['x', 'Abstand'], ['b', 'Breite']].filter(([k]) => bv.est[k]).map(x => x[1]);
  return {typ: bm.kind || 'Pfette', name: beamName(r, bm), raum_name: r.name, raum_id: r.id, wand: wallName(r, bm.wall).replace('–', '-'),
    unterkante_m: m3(bv.z), abstand_wand_m: m3(bv.x), breite_m: m3(bv.b), geschaetzt: est.join('; '), app_id: bm.id};
}
// Dach an den Wänden als Text: "A-B: Kniestock 1.000 m, 45.0 Grad, Knick 2.100 m / 20.0 Grad"
const kinkTxt = (k, sg) => k && k.by === 'd' ? 'ab ' + fmtDot(sg.d0, 3) + ' m von der Wand (Hoehe ' + fmtDot(sg.z0, 3) + ' m)' : fmtDot(sg.z0, 3) + ' m';
function roofText(r) {
  return r.walls.map((w, i) => {
    const rv = roofVals(r, i); if (!rv) return null;
    const g = (v, e, d) => (e ? '~' : '') + fmtDot(v, d);
    return wallName(r, i).replace('–', '-') + ': Kniestock ' + g(rv.hk, rv.est.hk, 3) + ' m, ' + g(rv.a, rv.est.a, 1) + ' Grad' +
      rv.segs.slice(1).map((sg, j) => ', Knick ' + kinkTxt(rv.segs[j].kink, sg) + ' / ' + fmtDot(sg.a, 1) + ' Grad').join('');
  }).filter(Boolean).join('; ');
}
function roomOpenItems(r) {
  const sol = solveRoom(r), out = [];
  r.walls.forEach((w, i) => { if (!w.len && sol.wallState[i] === 'est') out.push('Wand ' + wallName(r, i)); });
  r.openings.forEach(o => {
    if (o.link) return;
    if (!mv(o.w)) out.push(openingName(r, o) + ' Breite');
    if (!(o.pos.ref && mv(o.pos.d) != null)) out.push(openingName(r, o) + ' Lage');
    if (o.type === 'dormer') { if (!mv(o.gh)) out.push(openingName(r, o) + ' Wandhöhe'); if (!mv(o.ga)) out.push(openingName(r, o) + ' Dachneigung'); }
    else if (o.type === 'roofwin') { if (!mv(o.h)) out.push(openingName(r, o) + ' Länge'); if (!mv(o.sill)) out.push(openingName(r, o) + ' Unterkante'); }
    else { if (!mv(o.h)) out.push(openingName(r, o) + ' Höhe'); if (o.type === 'window' && !mv(o.sill)) out.push(openingName(r, o) + ' Brüstung'); }
  });
  r.walls.forEach((w, i) => {
    const rf = wallRoof(r, i); if (!rf) return;
    if (!mv(rf.hk)) out.push('Kniestock Wand ' + wallName(r, i));
    if (!mv(rf.a)) out.push('Neigung Wand ' + wallName(r, i));
    (rf.kinks || []).forEach((k, j) => { if (kinkOpen(k)) out.push('Knick ' + (j + 1) + ' Wand ' + wallName(r, i)); });
  });
  const rr = roomRoof(r);
  if (!r.outside && isFinite(rr.top) && !mv(r.h)) out.push(rr.sloped ? 'Decke / Kehlbalken' : 'Raumhöhe');
  (r.beams || []).forEach(bm => [['z', 'Unterkante'], ['x', 'Abstand'], ['b', 'Breite'], ['hb', 'Hoehe']].filter(([q]) => beamOrder(bm).includes(q)).forEach(([q, t]) => { if (!mv(bm[q])) out.push(beamName(r, bm) + ' ' + t); }));
  (r.parts || []).forEach(pt => partOrder(pt).forEach(q => { const f = partField(r, pt, q); if (f && !mv(f.get())) out.push(partName(r, pt) + ' ' + f.short); }));
  return out;
}
// Netz nach Rhino: Ecken je ebener Fläche getrennt, damit Rhino flach schattiert (kein „Metall“-Verlauf)
function rhinoMesh(rh, mesh, off) {
  const m = new rh.Mesh(), map = new Map();
  mesh.F.forEach((f, fi) => {
    const g = mesh.grp ? mesh.grp[fi] : 0;
    const ix = f.map(v => { const k = g + ':' + v; if (!map.has(k)) { const p = mesh.V[v]; map.set(k, m.vertices().add(p[0] + off[0], p[1] + off[1], p[2] + off[2])); } return map.get(k); });
    m.faces().addTriFace(ix[0], ix[1], ix[2]);
  });
  m.normals().computeNormals(); m.compact();
  return m;
}
async function buildRhino(opt) {
  const rh = await loadRhino();
  const doc = new rh.File3dm();
  doc.settings().modelUnitSystem = rh.UnitSystem.Meters;
  doc.settings().modelAbsoluteTolerance = 0.001;
  doc.applicationName = 'MessApp ' + APP_VERSION;
  doc.applicationDetails = 'Aufmaß aus der MessApp (Bosch UniversalDistance 50C)';
  const st = measuredStats();
  const dateStr = st.last.toISOString().slice(0, 10);
  const layerIdx = {};
  function layer(path, color) {
    if (layerIdx[path]) return layerIdx[path];
    const parts = path.split('::'), name = parts.pop(), parent = parts.length ? layer(parts.join('::')) : null;
    const L = new rh.Layer(); L.name = name;
    if (parent) L.parentLayerId = parent.id;
    if (color) L.color = {r: color[0], g: color[1], b: color[2], a: 255};
    const idx = doc.layers().add(L);
    return (layerIdx[path] = {idx, id: doc.layers().get(idx).id});
  }
  const attr = (ly, name, kv) => {
    const a = new rh.ObjectAttributes(); a.layerIndex = ly.idx; if (name) a.name = name;
    Object.entries(kv || {}).forEach(([k, v]) => { if (v !== '' && v != null) a.setUserString(UT_PREFIX + k, String(v)); });   // Präfix A_: Herkunft MessApp
    return a;
  };
  const m3 = v => fmtDot(v, 3);
  let nObj = 0;
  layer('Aufmass', [0, 0, 0]);
  // Nullpunkt: linke untere Ecke aller Räume
  const allPts = P.rooms.flatMap(r => solveRoom(r).pts);
  const O = [Math.min(...allPts.map(p => p[0])), Math.min(...allPts.map(p => p[1]))];
  const T = p => [p[0] - O[0], p[1] - O[1]];
  P.rooms.forEach(r => {
    const fl = P.floors.find(f => f.id === r.floor) || P.floors[0], z = roomZ0(r);
    const base = 'Aufmass::' + (fl.name || 'Geschoss');
    const Lr = layer(base + '::Raeume', [0, 0, 0]), Lo = layer(base + '::Oeffnungen', [28, 111, 209]), Lm = layer(base + '::Masse', [130, 130, 130]), Ls = layer(base + '::Schnitte', [224, 49, 43]);
    const sol = solveRoom(r), pts = sol.pts.map(T), n = pts.length;
    // Kenndaten
    const fw = r.walls.map((w, i) => wallRoof(r, i)).find(x => x && mv(x.hk) != null) || r.walls.map((w, i) => wallRoof(r, i)).find(Boolean);
    const open = roomOpenItems(r);
    const kv = {raum_name: r.name, raum_nr: r.nr, geschoss: fl.name, flaeche_m2: m3(sol.area), umfang_m: m3(sol.perim), hoehe_m: m3(roomMaxH(r)),
      kniestock_m: fw && mv(fw.hk) != null ? m3(mv(fw.hk)) : '', neigung_grad: fw && mv(fw.a) != null ? fmtDot(mv(fw.a), 1) : '', daecher: roofText(r),
      decke_m: mv(r.h) != null ? m3(mv(r.h)) : '', pfetten: (r.beams || []).map(bm => beamName(r, bm) + ' (Wand ' + wallName(r, bm.wall).replace('–', '-') + ')').join('; '),
      nutzung: r.use, quelle: 'MessApp ' + APP_VERSION + ', Aufmass ' + dateStr + ', ' + st.laser + ' Laser / ' + st.hand + ' Hand' + (st.lock ? ' / ' + st.lock + ' gesperrt (nicht gemessen)' : ''),
      app_id: r.id, offene_masse: open.join('; ')};
    if (r.dock && roomById(r.dock.to)) {
      const par = roomById(r.dock.to), an = dockAnchor(r);
      Object.assign(kv, {angedockt_an: par.name, andock_wand: wallName(r, r.dock.wall).replace('–', '-'), nachbar_wand: wallName(par, r.dock.toWall).replace('–', '-'),
        wandstaerke_zum_nachbarn_m: m3(dockT(r)), lage_aus: an ? 'gemeinsame Tuer ' + openingName(par, an.po) : 'frei geschoben'});
    }
    // Flächen unter Schrägen und Volumen
    const rf = roomRoof(r);
    Object.assign(kv, {volumen_m3: m3(rf.vol), wohnflaeche_woflv_m2: m3(rf.woflv), werte_geschaetzt: rf.est ? 'ja' : 'nein'});
    if (rf.ded.area > 1e-4 || (r.parts || []).length) Object.assign(kv, {flaeche_umriss_m2: m3(rf.gross), einbauten_abzug_m2: m3(rf.ded.area), flaeche_netto_m2: m3(rf.area), einbauten: (r.parts || []).map(pt => partName(r, pt)).join('; ')});
    Object.assign(kv, {fussboden_hoehe_m: m3(z), fussboden_versatz_zum_geschoss_m: m3(roomDz(r))});   // ab 0.8: Splitlevel, Stufen
    if (r.outside) Object.assign(kv, {aussenraum: 'ja', wohnflaeche_faktor: fmtDot(r.outF || 0.25, 2), hoehe_m: '', volumen_m3: ''});
    if (rf.sloped) Object.assign(kv, {flaeche_ab_2m_m2: m3(rf.a2), flaeche_ab_1_5m_m2: m3(rf.a15), flaeche_1m_bis_2m_m2: m3(rf.a1 - rf.a2), flaeche_unter_1m_m2: m3(rf.area - rf.a1)});
    const poly = pts.map(p => [p[0], p[1], z]); poly.push(poly[0]);
    doc.objects().addPolyline(poly, attr(Lr, r.name, kv)); nObj++;
    // Raumpunkt (gleiche Kenndaten wie der Umriss) und Raumname als Textpunkt, beide im Inneren des Raums
    const ip = innerPoint(pts);
    doc.objects().addPoint([ip[0], ip[1], z], attr(layer(base + '::Raumpunkte', [0, 0, 0]), r.name, kv)); nObj++;
    doc.objects().addTextDot(r.name + (r.nr ? ' · ' + r.nr : ''), [ip[0], ip[1], z], attr(layer(base + '::Raumnamen', [0, 0, 0]), r.name, {raum_name: r.name, raum_nr: r.nr, raum_id: r.id})); nObj++;
    // Öffnungen
    r.openings.forEach(o => {
      if (o.type === 'roofwin') {   // Dachfenster: Umriss im Grundriss und Rechteck in der Dachfläche
        const sp = openingSpan(r, o), rg = roofWinGeom(r, o), ref = o.pos.ref || nearRef(r, o);
        const kvw = {typ: RHINO_TYPE.roofwin, raum_name: r.name, raum_id: r.id, wand: wallName(r, o.wall).replace('–', '-'), breite_m: mv(o.w) != null ? m3(mv(o.w)) : '', laenge_schraege_m: mv(o.h) != null ? m3(mv(o.h)) : '',
          unterkante_m: m3(rg.z0), oberkante_m: m3(rg.z1), unterkante_gemessen: mv(o.sill) != null ? 'ja' : 'nein', abstand_wand_waagrecht_m: m3(rg.d0), tiefe_grundriss_m: m3(rg.d1 - rg.d0), neigung_grad: fmtDot(rg.a, 1),
          abstand_m: m3(ref === 'a' ? sp.s0 : sp.g.L - sp.s1), bezug_ecke: refLetter(r, o.wall, ref), abstand_gemessen: sp.locked ? (o.pos.d.src === 'lock' ? 'gesperrt' : 'ja') : 'nein', app_id: o.id};
        const pl = rg.Q.map(q => { const t = T(q); return [t[0], t[1], z]; }); pl.push(pl[0]);
        doc.objects().addPolyline(pl, attr(Lo, openingName(r, o), kvw)); nObj++;
        const L3 = layer(base + '::Oeffnungen_3D', [28, 126, 214]), R4 = rg.Q3.map(q => { const t = T(q); return [t[0], t[1], z + q[2]]; });
        doc.objects().addPolyline(R4.concat([R4[0]]), attr(L3, openingName(r, o) + ' 3D', {typ: RHINO_TYPE.roofwin, raum_id: r.id, app_id: o.id})); nObj++;
        const qm = new rh.Mesh(); R4.forEach(q => qm.vertices().add(q[0], q[1], q[2])); qm.faces().addTriFace(0, 1, 2); qm.faces().addTriFace(0, 2, 3); qm.normals().computeNormals();
        doc.objects().add(qm, attr(L3, openingName(r, o) + ' Flaeche', {typ: RHINO_TYPE.roofwin, raum_id: r.id, app_id: o.id})); nObj++;
        return;
      }
      const sp = openingSpan(r, o), a = T(sp.g.at(sp.s0)), b = T(sp.g.at(sp.s1)), ref = o.pos.ref || nearRef(r, o);
      const lk = sp.linked, par = lk && roomById(r.dock.to), src = lk || o;
      const kids = P.rooms.filter(c => c.dock && c.dock.to === r.id && c.openings.some(x => x.link === o.id)).map(c => c.name);
      const sw = lk ? (lk.swing === 'out' ? 'innen' : 'aussen') : (o.swing === 'out' ? 'aussen' : 'innen');
      doc.objects().addLine([a[0], a[1], z], [b[0], b[1], z], attr(Lo, openingName(r, o), {
        typ: RHINO_TYPE[src.type], raum_name: r.name, raum_id: r.id, wand: wallName(r, o.wall).replace('–', '-'),
        breite_m: mv(src.w) != null ? m3(mv(src.w)) : '', hoehe_m: mv(src.h) != null ? m3(mv(src.h)) : '', bruestung_m: mv(src.sill) != null ? m3(mv(src.sill)) : '',
        abstand_m: m3(ref === 'a' ? sp.s0 : sp.g.L - sp.s1), bezug_ecke: refLetter(r, o.wall, ref), abstand_gemessen: sp.locked ? (o.pos.d.src === 'lock' ? 'gesperrt' : 'ja') : (lk ? 'aus Nachbarraum' : 'nein'),
        ...(src.type === 'door' ? {aufschlag: sw, anschlag: doorDin(lk ? par : r, src) === 'L' ? 'DIN links' : 'DIN rechts'} : {}),
        ...(lk ? {gleiche_tuer_wie: openingName(par, lk) + ' (' + par.name + ')', gleiche_tuer_id: lk.id} : {}),
        ...(kids.length ? {verbindet_mit_raum: kids.join('; ')} : {}),
        ...(o.type === 'dormer' ? (() => { const dg = dormerGeom(r, o); return {gaube_wandhoehe_m: mv(o.gh) != null ? m3(mv(o.gh)) : '', gaube_dachneigung_grad: mv(o.ga) != null ? fmtDot(mv(o.ga), 1) : '', gaube_tiefe_m: m3(dg.xg),
          gaube_knicke: dg.segs.slice(1).map((sg, j) => kinkTxt(dg.segs[j].kink, sg) + ' / ' + fmtDot(sg.a, 1) + ' Grad').join('; ')}; })() : {}),
        app_id: o.id}));
      nObj++;
      if (o.type !== 'dormer' && !o.link) {   // Fenster und Türen in 3D: Rechteck auf der Wand-Innenseite
        const z0 = z + (src.type === 'window' ? (mv(src.sill) != null ? mv(src.sill) : EST.window[2]) : 0), z1 = z0 + (mv(src.h) != null ? mv(src.h) : EST[src.type][1]);
        const L3 = layer(base + '::Oeffnungen_3D', src.type === 'window' ? [28, 126, 214] : [141, 110, 99]);
        const R4 = [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]];
        doc.objects().addPolyline(R4.concat([R4[0]]), attr(L3, openingName(r, o) + ' 3D', {typ: RHINO_TYPE[src.type], raum_id: r.id, app_id: o.id})); nObj++;
        const qm = new rh.Mesh(); R4.forEach(q => qm.vertices().add(q[0], q[1], q[2])); qm.faces().addTriFace(0, 1, 2); qm.faces().addTriFace(0, 2, 3); qm.normals().computeNormals();
        doc.objects().add(qm, attr(L3, openingName(r, o) + ' Flaeche', {typ: RHINO_TYPE[src.type], raum_id: r.id, app_id: o.id})); nObj++;
      }
      if (o.type === 'dormer') {   // Gaube im Grundriss als Umriss bis zum Anschluss an die Schräge
        const dg = dormerGeom(r, o), inw = mul(sp.g.n, -1), c = [sp.g.at(sp.s0), sp.g.at(sp.s1), add(sp.g.at(sp.s1), mul(inw, dg.xg)), add(sp.g.at(sp.s0), mul(inw, dg.xg))].map(T);
        const pl = c.map(q => [q[0], q[1], z]); pl.push(pl[0]);
        doc.objects().addPolyline(pl, attr(Lo, openingName(r, o) + ' Umriss', {typ: 'Gaube_Umriss', raum_id: r.id, app_id: o.id})); nObj++;
      }
    });
    // Einbauten: Umriss im Grundriss (mit Maßen als User Text), Wände und Stützen als Körper, Schrägen als Fläche
    (r.parts || []).forEach(pt => {
      if (!(pt.wall < n)) return;
      const pg = partGeom(r, pt), pv = pg.pv, ded = rf.ded.list.find(q => q.pt === pt), g3 = v => v == null ? '' : m3(v);
      const kvp = {typ: PART_RHINO[pt.kind], name: partName(r, pt), raum_name: r.name, raum_id: r.id, bezug_wand: wallName(r, pt.wall).replace('–', '-'), bezug_ecke: refLetter(r, pt.wall, pt.ref || 'a'),
        abstand_laengs_m: m3(pv.x), abstand_wand_m: m3(pv.d), laenge_laengs_m: m3(pv.l), tiefe_quer_m: m3(pv.t), grundflaeche_m2: m3(pg.area),
        ...(pt.kind === 'wall' || pt.kind === 'col' || pt.kind === 'obj' ? {hoehe_m: pv.h != null ? m3(pv.h) : 'bis Decke'} : {}),
        ...(pt.kind === 'obj' ? {objekt_name: pt.name || '', form: PART_SHAPES[pt.shape || 'box'], hoehe_ueber_boden_m: m3(pv.zb), oberkante_m: m3(pv.zb + (pv.h || 0)), abzug: pt.ded ? 'ja' : 'nein'} : {}),
        ...(pt.kind === 'slope' ? {unterseite_hoehe_anfang_m: m3(pv.z0), unterseite_hoehe_ende_m: m3(pv.z1)} : {}),
        ...(pg.wall ? {staerke_m: m3(pv.t), stuecke: pg.segs.length, laenge_gesamt_m: m3(pg.segs.reduce((a, q) => a + q.l, 0)), stuecke_laenge_m: pg.segs.map(q => m3(q.l)).join('; '), stuecke_richtung_grad: pg.segs.map(q => fmtDot(q.a, 1)).join('; ')} : {}),
        flaeche_abgezogen: ded ? (ded.counts ? 'ja' : 'nein') : 'nein (Hoehe zaehlt)', geschaetzt: partListKeys(pt).filter(k => { const f = partField(r, pt, k); return f && k !== 'h' && mv(f.get()) == null; }).join('; '), app_id: pt.id};
      const Le = layer(base + '::Einbauten', PART_RHINO[pt.kind] === 'Bodenoeffnung' ? [194, 37, 92] : pt.kind === 'slope' ? [43, 138, 62] : pt.kind === 'obj' ? [11, 114, 133] : [95, 87, 76]);
      const pl = pg.F.map(q => { const t = T(q); return [t[0], t[1], z]; }); pl.push(pl[0]);
      doc.objects().addPolyline(pl, attr(Le, partName(r, pt), kvp)); nObj++;
      const L3e = layer(base + '::Einbauten_3D', [120, 112, 100]), P3 = (q, zz) => { const t = T(q); return [t[0], t[1], z + zz]; };
      if (pt.kind === 'wall' || pt.kind === 'col' || pt.kind === 'obj') {
        const zb = partZ0(pg), h = zb + (pv.h != null ? pv.h : partTopZ(r, pt)), F = pg.F, polys = [F.map(q => [q[0], q[1], zb]).reverse(), F.map(q => [q[0], q[1], h])];
        for (let k = 0; k < F.length; k++) { const a = F[k], b = F[(k + 1) % F.length]; polys.push([[a[0], a[1], zb], [b[0], b[1], zb], [b[0], b[1], h], [a[0], a[1], h]]); }
        const m = rhinoMesh(rh, meshFromPolys(polys), [-O[0], -O[1], z]);
        doc.objects().add(m, attr(L3e, partName(r, pt) + (pt.kind === 'obj' ? '' : ' Koerper'), Object.assign({}, kvp, {hoehe_m: m3(h - zb), geschlossen: m.isClosed ? 'ja' : 'nein'}))); nObj++;
      } else if (pt.kind === 'slope') {
        const zf = q => planeZ(partPlane(pg, pt), q), R4 = pg.F.map(q => P3(q, zf(q)));
        doc.objects().addPolyline(R4.concat([R4[0]]), attr(L3e, partName(r, pt) + ' Unterseite', kvp)); nObj++;
      }
    });
    // Maßketten je Wand (innen): Öffnungskette und Gesamtmaß, mit Schrägstrichen und Textpunkten
    if (opt.dots) {
      const P3 = q => [q[0], q[1], z];
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n], L = dist(a, b); if (L < 1e-6) continue;
        const d = norm(sub(b, a)), inw = mul(outN(d), -1), at = (s0, off) => add(add(a, mul(d, s0)), mul(inw, off));
        const tick = norm(add(d, inw));
        const wn = wallName(r, i).replace('–', '-');
        const chain = (st, off, label) => {
          const c0 = at(st[0], off), c1 = at(st[st.length - 1], off);
          doc.objects().addLine(P3(c0), P3(c1), attr(Lm, label, {wand: wn, raum_id: r.id})); nObj++;
          st.forEach(x => { const c = at(x, off); doc.objects().addLine(P3(add(c, mul(tick, -0.06))), P3(add(c, mul(tick, 0.06))), attr(Lm, '', {})); nObj++; });
        };
        const ops = r.openings.filter(o => o.wall === i && o.type !== 'roofwin').map(o => openingSpan(r, o)).map(sp => [clamp(sp.s0, 0, L), clamp(sp.s1, 0, L)]).filter(x => x[1] - x[0] > 1e-4).sort((x, y) => x[0] - y[0]);
        let offT = 0.3;
        if (ops.length) {
          const st = [0]; ops.forEach(x => { if (x[0] > st[st.length - 1] + 1e-4) st.push(x[0]); if (x[1] > st[st.length - 1] + 1e-4) st.push(x[1]); }); if (L > st[st.length - 1] + 1e-4) st.push(L);
          chain(st, 0.3, 'Masskette Oeffnungen ' + wn);
          for (let k = 0; k < st.length - 1; k++) {
            const v = st[k + 1] - st[k], m = at((st[k] + st[k + 1]) / 2, 0.3);
            doc.objects().addTextDot(fmtM(v), P3(m), attr(Lm, '', {wand: wn, laenge_m: m3(v), raum_id: r.id})); nObj++;
          }
          offT = 0.6;
        }
        chain([0, L], offT, 'Masskette ' + wn);
        const mw = mv(r.walls[i].len), src = r.walls[i].len && r.walls[i].len.src;
        const txt = mw != null ? fmtM(mw) : '~' + fmtM(L);
        doc.objects().addTextDot(txt, P3(at(L / 2, offT)), attr(Lm, 'Wand ' + wallName(r, i), {wand: wn, laenge_m: m3(mw != null ? mw : L), gemessen: mw == null ? 'nein (geschaetzt)' : src === 'lock' ? 'gesperrt' : 'ja', raum_id: r.id})); nObj++;
      }
      r.diags.forEach(d => {
        const v = mv(d.len); if (v == null) return;
        const a = pts[d.a], b = pts[d.b], m = lerp(a, b, .5);
        doc.objects().addLine([a[0], a[1], z], [b[0], b[1], z], attr(Lm, 'Diagonale ' + letter(d.a) + '-' + letter(d.b), {laenge_m: m3(v), raum_id: r.id}));
        doc.objects().addTextDot(fmtM(v), [m[0], m[1], z], attr(Lm, '', {})); nObj += 2;
      });
    }
    // Schnitte als senkrechte Profile (echter Schnitt durch das Raummodell)
    const S3 = (ln, p) => { const q = T(add(ln.S, mul(ln.u, p[0]))); return [q[0], q[1], z + p[1]]; };
    r.sections.forEach(s => {
      const pr = sectionProfile(r, s); if (!pr) return;
      const ln = pr.ln, E = pr.ends, Q = pr.pts.map(p => S3(ln, p)); Q.push(Q[0]);
      const side = k => { const e = E[k]; if (!e.rv) return {}; const rf0 = e.rv.roof, pre = k === 'L' ? '_links' : '_rechts';
        return {['kniestock' + pre + '_m']: mv(rf0.hk) != null ? m3(mv(rf0.hk)) : '', ['neigung' + pre + '_grad']: mv(rf0.a) != null ? fmtDot(mv(rf0.a), 1) : '', ['gaube' + pre]: e.dormer ? openingName(r, e.dormer) : ''}; };
      doc.objects().addPolyline(Q, attr(Ls, s.name, Object.assign({
        schnitt_name: s.name, raum_name: r.name, raum_id: r.id, von_wand: wallName(r, s.wall).replace('–', '-'), bis_wand: wallName(r, ln.wallEnd).replace('–', '-'),
        winkel_zur_wand_grad: fmtDot(s.ang, 1), breite_m: m3(ln.W), max_hoehe_m: m3(pr.maxZ), decke_m: mv(r.h) != null ? m3(mv(r.h)) : ''},
        side('L'), side('R'), {pfetten: String(pr.beams.filter(b => b.visible).length), app_id: s.id})));
      nObj++;
      // Dachstärke (0.8): Außenkante von Dach, Gaubendach und Decke
      { const th = k => { const t = wallT(r, E[k].wall); return Math.min(t / E[k].cos, 3 * t); }, bd = roofBand(r, pr, th('L'), th('R'));
        if (bd && bd.outer.length > 1) { doc.objects().addPolyline(bd.outer.map(p => S3(ln, p)), attr(Ls, s.name + ' Dach aussen', {schnitt_name: s.name, raum_id: r.id, dachstaerken_m: [...new Set(bd.edges.map(e => m3(e.th)))].join('; ')})); nObj++; } }
      // Pfetten im Schnitt: Querschnitt als geschlossener Linienzug
      pr.beams.forEach(bp => bp.polys.forEach(pg => {
        const Qb = pg.map(p => S3(ln, p)); Qb.push(Qb[0]);
        doc.objects().addPolyline(Qb, attr(Ls, s.name + ' ' + beamName(r, bp.bm), beamKv(r, bp.bm))); nObj++;
      }));
    });
    // Pfetten / Balken: Körper zwischen Unterkante und Dachfläche, dazu die Unterseite als Umriss
    if (rf.strips.length) {
      const Lb = layer(base + '::Bauteile', [141, 110, 99]);
      beamSolids(r).forEach(({st, mesh}) => {
        const m = rhinoMesh(rh, mesh, [-O[0], -O[1], z]);
        doc.objects().add(m, attr(Lb, beamName(r, st.bm), Object.assign(beamKv(r, st.bm), {geschlossen: m.isClosed ? 'ja' : 'nein', volumen_m3: m3(mesh.vol)}))); nObj++;
      });
      rf.faces.filter(f => f.pl && f.pl.beam).forEach(f => {
        const bm = (r.beams || []).find(q => q.id === f.pl.beam); if (!bm) return;
        const pl = f.poly.map(q => { const t = T(q); return [t[0], t[1], z + f.pl.C]; }); pl.push(pl[0]);
        doc.objects().addPolyline(pl, attr(Lb, beamName(r, bm) + ' Unterseite', beamKv(r, bm))); nObj++;
      });
    }
    // Balken quer zur Wand (Kehlbalken, 0.8): Körper je sichtbarem Stück und Unterseite als Umriss
    if ((rf.kehl || []).length) {
      const Lb = layer(base + '::Bauteile', [141, 110, 99]);
      kehlSolids(r).forEach(({kg, rn, mesh}) => {
        const m = rhinoMesh(rh, mesh, [-O[0], -O[1], z]);
        doc.objects().add(m, attr(Lb, beamName(r, kg.bm), Object.assign(beamKv(r, kg.bm), {geschlossen: m.isClosed ? 'ja' : 'nein', volumen_m3: m3(mesh.vol), laenge_m: m3(rn.d1 - rn.d0)}))); nObj++;
        const pl = rn.F.map(q => { const t = T(q); return [t[0], t[1], z + kg.z]; }); pl.push(pl[0]);
        doc.objects().addPolyline(pl, attr(Lb, beamName(r, kg.bm) + ' Unterseite', beamKv(r, kg.bm))); nObj++;
      });
    }
    // Höhenlinien unter Schrägen, auf ihrer echten Höhe
    if (rf.sloped) {
      const Lh = layer(base + '::Hoehenlinien', [232, 89, 12]);
      [1, 1.5, 2].forEach(h => chainSegs(heightLines(r, h)).forEach(pl => {
        doc.objects().addPolyline(pl.map(q => { const t = T(q); return [t[0], t[1], z + h]; }), attr(Lh, 'Hoehenlinie ' + m3(h) + ' m', {hoehe_m: m3(h), raum_name: r.name, raum_id: r.id})); nObj++;
      }));
    }
    // Raumvolumen als ein geschlossenes Netz (mit Gauben), flach schattiert
    if (opt.volume && !r.outside) {
      const Lv = layer(base + '::Volumen', [176, 164, 140]), vm = roomVolumeMesh(r), m = rhinoMesh(rh, vm, [-O[0], -O[1], z]);
      doc.objects().add(m, attr(Lv, r.name + ' Volumen', Object.assign({raum_name: r.name, raum_id: r.id, geschlossen: m.isClosed ? 'ja' : 'nein', volumen_m3: m3(rf.vol0), werte_geschaetzt: rf.est ? 'ja' : 'nein'},
        rf.zones.length ? {gauben: rf.zones.map(q => openingName(r, q.o)).join('; ')} : {},
        rf.strips.length ? {pfetten: 'nicht abgezogen (Netz bis zur Dachflaeche, Pfetten als eigene Koerper auf Bauteile)', volumen_abzueglich_pfetten_m3: m3(rf.vol)} : {},
        rf.ded.vol > 1e-6 ? {einbauten: 'im Netz nicht ausgespart, im Volumen abgezogen (' + m3(rf.ded.vol) + ' m3)'} : {}))); nObj++;
    }
    // Option: Wandachsen für den Wandgenerator
    if (opt.axes) {
      const ts = r.walls.map((w, i) => wallT(r, i));
      const ax = offsetPoly(pts, ts.map(t => t / 2));
      for (let i = 0; i < n; i++) {
        const cm = Math.round(ts[i] * 100);
        const ly = layer(cm + '_linieskizze');
        const a = ax[i], b = ax[(i + 1) % n];
        doc.objects().addLine([a[0], a[1], z], [b[0], b[1], z], attr(ly, '', {raum_name: r.name, wand: wallName(r, i).replace('–', '-'), wandstaerke_m: m3(ts[i]), app_id: r.id})); nObj++;
      }
      // Innenwände (Einbau Wand, 0.8): Achse in Wandmitte; stößt sie an eine Raumwand, läuft sie bis zu deren Achse
      (r.parts || []).forEach(pt => {
        if (pt.kind !== 'wall' || !(pt.wall < n)) return;
        const pg = partGeom(r, pt), ax2 = pg.V.map((v, k) => lerp(v, pg.W[k], 0.5)), wp = sol.pts, m = pg.segs.length;
        const ext = (q, dir) => {   // Verlängerung bis zur Achse der berührten Raumwand
          for (let i = 0; i < n; i++) { const a = wp[i], b = wp[(i + 1) % n]; if (segDist(q, a, b).d < 0.01) { const fr = wallFrame(r, i), c = Math.abs(dot(dir, fr.inw)); return c > 0.2 ? ts[i] / 2 / c : 0; } }
          return 0;
        };
        ax2[0] = add(ax2[0], mul(pg.D[0], -ext(pg.V[0], pg.D[0]))); ax2[m] = add(ax2[m], mul(pg.D[m - 1], ext(pg.V[m], pg.D[m - 1])));
        const cm = Math.round(pg.pv.t * 100), ly = layer(cm + '_linieskizze');
        doc.objects().addPolyline(ax2.map(q => { const t = T(q); return [t[0], t[1], z]; }), attr(ly, '', {raum_name: r.name, wand: partName(r, pt), wandstaerke_m: m3(pg.pv.t), app_id: pt.id})); nObj++;
      });
    }
  });
  // Notizen (freie Stiftstriche und Texte); Notizen im Schnitt stehen senkrecht in der Schnittebene
  P.notes.forEach(nt => {
    const fl = P.floors.find(f => f.id === nt.floor) || P.floors[0], z = fl.elev || 0;
    let to3 = q => { const t = T(q); return [t[0], t[1], z]; }, nm = 'Notiz', ly = 'Aufmass::' + (fl.name || 'Geschoss') + '::Notizen';
    if (nt.sec) {
      const f = findSection(nt.sec), ln = f && sectionLine(f.r, f.s); if (!ln) return;
      to3 = q => { const t = T(add(ln.S, mul(ln.u, q[0]))); return [t[0], t[1], z + q[1]]; }; nm = 'Notiz ' + f.s.name; ly = 'Aufmass::' + (fl.name || 'Geschoss') + '::Schnitte::Notizen';
    }
    const Ln = layer(ly, [43, 76, 126]);
    if (nt.type === 'text') {
      if (!nt.text || !nt.p) return;
      doc.objects().addTextDot(nt.text, to3(nt.p), attr(Ln, nm + ' Text', {notiz: nt.text, app_id: nt.id})); nObj++;
      return;
    }
    if (!nt.pts || nt.pts.length < 2) return;
    doc.objects().addPolyline(nt.pts.map(to3), attr(Ln, nm, {app_id: nt.id})); nObj++;
  });
  doc.strings().set(UT_PREFIX + 'messapp_projekt', P.name);
  doc.strings().set(UT_PREFIX + 'messapp_version', APP_VERSION);
  doc.strings().set(UT_PREFIX + 'messapp_export', new Date().toISOString());
  const bytes = doc.toByteArray();
  try { doc.delete(); } catch (_) {}
  return {bytes, nObj};
}
// Linienstücke zu Polylinien verketten
function chainSegs(segs) {
  const key = p => Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5), left = segs.slice(), out = [];
  while (left.length) {
    const line = left.shift().slice();
    let grown = true;
    while (grown) {
      grown = false;
      for (let k = 0; k < left.length; k++) {
        const [a, b] = left[k];
        if (key(a) === key(line[line.length - 1])) { line.push(b); left.splice(k, 1); grown = true; break; }
        if (key(b) === key(line[line.length - 1])) { line.push(a); left.splice(k, 1); grown = true; break; }
        if (key(b) === key(line[0])) { line.unshift(a); left.splice(k, 1); grown = true; break; }
        if (key(a) === key(line[0])) { line.unshift(b); left.splice(k, 1); grown = true; break; }
      }
    }
    out.push(line);
  }
  return out;
}
const fileSafe = s => String(s || 'Aufmass').replace(/[äÄ]/g, 'ae').replace(/[öÖ]/g, 'oe').replace(/[üÜ]/g, 'ue').replace(/ß/g, 'ss').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Aufmass';
function offerFile(el, data, name, mime) {
  const blob = new Blob([data], {type: mime}), url = URL.createObjectURL(blob);
  el.innerHTML = '';
  let file = null; try { file = new File([blob], name, {type: mime}); } catch (_) {}
  if (file && navigator.canShare && navigator.canShare({files: [file]})) {
    const b = document.createElement('button'); b.className = 'btn pri'; b.textContent = 'Teilen … (AirDrop, Dateien)';
    b.onclick = () => navigator.share({files: [file], title: name}).catch(e => { if (e && e.name !== 'AbortError') toast('Teilen fehlgeschlagen: ' + e.message); });
    el.appendChild(b);
  }
  const a = document.createElement('a'); a.className = 'btn' + (el.children.length ? '' : ' pri'); a.href = url; a.download = name; a.textContent = 'Herunterladen: ' + name;
  a.style.display = 'inline-flex'; a.style.alignItems = 'center'; a.style.textDecoration = 'none';
  el.appendChild(a);
}
function openExport() {
  openOv('#ovExport');
  const nr = P.rooms.length, ns = P.rooms.reduce((k, r) => k + r.sections.length, 0), no = P.rooms.reduce((k, r) => k + r.openings.length, 0);
  const fls = P.floors.filter(f => P.rooms.some(r => floorOf(r) === f)).map(f => f.name || 'Geschoss');
  $('#expInfo').textContent = nr + ' Raum/Räume, ' + no + ' Öffnungen, ' + ns + ' Schnitte. Einheit Meter, Ebenen „Aufmass::' + (fls.join(' / ') || 'Geschoss') + '::…“' + (fls.length > 1 ? ', jedes Geschoss auf seiner Höhe' : '') + '.';
  const open = P.rooms.flatMap(r => roomOpenItems(r).map(x => r.name + ': ' + x));
  $('#expWarn').innerHTML = open.length ? '<div class="warnbox">Noch nicht gemessen (wird geschätzt exportiert und unter „offene_masse“ vermerkt): ' + esc(open.slice(0, 8).join(', ')) + (open.length > 8 ? ' …' : '') + '</div>' : '';
  $('#expOut').innerHTML = '';
}
async function doExport() {
  if (!P.rooms.length) { toast('Noch kein Raum vorhanden'); return; }
  const btn = $('#expGo'); btn.disabled = true; btn.textContent = 'Erzeuge … (lädt beim ersten Mal rhino3dm)';
  try {
    const {bytes, nObj} = await buildRhino({dots: $('#expDots').checked, axes: $('#expAxes').checked, volume: $('#expVol').checked});
    const name = fileSafe(P.name) + '_' + new Date().toISOString().slice(0, 10) + '.3dm';
    offerFile($('#expOut'), bytes, name, 'application/octet-stream');
    toast('.3dm mit ' + nObj + ' Objekten erzeugt');
  } catch (e) {
    console.error(e);
    $('#expOut').innerHTML = '<div class="warnbox">Export fehlgeschlagen: ' + esc(e.message) + '. Für den Export braucht die App beim ersten Mal Internet (rhino3dm.js).</div>';
  } finally { btn.disabled = false; btn.textContent = '.3dm erzeugen'; }
}
