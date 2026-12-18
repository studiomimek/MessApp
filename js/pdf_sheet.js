/* MessApp – survey sheet as PDF: plan per storey, sections, area table, dimension list, photos
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md).
   Only reads from the project (solveRoom, roomRoof, heightLines, openingSpan, dormerGeom, sectionLine, sectionProfile, field) and
   draws vector graphics with pdf_writer.js. The dialog settings are stored in P.sheet. */
'use strict';

const SHEET_SCALES = [20, 25, 50, 100, 200, 250, 500];
const SHEET_DEF = {addr: '', by: '', paper: 'A4', scale: 'auto', plans: true, secs: true, table: true, list: true, photos: true};
const sheetOpt = () => Object.assign({}, SHEET_DEF, P.sheet || {});
const SH = {band: '#d3cec4', ink: '#1d1d1f', gray: '#6b6b70', blue: '#1c6fd1', est: '#8a8a8f', hl: {1: '#e8590c', 1.5: '#e0a100', 2: '#2b8a3e'}, beam: '#8d6e63', note: '#2b4c7e'};
const pdfM = v => fmt(v, P.settings.decimals);          // Dimension as in the app
const pdfA = v => fmt(v, 2);                             // Area/volume
// Purlin of the room for a strip from roomRoof (the cache may hold older objects after undo/open)
const sheetBeam = (r, bm) => (r.beams || []).find(x => x.id === bm.id) || bm;

/* ---------- Menu and dialog ---------- */
$('#mExport').insertAdjacentHTML('afterend', '<button class="mi" id="mPdf">📄 Aufmaßblatt als PDF</button>');
$('#mPdf').onclick = () => { closeOv(); openPdfDialog(); };
const ovPdf = document.createElement('div'); ovPdf.className = 'ov'; ovPdf.id = 'ovPdf';
ovPdf.innerHTML = '<div class="dlg pdfopt"><h2><span>Aufmaßblatt (PDF)</span><button class="close" data-close>✕</button></h2>' +
  '<div class="row"><label>Objekt / Adresse</label><input class="txt" id="pdAddr" style="width:260px" placeholder="z. B. Musterstraße 1, Dachgeschoss"></div>' +
  '<div class="row"><label>Aufgemessen von</label><input class="txt" id="pdBy" style="width:260px"></div>' +
  '<div class="row"><label>Papier</label><div class="seg" id="pdPaper"><button data-v="A4">A4 quer</button><button data-v="A3">A3 quer</button></div></div>' +
  '<div class="row"><label>Maßstab</label><div class="seg" id="pdScale"><button data-v="auto">passend</button><button data-v="50">1:50</button><button data-v="100">1:100</button></div></div>' +
  '<label class="chk"><input type="checkbox" id="pdPlans"> Grundriss je Geschoss (mit Maßen, Öffnungen, Höhenlinien)</label>' +
  '<label class="chk"><input type="checkbox" id="pdSecs"> <span id="pdSecLbl">Schnitte</span></label>' +
  '<label class="chk"><input type="checkbox" id="pdTable"> Flächentabelle (Grundfläche, WoFlV, Volumen)</label>' +
  '<label class="chk"><input type="checkbox" id="pdList"> Maßliste (alle Messwerte mit Herkunft)</label>' +
  '<label class="chk"><input type="checkbox" id="pdPhotos"> <span id="pdPhLbl">Fotos mit Markierungen</span></label>' +
  '<div id="pdInfo" class="note"></div>' +
  '<div class="btns"><button class="btn pri" id="pdGo">PDF erzeugen</button></div><div id="pdOut" class="btns"></div></div>';
document.body.appendChild(ovPdf);
ovPdf.addEventListener('click', e => {
  if (e.target === ovPdf || e.target.closest('[data-close]')) { ovPdf.classList.remove('on'); return; }
  const b = e.target.closest('.seg button'); if (b) b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
});
function openPdfDialog() {
  const o = sheetOpt(), nph = (P.photos || []).filter(ph => ph.pdf !== false).length;
  openOv('#ovPdf');
  $('#pdAddr').value = o.addr; $('#pdBy').value = o.by;
  $('#pdPaper').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === o.paper));
  $('#pdScale').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === String(o.scale)));
  const nsec = P.rooms.filter(r => !r.hidden).reduce((a, r) => a + r.sections.length, 0);
  $('#pdSecs').checked = o.secs && nsec > 0; $('#pdSecs').disabled = !nsec;
  $('#pdSecLbl').textContent = nsec ? 'Schnitte (' + nsec + ', Maßstab 1:50 oder kleiner, wenn nötig)' : 'Schnitte (noch keine)';
  $('#pdPlans').checked = o.plans; $('#pdTable').checked = o.table; $('#pdList').checked = o.list; $('#pdPhotos').checked = o.photos && nph > 0; $('#pdPhotos').disabled = !nph;
  $('#pdPhLbl').textContent = nph ? 'Fotos mit Markierungen (' + nph + ')' : 'Fotos (noch keine)';
  const nr = P.rooms.filter(r => !r.hidden).length, nf = P.floors.filter(f => P.rooms.some(r => r.floor === f.id && !r.hidden)).length;
  $('#pdInfo').textContent = nr + ' Räume in ' + nf + ' Geschoss' + (nf === 1 ? '' : 'en') + '. Ausgeblendete Räume fehlen im Blatt. Nicht gemessene Werte stehen mit ~ und kursiv.';
  $('#pdOut').innerHTML = '';
}
$('#pdGo').onclick = async () => {
  if (!P.rooms.some(r => !r.hidden)) { toast('Noch kein Raum vorhanden'); return; }
  const o = {addr: $('#pdAddr').value.trim(), by: $('#pdBy').value.trim(),
    paper: ($('#pdPaper .on') || {}).dataset ? $('#pdPaper .on').dataset.v : 'A4', scale: ($('#pdScale .on') || {}).dataset ? $('#pdScale .on').dataset.v : 'auto',
    plans: $('#pdPlans').checked, secs: $('#pdSecs').checked, table: $('#pdTable').checked, list: $('#pdList').checked, photos: $('#pdPhotos').checked};
  P.sheet = o; commit();
  $('#pdGo').disabled = true; $('#pdOut').innerHTML = '<span class="note">PDF wird erzeugt …</span>';
  try {
    const res = await buildSheet(o);
    const name = fileSafe(P.name) + '_Aufmass_' + new Date().toISOString().slice(0, 10) + '.pdf';
    offerFile($('#pdOut'), res.bytes, name, 'application/pdf');
    $('#pdOut').insertAdjacentHTML('beforeend', '<div class="note" style="width:100%">' + res.pages + ' Seite' + (res.pages > 1 ? 'n' : '') + ', ' + (res.bytes.length > 1e6 ? fmt(res.bytes.length / 1048576, 1) + ' MB' : Math.round(res.bytes.length / 1024) + ' KB') + (res.notes.length ? '. ' + esc(res.notes.join(' ')) : '') + '</div>');
  } catch (e) { console.error(e); $('#pdOut').innerHTML = ''; toast('PDF fehlgeschlagen: ' + e.message); }
  $('#pdGo').disabled = false;
};

/* ---------- Layout of the sheet ---------- */
async function buildSheet(o) {
  const doc = new PdfDoc({title: 'Aufmaß ' + (P.name || ''), producer: 'MessApp ' + APP_VERSION});
  const [PW, PH] = o.paper === 'A3' ? [420, 297] : [297, 210];
  const S = {doc, PW, PH, o, M: 10, top: 22, bot: 12, notes: [], date: new Date().toLocaleDateString('de-DE')};
  const floors = P.floors.filter(f => P.rooms.some(r => r.floor === f.id && !r.hidden));
  if (o.plans) floors.forEach(f => sheetPlanPage(S, f));
  if (o.secs) sheetSections(S, floors);
  if (o.table) sheetAreaTable(S, floors);
  if (o.list) sheetMeasureList(S, floors);
  if (o.photos) await sheetPhotos(S);
  if (!doc.pages.length) throw new Error('Nichts ausgewählt');
  doc.pages.forEach((pg, i) => sheetFrame(S, pg, i + 1, doc.pages.length));
  return {bytes: await doc.output(), pages: doc.pages.length, notes: S.notes};
}
function sheetPage(S, title, sub) { const pg = S.doc.addPage(S.PW, S.PH); pg._title = title; pg._sub = sub || ''; return pg; }
// Header and footer
function sheetFrame(S, pg, i, n) {
  const {PW, PH, M, o} = S;
  pg.text(P.name && P.name !== 'Aufmaß' ? 'Aufmaß · ' + P.name : 'Aufmaß', M, M + 4, {size: 13, font: 'B', valign: 'middle'});
  if (o.addr) pg.text(o.addr, M, M + 10, {size: 9, color: SH.gray, valign: 'middle'});
  pg.text(pg._title || '', PW - M, M + 4, {size: 12, font: 'B', align: 'right', valign: 'middle'});
  if (pg._sub) pg.text(pg._sub, PW - M, M + 10, {size: 9, color: SH.gray, align: 'right', valign: 'middle'});
  pg.line([M, M + 14], [PW - M, M + 14], {color: '#999', w: 0.3});
  pg.line([M, PH - M - 4], [PW - M, PH - M - 4], {color: '#bbb', w: 0.2});
  pg.text('Stand ' + S.date + (o.by ? ' · aufgemessen von ' + o.by : '') + ' · MessApp ' + APP_VERSION + ' · lichte Maße in m · ~ = geschätzt (nicht gemessen), kursiv = berechnet', M, PH - M, {size: 7, color: SH.gray, valign: 'middle'});
  pg.text('Seite ' + i + ' / ' + n, PW - M, PH - M, {size: 7, color: SH.gray, align: 'right', valign: 'middle'});
}

