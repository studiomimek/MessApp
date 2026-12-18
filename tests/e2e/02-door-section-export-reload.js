const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const URL = env.URL;
const shots = env.SHOTS;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1180, height: 820}, deviceScaleFactor: 1, acceptDownloads: true});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(URL); await page.waitForTimeout(300);
  await page.click('#laserPill'); await page.waitForTimeout(300);
  await page.click('[data-tool="sketch"]');
  const box = await page.locator('#cv').boundingBox(); const ox = box.x, oy = box.y;
  const path = [[150, 150], [450, 150], [450, 300], [600, 300], [600, 560], [150, 560], [150, 150]];
  await page.mouse.move(ox + path[0][0], oy + path[0][1]); await page.mouse.down();
  for (let k = 1; k < path.length; k++) { const [x0, y0] = path[k - 1], [x1, y1] = path[k]; for (let t = 1; t <= 20; t++) await page.mouse.move(ox + x0 + (x1 - x0) * t / 20 + (Math.random() - .5) * 6, oy + y0 + (y1 - y0) * t / 20 + (Math.random() - .5) * 6); }
  await page.mouse.up(); await page.waitForTimeout(200);
  // Values matching the sketch (A–B at the bottom, counter-clockwise)
  const vals = [7.482, 4.297, 2.452, 2.521, 5.034, 6.823];
  for (const v of vals) { await page.evaluate(v => window.__laser.press(v), v); await page.waitForTimeout(80); }
  let st = await page.evaluate(() => { const r = P.rooms[0], s = solveRoom(r); return {gap: s.gap, area: s.area, angles: s.angles.map(a => +a.toFixed(3)), lens: s.lens.map(x => +x.toFixed(4)), status: roomStatus(r)}; });
  console.log('Raum:', JSON.stringify(st));
  await page.screenshot({path: shots + '10_raum.png'});
  // Diagonal A–C? (B–F suggested) via the tool
  // Put a door on wall A–B
  await page.click('[data-tool="door"]');
  const pA = await page.evaluate(() => { const r = P.rooms[0], s = solveRoom(r); return w2s(lerp(s.pts[0], s.pts[1], 0.25)); });
  await page.mouse.click(ox + pA[0], oy + pA[1]); await page.waitForTimeout(100);
  console.log('aktiv nach Tür:', await page.evaluate(() => UI.active), await page.textContent('#targetLbl'));
  await page.evaluate(() => window.__laser.press(0.885)); await page.waitForTimeout(60);
  console.log('aktiv nach Breite:', await page.textContent('#targetLbl'));
  await page.evaluate(() => window.__laser.press(1.205)); await page.waitForTimeout(60);
  await page.evaluate(() => window.__laser.press(2.010)); await page.waitForTimeout(60);
  st = await page.evaluate(() => { const r = P.rooms[0], o = r.openings[0], sp = openingSpan(r, o); return {o, s0: sp.s0, locked: sp.locked, active: UI.active}; });
  console.log('Tür:', JSON.stringify(st));
  // Window on wall E–F
  await page.click('[data-tool="window"]');
  const pW = await page.evaluate(() => { const r = P.rooms[0], s = solveRoom(r); return w2s(lerp(s.pts[4], s.pts[5], 0.6)); });
  await page.mouse.click(ox + pW[0], oy + pW[1]); await page.waitForTimeout(100);
  for (const v of [1.26, 0.8, 1.385, 0.87]) { await page.evaluate(v => window.__laser.press(v), v); await page.waitForTimeout(60); }
  // Dormer on wall F–A
  await page.click('[data-tool="dormer"]');
  const pG = await page.evaluate(() => { const r = P.rooms[0], s = solveRoom(r); return w2s(lerp(s.pts[5], s.pts[0], 0.5)); });
  await page.mouse.click(ox + pG[0], oy + pG[1]); await page.waitForTimeout(100);
  for (const v of [1.6, 2.4]) { await page.evaluate(v => window.__laser.press(v), v); await page.waitForTimeout(60); }
  await page.screenshot({path: shots + '11_oeffnungen.png'});
  // Section from wall F–A (left) across to the right
  await page.click('[data-tool="section"]');
  const sec = await page.evaluate(() => { const r = P.rooms[0], s = solveRoom(r); const a = lerp(s.pts[5], s.pts[0], 0.3); return [w2s([a[0] - 0.5, a[1]]), w2s([a[0] + 6, a[1]])]; });
  await page.mouse.move(ox + sec[0][0], oy + sec[0][1]); await page.mouse.down();
  for (let t = 1; t <= 15; t++) await page.mouse.move(ox + sec[0][0] + (sec[1][0] - sec[0][0]) * t / 15, oy + sec[0][1] + (sec[1][1] - sec[0][1]) * t / 15 + 3);
  await page.mouse.up(); await page.waitForTimeout(200);
  st = await page.evaluate(() => ({view: UI.view, active: UI.active, sec: P.rooms[0].sections[0]}));
  console.log('Schnitt:', JSON.stringify(st));
  // Knee wall left (target after creating), ceiling, knee wall right by laser (0.5: values belong to the walls)
  await page.evaluate(v => window.__laser.press(v), 0.985); await page.waitForTimeout(60);
  await page.evaluate(() => setActive('h:' + P.rooms[0].id)); await page.evaluate(v => window.__laser.press(v), 2.405); await page.waitForTimeout(60);
  await page.evaluate(() => { const f = findSection(UI.view.slice(4)), ln = sectionLine(f.r, f.s); setActive('rf:' + f.r.id + ':' + ln.wallEnd + ':hk'); }); await page.evaluate(v => window.__laser.press(v), 1.02); await page.waitForTimeout(60);
  // Pitch left/right by hand (roof card of the respective wall)
  await page.evaluate(() => { const f = findSection(UI.view.slice(4)); UI.ssel = {kind: 'roof', wall: f.s.wall}; renderAll(); startEdit('rf:' + f.r.id + ':' + f.s.wall + ':a'); });
  await page.fill('#edIn', '45,5'); await page.press('#edIn', 'Enter'); await page.waitForTimeout(100);
  await page.evaluate(() => { const f = findSection(UI.view.slice(4)), ln = sectionLine(f.r, f.s); UI.ssel = {kind: 'roof', wall: ln.wallEnd}; renderAll(); startEdit('rf:' + f.r.id + ':' + ln.wallEnd + ':a'); });
  await page.fill('#edIn', '38'); await page.press('#edIn', 'Enter'); await page.waitForTimeout(100);
  await page.screenshot({path: shots + '12_schnitt.png'});
  // Dormer on wall F–A: measure the wall height
  await page.evaluate(() => { const r = P.rooms[0], o = r.openings.find(q => q.type === 'dormer'); UI.ssel = {kind: 'dormer', id: o.id}; setActive('o:' + r.id + ':' + o.id + ':gh'); });
  await page.evaluate(v => window.__laser.press(v), 2.15); await page.waitForTimeout(60);
  st = await page.evaluate(() => { const f = findSection(UI.view.slice(4)); const ln = sectionLine(f.r, f.s); return {W: ln.W, walls: f.r.walls.map(w => w.roof && w.roof.on ? [mv(w.roof.hk), mv(w.roof.a)] : null), h: mv(f.r.h), prof: sectionProfile(f.r, f.s).pts.map(p => p.map(x => +x.toFixed(3))), inbox: P.inbox.length}; });
  console.log('Profil:', JSON.stringify(st));
  await page.screenshot({path: shots + '13_schnitt_gaube.png'});
  await page.click('[data-view="3d"]'); await page.waitForTimeout(200);
  await page.screenshot({path: shots + '14_3d.png'});
  await page.click('[data-view="plan"]'); await page.waitForTimeout(200);
  await page.evaluate(() => { UI.sel = null; renderAll(); });
  await page.screenshot({path: shots + '15_plan_fertig.png'});
  // Export
  await page.click('#bMenu'); await page.click('#mExport'); await page.check('#expAxes'); await page.click('#expGo');
  await page.waitForSelector('#expOut a', {timeout: 30000});
  await page.screenshot({path: shots + '16_export.png'});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#expOut a')]);
  await dl.saveAs(env.OUT + 'out.3dm');
  console.log('Download:', dl.suggestedFilename(), fs.statSync(env.OUT + 'out.3dm').size);
  // Save the project file and reload (persistence)
  fs.writeFileSync(env.OUT + 'project.json', await page.evaluate(() => JSON.stringify(P)));
  await page.reload(); await page.waitForTimeout(500);
  console.log('nach Reload:', await page.evaluate(() => ({rooms: P.rooms.length, walls: P.rooms[0].walls.map(w => w.len && w.len.v), secs: P.rooms[0].sections.length, pill: document.querySelector('#laserPill').textContent})));
  env.finish(errs);
  await browser.close();
})();
