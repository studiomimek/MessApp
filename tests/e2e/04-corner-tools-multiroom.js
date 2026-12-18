const {chromium} = require('playwright-core');
const env = require('../lib/env');
const URL = env.URL;
const shots = env.SHOTS;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1180, height: 820}});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  await page.goto(URL); await page.waitForTimeout(300);
  await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);
  await page.click('#laserPill'); await page.waitForTimeout(400);
  const box = await page.locator('#cv').boundingBox(); const ox = box.x, oy = box.y;
  // Corner tool: room with a 45° wall
  await page.click('[data-tool="corners"]');
  for (const [x, y] of [[100, 500], [400, 500], [400, 300], [300, 200], [100, 202]]) await page.mouse.click(ox + x, oy + y);
  await page.click('[data-ab="done"]'); await page.waitForTimeout(150);
  let r = await page.evaluate(() => ({n: P.rooms[0].sketch.length, sk: P.rooms[0].sketch, ang: solveRoom(P.rooms[0]).angles.map(a => +a.toFixed(1))}));
  console.log('Ecken-Raum:', JSON.stringify(r));
  // measure: 5.0 / 3.333 / 2.357 (45° wall) / 3.333 / ... only 3 walls, the rest is computed
  for (const v of [5.0, 3.333, 2.357]) { await page.evaluate(v => window.__laser.press(v), v); await page.waitForTimeout(50); }
  r = await page.evaluate(() => { const s = solveRoom(P.rooms[0]); return {def: s.deficiency, state: s.wallState, lens: s.lens.map(x => +x.toFixed(3)), st: roomStatus(P.rooms[0]).lines}; });
  console.log('teilweise gemessen:', JSON.stringify(r));
  // Diagonal A–C via the tool
  await page.click('[data-tool="diag"]');
  const pts = await page.evaluate(() => solveRoom(P.rooms[0]).pts.map(w2s));
  await page.mouse.click(ox + pts[0][0], oy + pts[0][1]); await page.mouse.click(ox + pts[2][0], oy + pts[2][1]); await page.waitForTimeout(100);
  console.log('Diagonale:', await page.evaluate(() => ({d: P.rooms[0].diags, active: UI.active})));
  await page.evaluate(() => window.__laser.press(6.0)); await page.waitForTimeout(80);
  r = await page.evaluate(() => { const s = solveRoom(P.rooms[0]); return {def: s.deficiency, red: s.redundancy, diagRes: s.diagRes, st: roomStatus(P.rooms[0]).lines, ang: s.angles.map(a => +a.toFixed(2))}; });
  console.log('mit Diagonale:', JSON.stringify(r));
  await page.screenshot({path: shots + '30_ecken.png'});
  // Select a corner, enter an angle
  await page.click('[data-tool="select"]');
  const p2 = await page.evaluate(() => solveRoom(P.rooms[0]).pts.map(w2s));
  await page.mouse.click(ox + p2[1][0], oy + p2[1][1]); await page.waitForTimeout(100);
  console.log('Auswahl:', await page.evaluate(() => UI.sel));
  await page.click('[data-act="cmode:fix"]'); await page.waitForTimeout(100);
  await page.fill('#edIn', '91'); await page.press('#edIn', 'Enter'); await page.waitForTimeout(100);
  console.log('Ecke B fest 91°:', await page.evaluate(() => ({c: P.rooms[0].corners[1], ang: solveRoom(P.rooms[0]).angles.map(a => +a.toFixed(2)), st: roomStatus(P.rooms[0]).lines})));
  // Split a wall and delete a corner
  await page.mouse.click(ox + (p2[0][0] + p2[1][0]) / 2, oy + p2[0][1]); await page.waitForTimeout(80);
  console.log('Wand gewählt:', await page.evaluate(() => UI.sel));
  await page.click('[data-act="split:0"]'); await page.waitForTimeout(80);
  console.log('nach Teilen:', await page.evaluate(() => ({n: P.rooms[0].sketch.length, diags: P.rooms[0].diags.map(d => [d.a, d.b])})));
  await page.click('[data-act="delCorner:1"]'); await page.waitForTimeout(80);
  console.log('nach Löschen:', await page.evaluate(() => ({n: P.rooms[0].sketch.length, diags: P.rooms[0].diags.map(d => [d.a, d.b])})));
  // Rectangle as second room, then move the room
  await page.click('[data-tool="rect"]');
  await page.mouse.move(ox + 500, oy + 500); await page.mouse.down(); await page.mouse.move(ox + 600, oy + 420); await page.mouse.move(ox + 700, oy + 300); await page.mouse.up();
  await page.waitForTimeout(100);
  console.log('Räume:', await page.evaluate(() => P.rooms.map(r => [r.name, r.sketch.length])));
  await page.click('[data-tool="select"]');
  await page.mouse.move(ox + 600, oy + 400); await page.mouse.down(); await page.mouse.move(ox + 640, oy + 420); await page.mouse.move(ox + 700, oy + 450); await page.mouse.up();
  console.log('verschoben:', await page.evaluate(() => P.rooms[1].sketch[0]));
  // Value in the inbox, then assign it with a tap
  await page.click('#targetOff');
  await page.evaluate(() => window.__laser.press(2.222)); await page.waitForTimeout(80);
  await page.click('[data-chip]');
  const w = await page.evaluate(() => { const s = solveRoom(P.rooms[1]).pts.map(w2s); return lerp(s[0], s[1], .5); });
  await page.mouse.click(ox + w[0], oy + w[1] - 2); await page.waitForTimeout(80);
  console.log('Ablage zugewiesen:', await page.evaluate(() => ({inbox: P.inbox.length, w0: P.rooms[1].walls.map(x => x.len && x.len.v)})));
  await page.screenshot({path: shots + '31_zwei_raeume.png'});
  // Settings: 2 decimal places
  await page.click('#bMenu'); await page.click('#mSettings'); await page.click('#sDec button[data-v="2"]'); await page.click('#sOk');
  console.log('Dezimalen:', await page.evaluate(() => [P.settings.decimals, fmtM(2.2224)]));
  env.finish(errs);
  await browser.close();
})();
