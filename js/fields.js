/* MessApp – measurement fields (uniform access) and assignment of measured values
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md). */
'use strict';

/* =========================================================
   8  Measurement fields: uniform access for input, laser and inbox
   ========================================================= */
// Paths: w:<room>:<i> | h:<room> | fz:<room> | d:<room>:<id> | o:<room>:<id>:<w|h|sill|d> | s:<room>:<id>:<field> | c:<room>:<i> | e:<room>:<built-in>:<x|d|l|t|h|z0|z1>
function field(path) {
  if (!path) return null;
  if (path.startsWith('p:')) return photoField(path);   // [Photos] dimensions on photos
  const [kind, rid, a, b] = path.split(':');
  const r = roomById(rid); if (!r) return null;
  if (kind === 'w') {
    const i = +a; if (!(i < r.walls.length)) return null;
    return {kind: 'len', label: 'Wand ' + wallName(r, i), short: wallName(r, i), get: () => r.walls[i].len, set: m => { r.walls[i].len = m; }};
  }
  if (kind === 'h') { const sl = r.walls.some(w => w.roof && w.roof.on), lb = sl ? 'Decke / Kehlbalken' : 'Raumhöhe';
    return {kind: 'len', label: lb, short: lb, get: () => r.h, set: m => { r.h = m; }, est: () => r.hE != null ? r.hE : (sl ? (isFinite(roomRoof(r).top) ? roomRoof(r).top : null) : P.settings.roomH)}; }
  if (kind === 'c') {
    const i = +a; if (!(i < r.corners.length)) return null;
    return {kind: 'ang', label: 'Winkel Ecke ' + letter(i), short: 'Ecke ' + letter(i),
      get: () => r.corners[i].mode === 'fix' && r.corners[i].ang != null ? {v: r.corners[i].ang, src: 'hand'} : null,
      set: m => { if (m) { r.corners[i].mode = 'fix'; r.corners[i].ang = m.v; } else { r.corners[i].mode = 'auto'; r.corners[i].ang = null; } }};
  }
  if (kind === 'd') {
    const d = r.diags.find(x => x.id === a); if (!d) return null;
    return {kind: 'len', label: 'Diagonale ' + letter(d.a) + '–' + letter(d.b), short: 'Diag. ' + letter(d.a) + '–' + letter(d.b), get: () => d.len, set: m => { d.len = m; }};
  }
  if (kind === 'o') {
    const o0 = r.openings.find(x => x.id === a); if (!o0) return null;
    const o = b === 'd' ? o0 : (linkedOf(r, o0) || o0);   // shared door: dimensions belong to the neighbouring room
    const nm = TYPES[o0.type] + ' ' + (r.openings.filter(x => x.type === o0.type).indexOf(o0) + 1);
    if (b === 'w') return {kind: 'len', label: nm + ': Breite', short: 'Breite', get: () => o.w, set: m => { o.w = m; }, est: () => EST[o.type][0]};
    if (b === 'h' && o.type === 'roofwin') return {kind: 'len', label: nm + ': Länge in der Schräge', short: 'Länge in der Schräge', get: () => o.h, set: m => { o.h = m; }, est: () => EST.roofwin[1]};
    if (b === 'sill' && o.type === 'roofwin') return {kind: 'len', label: nm + ': Unterkante über Boden', short: 'Unterkante über Boden', get: () => o.sill, set: m => { o.sill = m; }, est: () => o.sillE != null ? o.sillE : EST.roofwin[2]};
    if (b === 'h') return {kind: 'len', label: nm + ': Höhe', short: 'Höhe', get: () => o.h, set: m => { o.h = m; }, est: () => EST[o.type][1]};
    if (b === 'sill') return {kind: 'len', label: nm + ': Brüstung', short: 'Brüstung', get: () => o.sill, set: m => { o.sill = m; }, est: () => EST[o.type][2]};
    if (b === 'gh' && o.type === 'dormer') return {kind: 'len', label: nm + ': Höhe Gaubenwand', short: 'Höhe Gaubenwand', get: () => o.gh, set: m => { o.gh = m; }, est: () => o.ghE != null ? o.ghE : EST.gh};
    if (b && b[0] === 'K' && o.type === 'dormer') return kinkField(o.kinks, b, nm + ': ');
    if (b === 'ga' && o.type === 'dormer') return {kind: 'ang', label: nm + ': Neigung Gaubendach', short: 'Neigung Gaubendach', get: () => o.ga, set: m => { o.ga = m; }, est: () => o.gaE != null ? o.gaE : EST.ga};
    if (b === 'd') {
      const ref = o.pos.ref || o.prefRef || nearRef(r, o);
      if (o.link) {
        return {kind: 'len', label: nm + ' (gemeinsam): Abstand zu Ecke ' + refLetter(r, o.wall, ref), short: 'Abstand Ecke ' + refLetter(r, o.wall, ref),
          get: () => o.pos.ref ? o.pos.d : null,
          set: m => { if (m) o.pos = {ref, d: m}; else o.pos = {t: 0.5}; }};
      }
      return {kind: 'len', label: nm + ': Abstand zu Ecke ' + refLetter(r, o.wall, ref), short: 'Abstand Ecke ' + refLetter(r, o.wall, ref),
        get: () => o.pos.ref ? o.pos.d : null,
        set: m => {
          if (m) { o.pos = {ref, d: m}; }
          else { const sp = openingSpan(r, o); o.pos = {t: clamp((sp.s0 + sp.w / 2) / sp.g.L, 0, 1)}; }
        }};
    }
    return null;
  }
  if (kind === 'fz') return {kind: 'len', label: 'Fußboden ' + (r.fzDn ? 'tiefer' : 'höher') + ' als ' + (floorOf(r).name || 'Geschoss'), short: 'Höhenunterschied', get: () => r.fz, set: m => { r.fz = m; }};
  if (kind === 'k') {   // Docking: wall thickness between the rooms
    if (!r.dock) return null;
    return {kind: 'len', label: 'Wandstärke zu ' + ((roomById(r.dock.to) || {}).name || 'Nachbarraum'), short: 'Wandstärke', get: () => r.dock.t, set: m => { r.dock.t = m; }, est: () => dockT(r)};
  }
  if (kind === 's') {   // Section: only the position is left
    const s = r.sections.find(x => x.id === a); if (!s) return null;
    if (b === 'd') {
      const ref = s.pos.ref || s.prefRef || (s.pos.t > 0.5 ? 'b' : 'a');
      return {kind: 'len', label: s.name + ': Abstand zu Ecke ' + refLetter(r, s.wall, ref), short: 'Lage', get: () => s.pos.ref ? s.pos.d : null,
        set: m => { if (m) s.pos = {ref, d: m}; else { const ln = sectionLine(r, s); s.pos = {t: ln ? clamp(ln.pos / ln.g.L, 0, 1) : 0.5}; } }};
    }
    return null;
  }
  if (kind === 'rf') {   // Roof at wall a: hk | a | K<id>_z | K<id>_a
    const i = +a; if (!(i < r.walls.length)) return null;
    const rf = () => ensureRoof(r, i), wn = 'Wand ' + wallName(r, i);
    if (b === 'hk') return {kind: 'len', label: wn + ': Kniestock', short: 'Kniestock', get: () => r.walls[i].roof && r.walls[i].roof.hk, set: m => { const x = rf(); x.hk = m; if (m) x.on = true; }, est: () => r.walls[i].roof && r.walls[i].roof.hkE != null ? r.walls[i].roof.hkE : EST.hk};
    if (b === 'a') return {kind: 'ang', label: wn + ': Neigung', short: 'Neigung', get: () => r.walls[i].roof && r.walls[i].roof.a, set: m => { const x = rf(); x.a = m; if (m) x.on = true; }, est: () => r.walls[i].roof && r.walls[i].roof.aE != null ? r.walls[i].roof.aE : EST.slope};
    return kinkField(r.walls[i].roof && r.walls[i].roof.kinks, b, wn + ': ');
  }
  if (kind === 'e') {   // Built-in a: x | d | l | t | h | z0 | z1 (parts.js)
    const pt = (r.parts || []).find(x => x.id === a); return pt ? partField(r, pt, b) : null;
  }
  if (kind === 'b') {   // Purlin a: x | b | z; cross beam (kehl.js): x | b | z | hb
    const bm = (r.beams || []).find(x => x.id === a); if (!bm) return null;
    if (isCross(bm)) {
      const rl = refLetter(r, bm.wall, bm.ref || 'a'), lb = {z: ['Unterkante über Boden', 'Unterkante'], x: ['Abstand längs Wand ' + wallName(r, bm.wall) + ' ab Ecke ' + rl, 'Abstand ab Ecke ' + rl], b: ['Breite', 'Breite'], hb: ['Höhe des Balkens', 'Höhe']}[b]; if (!lb) return null;
      return {kind: 'len', label: beamName(r, bm) + ': ' + lb[0], short: lb[1], get: () => bm[b], set: m => { bm[b] = m; },
        est: () => bm[b + 'E'] != null ? bm[b + 'E'] : b === 'b' ? EST.kehlB : b === 'hb' ? EST.kehlH : null};
    }
    const lb = {z: ['Unterkante über Boden', 'Unterkante'], x: ['Abstand von Wand ' + wallName(r, bm.wall), 'Abstand Wand'], b: ['Breite', 'Breite']}[b]; if (!lb) return null;
    return {kind: 'len', label: beamName(r, bm) + ': ' + lb[0], short: lb[1], get: () => bm[b], set: m => { bm[b] = m; },
      est: () => bm[b + 'E'] != null ? bm[b + 'E'] : b === 'b' ? EST.beamB : null};
  }
  return null;
}
// Kink of a slope or dormer roof: K<id>_z (height) | K<id>_a (pitch above)
function kinkField(kinks, b, pre) {
  if (!kinks || !b || b[0] !== 'K') return null;
  const [kid, kk] = b.slice(1).split('_'), k = kinks.find(x => x.id === kid); if (!k) return null;
  const nr = kinks.indexOf(k) + 1;
  if (kk === 'z') return {kind: 'len', label: pre + 'Knick ' + nr + ' Höhe', short: 'Knick ' + nr + ' Höhe', get: () => k.z, set: m => { k.z = m; }, est: () => k.zE};
  if (kk === 'd') return {kind: 'len', label: pre + 'Knick ' + nr + ' Abstand von der Wand', short: 'Knick ' + nr + ' Abstand', get: () => k.d, set: m => { k.d = m; }, est: () => k.dE};
  if (kk === 'a') return {kind: 'ang', label: pre + 'Knick ' + nr + ' Neigung danach (fallend: negativ)', short: 'Neigung danach', get: () => k.a, set: m => { k.a = m; }, est: () => k.aE};
  return null;
}
const refLetter = (r, wall, ref) => letter(ref === 'a' ? wall : (wall + 1) % r.sketch.length);
function nearRef(r, o) { const sp = openingSpan(r, o); return (sp.s0 + sp.w / 2) < sp.g.L / 2 ? 'a' : 'b'; }

