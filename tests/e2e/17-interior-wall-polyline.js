// Version 0.8: wall as polyline, lock on fixed dimensions, falling kink, docking door, floor level, void, roof thickness, pen, export, PDF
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
  const tap = async w => { const p = await S(w); await page.mouse.click(p[0], p[1]); await page.waitForTimeout(60); };
  const shot = async n => { await page.waitForTimeout(150); await page.screenshot({path: shots + n + '.png'}); };
  await ev(() => {
    addRoom([[0, 0], [6, 0], [6, 4], [0, 4]]);
    const r = P.rooms[0]; r.name = 'Wohnen'; r.walls.forEach((w, i) => { w.len = M(i % 2 ? 4 : 6); });
    const rf = ensureRoof(r, 0); rf.on = true; rf.hk = M(1.0); rf.a = M(45); r.h = M(2.5);
    UI.sel = null; UI.active = null; commit(); fitPlan(); renderAll();
  });
  const A0 = await ev(() => { const rf = roomRoof(P.rooms[0]); return [rf.area, rf.woflv, rf.vol]; });
  console.log('0 Raum:', JSON.stringify(A0, r3));

  // 1) Draw a wall as a polyline: start on wall A–B, kink, end, tap the last point again
  await page.click('[data-tool="part"]'); await page.waitForTimeout(50);
  console.log('1 Leiste:', (await page.textContent('#actbar')).replace(/\s+/g, ' '));
  await tap([2.02, 0.04]); await tap([2.01, 2.0]);
  console.log('1 nach 2 Punkten:', (await page.textContent('#actbar')).replace(/\s+/g, ' '));
  await tap([4.0, 2.02]);
  await shot('B0_wand_zeichnen');
  await tap([4.0, 2.02]);
  const w1 = await ev(() => { const r = P.rooms[0], pt = r.parts[0], pg = partGeom(r, pt); return {kind: pt.kind, wall: pt.wall, ref: pt.ref, side: pt.side, xE: pt.xE, dE: pt.dE, segs: partSegs(pt).map(s => [s.l, s.a]), V: pg.V, area: pg.area, F: pg.F.length, sel: UI.sel && UI.sel.kind, act: UI.active, tool: UI.tool}; });
  console.log('1 Wand:', JSON.stringify(w1, r3));
  await shot('B1_wand_gewaehlt');
  // 2) Measure: type lengths and thickness
  const ids = await ev(() => { const r = P.rooms[0], pt = r.parts[0]; return {r: r.id, pt: pt.id, s: pt.segs[0].id}; });
  await ev(i => { commitEdit('e:' + i.r + ':' + i.pt + ':l', '2,0'); commitEdit('e:' + i.r + ':' + i.pt + ':S' + i.s + '_l', '2,2'); commitEdit('e:' + i.r + ':' + i.pt + ':t', '0,24'); commitEdit('e:' + i.r + ':' + i.pt + ':x', '2,0'); }, ids);
  const w2 = await ev(() => { const r = P.rooms[0], pt = r.parts[0], pg = partGeom(r, pt), rf = roomRoof(r); return {segs: partSegs(pt).map(s => [s.l, s.a, s.estL, s.estA]), area: pg.area, ded: rf.ded.area, net: rf.area, dvol: rf.ded.vol, active: UI.active}; });
  console.log('2 gemessen:', JSON.stringify(w2, r3));
  console.log('2 Karte:', (await page.textContent('#panel')).slice(0, 700).replace(/\s+/g, ' '));
  await shot('B2_wand_gemessen');
  // 3) Card: + kink, remove piece, swap side
  await page.click('[data-act^="paddseg:"]'); await page.waitForTimeout(50);
  const n3 = await ev(() => partSegs(P.rooms[0].parts[0]).map(s => [s.l, s.a]));
  await page.click('[data-act^="pdelseg:"] >> nth=-1'); await page.waitForTimeout(50);
  const n3b = await ev(() => partSegs(P.rooms[0].parts[0]).length);
  const sd0 = await ev(() => partSideL(P.rooms[0].parts[0]));
  await page.click('[data-act^="pside:"]'); await page.waitForTimeout(50);
  const sd1 = await ev(() => { const r = P.rooms[0], pt = r.parts[0]; return [partSideL(pt), partGeom(r, pt).W[0]]; });
  console.log('3 Knick+:', JSON.stringify(n3, r3), '| nach ✕:', n3b, '| Seite L:', sd0, '→', JSON.stringify(sd1, r3));
  await page.click('[data-act^="pside:"]'); await page.waitForTimeout(50);
  // 4) Drag a kink (end): length measured → only the direction changes
  await ev(() => { UI.sel = {kind: 'part', id: P.rooms[0].parts[0].id}; UI.room = P.rooms[0].id; renderAll(); });
  const e0 = await ev(() => { const r = P.rooms[0]; return partGeom(r, r.parts[0]).V[2]; });
  const pa = await S(e0), pb = await S([e0[0], e0[1] + 0.8]);
  await page.mouse.move(pa[0], pa[1]); await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(pa[0], pa[1] + (pb[1] - pa[1]) * k / 6);
  await page.mouse.up(); await page.waitForTimeout(60);
  console.log('4 gezogen:', JSON.stringify(await ev(() => { const r = P.rooms[0], pt = r.parts[0]; return {segs: partSegs(pt).map(s => [s.l, s.a]), V2: partGeom(r, pt).V[2]}; }), r3));
  await ev(() => { const pt = P.rooms[0].parts[0]; pt.segs[0].aE = 0; commit(); renderAll(); });
  // 5) Switch corner (b) and back: position stays
  const g0 = await ev(() => { const r = P.rooms[0]; return partGeom(r, r.parts[0]).F; });
  await page.click('[data-act$=":b"][data-act^="pref:"]'); await page.waitForTimeout(50);
  const g1 = await ev(() => { const r = P.rooms[0], pt = r.parts[0]; return {ref: pt.ref, x: mv(pt.x), xE: pt.xE, d: pt.dE, segs: partSegs(pt).map(s => [s.l, s.a, s.estL]), F: partGeom(r, pt).F}; });
  const same = (A, B) => A.length === B.length && A.every(p => B.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6));
  console.log('5 Ecke b:', JSON.stringify({ref: g1.ref, x: g1.x, xE: g1.xE, d: g1.d, segs: g1.segs}, r3), '| Lage gleich:', same(g0, g1.F));
  await page.click('[data-act$=":a"][data-act^="pref:"]'); await page.waitForTimeout(50);
  console.log('5 zurück a: Lage gleich:', same(g0, await ev(() => { const r = P.rooms[0]; return partGeom(r, r.parts[0]).F; })));
  // 6) Switch reference wall: position stays
  await ev(() => { const r = P.rooms[0]; partWallChange(r, r.parts[0].id, 3); });
  const g6 = await ev(() => { const r = P.rooms[0], pt = r.parts[0]; return {wall: pt.wall, ref: pt.ref, F: partGeom(r, pt).F, segs: partSegs(pt).map(s => [s.l, s.a])}; });
  console.log('6 Wand D–A:', JSON.stringify({wall: g6.wall, ref: g6.ref, segs: g6.segs}, r3), '| Lage gleich:', same(g0, g6.F));
  await ev(() => { const r = P.rooms[0]; partWallChange(r, r.parts[0].id, 0); });
  // 7) old wall (0.7, rectangle) with corner b: same position as before
  const old = await ev(() => { const r = P.rooms[0]; r.parts.push({id: 'old7', kind: 'wall', wall: 2, ref: 'b', x: M(0.5), d: M(0.3), l: M(1.2), t: M(0.115), h: null}); const pg = partGeom(r, r.parts[1]); const g = pg.g, inw = pg.fr.inw, s0 = g.L - 0.5 - 1.2; const R = [add(g.at(s0), mul(inw, 0.3)), add(g.at(s0 + 1.2), mul(inw, 0.3)), add(g.at(s0 + 1.2), mul(inw, 0.415)), add(g.at(s0), mul(inw, 0.415))]; const ok = R.every(p => pg.F.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9)); r.parts.pop(); return ok; });
  console.log('7 alte Wand 0.7 gleiche Lage:', old);
  // 8) Section across the second piece
  await ev(() => { const r = P.rooms[0]; addSection(r, 0, 0.5, 90); UI.sel = null; commit(); renderAll(); });
  await shot('B3_plan_wand');
  const sid = await ev(() => P.rooms[0].sections[0].id);
  await ev(id => setView('sec:' + id), sid); await page.waitForTimeout(150);
  console.log('8 Schnitt: Treffer Einbau', await ev(() => secHits.filter(h => h.own.kind === 'part').length), '| Band-Kanten', await ev(() => { const f = findSection(UI.view.slice(4)), pr = sectionProfile(f.r, f.s), b = roofBand(f.r, pr, 0.3, 0.3); return b.edges.length; }));
  await shot('B4_schnitt_wand');
  // 9) Falling kink (roof A–B): create a kink, direction falling
  await ev(() => { const r = P.rooms[0]; addKink(r, 0); const k = r.walls[0].roof.kinks[0]; setKinkDir(k, 'down'); k.zE = 2.0; k.aE = -15; commit(); renderAll(); });
  const k9 = await ev(() => { const r = P.rooms[0], rv = roofVals(r, 0); return rv.segs.map(s => [s.z0, Math.round(Math.atan(s.t) / DEG * 10) / 10]); });
  console.log('9 Knick fallend: Abschnitte [z0, Neigung]', JSON.stringify(k9, r3));
  await shot('B5_schnitt_knick_fallend');
  await ev(() => { const r = P.rooms[0]; r.walls[0].roof.kinks = []; commit(); setView('plan'); });
  // 10) Dock an outdoor space, the door in the docking wall appears in both rooms
  await ev(() => {
    addRoom([[1, 4.3], [4.5, 4.3], [4.5, 6], [1, 6]]);
    const r1 = P.rooms[0], r2 = P.rooms[1]; r2.name = 'Balkon'; r2.outside = true; r2.outF = 0.25;
    const wi = r2.walls.findIndex((w, i) => { const g = wallGeom(r2, i); return Math.abs(g.a[1] - 4.3) < 1e-6 && Math.abs(g.b[1] - 4.3) < 1e-6; });
    createDock(r2, wi, r1, 2);
    addOpening(r1, 'door', 2, 0.5);
    commit(); UI.sel = null; renderAll();
  });
  const d10 = await ev(() => { const r1 = P.rooms[0], r2 = P.rooms[1]; return {r1: r1.openings.map(o => o.type + (o.link ? '→' : '')), r2: r2.openings.map(o => o.type + (o.link ? '→verbunden' : '')), door: r2.dock && r2.dock.door}; });
  console.log('10 Türen:', JSON.stringify(d10));
  await ev(() => fitPlan()); await shot('B6_andock_tuer');
  // 11) Floor 3 steps higher
  const rid1 = await ev(() => P.rooms[0].id);
  await ev(id => { doAct('rfz:' + id + ':up'); commitEdit('fz:' + id, '0,51'); }, rid1);
  console.log('11 Fußboden:', JSON.stringify(await ev(() => { const r = P.rooms[0]; return {dz: roomDz(r), z0: roomZ0(r), lbl: field('fz:' + r.id).label}; }), r3));
  await ev(id => { UI.room = id; UI.sel = {kind: 'room'}; renderAll(); }, rid1); await shot('B7_fussboden');
  await ev(() => { setView('3d'); }); await shot('B8_3d'); await ev(() => { setView('plan'); });
  // 12) Void: storey above with a floor opening, visible in the attic plan
  await ev(() => {
    const fl0 = P.floors[0], f = {id: uid(), name: 'Spitzboden', elev: 2.8}; P.floors.push(f);
    addRoom([[0, 0], [6, 0], [6, 4], [0, 4]]); const r = P.rooms[P.rooms.length - 1]; r.floor = f.id; r.name = 'Spitzboden';
    r.parts = [{id: uid(), kind: 'void', wall: 0, ref: 'a', x: M(4.2), d: M(0.5), l: M(1.2), t: M(2.0), h: null}];
    UI.floor = fl0.id; commit(); renderAll();
  });
  console.log('12 Luftraum im DG:', await ev(() => voidsAbove(UI.floor).length));
  await shot('B9_luftraum');
  // 13) Pen note: fast strokes, dot, palm (finger) is ignored
  await ev(() => { setTool('note'); UI.noteMode = 'pen'; renderActbar(); });
  const nb = await ev(() => P.notes.length);
  await ev(([bx, by]) => {
    const cv = document.getElementById('cv'), fire = (type, id, pt, x, y) => cv.dispatchEvent(new PointerEvent(type, {pointerId: id, pointerType: pt, clientX: bx + x, clientY: by + y, bubbles: true, isPrimary: true, pressure: 0.5}));
    for (let s = 0; s < 4; s++) { const x0 = 300 + s * 40; fire('pointerdown', 7, 'pen', x0, 420); fire('pointerdown', 9, 'touch', 500, 600); for (let k = 1; k <= 8; k++) fire('pointermove', 7, 'pen', x0 + k * 3, 420 + (k % 2) * 12); fire('pointerup', 7, 'pen', x0 + 24, 420); fire('pointerup', 9, 'touch', 500, 600); }
    fire('pointerdown', 7, 'pen', 520, 430); fire('pointerup', 7, 'pen', 520, 430);   // Dot (on an i)
    fire('pointerdown', 7, 'pen', 560, 420); fire('pointermove', 7, 'pen', 570, 425); fire('pointercancel', 7, 'pen', 575, 428);   // an aborted stroke is kept
  }, [box.x, box.y]);
  const n13a = await ev(() => P.notes.length); await page.waitForTimeout(800);
  const n13b = await ev(() => ({n: P.notes.length, undo: typeof UNDO !== 'undefined' ? UNDO.length : null}));
  console.log('13 Notizen: vorher', nb, '| sofort', n13a, '| nach Pause', JSON.stringify(n13b));
  await shot('B10_stift');
  await ev(() => setTool('select'));
  // 14) Export with wall axes
  const res = await ev(async () => { const {bytes, nObj} = await buildRhino({dots: true, axes: true, volume: true}); let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return {n: nObj, b64: btoa(bin)}; });
  fs.writeFileSync(env.OUT + 'out17.3dm', Buffer.from(res.b64, 'base64'));
  console.log('14 Export: Objekte', res.n);
  // 15) PDF
  await page.click('#bMenu'); await page.click('#mPdf');
  await page.fill('#pdAddr', 'Test 0.8'); await page.click('#pdGo');
  await page.waitForSelector('#pdOut a[download]', {timeout: 20000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#pdOut a[download]')]);
  await dl.saveAs(env.OUT + 'out17.pdf');
  console.log('15 PDF:', await page.textContent('#pdOut .note'));
  env.finish(errs);
  await browser.close();
})();