/* ---------- Plan ---------- */
function sheetPlanPage(S, f) {
  const rooms = P.rooms.filter(r => r.floor === f.id && !r.hidden);
  const notes = P.notes.filter(nt => (nt.floor || P.floors[0].id) === f.id && !nt.sec);
  // Extent (with wall thickness and notes)
  const pts = [];
  rooms.forEach(r => { const sol = solveRoom(r); bandPoly(sol.pts, r.walls.map((w, i) => wallT(r, i))).forEach(p => pts.push(p)); });
  notes.forEach(nt => { if (nt.type === 'text' && nt.p) pts.push(nt.p); else (nt.pts || []).forEach(p => pts.push(p)); });
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const wb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], ww = Math.max(wb[2] - wb[0], 0.5), wh = Math.max(wb[3] - wb[1], 0.5);
  const box = {x: S.M, y: S.top + 2, w: S.PW - 2 * S.M, h: S.PH - S.top - S.bot - 14}, pad = 14;
  const fits = den => ww * 1000 / den <= box.w - 2 * pad && wh * 1000 / den <= box.h - 2 * pad;
  let den = S.o.scale !== 'auto' && fits(+S.o.scale) ? +S.o.scale : SHEET_SCALES.find(fits);
  if (S.o.scale !== 'auto' && den !== +S.o.scale) S.notes.push('Geschoss ' + f.name + ' passt nicht in 1:' + S.o.scale + ', daher 1:' + (den || '…') + '.');
  let nonStd = false;
  if (!den) { den = Math.ceil(Math.max(ww * 1000 / (box.w - 2 * pad), wh * 1000 / (box.h - 2 * pad)) / 10) * 10; nonStd = true; }
  const k = 1000 / den, wc = [(wb[0] + wb[2]) / 2, (wb[1] + wb[3]) / 2], pc = [box.x + box.w / 2, box.y + box.h / 2];
  const T = p => [pc[0] + (p[0] - wc[0]) * k, pc[1] - (p[1] - wc[1]) * k];
  const sum = rooms.reduce((a, r) => a + solveRoom(r).area, 0);
  const pg = sheetPage(S, 'Grundriss ' + (f.name || 'Geschoss'), 'M 1:' + den + (nonStd ? ' (verkleinert)' : '') + ' · ' + rooms.length + ' Räume · ' + pdfA(sum) + ' m² Grundfläche');
  rooms.forEach(r => sheetRoomBase(pg, r, T, k));
  voidsAbove(f.id).forEach(v => {   // Void: floor openings in the storey above (0.8)
    const F = v.F.map(T), c = T(polyCentroidA(v.F));
    pg.polygon(F, {color: '#c2255c', w: 0.25, dash: [0.8, 0.8]});
    if (F.length === 4) { pg.line(F[0], F[2], {color: '#c2255c', w: 0.12, dash: [0.8, 0.8]}); pg.line(F[1], F[3], {color: '#c2255c', w: 0.12, dash: [0.8, 0.8]}); }
    pg.text('Luftraum', c[0], c[1], {size: 6.5, font: 'B', color: '#c2255c', align: 'center', valign: 'middle', bg: '#fff', pad: 0.4});
  });
  rooms.forEach(r => sheetRoomLabels(pg, r, T, k));
  notes.forEach(nt => {
    if (nt.type === 'text') String(nt.text || '').split('\n').forEach((l, j) => pg.text(l, T(nt.p)[0], T(nt.p)[1] + j * 3.6, {size: 8, font: 'B', color: SH.note, valign: 'top'}));
    else if (nt.pts && nt.pts.length > 1) pg.polyline(nt.pts.map(T), {color: nt.color || SH.note, w: 0.3});
  });
  // Scale bar and legend
  const y0 = sheetScaleBar(S, pg, den, k);
  if (rooms.some(r => roomRoof(r).sloped)) sheetHlLegend(S, pg, y0, [1, 1.5, 2]);
}
function sheetScaleBar(S, pg, den, k) {
  const y0 = S.PH - S.bot - 9, x0 = S.M;
  const unit = den <= 50 ? 0.5 : den <= 100 ? 1 : den <= 250 ? 2 : 5, nSeg = 4;
  for (let i = 0; i < nSeg; i++) pg.polygon([[x0 + i * unit * k, y0], [x0 + (i + 1) * unit * k, y0], [x0 + (i + 1) * unit * k, y0 + 1.6], [x0 + i * unit * k, y0 + 1.6]], {fill: i % 2 ? '#fff' : '#333', color: '#333', w: 0.15});
  for (let i = 0; i <= nSeg; i++) pg.text(fmt(i * unit, unit < 1 ? 1 : 0), x0 + i * unit * k, y0 + 4.2, {size: 6.5, align: 'center', valign: 'middle'});
  pg.text('m   M 1:' + den + ' (' + S.o.paper + ')', x0 + nSeg * unit * k + 4, y0 + 0.9, {size: 7, valign: 'middle'});
  return y0;
}
function sheetHlLegend(S, pg, y0, hs) {
  let lx = S.PW - S.M - 34 - hs.length * 19;
  pg.text('Lichte Höhe unter Schrägen:', lx, y0 + 0.9, {size: 7, valign: 'middle', color: SH.gray}); lx += 34;
  hs.forEach(h => { pg.line([lx, y0 + 0.9], [lx + 7, y0 + 0.9], {color: SH.hl[h], w: 0.35, dash: [1.4, 0.8]}); pg.text(fmt(h, 1) + ' m', lx + 8.5, y0 + 0.9, {size: 7, valign: 'middle'}); lx += 19; });
}
function sheetRoomBase(pg, r, T, k) {
  const sol = solveRoom(r), pts = sol.pts, n = pts.length, offs = r.walls.map((w, i) => wallT(r, i));
  const S2 = pts.map(T), outer = bandPoly(pts, offs).map(T);
  // Wall band
  pg.save().fillColor(SH.band); pg.path(outer, true); pg.path(S2.slice().reverse(), true); pg.doFill(true); pg.restore();
  // Openings
  r.openings.forEach(o => {
    if (o.type === 'roofwin') { const Q = roofWinGeom(r, o).Q.map(T); pg.polygon(Q, {fill: '#4dabf7', alpha: 0.15}); pg.polygon(Q, {color: '#1c7ed6', w: 0.3, dash: [1.2, 0.6]}); pg.line(Q[0], Q[2], {color: '#1c7ed6', w: 0.15}); return; }   // Roof windows (0.7)
    const sp = openingSpan(r, o), g = sp.g, t = wallT(r, o.wall);
    const a = g.at(Math.max(sp.s0, 0)), b = g.at(Math.min(sp.s1, g.L)), out = g.n, inw = mul(out, -1);
    const A = T(a), B = T(b), Ao = T(add(a, mul(out, t))), Bo = T(add(b, mul(out, t)));
    if (o.type !== 'dormer') { pg.polygon([A, B, Bo, Ao], {fill: '#fff'}); pg.line(A, Ao, {color: SH.ink, w: 0.25}); pg.line(B, Bo, {color: SH.ink, w: 0.25}); }
    if (o.type === 'window') [0.4, 0.6].forEach(fr => pg.line(T(add(a, mul(out, t * fr))), T(add(b, mul(out, t * fr))), {color: SH.ink, w: 0.2}));
    else if (o.type === 'door' && sp.linked) pg.line(A, B, {color: SH.ink, w: 0.18, dash: [0.8, 0.8]});
    else if (o.type === 'door') {
      const w = sp.w, hingeA = (o.hinge || 'a') === 'a', outw = o.swing === 'out', base = outw ? t : 0;
      const H = add(hingeA ? a : b, mul(out, base)), F = add(hingeA ? b : a, mul(out, base)), Lf = add(H, mul(outw ? out : inw, w));
      const Hs = T(H), Fs = T(F), Ls = T(Lf);
      pg.line(Hs, Ls, {color: SH.ink, w: 0.3});
      const a0 = Math.atan2(Fs[1] - Hs[1], Fs[0] - Hs[0]), a1 = Math.atan2(Ls[1] - Hs[1], Ls[0] - Hs[0]);
      let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      pg.save().stroke(SH.ink).lw(0.15).dash([0.8, 0.8]); pg.arc(Hs[0], Hs[1], w * k, a0, a0 + da).doStroke(); pg.restore();
    } else if (o.type === 'dormer') {
      const dg = dormerGeom(r, o), c1 = T(add(a, mul(inw, dg.xg))), c2 = T(add(b, mul(inw, dg.xg)));
      pg.polygon([A, B, c2, c1], {fill: '#a0522d', alpha: 0.12});
      pg.polygon([A, B, c2, c1], {color: '#a0522d', w: 0.3, dash: [1.6, 0.8]});
    }
  });
  // Built-ins (0.7): walls and columns grey, floor openings crossed, slopes green with arrow
  (r.parts || []).forEach(pt => {
    if (!(pt.wall < r.walls.length)) return;
    const F = partGeom(r, pt).F.map(T);
    if (pt.kind === 'wall' || pt.kind === 'col') { pg.polygon(F, {fill: SH.band}); pg.polygon(F, {color: SH.ink, w: 0.3}); if (pt.kind === 'col') { pg.line(F[0], F[2], {color: SH.ink, w: 0.15}); pg.line(F[1], F[3], {color: SH.ink, w: 0.15}); } }
    else if (pt.kind === 'obj') { const pv = partVals(pt); pg.polygon(F, {fill: '#0b7285', alpha: 0.1}); pg.polygon(F, Object.assign({color: '#0b7285', w: 0.3}, pv.zb > 0.005 ? {dash: [1.6, 0.8]} : {})); const c = polyCentroidA(F); pg.text(partName(r, pt), c[0], c[1], {size: 5.5, font: 'B', align: 'center', valign: 'middle', color: '#0b7285', bg: '#fff', pad: 0.3}); }
    else if (pt.kind === 'void') { pg.polygon(F, {color: '#c2255c', w: 0.3, dash: [1.4, 0.7]}); pg.line(F[0], F[2], {color: '#c2255c', w: 0.15, dash: [1.4, 0.7]}); pg.line(F[1], F[3], {color: '#c2255c', w: 0.15, dash: [1.4, 0.7]}); }
    else { pg.polygon(F, {fill: '#2b8a3e', alpha: 0.08}); pg.polygon(F, {color: '#2b8a3e', w: 0.3, dash: [2, 0.6, 0.4, 0.6]}); const pv = partVals(pt), lo = pv.z0 <= pv.z1; pg.line(lerp(F[lo ? 0 : 1], F[lo ? 3 : 2], .5), lerp(F[lo ? 1 : 0], F[lo ? 2 : 3], .5), {color: '#2b8a3e', w: 0.25}); }
  });
  // Height lines and purlins
  const rf = roomRoof(r);
  if (rf.sloped) [1, 1.5, 2].forEach(h => heightLines(r, h).forEach(([p, q]) => pg.line(T(p), T(q), {color: SH.hl[h], w: 0.3, dash: [1.4, 0.8]})));
  rf.strips.forEach(st => {   // Purlins: edges of the underside dash-dotted, name and underside (as in the app)
    let best = null;
    [st.d0, st.d1].forEach((dd, j) => {
      const L = stripLine(rf.base, st.inw, st.c + dd);
      segInside(L.a, L.b, rf.base).forEach(([p, q]) => {
        pg.line(T(p), T(q), {color: SH.beam, w: 0.3, dash: [2.4, 0.8, 0.4, 0.8]});
        if (j === 1 && (!best || dist(p, q) > dist(best[0], best[1]))) best = [p, q];
      });
    });
    if (best && dist(best[0], best[1]) * k > 18) {
      const A = T(best[0]), B = T(best[1]), m = lerp(A, B, .5), iw = [st.inw[0], -st.inw[1]];
      pg.text(beamName(r, sheetBeam(r, st.bm)) + ' UK ' + (st.est.z ? '~' + fmt(st.z, 2) : pdfM(st.z)), m[0] + iw[0] * 1.8, m[1] + iw[1] * 1.8, {size: 6, font: st.est.z ? 'I' : 'B', color: SH.beam, align: 'center', valign: 'middle', rot: readableRot(B[0] - A[0], B[1] - A[1]), bg: '#fff', pad: 0.3});
    }
  });
  (rf.kehl || []).forEach(kg => {   // Cross beams, e.g. collar beams (0.8)
    let best = null;
    kg.runs.forEach(rn => {
      const F = rn.F.map(T);
      pg.line(F[0], F[3], {color: SH.beam, w: 0.3, dash: [2.4, 0.8, 0.4, 0.8]}); pg.line(F[1], F[2], {color: SH.beam, w: 0.3, dash: [2.4, 0.8, 0.4, 0.8]});
      if (!best || rn.d1 - rn.d0 > best.d1 - best.d0) best = rn;
    });
    if (best && (best.d1 - best.d0) * k > 18) {
      const A = T(lerp(best.F[0], best.F[1], .5)), B = T(lerp(best.F[3], best.F[2], .5)), m = lerp(A, B, .5), n2 = norm([B[1] - A[1], A[0] - B[0]]), o = kg.kv.b * k / 2 + 1.8;
      pg.text(beamName(r, sheetBeam(r, kg.bm)) + ' UK ' + (kg.est.z ? '~' + fmt(kg.z, 2) : pdfM(kg.z)), m[0] + n2[0] * o, m[1] + n2[1] * o, {size: 6, font: kg.est.z ? 'I' : 'B', color: SH.beam, align: 'center', valign: 'middle', rot: readableRot(B[0] - A[0], B[1] - A[1]), bg: '#fff', pad: 0.3});
    }
  });
  // Outlines
  pg.polygon(outer, {color: '#8a857b', w: 0.15});
  pg.polygon(S2, {color: SH.ink, w: 0.4});
  // Diagonals
  r.diags.forEach(d => { if (d.a < n && d.b < n) pg.line(S2[d.a], S2[d.b], {color: '#5c7cfa', w: 0.2, dash: [1.2, 0.8]}); });
  // Section lines
  r.sections.forEach(s => {
    const ln = sectionLine(r, s); if (!ln) return;
    const col = SEC_COLORS[sectionIndex(s) % SEC_COLORS.length], A = T(ln.S), B = T(ln.E);
    pg.line(A, B, {color: col, w: 0.35, dash: [3, 0.8, 0.5, 0.8]});
    const v = rot(ln.u, Math.PI / 2), h = norm([v[0], -v[1]]), wv = [-h[1], h[0]];   // Viewing direction as in the app
    [A, B].forEach(p => {
      const q = [p[0] + h[0] * 3.2, p[1] + h[1] * 3.2];
      pg.line(p, q, {color: col, w: 0.35});
      pg.polygon([[q[0] + h[0] * 1.2, q[1] + h[1] * 1.2], [q[0] + wv[0] * 0.9, q[1] + wv[1] * 0.9], [q[0] - wv[0] * 0.9, q[1] - wv[1] * 0.9]], {fill: col});
    });
    const u = norm(sub(B, A));
    [[A, -1], [B, 1]].forEach(([p, sg]) => pg.text(s.name, p[0] + u[0] * 3.5 * sg, p[1] + u[1] * 3.5 * sg, {size: 7.5, font: 'B', color: '#fff', bg: col, align: 'center', valign: 'middle'}));
  });
}
function sheetRoomLabels(pg, r, T, k) {
  const sol = solveRoom(r), pts = sol.pts, n = pts.length;
  // Wall dimensions inside along the wall
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], A = T(a), B = T(b);
    if (dist(A, B) < 7) continue;
    const inN = mul(outN(norm(sub(b, a))), -1), q = [inN[0], -inN[1]], m = lerp(A, B, freeSpot(r, i, sol.lens[i]));
    const lt = wallLabelText(r, sol, i), txt = lt.t.replace('🔒', '');
    pg.text(lt.st === 'est' ? txt.replace('≈', '~') : txt, m[0] + q[0] * 2.6, m[1] + q[1] * 2.6, {size: 7, font: lt.st === 'meas' ? 'B' : 'I', color: lt.st === 'est' ? SH.est : SH.ink, align: 'center', valign: 'middle', rot: readableRot(B[0] - A[0], B[1] - A[1]), bg: '#fff', pad: 0.35});
  }
  // Diagonals
  r.diags.forEach(d => {
    if (d.a >= n || d.b >= n) return;
    const A = T(pts[d.a]), B = T(pts[d.b]), m = lerp(A, B, .5), v = mv(d.len);
    pg.text(v != null ? pdfM(v) : '?', m[0], m[1], {size: 6.5, color: '#364fc7', align: 'center', valign: 'middle', rot: readableRot(B[0] - A[0], B[1] - A[1]), bg: '#fff', pad: 0.4});
  });
  // Openings: width / height, sill, locked distance to the corner
  r.openings.forEach(o => {
    const sp = openingSpan(r, o), g = sp.g, t = wallT(r, o.wall), out = g.n, inw = mul(out, -1);
    const a = g.at(Math.max(sp.s0, 0)), b = g.at(Math.min(sp.s1, g.L)), A = T(a), B = T(b), rot = readableRot(B[0] - A[0], B[1] - A[1]);
    const ob = linkedOf(r, o) || o, val = (m, e) => mv(m) != null ? pdfM(mv(m)) : '~' + fmt(e, 2);
    const q = [inw[0], -inw[1]], qo = [out[0], -out[1]], mid = lerp(A, B, .5), tt = t * k;
    if (o.type === 'roofwin') {   // Roof windows: width / length, lower edge (0.7)
      const rg = roofWinGeom(r, o), Q = rg.Q.map(T), c = lerp(lerp(Q[0], Q[1], .5), lerp(Q[2], Q[3], .5), .5);
      pg.text('DFF ' + val(ob.w, sp.w) + ' / ' + val(ob.h, EST.roofwin[1]), c[0], c[1] - 1.4, {size: 5.5, color: SH.blue, align: 'center', valign: 'middle', rot, font: mv(ob.w) != null ? 'B' : 'I'});
      pg.text('UK ' + val(ob.sill, rg.z0), c[0], c[1] + 1.6, {size: 5.5, color: SH.blue, align: 'center', valign: 'middle', rot, font: mv(ob.sill) != null ? 'H' : 'I'});
    } else if (o.type === 'dormer') {
      const dg = dormerGeom(r, o), c = T(add(lerp(a, b, .5), mul(inw, dg.xg * 0.62)));
      pg.text('Gaube ' + val(ob.w, sp.w), c[0], c[1], {size: 6.5, font: 'B', color: '#a0522d', align: 'center', valign: 'middle', rot});
    } else if (!sp.linked || o.type !== 'door') {
      const e = EST[o.type] || [sp.w, 2, 0];
      // Windows: width/height and sill outside the wall, doors: inside
      const txt = val(ob.w, sp.w) + ' / ' + val(ob.h, e[1]), win = o.type === 'window', d1 = win ? -(tt + 2.6) : 6.2, d2 = win ? -(tt + 5.2) : 9;
      const pos = d => [mid[0] + q[0] * d, mid[1] + q[1] * d];
      pg.text(txt, ...pos(d1), {size: 6, color: SH.blue, align: 'center', valign: 'middle', rot, font: mv(ob.w) != null ? 'B' : 'I'});
      if (win) pg.text('BRH ' + val(ob.sill, e[2]), ...pos(d2), {size: 6, color: SH.blue, align: 'center', valign: 'middle', rot, font: mv(ob.sill) != null ? 'H' : 'I'});
    }
    if (sp.locked) {
      const p0 = o.pos.ref === 'a' ? g.at(0) : g.at(g.L), p1 = o.pos.ref === 'a' ? a : b, off = t + 2.5 / k;
      const P0 = T(add(p0, mul(out, off))), P1 = T(add(p1, mul(out, off)));
      if (dist(P0, P1) > 3) {
        pg.line(P0, P1, {color: SH.blue, w: 0.15});
        const nn = norm(sub(P1, P0)), tk = [(nn[0] + nn[1]) * 0.7, (nn[1] - nn[0]) * 0.7];
        [P0, P1].forEach(p => pg.line([p[0] - tk[0], p[1] - tk[1]], [p[0] + tk[0], p[1] + tk[1]], {color: SH.blue, w: 0.25}));
        const mm = lerp(P0, P1, .5);
        pg.text(pdfM(mv(o.pos.d)), mm[0] + qo[0] * 1.6, mm[1] + qo[1] * 1.6, {size: 6, color: SH.blue, align: 'center', valign: 'middle', rot: readableRot(P1[0] - P0[0], P1[1] - P0[1])});
      }
    }
  });
  // Wall thickness to the neighbouring room
  if (r.dock && r.dock.wall < n) {
    const i = r.dock.wall, a = pts[i], b = pts[(i + 1) % n], o = outN(norm(sub(b, a))), t = wallT(r, i), m = T(add(lerp(a, b, .5), mul(o, t / 2)));
    if (t * k > 2.2) pg.text(fmt(t * 100, 1).replace(/,0$/, ''), m[0], m[1], {size: 5.5, color: '#555', align: 'center', valign: 'middle', rot: readableRot(T(b)[0] - T(a)[0], T(b)[1] - T(a)[1])});
  }
  // Room name, area, living area, height
  const rf = roomRoof(r), c = T(polyCentroid(pts)), e = rf.est ? '~' : '';
  const net = rf.ded && rf.ded.area > 1e-4;   // Built-ins deducted (0.7)
  const lines = [[(r.nr ? r.nr + ' ' : '') + (r.name || 'Raum') + (r.outside ? ' (außen)' : ''), 9, 'B'], [pdfA(net ? rf.area : sol.area) + ' m²' + (net ? ' netto' : ''), 7.5, 'H']];
  if (rf.sloped || r.outside || net) lines.push(['Wfl. ' + e + pdfA(rf.woflv) + ' m² (WoFlV' + (r.outside ? ', ' + ((r.outF || 0.25) === 0.5 ? '1/2' : '1/4') : '') + ')', 6.5, 'H']);
  if (!r.outside && !rf.sloped) lines.push(['LH ' + (mv(r.h) != null ? fmt(mv(r.h), 2) : '~' + fmt(roomH(r), 2)) + ' m', 6.5, 'H']);
  if (mv(r.fz) != null) { const dz = roomDz(r); lines.push(['FB ' + (dz >= 0 ? '+' : '−') + fmt(Math.abs(dz), 3) + ' m (zu ' + (floorOf(r).name || 'Geschoss') + ')', 6, 'B', '#5f3dc4']); }   // Split level (0.8)
  const st = typeof roomStatus === 'function' ? roomStatus(r) : null;
  if (st && (st.level === 'err' || st.level === 'warn')) lines.push(['Raum schließt nicht', 6, 'I', '#c92a2a']);
  const rph = (P.photos || []).filter(ph => ph.pdf !== false && ph.room === r.id && !ph.sec && !(ph.wall != null && ph.wall < n)).sort((a, b) => a.n - b.n);
  if (rph.length) lines.push([(rph.length > 1 ? 'Fotos ' : 'Foto ') + rph.map(ph => 'F' + ph.n).join(', '), 6, 'B', PH_COL]);
  const h0 = c[1] - (lines.length - 1) * 1.9;
  const bw = Math.max(...lines.map(l => pdfTextWidth(l[0], l[1], l[2]))) + 3;
  pg.polygon([[c[0] - bw / 2, h0 - 3.4], [c[0] + bw / 2, h0 - 3.4], [c[0] + bw / 2, h0 + (lines.length - 1) * 3.8 + 2], [c[0] - bw / 2, h0 + (lines.length - 1) * 3.8 + 2]], {fill: '#fff', alpha: 0.85});
  lines.forEach((l, j) => pg.text(l[0], c[0], h0 + j * 3.8, {size: l[1], font: l[2], align: 'center', valign: 'middle', color: l[3] || SH.ink}));
  // Photos on walls: label in the wall band where there is no opening (dimensions are inside, window dimensions outside)
  const byWall = new Map();
  (P.photos || []).filter(ph => ph.pdf !== false && ph.room === r.id && !ph.sec && ph.wall != null && ph.wall < n).sort((a, b) => a.n - b.n)
    .forEach(ph => { if (!byWall.has(ph.wall)) byWall.set(ph.wall, []); byWall.get(ph.wall).push('F' + ph.n); });
  byWall.forEach((ids, i) => {
    const g = wallGeom(r, i), t = wallT(r, i), txt = ids.join(', '), half = (pdfTextWidth(txt, 5.5, 'B') / 2 + 1) / k;
    const busy = r.openings.filter(o => o.wall === i).map(o => openingSpan(r, o));
    const sAt = [0.5, 0.25, 0.75, 0.12, 0.88].map(f => f * g.L).find(sv => sv - half > 0.05 && sv + half < g.L - 0.05 && !busy.some(sp => sv + half > sp.s0 - 0.05 && sv - half < sp.s1 + 0.05));
    const m = T(add(g.at(sAt != null ? sAt : g.L / 2), mul(g.n, sAt != null ? t / 2 : t + 2.2 / k)));
    pg.text(txt, m[0], m[1], {size: 5.5, font: 'B', color: '#fff', bg: PH_COL, pad: 0.4, align: 'center', valign: 'middle', rot: readableRot(T(g.b)[0] - T(g.a)[0], T(g.b)[1] - T(g.a)[1])});
  });
}

