// Export when only index.html was uploaded: the local rhino3dm folder is missing -> CDN (redirected locally here)
const {chromium} = require('playwright-core');
const env = require('../lib/env');
const fs = require('fs');
const PKG = env.RHINO3DM;
(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1180, height: 820}, acceptDownloads: true});
  await ctx.addInitScript({path: env.MOCK});
  const reqs = [];
  await ctx.route('**/rhino3dm/**', r => { reqs.push('LOCAL ' + r.request().url()); r.fulfill({status: 404, body: 'nope'}); });
  await ctx.route('https://cdn.jsdelivr.net/**', r => {
    const u = r.request().url(); reqs.push('CDN ' + u); const f = u.split('/').pop();
    r.fulfill({status: 200, body: fs.readFileSync(PKG + f), contentType: f.endsWith('.wasm') ? 'application/wasm' : 'application/javascript', headers: {'access-control-allow-origin': '*'}});
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);
  // Rectangular room via the tool
  await page.evaluate(() => { const r = addRoom([[0,0],[4,0],[4,3],[0,3]]); commit(); renderAll(); });
  await page.click('#bMenu'); await page.click('#mExport'); await page.click('#expGo');
  await page.waitForSelector('#expOut a', {timeout: 60000});
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#expOut a')]);
  await dl.saveAs(env.OUT + 'out_cdn.3dm');
  console.log(reqs.join('\n')); console.log('size', fs.statSync(env.OUT + 'out_cdn.3dm').size);
  console.log('log:', (await page.evaluate(() => Laser.lines.filter(l => /rhino/.test(l)))).join(' | '));
  env.finish(errs);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
