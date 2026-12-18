// 0.5: load an example project saved with 0.4, migration, section S3 (angled wall), selection, handles, quick entry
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
  await page.waitForTimeout(400);
  const json = fs.readFileSync(env.FIXTURES + 'project-v0.4.json', 'utf8');
  const info = await page.evaluate(j => {
    setProject(migrate(JSON.parse(j))); fitPlan(); renderAll();
    return P.rooms.map(r => ({name: r.name, floor: r.floor, walls: r.walls.map(w => w.roof ? [w.roof.on, w.roof.hk && w.roof.hk.v, w.roof.a && w.roof.a.v, w.roof.hkE, w.roof.aE] : null), h: r.h && r.h.v, hE: r.hE, beams: r.beams, secs: r.sections.map(s => Object.keys(s).join(','))}));
  }, json);
  console.log('migriert:', JSON.stringify(info, null, 0));
  await page.waitForTimeout(300);
  await page.screenshot({path: shots + '10_plan.png'});
  // Select room 3, open section S3
  const sid = await page.evaluate(() => { const r = P.rooms.find(x => x.name === 'Raum 3'); UI.room = r.id; renderAll(); return r.sections[0].id; });
  await page.evaluate(id => setView('sec:' + id), sid);
  await page.waitForTimeout(300);
  await page.screenshot({path: shots + '11_s3.png'});
  const st = await page.evaluate(() => ({targets: secTargets.map(t => t.path + ' ' + JSON.stringify(t.own)), hits: secHits.length, handles: secHandles.length, status: $('#status3').textContent, panel: $('#panel').innerText.slice(0, 600)}));
  console.log('S3:', JSON.stringify(st, null, 1));
  env.finish(errs);
  await browser.close();
})();
