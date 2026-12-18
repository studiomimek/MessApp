/* MessApp – room editing, docking, dialogs, storeys
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md). */
'use strict';

/* ---------- Room editing ---------- */
function addRoom(sketch) {
  const r = newRoom(sketch);
  P.rooms.push(r); UI.room = r.id; UI.sel = {kind: 'wall', i: 0}; UI.active = 'w:' + r.id + ':0';
  commit(); setTool('select'); renderAll();
  toast('Raum mit ' + sketch.length + ' Wänden angelegt. Jetzt Wand ' + wallName(r, 0) + ' messen.');
}
// Rotate a room about its centroid (docked rooms rotate with their neighbour)
function rotateRoom(r, deg) {
  if (r.dock) { toast('Angedockter Raum: er dreht sich mit dem Nachbarraum'); return; }
  rebaseSketch(r);
  const c = polyCentroid(r.sketch);
  r.sketch = r.sketch.map(q => { const v = add(c, rot(sub(q, c), deg * DEG)); return [Math.round(v[0] * 1e4) / 1e4, Math.round(v[1] * 1e4) / 1e4]; });
  solveCache.delete(r.id); P.rooms.filter(x => x.dock).forEach(x => solveCache.delete(x.id));
  commit(); renderAll(); toast(r.name + ' um ' + fmt(deg, Number.isInteger(deg) ? 0 : 1) + '° gedreht');
}
function rebaseSketch(r) { r.sketch = solveRoom(r).pts.map(p => [p[0], p[1]]); solveCache.delete(r.id); }
function splitWall(r, i) {
  rebaseSketch(r);
  const n = r.sketch.length, a = r.sketch[i], b = r.sketch[(i + 1) % n];
  r.sketch.splice(i + 1, 0, lerp(a, b, 0.5));
  const rf0 = r.walls[i].roof, cp = () => rf0 ? JSON.parse(JSON.stringify(rf0)) : undefined;
  r.walls.splice(i, 1, {len: null, t: r.walls[i].t, roof: cp()}, {len: null, t: r.walls[i].t, roof: cp()});
  if (rf0) r.walls[i + 1].roof.kinks.forEach(k => { k.id = uid(); });
  r.corners.splice(i + 1, 0, {mode: 'auto', ang: null});
  shiftRefs(r, i, +1);
  commit(); UI.sel = {kind: 'corner', i: i + 1}; renderAll();
  toast('Wand geteilt. Neue Ecke ' + letter(i + 1) + ' verschieben, dann beide Teile messen.');
}
function deleteCorner(r, i) {
  const n = r.sketch.length; if (n <= 3) return;
  rebaseSketch(r);
  r.sketch.splice(i, 1);
  const prev = (i - 1 + n) % n;
  r.walls[prev] = {len: null, t: r.walls[prev].t, roof: r.walls[prev].roof};
  r.walls.splice(i, 1);
  r.corners.splice(i, 1);
  r.diags = r.diags.filter(d => d.a !== i && d.b !== i).map(d => ({...d, a: d.a > i ? d.a - 1 : d.a, b: d.b > i ? d.b - 1 : d.b}));
  r.openings.forEach(o => { if (o.wall === i) o.wall = (i - 1 + n) % n; if (o.wall > i) o.wall--; if (o.wall >= n - 1) o.wall = 0; });
  r.sections.forEach(s => { if (s.wall === i) s.wall = (i - 1 + n) % n; if (s.wall > i) s.wall--; if (s.wall >= n - 1) s.wall = 0; });
  (r.beams || []).forEach(s => { if (s.wall === i) s.wall = (i - 1 + n) % n; if (s.wall > i) s.wall--; if (s.wall >= n - 1) s.wall = 0; });
  (r.parts || []).forEach(s => { if (s.wall === i) s.wall = (i - 1 + n) % n; if (s.wall > i) s.wall--; if (s.wall >= n - 1) s.wall = 0; });
  (r.ceils || []).forEach(s => { if (s.wall === i) s.wall = (i - 1 + n) % n; if (s.wall > i) s.wall--; if (s.wall >= n - 1) s.wall = 0; });
  if (typeof photosDeleteCorner === 'function') photosDeleteCorner(r, i, n);   // [Photos]
  const fixW = w => { if (w === i) w = (i - 1 + n) % n; if (w > i) w--; if (w >= n - 1) w = 0; return w; };
  if (r.dock) r.dock.wall = fixW(r.dock.wall);
  P.rooms.forEach(c => { if (c.dock && c.dock.to === r.id) c.dock.toWall = fixW(c.dock.toWall); });
  UI.sel = null; commit(); renderAll();
}
function shiftRefs(r, i, d) {   // after splitting wall i: shift references to later walls/corners
  if (r.dock && r.dock.wall > i) r.dock.wall += d;
  P.rooms.forEach(c => { if (c.dock && c.dock.to === r.id && c.dock.toWall > i) c.dock.toWall += d; });
  r.diags.forEach(x => { if (x.a > i) x.a += d; if (x.b > i) x.b += d; });
  r.openings.forEach(o => { if (o.wall > i) o.wall += d; });
  r.sections.forEach(s => { if (s.wall > i) s.wall += d; });
  (r.beams || []).forEach(s => { if (s.wall > i) s.wall += d; });
  (r.parts || []).forEach(s => { if (s.wall > i) s.wall += d; });
  (r.ceils || []).forEach(s => { if (s.wall > i) s.wall += d; });
  if (typeof photosShiftWalls === 'function') photosShiftWalls(r, i, d);   // [Photos] photos on walls
}
function addOpening(r, type, wall, t) {
  const o = {id: uid(), type, wall, w: null, h: null, sill: null, pos: {t: t != null ? t : 0.5}};
  r.openings.push(o);
  if (UI.view.startsWith('sec:')) UI.ssel = {kind: type === 'dormer' ? 'dormer' : 'opening', id: o.id};   // created in a section: selected there
  else UI.sel = {kind: 'opening', id: o.id};
  UI.active = 'o:' + r.id + ':' + o.id + ':w';
  commit(); setTool('select'); renderAll();
  toast(TYPES[type] + ' gesetzt. Jetzt die Breite messen.');
  return o;
}
function addSection(r, wall, t, ang, opt) {   // opt.noRoof (since 0.10, from 3D): don't add slopes at the ends
  const s = {id: uid(), name: 'S' + (P.rooms.reduce((k, x) => k + x.sections.length, 0) + 1), wall, pos: {t}, ang};
  // ensure a unique name
  const names = new Set(); P.rooms.forEach(x => x.sections.forEach(y => names.add(y.name)));
  for (let k = 1; names.has(s.name); k++) s.name = 'S' + k;
  r.sections.push(s);
  // Walls at both ends get a slope if nothing has been set there yet
  const ln = sectionLine(r, s);
  if (!(opt && opt.noRoof)) [wall, ln ? ln.wallEnd : null].forEach(w => { if (w != null && !r.walls[w].roof) { ensureRoof(r, w).on = true; } });
  UI.sel = {kind: 'section', id: s.id};
  commit(); UI.tool = 'select'; setView('sec:' + s.id);
  UI.active = wallRoof(r, wall) && !mv(wallRoof(r, wall).hk) ? 'rf:' + r.id + ':' + wall + ':hk' : null;
  if (wallRoof(r, wall)) UI.ssel = {kind: 'roof', wall};
  renderAll();
  toast(opt && opt.noRoof ? 'Schnitt ' + s.name + ' angelegt.' : 'Schnitt ' + s.name + ' angelegt. Kniestock links messen, Neigung eintippen. Ist dort keine Schräge: rechts „senkrecht bis Decke“.');
}
function selectItem(r, sel) {
  if (!r) return;
  UI.room = r.id; UI.sel = sel;
  if (sel.kind === 'wall') UI.active = 'w:' + r.id + ':' + sel.i;
  if (sel.kind === 'diag') UI.active = 'd:' + r.id + ':' + sel.id;
  if (sel.kind === 'opening') {
    const o = r.openings.find(x => x.id === sel.id);
    const order = o ? openingOrder(o) : ['w'];
    const first = order.find(k => !field('o:' + r.id + ':' + sel.id + ':' + k).get());
    UI.active = 'o:' + r.id + ':' + sel.id + ':' + (first || 'w');
  }
  if (sel.kind === 'section') UI.active = null;
  if (sel.kind === 'beam') { const bm = (r.beams || []).find(x => x.id === sel.id); UI.active = firstOpen('b:' + r.id + ':' + sel.id + ':', bm ? beamOrder(bm) : ['z', 'x', 'b']); }
  if (sel.kind === 'part') { const pt = (r.parts || []).find(x => x.id === sel.id); if (pt) UI.active = firstOpen('e:' + r.id + ':' + sel.id + ':', partOrder(pt)); }
  renderAll();
}