// Order for "measure and next"
function nextField(path) {
  if (path.startsWith('p:')) return photoNextField(path);   // [Photos]
  const [kind, rid, a] = path.split(':');
  const r = roomById(rid); if (!r) return null;
  if (kind === 'w') {
    const n = r.walls.length;
    for (let k = 1; k < n; k++) { const i = (+a + k) % n; if (!r.walls[i].len) return 'w:' + rid + ':' + i; }
    return null;
  }
  if (kind === 'o') {
    const o = r.openings.find(x => x.id === a); if (!o) return null;
    const order = openingOrder(o);
    const cur = order.indexOf(path.split(':')[3]);
    for (let k = cur + 1; k < order.length; k++) { const p = 'o:' + rid + ':' + a + ':' + order[k]; if (!field(p).get()) return p; }
    return null;
  }
  if (kind === 'rf') {
    const rf = r.walls[+a] && r.walls[+a].roof; if (!rf) return null;
    const order = ['hk', ...(rf.kinks || []).map(k => 'K' + k.id + '_' + kinkKey(k))], cur = order.indexOf(path.split(':')[3]);
    for (let k = cur + 1; k < order.length; k++) { const p = 'rf:' + rid + ':' + a + ':' + order[k]; if (field(p) && !field(p).get()) return p; }
    return null;
  }
  if (kind === 'e') { const pt = (r.parts || []).find(x => x.id === a); return pt ? partNextField(r, pt, path.split(':')[3]) : null; }
  if (kind === 'b') {
    const bm = (r.beams || []).find(x => x.id === a), order = bm ? beamOrder(bm) : ['z', 'x', 'b'], cur = order.indexOf(path.split(':')[3]);
    for (let k = cur + 1; k < order.length; k++) { const p = 'b:' + rid + ':' + a + ':' + order[k]; if (field(p) && !field(p).get()) return p; }
    return null;
  }
  return null;
}
function openingOrder(o) { return o.link ? ['d'] : o.type === 'window' || o.type === 'roofwin' ? ['w', 'd', 'h', 'sill'] : o.type === 'dormer' ? ['w', 'd', 'gh', ...(o.kinks || []).map(k => 'K' + k.id + '_' + kinkKey(k))] : ['w', 'd', 'h']; }
function firstWallTarget(r) {
  const i = r.walls.findIndex(w => !w.len);
  return i >= 0 ? 'w:' + r.id + ':' + i : null;
}
function setActive(path) {
  if (path && field(path) && field(path).kind !== 'len') path = null;
  UI.active = path;
  renderTarget();
}

