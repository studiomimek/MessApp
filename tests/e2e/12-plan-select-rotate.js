// 0.5: plan – select first, then drag; rotate room and section; place a purlin; window in a dormer; snap to storey; hide storey in 3D; export
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const URL = env.URL;
const shots = env.SHOTS;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1180, height: 820}, deviceScaleFactor: 1, hasTouch: false, acceptDownloads: true});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push('console ' + m.type() + ': ' + m.text()); });
  await page.goto(URL); await page.waitForTimeout(300);
  const json = fs.readFileSync(env.FIXTURES + 'project-v0.4.json', 'utf8');
  await page.evaluate(j => { setProject(migrate(JSON.parse(j))); const r = P.rooms.find(x => x.name === 'Raum 3'); UI.room = r.id; fitPlan(); renderAll(); }, json);
  await page.waitForTimeout(250);
  const box = await page.locator('#cv').boundingBox();
  const tap = async (x, y) => { await page.mouse.click(box.x + x, box.y + y); await page.waitForTimeout(150); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(box.x + x0, box.y + y0); await page.mouse.down(); for (let k = 1; k <= 10; k++) await page.mouse.move(box.x + x0 + (x1 - x0) * k / 10, box.y + y0 + (y1 - y0) * k / 10); await page.mouse.up(); await page.waitForTimeout(150); };
  const R3 = 'P.rooms.find(x => x.name === "Raum 3")';
  // 1) drag a wall without selection → the view pans, the wall stays
  const w = await page.evaluate(r3 => { const r = eval(r3), s = solveRoom(r).pts; return {a: w2s(s[0]), b: w2s(s[1]), sk: JSON.stringify(r.sketch), V: {...V}}; }, R3);
  const mid = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
  await drag(mid[0], mid[1] + 40, mid[0] + 40, mid[1] + 40);
  let st = await page.evaluate(r3 => ({same: JSON.stringify(eval(r3).sketch), V: {...V}}), R3);
  console.log('1 ungewählt ziehen: Skizze gleich', st.same === w.sk, 'Ansicht verschoben', st.V.ox !== w.V.ox);
  // 2) tap a wall, then drag → the wall moves
  const w2 = await page.evaluate(r3 => { const r = eval(r3), s = solveRoom(r).pts; return [w2s(s[0]), w2s(s[1])]; }, R3);
  const m2 = [(w2[0][0] + w2[1][0]) / 2 + 30, (w2[0][1] + w2[1][1]) / 2];
  await tap(m2[0], m2[1]);
  console.log('2 Auswahl:', JSON.stringify(await page.evaluate(() => UI.sel)));
  await drag(m2[0], m2[1], m2[0] + 25, m2[1]);
  console.log('2 Skizze geändert:', await page.evaluate(r3 => JSON.stringify(eval(r3).sketch), R3) !== w.sk);
  await page.click('#bUndo'); await page.waitForTimeout(100);
  // 3) tap the room → rotation handle → rotate
  const c = await page.evaluate(r3 => w2s(polyCentroid(solveRoom(eval(r3)).pts)), R3);
  await tap(c[0], c[1] + 30);
  const rh = await page.evaluate(() => rotHandle());
  console.log('3 Raum gewählt:', JSON.stringify(await page.evaluate(() => UI.sel)), 'Griff', JSON.stringify(rh && rh.p));
  await page.screenshot({path: shots + '20_raum_gewaehlt.png'});
  const ang0 = await page.evaluate(r3 => { const s = solveRoom(eval(r3)).pts; return Math.atan2(s[1][1] - s[0][1], s[1][0] - s[0][0]) * 180 / Math.PI; }, R3);
  await drag(rh.p[0], rh.p[1], rh.p[0] + 120, rh.p[1] + 30);
  const ang1 = await page.evaluate(r3 => { const s = solveRoom(eval(r3)).pts; return Math.atan2(s[1][1] - s[0][1], s[1][0] - s[0][0]) * 180 / Math.PI; }, R3);
  console.log('3 gedreht um', (ang1 - ang0).toFixed(2), 'Fläche', await page.evaluate(r3 => solveRoom(eval(r3)).area.toFixed(4), R3));
  await page.screenshot({path: shots + '21_raum_gedreht.png'});
  await page.click('#bUndo'); await page.waitForTimeout(100);
  // 4) tap the section → rotation handle → rotate onto another wall
  const sl = await page.evaluate(r3 => { const r = eval(r3), s = r.sections[0], ln = sectionLine(r, s); return [w2s(lerp(ln.S, ln.E, .5)), s.ang]; }, R3);
  await tap(sl[0][0], sl[0][1]);
  const sh = await page.evaluate(() => rotHandle());
  console.log('4 Schnitt gewählt', JSON.stringify(await page.evaluate(() => UI.sel)), 'Griff', !!sh);
  // Target: perpendicular to wall E–A (wall 4)
  const tgt = await page.evaluate(r3 => { const r = eval(r3), s = r.sections[0], ln = sectionLine(r, s), g4 = wallGeom(r, 4); const u = g4.n; const p = add(ln.S, mul(u, ln.W)); return w2s(p); }, R3);
  await drag(sh.p[0], sh.p[1], tgt[0], tgt[1]);
  console.log('4 Winkel vorher', sl[1], 'nachher', await page.evaluate(r3 => eval(r3).sections[0].ang, R3), 'Schnitt trifft Wand', await page.evaluate(r3 => { const r = eval(r3); const ln = sectionLine(r, r.sections[0]); return ln && wallName(r, ln.wallEnd); }, R3));
  await page.screenshot({path: shots + '22_schnitt_gedreht.png'});
  // ⟂ button
  await page.click('[data-act="secPerp:L"]'); await page.waitForTimeout(100);
  console.log('4 ⟂ links:', await page.evaluate(r3 => eval(r3).sections[0].ang, R3));
  await page.click('[data-act="secPerp:R"]'); await page.waitForTimeout(100);
  console.log("4 ⟂ rechts:", await page.evaluate(r3 => { const r = eval(r3), s = r.sections[0], ln = sectionLine(r, s); return [s.wall, s.ang, ln && wallName(r, ln.wallEnd)]; }, R3));
  await page.click('[data-act="secPerp:L"]'); await page.waitForTimeout(100);
  // 5) tap the window in the dormer
  const win = await page.evaluate(r3 => { const r = eval(r3), o = r.openings.find(q => q.type === 'window'), sp = openingSpan(r, o); return w2s(sp.g.at((sp.s0 + sp.s1) / 2)); }, R3);
  await page.click('[data-act="desel"]').catch(() => {});
  await tap(win[0], win[1]);
  console.log('5 Fenster in Gaube:', JSON.stringify(await page.evaluate(r3 => { const r = eval(r3), o = r.openings.find(q => q.id === (UI.sel && UI.sel.id)); return o && o.type; }, R3)));
  // 6) place a purlin with the tool
  await page.click('[data-tool="beam"]');
  const bp = await page.evaluate(r3 => { const r = eval(r3), g = wallGeom(r, 0), fr = wallFrame(r, 0); return w2s(add(g.at(g.L / 2), mul(fr.inw, 0.8))); }, R3);
  await tap(bp[0], bp[1]);
  const nb = await page.evaluate(r3 => { const r = eval(r3); return {b: r.beams[r.beams.length - 1], sel: UI.sel, tool: UI.tool}; }, R3);
  console.log('6 Pfette:', JSON.stringify(nb));
  // drag the selected purlin
  const bpos = await page.evaluate(r3 => { const r = eval(r3), bm = r.beams[r.beams.length - 1], g = wallGeom(r, bm.wall), fr = wallFrame(r, bm.wall), bv = beamVals(bm); return w2s(add(g.at(g.L / 2), mul(fr.inw, bv.x + bv.b / 2))); }, R3);
  const dirS = await page.evaluate(r3 => sv2(wallFrame(eval(r3), 0).inw), R3);
  await drag(bpos[0], bpos[1], bpos[0] + dirS[0] * 30, bpos[1] + dirS[1] * 30);
  console.log('6 Pfette gezogen xE:', await page.evaluate(r3 => { const r = eval(r3); return r.beams[r.beams.length - 1].xE; }, R3));
  await page.screenshot({path: shots + '23_pfette_grundriss.png'});
  // 7) snap to the storey shown underneath: open storey 2, show the attic underneath, drag a wall of room 4
  const fl = await page.evaluate(() => { const f2 = P.floors.find(f => f.id !== UI.floor), f1 = UI.floor; setFloor(f2.id); UI.overlay = f1; renderAll(); return [f1, f2.id]; });
  const r4 = await page.evaluate(() => { const r = planRooms()[0]; UI.room = r.id; const s = solveRoom(r).pts; renderAll(); return {id: r.id, a: w2s(s[0]), b: w2s(s[1]), pts: s}; });
  const m4 = [(r4.a[0] + r4.b[0]) / 2, (r4.a[1] + r4.b[1]) / 2];
  await tap(m4[0], m4[1]);
  const gh = await page.evaluate(() => ghostGeo().flat().map(p => w2s(p)));
  // Drag the wall so that it comes close to a corner of the attic
  const dn = await page.evaluate(id => { const r = roomById(id), s = solveRoom(r).pts, d = norm(sub(s[1], s[0])); return sv2(outN(d)); }, r4.id);
  await drag(m4[0], m4[1], m4[0] + dn[0] * 60, m4[1] + dn[1] * 60);
  console.log('7 Fang Geschoss:', await page.evaluate(id => { const r = roomById(id), s = solveRoom(r).pts, g = ghostGeo().flat(); const d = norm(sub(s[1], s[0])), n = outN(d); const offs = g.map(q => Math.abs(dot(sub(q, s[0]), n))); return {minOff: Math.min(...offs).toFixed(4)}; }, r4.id));
  // 8) 3D: hide a storey
  await page.evaluate(() => setView('3d')); await page.waitForTimeout(200);
  await page.click('[data-act="hideFloor:' + fl[0] + '"]'); await page.waitForTimeout(150);
  console.log('8 3D Geschoss aus:', await page.evaluate(f => P.rooms.filter(r => r.floor === f).map(r => r.hidden), fl[0]));
  await page.screenshot({path: shots + '24_3d_geschoss.png'});
  await page.click('[data-act="hideFloor:' + fl[0] + '"]'); await page.waitForTimeout(150);
  await page.screenshot({path: shots + '25_3d.png'});
  // 9) Export
  await page.evaluate(() => openExport());
  const res = await page.evaluate(async () => { const {bytes, nObj} = await buildRhino({dots: true, axes: false, volume: true}); let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return {n: nObj, b64: btoa(bin)}; });
  fs.writeFileSync(env.OUT + 'out10.3dm', Buffer.from(res.b64, 'base64'));
  console.log('9 Export Objekte:', res.n);
  env.finish(errs);
  await browser.close();
})();
