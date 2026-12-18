// Version 0.10: editing in 3D – tapping selects an element, card, tap again = behind, jump to plan/section, section here, zoom in
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const shots = env.SHOTS;
const r3 = (k, v) => typeof v === 'number' ? +v.toFixed(3) : v;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1194, height: 834}, deviceScaleFactor: 1, acceptDownloads: true});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(env.URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);
  const ev = (f, a) => page.evaluate(f, a);
  const box = await page.locator('#cv').boundingBox();
  const shot = async n => { await page.waitForTimeout(150); await page.screenshot({path: shots + n + '.png'}); };
  // Point in 3D → screen
  const P3 = async w => { const b = await page.locator('#cv').boundingBox(); const q = await ev(w => { const q = proj3(camBasis(), w); return q && [q[0], q[1]]; }, w); return q && [b.x + q[0], b.y + q[1]]; };
  const tap = async w => { const q = await P3(w); await page.mouse.click(q[0], q[1]); await page.waitForTimeout(120); };
  const sel = () => ev(() => ({room: UI.room && roomById(UI.room).name, sel: UI.sel, active: UI.active, view: UI.view, floor: UI.floor}));
  const panel = async () => (await page.textContent('#panel')).replace(/\s+/g, ' ');
  await ev(() => {
    addRoom([[0, 0], [6, 0], [6, 4], [0, 4]]);
    const r = P.rooms[0]; r.name = 'Wohnen'; r.walls.forEach((w, i) => { w.len = M(i % 2 ? 4 : 6); });
    const rf = ensureRoof(r, 0); rf.on = true; rf.hk = M(1.0); rf.a = M(45); r.h = M(2.5);
    r.openings.push({id: 'win1', type: 'window', wall: 1, w: M(1.0), h: M(1.2), sill: M(0.9), pos: {t: 0.5}});
    UI.partKind = 'obj'; addPartAt(r, [3.5, 2.5]); const pt = r.parts[0]; pt.name = 'Schrank'; pt.l = M(1.0); pt.t = M(0.6); pt.h = M(1.0);
    UI.sel = null; UI.active = null; commit(); fitPlan(); renderAll();
  });
  await ev(() => { const r = P.rooms[0]; addSection(r, 2, 0.5, 90); });   // S1 from wall C, in the middle
  await ev(() => { setView('3d'); UI.sel = null; renderAll(); });
  await shot('D0_3d_start');
  console.log('0 Flächen:', await ev(() => { const c = {}; PICK3.forEach(e => { c[e.own.kind] = (c[e.own.kind] || 0) + 1; }); return c; }));
  // 1) Tap the object (top face)
  const ob = await ev(() => { const r = P.rooms[0], pg = partGeom(r, r.parts[0]); const c = polyCentroid(pg.F); return [c[0], c[1], 1.0]; });
  await tap(ob);
  const s1 = await sel(); console.log('1 Objekt:', JSON.stringify(s1));
  const p1 = await panel(); console.log('1 Karte:', p1.slice(0, 260));
  console.log('1 Knöpfe:', await ev(() => [...document.querySelectorAll('#panel [data-act^="go3:"]')].map(b => b.textContent)));
  await shot('D1_objekt_gewaehlt');
  // 2) Change a value in the card → 3D shows the new height
  await ev(() => { const r = P.rooms[0], pt = r.parts[0]; commitEdit('e:' + r.id + ':' + pt.id + ':h', '1,6'); });
  console.log('2 Höhe jetzt', await ev(() => partGeom(P.rooms[0], P.rooms[0].parts[0]).pv.h), '| Auswahl bleibt', JSON.stringify((await sel()).sel), '| Flächen Objekt', await ev(() => PICK3.filter(e => e.own.kind === 'part').length));
  // 3) The laser value lands in the active field (height above floor is empty)
  await ev(() => { const r = P.rooms[0], pt = r.parts[0]; setActive('e:' + r.id + ':' + pt.id + ':zb'); assignValue(0.25, 'laser'); });
  console.log('3 Laser → UK', await ev(() => mv(P.rooms[0].parts[0].zb)));
  // 4) Tap the window
  await tap([6, 2, 1.5]);
  console.log('4 Fenster:', JSON.stringify(await sel()), '|', (await panel()).slice(0, 120));
  console.log('4 Knöpfe:', await ev(() => [...document.querySelectorAll('#panel [data-act^="go3:"]')].map(b => b.textContent)));
  // 5) Tap the roof (slope on wall A, 0.5 m from the wall)
  await tap([2.0, 0.5, 1.5]);
  const s5 = await sel(); console.log('5 Dach:', JSON.stringify(s5), '|', (await panel()).slice(0, 140));
  console.log('5 Knöpfe:', await ev(() => [...document.querySelectorAll('#panel [data-act^="go3:"]')].map(b => b.textContent)));
  await shot('D2_dach_gewaehlt');
  // 6) Ceiling, then tap again → behind
  const pt6 = [4.5, 3.5, 0];
  const list6 = await ev(async w => { const q = proj3(camBasis(), w); return hits3([q[0], q[1]]).map(h => h.e.key.split('|')[1]); }, pt6);
  console.log('6 Treffer an der Stelle:', list6.join(', '));
  await tap(pt6); const a6 = (await sel()).sel;
  await tap(pt6); const b6 = (await sel()).sel;
  await tap(pt6); const c6 = (await sel()).sel;
  console.log('6 Tipp 1/2/3:', JSON.stringify(a6), JSON.stringify(b6), JSON.stringify(c6));
  // 7) Jump to the plan: the selection stays, the 3D view is kept afterwards
  await tap(ob);
  await ev(() => { CAM.yaw = -1.7; CAM.pitch = 0.8; draw(); });
  const cam0 = await ev(() => ({yaw: CAM.yaw, pitch: CAM.pitch, dist: CAM.dist}));
  await page.click('[data-act="go3:plan"]'); await page.waitForTimeout(120);
  console.log('7 Grundriss:', JSON.stringify(await sel()), '|', (await panel()).slice(0, 80));
  await shot('D3_sprung_grundriss');
  await ev(() => setView('3d'));
  const cam1 = await ev(() => ({yaw: CAM.yaw, pitch: CAM.pitch, dist: CAM.dist}));
  console.log('7 zurück in 3D, Kamera gleich:', JSON.stringify(cam0) === JSON.stringify(cam1), '| Auswahl', JSON.stringify((await sel()).sel));
  // 8) Zoom in
  await page.click('[data-act="go3:zoom"]'); await page.waitForTimeout(80);
  console.log('8 Zoom:', JSON.stringify(await ev(() => ({t: CAM.t, dist: CAM.dist})), r3));
  await shot('D4_zoom');
  await ev(() => setView('3d'));   // Fit
  // 9) Open section S1 (does the object lie on the line? the list only shows sections that hit it)
  await tap([6, 2, 1.5]);   // Window
  await page.click('[data-act="go3:newsec"]'); await page.waitForTimeout(150);
  const s9 = await ev(() => { const f = findSection(UI.view.slice(4)); return {view: UI.view, name: f && f.s.name, wall: f && f.s.wall, t: f && f.s.pos.t, ssel: UI.ssel}; });
  console.log('9 Schnitt hier (Fenster):', JSON.stringify(s9, r3), '|', (await panel()).slice(0, 100));
  await shot('D5_schnitt_fenster');
  // 10) back in 3D, select the roof, open section S1
  await ev(() => setView('3d'));
  await tap([2.0, 0.5, 1.5]);
  const btns = await ev(() => [...document.querySelectorAll('#panel [data-act^="go3:sec:"]')].map(b => b.dataset.act));
  console.log('10 Schnitte für Dach:', btns.length);
  if (btns.length) { await page.click('[data-act="' + btns[0] + '"]'); await page.waitForTimeout(120); }
  console.log('10 im Schnitt:', JSON.stringify(await ev(() => ({view: UI.view, ssel: UI.ssel}))), '|', (await panel()).slice(0, 80));
  // 11) Select a room from the list, room card
  await ev(() => setView('3d'));
  await page.click('[data-room3]'); await page.waitForTimeout(80);
  console.log('11 Raum:', JSON.stringify((await sel()).sel), '|', (await panel()).slice(0, 90));
  // 12) tap empty space → deselected
  const bx = await page.locator('#cv').boundingBox(); await page.mouse.click(bx.x + 40, bx.y + bx.height - 40); await page.waitForTimeout(80);
  console.log('12 leer:', JSON.stringify((await sel()).sel));
  // 13) Second storey: tapping the room above switches the storey
  await ev(() => { const f = {id: uid(), name: 'OG', elev: 3.0}; P.floors.push(f); UI.floor = f.id; addRoom([[0, 0], [4, 0], [4, 4], [0, 4]]); const r = P.rooms[P.rooms.length - 1]; r.name = 'Kind'; r.h = M(2.4); UI.floor = P.floors[0].id; UI.room = P.rooms[0].id; commit(); setView('3d'); });
  const fl0 = (await sel()).floor;
  await tap([2, 2, 3.0]);
  const s13 = await sel(); console.log('13 OG:', s13.room, JSON.stringify(s13.sel), 'Geschoss gewechselt', s13.floor !== fl0);
  await shot('D6_og');
  await page.click('[data-act="go3:plan"]'); await page.waitForTimeout(100);
  console.log('13 Grundriss OG:', JSON.stringify(await ev(() => ({floor: P.floors.find(f => f.id === UI.floor).name, room: roomById(UI.room).name, sel: UI.sel, rooms: planRooms().map(r => r.name)}))));
  // 14) Tap collar beam and column
  await ev(() => { const r = P.rooms[0]; UI.floor = r.floor; UI.room = r.id; ensureRoof(r, 2).on = true; ensureRoof(r, 2).hk = M(1.0); ensureRoof(r, 2).a = M(45); r.h = M(2.8); addKehlAt(r, [1.0, 2.0]); const bm = r.beams[r.beams.length - 1]; bm.z = M(2.2); commit(); setView('3d'); UI.sel = null; renderAll(); });
  const kb = await ev(() => { const r = P.rooms[0], kg = roomRoof(r).kehl[0]; const F = kg.runs[0].F; const c = polyCentroid(F); return [c[0], c[1], kg.z + kg.kv.hb]; });
  await tap(kb);
  console.log('14 Kehlbalken:', JSON.stringify((await sel()).sel), '|', (await panel()).slice(0, 90));
  await shot('D7_kehlbalken');
  // 15) Tap purlin, dormer, roof window, slope (built-in)
  await ev(() => {
    const r = P.rooms[0]; addBeam(r, 2, 0.9); const pf = r.beams[r.beams.length - 1]; pf.z = M(2.0);
    addOpening(r, 'dormer', 0, 0.25); addOpening(r, 'roofwin', 0, 0.8);
    UI.partKind = 'slope'; addPartAt(r, [5.2, 3.2]);
    commit(); setView('3d'); UI.sel = null; renderAll();
  });
  await page.waitForTimeout(150);
  const cnt = await ev(() => { const c = {}; PICK3.forEach(e => { const k = e.own.kind + (e.own.kind === 'opening' ? ':' + roomById(e.room).openings.find(o => o.id === e.own.id).type : e.own.kind === 'beam' ? ':' + (isCross(roomById(e.room).beams.find(b => b.id === e.own.id)) ? 'kehl' : 'pfette') : ''); c[k] = (c[k] || 0) + 1; }); return c; });
  console.log('15 Flächen:', JSON.stringify(cnt));
  for (const what of ['pfette', 'dormer', 'roofwin', 'slope']) {
    const c = await ev(w => {
      const r = P.rooms[0];
      const own = w === 'pfette' ? {kind: 'beam', id: r.beams.find(b => !isCross(b)).id} : w === 'slope' ? {kind: 'part', id: r.parts.find(p => p.kind === 'slope').id} : {kind: 'opening', id: r.openings.find(o => o.type === w).id};
      const k = key3(r.id, own), es = PICK3.filter(e => e.key === k); if (!es.length) return null;
      const e = es.reduce((a, b) => Math.abs(polyArea(b.S)) > Math.abs(polyArea(a.S)) ? b : a), W = e.W, c = [0, 1, 2].map(j => W.reduce((s, q) => s + q[j], 0) / W.length);
      return c;
    }, what);
    if (!c) { console.log('15', what, 'keine Fläche'); continue; }
    await page.mouse.click(5, 5); await tap(c);
    let s = await sel(); let n = 0;
    while (n < 5 && !((what === 'pfette' && s.sel && s.sel.kind === 'beam') || (what === 'slope' && s.sel && s.sel.kind === 'part') || ((what === 'dormer' || what === 'roofwin') && s.sel && s.sel.kind === 'opening'))) { await tap(c); s = await sel(); n++; }
    console.log('15', what, '→', JSON.stringify(s.sel), 'nach', n + 1, 'Tipp(s) |', (await panel()).slice(0, 60));
  }
  await shot('D8_mehr');
  env.finish(errs);
  await browser.close();
})();