/* ---------- Sections (true section from sectionProfile, as in the app) ---------- */
function sheetSections(S, floors) {
  const list = [];
  floors.forEach(f => P.rooms.filter(r => r.floor === f.id && !r.hidden).forEach(r => r.sections.forEach(s => { const pr = sectionProfile(r, s); if (pr) list.push({f, r, s, pr}); else S.notes.push('Schnitt ' + s.name + ' trifft keine Wand und fehlt.'); })));
  if (!list.length) return;
  const {M, PW, PH} = S, area = {x: M, y: S.top + 2, w: PW - 2 * M, h: PH - S.top - S.bot - 14};
  const MT = 16, MB = 11, GAP = 6;   // Top/bottom margins in mm for labels
  list.forEach(it => {
    const {r, pr} = it, E = pr.ends;
    const thick = k => { const t = wallT(r, E[k].wall); return Math.min(t / E[k].cos, 3 * t); };   // a wall cut at an angle looks thicker
    it.tL = thick('L'); it.tR = thick('R');
    it.notes = P.notes.filter(nt => nt.sec === it.s.id);
    const ops = sectionOpenings(r, it.s, pr.ln);   // room at the sides for window dimensions only where there are some
    it.ML = ops.some(op => op.k === 'L') ? 24 : 10; it.MR = ops.some(op => op.k === 'R') ? 24 : 10;
    const bd = roofBand(r, pr, it.tL, it.tR), xs = [-it.tL, pr.W + it.tR], zs = [-0.22, Math.max(pr.maxZ, 1), ...(bd ? bd.outer.map(q => q[1]) : [])];
    it.notes.forEach(nt => (nt.type === 'text' ? [nt.p] : nt.pts || []).forEach(p => { if (p) { xs.push(p[0]); zs.push(p[1]); } }));
    it.x0 = Math.min(...xs); it.x1 = Math.max(...xs); it.z0 = Math.min(...zs); it.z1 = Math.max(...zs);
  });
  const size = (it, k) => [(it.x1 - it.x0) * k + it.ML + it.MR, (it.z1 - it.z0) * k + MT + MB];
  const fitsAll = den => list.every(it => { const [w, h] = size(it, 1000 / den); return w <= area.w && h <= area.h; });
  const pref = S.o.scale !== 'auto' && +S.o.scale >= 50 ? +S.o.scale : 50;
  let den = [pref, ...SHEET_SCALES.filter(d => d > pref)].find(fitsAll), nonStd = false;
  if (!den) {
    const kMax = Math.min(...list.map(it => Math.min((area.w - it.ML - it.MR) / (it.x1 - it.x0), (area.h - MT - MB) / (it.z1 - it.z0))));
    den = Math.ceil(1000 / kMax / 10) * 10; nonStd = true;
  }
  if (S.o.scale !== 'auto' && den !== +S.o.scale) S.notes.push('Schnitte im Maßstab 1:' + den + '.');
  const k = 1000 / den, sub = 'M 1:' + den + (nonStd ? ' (verkleinert)' : '') + ' · ' + list.length + ' Schnitt' + (list.length > 1 ? 'e' : '') + ' · Blick in Pfeilrichtung';
  let pg = null, cx = 0, cy = 0, rowH = 0;
  const newPage = () => {
    pg = sheetPage(S, 'Schnitte', sub); cx = area.x; cy = area.y; rowH = 0;
    const y0 = sheetScaleBar(S, pg, den, k);
    sheetHlLegend(S, pg, y0, [1, 2]);
  };
  list.forEach(it => {
    const [w, h] = size(it, k);
    if (!pg) newPage();
    if (cx > area.x && cx + w > area.x + area.w + 0.01) { cx = area.x; cy += rowH + GAP; rowH = 0; }
    if (cy > area.y && cy + h > area.y + area.h + 0.01) newPage();
    sheetSection(pg, it, cx, cy, k, it.ML, MT);
    cx += w + GAP; rowH = Math.max(rowH, h);
  });
}
function sheetSection(pg, it, bx, by, k, ML, MT) {
  const {r, s, pr, f, tL, tR} = it, {W, ln, rf} = pr, E = pr.ends;
  const col = SEC_COLORS[sectionIndex(s) % SEC_COLORS.length];
  const X = t => bx + ML + (t - it.x0) * k, Z = z => by + MT + (it.z1 - z) * k, pt = p => [X(p[0]), Z(p[1])];
  const vt = (v, e) => e ? '~' + fmt(v, 2) : pdfM(v), at = (v, e) => (e ? '~' : '') + fmt(v, 1) + '°';
  // Title
  const t1 = s.name + ' · ' + (r.nr ? r.nr + ' ' : '') + (r.name || 'Raum') + (P.floors.length > 1 ? ' (' + (f.name || 'Geschoss') + ')' : '');
  const w1 = pg.text(t1, bx, by + 3, {size: 9, font: 'B', valign: 'middle', color: col});
  const sph = secPhotos(s.id).filter(ph => ph.pdf !== false).sort((a, b) => a.n - b.n);
  const w2 = pg.text('von Wand ' + wallName(r, s.wall) + ' bis Wand ' + wallName(r, ln.wallEnd), bx + w1 + 3, by + 3, {size: 7.5, valign: 'middle', color: SH.gray});
  if (sph.length) pg.text((sph.length > 1 ? 'Fotos ' : 'Foto ') + sph.map(ph => 'F' + ph.n).join(', '), bx + w1 + w2 + 6, by + 3, {size: 6.5, font: 'B', color: '#fff', bg: PH_COL, pad: 0.5, valign: 'middle'});
  // Label that avoids labels already placed
  const placed = [];
  const lab = (txt, x, y, o = {}) => {
    const size = o.size || 6.5, font = o.est ? 'I' : (o.font || 'B'), w = pdfTextWidth(txt, size, font) + 1, h = size * 0.3528 + 1;
    const x0 = o.align === 'left' ? x - 0.5 : o.align === 'right' ? x - w + 0.5 : x - w / 2;
    const hit = yy => placed.some(q => x0 < q[2] && x0 + w > q[0] && yy - h / 2 < q[3] && yy + h / 2 > q[1]);
    const dy = [0, -h, h, -2 * h, 2 * h, -3 * h].find(d => !hit(y + d)); if (dy) y += dy;
    placed.push([x0, y - h / 2, x0 + w, y + h / 2]);
    pg.text(txt, x, y, {size, font, align: o.align || 'center', valign: 'middle', color: o.est ? SH.est : (o.color || SH.blue), bg: '#fff', pad: 0.3});
  };
  const dimV = (t, z0, z1, txt, e, fr = 0.5, side = 1) => {
    const xx = X(t), a = Z(z0), b = Z(z1);
    pg.line([xx, a], [xx, b], {color: SH.blue, w: 0.2});
    [a, b].forEach(y => pg.line([xx - 1, y], [xx + 1, y], {color: SH.blue, w: 0.2}));
    lab(txt, xx + 1.4 * side, a + (b - a) * fr, {est: e, align: side > 0 ? 'left' : 'right'});
  };
  const dimH = (t0, t1, z, txt, e, below) => {
    const a = X(clamp(Math.min(t0, t1), -1, W + 1)), b = X(clamp(Math.max(t0, t1), -1, W + 1)), y = Z(z);
    pg.line([a, y], [b, y], {color: SH.beam, w: 0.2});
    [a, b].forEach(x => pg.line([x - 0.7, y + 0.7], [x + 0.7, y - 0.7], {color: SH.beam, w: 0.25}));
    lab(txt, (a + b) / 2, y + (below ? 2.4 : -2.2), {est: e, color: SH.beam, size: 6});
  };
  // Floor
  pg.polygon([[X(-tL - 0.3), Z(0)], [X(W + tR + 0.3), Z(0)], [X(W + tR + 0.3), Z(-0.22)], [X(-tL - 0.3), Z(-0.22)]], {fill: '#e7e3db'});
  pg.line([X(-tL - 0.3), Z(0)], [X(W + tR + 0.3), Z(0)], {color: SH.ink, w: 0.5});
  // Room
  pg.polygon(pr.pts.map(pt), {fill: '#fffdf9'});
  pg.polygon(pr.pts.map(pt), {fill: col, alpha: 0.06});
  // Height lines 1 m and 2 m (limits according to WoFlV)
  const ops = sectionOpenings(r, s, ln), hlLeft = !ops.some(op => op.k === 'L');
  [1, 2].forEach(h => {
    if (pr.maxZ <= h) return;
    pg.line([X(0), Z(h)], [X(W), Z(h)], {color: SH.hl[h], w: 0.2, dash: [1.4, 0.8]});
    if (hlLeft) pg.text(fmt(h, 1) + ' m', X(-tL) - 1.2, Z(h), {size: 6, color: SH.hl[h], align: 'right', valign: 'middle'});
    else pg.text(fmt(h, 1) + ' m', X(W + tR) + 1.2, Z(h), {size: 6, color: SH.hl[h], valign: 'middle'});
  });
  // Dormers: area above the main roof, main roof dashed
  pr.dormers.forEach(q => {
    pg.polygon(q.map(pt), {fill: DORMER_COL, alpha: 0.12});
    const ta = Math.min(...q.map(v => v[0])), tb = Math.max(...q.map(v => v[0])), lm = segsToLine(clipSegs(pr.profM, ta, tb));
    if (lm.length > 1) pg.polyline(lm.map(pt), {color: '#b08968', w: 0.25, dash: [1.2, 0.8]});
  });
  // Roof thickness (0.8): band above roof and ceiling
  const band = roofBand(r, pr, tL, tR);
  if (band) { pg.polygon(band.poly.map(pt), {fill: '#ddd6c8'}); pg.polyline(band.outer.map(pt), {color: '#8a8478', w: 0.25}); }
  roofWinSection(r, pr).forEach(({o, quads}) => quads.forEach(q => { pg.polygon(q.map(pt), {fill: '#4dabf7', alpha: 0.4}); pg.polygon(q.map(pt), {color: '#1c7ed6', w: 0.25}); }));   // Roof windows in the roof thickness
  // cut walls
  const hL = pr.pts[1][1], hR = pr.pts[pr.pts.length - 2][1];
  [[-tL, tL, hL], [W, tR, hR]].forEach(([xa, tw, hh]) => pg.polygon([[X(xa), Z(hh)], [X(xa + tw), Z(hh)], [X(xa + tw), Z(0)], [X(xa), Z(0)]], {fill: '#9b958a'}));
  // Windows and doors in these walls, dimensions outside
  ops.forEach(op => {
    const L = op.k === 'L', xa = L ? -tL : W, tw = L ? tL : tR, z0 = op.sill, z1 = Math.min(op.sill + op.h, L ? hL : hR);
    if (z1 <= z0) return;
    const R4 = [[X(xa), Z(z1)], [X(xa + tw), Z(z1)], [X(xa + tw), Z(z0)], [X(xa), Z(z0)]];
    pg.polygon(R4, {fill: '#fff', color: op.type === 'window' ? '#1c7ed6' : SH.beam, w: 0.25});
    if (op.type === 'window') [-0.012, 0.012].forEach(dx => pg.line([X(xa + tw / 2 + dx), Z(z0)], [X(xa + tw / 2 + dx), Z(z1)], {color: '#1c7ed6', w: 0.15}));
    else pg.line([X(xa + tw / 2), Z(z0)], [X(xa + tw / 2), Z(z1)], {color: SH.beam, w: 0.15, dash: [0.8, 0.6]});
    const xx = L ? X(-tL) - 2.5 : X(W + tR) + 2.5, side = L ? -1 : 1;
    const dim = (za, zb, txt, e) => {
      const a = Z(za), b = Z(zb);
      pg.line([xx, a], [xx, b], {color: SH.blue, w: 0.2});
      [a, b].forEach(y => pg.line([xx - 0.8, y], [xx + 0.8, y], {color: SH.blue, w: 0.2}));
      lab(txt, xx + side * 1.2, (a + b) / 2, {est: e, align: L ? 'right' : 'left', size: 6});
    };
    if (op.type === 'window' && op.sill > 0.01) dim(0, op.sill, 'BRH ' + vt(op.sill, op.est.sill), op.est.sill);
    dim(z0, z0 + op.h, openingName(r, op.o) + ' ' + vt(op.h, op.est.h), op.est.h);
  });
  // Purlins / beams in cross-section: timber with a cross
  pr.beams.forEach(bp => bp.polys.forEach(q0 => {
    const q = q0.map(pt), xs = q.map(v => v[0]), ys = q.map(v => v[1]);
    pg.polygon(q, {fill: '#eadfce'});
    pg.save(); pg.path(q, true); pg.clip();
    pg.line([Math.min(...xs), Math.max(...ys)], [Math.max(...xs), Math.min(...ys)], {color: '#b08968', w: 0.15});
    pg.line([Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], {color: '#b08968', w: 0.15});
    pg.restore();
    pg.polygon(q, {color: SH.beam, w: 0.3});
  }));
  // Ceiling (profile)
  pg.polyline(pr.pts.map(pt), {color: col, w: 0.6});
  // Knee wall or dormer wall at the ends
  ['L', 'R'].forEach(kk => {
    const e = E[kk], sg = kk === 'L' ? pr.prof0[0] : pr.prof0[pr.prof0.length - 1]; if (!sg || !e.rv) return;
    const o = segOwner(rf, sg.pl), dir = e.dir, xd = e.x0 + dir * Math.min(0.25, W / 6);
    if (o.kind === 'roof' && o.wall === e.wall && o.seg === 0) dimV(xd, 0, e.rv.hk, 'Kniestock ' + vt(e.rv.hk, e.rv.est.hk), e.rv.est.hk, 0.5, dir);
    else if (o.kind === 'dormer' && e.dormer && o.id === e.dormer.id) {
      const dv = dormerVals(e.dormer);
      dimV(xd, 0, dv.gh, openingName(r, e.dormer) + ' ' + vt(dv.gh, dv.est.gh), dv.est.gh, 0.5, dir);
      if (e.rv.hk < dv.gh - 0.05) { const C = pt([e.x0, e.rv.hk]); pg.save().fillColor('#b08968'); pg.circle(C[0], C[1], 0.6).doFill(); pg.restore(); lab('Kniestock ' + vt(e.rv.hk, e.rv.est.hk), C[0] + dir * 1.8, C[1] + 2.4, {est: e.rv.est.hk, align: dir > 0 ? 'left' : 'right', size: 6}); }
    }
  });
  // per segment: pitch, kink, ceiling, dormer roof
  const groups = new Map();
  pr.prof0.forEach(sg => { const o = segOwner(rf, sg.pl), key = ownKey(o) + '#' + (o.seg || 0); if (!groups.has(key)) groups.set(key, {o, list: []}); groups.get(key).list.push(sg); });
  const endWalls = [E.L.wall, E.R.wall];
  groups.forEach(({o, list}) => {
    const sg = list.reduce((m, x) => (x.t1 - x.t0) > (m.t1 - m.t0) ? x : m);
    if ((sg.t1 - sg.t0) * k < 3) return;
    if (o.kind === 'top') {
      const sl = r.walls.some(w => w.roof && w.roof.on);
      dimV((sg.t0 + sg.t1) / 2, 0, sg.z0, (sl ? 'Decke ' : 'Raumhöhe ') + vt(sg.z0, pr.topEst), pr.topEst, 0.5, 1);
      return;
    }
    let vals = null, pre = '';
    if (o.kind === 'roof') { const rv = roofVals(r, o.wall); if (!rv) return; vals = {segs: rv.segs, a: rv.a, aEst: rv.est.a}; }
    else if (o.kind === 'dormer') { const ob = r.openings.find(x => x.id === o.id); if (!ob) return; const dv = dormerVals(ob); vals = {segs: dv.segs, a: dv.ga, aEst: dv.est.ga, dormer: ob}; }
    else return;
    const j = o.seg || 0, kink = j > 0 && vals.segs[j - 1] ? vals.segs[j - 1].kink : null;
    const aVal = j === 0 ? vals.a : vals.segs[j] ? vals.segs[j].a : vals.a, aEst = j === 0 ? vals.aEst : kink ? mv(kink.a) == null : true;
    const m = (sg.z1 - sg.z0) / (sg.t1 - sg.t0), up = m >= 0, lo = up ? [sg.t0, sg.z0] : [sg.t1, sg.z1], dir = up ? 1 : -1, th = Math.atan(Math.abs(m));
    const oblique = o.kind === 'roof' && (!endWalls.includes(o.wall) || E[endWalls[0] === o.wall ? 'L' : 'R'].cos < 0.985);
    const txt = (vals.dormer && j === 0 ? 'Gaubendach ' : '') + at(aVal, aEst) + (oblique ? ' · Wand ' + wallName(r, o.wall) : '');
    const C = pt(lo), slen = Math.hypot(sg.t1 - sg.t0, sg.z1 - sg.z0) * k;
    if (th > 0.03 && slen > 8) {
      const R = Math.min(8, slen * 0.6);
      pg.save().stroke(SH.blue).lw(0.2); if (dir > 0) pg.arc(C[0], C[1], R, -th, 0); else pg.arc(C[0], C[1], R, Math.PI, Math.PI + th); pg.doStroke(); pg.restore();
      lab(txt, C[0] + dir * (R + 1.5) * Math.cos(th / 2), C[1] - (R + 0.8) * Math.sin(th / 2), {est: aEst, align: dir > 0 ? 'left' : 'right'});
    } else { const Mm = pt([(sg.t0 + sg.t1) / 2, (sg.z0 + sg.z1) / 2]); lab(txt, Mm[0], Mm[1] - 2.8, {est: aEst}); }
    if (kink) {
      const kz = vals.segs[j].z0;
      if (Math.abs(lo[1] - kz) < 2e-3) { const kd = kinkKey(kink) === 'd', ke = kd ? mv(kink.d) == null : mv(kink.z) == null; pg.save().fillColor(col); pg.circle(C[0], C[1], 0.7).doFill(); pg.restore(); lab(kd ? 'Knick ab ' + vt(vals.segs[j].d0, ke) : 'Knick ' + vt(kz, ke), C[0] - dir * 1.5, C[1] + 2.6, {est: ke, align: dir > 0 ? 'right' : 'left', size: 6}); }
    }
    if (vals.dormer && j === 0 && !(E.L.dormer && E.L.dormer.id === o.id) && !(E.R.dormer && E.R.dormer.id === o.id)) {
      const dv = dormerVals(vals.dormer), A = pt([sg.t0, sg.z0]);
      lab(openingName(r, vals.dormer) + ' Wand ' + vt(dv.gh, dv.est.gh), A[0], A[1] + 2.8, {est: dv.est.gh, color: DORMER_COL, size: 6});
    }
  });
  // Purlins: underside, distance from their wall, width
  pr.beams.forEach(bp => {
    const st = bp.st, bm = sheetBeam(r, bp.bm), nm = beamName(r, bm), bv = beamVals(bm);
    const wa = wallAlong(r, st.wall, ln), tOf = d => (d - wa.dS) / wa.k, tc = (bp.ta + bp.tb) / 2;
    dimV(tc, 0, st.z, nm + ' UK ' + vt(st.z, bv.est.z), bv.est.z, 0.3, 1);
    const zl = Math.max(0.15, st.z - 0.22);
    if (Math.abs(wa.k) > 0.05) {
      const tw = tOf(0);
      if (tw > -0.02 && tw < W + 0.02) dimH(tw, tOf(st.d0), zl, vt(bv.x, bv.est.x), bv.est.x, false);
      dimH(tOf(st.d0), tOf(st.d1), zl, vt(bv.b, bv.est.b), bv.est.b, true);
    }
    if (!bp.visible) lab(nm + ' liegt über der Decke', X(tc), Z(st.z) - 2.4, {color: '#c92a2a', font: 'H', size: 6});
  });
  // Built-ins in the section (0.8): interior walls and columns up to their height or the ceiling, floor openings dashed below the floor
  (r.parts || []).forEach(p0 => {
    if (p0.kind === 'slope' || !(p0.wall < r.walls.length)) return;
    const pgm = partGeom(r, p0);
    mergeIv(pgm.Fs.map(F => sectionHitT(pr.ln, W, F)).filter(Boolean)).forEach(([ta, tb]) => {
      if (p0.kind === 'void') { pg.polygon([[X(ta), Z(0)], [X(tb), Z(0)], [X(tb), Z(-0.22)], [X(ta), Z(-0.22)]], {fill: '#fff'}); pg.polygon([[X(ta), Z(0)], [X(tb), Z(0)], [X(tb), Z(-0.22)], [X(ta), Z(-0.22)]], {color: '#c2255c', w: 0.25, dash: [1, 0.6]}); return; }
      const zb = partZ0(pgm), zt = p0.kind === 'obj' && pgm.pv.h != null ? zb + pgm.pv.h : Math.min(pgm.pv.h != null ? zb + pgm.pv.h : Infinity, segsEval(pr.prof, (ta + tb) / 2)), z1 = isFinite(zt) ? zt : pr.maxZ, obj = p0.kind === 'obj';
      const q = [[X(ta), Z(zb)], [X(tb), Z(zb)], [X(tb), Z(z1)], [X(ta), Z(z1)]];
      if (obj) { pg.polygon(q, {fill: '#0b7285', alpha: 0.15}); pg.polygon(q, {color: '#0b7285', w: 0.3}); } else { pg.polygon(q, {fill: SH.band}); pg.polygon(q, {color: SH.ink, w: 0.3}); }
      if ((tb - ta) * k > 6) lab(partName(r, p0), X((ta + tb) / 2), Z((zb + z1) / 2), {size: 5.5, font: 'B', color: obj ? '#0b7285' : SH.ink});
    });
  });
  // Cross beams (collar beams, 0.8): cut lengthwise hatched, behind dashed, cut across with a cross
  kehlSection(r, pr).forEach(ks => {
    const bm = sheetBeam(r, ks.kg.bm), nm = beamName(r, bm), kv = ks.kg.kv;
    ks.polys.forEach(q0 => {
      const q = q0.map(pt);
      if (ks.kind === 'view') pg.polygon(q, {color: SH.beam, w: 0.2, dash: [1.2, 0.8]});
      else { pg.polygon(q, {fill: '#eadfce'}); pg.polygon(q, {color: SH.beam, w: 0.3}); if (ks.kind === 'cross') { const xs = q.map(v => v[0]), ys = q.map(v => v[1]); pg.line([Math.min(...xs), Math.max(...ys)], [Math.max(...xs), Math.min(...ys)], {color: '#b08968', w: 0.15}); pg.line([Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], {color: '#b08968', w: 0.15}); } }
    });
    if (ks.kind !== 'view') dimV(ks.tc, 0, ks.kg.z, nm + ' UK ' + vt(ks.kg.z, kv.est.z), kv.est.z, 0.3, 1);
  });
  // Width (from the plan)
  const yb = Z(-0.22) + 3.5;
  pg.line([X(0), yb], [X(W), yb], {color: '#555', w: 0.2});
  [0, W].forEach(x => pg.line([X(x), yb - 1.2], [X(x), yb + 1.2], {color: '#555', w: 0.2}));
  pg.text(pdfM(W) + ' (aus Grundriss)', X(W / 2), yb + 2.6, {size: 6.5, align: 'center', valign: 'middle', color: '#555'});
  // horizontal position of the kinks above the section
  const kx = pr.line0.filter(p => p[1] > 0 && p[0] > 1e-3 && p[0] < W - 1e-3).map(p => p[0]).filter((x, i, A) => i === 0 || x - A[i - 1] > 1e-3);
  if (kx.length) {
    const xs = [0, ...kx, W], yk = Z(band ? Math.max(pr.maxZ, ...band.outer.map(q => q[1])) : pr.maxZ) - 3;
    pg.line([X(0), yk], [X(W), yk], {color: '#b3ada3', w: 0.2});
    xs.forEach(x => pg.line([X(x), yk - 0.8], [X(x), yk + 0.8], {color: '#b3ada3', w: 0.2}));
    for (let i = 0; i < xs.length - 1; i++) if ((xs[i + 1] - xs[i]) * k > 7) pg.text(fmt(xs[i + 1] - xs[i], 2), X((xs[i] + xs[i + 1]) / 2), yk - 1.8, {size: 6, align: 'center', valign: 'middle', color: '#8a847a'});
  }
  // Notes of this section
  it.notes.forEach(nt => {
    if (nt.type === 'text' && nt.p) String(nt.text || '').split('\n').forEach((l, j) => pg.text(l, X(nt.p[0]), Z(nt.p[1]) + j * 3.6, {size: 8, font: 'B', color: nt.color || SH.note, valign: 'top'}));
    else if (nt.pts && nt.pts.length > 1) pg.polyline(nt.pts.map(pt), {color: nt.color || SH.note, w: 0.3});
  });
}

