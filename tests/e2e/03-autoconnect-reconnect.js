const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const URL = env.URL;
const shots = env.SHOTS;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 820, height: 1180}, deviceScaleFactor: 2, hasTouch: true, isMobile: false});
  await ctx.addInitScript({path: env.MOCK});
  await ctx.addInitScript(() => { window.__laser && (window.__laser.known = true); localStorage.setItem('messapp.laserId', 'dev-1745'); });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  await page.goto(URL); await page.waitForTimeout(600);
  console.log('Auto-Verbindung:', await page.textContent('#laserPill'));
  const cdp = await ctx.newCDPSession(page);
  const box = await page.locator('#cv').boundingBox();
  const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map((p, i) => ({x: box.x + p[0], y: box.y + p[1], id: i}))});
  // Finger draws a roughly rectangular outline with the sketch tool
  await page.tap('[data-tool="sketch"]');
  const path = [[60, 200], [380, 200], [380, 560], [60, 560], [60, 200]];
  await T('touchStart', [path[0]]);
  for (let k = 1; k < path.length; k++) { const [x0, y0] = path[k - 1], [x1, y1] = path[k]; for (let t = 1; t <= 15; t++) await T('touchMove', [[x0 + (x1 - x0) * t / 15 + Math.random() * 4, y0 + (y1 - y0) * t / 15 + Math.random() * 4]]); }
  await T('touchEnd', []);
  await page.waitForTimeout(200);
  console.log('Räume nach Fingerskizze:', await page.evaluate(() => P.rooms.map(r => r.sketch.length)));
  // Two-finger zoom
  const s0 = await page.evaluate(() => V.s);
  await T('touchStart', [[150, 400], [250, 400]]);
  for (let t = 1; t <= 10; t++) await T('touchMove', [[150 - t * 8, 400], [250 + t * 8, 400]]);
  await T('touchEnd', []);
  console.log('Zoom:', s0, '→', await page.evaluate(() => V.s), 'Räume:', await page.evaluate(() => P.rooms.length));
  await page.screenshot({path: shots + '20_hochformat.png'});
  // Connection loss and automatic reconnect
  await page.evaluate(() => { window.__laser.connectFails = 2; window.__laser.drop(); });
  await page.waitForTimeout(300);
  console.log('nach Abbruch:', await page.textContent('#laserPill'));
  await page.waitForTimeout(6000);
  console.log('später:', await page.textContent('#laserPill'));
  console.log('Protokoll:\n' + (await page.evaluate(() => Laser.lines.slice(-12).join('\n'))));
  // Measurement sent twice
  await page.evaluate(() => window.__laser.pressTwice(3.333));
  await page.waitForTimeout(100);
  console.log('Wände:', await page.evaluate(() => P.rooms[0].walls.map(w => w.len && w.len.v)), 'Ablage', await page.evaluate(() => P.inbox.length));
  // Area mode is not taken over
  await page.evaluate(() => window.__laser.press(12.5, 4)); await page.waitForTimeout(100);
  console.log('nach Fläche:', await page.evaluate(() => P.rooms[0].walls.map(w => w.len && w.len.v)));
  env.finish(errs);
  await browser.close();
})();
