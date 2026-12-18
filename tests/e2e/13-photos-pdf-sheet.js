// 0.6 photos and survey sheet: insert a photo, attach it to a room, photo view (reference rectangle, segments, laser, pen, text),
// undo, project file with images, PDF with plan, area table, dimension list and photos
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const URL = env.URL;
const shots = env.SHOTS;
const TD = env.FIXTURES, W = JSON.parse(fs.readFileSync(TD + 'wall-photo.json', 'utf8'));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1180, height: 820}, deviceScaleFactor: 1, acceptDownloads: true});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [], fails = [];
  const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FEHLER ') + msg); if (!ok) fails.push(msg); };
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const ev = (f, a) => page.evaluate(f, a);
  await page.goto(URL);
  await ev(() => new Promise(res => { localStorage.clear(); if (PhotoDB.db) PhotoDB.db.close(); const rq = indexedDB.deleteDatabase('messapp-photos'); rq.onsuccess = rq.onerror = rq.onblocked = () => res(); }));
  await page.reload(); await page.waitForTimeout(400);
  console.log('Version:', await ev(() => APP_VERSION));
  await page.click('#laserPill'); await page.waitForTimeout(300);
  const press = async v => { await ev(v => window.__laser.press(v), v); await page.waitForTimeout(140); };

  // 1) Room with window, door and sloped ceiling
  await ev(() => { addRoom([[0, 0], [4.2, 0], [4.2, 3.4], [0, 3.4]]); P.rooms[0].name = 'Bad'; P.rooms[0].nr = '1.02'; UI.active = 'w:' + P.rooms[0].id + ':0'; commit(); fitPlan(); renderAll(); });
  for (const v of [4.215, 3.402, 4.213, 3.398]) await press(v);
  await ev(() => { const r = P.rooms[0]; addOpening(r, 'window', 1, 0.5); });
  await press(1.01); await press(0.62); await press(1.26); await press(0.88);
  await ev(() => { const r = P.rooms[0]; addOpening(r, 'door', 3, 0.3); });
  await press(0.885);
  // Roof on the wall since 0.5: knee wall, pitch, kink; ceiling; dormer opposite; purlin; section across
  await ev(() => {
    const r = P.rooms[0], rf = ensureRoof(r, 0); rf.on = true; rf.hk = M(1.05, 'laser'); rf.a = M(42, 'hand');
    rf.kinks.push({id: uid(), z: M(2.0, 'laser'), a: M(20, 'hand'), zE: null, aE: null}); r.h = M(2.45, 'laser');
    addOpening(r, 'dormer', 2, 0.5); const o = r.openings[r.openings.length - 1]; o.w = M(1.4, 'laser');
    addBeam(r, 0, 1.6); const bm = r.beams[0]; bm.z = M(1.9, 'laser');
    addSection(r, 0, 0.5, 90); commit(); setView('plan'); fitPlan(); renderAll();
  });
  await page.waitForTimeout(200);

  // 2) Insert a photo via the tool (file picker)
  await ev(() => { UI.room = P.rooms[0].id; });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-tool="photo"]')]);
  await fc.setFiles(TD + 'wall-photo.jpg');
  await page.waitForFunction(() => (P.photos || []).length === 1, null, {timeout: 8000});
  await page.waitForTimeout(500);
  const ph0 = await ev(() => { const ph = P.photos[0]; return {n: ph.n, room: ph.room === P.rooms[0].id, iw: ph.iw, ih: ph.ih, ar: ph.ar, w: ph.w, sel: UI.photo === ph.id}; });
  console.log('Foto:', JSON.stringify(ph0));
  check(ph0.iw === 1600 && ph0.ih === 1200 && ph0.room && ph0.sel, 'Foto eingefügt, an Raum geheftet und gewählt');
  await page.screenshot({path: shots + '130_foto_grundriss.png'});

  // The photo moves with the room
  const before = await ev(() => photoCenter(P.photos[0]));
  await ev(() => { const r = P.rooms[0]; r.sketch = r.sketch.map(p => [p[0] + 1, p[1]]); solveCache.clear(); });
  const after = await ev(() => photoCenter(P.photos[0]));
  check(near(after[0] - before[0], 1, 1e-6) && near(after[1], before[1], 1e-6), 'Foto wandert mit dem Raum');
  await ev(() => { const r = P.rooms[0]; r.sketch = r.sketch.map(p => [p[0] - 1, p[1]]); solveCache.clear(); commit(); draw(); });

  // Dragging (selected) moves it, the handle resizes it
  const box = await page.locator('#cv').boundingBox();
  const rc = await ev(() => photoScreenRect(P.photos[0]));
  const c0 = [(rc[0] + rc[2]) / 2, (rc[1] + rc[3]) / 2];
  await page.mouse.move(box.x + c0[0], box.y + c0[1]); await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(box.x + c0[0] + 10 * k, box.y + c0[1] + 5 * k);
  await page.mouse.up(); await page.waitForTimeout(100);
  const moved = await ev(() => photoCenter(P.photos[0]));
  check(moved[0] > before[0] + 0.2, 'gewähltes Foto verschoben');
  const rc2 = await ev(() => photoScreenRect(P.photos[0])), w0 = await ev(() => P.photos[0].w);
  await page.mouse.move(box.x + rc2[2] + 3, box.y + rc2[3] + 3); await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(box.x + rc2[2] + 3 + 12 * k, box.y + rc2[3] + 3 + 9 * k);
  await page.mouse.up(); await page.waitForTimeout(100);
  const w1 = await ev(() => P.photos[0].w);
  check(w1 > w0 * 1.2, 'Größe über den Griff geändert (' + w0 + ' → ' + w1 + ')');

  // 3) tap the selected photo = open the photo view
  const rc3 = await ev(() => photoScreenRect(P.photos[0]));
  await page.mouse.click(box.x + (rc3[0] + rc3[2]) / 2, box.y + (rc3[1] + rc3[3]) / 2);
  await page.waitForTimeout(400);
  check(await ev(() => pvOpen()), 'Foto-Ansicht geöffnet');
  const pvb = await page.locator('#pvc').boundingBox();
  const scr = async p => { const q = await ev(p => pvS(p), p); return [pvb.x + q[0], pvb.y + q[1]]; };

  // 4) Reference rectangle: tap the 4 window corners (mixed order), then width and height by laser
  await page.click('[data-pvtool="rect"]');
  for (const i of [2, 0, 3, 1]) { const q = await scr(W.win[i]); await page.mouse.click(q[0], q[1]); await page.waitForTimeout(60); }
  const rect = await ev(() => { const m = P.photos[0].marks.find(x => x.t === 'rect'); return m && {q: m.q, act: UI.active}; });
  console.log('Bezug:', JSON.stringify(rect));
  check(rect && rect.act && rect.act.endsWith(':w') && near(rect.q[0][0], 500, 2) && near(rect.q[1][0], 1000, 2), 'Bezugsrechteck geordnet (oben links zuerst), Ziel = Breite');
  await press(1.0); await press(1.25);
  const rv = await ev(() => { const m = P.photos[0].marks.find(x => x.t === 'rect'); return [mv(m.w), mv(m.h), UI.active]; });
  check(rv[0] === 1 && rv[1] === 1.25 && !rv[2], 'Breite und Höhe vom Laser übernommen');

  // 5) Segment on the red line: converted ≈ 1.00 m; diagonal segment ≈ 2.62 m
  await page.click('[data-pvtool="line"]');
  const drawLine = async (a, b) => { const A = await scr(a), B = await scr(b); await page.mouse.move(A[0], A[1]); await page.mouse.down(); for (let k = 1; k <= 10; k++) await page.mouse.move(A[0] + (B[0] - A[0]) * k / 10, A[1] + (B[1] - A[1]) * k / 10); await page.mouse.up(); await page.waitForTimeout(120); };
  await drawLine(W.ref[0], W.ref[1]);
  await drawLine(W.diag[0], W.diag[1]);
  const calc = await ev(() => { const ph = P.photos[0], C = pvCalc(ph); return ph.marks.filter(m => m.t === 'line').map(m => C.val[m.id]); });
  console.log('umgerechnet:', JSON.stringify(calc));
  check(calc[0].st === 'calc' && near(calc[0].v, 1.0, 0.01), 'Strecke in der Wandebene über die Entzerrung ≈ 1,00 m (' + calc[0].v.toFixed(3) + ')');
  check(near(calc[1].v, W.diagLen, 0.02), 'schräge Strecke ≈ ' + W.diagLen.toFixed(3) + ' m (' + calc[1].v.toFixed(3) + ')');
  check(await ev(() => !UI.active), 'mit Bezug kein automatisches Laser-Ziel für neue Strecken');
  // Re-measure segment 1: tap the field, laser
  const p1 = await ev(() => { const ph = P.photos[0], m = ph.marks.filter(x => x.t === 'line')[0]; return 'p:' + ph.id + ':' + m.id + ':len'; });
  await page.click('.fld[data-path="' + p1 + '"]');
  await press(1.004);
  const v1 = await ev(p => mv(field(p).get()), p1);
  check(v1 === 1.004, 'Strecke 1 per Laser gemessen');
  check((await page.textContent('#panel')).includes('Kontrolle über den Bezug'), 'Kontrolle gegen den Bezug in der Seitenleiste');

  // 6) Pen and text
  await page.click('[data-pvtool="pen"]');
  await page.click('#pvbar [data-pvc="#1c7ed6"]');
  const s0 = await scr([1150, 300]);
  await page.mouse.move(s0[0], s0[1]); await page.mouse.down();
  for (let k = 1; k <= 20; k++) await page.mouse.move(s0[0] + k * 6, s0[1] + Math.sin(k / 3) * 25); await page.mouse.up();
  await page.click('[data-pvtool="text"]');
  const t0 = await scr([1150, 420]); await page.mouse.click(t0[0], t0[1]);
  await page.waitForSelector('#askTxt'); await page.fill('#askTxt', 'Riss im Putz'); await page.click('.ov.on [data-a="1"]');
  await page.waitForTimeout(200);
  const kinds = await ev(() => P.photos[0].marks.map(m => m.t + (m.c ? ':' + m.c : '')));
  console.log('Markierungen:', kinds.join(', '));
  check(kinds.includes('pen:#1c7ed6') && kinds.includes('text:#1c7ed6'), 'Skizze und Text in Blau');
  await ev(() => { PV.sel = P.photos[0].marks.find(m => m.t === 'rect').id; PV.tool = 'select'; renderAll(); });
  await page.waitForTimeout(150);
  await page.screenshot({path: shots + '131_foto_ansicht.png'});
  // Undo removes the text, redo brings it back
  await ev(() => undo()); const nU = await ev(() => P.photos[0].marks.length); await ev(() => redo()); const nR = await ev(() => P.photos[0].marks.length);
  check(nR === nU + 1, 'Rückgängig/Wiederholen in der Foto-Ansicht');
  // Magnifier while dragging a point
  await ev(() => { PV.tool = 'select'; PV.sel = P.photos[0].marks.find(m => m.t === 'line').id; renderAll(); });
  const la = await ev(() => P.photos[0].marks.find(m => m.t === 'line').a), L0 = await scr(la);
  await page.mouse.move(L0[0], L0[1]); await page.mouse.down(); await page.mouse.move(L0[0] + 8, L0[1] + 3); await page.mouse.move(L0[0] + 4, L0[1] + 1); await page.waitForTimeout(80);
  await page.screenshot({path: shots + '132_lupe.png'});
  await page.mouse.move(L0[0], L0[1]); await page.mouse.up();

  // Tapping a number opens the quick entry field (as in plan and section)
  await ev(() => { PV.tool = 'select'; PV.sel = null; renderAll(); }); await page.waitForTimeout(100);
  const lm = await ev(() => { const m = P.photos[0].marks.filter(x => x.t === 'line')[1]; return [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2]; });
  const LQ = await scr(lm); await page.mouse.click(LQ[0], LQ[1]); await page.waitForTimeout(250);
  const qe = await ev(() => ({path: QE.path, on: document.querySelector('#qe').classList.contains('on'), act: UI.active}));
  check(qe.on && /^p:.*:len$/.test(qe.path || '') && qe.act === qe.path, 'Zahl auf dem Foto antippen öffnet das Schnellfeld');
  await page.fill('#qeIn', '2,61'); await page.press('#qeIn', 'Enter'); await page.waitForTimeout(200);
  const v2 = await ev(() => { const m = P.photos[0].marks.filter(x => x.t === 'line')[1]; return mv(m.len); });
  check(v2 === 2.61, 'Wert im Schnellfeld eingetippt (2,61)');
  await page.screenshot({path: shots + '136_schnellfeld_foto.png'});
  await ev(() => { undo(); renderAll(); });
  // 7) back to the plan
  await page.click('[data-pvtool="back"]'); await page.waitForTimeout(300);
  check(await ev(() => !pvOpen() && UI.view === 'plan'), 'zurück im Grundriss');
  await ev(() => { UI.photo = null; fitPlan(); renderAll(); }); await page.waitForTimeout(300);
  await page.screenshot({path: shots + '133_grundriss_mit_foto.png'});

  // 8) Survey sheet via the dialog
  await page.click('#bMenu'); await page.click('#mPdf');
  await page.fill('#pdAddr', 'Musterstraße 1, Dachgeschoss'); await page.fill('#pdBy', 'Test');
  await page.click('#pdGo');
  await page.waitForSelector('#pdOut a[download]', {timeout: 20000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#pdOut a[download]')]);
  await dl.saveAs(env.OUT + 'out13.pdf');
  const pdfNote = await page.textContent('#pdOut .note');
  console.log('PDF:', dl.suggestedFilename(), fs.statSync(env.OUT + 'out13.pdf').size, 'Bytes ·', pdfNote);
  check(/^5 Seiten/.test(pdfNote), 'PDF mit 5 Seiten (Grundriss, Schnitte, Flächen, Maßliste, Fotos)');
  const pdfTxt = fs.readFileSync(env.OUT + 'out13.pdf', 'latin1');
  check(pdfTxt.includes('/Count 5') && pdfTxt.startsWith('%PDF-'), 'PDF-Datei gültig aufgebaut');
  await page.screenshot({path: shots + '134_pdf_dialog.png'});
  await page.click('#ovPdf [data-close]');

  // 9) Project file with images, then open it in an empty browser
  const json = await ev(() => projectFileJson());
  const pf = JSON.parse(json);
  check(pf.photoData && Object.keys(pf.photoData).length === 1 && pf.photoData[pf.photos[0].id].startsWith('data:image/jpeg'), 'Projektdatei enthält das Bild');
  fs.writeFileSync(env.OUT + 'out13.messapp.json', json);
  await ev(() => new Promise(res => { setProject(newProject()); localStorage.clear(); if (PhotoDB.db) PhotoDB.db.close(); PhotoDB.db = null; PhotoDB.mem.clear(); const rq = indexedDB.deleteDatabase('messapp-photos'); rq.onsuccess = rq.onerror = rq.onblocked = () => res(); }));
  await page.reload(); await page.waitForTimeout(400);
  check(await ev(() => !(P.photos || []).length && !P.rooms.length), 'leeres Projekt nach dem Löschen');
  await page.setInputFiles('#fileIn', env.OUT + 'out13.messapp.json');
  await page.waitForFunction(() => (P.photos || []).length === 1, null, {timeout: 8000});
  await page.waitForTimeout(800);
  const back = await ev(async () => { const rec = await PhotoDB.get(P.photos[0].id); return {rec: !!(rec && rec.full && rec.thumb), marks: P.photos[0].marks.length, pd: 'photoData' in P}; });
  check(back.rec && back.marks === 5 && !back.pd, 'Bild und Markierungen aus der Projektdatei wiederhergestellt');
  await page.screenshot({path: shots + '135_nach_oeffnen.png'});

  env.finish(errs.concat(fails));
  await browser.close();
})();