/* ---------- Area table ---------- */
function roomFacts(r) {
  const sol = solveRoom(r), rf = roomRoof(r), maxZ = rf.maxZ != null ? rf.maxZ : rf.top;
  return {sol, rf, area: rf.area, perim: sol.perim, lh: rf.sloped ? maxZ : roomH(r), lhEst: rf.sloped ? rf.est : mv(r.h) == null,
    a2: rf.sloped ? rf.a2 : null, a12: rf.sloped ? rf.a1 - rf.a2 : null, a0: rf.sloped ? rf.area - rf.a1 : null, wfl: rf.woflv, vol: rf.vol, est: rf.est};
}
function sheetTable(S, title, sub, cols, rows, foot) {
  // cols: [{t, w, al}], rows: [{cells, bold, bg, italic: [idx]}]
  const {M, PW, PH} = S, x0 = M, rh = 5.6, y1 = PH - S.bot - (foot ? foot.length * 3.6 + 4 : 2);
  const tw = cols.reduce((s, c) => s + c.w, 0), sc = (PW - 2 * M) / tw;
  cols.forEach(c => { c.W = c.w * sc; });
  let pg = null, y = 0;
  const head = () => {
    pg = sheetPage(S, title, sub); y = S.top + 4;
    pg.polygon([[x0, y], [PW - M, y], [PW - M, y + rh + 1], [x0, y + rh + 1]], {fill: '#efede8'});
    let x = x0; cols.forEach(c => { pg.text(c.t, c.al === 'r' ? x + c.W - 1.2 : x + 1.2, y + (rh + 1) / 2, {size: 7, font: 'B', align: c.al === 'r' ? 'right' : 'left', valign: 'middle'}); x += c.W; });
    y += rh + 1;
  };
  head();
  rows.forEach(row => {
    if (y + rh > y1) head();
    if (row.bg) pg.polygon([[x0, y], [PW - M, y], [PW - M, y + rh], [x0, y + rh]], {fill: row.bg});
    let x = x0;
    row.cells.forEach((v, j) => {
      const c = cols[j], txt = String(v == null ? '' : v), it = row.italic && row.italic.includes(j);
      let t = txt; while (t.length > 3 && pdfTextWidth(t, 7.5, row.bold ? 'B' : 'H') > c.W - 2) t = t.slice(0, -2);
      if (t !== txt) t = t.slice(0, -1) + '…';
      pg.text(t, c.al === 'r' ? x + c.W - 1.2 : x + 1.2, y + rh / 2, {size: 7.5, font: row.bold ? 'B' : it ? 'I' : 'H', align: c.al === 'r' ? 'right' : 'left', valign: 'middle', color: it ? '#555' : SH.ink});
      x += c.W;
    });
    pg.line([x0, y + rh], [PW - M, y + rh], {color: '#dedbd4', w: 0.15});
    y += rh;
  });
  if (foot) foot.forEach((l, j) => pg.text(l, x0, y1 + 3 + j * 3.6, {size: 6.5, color: SH.gray, valign: 'middle'}));
}
function sheetAreaTable(S, floors) {
  const cols = [{t: 'Nr.', w: 10}, {t: 'Raum', w: 40}, {t: 'Grundfläche m²', w: 22, al: 'r'}, {t: 'Umfang m', w: 17, al: 'r'}, {t: 'LH (max) m', w: 17, al: 'r'},
    {t: 'ab 2,0 m', w: 17, al: 'r'}, {t: '1,0–2,0 m', w: 17, al: 'r'}, {t: 'unter 1,0 m', w: 18, al: 'r'}, {t: 'Wohnfläche WoFlV m²', w: 28, al: 'r'}, {t: 'Volumen m³', w: 19, al: 'r'}, {t: 'Stand', w: 40}];
  const rows = [], tot = {area: 0, wfl: 0, vol: 0};
  const e = (v, est, d = 2) => v == null ? '' : (est ? '~' : '') + fmt(v, d);
  floors.forEach(f => {
    const rs = P.rooms.filter(r => r.floor === f.id && !r.hidden);
    rows.push({cells: [f.name || 'Geschoss', '', '', '', '', '', '', '', '', '', f.elev ? 'Höhenlage ' + fmt(f.elev, 2) + ' m' : ''], bold: true, bg: '#f6f5f2'});
    const sub = {area: 0, wfl: 0, vol: 0, est: false};
    rs.forEach(r => {
      const F = roomFacts(r), sol = F.sol, st = typeof roomStatus === 'function' ? roomStatus(r) : null;
      const stand = sol.measured + '/' + r.walls.length + ' Wände gemessen' + (st && (st.level === 'err' || st.level === 'warn') ? ', schließt nicht' : '') + (F.est ? ', Dach geschätzt' : '');
      rows.push({cells: [r.nr || '', r.name || 'Raum', fmt(F.area, 2), fmt(F.perim, 2), e(F.lh, F.lhEst), e(F.a2, F.est), e(F.a12, F.est), e(F.a0, F.est), e(F.wfl, F.est), e(F.vol, F.est), stand], italic: [10]});
      sub.area += F.area; sub.wfl += F.wfl; sub.vol += F.vol; sub.est = sub.est || F.est;
    });
    rows.push({cells: ['', 'Summe ' + (f.name || ''), fmt(sub.area, 2), '', '', '', '', '', e(sub.wfl, sub.est), e(sub.vol, sub.est), ''], bold: true});
    tot.area += sub.area; tot.wfl += sub.wfl; tot.vol += sub.vol; tot.est = tot.est || sub.est;
  });
  if (floors.length > 1) rows.push({cells: ['', 'Summe alle Geschosse', fmt(tot.area, 2), '', '', '', '', '', e(tot.wfl, tot.est), e(tot.vol, tot.est), ''], bold: true, bg: '#efede8'});
  sheetTable(S, 'Flächen', 'Grundflächen, Wohnflächen nach WoFlV, Volumen', cols, rows, [
    'Grundfläche: lichte Fläche aus dem gemessenen Innenumriss. Spalten „ab 2,0 m“ usw.: Grundfläche nach lichter Höhe unter Dachschrägen.',
    'Grundfläche abzüglich Einbauten (Innenwände, Stützen ab 0,1 m² und 1,5 m Höhe, Bodenöffnungen, Objekte mit „abziehen“). Wohnfläche nach WoFlV § 4: ab 2 m lichter Höhe voll, 1 bis 2 m zur Hälfte, unter 1 m nicht angerechnet; Außenräume (Balkon, Terrasse) zu einem Viertel bzw. zur Hälfte.',
    'Volumen: Luftraum bis zur Dach- bzw. Deckenfläche (mit Gauben, Pfetten abgezogen). ~ = enthält geschätzte Werte (Neigung, Kniestock oder Höhe noch nicht gemessen).']);
}

