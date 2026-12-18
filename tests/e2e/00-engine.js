const {chromium} = require('playwright-core');
const env = require('../lib/env');
// Expected results of the geometry engine (checked by hand: e.g. gable 5 x 4 m, knee wall 1 m, 45 deg,
// flat ceiling at 2.6 m -> cross-section 7.84 m2 x 5 m = 39.2 m3). Numbers are compared with a tolerance of 2 mm / 0.002.
const EXPECTED = {
  gable: {"vol": 39.2, "a2": 10, "a1": 20, "woflv": 15, "pieces": 1, "faces": 3, "maxZ": 2.6},
  gableMesh: {"closed": true, "vol": 39.2, "V": 12, "F": 20},
  beam: {"vol": 38.936, "vol0": 39.2, "a2": 10, "woflv": 15},
  gableWall: [[0, 1], [1.6, 2.6], [2.4, 2.6], [2.76, 2.24], [2.76, 1.9], [3, 1.9], [3, 2], [4, 1]],
  beamSolid: [{"closed": true, "vol": 0.264}],
  hip: {"vol": 36.601, "vol0": 36.811, "a2": 8, "woflv": 14},
  hipMesh: {"closed": true, "vol": 36.811},
  hl2: [[[0, 1], [4, 1]], [[4, 1], [4, 3]], [[4, 3], [0, 3]]],
  sec: {"line": [[0, 1], [1, 2], [1, 1.9], [1.24, 1.9], [1.24, 2.24], [1.6, 2.6], [2.4, 2.6], [4, 1]], "beams": [{"ta": 1, "tb": 1.24, "polys": [[[1, 2], [1.24, 2.24], [1.24, 1.9], [1, 1.9]]]}], "maxZ": 2.6},
  dormer: {"xg": 1.457, "zg": 2.457, "vol": 41.049, "a2": 11.2, "zones": 1, "pieces": 4, "top": null},
  dormerMesh: {"closed": true, "vol": 41.049},
  mansard: {"vol": 38.717, "a2": 11.2, "pieces": 6, "maxZ": 2.534},
  mansardMesh: {"closed": true, "vol": 38.717},
  sec2: {"line": [[0, 1], [1, 2], [2.466, 2.534], [2.543, 2.457], [4, 2.2]], "kinks": [[1, 2]]}
};

// Compares nested arrays/objects; numbers may differ by `tol`.
function diff(path, a, b, tol, out) {
  if (typeof b === 'number') { if (typeof a !== 'number' || Math.abs(a - b) > tol) out.push(`${path}: expected ${b}, got ${JSON.stringify(a)}`); return; }
  if (b === null || typeof b !== 'object') { if (a !== b) out.push(`${path}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); return; }
  if (Array.isArray(b) && (!Array.isArray(a) || a.length !== b.length)) { out.push(`${path}: expected ${b.length} entries, got ${JSON.stringify(a)}`); return; }
  for (const k of Object.keys(b)) diff(path + '.' + k, a == null ? undefined : a[k], b[k], tol, out);
}

(async () => {
  const browser = await chromium.launch({...env.browser, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 1148, height: 740}});
  await ctx.addInitScript({path: env.MOCK});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(env.URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(300);
  const R = await page.evaluate(() => {
    const out = {};
    const r3 = v => Math.round(v * 1000) / 1000;
    addRoom([[0, 0], [5, 0], [5, 4], [0, 4]]); const r = P.rooms[0]; [5, 4, 5, 4].forEach((v, i) => r.walls[i].len = M(v, 'laser'));
    const setRoof = (i, hk, a) => { const x = ensureRoof(r, i); x.on = true; x.hk = M(hk, 'laser'); x.a = M(a, 'hand'); };
    setRoof(0, 1, 45); setRoof(2, 1, 45); r.h = M(2.6, 'laser');
    let rf = roomRoof(r);
    out.gable = {vol: r3(rf.vol), a2: r3(rf.a2), a1: r3(rf.a1), woflv: r3(rf.woflv), pieces: rf.pieces.length, faces: rf.faces.length, maxZ: r3(rf.maxZ)};
    let m = roomVolumeMesh(r); out.gableMesh = {closed: m.closed, vol: r3(m.vol), V: m.V.length, F: m.F.length};
    r.beams.push({id: 'b1', wall: 0, kind: 'Pfette', x: M(1, 'laser'), b: M(0.24, 'laser'), z: M(1.9, 'laser')});
    rf = roomRoof(r); out.beam = {vol: r3(rf.vol), vol0: r3(rf.vol0), a2: r3(rf.a2), woflv: r3(rf.woflv)};
    out.gableWall = wallTopProfile(rf, rf.base[3], rf.base[0]).map(q => q.map(r3));
    const bs = beamSolids(r); out.beamSolid = bs.map(x => ({closed: x.mesh.closed, vol: r3(x.mesh.vol)}));
    setRoof(1, 1, 45);
    rf = roomRoof(r); out.hip = {vol: r3(rf.vol), vol0: r3(rf.vol0), a2: r3(rf.a2), woflv: r3(rf.woflv)};
    m = roomVolumeMesh(r); out.hipMesh = {closed: m.closed, vol: r3(m.vol)};
    out.hl2 = heightLines(r, 2).map(s => s.map(p => p.map(r3)));
    // Section across wall 0
    r.sections.push({id: 's1', name: 'S1', wall: 0, pos: {t: 0.5}, ang: 90});
    const s = r.sections[0], pr = sectionProfile(r, s);
    out.sec = {line: pr.line.map(q => q.map(r3)), beams: pr.beams.map(b => ({ta: r3(b.ta), tb: r3(b.tb), polys: b.polys.map(pl => pl.map(q => q.map(r3)))})), maxZ: r3(pr.maxZ)};
    // Dormer on wall 2 (opposite), w 1.2, gh 2.2, ga 10
    r.beams = []; r.walls[1].roof.on = false;
    const o = {id: 'd1', type: 'dormer', wall: 2, w: null, h: null, sill: null, pos: {t: 0.5}, kinks: []}; r.openings.push(o); o.w = M(1.2, 'laser'); o.gh = M(2.2, 'laser'); o.ga = M(10, 'hand');
    r.h = null;   // without collar beam
    rf = roomRoof(r); const dg = dormerGeom(r, o);
    out.dormer = {xg: r3(dg.xg), zg: r3(dg.zg), vol: r3(rf.vol), a2: r3(rf.a2), zones: rf.zones.length, pieces: rf.pieces.length, top: rf.top};
    m = roomVolumeMesh(r); out.dormerMesh = {closed: m.closed, vol: r3(m.vol)};
    // Mansard: kink on wall 0 at z 2.0, a 20 above
    r.walls[0].roof.kinks.push({id: 'k1', z: M(2.0, 'laser'), a: M(20, 'hand')});
    rf = roomRoof(r); out.mansard = {vol: r3(rf.vol), a2: r3(rf.a2), pieces: rf.pieces.length, maxZ: r3(rf.maxZ)};
    m = roomVolumeMesh(r); out.mansardMesh = {closed: m.closed, vol: r3(m.vol)};
    const pr2 = sectionProfile(r, s); out.sec2 = {line: pr2.line.map(q => q.map(r3)), kinks: pr2.kinks.map(k => [r3(k.t), r3(k.z)])};
    return out;
  });
  for (const k in R) console.log(k, JSON.stringify(R[k]));
  const got = JSON.parse(JSON.stringify(R));   // same normalisation as the printout (NaN -> null)
  for (const k in EXPECTED) diff(k, got[k], EXPECTED[k], 0.002, errs);
  env.finish(errs);
  await browser.close();
})();
