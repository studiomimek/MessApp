/* MessApp – Messfelder (einheitlicher Zugriff) und Zuordnung von Messwerten
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   8  Messfelder: einheitlicher Zugriff für Eingabe, Laser und Ablage
   ========================================================= */
// Pfade: w:<raum>:<i> | h:<raum> | d:<raum>:<id> | o:<raum>:<id>:<w|h|sill|d> | s:<raum>:<id>:<feld> | c:<raum>:<i>
function field(path) {
  if (!path) return null;
  const [kind, rid, a, b] = path.split(':');
  const r = roomById(rid); if (!r) return null;
  if (kind === 'w') {
    const i = +a; if (!(i < r.walls.length)) return null;
    return {kind: 'len', label: 'Wand ' + wallName(r, i), short: wallName(r, i), get: () => r.walls[i].len, set: m => { r.walls[i].len = m; }};
  }
  if (kind === 'h') return {kind: 'len', label: 'Raumhöhe', short: 'Raumhöhe', get: () => r.h, set: m => { r.h = m; }, est: () => P.settings.roomH};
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
    const o = b === 'd' ? o0 : (linkedOf(r, o0) || o0);   // gemeinsame Tür: Maße gehören dem Nachbarraum
    const nm = TYPES[o0.type] + ' ' + (r.openings.filter(x => x.type === o0.type).indexOf(o0) + 1);
    if (b === 'w') return {kind: 'len', label: nm + ': Breite', short: 'Breite', get: () => o.w, set: m => { o.w = m; }, est: () => EST[o.type][0]};
    if (b === 'h') return {kind: 'len', label: nm + ': Höhe', short: 'Höhe', get: () => o.h, set: m => { o.h = m; }, est: () => EST[o.type][1]};
    if (b === 'sill') return {kind: 'len', label: nm + ': Brüstung', short: 'Brüstung', get: () => o.sill, set: m => { o.sill = m; }, est: () => EST[o.type][2]};
    if (b === 'gh' && o.type === 'dormer') return {kind: 'len', label: nm + ': Höhe Gaubenwand', short: 'Höhe Gaubenwand', get: () => o.gh, set: m => { o.gh = m; }, est: () => o.ghE != null ? o.ghE : EST.gh};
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
  if (kind === 'k') {   // Andocken: Wandstärke zwischen den Räumen
    if (!r.dock) return null;
    return {kind: 'len', label: 'Wandstärke zu ' + ((roomById(r.dock.to) || {}).name || 'Nachbarraum'), short: 'Wandstärke', get: () => r.dock.t, set: m => { r.dock.t = m; }, est: () => dockT(r)};
  }
  if (kind === 's') {
    const s = r.sections.find(x => x.id === a); if (!s) return null;
    const side = b && b[0], key = b && b.slice(1);
    const sideName = side === 'L' ? 'links' : 'rechts';
    const map = {hk: ['len', 'Kniestock ' + sideName, EST.hk], a: ['ang', 'Neigung ' + sideName, EST.slope], gh: ['len', 'Gaubenwand ' + sideName, EST.gh], ga: ['ang', 'Gaubendach ' + sideName, EST.ga]};
    if (b && b[0] === 'B' && b.includes('_')) {   // Pfette: B<id>_x | _b | _z
      const [bid, bk] = b.slice(1).split('_'), bm = (s.beams || []).find(x => x.id === bid); if (!bm) return null;
      const lb = {z: ['Unterkante (Höhe)', 'Unterkante'], x: ['Abstand von Wand ' + (bm.side === 'R' ? 'rechts' : 'links'), 'Abstand Wand'], b: ['Breite', 'Breite']}[bk]; if (!lb) return null;
      return {kind: 'len', label: s.name + ': ' + beamName(s, bm) + ' ' + lb[0], short: lb[1], get: () => bm[bk], set: m => { bm[bk] = m; },
        est: () => bm[bk + 'E'] != null ? bm[bk + 'E'] : bk === 'b' ? EST.beamB : null};
    }
    if (b === 'top') return {kind: 'len', label: s.name + ': Decke / Kehlbalken', short: 'Decke', get: () => s.top, set: m => { s.top = m; }, est: () => s.topE != null ? s.topE : null};
    if (b === 'd') {
      const ref = s.pos.ref || s.prefRef || (s.pos.t > 0.5 ? 'b' : 'a');
      return {kind: 'len', label: s.name + ': Abstand zu Ecke ' + refLetter(r, s.wall, ref), short: 'Lage', get: () => s.pos.ref ? s.pos.d : null,
        set: m => { if (m) s.pos = {ref, d: m}; else { const ln = sectionLine(r, s); s.pos = {t: ln ? clamp(ln.pos / ln.g.L, 0, 1) : 0.5}; } }};
    }
    if ((side === 'L' || side === 'R') && map[key]) {
      const [k2, lbl, est] = map[key];
      return {kind: k2, label: s.name + ': ' + lbl, short: lbl, get: () => s[side][key], set: m => { s[side][key] = m; }, est: () => s[side][key + 'E'] != null ? s[side][key + 'E'] : est};
    }
    return null;
  }
  return null;
}
const beamName = (s, bm) => 'Pfette ' + ((s.beams || []).indexOf(bm) + 1);
const refLetter = (r, wall, ref) => letter(ref === 'a' ? wall : (wall + 1) % r.sketch.length);
function nearRef(r, o) { const sp = openingSpan(r, o); return (sp.s0 + sp.w / 2) < sp.g.L / 2 ? 'a' : 'b'; }

// Reihenfolge für „Messen und weiter“
function nextField(path) {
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
  if (kind === 's') {
    const s = r.sections.find(x => x.id === a); if (!s) return null;
    const order = [];
    if (s.L.on) order.push('Lhk'); order.push('top'); if (s.R.on) order.push('Rhk');
    if (s.L.on && s.L.g) order.push('Lgh'); if (s.R.on && s.R.g) order.push('Rgh');
    (s.beams || []).forEach(bm => order.push('B' + bm.id + '_z', 'B' + bm.id + '_x', 'B' + bm.id + '_b'));
    const cur = order.indexOf(path.split(':')[3]);
    for (let k = cur + 1; k < order.length; k++) { const p = 's:' + rid + ':' + a + ':' + order[k]; if (!field(p).get()) return p; }
    return null;
  }
  return null;
}
function openingOrder(o) { return o.link ? ['d'] : o.type === 'window' ? ['w', 'd', 'h', 'sill'] : o.type === 'dormer' ? ['w', 'd', 'gh'] : ['w', 'd', 'h']; }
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
   9  Messwerte zuordnen
   ========================================================= */
function assignValue(v, src, info) {
  const f = UI.active && field(UI.active);
  if (f && f.kind === 'len') {
    const path = UI.active;
    f.set(M(v, src));
    const lbl = f.label;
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