/* ---------- Dimension list ---------- */
const SRC_TXT = {laser: 'Laser', hand: 'eingetippt', lock: 'geschätzt, gesperrt'};
function roomFieldPaths(r) {
  const out = [], id = r.id;
  r.walls.forEach((w, i) => out.push(['Wand ' + wallName(r, i), 'w:' + id + ':' + i, i, 'Länge']));
  out.push(['Raum', 'h:' + id]);
  if (mv(r.fz) != null) out.push(['Raum', 'fz:' + id]);   // Floor higher/lower (0.8)
  r.corners.forEach((c, i) => { if (c.mode === 'fix') out.push(['Ecke ' + letter(i), 'c:' + id + ':' + i]); });
  r.diags.forEach(d => out.push(['Diagonale', 'd:' + id + ':' + d.id]));
  r.openings.forEach(o => {
    const nm = openingName(r, o) + ' (Wand ' + wallName(r, o.wall) + ')';
    (o.type === 'window' || o.type === 'roofwin' ? ['w', 'h', 'sill', 'd'] : o.type === 'dormer' ? ['w', 'd', 'gh', 'ga'] : ['w', 'h', 'd']).forEach(k => out.push([nm, 'o:' + id + ':' + o.id + ':' + k]));
    if (o.type === 'dormer') (o.kinks || []).forEach(kk => [kinkKey(kk), 'a'].forEach(k => out.push([nm, 'o:' + id + ':' + o.id + ':K' + kk.id + '_' + k])));
  });
  // Roof at the wall (knee wall, pitch, kinks), purlins, position of the sections
  r.walls.forEach((w, i) => { if (w.roof && w.roof.on) { const nm = 'Dach über Wand ' + wallName(r, i); ['hk', 'a'].forEach(k => out.push([nm, 'rf:' + id + ':' + i + ':' + k])); (w.roof.kinks || []).forEach(kk => [kinkKey(kk), 'a'].forEach(k => out.push([nm, 'rf:' + id + ':' + i + ':K' + kk.id + '_' + k]))); } });
  (r.beams || []).forEach(bm => beamOrder(bm).forEach(k => out.push([beamName(r, bm) + ' (Wand ' + wallName(r, bm.wall) + ')', 'b:' + id + ':' + bm.id + ':' + k])));
  (r.parts || []).forEach(pt => partListKeys(pt).forEach(k => out.push([partName(r, pt) + ' (Wand ' + wallName(r, pt.wall) + ')', 'e:' + id + ':' + pt.id + ':' + k])));   // Built-ins (0.7)
  r.sections.forEach(s => out.push(['Schnitt ' + s.name, 's:' + id + ':' + s.id + ':d']));
  if (r.dock) out.push(['Nachbarraum', 'k:' + id]);
  return out;
}
function sheetMeasureList(S, floors) {
  const cols = [{t: 'Raum', w: 34}, {t: 'Bauteil', w: 52}, {t: 'Maß', w: 52}, {t: 'Wert', w: 24, al: 'r'}, {t: 'Herkunft', w: 34}, {t: 'Zeit', w: 24}];
  const rows = [];
  floors.forEach(f => P.rooms.filter(r => r.floor === f.id && !r.hidden).forEach(r => {
    const sol = solveRoom(r), phs = (P.photos || []).filter(ph => ph.room === r.id).map(ph => 'F' + ph.n);
    rows.push({cells: [(r.nr ? r.nr + ' ' : '') + (r.name || 'Raum'), (f.name || '') + ' · ' + pdfA(sol.area) + ' m²' + (phs.length ? ' · Fotos ' + phs.join(', ') : ''), '', '', '', ''], bold: true, bg: '#f6f5f2'});
    let last = '';
    roomFieldPaths(r).forEach(([part, path, wi, short]) => {
      const fd = field(path); if (!fd) return;
      const m = fd.get(), ang = fd.kind === 'ang';
      let val, src, it = false;
      if (m) { val = ang ? fmt(m.v, 1) + '°' : pdfM(m.v); src = SRC_TXT[m.src] || m.src; }
      else if (path.startsWith('w:')) { const calc = sol.wallState[wi] === 'calc'; val = (calc ? '' : '~') + fmt(sol.lens[wi], calc ? P.settings.decimals : 2); src = calc ? 'berechnet' : 'geschätzt (Skizze)'; it = true; }
      else {
        const e = fd.est ? fd.est() : null; if (e == null) return;
        if (/^[os]:.*:d$/.test(path)) return;   // don't list a position without a measurement
        val = '~' + (ang ? fmt(e, 1) + '°' : fmt(e, 2)); src = 'geschätzt'; it = true;
      }
      const tm = m && m.at ? new Date(m.at).toLocaleString('de-DE', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}) : '';
      rows.push({cells: ['', part === last ? '' : part, short || fd.short || fd.label, val, src, tm], italic: it ? [3, 4] : []});
      last = part;
    });
  }));
  sheetTable(S, 'Maßliste', 'alle Messwerte mit Herkunft', cols, rows, ['Herkunft: Laser = vom Bosch-Laser übernommen, eingetippt = von Hand eingegeben, berechnet = aus anderen Maßen bestimmt, geschätzt = aus der Skizze bzw. Standardwert (nicht gemessen).']);
}