/* ---------- Confirmation dialog (instead of confirm) ---------- */
function ask(text, okLabel) {
  return new Promise(res => {
    const ov = document.createElement('div'); ov.className = 'ov on';
    ov.innerHTML = '<div class="dlg"><p style="margin:4px 0 14px">' + esc(text) + '</p><div class="btns"><button class="btn" data-a="0">Abbrechen</button><button class="btn pri" data-a="1">' + esc(okLabel || 'OK') + '</button></div></div>';
    ov.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b || e.target === ov) { ov.remove(); res(!!(b && b.dataset.a === '1')); } });
    document.body.appendChild(ov);
  });
}
function askText(title, val) {
  return new Promise(res => {
    const ov = document.createElement('div'); ov.className = 'ov on';
    ov.innerHTML = '<div class="dlg"><h2><span>' + esc(title) + '</span></h2><textarea id="askTxt" class="txt" style="height:90px;padding:8px">' + esc(val || '') + '</textarea><div class="btns"><button class="btn" data-a="0">Abbrechen</button><button class="btn pri" data-a="1">OK</button></div></div>';
    ov.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b || e.target === ov) { const v = $('#askTxt').value; ov.remove(); res(b && b.dataset.a === '1' ? v : null); } });
    document.body.appendChild(ov); setTimeout(() => { const t = $('#askTxt'); if (t) t.focus(); }, 50);   // the dialog may already be closed
  });
}
/* ---------- Storeys ---------- */
function setFloor(id) {
  if (!P.floors.some(f => f.id === id)) return;
  UI.floor = id; if (UI.overlay === id) UI.overlay = null;
  UI.room = null; UI.sel = null; UI.active = null; TOOLSTATE = null;
  P.ui = {floor: UI.floor, overlay: UI.overlay}; scheduleSave();
  validateSel(); UI.view = 'plan';
  fitPlan(); renderAll();
}
function renderFloorBtn() { const f = P.floors.find(x => x.id === UI.floor) || P.floors[0]; $('#pname').innerHTML = esc(f.name) + ' <span class="cnt">▾</span>'; $('#pname').title = P.name + ' · Geschoss wechseln'; }
function openFloors() {
  const fl = P.floors.slice().sort((a, b) => (b.elev || 0) - (a.elev || 0));
  let h = '<div class="list">' + fl.map(f => '<div class="it' + (f.id === UI.floor ? ' sel' : '') + '"><button class="btn' + (f.id === UI.floor ? ' pri' : '') + '" data-fl="go:' + f.id + '">' + (f.id === UI.floor ? 'aktiv' : 'öffnen') + '</button>' +
    '<input class="txt" data-fl="name:' + f.id + '" value="' + esc(f.name) + '" style="flex:1;min-width:0">' +
    '<input class="txt" data-fl="elev:' + f.id + '" value="' + fmt(f.elev || 0, 2) + '" inputmode="decimal" style="width:76px" title="Höhenlage Fußboden (m)">' +
    '<span class="cnt" style="width:64px;text-align:right;font-size:13px">' + P.rooms.filter(r => r.floor === f.id).length + ' Räume</span>' +
    (P.floors.length > 1 ? '<button class="btn dng sm" data-fl="del:' + f.id + '">✕</button>' : '') + '</div>').join('') + '</div>';
  h += '<div class="btns"><button class="btn" data-fl="add:up">+ Geschoss darüber</button><button class="btn" data-fl="add:down">+ Geschoss darunter</button></div>';
  const oth = P.floors.filter(f => f.id !== UI.floor);
  if (oth.length) h += '<div class="row" style="margin-top:12px;flex-wrap:wrap"><span class="k">Halbtransparent einblenden</span><div class="seg"><button data-fl="ov:" class="' + (!UI.overlay ? 'on' : '') + '">keins</button>' + oth.map(f => '<button data-fl="ov:' + f.id + '" class="' + (UI.overlay === f.id ? 'on' : '') + '">' + esc(f.name) + '</button>').join('') + '</div></div>';
  if (oth.length) h += '<label class="chk"><input type="checkbox" data-fl="snapGhost:x"' + (P.settings.snapGhost !== false ? ' checked' : '') + '> Fang auf das eingeblendete Geschoss (Ecken und Wände, wenn „Fang an“)</label>';
  h += '<div class="btns" style="margin-top:10px"><button class="btn" data-fl="move">Ganzes Geschoss verschieben</button></div>';
  h += '<div class="note">Die Zahl ist die Höhenlage des Fußbodens in Metern (für 3D und Rhino). Zum Ausrichten das andere Geschoss einblenden und dieses verschieben.</div>';
  $('#flBody').innerHTML = h; openOv('#ovFloors');
}
function onFloorsClick(e) {
  const b = e.target.closest('[data-fl]'); if (!b || b.tagName === 'INPUT') return;
  const [k, id] = b.dataset.fl.split(':');
  if (k === 'go') { closeOv(); setFloor(id); return; }
  if (k === 'add') {
    const cur = P.floors.find(f => f.id === UI.floor) || P.floors[0], up = id === 'up';
    const f = {id: uid(), name: 'Geschoss ' + (P.floors.length + 1), elev: Math.round(((cur.elev || 0) + (up ? 2.8 : -2.8)) * 100) / 100};
    P.floors.push(f); commit(); closeOv(); setFloor(f.id);
    UI.overlay = cur.id; P.ui = {floor: UI.floor, overlay: UI.overlay}; scheduleSave(); renderAll();
    toast('Geschoss „' + f.name + '“ angelegt, ' + cur.name + ' halbtransparent eingeblendet. Name und Höhe über den Geschoss-Knopf oben links.'); return;
  }
  if (k === 'del') {
    const f = P.floors.find(x => x.id === id), nR = P.rooms.filter(r => r.floor === id).length;
    ask('Geschoss „' + f.name + '“' + (nR ? ' mit ' + nR + ' Räumen' : '') + ' löschen?', 'Löschen').then(ok => {
      if (!ok) return;
      P.floors = P.floors.filter(x => x.id !== id); P.rooms = P.rooms.filter(r => r.floor !== id); P.notes = P.notes.filter(nt => nt.floor !== id);
      if (UI.floor === id) UI.floor = P.floors[0].id;
      commit(); setFloor(UI.floor); openFloors();
    });
    return;
  }
  if (k === 'ov') { UI.overlay = id || null; P.ui = {floor: UI.floor, overlay: UI.overlay}; scheduleSave(); openFloors(); draw(); return; }
  if (k === 'move') { closeOv(); setView('plan'); setTool('movefloor'); return; }
}
function onFloorsChange(e) {
  const t = e.target; if (!t.dataset.fl) return;
  const [k, id] = t.dataset.fl.split(':');
  if (k === 'snapGhost') { P.settings.snapGhost = t.checked; scheduleSave(); return; }
  const f = P.floors.find(x => x.id === id); if (!f) return;
  if (k === 'name') { f.name = t.value.trim() || f.name; commit(); renderAll(); }
  if (k === 'elev') { const v = parseNum(t.value); if (v != null && !isNaN(v) && Math.abs(v) < 200) { f.elev = v; commit(); renderAll(); } else toast('Höhe in Metern, z. B. 2,80'); }
}
function openOv(id) { document.querySelectorAll('.ov.on').forEach(o => o.classList.remove('on')); $(id).classList.add('on'); }
function closeOv() { document.querySelectorAll('.ov').forEach(o => o.classList.remove('on')); }
function openLog() { openOv('#ovLog'); const el = $('#logTxt'); el.value = Laser.lines.join('\n'); el.scrollTop = el.scrollHeight; }
