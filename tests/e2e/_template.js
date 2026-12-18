// Template for a new browser test (files starting with "_" are skipped by tests/run.js).
// Copy to tests/e2e/NN-short-description.js and describe here what the test covers.
const {chromium} = require('playwright-core');
const env = require('../lib/env');
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1180, height: 820}, acceptDownloads: true});
  await ctx.addInitScript({path: env.MOCK});                 // simulated laser instead of navigator.bluetooth
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(env.URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);

  // 1) Build a rectangular room 4 x 3 m and measure two walls with the laser
  await page.evaluate(() => { addRoom([[0, 0], [4, 0], [4, 3], [0, 3]]); commit(); renderAll(); });
  await page.click('#laserPill'); await page.waitForTimeout(300);           // connect the simulated laser
  await page.evaluate(() => { UI.active = 'w:' + P.rooms[0].id + ':0'; });   // target: wall A–B
  await page.evaluate(() => window.__laser.press(4.012)); await page.waitForTimeout(150);
  const area = await page.evaluate(() => solveRoom(P.rooms[0]).area);
  console.log('area:', area);
  env.near(errs, await page.evaluate(() => P.rooms[0].walls[0].len.v), 4.012, 0.0005, 'wall A–B takes the laser value');
  env.check(errs, area > 11 && area < 13, 'area is plausible');
  await page.screenshot({path: env.SHOTS + 'template.png'});

  env.finish(errs);
  await browser.close();
})();