/* ---------- Photos ---------- */
async function photoJpegForPdf(id) {
  const rec = await PhotoDB.get(id); if (!rec || !rec.full) return null;
  let blob = rec.full;
  if (Math.max(rec.w, rec.h) > 1700) { const im = await loadImageEl(blob); blob = (await scaledJpeg(im, im.naturalWidth, im.naturalHeight, 1700, 0.82)).blob; }
  return new Uint8Array(await blob.arrayBuffer());
}
async function sheetPhotos(S) {
  const list = (P.photos || []).filter(ph => ph.pdf !== false).sort((a, b) => a.n - b.n);
  if (!list.length) return;
  const {M, PW, PH} = S, gap = 8, perPage = 2, bw = (PW - 2 * M - gap) / perPage, top = S.top + 4, capH = 16, bh = PH - top - S.bot - capH - 4;
  let pg = null, missing = 0;
  for (let i = 0; i < list.length; i++) {
    const ph = list[i];
    if (i % perPage === 0) pg = sheetPage(S, 'Fotos', list.length + ' Foto' + (list.length > 1 ? 's' : '') + (list.length > perPage ? ' · F' + list[i].n + (i + 1 < list.length ? '–F' + list[Math.min(i + perPage, list.length) - 1].n : '') : ''));
    const x = M + (i % perPage) * (bw + gap), s = Math.min(bw / ph.iw, bh / ph.ih), w = ph.iw * s, h = ph.ih * s, ix = x + (bw - w) / 2, iy = top;
    let bytes = null; try { bytes = await photoJpegForPdf(ph.id); } catch (e) { console.warn(e); }
    if (bytes) { const im = S.doc.addJpeg(bytes); pg.image(im.name, ix, iy, w, h); }
    else { missing++; pg.polygon([[ix, iy], [ix + w, iy], [ix + w, iy + h], [ix, iy + h]], {fill: '#eee'}); pg.text('Bild fehlt', ix + w / 2, iy + h / 2, {size: 9, align: 'center', valign: 'middle', color: SH.gray}); }
    pg.polygon([[ix, iy], [ix + w, iy], [ix + w, iy + h], [ix, iy + h]], {color: '#999', w: 0.2});
    sheetMarks(pg, ph, {s, ox: ix, oy: iy});
    const r = ph.room && roomById(ph.room), C = pvCalc(ph);
    pg.text('F' + ph.n + (ph.name ? ' · ' + ph.name : ''), ix, iy + h + 4.5, {size: 9.5, font: 'B', valign: 'middle'});
    const fs = isSecPhoto(ph) && findSection(ph.sec);
    const where = fs ? 'Schnitt ' + fs.s.name + ' · ' + (fs.r.name || 'Raum') : r ? 'Raum: ' + (r.name || 'Raum') + (photoWallOk(ph) ? ' · Wand ' + wallName(r, ph.wall) : '') : '';
    const meta = [where, new Date(ph.at).toLocaleDateString('de-DE')].filter(Boolean).join(' · ');
    pg.text(meta, ix + w, iy + h + 4.5, {size: 7.5, color: SH.gray, align: 'right', valign: 'middle'});
    const ms = (ph.marks || []).filter(m => m.t === 'line').map(m => { const v = C.val[m.id] || {}; return markName(ph, m) + ': ' + (v.st === 'meas' ? pdfM(v.v) + ' m (gemessen)' : v.st === 'calc' ? '~' + fmt(v.v, 2) + ' m (' + (v.via === 'rect' ? 'entzerrt' : 'Maßstab') + ')' : 'ohne Wert'); });
    if (ms.length) pg.wrap(ms.join(' · '), w, 7).slice(0, 2).forEach((l, j) => pg.text(l, ix, iy + h + 9 + j * 3.4, {size: 7, valign: 'middle'}));
  }
  if (missing) S.notes.push(missing + ' Bild(er) fehlen im Browser-Speicher.');
}
// Marks of a photo as vectors on top of the image (tf: image pixels → mm)
function sheetMarks(pg, ph, tf) {
  const Tm = p => [tf.ox + p[0] * tf.s, tf.oy + p[1] * tf.s], C = pvCalc(ph);
  (ph.marks || []).forEach(m => {
    if (m.t === 'pen' && m.pts && m.pts.length > 1) pg.polyline(m.pts.map(Tm), {color: m.c || '#e03131', w: Math.max(0.25, m.w * tf.s)});
    if (m.t === 'text') {
      const q = Tm(m.p), pt = Math.max(5, m.size * tf.s * 72 / 25.4 * 0.9);
      String(m.text || '').split('\n').forEach((l, j) => pg.text(l, q[0], q[1] + j * pt * 0.42, {size: pt, font: 'B', color: m.c || '#e03131', valign: 'top', bg: lumi(m.c || '#e03131') > 0.6 ? '#333' : '#fff', pad: 0.5}));
    }
    if (m.t === 'rect' && m.q) {
      const Q = m.q.map(Tm); pg.polygon(Q, {color: '#2f9e44', w: 0.35, dash: [1.5, 0.8]});
      [['w', 0, 1, 'B '], ['h', 1, 2, 'H ']].forEach(([k, i, j, pre]) => { const a = Q[i], b = Q[j], mm = lerp(a, b, .5), n = norm([b[1] - a[1], a[0] - b[0]]), v = mv(m[k]); pg.text(pre + (v != null ? pdfM(v) : '?'), mm[0] - n[0] * 3, mm[1] - n[1] * 3, {size: 6.5, font: 'B', color: '#2b8a3e', bg: '#fff', align: 'center', valign: 'middle', rot: readableRot(b[0] - a[0], b[1] - a[1]), pad: 0.4}); });
    }
    if (m.t === 'line') {
      const A = Tm(m.a), B = Tm(m.b), v = C.val[m.id] || {}, d = norm(sub(B, A)), n = [-d[1], d[0]];
      const col = v.st === 'meas' ? '#1c7ed6' : '#f08c00';
      pg.line(A, B, {color: '#000', w: 0.7}); pg.line(A, B, {color: col, w: 0.35});
      [A, B].forEach(p => pg.line([p[0] + n[0] * 1.3, p[1] + n[1] * 1.3], [p[0] - n[0] * 1.3, p[1] - n[1] * 1.3], {color: col, w: 0.35}));
      const mm = lerp(A, B, .5), txt = v.st === 'meas' ? pdfM(v.v) : v.st === 'calc' ? '~' + fmt(v.v, 2) : '?';
      pg.text(txt, mm[0] + n[0] * 2.6, mm[1] + n[1] * 2.6, {size: 7, font: v.st === 'meas' ? 'B' : 'I', color: v.st === 'meas' ? '#1864ab' : '#7a4a00', bg: '#fff', align: 'center', valign: 'middle', rot: readableRot(B[0] - A[0], B[1] - A[1]), pad: 0.4});
    }
  });
}
