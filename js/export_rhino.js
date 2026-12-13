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
const RHINO_TYPE = {door: 'Tuer', window: 'Fenster', dormer: 'Gaube'};
function measuredStats() {
  let laser = 0, hand = 0, lock = 0, last = 0;
  const visit = m => { if (m && isFinite(m.v)) { if (m.src === 'laser') laser++; else if (m.src === 'lock') lock++; else hand++; last = Math.max(last, m.at || 0); } };
  P.rooms.forEach(r => {
    r.walls.forEach(w => visit(w.len)); visit(r.h); r.diags.forEach(d => visit(d.len));
    r.openings.forEach(o => { visit(o.w); visit(o.h); visit(o.sill); visit(o.pos.d); visit(o.gh); });
    r.sections.forEach(s => { ['L', 'R'].forEach(k => ['hk', 'a', 'gh', 'ga'].forEach(x => visit(s[k][x]))); visit(s.top); visit(s.pos.d); (s.beams || []).forEach(bm => { visit(bm.x); visit(bm.b); visit(bm.z); }); });
  });
  return {laser, hand, lock, last: last ? new Date(last) : new Date()};
}
// Kenndaten einer Pfette (Schnitt und Bauteil-Ebene)
function beamKv(r, s, bp) {
  const m3 = v => fmtDot(v, 3), bm = bp.bm, val = k => mv(bm[k]), est = [['z', 'Unterkante'], ['x', 'Abstand'], ['b', 'Breite']].filter(([k]) => val(k) == null).map(x => x[1]);
  return {typ: 'Pfette', name: beamName(s, bm), raum_name: r.name, raum_id: r.id, schnitt_name: s.name,
    unterkante_m: m3(bp.z), breite_m: m3(bp.xb - bp.xa), abstand_wand_m: m3(bm.side === 'R' ? bp.W - bp.xb : bp.xa), gemessen_von: bm.side === 'R' ? 'rechts' : 'links',
    wand: wallName(r, bm.side === 'R' ? sectionLine(r, s).wallEnd : s.wall).replace('–', '-'), geschaetzt: est.join('; '), app_id: bm.id};
}
function roomOpenItems(r) {
  const sol = solveRoom(r), out = [];
  r.walls.forEach((w, i) => { if (!w.len && sol.wallState[i] === 'est') out.push('Wand ' + wallName(r, i)); });
  r.openings.forEach(o => { if (!mv(o.w)) out.push(openingName(r, o) + ' Breite'); if (!(o.pos.ref && mv(o.pos.d) != null)) out.push(openingName(r, o) + ' Lage'); });
  r.sections.forEach(s => { ['L', 'R'].forEach(k => { if (s[k].on) { if (!mv(s[k].hk)) out.push(s.name + ' Kniestock ' + (k === 'L' ? 'links' : 'rechts')); if (!mv(s[k].a)) out.push(s.name + ' Neigung ' + (k === 'L' ? 'links' : 'rechts')); } }); (s.beams || []).forEach(bm => [['z', 'Unterkante'], ['x', 'Abstand'], ['b', 'Breite']].forEach(([q, t]) => { if (!mv(bm[q])) out.push(s.name + ' ' + beamName(s, bm) + ' ' + t); })); });
  return out;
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
    Object.entries(kv || {}).forEach(([k, v]) => { if (v !== '' && v != null) a.setUserString(k, String(v)); });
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
    const fl = P.floors.find(f => f.id === r.floor) || P.floors[0], z = fl.elev || 0;
    const base = 'Aufmass::' + (fl.name || 'Geschoss');
    const Lr = layer(base + '::Raeume', [0, 0, 0]), Lo = layer(base + '::Oeffnungen', [28, 111, 209]), Lm = layer(base + '::Masse', [130, 130, 130]), Ls = layer(base + '::Schnitte', [224, 49, 43]);
    const sol = solveRoom(r), pts = sol.pts.map(T), n = pts.length;
    // Kenndaten
    const secVals = r.sections.map(s => ({s, side: s.L.on && mv(s.L.hk) != null ? s.L : s.R.on ? s.R : null}));
    const fs = secVals.find(x => x.side);
    const open = roomOpenItems(r);
    const kv = {raum_name: r.name, raum_nr: r.nr, geschoss: fl.name, flaeche_m2: m3(sol.area), umfang_m: m3(sol.perim), hoehe_m: m3(roomMaxH(r)),
      kniestock_m: fs && mv(fs.side.hk) != null ? m3(mv(fs.side.hk)) : '', neigung_grad: fs && mv(fs.side.a) != null ? fmtDot(mv(fs.side.a), 1) : '',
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
    if (rf.sloped) Object.assign(kv, {flaeche_ab_2m_m2: m3(rf.a2), flaeche_ab_1_5m_m2: m3(rf.a15), flaeche_1m_bis_2m_m2: m3(rf.a1 - rf.a2), flaeche_unter_1m_m2: m3(rf.area - rf.a1)});
    const poly = pts.map(p => [p[0], p[1], z]); poly.push(poly[0]);
    doc.objects().addPolyline(poly, attr(Lr, r.name, kv)); nObj++;
    // Öffnungen
    r.openings.forEach(o => {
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
        ...(o.type === 'dormer' ? (() => { const dg = dormerGeom(r, o); return {gaube_wandhoehe_m: mv(o.gh) != null ? m3(mv(o.gh)) : '', gaube_dachneigung_grad: mv(o.ga) != null ? fmtDot(mv(o.ga), 1) : '', gaube_tiefe_m: m3(dg.xg)}; })() : {}),
        app_id: o.id}));
      nObj++;
      if (o.type === 'dormer') {   // Gaube im Grundriss als Umriss bis zum Anschluss an die Schräge
        const dg = dormerGeom(r, o), inw = mul(sp.g.n, -1), c = [sp.g.at(sp.s0), sp.g.at(sp.s1), add(sp.g.at(sp.s1), mul(inw, dg.xg)), add(sp.g.at(sp.s0), mul(inw, dg.xg))].map(T);
        const pl = c.map(q => [q[0], q[1], z]); pl.push(pl[0]);
        doc.objects().addPolyline(pl, attr(Lo, openingName(r, o) + ' Umriss', {typ: 'Gaube_Umriss', raum_id: r.id, app_id: o.id})); nObj++;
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
        const ops = r.openings.filter(o => o.wall === i).map(o => openingSpan(r, o)).map(sp => [clamp(sp.s0, 0, L), clamp(sp.s1, 0, L)]).filter(x => x[1] - x[0] > 1e-4).sort((x, y) => x[0] - y[0]);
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
    // Schnitte als senkrechte Profile
    r.sections.forEach(s => {
      const ln = sectionLine(r, s); if (!ln) return;
      const pr = sectionProfile(r, s, ln.W);
      const Q = pr.pts.map(p => { const q = T(add(ln.S, mul(ln.u, p[0]))); return [q[0], q[1], z + p[1]]; }); Q.push(Q[0]);
      const sv = (k, x, d) => s[k].on && mv(s[k][x]) != null ? fmtDot(mv(s[k][x]), d) : '';
      doc.objects().addPolyline(Q, attr(Ls, s.name, {
        schnitt_name: s.name, raum_name: r.name, raum_id: r.id, von_wand: wallName(r, s.wall).replace('–', '-'), bis_wand: wallName(r, ln.wallEnd).replace('–', '-'),
        breite_m: m3(ln.W), max_hoehe_m: m3(pr.maxZ), decke_m: mv(s.top) != null ? m3(mv(s.top)) : '',
        kniestock_links_m: sv('L', 'hk', 3), neigung_links_grad: sv('L', 'a', 1), kniestock_rechts_m: sv('R', 'hk', 3), neigung_rechts_grad: sv('R', 'a', 1),
        gaube_links: pr.L.dormer ? openingName(r, pr.L.dormer) : '', gaube_rechts: pr.R.dormer ? openingName(r, pr.R.dormer) : '',
        gaube_links_hoehe_m: pr.L.g && pr.marks.L ? m3(pr.L.gh) : '', gaube_links_neigung_grad: pr.L.g && pr.marks.L ? fmtDot(pr.L.ga, 1) : '',
        gaube_rechts_hoehe_m: pr.R.g && pr.marks.R ? m3(pr.R.gh) : '', gaube_rechts_neigung_grad: pr.R.g && pr.marks.R ? fmtDot(pr.R.ga, 1) : '',
        pfetten: String(pr.beams.length), app_id: s.id}));
      nObj++;
      // Pfetten im Schnitt: Querschnitt als geschlossener Linienzug
      pr.beams.forEach(bp => {
        if (!bp.visible) return;
        const Qb = bp.poly.map(p => { const q = T(add(ln.S, mul(ln.u, p[0]))); return [q[0], q[1], z + p[1]]; }); Qb.push(Qb[0]);
        doc.objects().addPolyline(Qb, attr(Ls, s.name + ' ' + beamName(s, bp.bm), beamKv(r, s, bp))); nObj++;
      });
    });
    // Pfetten / Balken: Unterseite als Umriss auf ihrer Höhe
    if (rf.strips.length) {
      const Lb = layer(base + '::Bauteile', [141, 110, 99]);
      rf.faces.filter(f => f.pl && f.pl.beam).forEach(f => {
        const st = rf.strips.find(q => Math.abs(q.z - f.pl.C) < 1e-9 && (() => { const c = polyCentroidA(f.poly), d = dot(c, q.inw) - q.c; return d >= q.d0 - 1e-6 && d <= q.d1 + 1e-6; })());
        const pl = f.poly.map(q => { const t = T(q); return [t[0], t[1], z + f.pl.C]; }); pl.push(pl[0]);
        const s = st && st.s, ln = s && sectionLine(r, s), bp = ln && sectionProfile(r, s, ln.W).beams.find(q => q.bm === st.bm);
        doc.objects().addPolyline(pl, attr(Lb, (s ? s.name + ' ' + beamName(s, st.bm) : 'Pfette') + ' Unterseite', bp ? beamKv(r, s, bp) : {typ: 'Pfette', raum_id: r.id})); nObj++;
      });
    }
    // Höhenlinien unter Schrägen, auf ihrer echten Höhe
    if (rf.sloped) {
      const Lh = layer(base + '::Hoehenlinien', [232, 89, 12]);
      [1, 1.5, 2].forEach(h => chainSegs(heightLines(r, h)).forEach(pl => {
        doc.objects().addPolyline(pl.map(q => { const t = T(q); return [t[0], t[1], z + h]; }), attr(Lh, 'Hoehenlinie ' + m3(h) + ' m', {hoehe_m: m3(h), raum_name: r.name, raum_id: r.id})); nObj++;
      }));
    }
    // Raumvolumen als geschlossenes Netz (Gauben als eigene Körper)
    if (opt.volume) {
      const Lv = layer(base + '::Volumen', [176, 164, 140]), vm = roomVolumeMesh(r);
      const addMesh = (V, F, name, kv2) => {
        const m = new rh.Mesh(); V.forEach(p => m.vertices().add(p[0] - O[0], p[1] - O[1], p[2] + z)); F.forEach(f => m.faces().addTriFace(f[0], f[1], f[2]));
        m.normals().computeNormals(); m.compact();
        doc.objects().add(m, attr(Lv, name, Object.assign({raum_name: r.name, raum_id: r.id, geschlossen: m.isClosed ? 'ja' : 'nein'}, kv2))); nObj++;
      };
      addMesh(vm.V, vm.F, r.name + ' Volumen', Object.assign({volumen_m3: m3(rf.vol0), werte_geschaetzt: rf.est ? 'ja' : 'nein'}, rf.strips.length ? {pfetten: 'nicht abgezogen (Netz bis zur Dachflaeche)', volumen_abzueglich_pfetten_m3: m3(rf.vol)} : {}));
      vm.extras.forEach(x => {
        const c = x.pts.reduce((s, p) => [s[0] + p[0] / x.pts.length, s[1] + p[1] / x.pts.length, s[2] + p[2] / x.pts.length], [0, 0, 0]);
        const F = x.faces.map(f => { const [a, b, d] = f.map(k => x.pts[k]); const n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])]; return n[0] * (a[0] - c[0]) + n[1] * (a[1] - c[1]) + n[2] * (a[2] - c[2]) >= 0 ? f : [f[0], f[2], f[1]]; });
        addMesh(x.pts, F, x.name + ' Volumen', {typ: 'Gaube_Volumen'});
      });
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
    }
  });
  // Notizen (freie Stiftstriche)
  P.notes.forEach(nt => {
    const fl = P.floors.find(f => f.id === nt.floor) || P.floors[0], z = fl.elev || 0;
    if (nt.type === 'text') {
      if (!nt.text || !nt.p) return;
      const Lt = layer('Aufmass::' + (fl.name || 'Geschoss') + '::Notizen', [43, 76, 126]), t = T(nt.p);
      doc.objects().addTextDot(nt.text, [t[0], t[1], z], attr(Lt, 'Notiz Text', {notiz: nt.text, app_id: nt.id})); nObj++;
      return;
    }
    if (!nt.pts || nt.pts.length < 2) return;
    const Ln = layer('Aufmass::' + (fl.name || 'Geschoss') + '::Notizen', [43, 76, 126]);
    doc.objects().addPolyline(nt.pts.map(q => { const t = T(q); return [t[0], t[1], z]; }), attr(Ln, 'Notiz', {app_id: nt.id})); nObj++;
  });
  doc.strings().set('messapp_projekt', P.name);
  doc.strings().set('messapp_version', APP_VERSION);
  doc.strings().set('messapp_export', new Date().toISOString());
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
