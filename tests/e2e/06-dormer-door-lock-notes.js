// Version 0.2 (adapted to 0.5): dormer from the plan, door swing, locking, moving a wall, snap, notes, hiding, tabs, laser button
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const URL = env.URL;
const shots = env.SHOTS;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1148, height: 740}, deviceScaleFactor: 1, acceptDownloads: true});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);
  const box = await page.locator('#cv').boundingBox(); const ox = box.x, oy = box.y;
  const ev = (f, a) => page.evaluate(f, a);
  console.log('Pill:', await page.textContent('#laserPill'), '| Messen-Klasse:', await page.getAttribute('#bMeasure', 'class'));
  // Measure without a connection -> device picker -> connected
  await page.click('#bMeasure'); await page.waitForTimeout(400);
  console.log('nach Messen-Knopf:', await page.textContent('#laserPill'));

  // Room 4 x 3 m, measure the walls
  await ev(() => { addRoom([[0, 0], [4, 0], [4, 3], [0, 3]]); });
  for (const v of [4.0, 3.0, 4.0]) { await ev(v => window.__laser.press(v), v); await page.waitForTimeout(60); }
  // Dormer on wall A–B (bottom), width, distance, height of the dormer wall
  await ev(() => { addOpening(P.rooms[0], 'dormer', 0, 0.5); });
  for (const v of [1.6, 1.2, 2.2]) { await ev(v => window.__laser.press(v), v); await page.waitForTimeout(60); }
  await ev(() => { const r = P.rooms[0], o = r.openings[0]; field('o:' + r.id + ':' + o.id + ':ga').set(M(10, 'hand')); commit(); renderAll(); });
  console.log('Gaube:', JSON.stringify(await ev(() => { const r = P.rooms[0], o = r.openings[0]; return {gh: o.gh && o.gh.v, ga: o.ga && o.ga.v, geom: dormerGeom(r, o)}; }), (k, v) => typeof v === 'number' ? +v.toFixed(3) : v));
  // Section from wall A–B through the dormer
  await ev(() => { addSection(P.rooms[0], 0, 0.5, 90); });
  await ev(() => { const r = P.rooms[0], x = ensureRoof(r, 0); x.on = true; x.hk = M(1.0, 'laser'); x.a = M(45, 'hand'); r.h = M(2.6, 'laser'); commit(); renderAll(); });
  await page.waitForTimeout(150);
  const prof = await ev(() => { const r = P.rooms[0], s = r.sections[0], pr = sectionProfile(r, s); return {line: pr.line.map(p => p.map(v => +v.toFixed(3))), dormers: pr.dormers.length, geom: dormerGeom(r, r.openings[0])}; });
  console.log('Schnitt mit Gaube:', JSON.stringify(prof));
  console.log('Seitenleiste Schnitt enthält Gaube:', (await page.textContent('#panel')).includes('Gaube'));
  await page.screenshot({path: shots + '20_schnitt_gaube.png'});
  await page.click('[data-view="3d"]'); await page.waitForTimeout(200);
  await page.screenshot({path: shots + '21_3d_gaube.png'});
  await page.click('[data-view="plan"]'); await page.waitForTimeout(150);
  await ev(() => { UI.sel = null; UI.active = null; fitPlan(); renderAll(); });
  await page.screenshot({path: shots + '22_plan_gaube.png'});

  // Door on wall B–C, swing/handing
  await ev(() => { addOpening(P.rooms[0], 'door', 1, 0.3); });
  const d0 = await ev(() => { const r = P.rooms[0], o = r.openings[1]; return doorDin(r, o); });
  await page.click('[data-act="oswing:out"]'); await page.waitForTimeout(80);
  const d1 = await ev(() => { const r = P.rooms[0], o = r.openings[1]; return [o.swing, doorDin(r, o)]; });
  await page.click('[data-act="odin:' + (d1[1] === 'L' ? 'R' : 'L') + '"]'); await page.waitForTimeout(80);
  const d2 = await ev(() => { const r = P.rooms[0], o = r.openings[1]; return [o.swing, o.hinge, doorDin(r, o)]; });
  console.log('Tür DIN: Start', d0, '| nach außen', d1, '| gewechselt', d2);
  await page.screenshot({path: shots + '23_tuer.png'});

  // Locking: wall D–A estimated -> lock
  await ev(() => { UI.sel = null; UI.active = null; renderAll(); });
  const lockSel = '[data-lock="w:' + (await ev(() => P.rooms[0].id)) + ':3"]';
  await page.click(lockSel); await page.waitForTimeout(80);
  console.log('Wand D–A gesperrt:', JSON.stringify(await ev(() => P.rooms[0].walls[3].len)));
  await page.click(lockSel); await page.waitForTimeout(80);   // unlock (without confirmation, as it is only locked)
  console.log('Wand D–A frei:', JSON.stringify(await ev(() => P.rooms[0].walls[3].len)));
  // Lock the distance of the door
  const doorLock = await ev(() => { const r = P.rooms[0]; return '[data-lock="o:' + r.id + ':' + r.openings[1].id + ':d"]'; });
  await ev(() => { const r = P.rooms[0]; selectItem(r, {kind: 'opening', id: r.openings[1].id}); });
  await page.click(doorLock); await page.waitForTimeout(80);
  console.log('Tür-Abstand gesperrt:', JSON.stringify(await ev(() => { const r = P.rooms[0], o = r.openings[1]; return [o.pos, openingSpan(r, o).locked]; })));

  // Move a wall: second room without dimensions, drag wall B–C
  await ev(() => { addRoom([[6, 0], [9, 0], [9, 2.5], [6, 2.5]]); UI.sel = null; UI.active = null; fitPlan(); renderAll(); });
  const r2 = await ev(() => P.rooms[1].id);
  const m = await ev(() => { const s = solveRoom(P.rooms[1]); return w2s(lerp(s.pts[1], s.pts[2], .5)); });
  await page.mouse.click(ox + m[0], oy + m[1]); await page.waitForTimeout(60);   // 0.5: select first, then drag
  await page.mouse.move(ox + m[0], oy + m[1]); await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(ox + m[0] + k * 6.3, oy + m[1] + 1);
  await page.mouse.up(); await page.waitForTimeout(150);
  console.log('nach Wand ziehen (Fang an):', JSON.stringify(await ev(() => P.rooms[1].sketch)), 'Auswahl', JSON.stringify(await ev(() => UI.sel)));
  // Snap off, drag a corner freely
  await page.click('[data-tool="snap"]'); await page.waitForTimeout(50);
  console.log('Fang:', await ev(() => P.settings.snap), await page.textContent('[data-tool="snap"]'));
  await page.click('[data-tool="snap"]');

  // Tabs: only sections of the selected room
  const tabs = async () => (await page.$$eval('#tabs button', b => b.map(x => x.textContent.trim())));
  console.log('Reiter Raum 2:', await tabs());
  await ev(() => { UI.room = P.rooms[0].id; renderAll(); });
  console.log('Reiter Raum 1:', await tabs());

  // Hiding
  await ev(() => { UI.room = P.rooms[1].id; UI.sel = null; UI.roomList = true; renderAll(); });
  await page.click('[data-act="hide:' + r2 + '"]'); await page.waitForTimeout(80);
  console.log('Raum 2 ausgeblendet:', await ev(() => [P.rooms[1].hidden, UI.room === P.rooms[0].id, hitPlan(w2s([7.5, 1.2]))]));
  await page.screenshot({path: shots + '24_ausgeblendet.png'});
  await page.click('[data-act="hide:' + r2 + '"]'); await page.waitForTimeout(80);

  // Draw and erase a note
  await page.click('[data-tool="note"]');
  await page.mouse.move(ox + 100, oy + 600); await page.mouse.down();
  for (let k = 1; k <= 20; k++) await page.mouse.move(ox + 100 + k * 8, oy + 600 + Math.sin(k / 3) * 20);
  await page.mouse.up(); await page.waitForTimeout(100);
  console.log('Notizen:', await ev(() => P.notes.length), (await ev(() => P.notes[0].pts.length)) + ' Punkte');
  await page.screenshot({path: shots + '25_notiz.png'});
  await page.click('[data-ab="erase"]');
  await page.mouse.move(ox + 180, oy + 560); await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(ox + 180, oy + 560 + k * 8);
  await page.mouse.up(); await page.waitForTimeout(100);
  console.log('Notizen nach Radieren:', await ev(() => P.notes.length));
  await page.click('[data-ab="pen"]');
  await page.mouse.move(ox + 100, oy + 650); await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(ox + 100 + k * 10, oy + 650);
  await page.mouse.up(); await page.waitForTimeout(100);
  console.log('Notizen nach zweitem Strich:', await ev(() => [P.notes.length, UI.tool, UI.noteMode]));
  await page.waitForTimeout(600);
  console.log('gespeichert nach Strich:', await ev(() => JSON.parse(localStorage.getItem('messapp.project.v1')).notes.length));

  // Side panel at rest
  await page.click('[data-tool="select"]');
  await ev(() => { UI.room = P.rooms[0].id; UI.sel = null; UI.roomList = false; UI.active = null; renderAll(); });
  await page.screenshot({path: shots + '26_panel.png'});
  await page.waitForTimeout(600);
  console.log('gespeichert vor Export:', await ev(() => JSON.parse(localStorage.getItem('messapp.project.v1')).notes.length));

  // Export
  await page.click('#bMenu'); await page.click('#mExport'); await page.click('#expGo');
  await page.waitForSelector('#expOut a', {timeout: 60000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#expOut a')]);
  await dl.saveAs(env.OUT + 'out6.3dm');
  console.log('Export:', fs.statSync(env.OUT + 'out6.3dm').size, 'Byte');
  console.log('vor Reload:', await ev(() => [P.notes.length, JSON.parse(localStorage.getItem('messapp.project.v1')).notes.length]));
  await page.waitForTimeout(600);
  console.log('vor Reload (600 ms):', await ev(() => [P.notes.length, JSON.parse(localStorage.getItem('messapp.project.v1')).notes.length]));
  // Reload with migration of an old dormer in a section
  await page.reload(); await page.waitForTimeout(300);
  console.log('nach Reload:', JSON.stringify(await ev(() => ({rooms: P.rooms.length, notes: P.notes.length, door: P.rooms[0].openings[1].swing, gh: P.rooms[0].openings[0].gh.v}))));
  console.log('Laser-Protokoll:', (await ev(() => Laser.lines.slice(-6).join(' | '))));
  env.finish(errs);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
