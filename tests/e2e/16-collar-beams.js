// Version 0.8: collar beams, roof thickness, falling kink, docking door, floor level, void, pen, wall as polyline
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const shots = env.SHOTS;
const r3 = (k, v) => typeof v === 'number' ? +v.toFixed(3) : v;
const only = process.argv[2] || '';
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
  const shot = async n => { await page.waitForTimeout(150); await page.screenshot({path: shots + n + '.png'}); };
  // Gable roof: room 6 × 5 m, slopes on A–B and C–D (knee wall 1.0, 45°), no ceiling (ridge)
  await ev(() => {
    addRoom([[0, 0], [6, 0], [6, 5], [0, 5]]);
    const r = P.rooms[0]; r.walls.forEach((w, i) => { w.len = M(i % 2 ? 5 : 6); });
    [0, 2].forEach(i => { const rf = ensureRoof(r, i); rf.on = true; rf.hk = M(1.0); rf.a = M(45); });
    UI.sel = null; UI.active = null; commit(); fitPlan(); renderAll();
  });
  const V0 = await ev(() => { const rf = roomRoof(P.rooms[0]); return {vol: rf.vol, top: rf.top, maxZ: rf.maxZ}; });
  console.log('0 Satteldach:', JSON.stringify(V0, r3));

  // 1) Collar beam: beam tool, collar beam at the bottom, tap into the room
  await page.click('[data-tool="beam"]');
  const bar = await ev(() => $('#actbar').textContent);
  await page.click('[data-ab="bk:kb"]');
  const p1 = await S([2, 2.5]); await page.mouse.click(p1[0], p1[1]); await page.waitForTimeout(100);
  const k1 = await ev(() => { const r = P.rooms[0], bm = r.beams[0], kg = kehlOf(r, bm), rf = roomRoof(r); return {bm, runs: kg.runs.map(x => [x.d0, x.d1]), vol: rf.vol, kvol: kg.vol, sel: UI.sel, active: UI.active, card: $('#panel').textContent.slice(0, 260)}; });
  console.log('1 Leiste:', bar);
  console.log('1 Kehlbalken:', JSON.stringify(k1, r3));
  await shot('A0_kehl_plan');
  // Measure the underside 2.30 → visible length
  await ev(() => { const r = P.rooms[0], bm = r.beams[0]; bm.z = M(2.3); bm.x = M(1.94); commit(); renderAll(); });
  const k2 = await ev(() => { const r = P.rooms[0], kg = kehlOf(r, r.beams[0]); return {runs: kg.runs.map(x => [x.d0, x.d1]), s: [kg.s0, kg.s1]}; });
  console.log('1 UK 2,30, x 1,94:', JSON.stringify(k2, r3));
  // drag (selected): moving along the wall is not possible, x is measured → hint; then unlock x and drag
  await ev(() => { const r = P.rooms[0]; r.beams[0].x = null; r.beams[0].xE = 1.94; commit(); renderAll(); });
  const c1 = await S([2.0, 2.5]), c2 = await S([3.0, 2.5]);
  await page.mouse.move(c1[0], c1[1]); await page.mouse.down(); await page.mouse.move(c2[0], c2[1], {steps: 6}); await page.mouse.up(); await page.waitForTimeout(100);
  const k3 = await ev(() => { const r = P.rooms[0]; return r.beams[0].xE; });
  console.log('1 nach Ziehen xE:', k3);
  // second beam next to it
  await ev(() => doAct('bcopy:' + P.rooms[0].beams[0].id));
  console.log('1 Balken:', await ev(() => P.rooms[0].beams.map(b => [b.kind, b.dir, b.xE].join(' '))));
  // Section along the beams (from wall A–B at 2.0 m) and across (from B–C)
  await ev(() => { const r = P.rooms[0]; addSection(r, 0, (r.beams[0].xE + 0.06) / 6, 90); });
  await page.waitForTimeout(150);
  const sec = await ev(() => { const f = findSection(UI.view.slice(4)), pr = sectionProfile(f.r, f.s); return kehlSection(f.r, pr).map(it => [it.kind, it.tc, it.polys.length]); });
  console.log('2 Schnitt längs:', JSON.stringify(sec, r3));
  await shot('A1_kehl_schnitt');
  // Create a collar beam in the section
  await page.click('[data-tool="beam"]'); await page.click('[data-ab="bk:kb"]');
  const pz = await ev(() => { const T = SV[UI.view.slice(4)]; return [T.ox + 3.0 * T.s, T.oy - 2.5 * T.s]; });
  await page.mouse.click(box.x + pz[0], box.y + pz[1]); await page.waitForTimeout(100);
  const k4 = await ev(() => { const r = P.rooms[0], bm = r.beams[r.beams.length - 1]; return {n: r.beams.length, wall: bm.wall, ref: bm.ref, xE: bm.xE, zE: bm.zE, ssel: UI.ssel && UI.ssel.kind}; });
  console.log('2 im Schnitt angelegt:', JSON.stringify(k4, r3));
  await shot('A2_kehl_schnitt_neu');
  await ev(() => { const r = P.rooms[0]; addSection(r, 1, 0.5, 90); });
  await page.waitForTimeout(150);
  const sec2 = await ev(() => { const f = findSection(UI.view.slice(4)), pr = sectionProfile(f.r, f.s); return kehlSection(f.r, pr).map(it => [it.kind, it.tc, it.polys.length]); });
  console.log('2 Schnitt quer:', JSON.stringify(sec2, r3));
  await shot('A3_kehl_quer');
  await ev(() => { setView('3d'); });
  await shot('A4_kehl_3d');
  await ev(() => { setView('plan'); });
  // Export
  const res = await ev(async () => { const {bytes, nObj} = await buildRhino({dots: true, axes: false, volume: true}); let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return {n: nObj, b64: btoa(bin)}; });
  fs.writeFileSync(env.OUT + 'out16.3dm', Buffer.from(res.b64, 'base64'));
  console.log('3 Export: Objekte', res.n);
  env.finish(errs);
  await browser.close();
})();
