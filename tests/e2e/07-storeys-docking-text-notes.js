// Version 0.3: storeys, docking with a shared door, text notes, dimension chain export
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
  await page.click('#bMeasure'); await page.waitForTimeout(400);
  console.log('Laser:', await page.textContent('#laserPill'));

  // Room 1: 4 x 3, door on wall B–C (x = 4)
  await ev(() => { addRoom([[0, 0], [4, 0], [4, 3], [0, 3]]); const r = P.rooms[0]; [4, 3, 4, 3].forEach((v, i) => r.walls[i].len = M(v, 'laser')); commit(); renderAll(); });
  await ev(() => { const r = P.rooms[0]; addOpening(r, 'door', 1, 0.5); const o = r.openings[0]; o.w = M(0.9, 'laser'); o.h = M(2.0, 'laser'); o.pos = {ref: 'a', d: M(1.0, 'laser')}; commit(); renderAll(); });
  // Room 2: 3 x 3 roughly to the right of it
  await ev(() => { addRoom([[5, 0.5], [8, 0.5], [8, 3.5], [5, 3.5]]); const r = P.rooms[1]; [3, 3, 3, 3].forEach((v, i) => r.walls[i].len = M(v, 'laser')); commit(); renderAll(); });
  // Docking via the UI: select wall D–A of room 2, button, then tap a wall of room 1
  await ev(() => { UI.room = P.rooms[1].id; UI.sel = {kind: 'wall', i: 3}; UI.active = null; renderAll(); });
  await page.click('[data-act="dockStart:3"]'); await page.waitForTimeout(100);
  console.log('Werkzeug:', await ev(() => UI.tool), '| Hinweis:', (await page.textContent('#hint')).trim().slice(0, 80));
  const tapW = await ev(() => { const p = w2s([4, 1.5]); return p; });
  await page.mouse.click(box.x + tapW[0], box.y + tapW[1]); await page.waitForTimeout(150);
  console.log('Dock:', JSON.stringify(await ev(() => P.rooms[1].dock), r3), '| aktiv:', await ev(() => UI.active));
  // Wall thickness 0.24 by laser (the active field is the wall thickness)
  await ev(() => window.__laser.press(0.24)); await page.waitForTimeout(120);
  const pB1 = await ev(() => solveRoom(P.rooms[1]).pts);
  console.log('Raum 2 nach Wandstärke:', JSON.stringify(pB1, r3));
  await page.screenshot({path: shots + '30_dock_wand.png'});
  // Drag along the wall (allowed without an anchor)
  await ev(() => { UI.sel = null; UI.active = null; setTool('select'); renderAll(); });
  const c0 = await ev(() => w2s([6.5, 1.5])), c1 = await ev(() => w2s([7.5, 0.7]));
  await page.mouse.move(box.x + c0[0], box.y + c0[1]); await page.mouse.down();
  await page.mouse.move(box.x + (c0[0] + c1[0]) / 2, box.y + (c0[1] + c1[1]) / 2, {steps: 4}); await page.mouse.move(box.x + c1[0], box.y + c1[1], {steps: 4}); await page.mouse.up();
  await page.waitForTimeout(120);
  console.log('nach Ziehen: e =', await ev(() => P.rooms[1].dock.e), '| pts', JSON.stringify(await ev(() => solveRoom(P.rooms[1]).pts), r3));
  // Link the door
  await ev(() => { UI.room = P.rooms[1].id; UI.sel = {kind: 'wall', i: 3}; UI.active = null; renderAll(); });
  const did = await ev(() => P.rooms[0].openings[0].id);
  // since 0.8 the door in the docking wall is already linked automatically; otherwise link it as before
  const auto = await ev(() => P.rooms[1].openings.some(o => o.link));
  console.log('Tür automatisch verbunden (0.8):', auto);
  if (auto) await ev(() => { const r = P.rooms[1], o = r.openings.find(q => q.link); selectItem(r, {kind: 'opening', id: o.id}); UI.active = 'o:' + r.id + ':' + o.id + ':d'; renderAll(); });
  else { await page.click('[data-act="linkDoor:' + did + '"]'); await page.waitForTimeout(100); }
  const lk = await ev(() => { const r = P.rooms[1], o = r.openings.find(q => q.link) || r.openings[0]; const sp = openingSpan(r, o); return {link: o.link, active: UI.active, w: sp.w, mid: sp.g.at((sp.s0 + sp.s1) / 2), ref: field(UI.active).label}; });
  console.log('verbunden:', JSON.stringify(lk, r3));
  await ev(() => window.__laser.press(1.2)); await page.waitForTimeout(120);
  const an = await ev(() => { const r = P.rooms[1], o = r.openings[0]; return {pos: o.pos, anchor: !!dockAnchor(r), pts: solveRoom(r).pts, mid: (() => { const sp = openingSpan(r, o); return sp.g.at((sp.s0 + sp.s1) / 2); })(), pmid: (() => { const a = P.rooms[0], sp = openingSpan(a, a.openings[0]); return sp.g.at((sp.s0 + sp.s1) / 2); })()}; });
  console.log('mit Anker:', JSON.stringify(an, r3));
  console.log('Seitenleiste:', (await page.textContent('#panel')).replace(/\s+/g, ' ').slice(0, 260));
  await page.screenshot({path: shots + '31_dock_tuer.png'});
  // Dragging is now locked
  await ev(() => { UI.sel = null; UI.active = null; renderAll(); });
  const e0 = await ev(() => P.rooms[1].dock.e);
  await page.mouse.move(box.x + c0[0], box.y + c0[1]); await page.mouse.down(); await page.mouse.move(box.x + c1[0], box.y + c1[1], {steps: 6}); await page.mouse.up(); await page.waitForTimeout(100);
  console.log('Ziehen mit Anker: e vorher', e0, 'nachher', await ev(() => P.rooms[1].dock.e), '| Ecke A', JSON.stringify(await ev(() => solveRoom(P.rooms[1]).pts[0]), r3));
  // Neighbour changes: door 0.5 further, room 1 wider
  await ev(() => { const a = P.rooms[0]; a.openings[0].pos.d = M(1.5, 'hand'); commit(); renderAll(); });
  console.log('Tür +0,5:', JSON.stringify(await ev(() => solveRoom(P.rooms[1]).pts), r3));
  await ev(() => { const a = P.rooms[0]; a.walls[0].len = M(4.5, 'hand'); a.walls[2].len = M(4.5, 'hand'); commit(); renderAll(); });
  console.log('Raum 1 4,5 breit:', JSON.stringify(await ev(() => solveRoom(P.rooms[1]).pts), r3));
  // Undo/Redo
  await ev(() => { undo(); }); await page.waitForTimeout(50);
  console.log('Undo:', JSON.stringify(await ev(() => solveRoom(P.rooms[1]).pts[0]), r3));
  await ev(() => { redo(); }); await page.waitForTimeout(50);
  console.log('Redo:', JSON.stringify(await ev(() => solveRoom(P.rooms[1]).pts[0]), r3));

  // Text note
  await ev(() => { UI.sel = null; UI.room = null; setTool('note'); renderAll(); });
  await page.click('[data-ab="text"]').catch(e => console.log('kein Text-Knopf', e.message));
  const tp = await ev(() => w2s([1, 4]));
  await page.mouse.click(box.x + tp[0], box.y + tp[1]); await page.waitForTimeout(150);
  await page.fill('#askTxt', 'Heizkörper unter Fenster'); await page.click('.ov.on [data-a="1"]'); await page.waitForTimeout(100);
  console.log('Notizen:', JSON.stringify(await ev(() => P.notes.map(n => ({type: n.type, text: n.text, p: n.p, floor: n.floor === UI.floor})))));
  await ev(() => { setTool('select'); fitPlan(); renderAll(); });
  await page.screenshot({path: shots + '32_plan_dock_text.png'});

  // Storeys: new storey above, room there, overlay
  await page.click('#pname'); await page.waitForTimeout(100);
  await page.click('[data-fl="add:up"]'); await page.waitForTimeout(150);
  const fl = await ev(() => ({floors: P.floors.map(f => [f.name, f.elev]), cur: UI.floor, ov: UI.overlay, plan: planRooms().length, pname: $('#pname').textContent}));
  console.log('Geschosse:', JSON.stringify(fl));
  await ev(() => { addRoom([[0.5, 0.5], [7, 0.5], [7, 3.5], [0.5, 3.5]]); const r = P.rooms[2]; [6.5, 3, 6.5, 3].forEach((v, i) => r.walls[i].len = M(v, 'hand')); UI.sel = null; UI.active = null; commit(); renderAll(); });
  console.log('Raum 3 Geschoss:', await ev(() => floorOf(P.rooms[2]).name), '| Liste:', await ev(() => planRooms().map(r => r.name)));
  await page.screenshot({path: shots + '33_og_ueberlagert.png'});
  // Move a whole storey
  await page.click('#pname'); await page.waitForTimeout(80); await page.click('[data-fl="move"]'); await page.waitForTimeout(80);
  console.log('Werkzeug:', await ev(() => UI.tool));
  const m0 = await ev(() => w2s([3, 2])), m1 = await ev(() => w2s([2.5, 1.5]));
  await page.mouse.move(box.x + m0[0], box.y + m0[1]); await page.mouse.down(); await page.mouse.move(box.x + m1[0], box.y + m1[1], {steps: 5}); await page.mouse.up(); await page.waitForTimeout(100);
  console.log('Raum 3 verschoben:', JSON.stringify(await ev(() => solveRoom(P.rooms[2]).pts[0]), r3), '| Raum 1 bleibt:', JSON.stringify(await ev(() => solveRoom(P.rooms[0]).pts[0]), r3));
  await page.click('[data-ab="toSelect"]').catch(() => ev(() => setTool('select')));
  await ev(() => { UI.view = '3d'; renderAll(); }); await page.waitForTimeout(200);
  await page.screenshot({path: shots + '34_3d_geschosse.png'});
  await ev(() => { UI.view = 'plan'; renderAll(); });
  // Storey name via the settings
  await page.click('#bMenu'); await page.click('#mSettings').catch(() => {}); await page.waitForTimeout(80);
  console.log('Einstellungen Geschoss:', await page.inputValue('#sFloor').catch(e => 'n/a ' + e.message));
  await page.keyboard.press('Escape'); await ev(() => closeOv && closeOv());
  // back to the ground floor
  await page.click('#pname'); await page.waitForTimeout(80);
  const eg = await ev(() => P.floors[0].id);
  await page.click('[data-fl="go:' + eg + '"]'); await page.waitForTimeout(100);
  console.log('zurück:', await ev(() => [floorOf({floor: UI.floor}).name, planRooms().map(r => r.name)]));

  // Export
  await page.click('#bMenu'); await page.click('#mExport'); await page.waitForTimeout(80);
  console.log('Export-Info:', await page.textContent('#expInfo'));
  await page.click('#expAxes');
  await page.click('#expGo');
  await page.waitForSelector('#expOut a', {timeout: 60000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#expOut a')]);
  await dl.saveAs(env.OUT + 'out7.3dm');
  console.log('Export:', fs.statSync(env.OUT + 'out7.3dm').size, 'Byte');
  // Save/load
  await page.waitForTimeout(600);
  await page.reload(); await page.waitForTimeout(400);
  console.log('nach Reload:', JSON.stringify(await ev(() => ({rooms: P.rooms.length, floors: P.floors.length, dock: P.rooms[1].dock && P.rooms[1].dock.door != null, pts: solveRoom(P.rooms[1]).pts[0], notes: P.notes.length, floor: floorOf({floor: UI.floor}).name})), r3));
  // Undock
  await ev(() => { UI.room = P.rooms[1].id; UI.sel = {kind: 'wall', i: 3}; renderAll(); });
  const din0 = await ev(() => doorDin(P.rooms[0], P.rooms[0].openings[0]));
  await page.click('[data-act="undock"]'); await page.waitForTimeout(100);
  console.log('gelöst:', JSON.stringify(await ev(() => { const c = P.rooms[1], o = c.openings[0], sp = o && openingSpan(c, o); return {dock: c.dock, ops: c.openings.length, pts: solveRoom(c).pts, t: c.walls[3].t, door: o && {link: o.link, w: o.w && o.w.v, swing: o.swing, din: doorDin(c, o), mid: sp.g.at((sp.s0 + sp.s1) / 2)}}; }), r3), '| DIN Raum 1:', din0);
  env.finish(errs);
  await browser.close();
})();
