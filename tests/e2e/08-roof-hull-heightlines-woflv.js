// Version 0.4/0.5 (adapted to data model 2): acute corner, dragging a corner, select/delete a note, window in a section, dragging a section, roof envelope, height lines, WoFlV, snap to storey, export
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const URL = env.URL;
const shots = env.SHOTS;
const r3 = (k, v) => typeof v === 'number' ? +v.toFixed(3) : v;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1148, height: 740}, deviceScaleFactor: 1, acceptDownloads: true});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);
  const box = await page.locator('#cv').boundingBox();
  const ev = (f, a) => page.evaluate(f, a);
  const drag = async (w0, w1, steps = 8) => {
    const a = await ev(w => w2s(w), w0), b = await ev(w => w2s(w), w1);
    await page.mouse.move(box.x + a[0], box.y + a[1]); await page.mouse.down();
    for (let k = 1; k <= steps; k++) await page.mouse.move(box.x + a[0] + (b[0] - a[0]) * k / steps, box.y + a[1] + (b[1] - a[1]) * k / steps);
    await page.mouse.up(); await page.waitForTimeout(80);
  };
  // 0.5: tap first (select), then drag
  const sdrag = async (w0, w1, steps = 8) => { const a = await ev(w => w2s(w), w0); await page.mouse.click(box.x + a[0], box.y + a[1]); await page.waitForTimeout(60); await drag(w0, w1, steps); };
  console.log('Version:', await ev(() => APP_VERSION));

  // 1) acute triangle
  await ev(() => { addRoom([[0, 0], [1.2, 6.5], [-1.0, 1.4]]); UI.sel = null; UI.active = null; fitPlan(); renderAll(); });
  await page.screenshot({path: shots + '40_spitz.png'});
  await ev(() => { P.rooms = []; UI.room = null; commit(); renderAll(); });

  // 2) Drag a corner: only the adjacent walls change
  await ev(() => { addRoom([[0, 0], [4, 0], [4, 3], [0, 3]]); const r = P.rooms[0]; r.walls[0].len = M(4, 'laser'); r.walls[3].len = M(3, 'laser'); UI.sel = null; UI.active = null; commit(); fitPlan(); renderAll(); });
  const before = await ev(() => solveRoom(P.rooms[0]).pts);
  await ev(() => { P.settings.snap = false; });
  await sdrag([4, 3], [4.6, 3.4]);
  const after = await ev(() => ({pts: solveRoom(P.rooms[0]).pts, modes: P.rooms[0].corners.map(c => c.mode)}));
  console.log('Ecke C frei gezogen:', JSON.stringify(before, r3), '->', JSON.stringify(after, r3));
  // with measured wall B–C: the corner stays on a circle around B
  await ev(() => { const r = P.rooms[0]; r.walls[1].len = M(3.2, 'hand'); commit(); renderAll(); });
  const b2 = await ev(() => solveRoom(P.rooms[0]).pts);
  await sdrag(b2[2], [b2[2][0] + 0.8, b2[2][1] + 0.6]);
  const a2 = await ev(() => { const p = solveRoom(P.rooms[0]).pts; return {pts: p, BC: dist(p[1], p[2])}; });
  console.log('mit B–C gemessen:', JSON.stringify(b2, r3), '->', JSON.stringify(a2, r3));
  await ev(() => { P.settings.snap = true; });
  await page.screenshot({path: shots + '41_ecke.png'});
  await ev(() => { P.rooms = []; UI.room = null; commit(); renderAll(); });

  // 3) Attic 5 x 4 with window, gable roof (slopes on A–B and C–D), hip on B–C
  const setRoof = (i, hk, a) => ev(([i, hk, a]) => { const r = P.rooms[0], x = ensureRoof(r, i); x.on = true; x.hk = M(hk, 'laser'); x.a = M(a, 'hand'); commit(); renderAll(); }, [i, hk, a]);
  await ev(() => {
    addRoom([[0, 0], [5, 0], [5, 4], [0, 4]]); const r = P.rooms[0]; [5, 4, 5, 4].forEach((v, i) => r.walls[i].len = M(v, 'laser'));
    addOpening(r, 'window', 0, 0.5); const o = r.openings[0]; o.w = M(1.0, 'laser'); o.h = M(1.2, 'laser'); o.sill = M(0.9, 'laser'); o.pos = {ref: 'a', d: M(2.0, 'laser')};
    addSection(r, 0, 0.5, 90); r.h = M(2.6, 'laser');
    UI.sel = null; UI.active = null; commit(); renderAll();
  });
  await setRoof(0, 1.0, 45); await setRoof(2, 1.0, 45);
  const rf1 = await ev(() => { const x = roomRoof(P.rooms[0]); return {sides: x.sides.length, faces: x.faces.length, top: x.top, vol: x.vol, a1: x.a1, a15: x.a15, a2: x.a2, woflv: x.woflv, area: x.area}; });
  console.log('Satteldach:', JSON.stringify(rf1, r3), '(erwartet a2 = 10, a1 = 20, WoFlV 15, V = 5·(4·2,6 − 1,6²) = 39,2)');
  const so = await ev(() => { const r = P.rooms[0], s = r.sections[0]; return sectionOpenings(r, s, sectionLine(r, s)).map(x => ({k: x.k, type: x.type, sill: x.sill, h: x.h})); });
  console.log('Fenster im Schnitt:', JSON.stringify(so));
  await ev(() => { setView('sec:' + P.rooms[0].sections[0].id); renderAll(); });
  await page.waitForTimeout(150);
  await page.screenshot({path: shots + '42_schnitt_fenster.png'});
  // Section: no handles without a selection; select the ceiling without a measured value -> handle, drag
  await ev(() => { P.rooms[0].h = null; P.rooms[0].hE = 2.5; commit(); renderAll(); });   // without a value the room would be open up to the ridge
  console.log('Griffe ohne Auswahl:', await ev(() => secHandles.length));
  await ev(() => { UI.ssel = {kind: 'top'}; renderAll(); }); await page.waitForTimeout(100);
  const hs = await ev(() => secHandles.map(h => ({kind: h.kind, x: Math.round(h.x), y: Math.round(h.y)})));
  console.log('Griffe Decke:', JSON.stringify(hs));
  const top = hs.find(h => h.kind === 'top');
  const sbox = await page.locator('#cv').boundingBox();
  if (top) {
    await page.mouse.move(sbox.x + top.x, sbox.y + top.y); await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(sbox.x + top.x, sbox.y + top.y + k * 8);
    await page.screenshot({path: shots + '43_schnitt_ziehen.png'});
    await page.mouse.up(); await page.waitForTimeout(80);
    console.log('Decke gezogen: hE =', await ev(() => P.rooms[0].hE));
  }
  await ev(() => { P.rooms[0].walls[0].roof.a = null; UI.ssel = {kind: 'roof', wall: 0}; commit(); renderAll(); }); await page.waitForTimeout(150);
  { const ha = (await ev(() => secHandles.map(h => ({kind: h.kind, x: h.x, y: h.y})))).find(h => h.kind === 'a');
    if (ha) { await page.mouse.move(sbox.x + ha.x, sbox.y + ha.y); await page.mouse.down(); for (let k = 1; k <= 6; k++) await page.mouse.move(sbox.x + ha.x + k * 4, sbox.y + ha.y + k * 6); await page.mouse.up(); await page.waitForTimeout(80); }
    console.log('Neigung gezogen: aE =', await ev(() => P.rooms[0].walls[0].roof.aE), '| Dach a2 =', await ev(() => roomRoof(P.rooms[0]).a2));
    await page.screenshot({path: shots + '43b_schnitt_neigung.png'}); }
  await ev(() => { const r = P.rooms[0]; r.walls[0].roof.a = M(45, 'hand'); r.walls[0].roof.aE = null; r.h = M(2.6, 'laser'); r.hE = null; UI.ssel = null; commit(); setView('plan'); renderAll(); });
  await setRoof(1, 1.0, 45);
  const rf2 = await ev(() => { const x = roomRoof(P.rooms[0]); return {sides: x.sides.map(p => p.wall), faces: x.faces.map(f => [f.pl ? f.pl.wall : 'top', +Math.abs(polyArea(f.poly)).toFixed(3)]), vol: x.vol, a2: x.a2, woflv: x.woflv}; });
  console.log('mit Walm:', JSON.stringify(rf2, r3));
  console.log('Höhenlinien 2,0 m:', JSON.stringify(await ev(() => heightLines(P.rooms[0], 2)), r3));
  await ev(() => { fitPlan(); renderAll(); });
  await page.screenshot({path: shots + '44_plan_hoehenlinien.png'});
  console.log('Seitenleiste:', (await page.textContent('#panel')).replace(/\s+/g, ' ').match(/Raumvolumen.*?m³/));
  await ev(() => { setView('3d'); fit3D(); renderAll(); }); await page.waitForTimeout(150);
  await page.screenshot({path: shots + '45_3d_walm.png'});
  await ev(() => { CAM.yaw += 1.6; CAM.pitch = 0.5; draw(); });
  await page.screenshot({path: shots + '46_3d_walm2.png'});
  await ev(() => { setView('plan'); renderAll(); });
  // Dormer on wall A–B
  await ev(() => { const r = P.rooms[0]; addOpening(r, 'dormer', 0, 0.25); const o = r.openings[1]; o.w = M(1.2, 'laser'); o.gh = M(2.2, 'laser'); o.ga = M(10, 'hand'); o.pos = {ref: 'a', d: M(0.6, 'laser')}; UI.sel = null; UI.active = null; commit(); renderAll(); });
  const rf3 = await ev(() => { const x = roomRoof(P.rooms[0]), dg = dormerGeom(P.rooms[0], P.rooms[0].openings[1]), m = roomVolumeMesh(P.rooms[0]); return {vol: x.vol, a2: x.a2, woflv: x.woflv, zones: x.zones.length, dvol: 0.5 * (dg.gh - dg.hk) * dg.xg * dg.sp.w, mesh: [m.closed, m.vol]}; });
  console.log('mit Gaube:', JSON.stringify(rf3, r3));
  await page.screenshot({path: shots + '47_plan_gaube_hl.png'});
  await ev(() => { setView('3d'); fit3D(); renderAll(); }); await page.waitForTimeout(150);
  await page.screenshot({path: shots + '48_3d_gaube.png'});
  await ev(() => { setView('plan'); renderAll(); });

  // 4) Select and delete a note
  await ev(() => { P.notes.push({id: 'n1', floor: UI.floor, pts: [[1, 5], [2, 5.5], [3, 5]]}); UI.sel = null; commit(); fitPlan(); renderAll(); });
  const np = await ev(() => w2s([2, 5.5]));
  await page.mouse.click(box.x + np[0], box.y + np[1]); await page.waitForTimeout(100);
  console.log('Notiz gewählt:', await ev(() => UI.note), '| Karte:', (await page.textContent('#panel')).includes('Notiz löschen'));
  await drag([2, 5.5], [2.5, 6]);   // Note is already selected
  console.log('Notiz verschoben:', JSON.stringify(await ev(() => P.notes[0].pts), r3));
  await page.click('[data-act="noteDel"]'); await page.waitForTimeout(80);
  console.log('Notizen nach Löschen:', await ev(() => P.notes.length));

  // 5) Snap to the storey shown underneath
  await page.click('#pname'); await page.click('[data-fl="add:up"]'); await page.waitForTimeout(100);
  await ev(() => { addRoom([[0.3, 0.2], [3.3, 0.2], [3.3, 2.2], [0.3, 2.2]]); UI.sel = null; UI.active = null; commit(); fitPlan(); renderAll(); });
  await sdrag([1.8, 1.2], [1.55, 1.05]);
  console.log('Raum auf Ecke des DG gefangen:', JSON.stringify(await ev(() => solveRoom(P.rooms[P.rooms.length - 1]).pts[0]), r3));
  await page.screenshot({path: shots + '49_fang_geschoss.png'});

  // 6) Export
  await page.click('#bMenu'); await page.click('#mExport'); await page.waitForTimeout(80);
  await page.click('#expGo');
  await page.waitForSelector('#expOut a', {timeout: 60000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#expOut a')]);
  await dl.saveAs(env.OUT + 'out8.3dm');
  console.log('Export:', fs.statSync(env.OUT + 'out8.3dm').size, 'Byte');
  env.finish(errs);
  await browser.close();
})();
