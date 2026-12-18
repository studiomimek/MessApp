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
  await page.goto(URL);
  await page.waitForTimeout(500);
  await page.screenshot({path: shots + '01_start.png'});
  // Connect the laser
  await page.click('#laserPill');
  await page.waitForTimeout(400);
  console.log('pill:', await page.textContent('#laserPill'));
  console.log('sent:', await page.evaluate(() => window.__laser.sent));
  // Sketch a room (L shape) with the mouse
  await page.click('[data-tool="sketch"]');
  const box = await page.locator('#cv').boundingBox();
  const ox = box.x, oy = box.y;
  const path = [[150, 150], [450, 150], [450, 300], [600, 300], [600, 560], [150, 560], [150, 150]];
  await page.mouse.move(ox + path[0][0], oy + path[0][1]);
  await page.mouse.down();
  for (let k = 1; k < path.length; k++) {
    const [x0, y0] = path[k - 1], [x1, y1] = path[k];
    for (let t = 1; t <= 20; t++) await page.mouse.move(ox + x0 + (x1 - x0) * t / 20 + (Math.random() - .5) * 6, oy + y0 + (y1 - y0) * t / 20 + (Math.random() - .5) * 6);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  const st1 = await page.evaluate(() => ({rooms: P.rooms.length, n: P.rooms[0] && P.rooms[0].sketch.length, sketch: P.rooms[0] && P.rooms[0].sketch, active: UI.active}));
  console.log('nach Skizze:', JSON.stringify(st1));
  await page.screenshot({path: shots + '02_skizze.png'});
  // Measure the walls with the button on the laser (L shape: 4.0 / 2.0 / 2.0 / 3.5 / 6.0 / 5.5)
  const vals = [4.003, 2.001, 1.998, 3.502, 6.004, 5.499];
  for (const v of vals) { await page.evaluate(v => window.__laser.press(v), v); await page.waitForTimeout(120); }
  // a value sent twice must only count once
  const st2 = await page.evaluate(() => { const r = P.rooms[0], s = solveRoom(r); return {lens: r.walls.map(w => w.len && w.len.v), src: r.walls.map(w => w.len && w.len.src), gap: s.gap, def: s.deficiency, area: s.area, angles: s.angles.map(a => +a.toFixed(2)), active: UI.active, inbox: P.inbox.length, status: roomStatus(r)}; });
  console.log('nach Messen:', JSON.stringify(st2));
  await page.screenshot({path: shots + '03_gemessen.png'});
  // Direct command via the button
  await page.click('#bMeasure'); await page.waitForTimeout(300);
  console.log('Ablage nach Messen-Knopf ohne Ziel:', await page.evaluate(() => P.inbox.map(c => c.v)), 'sent', await page.evaluate(() => window.__laser.sent.slice(-1)));
  // Undo
  await page.click('#bUndo'); await page.waitForTimeout(100);
  console.log('nach Undo Ablage:', await page.evaluate(() => P.inbox.length));
  env.finish(errs);
  await browser.close();
})();
