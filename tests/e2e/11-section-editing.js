// 0.5: working in a section (selection, handles, quick entry, kink, purlin, note) with the v0.4 example project
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const URL = env.URL;
const shots = env.SHOTS;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1180, height: 820}, deviceScaleFactor: 1, hasTouch: false});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push('console ' + m.type() + ': ' + m.text()); });
  await page.goto(URL); await page.waitForTimeout(300);
  const json = fs.readFileSync(env.FIXTURES + 'project-v0.4.json', 'utf8');
  const sid = await page.evaluate(j => { setProject(migrate(JSON.parse(j))); const r = P.rooms.find(x => x.name === 'Raum 3'); UI.room = r.id; setView('sec:' + r.sections[0].id); return r.sections[0].id; }, json);
  await page.waitForTimeout(250);
  const box = await page.locator('#cv').boundingBox();
  const tap = async (x, y) => { await page.mouse.click(box.x + x, box.y + y); await page.waitForTimeout(150); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(box.x + x0, box.y + y0); await page.mouse.down(); for (let k = 1; k <= 8; k++) await page.mouse.move(box.x + x0 + (x1 - x0) * k / 8, box.y + y0 + (y1 - y0) * k / 8); await page.mouse.up(); await page.waitForTimeout(150); };
  // 1) tap the left slope (middle of the segment of wall 1)
  const segPt = await page.evaluate(() => { const f = findSection(UI.view.slice(4)), pr = sectionProfile(f.r, f.s), T = SV[f.s.id]; const sg = pr.prof.find(q => q.pl && q.pl.wall === 1 && !q.pl.dormer); const t = (sg.t0 + sg.t1) / 2, z = (sg.z0 + sg.z1) / 2; return [T.ox + t * T.s, T.oy - z * T.s]; });
  await tap(segPt[0], segPt[1]);
  let st = await page.evaluate(() => ({ssel: UI.ssel, handles: secHandles.map(h => h.kind + '@' + Math.round(h.x) + ',' + Math.round(h.y)), panel: $('#panel').innerText.slice(0, 300)}));
  console.log('1 Schräge gewählt:', JSON.stringify(st));
  await page.screenshot({path: shots + '12_schraege.png'});
  // 2) drag the knee wall handle upwards (estimate)
  const hk = await page.evaluate(() => secHandles.find(h => h.kind === 'hk'));
  await drag(hk.x, hk.y, hk.x, hk.y - 30);
  console.log('2 hkE:', await page.evaluate(() => { const r = P.rooms.find(x => x.name === 'Raum 3'); return r.walls[1].roof.hkE; }));
  // 3) drag the pitch handle
  const ha = await page.evaluate(() => secHandles.find(h => h.kind === 'a'));
  await drag(ha.x, ha.y, ha.x + 10, ha.y + 15);
  console.log('3 aE:', await page.evaluate(() => P.rooms.find(x => x.name === 'Raum 3').walls[1].roof.aE));
  // 4) create a kink (split the roof) via the card
  await page.click('[data-act="addKink:1"]'); await page.waitForTimeout(200);
  st = await page.evaluate(() => { const r = P.rooms.find(x => x.name === 'Raum 3'); return {kinks: r.walls[1].roof.kinks, handles: secHandles.map(h => h.kind), active: UI.active, line: sectionProfile(r, r.sections[0]).line0.map(p => p.map(v => +v.toFixed(3)))}; });
  console.log('4 Knick:', JSON.stringify(st));
  await page.screenshot({path: shots + '13_knick.png'});
  // 5) tap a number: knee wall left → quick entry, type 0.95
  const tg = await page.evaluate(() => secTargets.find(t => t.path.endsWith(':1:hk')));
  await tap(tg.x, tg.y);
  console.log('5 QE offen:', await page.evaluate(() => ({path: QE.path, on: $('#qe').classList.contains('on'), txt: $('#qe').innerText, active: UI.active})));
  await page.screenshot({path: shots + '14_qe.png'});
  await page.fill('#qeIn', '0,95'); await page.click('[data-qe="ok"]'); await page.waitForTimeout(200);
  console.log('5 hk gemessen:', await page.evaluate(() => P.rooms.find(x => x.name === 'Raum 3').walls[1].roof.hk));
  // 6) laser value directly onto a tapped number: purlin 2 underside
  const tb = await page.evaluate(() => secTargets.find(t => t.path.endsWith(':z') && t.path.startsWith('b:') && t.own.id === P.rooms.find(x => x.name === 'Raum 3').beams[1].id));
  await tap(tb.x, tb.y);
  await page.evaluate(() => window.__laser.press(1.512)); await page.waitForTimeout(250);
  console.log('6 Laser → Pfette:', await page.evaluate(() => ({z: P.rooms.find(x => x.name === 'Raum 3').beams[1].z, qe: QE.path, ssel: UI.ssel})));
  // 7) tap the window in the section → window card
  const fen = await page.evaluate(() => secTargets.find(t => t.own && t.own.kind === 'opening'));
  const hitWin = await page.evaluate(() => { const h = secHits.find(q => q.own.kind === 'opening'); const xs = h.poly.map(p => p[0]), ys = h.poly.map(p => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; });
  await tap(hitWin[0], hitWin[1]);
  console.log('7 Fenster:', await page.evaluate(() => ({ssel: UI.ssel, panel: $('#panel').innerText.slice(0, 160)})));
  // 8) create a purlin on wall E–A via the overview and change its kind
  await page.click('[data-act="sdesel"]'); await page.waitForTimeout(100);
  await page.click('[data-act="addBeamW:4"]'); await page.waitForTimeout(200);
  const nb = await page.evaluate(() => { const r = P.rooms.find(x => x.name === 'Raum 3'); return r.beams[r.beams.length - 1]; });
  await page.click('[data-act="bkind:' + nb.id + ':Firstpfette"]'); await page.waitForTimeout(100);
  console.log('8 neue Pfette:', JSON.stringify(await page.evaluate(() => { const r = P.rooms.find(x => x.name === 'Raum 3'); return {b: r.beams[r.beams.length - 1], ssel: UI.ssel, handles: secHandles.map(h => h.kind)}; })));
  await page.screenshot({path: shots + '15_pfette.png'});
  // 9) draw a note in the section
  await page.click('[data-tool="note"]'); await page.waitForTimeout(100);
  await drag(300, 200, 400, 240);
  console.log('9 Notiz:', await page.evaluate(() => ({n: P.notes.filter(x => x.sec).length, last: P.notes[P.notes.length - 1], view: floorNotes().length, planNotes: P.notes.filter(n => !n.sec).length})));
  // 10) rectangle selection and move
  await page.click('[data-ab="box"]'); await page.waitForTimeout(100);
  await drag(280, 180, 420, 260);
  const before = await page.evaluate(() => JSON.stringify(P.notes[P.notes.length - 1].pts[0]));
  await drag(350, 220, 380, 250);
  console.log('10 Auswahl:', await page.evaluate(() => UI.notesSel.length), before, await page.evaluate(() => JSON.stringify(P.notes[P.notes.length - 1].pts[0])));
  await page.screenshot({path: shots + '16_notiz.png'});
  env.finish(errs);
  await browser.close();
})();
