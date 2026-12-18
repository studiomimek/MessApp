// Version 0.9: generic object (built-in "Objekt"): create, name, shape, dimensions, height above floor, deduction, section, 3D, export, PDF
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
  const S = async w => { const q = await ev(w => w2s(w), w); return [box.x + q[0], box.y + q[1]]; };
  const shot = async n => { await page.waitForTimeout(150); await page.screenshot({path: shots + n + '.png'}); };
  await ev(() => {
    addRoom([[0, 0], [6, 0], [6, 4], [0, 4]]);
    const r = P.rooms[0]; r.name = 'Wohnen'; r.walls.forEach((w, i) => { w.len = M(i % 2 ? 4 : 6); });
    const rf = ensureRoof(r, 0); rf.on = true; rf.hk = M(1.0); rf.a = M(45); r.h = M(2.5);
    UI.sel = null; UI.active = null; commit(); fitPlan(); renderAll();
  });
  const A0 = await ev(() => { const rf = roomRoof(P.rooms[0]); return {area: rf.area, woflv: rf.woflv, vol: rf.vol}; });
  console.log('0 Raum:', JSON.stringify(A0, r3));
  // 1) Built-in tool → object, tap into the room
  await page.click('[data-tool="part"]'); await page.click('[data-ab="pk:obj"]');
  const p1 = await S([4.5, 3.0]); await page.mouse.click(p1[0], p1[1]); await page.waitForTimeout(100);
  const o1 = await ev(() => { const r = P.rooms[0], pt = r.parts[0], pg = partGeom(r, pt); return {kind: pt.kind, shape: pt.shape, name: partName(r, pt), pv: pg.pv, ded: pt.ded, act: UI.active}; });
  console.log('1 Objekt:', JSON.stringify(o1, r3));
  const A1 = await ev(() => { const rf = roomRoof(P.rooms[0]); return {area: rf.area, vol: rf.vol}; });
  console.log('1 ohne Abzug:', JSON.stringify(A1, r3));
  // 2) Name, shape cylinder, dimensions, height above floor
  await page.fill('[data-in="partName"]', 'Kamin'); await page.dispatchEvent('[data-in="partName"]', 'change'); await page.waitForTimeout(50);
  await page.click('[data-act$=":cyl"][data-act^="pshape:"]'); await page.waitForTimeout(50);
  const ids = await ev(() => ({r: P.rooms[0].id, pt: P.rooms[0].parts[0].id}));
  await ev(i => { const p = 'e:' + i.r + ':' + i.pt + ':'; commitEdit(p + 'l', '0,8'); commitEdit(p + 't', '0,8'); commitEdit(p + 'h', '1,2'); commitEdit(p + 'zb', '0'); }, ids);
  const o2 = await ev(() => { const r = P.rooms[0], pt = r.parts[0], pg = partGeom(r, pt); return {name: partName(r, pt), shape: pt.shape, F: pg.F.length, area: pg.area, zb: pg.pv.zb, zbM: mv(pt.zb), h: pg.pv.h}; });
  console.log('2 Kamin:', JSON.stringify(o2, r3));
  console.log('2 Karte:', (await page.textContent('#panel')).slice(0, 420).replace(/\s+/g, ' '));
  await shot('C0_objekt_plan');
  // 3) Deduction on: area −π·0.4², volume −π·0.4²·1.2
  await page.click('[data-act$=":1"][data-act^="pded:"]'); await page.waitForTimeout(50);
  const A3 = await ev(() => { const rf = roomRoof(P.rooms[0]); return {area: rf.area, ded: rf.ded.area, vol: rf.vol, dvol: rf.ded.vol}; });
  console.log('3 mit Abzug:', JSON.stringify(A3, r3), '| soll Fläche', +(Math.PI * 0.16).toFixed(3), 'Vol', +(Math.PI * 0.16 * 1.2).toFixed(3));
  // 4) Box, floating (ventilation duct 0.4 × 0.3 at 2.0 m height), volume deduction only between 2.0 and 2.3
  await ev(() => { const r = P.rooms[0]; UI.partKind = 'obj'; addPartAt(r, [1.5, 3.5]); const pt = r.parts[1]; pt.name = 'Kanal'; pt.l = M(2.0); pt.t = M(0.4); pt.h = M(0.3); pt.zb = M(2.0); pt.ded = true; commit(); renderAll(); });
  const A4 = await ev(() => { const r = P.rooms[0], rf = roomRoof(r), d = rf.ded.list.find(q => q.pt.name === 'Kanal'); return {dArea: d.area, dVol: d.vol}; });
  console.log('4 Kanal (UK 2,0, h 0,3):', JSON.stringify(A4, r3), '| soll Vol', 2 * 0.4 * 0.3);
  await ev(() => { UI.sel = null; renderAll(); }); await shot('C1_objekte_plan');
  // 5) Section through both
  await ev(() => { const r = P.rooms[0]; addSection(r, 2, 0.25, 90); commit(); renderAll(); });
  await ev(() => setView('sec:' + P.rooms[0].sections[0].id)); await page.waitForTimeout(150);
  console.log('5 Schnitt: Treffer Objekte', await ev(() => secHits.filter(h => h.own.kind === 'part').length));
  await shot('C2_objekt_schnitt');
  await ev(() => { const r = P.rooms[0]; r.sections[0].pos = {t: 0.78}; commit(); renderAll(); }); await page.waitForTimeout(150);
  await shot('C3_kanal_schnitt');
  // 6) 3D
  await ev(() => setView('3d')); await shot('C4_objekt_3d'); await ev(() => setView('plan'));
  // 7) Switch kind column → object → column
  await ev(() => { const r = P.rooms[0]; UI.partKind = 'col'; addPartAt(r, [3, 1.5]); });
  await page.click('[data-act$=":obj"][data-act^="pkind:"]'); await page.waitForTimeout(50);
  console.log('7 Stütze → Objekt:', JSON.stringify(await ev(() => { const r = P.rooms[0], pt = r.parts[2]; return {kind: pt.kind, shape: pt.shape, hE: pt.hE, name: partName(r, pt)}; })));
  // 8) Export
  const res = await ev(async () => { const {bytes, nObj} = await buildRhino({dots: true, axes: true, volume: true}); let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return {n: nObj, b64: btoa(bin)}; });
  fs.writeFileSync(env.OUT + 'out18.3dm', Buffer.from(res.b64, 'base64'));
  console.log('8 Export: Objekte', res.n);
  // 9) PDF
  await page.click('#bMenu'); await page.click('#mPdf');
  await page.fill('#pdAddr', 'Test 0.9'); await page.click('#pdGo');
  await page.waitForSelector('#pdOut a[download]', {timeout: 20000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#pdOut a[download]')]);
  await dl.saveAs(env.OUT + 'out18.pdf');
  console.log('9 PDF:', await page.textContent('#pdOut .note'));
  // 10) Project file round trip
  const rt = await ev(() => { const j = JSON.stringify(P); setProject(migrate(JSON.parse(j))); const r = P.rooms[0]; return r.parts.map(pt => [pt.kind, pt.name || '', pt.shape || '', !!pt.ded]); });
  console.log('10 nach Laden:', JSON.stringify(rt));
  env.finish(errs);
  await browser.close();
})();
