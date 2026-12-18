// Version 0.5: purlins (bound to a wall): create in a section, measure, estimate (handles), hip, solids, export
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
  const ev = (f, a) => page.evaluate(f, a);

  // Room 5 x 4, gable roof 45° (slopes on A–B and C–D), knee wall 1.0, ceiling 2.6
  await ev(() => {
    addRoom([[0, 0], [5, 0], [5, 4], [0, 4]]); const r = P.rooms[0]; [5, 4, 5, 4].forEach((v, i) => r.walls[i].len = M(v, 'laser'));
    [0, 2].forEach(i => { const x = ensureRoof(r, i); x.on = true; x.hk = M(1.0, 'laser'); x.a = M(45, 'hand'); });
    r.h = M(2.6, 'laser'); addSection(r, 0, 0.5, 90);
    UI.sel = null; UI.active = null; UI.ssel = {kind: 'roof', wall: 0}; commit(); renderAll();
  });
  await page.waitForTimeout(150);
  const v0 = await ev(() => { const x = roomRoof(P.rooms[0]); return {vol: x.vol, a2: x.a2, woflv: x.woflv}; });
  console.log('ohne Pfette:', JSON.stringify(v0, r3));

  // Create a purlin on wall A–B via the roof card and measure it with the laser
  await page.click('[data-act="addBeamW:0"]'); await page.waitForTimeout(100);
  console.log('Ziel nach Anlegen:', await ev(() => UI.active), '| Auswahl:', JSON.stringify(await ev(() => UI.ssel)), '| Schätzung:', JSON.stringify(await ev(() => { const b = P.rooms[0].beams[0]; return {wall: b.wall, xE: b.xE, bE: b.bE, zE: b.zE}; })));
  await page.screenshot({path: shots + '50_pfette_neu.png'});
  await page.click('#laserPill'); await page.waitForTimeout(400);
  const order = [];
  for (const v of [1.9, 1.0, 0.24]) { order.push(await ev(() => UI.active)); await ev(v => window.__laser.press(v), v); await page.waitForTimeout(120); }
  const bm = await ev(() => { const b = P.rooms[0].beams[0]; return {x: mv(b.x), b: mv(b.b), z: mv(b.z), active: UI.active}; });
  console.log('Reihenfolge:', order.map(p => p && p.split(':').pop()).join(' → '), '| Pfette gemessen:', JSON.stringify(bm));
  const pb = await ev(() => { const r = P.rooms[0], pr = sectionProfile(r, r.sections[0]); return {line: pr.line, beams: pr.beams.map(b => ({ta: b.ta, tb: b.tb, z: b.z, polys: b.polys, vis: b.visible}))}; });
  console.log('Schnitt mit Pfette:', JSON.stringify(pb, r3));
  const v1 = await ev(() => { const x = roomRoof(P.rooms[0]); return {vol: x.vol, vol0: x.vol0, a2: x.a2, woflv: x.woflv, strips: x.strips.map(s => [s.d0, s.d1, s.z])}; });
  console.log('mit Pfette:', JSON.stringify(v1, r3), '(erwartet vol = 39,2 − 0,24·0,22·5 = 38,936, vol0 39,2, a2 10, WoFlV 15)');
  console.log('Giebelwand D–A Oberkante:', JSON.stringify(await ev(() => { const rf = roomRoof(P.rooms[0]); return wallTopProfile(rf, rf.base[3], rf.base[0]); }), r3));
  await page.screenshot({path: shots + '51_pfette_schnitt.png'});

  // second purlin on C–D, estimated only; drag the handles
  await ev(() => { UI.ssel = {kind: 'roof', wall: 2}; renderAll(); });
  await page.click('[data-act="addBeamW:2"]'); await page.waitForTimeout(150);
  const hs = await ev(() => secHandles.map(h => ({kind: h.kind, x: h.x, y: h.y})));
  console.log('Pfetten-Griffe:', JSON.stringify(hs, r3));
  const sbox = await page.locator('#cv').boundingBox();
  const before = await ev(() => { const b = P.rooms[0].beams[1]; return {xE: b.xE, zE: b.zE, bE: b.bE}; });
  const hm = hs.find(h => h.kind === 'bm');
  if (hm) {
    await page.mouse.move(sbox.x + hm.x, sbox.y + hm.y); await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(sbox.x + hm.x - k * 4, sbox.y + hm.y - k * 3);
    await page.screenshot({path: shots + '52_pfette_ziehen.png'});
    await page.mouse.up(); await page.waitForTimeout(100);
  }
  const hb = (await ev(() => secHandles.map(h => ({kind: h.kind, x: h.x, y: h.y})))).find(h => h.kind === 'bb');
  if (hb) {
    await page.mouse.move(sbox.x + hb.x, sbox.y + hb.y); await page.mouse.down();
    for (let k = 1; k <= 5; k++) await page.mouse.move(sbox.x + hb.x - k * 3, sbox.y + hb.y);
    await page.mouse.up(); await page.waitForTimeout(100);
  }
  const after = await ev(() => { const b = P.rooms[0].beams[1]; return {xE: b.xE, zE: b.zE, bE: b.bE}; });
  console.log('Pfette C–D gezogen:', JSON.stringify(before), '->', JSON.stringify(after));
  await page.screenshot({path: shots + '53_pfetten_zwei.png'});

  // Add a hip on wall B–C: the purlins run into it
  await ev(() => { const r = P.rooms[0], x = ensureRoof(r, 1); x.on = true; x.hk = M(1.0, 'laser'); x.a = M(45, 'hand'); UI.sel = null; UI.ssel = null; UI.active = null; commit(); setView('plan'); renderAll(); });
  const v2 = await ev(() => { const r = P.rooms[0], x = roomRoof(r), m = roomVolumeMesh(r); return {vol: x.vol, vol0: x.vol0, a2: x.a2, woflv: x.woflv, pieces: x.pieces.length, beamFaces: x.faces.filter(f => f.pl && f.pl.beam).length, mesh: [m.closed, m.vol], beamSolids: beamSolids(r).map(b => [b.mesh.closed, b.mesh.vol])}; });
  console.log('mit Walm:', JSON.stringify(v2, r3));
  await ev(() => { fitPlan(); renderAll(); }); await page.screenshot({path: shots + '54_plan_pfetten.png'});
  await ev(() => { setView('3d'); fit3D(); renderAll(); }); await page.waitForTimeout(150);
  await page.screenshot({path: shots + '55_3d_pfetten.png'});
  await ev(() => { CAM.yaw += 2.2; CAM.pitch = 0.25; draw(); });
  await page.screenshot({path: shots + '56_3d_pfetten2.png'});

  // Delete a purlin (card in the section)
  await ev(() => { setView('sec:' + P.rooms[0].sections[0].id); UI.ssel = {kind: 'beam', id: P.rooms[0].beams[1].id}; renderAll(); }); await page.waitForTimeout(100);
  const delId = await ev(() => P.rooms[0].beams[1].id);
  await page.click('[data-act="delBeam:' + delId + '"]'); await page.waitForTimeout(80);
  console.log('Pfetten nach Löschen:', await ev(() => [P.rooms[0].beams.length, JSON.stringify(UI.ssel)]));
  await ev(() => { setView('plan'); renderAll(); });

  // Export
  await page.click('#bMenu'); await page.click('#mExport'); await page.waitForTimeout(80);
  await page.click('#expGo');
  await page.waitForSelector('#expOut a', {timeout: 60000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#expOut a')]);
  await dl.saveAs(env.OUT + 'out9.3dm');
  console.log('Export:', fs.statSync(env.OUT + 'out9.3dm').size, 'Byte');
  fs.writeFileSync(env.OUT + 'project9.json', await ev(() => JSON.stringify(P)));
  env.finish(errs);
  await browser.close();
})();