/* =========================================================
   9  Assigning measured values
   ========================================================= */
function assignValue(v, src, info) {
  const f = UI.active && field(UI.active);
  if (f && f.kind === 'len') {
    const path = UI.active;
    f.set(M(v, src));
    const lbl = f.label;
    if (typeof QE !== 'undefined' && QE.path === path) closeQE();
    commit();
    UI.active = nextField(path);
    renderAll();
    flashField(path);
    sound(1);
    toast(fmtM(v) + ' m → ' + lbl);
    return true;
  }
  P.inbox.push({id: uid(), v, src, at: Date.now(), info: info || ''});
  commit(); renderAll(); sound(0);
  toast(fmtM(v) + ' m in die Ablage (kein Ziel gewählt)');
  return false;
}
function useChip(id, path) {
  const c = P.inbox.find(x => x.id === id); const f = field(path);
  if (!c || !f || f.kind !== 'len') return;
  f.set(M(c.v, c.src)); P.inbox = P.inbox.filter(x => x.id !== id); UI.chip = null;
  commit(); UI.active = nextField(path); renderAll(); flashField(path);
  toast(fmtM(c.v) + ' m → ' + f.label);
}

let actx = null;
function sound(kind) {
  if (!P.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = kind ? 1320 : 520; o.type = 'sine';
    g.gain.setValueAtTime(0.0001, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (kind ? 0.12 : 0.25));
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.3);
  } catch (_) {}
}
let toastT = null;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
