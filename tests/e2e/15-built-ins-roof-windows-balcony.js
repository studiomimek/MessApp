// Version 0.7: built-ins (wall, column, slope under stairs, floor opening), roof window, outdoor space
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const shots = env.SHOTS;
const r3 = (k, v) => typeof v === 'number' ? +v.toFixed(3) : v;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1194, height: 834}, deviceScaleFactor: 1});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(env.URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);
  const ev = (f, a) => page.evaluate(f, a);
  const box = await page.locator('#cv').boundingBox();
  const S = async w => { const q = await ev(w => w2s(w), w); return [box.x + q[0], box.y + q[1]]; };
  // Room 6 × 4 m, slope on wall A–B (bottom), flat ceiling 2.50
  await ev(() => {
    addRoom([[0, 0], [6, 0], [6, 4], [0, 4]]);
    const r = P.rooms[0]; r.walls.forEach((w, i) => { w.len = M(i % 2 ? 4 : 6); });
    const rf = ensureRoof(r, 0); rf.on = true; rf.hk = M(1.0); rf.a = M(45); r.h = M(2.5);
    UI.sel = null; UI.active = null; commit(); fitPlan(); renderAll();
  });
  const A0 = await ev(() => { const rf = roomRoof(P.rooms[0]); return [rf.area, rf.woflv, rf.vol]; });
  console.log('0 ohne Einbauten: Fläche, WoFlV, Volumen', JSON.stringify(A0, r3));
  // 1) Built-in tool: a tap places a column
  await page.click('[data-tool="part"]'); await page.click('[data-ab="pk:col"]');
  const p1 = await S([3, 3]); await page.mouse.click(p1[0], p1[1]); await page.waitForTimeout(100);
  const s1 = await ev(() => { const r = P.rooms[0], pt = r.parts[0], pg = partGeom(r, pt); return {kind: pt.kind, wall: pt.wall, ref: pt.ref, pv: pg.pv, F: pg.F, sel: UI.sel, tool: UI.tool, active: UI.active}; });
  console.log('1 Stütze:', JSON.stringify(s1, r3));
  console.log('1 Karte:', (await page.textContent('#panel')).slice(0, 260).replace(/\s+/g, ' '));
  await page.screenshot({path: shots + '90_stuetze.png'});
  // 2) drag the selected column (0.5 m to the right)
  const c = await S([3, 3]), c2 = await S([3.5, 3]);
  await page.mouse.move(c[0], c[1]); await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(c[0] + (c2[0] - c[0]) * k / 6, c[1]);
  await page.mouse.up(); await page.waitForTimeout(80);
  console.log('2 nach Ziehen:', JSON.stringify(await ev(() => { const pt = P.rooms[0].parts[0]; return [pt.ref, pt.xE, pt.dE]; }), r3));
  // 3) Kind wall, enter dimensions, check the deduction
  await page.click('[data-act^="pkind:"][data-act$=":wall"]'); await page.waitForTimeout(50);
  await ev(() => { const r = P.rooms[0], pt = r.parts[0]; pt.l = M(0.115); pt.t = M(1.5); pt.d = M(1.0); pt.x = M(2.0); pt.ref = 'a'; commit(); renderAll(); });
  const A3 = await ev(() => { const rf = roomRoof(P.rooms[0]); return {area: rf.area, gross: rf.gross, ded: rf.ded.area, woflv: rf.woflv, vol: rf.vol, dvol: rf.ded.vol}; });
  console.log('3 Wand 0,115 × 1,5: ', JSON.stringify(A3, r3));
  console.log('3 Feld e:x', await ev(() => { const r = P.rooms[0]; return field('e:' + r.id + ':' + r.parts[0].id + ':x').label; }));
  await page.screenshot({path: shots + '91_wand.png'});
  // 4) Floor opening (stairwell) and slope (stairs) via function
  await ev(() => {
    const r = P.rooms[0];
    UI.partKind = 'void'; addPartAt(r, [1.2, 3.0]);
    const v = r.parts[r.parts.length - 1]; v.l = M(2.0); v.t = M(0.9); v.x = M(0.2); v.ref = 'a'; v.wall = 2; v.d = M(0.1);
    UI.partKind = 'slope'; addPartAt(r, [4.5, 3.4]);
    const sl = r.parts[r.parts.length - 1]; sl.wall = 2; sl.ref = 'b'; sl.x = M(0.3); sl.d = M(0.0); sl.l = M(2.6); sl.t = M(1.0); sl.z0 = M(2.4); sl.z1 = M(0.3);
    commit(); renderAll();
  });
  const A4 = await ev(() => { const rf = roomRoof(P.rooms[0]); return {area: rf.area, ded: rf.ded.area, a1: rf.a1, a2: rf.a2, woflv: rf.woflv, vol: rf.vol, slopes: rf.slopes.length, hl1: heightLines(P.rooms[0], 1).length}; });
  console.log('4 mit Öffnung und Schräge:', JSON.stringify(A4, r3));
  await ev(() => { UI.sel = null; renderAll(); });
  await page.screenshot({path: shots + '92_einbauten.png'});
  // 5) Section across wall, slope, opening
  await ev(() => { const r = P.rooms[0]; addSection(r, 0, 0.655, 90); addSection(r, 0, 0.3, 90); r.walls[2].roof.on = false; commit(); renderAll(); });
  const sid = await ev(() => P.rooms[0].sections[0].id);
  await ev(id => setView('sec:' + id), sid); await page.waitForTimeout(150);
  await page.screenshot({path: shots + '93_schnitt_einbauten.png'});
  const own = await ev(() => { const f = findSection(UI.view.slice(4)), pr = sectionProfile(f.r, f.s); return pr.prof.map(sg => ownKey(segOwner(pr.rf, sg.pl))); });
  console.log('5 Schnitt-Abschnitte:', JSON.stringify(own), '| Treffer:', await ev(() => secHits.filter(h => h.own.kind === 'part').length));
  const sid2 = await ev(() => P.rooms[0].sections[1].id);
  await ev(id => setView('sec:' + id), sid2); await page.waitForTimeout(150);
  await page.screenshot({path: shots + '93b_schnitt_schraege.png'});
  const own2 = await ev(() => { const f = findSection(UI.view.slice(4)), pr = sectionProfile(f.r, f.s); return pr.prof.map(sg => ownKey(segOwner(pr.rf, sg.pl))); });
  console.log('5b Schnitt 2:', JSON.stringify(own2));
  // 6) Roof window: in the section, tap on the slope with the window tool
  await page.click('[data-tool="window"]');
  const tz = await ev(() => { const T = SV[UI.view.slice(4)]; return [T.ox + 0.9 * T.s, T.oy - 1.9 * T.s]; });
  await page.mouse.click(box.x + tz[0], box.y + tz[1]); await page.waitForTimeout(100);
  const dw = await ev(() => { const r = P.rooms[0], o = r.openings[r.openings.length - 1]; const g = roofWinGeom(r, o); return {type: o.type, wall: o.wall, sillE: o.sillE, d0: g.d0, d1: g.d1, z0: g.z0, z1: g.z1, ssel: UI.ssel && UI.ssel.kind}; });
  console.log('6 Dachfenster:', JSON.stringify(dw, r3));
  await page.screenshot({path: shots + '94_dachfenster_schnitt.png'});
  await ev(() => setView('plan')); await page.waitForTimeout(80);
  await page.screenshot({path: shots + '95_dachfenster_grundriss.png'});
  // Hit in the plan
  const hq = await ev(() => { const r = P.rooms[0], o = r.openings[r.openings.length - 1], Q = roofWinGeom(r, o).Q, c = polyCentroidA(Q); return hitPlan(w2s(c)); });
  console.log('6 Treffer Grundriss:', JSON.stringify(hq));
  await ev(() => setView('3d')); await page.waitForTimeout(80);
  await page.screenshot({path: shots + '96_3d.png'});
  await ev(() => setView('plan'));
  // 7) Outdoor space (balcony)
  await ev(() => { addRoom([[6.24, 0], [8.24, 0], [8.24, 4], [6.24, 4]]); const b = P.rooms[1]; b.name = 'Balkon'; UI.room = b.id; UI.sel = {kind: 'room'}; commit(); renderAll(); });
  await page.click('[data-act^="routside:"][data-act$=":1"]'); await page.waitForTimeout(60);
  const B7 = await ev(() => { const rf = roomRoof(P.rooms[1]); return {out: rf.outside, area: rf.area, woflv: rf.woflv, vol: rf.vol, sloped: rf.sloped}; });
  console.log('7 Balkon:', JSON.stringify(B7, r3), '| Karte:', (await page.textContent('#panel')).includes('Viertel'));
  await page.screenshot({path: shots + '97_balkon.png'});
  await ev(() => setView('3d')); await page.waitForTimeout(80); await ev(() => setView('plan'));
  // 8) Export
  const res = await ev(async () => { const {bytes, nObj} = await buildRhino({dots: true, axes: false, volume: true}); let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return {n: nObj, b64: btoa(bin)}; });
  fs.writeFileSync(env.OUT + 'out15.3dm', Buffer.from(res.b64, 'base64'));
  console.log('8 Export: Objekte', res.n);
  // 9) Survey sheet with built-ins, roof window, balcony
  await ev(() => { setView('plan'); UI.sel = null; renderAll(); });
  await page.click('#bMenu'); await page.click('#mPdf');
  await page.fill('#pdAddr', 'Test 0.7'); await page.click('#pdGo');
  await page.waitForSelector('#pdOut a[download]', {timeout: 20000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#pdOut a[download]')]);
  await dl.saveAs(env.OUT + 'out15.pdf');
  console.log('9 PDF:', await page.textContent('#pdOut .note'));
  env.finish(errs);
  await browser.close();
})();
