// Version 0.7: marquee in the plan, moving corners together, creating in a section, pen layer, fixed dimensions, Rhino A_ prefix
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
  // L-shaped room, top wall made of three corners (split)
  await ev(() => { addRoom([[0, 0], [5, 0], [5, 4], [2.5, 4], [0, 4]]); UI.sel = null; UI.active = null; commit(); fitPlan(); renderAll(); });
  // 1) Marquee by long press around the three top corners
  const a = await S([-0.6, 4.6]), b = await S([5.6, 3.4]);
  await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.waitForTimeout(520);
  for (let k = 1; k <= 8; k++) await page.mouse.move(a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8);
  await page.screenshot({path: shots + '80_rahmen.png'});
  await page.mouse.up(); await page.waitForTimeout(100);
  console.log('1 gewählt:', JSON.stringify(await ev(() => UI.msel.map(m => m.i))), '| Karte:', (await page.textContent('#panel')).includes('Ecken gewählt'));
  // 2) drag at a selected corner: top wall 0.5 m upwards
  const c = await S([2.5, 4]), c2 = await S([2.5, 4.5]);
  await page.mouse.move(c[0], c[1]); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(c[0], c[1] + (c2[1] - c[1]) * k / 8);
  await page.mouse.up(); await page.waitForTimeout(100);
  console.log('2 nach Ziehen:', JSON.stringify(await ev(() => solveRoom(P.rooms[0]).pts), r3));
  await page.screenshot({path: shots + '81_ecken_verschoben.png'});
  // 3) tapping empty space clears the selection
  const e0 = await S([2.5, 2]); await page.mouse.click(e0[0], e0[1]); await page.waitForTimeout(80);
  console.log('3 nach Tippen:', await ev(() => [UI.msel.length, JSON.stringify(UI.sel)]));
  // 4) Marquee with the pen (pointerType pen) – simulated with events
  await ev(() => { UI.msel = []; renderAll(); });
  const pa = await ev(() => w2s([4.4, -0.6])), pb = await ev(() => w2s([5.6, 4.0]));
  await ev(([pa, pb]) => {
    const cv = document.querySelector('#cv'), rc = cv.getBoundingClientRect();
    const mk = (type, q) => new PointerEvent(type, {pointerId: 7, pointerType: 'pen', clientX: rc.left + q[0], clientY: rc.top + q[1], bubbles: true, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1});
    cv.dispatchEvent(mk('pointerdown', pa));
    for (let k = 1; k <= 6; k++) cv.dispatchEvent(mk('pointermove', [pa[0] + (pb[0] - pa[0]) * k / 6, pa[1] + (pb[1] - pa[1]) * k / 6]));
    cv.dispatchEvent(mk('pointerup', pb));
  }, [pa, pb]);
  await page.waitForTimeout(100);
  console.log('4 Stift-Rahmen:', JSON.stringify(await ev(() => UI.msel.map(m => m.i))));
  await ev(() => { UI.msel = []; renderAll(); });
  // 5) Pen note: stroke on the stroke layer, the main image is not redrawn while writing
  await page.click('[data-tool="note"]');
  const n0 = await ev(() => { window.__draws = 0; const o = drawNow; window.drawNow = function () { window.__draws++; return o.apply(this, arguments); }; return 0; });
  const q0 = await S([1, 1]);
  await page.mouse.move(q0[0], q0[1]); await page.mouse.down();
  for (let k = 1; k <= 30; k++) { await page.mouse.move(q0[0] + k * 6, q0[1] + Math.sin(k / 3) * 15); }
  await page.waitForTimeout(60);
  const mid = await ev(() => ({draws: window.__draws, inkOn, pts: TOOLSTATE && TOOLSTATE.pts.length}));
  await page.mouse.up(); await page.waitForTimeout(100);
  console.log('5 während Strich:', JSON.stringify(mid), '| Notizen:', await ev(() => P.notes.length), '| Ebene leer:', await ev(() => !inkOn));
  await page.click('[data-tool="select"]');
  // 6) Section, and create there: window right, door left, purlin, dormer
  await ev(() => { const r = P.rooms[0]; addSection(r, 0, 0.5, 90); });
  await page.waitForTimeout(150);
  const sid = await ev(() => P.rooms[0].sections[0].id);
  console.log('6 Werkzeuge im Schnitt:', await page.$$eval('#tools [data-tool]', bs => bs.map(b => b.dataset.tool).join(',')));
  const sx = async (t, z) => { const q = await ev(w => w2s(w), [t, z]); return [box.x + q[0], box.y + q[1]]; };
  const W = await ev(() => sectionProfile(P.rooms[0], P.rooms[0].sections[0]).W);
  await page.click('[data-tool="window"]'); let q = await sx(W - 0.05, 1.2); await page.mouse.click(q[0], q[1]); await page.waitForTimeout(120);
  console.log('6a Fenster:', JSON.stringify(await ev(() => { const r = P.rooms[0], o = r.openings[r.openings.length - 1]; return {type: o.type, wall: wallName(r, o.wall), t: o.pos.t, ssel: UI.ssel, active: UI.active, tool: UI.tool, imSchnitt: sectionOpenings(r, r.sections[0], sectionLine(r, r.sections[0])).length}; }), r3));
  await page.click('[data-tool="door"]'); q = await sx(0.05, 1.0); await page.mouse.click(q[0], q[1]); await page.waitForTimeout(120);
  console.log('6b Tür:', JSON.stringify(await ev(() => { const r = P.rooms[0], o = r.openings[r.openings.length - 1]; return {type: o.type, wall: wallName(r, o.wall), ssel: UI.ssel}; })));
  await page.click('[data-tool="beam"]'); q = await sx(1.0, 1.9); await page.mouse.click(q[0], q[1]); await page.waitForTimeout(120);
  console.log('6c Pfette:', JSON.stringify(await ev(() => { const r = P.rooms[0], b = r.beams[r.beams.length - 1]; return {wall: wallName(r, b.wall), xE: b.xE, zE: b.zE, ssel: UI.ssel, tool: UI.tool}; }), r3));
  await page.click('[data-tool="dormer"]'); q = await sx(0.3, 1.5); await page.mouse.click(q[0], q[1]); await page.waitForTimeout(120);
  console.log('6d Gaube:', JSON.stringify(await ev(() => { const r = P.rooms[0], o = r.openings[r.openings.length - 1]; return {type: o.type, wall: wallName(r, o.wall), ssel: UI.ssel, zones: roomRoof(r).zones.length}; })));
  await page.screenshot({path: shots + '82_schnitt_anlegen.png'});
  // 7) Export with A_ prefix, room point and room name
  const res = await ev(async () => { const {bytes, nObj} = await buildRhino({dots: true, axes: false, volume: true}); let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return {n: nObj, b64: btoa(bin)}; });
  fs.writeFileSync(env.OUT + 'out14.3dm', Buffer.from(res.b64, 'base64'));
  console.log('7 Export Objekte:', res.n);
  env.finish(errs);
  await browser.close();
})();
