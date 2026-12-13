/* MessApp – Seitenleiste: Karten für Raum, Wand, Öffnung, Schnitt und ihre Aktionen
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* ---------- Seitenleiste ---------- */
function fld(path, opt = {}) {
  const f = field(path); if (!f) return '';
  const m = f.get(), ang = f.kind === 'ang';
  let val, cls = '';
  if (m) val = ang ? fmtA(m.v) + '°' : fmtM(m.v);
  else if (opt.calc != null) { val = fmtM(opt.calc); cls = 'calc'; }
  else if (opt.est != null || (f.est && f.est() != null)) { const e = opt.est != null ? opt.est : f.est(); val = '≈' + (ang ? fmtA(e) + '°' : fmt(e, 2)); cls = 'est'; }
  else { val = '–'; cls = 'est'; }
  const lbl = opt.label || f.short;
  if (UI.editing === path) {
    const cur = m ? (ang ? fmt(m.v, 1) : fmt(m.v, P.settings.decimals)) : '';
    return '<div class="fld act" data-path="' + path + '"><span class="k">' + lbl + '</span><input id="edIn" inputmode="decimal" autocomplete="off" value="' + cur + '" placeholder="' + (ang ? 'Grad' : 'Meter') + '"><button class="ed" data-ok="' + path + '">✓</button></div>';
  }
  const src = m ? (m.src === 'laser' ? '📏' : m.src === 'lock' ? '' : '✎') : '';
  const estV = opt.calc != null ? opt.calc : opt.est != null ? opt.est : (f.est && f.est());
  const lock = f.kind === 'len' && opt.lock !== false ? '<button class="lk' + (m ? ' on' : '') + '" data-lock="' + path + '"' + (!m && estV != null ? ' data-est="' + estV + '"' : '') + ' title="' + (m ? 'Maß freigeben' : 'Aktuellen Wert sperren') + '">' + (m ? LOCK : UNLOCK) + '</button>' : '';
  return '<div class="fld' + (UI.active === path ? ' act' : '') + '" data-path="' + path + '" data-kind="' + f.kind + '"><span class="k">' + lbl + '</span><span class="src">' + src + '</span><span class="v ' + cls + '">' + val + '</span>' + lock + '<button class="ed" data-edit="' + path + '">✎</button></div>';
}
const LOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const UNLOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>';
function statusHtml(r) {
  const st = roomStatus(r);
  const cls = {ok: 'ok', warn: 'warn', err: 'err'}[st.level] || 'info';
  return st.lines.map(l => '<div class="st ' + cls + '">' + esc(l) + '</div>').join('');
}
function renderPanel() {
  const el = $('#panel');
  el.classList.toggle('hide', !UI.panelOpen);
  if (!UI.panelOpen) return;
  const keepScroll = el.scrollTop;
  let h = '';
  if (pvOpen()) h = pvPanelHtml();   // [Fotos]
  else if (UI.view === '3d') h = panel3DSel() + panel3D();   // gewähltes Bauteil (edit_3d.js)
  else if (UI.view.startsWith('sec:')) { const f = findSection(UI.view.slice(4)), ph = typeof photoSel === 'function' ? photoSel() : null; h = ph ? photoCard(ph) : f ? secPanel(f.r, f.s) : ''; }   // [Fotos] gewähltes Foto im Schnitt
  else {
    const r = roomById(UI.room), nt = UI.note && P.notes.find(x => x.id === UI.note);
    const ph = photoSel();   // [Fotos]
    if (ph) h = photoCard(ph) + (r ? roomHeader(r, true) : '');
    else if (UI.msel.length) h = mselCard() + (r ? roomHeader(r, true) : '');
    else if (nt) h = noteCard(nt) + (r ? roomHeader(r, true) : '');
    else if (!r) h = '<div class="card"><h3>Noch kein Raum</h3><div class="note">Links das Werkzeug <b>Skizze</b> wählen und den Raum grob zeichnen. Alternativ <b>Ecken</b> antippen oder ein <b>Rechteck</b> aufziehen.</div>' +
      '<div class="note">Laser: oben „Laser verbinden“ tippen. Messwerte ohne Ziel landen in der Ablage unten.</div></div>';
    else if (UI.sel && detailCard(r)) h = detailCard(r) + roomHeader(r, true);
    else h = roomCard(r);
  }
  const key = UI.view + '|' + (UI.sel ? UI.sel.kind + (UI.sel.id || UI.sel.i) : '') + '|' + ownKey(UI.ssel) + '|' + UI.room + '|' + (UI.note || '') + '|' + (PV.id || UI.photo || '') + '|' + UI.msel.length;   // [Fotos]
  el.innerHTML = h;
  el.scrollTop = key === UI.panelKey ? keepScroll : 0;
  UI.panelKey = key;
  const inp = $('#edIn');
  if (inp) { inp.focus(); inp.select(); }
}
function noteCard(nt) {
  let h = '<div class="card"><h3>' + (nt.type === 'text' ? 'Text-Notiz' : 'Notiz (Stift)') + '<span class="act"><button class="btn sm" data-act="noteClose">✕</button></span></h3>';
  if (nt.type === 'text') h += '<textarea class="txt" data-in="noteText" style="width:100%;height:80px;padding:8px">' + esc(nt.text || '') + '</textarea>' +
    '<div class="row"><label>Schriftgröße</label><div class="seg">' + [12, 15, 20, 28].map(z => '<button data-act="noteSize:' + z + '" class="' + ((nt.size || 15) === z ? 'on' : '') + '">' + z + '</button>').join('') + '</div></div>';
  h += '<div class="note">Gewählte Notiz mit „Auswahl“ ziehen zum Verschieben. Mehrere auf einmal: Werkzeug „Notiz“ → „Wählen“ und ein Rechteck aufziehen.</div>';
  h += '<div class="btns"><button class="btn dng" data-act="noteDel">Notiz löschen</button></div></div>';
  return h;
}
function roomHeader(r, compact) {
  const sol = solveRoom(r), n = r.walls.length;
  let h = '<div class="card">';
  h += '<h3 class="rhead"><span>' + (compact ? esc(r.name || 'Raum') + (r.nr ? ' · ' + esc(r.nr) : '') : 'Raum') + '</span><span class="act"><button class="btn sm" data-act="roomList">Räume (' + P.rooms.filter(x => x.floor === UI.floor).length + ') ' + (UI.roomList ? '▴' : '▾') + '</button></span></h3>';
  if (UI.roomList) h += roomListHtml(r);
  if (!compact) h += '<div class="row"><input class="txt" data-in="name" value="' + esc(r.name) + '" placeholder="Raumname"><input class="txt" data-in="nr" value="' + esc(r.nr) + '" placeholder="Nr." style="width:80px"></div>';
  h += '<div class="facts">' + fmt(sol.area, 2) + ' m² · Umfang ' + fmt(sol.perim, 2) + ' m · ' + sol.measured + '/' + n + ' Wände gemessen</div>';
  if (!compact) { h += statusHtml(r); h += outsideHtml(r); if (!r.outside) h += fld('h:' + r.id, {label: r.walls.some(w => w.roof && w.roof.on) ? 'Decke / Kehlbalken' : 'Lichte Raumhöhe'}); h += floorDzHtml(r); h += areaHtml(r); }
  return h + '</div>';
}
// Fußboden gegenüber dem Geschoss: gleich, höher oder tiefer (Splitlevel, Stufen)
function floorDzHtml(r) {
  const st = mv(r.fz) == null ? 'eq' : r.fzDn ? 'dn' : 'up', fl = floorOf(r).name || 'Geschoss';
  let h = '<div class="row"><label>Fußboden</label><div class="seg"><button data-act="rfz:' + r.id + ':eq" class="' + (st === 'eq' ? 'on' : '') + '">wie ' + esc(fl) + '</button><button data-act="rfz:' + r.id + ':up" class="' + (st === 'up' ? 'on' : '') + '">höher</button><button data-act="rfz:' + r.id + ':dn" class="' + (st === 'dn' ? 'on' : '') + '">tiefer</button></div></div>';
  if (st !== 'eq' || UI.fzOpen === r.id) h += fld('fz:' + r.id, {label: 'Höhenunterschied zu ' + esc(fl)}) + '<div class="note">Alle Höhen dieses Raums gelten ab seinem eigenen Fußboden. Der Versatz wirkt in 3D, im Rhino-Export und im PDF.</div>';
  return h;
}
// Flächen unter Schrägen (WoFlV) und Volumen
function areaHtml(r) {
  const rf = roomRoof(r), e = rf.est ? '≈' : '', f2 = v => e + fmt(v, 2);
  let h = '<div class="areas">';
  if (rf.ded && rf.ded.area > 1e-4) {   // Einbauten: Grundfläche abzüglich Wände, Stützen, Bodenöffnungen
    h += '<div class="arow"><span class="k">Grundfläche (Umriss)</span><span>' + fmt(rf.gross, 2) + ' m²</span></div>' +
      '<div class="arow"><span class="k">abzüglich Einbauten</span><span>−' + fmt(rf.ded.area, 2) + ' m²</span></div>' +
      '<div class="arow sum"><span class="k">Netto-Grundfläche</span><span>' + fmt(rf.area, 2) + ' m²</span></div>';
  }
  if (rf.outside) {
    h += '<div class="arow sum"><span class="k">Wohnfläche nach WoFlV (zu ' + ((r.outF || 0.25) === 0.5 ? 'einer Hälfte' : 'einem Viertel') + ')</span><span>' + fmt(rf.woflv, 2) + ' m²</span></div>';
    return h + '</div>';
  }
  if (rf.sloped || (rf.ded && rf.ded.area > 1e-4)) {
    h += '<div class="arow"><span class="k"><i class="hl h2"></i>lichte Höhe ab 2,0 m</span><span>' + f2(rf.a2) + ' m²</span></div>' +
      '<div class="arow"><span class="k"><i class="hl h1"></i>1,0 bis 2,0 m (zur Hälfte)</span><span>' + f2(rf.a1 - rf.a2) + ' m²</span></div>' +
      '<div class="arow"><span class="k"><i class="hl h0"></i>unter 1,0 m (zählt nicht)</span><span>' + f2(rf.area - rf.a1) + ' m²</span></div>' +
      '<div class="arow sum"><span class="k">Wohnfläche nach WoFlV</span><span>' + f2(rf.woflv) + ' m²</span></div>';
  }
  h += '<div class="arow"><span class="k">Raumvolumen' + (rf.zones.length ? ' (mit Gauben)' : '') + (rf.strips.length ? ', Pfetten abgezogen' : '') + '</span><span>' + e + fmt(rf.vol, 2) + ' m³</span></div>';
  if (rf.est) h += '<div class="note">≈: Neigung, Kniestock oder Höhe noch nicht gemessen.</div>';
  return h + '</div>';
}
function roomListHtml(cur) {
  return '<div class="list rl">' + P.rooms.filter(x => x.floor === UI.floor).map(x => '<div class="it' + (x.id === cur.id ? ' sel' : '') + '"><button class="eye' + (x.hidden ? ' off' : '') + '" data-act="hide:' + x.id + '" title="Ein-/ausblenden">' + (x.hidden ? EYE_OFF : EYE) + '</button><span class="k" data-room="' + x.id + '">' + esc(x.name) + '</span><span class="m" data-room="' + x.id + '">' + fmt(solveRoom(x).area, 2) + ' m²</span></div>').join('') +
    '<div class="btns"><button class="btn" data-tool="sketch">+ Raum skizzieren</button><button class="btn" data-tool="rect">+ Rechteck</button></div></div>';
}
const EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/></svg>';
function foldHead(key, title, count, extra) {
  const open = !!UI.unfold[key];
  return '<h3 class="fold" data-act="fold:' + key + '"><span>' + (open ? '▾ ' : '▸ ') + title + (count != null ? ' <span class="cnt">' + count + '</span>' : '') + '</span>' + (extra ? '<span class="act">' + extra + '</span>' : '') + '</h3>';
}
function roomCard(r) {
  const sol = solveRoom(r), n = r.walls.length;
  let h = roomHeader(r, false);
  // Wände
  h += '<div class="card">' + foldHead('walls', 'Wände', sol.measured + '/' + n);
  if (UI.unfold.walls) for (let i = 0; i < n; i++) h += fld('w:' + r.id + ':' + i, {label: 'Wand <b>' + wallName(r, i) + '</b>', calc: sol.wallState[i] === 'calc' ? sol.lens[i] : null, est: sol.wallState[i] === 'est' ? sol.lens[i] : null});
  h += '</div>';
  // Öffnungen
  h += '<div class="card">' + foldHead('open', 'Öffnungen', r.openings.length);
  if (UI.unfold.open) {
    h += r.openings.length ? '<div class="list">' + r.openings.map(o => {
      const sp = openingSpan(r, o);
      return '<div class="it" data-pick="opening:' + o.id + '"><span class="k">' + openingName(r, o) + ' · Wand ' + wallName(r, o.wall) + '</span><span>' + (mv(o.w) != null ? fmtM(mv(o.w)) : '≈' + fmt(sp.w, 2)) + (sp.locked ? ' 🔒' : '') + '</span></div>';
    }).join('') + '</div>' : '<div class="note">Noch keine.</div>';
    h += '<div class="btns"><button class="btn sm" data-tool="door">+ Tür</button><button class="btn sm" data-tool="window">+ Fenster</button><button class="btn sm" data-tool="dormer">+ Gaube</button></div>';
  }
  h += '</div>';
  // Schnitte
  h += '<div class="card">' + foldHead('sec', 'Schnitte', r.sections.length, '<button class="btn sm" data-tool="section">+ Schnitt</button>');
  if (UI.unfold.sec) h += r.sections.length ? '<div class="list">' + r.sections.map(s => {
    const pr = sectionProfile(r, s);
    return '<div class="it" data-pick="section:' + s.id + '"><span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + SEC_COLORS[sectionIndex(s) % SEC_COLORS.length] + '"></span><span class="k">' + esc(s.name) + ' · ab Wand ' + wallName(r, s.wall) + '</span><span>' + (pr ? 'max. ' + fmt(pr.maxZ, 2) + ' m' : '') + '</span><button class="btn sm" data-view="sec:' + s.id + '">öffnen</button></div>';
  }).join('') + '</div>' : '<div class="note">Für Dachschrägen einen Schnitt quer durch den Raum ziehen.</div>';
  h += '</div>';
  // Pfetten / Balken
  h += '<div class="card">' + foldHead('beam', 'Pfetten / Balken', (r.beams || []).length, '<button class="btn sm" data-tool="beam">+ Balken</button>');
  if (UI.unfold.beam) h += (r.beams || []).length ? '<div class="list">' + r.beams.map(bm => { const bv = isCross(bm) ? kehlVals(bm) : beamVals(bm); return '<div class="it pick" data-pick="beam:' + bm.id + '"><span class="k">' + esc(beamName(r, bm)) + ' · ' + (isCross(bm) ? 'quer zu ' : 'Wand ') + wallName(r, bm.wall) + '</span><span>UK ' + (bv.est.z ? '≈' : '') + fmt(bv.z, 2) + '</span></div>'; }).join('') + '</div>' : '<div class="note">Werkzeug „Balken“ wählen: unten Pfette (parallel zur Wand) oder Kehlbalken (quer durch den Raum), dann in den Raum tippen. Geht auch im Schnitt.</div>';
  h += '</div>';
  // Einbauten (Wände, Stützen, Schrägen, Bodenöffnungen)
  h += partListHtml(r);
  // Diagonalen
  h += '<div class="card">' + foldHead('diag', 'Diagonalen', r.diags.length, '<button class="btn sm" data-tool="diag">+ Diagonale</button>');
  if (UI.unfold.diag) h += r.diags.length ? r.diags.map(d => fld('d:' + r.id + ':' + d.id, {label: 'Diagonale <b>' + letter(d.a) + '–' + letter(d.b) + '</b>', est: dist(sol.pts[d.a], sol.pts[d.b])})).join('') : '<div class="note">Zur Kontrolle, wenn der Raum nicht schließt oder Wände schief sind.</div>';
  h += '</div>';
  // Drehen
  h += '<div class="card"><h3>Raum drehen</h3><div class="btns" style="margin-top:0"><button class="btn" data-act="rotRoom:-90">↻ 90°</button><button class="btn" data-act="rotRoom:90">↺ 90°</button><input class="txt" style="width:90px" inputmode="decimal" data-in="rotDeg" placeholder="Grad"></div>' +
    '<div class="note">' + (r.dock ? 'Angedockt: der Raum dreht sich mit seinem Nachbarraum.' : 'Oder Raum antippen und den Drehgriff (⟳) ziehen. Positiv = gegen den Uhrzeigersinn.') + '</div></div>';
  h += '<div class="btns"><button class="btn dng" data-act="delRoom">Raum löschen</button></div>';
  return h;
}
const openingName = (r, o) => TYPES[o.type] + ' ' + (r.openings.filter(x => x.type === o.type).indexOf(o) + 1);
// DIN-Richtung einer Tür: von der Seite gesehen, zu der sie aufgeht; Band links = DIN links
function doorDin(r, o) {
  const sp = openingSpan(r, o), g = sp.g, f = o.swing === 'out' ? mul(g.n, -1) : g.n, left = [-f[1], f[0]];
  const hs = (o.hinge || 'a') === 'a' ? sp.s0 : sp.s1, mid = (sp.s0 + sp.s1) / 2;
  return dot(mul(g.d, hs - mid), left) > 0 ? 'L' : 'R';
}
function detailCard(r) {
  const s = UI.sel; if (!s) return '';
  const sol = solveRoom(r), n = r.walls.length;
  if (s.kind === 'wall') {
    const i = s.i;
    return '<div class="card sel"><h3>Wand ' + wallName(r, i) + '<button class="btn" data-act="desel">✕</button></h3>' +
      fld('w:' + r.id + ':' + i, {label: 'Länge (innen)', calc: sol.wallState[i] === 'calc' ? sol.lens[i] : null, est: sol.wallState[i] === 'est' ? sol.lens[i] : null}) +
      '<div class="row"><label>Wandstärke (m)</label><input class="txt" style="width:110px" inputmode="decimal" data-in="wallT" data-i="' + i + '" value="' + (r.walls[i].t != null ? fmt(r.walls[i].t, 3) : '') + '" placeholder="' + fmt(P.settings.wallT, 3) + '"></div>' +
      '<div class="btns"><button class="btn" data-act="addOp:door:' + i + '">+ Tür</button><button class="btn" data-act="addOp:window:' + i + '">+ Fenster</button><button class="btn" data-act="addOp:dormer:' + i + '">+ Gaube</button>' + (wallRoof(r, i) ? '<button class="btn" data-act="addOp:roofwin:' + i + '">+ Dachfenster</button>' : '') + '<button class="btn" data-act="split:' + i + '">Wand teilen</button></div></div>' +
      roofCard(r, i, false) + dockCard(r, i) + (typeof photoWallHtml === 'function' ? photoWallHtml(r, i) : '');   // [Fotos] Fotos dieser Wand
  }
  if (s.kind === 'corner') {
    const i = s.i, c = r.corners[i], tg = cornerTargets(r)[i];
    const auto = 180 - tg.t / DEG;
    return '<div class="card sel"><h3>Ecke ' + letter(i) + '<button class="btn" data-act="desel">✕</button></h3>' +
      '<div class="kv"><span>Innenwinkel jetzt</span><span>' + fmt(sol.angles[i], 1) + '°</span></div>' +
      '<div class="row" style="margin-top:8px"><div class="seg"><button data-act="cmode:auto" class="' + (c.mode === 'auto' ? 'on' : '') + '">Aus Skizze' + (tg.hard && !tg.user ? ' (' + fmt(auto, 0) + '°)' : '') + '</button><button data-act="cmode:fix" class="' + (c.mode === 'fix' ? 'on' : '') + '">Eingeben</button><button data-act="cmode:free" class="' + (c.mode === 'free' ? 'on' : '') + '">Frei</button></div></div>' +
      (c.mode === 'fix' ? fld('c:' + r.id + ':' + i, {label: 'Innenwinkel'}) : '') +
      '<div class="note">„Frei“: Der Winkel ergibt sich aus einer gemessenen Diagonale. Für schiefe Wände.</div>' +
      '<div class="btns"><button class="btn" data-act="diagFrom:' + i + '">Diagonale ab ' + letter(i) + '</button>' + (n > 3 ? '<button class="btn dng" data-act="delCorner:' + i + '">Ecke löschen</button>' : '') + '</div></div>';
  }
  if (s.kind === 'opening') { const o = r.openings.find(x => x.id === s.id); return o ? openingCard(r, o, false) : ''; }
  if (s.kind === 'beam') { const bm = (r.beams || []).find(x => x.id === s.id); return bm ? beamCard(r, bm, false) : ''; }
  if (s.kind === 'part') { const pt = (r.parts || []).find(x => x.id === s.id); return pt ? partCard(r, pt, false) : ''; }
  if (s.kind === 'diag') {
    const d = r.diags.find(x => x.id === s.id); if (!d) return '';
    return '<div class="card sel"><h3>Diagonale ' + letter(d.a) + '–' + letter(d.b) + '<button class="btn" data-act="desel">✕</button></h3>' +
      fld('d:' + r.id + ':' + d.id, {label: 'Länge', est: dist(sol.pts[d.a], sol.pts[d.b])}) +
      '<div class="btns"><button class="btn dng" data-act="delDiag:' + d.id + '">Löschen</button></div></div>';
  }
  if (s.kind === 'section') {
    const sec = r.sections.find(x => x.id === s.id); if (!sec) return '';
    return sectionCard(r, sec, false);
  }
  return '';
}
// Karte einer Öffnung (Tür, Fenster, Gaube); sec: im Schnitt gewählt
function openingCard(r, o, sec) {
  const sp = openingSpan(r, o), p = 'o:' + r.id + ':' + o.id + ':', n = r.walls.length, X = '<button class="btn" data-act="' + (sec ? 'sdesel' : 'desel') + '">✕</button>';
  const ref = o.pos.ref || o.prefRef || nearRef(r, o);
  if (o.link) {
    const par = roomById(r.dock && r.dock.to);
    return '<div class="card sel"><h3>' + openingName(r, o) + ' (gemeinsam) · Wand ' + wallName(r, o.wall) + '' + X + '</h3>' +
      '<div class="note">Dieselbe Tür wie in ' + esc(par ? par.name : 'Nachbarraum') + '. Breite und Höhe gelten für beide Räume.</div>' +
      fld(p + 'w', {label: 'Breite'}) +
      '<div class="row"><span class="k">Abstand messen ab</span><div class="seg"><button data-act="oref:a" class="' + (ref === 'a' ? 'on' : '') + '">Ecke ' + letter(o.wall) + '</button><button data-act="oref:b" class="' + (ref === 'b' ? 'on' : '') + '">Ecke ' + letter((o.wall + 1) % n) + '</button></div></div>' +
      fld(p + 'd', {label: 'Abstand Ecke ' + letter(ref === 'a' ? o.wall : (o.wall + 1) % n) + ' (in diesem Raum)', est: ref === 'a' ? sp.s0 : sp.g.L - sp.s1}) +
      '<div class="note">' + (sp.locked ? 'Eingemessen: die Tür legt die Lage des Raums fest.' : 'Abstand in diesem Raum messen, dann rastet der Raum über die Tür ein.') + '</div>' +
      '<div class="btns"><button class="btn dng" data-act="delOp:' + o.id + '">Verbindung lösen</button></div></div>';
  }
  let h = '<div class="card sel"><h3>' + openingName(r, o) + ' · Wand ' + wallName(r, o.wall) + '' + X + '</h3>' +
    '<div class="row"><div class="seg wrap">' + Object.keys(TYPES).map(t => '<button data-act="otype:' + t + '" class="' + (o.type === t ? 'on' : '') + '">' + TYPES[t] + '</button>').join('') + '</div></div>' +
    fld(p + 'w', {label: 'Breite'}) +
    '<div class="row"><span class="k">Abstand messen ab</span><div class="seg"><button data-act="oref:a" class="' + (ref === 'a' ? 'on' : '') + '">Ecke ' + letter(o.wall) + '</button><button data-act="oref:b" class="' + (ref === 'b' ? 'on' : '') + '">Ecke ' + letter((o.wall + 1) % n) + '</button></div></div>' +
    fld(p + 'd', {label: 'Abstand Ecke ' + letter(ref === 'a' ? o.wall : (o.wall + 1) % n), est: ref === 'a' ? sp.s0 : sp.g.L - sp.s1});
  if (o.type === 'door') {
    const din = doorDin(r, o);
    h += '<div class="row"><span class="k">Aufschlag</span><div class="seg"><button data-act="oswing:in" class="' + (o.swing !== 'out' ? 'on' : '') + '">nach innen</button><button data-act="oswing:out" class="' + (o.swing === 'out' ? 'on' : '') + '">nach außen</button></div></div>' +
      '<div class="row"><span class="k">Anschlag</span><div class="seg"><button data-act="odin:L" class="' + (din === 'L' ? 'on' : '') + '">DIN links</button><button data-act="odin:R" class="' + (din === 'R' ? 'on' : '') + '">DIN rechts</button></div></div>';
  }
  if (o.type === 'roofwin') {   // Dachflächenfenster (parts.js)
    const rg = roofWinGeom(r, o);
    h += fld(p + 'h', {label: 'Länge in der Schräge'}) + fld(p + 'sill', {label: 'Unterkante über Boden'});
    h += rg.roofKnown ? '<div class="note">Liegt in der Dachfläche von Wand ' + wallName(r, o.wall) + ': waagrecht ' + fmt(rg.d0, 2) + ' bis ' + fmt(rg.d1, 2) + ' m von der Wand, Oberkante ' + (mv(o.sill) == null || mv(o.h) == null ? '≈' : '') + fmt(rg.z1, 2) + ' m. Breite und Länge wie Rahmen-Außenmaß (z. B. 0,78 × 1,18).</div>'
      : '<div class="st warn">Wand ' + wallName(r, o.wall) + ' hat keine Schräge. Dachfenster gehören an eine Wand mit Schräge (Schräge der Wand einschalten).</div>';
  } else {
    if (o.type !== 'dormer') h += fld(p + 'h', {label: 'Höhe'});
    if (o.type === 'window') h += fld(p + 'sill', {label: 'Brüstung'});
  }
  if (o.type === 'dormer') {
    const dg = dormerGeom(r, o);
    h += fld(p + 'gh', {label: 'Höhe Gaubenwand'}) + fld(p + 'ga', {label: 'Gaubendach (0° = flach)' + ((o.kinks || []).length ? ', vorn' : '')});
    (o.kinks || []).forEach((k, j) => {
      h += '<div class="dormbox"><div class="dt" style="display:flex;justify-content:space-between;align-items:center"><span>Knick ' + (j + 1) + ' im Gaubendach</span><button class="btn sm dng" data-act="delDKink:' + o.id + ':' + k.id + '">✕</button></div>' +
        kinkByRow('kby:o:' + o.id + ':' + k.id, k) + fld(p + 'K' + k.id + '_' + kinkKey(k), {label: k.by === 'd' ? 'Abstand von der Wand' : 'Höhe des Knicks'}) + fld(p + 'K' + k.id + '_a', {label: 'Neigung danach'}) + kinkDirRow('kdir:o:' + o.id + ':' + k.id, k) + '</div>';
    });
    h += '<div class="btns"><button class="btn" data-act="addDKink:' + o.id + '">+ Knick (Gaubendach teilen)</button></div>' + thRow('Stärke Gaubendach (m)', 'dormT', 'data-id="' + o.id + '"', o.th, P.settings.roofT) +
      '<div class="kv" style="margin-top:6px"><span>Tiefe bis zur Schräge</span><span>≈' + fmt(dg.xg, 2) + ' m</span></div>' +
      '<div class="note">' + (dg.roofKnown ? 'Kniestock und Neigung kommen aus dem Schnitt an dieser Wand.' : 'Für die Tiefe braucht die Gaube einen Schnitt mit Schräge an dieser Wand.') + '</div>';
  }
  h += '<div class="note">' + (sp.locked ? 'Lage ist gesperrt 🔒. Zum Verschieben das Schloss beim Abstand antippen.' : 'Lage ist frei: in der Zeichnung verschieben, Abstand messen oder mit dem Schloss sperren.') + '</div>' +
    '<div class="btns"><button class="btn dng" data-act="delOp:' + o.id + '">Löschen</button></div></div>';
  return h;
}
// Andocken: Karte zur gewählten Wand
function dockCard(r, i) {
  const dk = r.dock;
  if (dk && dk.wall === i) {
    const par = roomById(dk.to), an = dockAnchor(r), n2 = par ? par.walls.length : 0;
    let h = '<div class="card dockc"><h3>Angedockt<span class="act"><button class="btn sm dng" data-act="undock">Lösen</button></span></h3>' +
      '<div class="note">An <b>' + esc(par ? par.name : '?') + '</b>, Wand ' + (par ? letter(dk.toWall) + '–' + letter((dk.toWall + 1) % n2) : '?') + '.</div>' +
      fld('k:' + r.id, {label: 'Wandstärke dazwischen', est: dockT(r)});
    if (an) h += '<div class="st ok">Lage über ' + openingName(r, an.oc) + ' festgelegt (in beiden Räumen eingemessen).</div>';
    else {
      h += '<div class="row"><label>Versatz entlang der Wand (m)</label><input class="txt" style="width:100px" inputmode="decimal" data-in="dockE" value="' + fmt(dk.e || 0, 3) + '"></div>';
      const doors = par ? par.openings.filter(o => o.type === 'door' && o.wall === dk.toWall && !r.openings.some(x => x.link === o.id)) : [];
      const linked = r.openings.find(o => o.id === dk.door);
      if (linked) h += '<div class="st info">Gemeinsame Tür verbunden. Jetzt hier den Abstand der Tür zur Ecke messen, dann sitzt der Raum fest.</div>';
      else if (doors.length) h += '<div class="note">Tür in der Nachbarwand als Anker verwenden:</div><div class="btns">' + doors.map(o => '<button class="btn" data-act="linkDoor:' + o.id + '">' + openingName(par, o) + ' verbinden</button>').join('') + '</div>';
      else h += '<div class="note">Raum entlang der Wand ziehen oder den Versatz eintippen. Mit einer Tür in der Nachbarwand lässt sich die Lage über die Tür festlegen.</div>';
    }
    return h + '</div>';
  }
  const ch = P.rooms.filter(c => c.dock && c.dock.to === r.id && c.dock.toWall === i);
  if (ch.length) return '<div class="card"><h3>Angedockt</h3><div class="note">An dieser Wand hängt ' + ch.map(c => '<b>' + esc(c.name) + '</b>').join(', ') + '. Wandstärke: ' + fmtM(dockT(ch[0])) + ' m.</div><div class="btns">' + ch.map(c => '<button class="btn" data-room="' + c.id + '">' + esc(c.name) + ' wählen</button>').join('') + '</div></div>';
  const others = planRooms().filter(x => x !== r && !dockChainHas(x, r.id));
  if (!others.length) return '';
  return '<div class="btns" style="margin-bottom:10px"><button class="btn" data-act="dockStart:' + i + '">An Nachbarraum andocken …</button></div>';
}
// liegt Raum id in der Andock-Kette von x (dann darf x nicht Elternteil werden: kein Kreis)
function dockChainHas(x, id) { let c = x, k = 0; while (c && c.dock && k++ < 50) { if (c.dock.to === id) return true; c = roomById(c.dock.to); } return false; }
function createDock(r, i, par, j) {
  if (par.floor !== r.floor) { toast('Andocken geht nur im selben Geschoss'); return; }
  if (dockChainHas(par, r.id)) { toast(par.name + ' hängt schon an ' + r.name + ' – andersherum andocken'); return; }
  const ps = solveRoom(par), n = ps.pts.length, ap = ps.pts[j], dp = norm(sub(ps.pts[(j + 1) % n], ap));
  const loc = solveRoom(r), m = loc.pts.length, bc = loc.pts[(i + 1) % m];
  rebaseSketch(r);
  const t0 = par.walls[j].t != null ? par.walls[j].t : r.walls[i].t;
  r.dock = {to: par.id, wall: i, toWall: j, t: null, e: Math.round(dot(sub(bc, ap), dp) * 1000) / 1000, door: null};
  if (t0 != null) r.walls[i].t = t0;
  solveCache.delete(r.id);
  UI.tool = 'select'; TOOLSTATE = null; $('#hint').classList.remove('on');
  UI.room = r.id; UI.sel = {kind: 'wall', i}; UI.active = 'k:' + r.id;
  commit(); renderAll();
  toast(r.name + ' an ' + par.name + ' angedockt. Wandstärke eintragen, dann Raum entlang der Wand ziehen oder Tür verbinden.');
}
// gemeinsame Türen eines angedockten Raums werden beim Lösen zu eigenen Türen (Maße, Lage und Anschlag bleiben)
function unlinkDoors(c) {
  const par = c.dock && roomById(c.dock.to);
  c.openings.forEach(o => {
    if (!o.link) return;
    const lk = par && par.openings.find(x => x.id === o.link), sp = openingSpan(c, o);
    if (lk) {
      ['w', 'h', 'sill'].forEach(k => { o[k] = lk[k] ? Object.assign({}, lk[k]) : null; });
      o.swing = lk.swing === 'out' ? 'in' : 'out'; o.hinge = 'a';
      if (doorDin(c, o) !== doorDin(par, lk)) o.hinge = 'b';
    }
    if (!(o.pos.ref && mv(o.pos.d) != null)) o.pos = {t: clamp((sp.s0 + sp.w / 2) / sp.g.L, 0, 1)};
    delete o.link;
  });
  if (c.dock) c.dock.door = null;
}
function undock(r) {
  if (!r.dock) return;
  rebaseSketch(r);
  unlinkDoors(r);
  r.walls[r.dock.wall].t = dockT(r);
  r.dock = null; solveCache.delete(r.id); commit(); renderAll(); toast('Andocken gelöst');
}
// Gemeinsame Türen angedockter Räume (ab 0.8): eine Tür in der Andockwand erscheint automatisch in beiden Räumen.
// Tür des Nachbarn (Elternraum) → hier als verbundene Tür (o.link); eigene Tür in der Andockwand → wandert in den
// Nachbarraum, hier bleibt die Verbindung (ein hier gemessener Abstand zur Ecke legt dann die Lage des Raums fest).
function syncDockDoors() {
  P.rooms.forEach(c => {
    const dk = c.dock, par = dk && roomById(dk.to);
    if (!par || !(dk.wall < c.walls.length) || !(dk.toWall < par.walls.length)) return;
    const gc = wallGeom(c, dk.wall), gp = wallGeom(par, dk.toWall), on = (g, p) => { const s = dot(sub(p, g.a), g.d); return s > -0.05 && s < g.L + 0.05 ? s : null; };
    par.openings.forEach(po => {
      if (po.type !== 'door' || po.wall !== dk.toWall || c.openings.some(o => o.link === po.id) || (dk.noLink || []).includes(po.id)) return;
      const sp = openingSpan(par, po), s = on(gc, sp.g.at((sp.s0 + sp.s1) / 2)); if (s == null) return;
      const same = c.openings.find(o => o.type === 'door' && !o.link && o.wall === dk.wall && (() => { const q = openingSpan(c, o); return Math.abs(dot(sub(q.g.at((q.s0 + q.s1) / 2), gc.a), gc.d) - s) < Math.max(0.3, sp.w / 2); })());
      if (same) { same.link = po.id; same.w = null; same.h = null; same.sill = null; delete same.swing; delete same.hinge; if (!dk.door) dk.door = same.id; return; }   // eigene Tür an derselben Stelle = dieselbe Tür
      const o = {id: uid(), type: 'door', wall: dk.wall, link: po.id, w: null, h: null, sill: null, pos: {t: clamp(s / gc.L, 0, 1)}};
      c.openings.push(o); if (!dk.door) dk.door = o.id;
    });
    c.openings.forEach(o => {
      if (o.type !== 'door' || o.link || o.wall !== dk.wall) return;
      const sp = openingSpan(c, o), s = on(gp, sp.g.at((sp.s0 + sp.s1) / 2)); if (s == null) return;
      const po = {id: uid(), type: 'door', wall: dk.toWall, w: o.w, h: o.h, sill: o.sill, pos: {t: clamp(s / gp.L, 0, 1)}, swing: o.swing === 'out' ? 'in' : 'out', hinge: (o.hinge || 'a') === 'a' ? 'b' : 'a'};
      par.openings.push(po);
      o.link = po.id; o.w = null; o.h = null; o.sill = null; delete o.swing; delete o.hinge;
      if (!dk.door) dk.door = o.id;
    });
  });
}
function linkDoor(r, poId) {
  const par = roomById(r.dock.to), po = par && par.openings.find(o => o.id === poId); if (!po) return;
  const o = {id: uid(), type: 'door', wall: r.dock.wall, link: po.id, w: null, h: null, sill: null, pos: {t: 0.5}};
  r.openings.push(o); r.dock.door = o.id;
  UI.sel = {kind: 'opening', id: o.id}; UI.active = 'o:' + r.id + ':' + o.id + ':d';
  commit(); renderAll();
  toast('Tür verbunden. Jetzt in diesem Raum den Abstand der Tür zur Ecke messen.');
}
// Dach an Wand w (Schräge oder senkrechte Wand, Kniestock, Neigung, Knicke); sec: im Schnitt gewählt
function roofCard(r, w, sec) {
  const rf = r.walls[w].roof, on = !!(rf && rf.on), p = 'rf:' + r.id + ':' + w + ':', kinks = (rf && rf.kinks) || [];
  let h = '<div class="card' + (sec ? ' sel' : '') + '"><h3>Dach an Wand ' + wallName(r, w) + (sec ? '<button class="btn" data-act="sdesel">✕</button>' : '') + '</h3>';
  h += '<div class="row"><div class="seg"><button data-act="ron:' + w + ':1" class="' + (on ? 'on' : '') + '">Schräge</button><button data-act="ron:' + w + ':0" class="' + (!on ? 'on' : '') + '">senkrecht bis Decke</button></div></div>';
  if (on) {
    h += fld(p + 'hk', {label: 'Kniestock'}) + fld(p + 'a', {label: 'Neigung' + (kinks.length ? ' unten' : '')});
    kinks.forEach((k, j) => {
      h += '<div class="dormbox"><div class="dt" style="display:flex;justify-content:space-between;align-items:center"><span>Knick ' + (j + 1) + '</span><button class="btn sm dng" data-act="delKink:' + w + ':' + k.id + '">✕</button></div>' +
        kinkByRow('kby:rf:' + w + ':' + k.id, k) + fld(p + 'K' + k.id + '_' + kinkKey(k), {label: k.by === 'd' ? 'Abstand von der Wand' : 'Höhe des Knicks'}) + fld(p + 'K' + k.id + '_a', {label: 'Neigung danach'}) + kinkDirRow('kdir:rf:' + w + ':' + k.id, k) + '</div>';
    });
    h += '<div class="btns"><button class="btn" data-act="addKink:' + w + '">+ Knick (Dach teilen)</button></div>';
    h += thRow('Dachstärke (m)', 'roofT', 'data-i="' + w + '"', rf.th, P.settings.roofT);
    const f = sec && findSection(UI.view.slice(4)), ln = f && sectionLine(r, f.s);
    if (ln) {
      const k = Math.abs(wallAlong(r, w, ln).k), rv = roofVals(r, w);
      if (k < 0.05) h += '<div class="st info">Dieser Schnitt läuft parallel zu Wand ' + wallName(r, w) + ': ihre Neigung ist hier nicht zu sehen.</div>';
      else if (k < 0.985 && rv) h += '<div class="st info">Der Schnitt trifft Wand ' + wallName(r, w) + ' schräg (um ' + fmt(Math.acos(k) / DEG, 0) + '° gedreht). Im Bild erscheint die Neigung deshalb flacher (≈' + fmt(Math.atan(Math.tan(rv.a * DEG) * k) / DEG, 0) + '°). Eingetragen wird der Wert senkrecht zur Wand.</div>';
    }
    h += '<div class="note">Kniestock an der Wand messen, Neigung quer zur Wand (Neigungsmesser an die Schräge). Ein Knick teilt die Schräge, z. B. Mansarde oder Gaubendach.</div>';
  } else h += '<div class="note">Die Wand geht senkrecht bis zur Decke.</div>';
  const ds = r.openings.filter(o => o.type === 'dormer' && o.wall === w);
  if (ds.length) h += '<div class="btns">' + ds.map(o => '<button class="btn sm" data-' + (sec ? 'ssel="dormer:' : 'pick="opening:') + o.id + '">' + openingName(r, o) + '</button>').join('') + '</div>';
  const bs = (r.beams || []).filter(bm => bm.wall === w);
  h += '<div class="btns">' + bs.map(bm => '<button class="btn sm" data-' + (sec ? 'ssel="beam:' : 'pick="beam:') + bm.id + '">' + esc(beamName(r, bm)) + '</button>').join('') + '<button class="btn sm" data-act="addBeamW:' + w + '">+ Pfette an dieser Wand</button></div>';
  return h + '</div>';
}
// Pfette / Balken: Art, Bezugswand, Unterkante, Abstand, Breite
function beamCard(r, bm, sec) {
  if (isCross(bm)) return kehlCard(r, bm, sec);   // Balken quer zur Wand (kehl.js)
  const p = 'b:' + r.id + ':' + bm.id + ':';
  let h = '<div class="card sel"><h3>' + esc(beamName(r, bm)) + '<button class="btn" data-act="' + (sec ? 'sdesel' : 'desel') + '">✕</button></h3>';
  h += '<div class="row"><div class="seg wrap">' + BEAM_KINDS.map(k => '<button data-act="bkind:' + bm.id + ':' + k + '" class="' + ((bm.kind || 'Pfette') === k ? 'on' : '') + '">' + k + '</button>').join('') + '</div></div>';
  h += beamDirRow(bm);
  h += '<div class="row"><label>Parallel zu Wand</label><select class="txt" style="width:120px" data-in="beamWall" data-id="' + bm.id + '">' + r.walls.map((w, i) => '<option value="' + i + '"' + (i === bm.wall ? ' selected' : '') + '>' + wallName(r, i) + '</option>').join('') + '</select></div>';
  h += fld(p + 'z', {label: 'Unterkante über Boden'}) + fld(p + 'x', {label: 'Abstand von Wand ' + wallName(r, bm.wall)}) + fld(p + 'b', {label: 'Breite (Unterseite)'});
  const rf = roomRoof(r), st = rf.strips.find(q => q.bm === bm);
  if (st) { const z = roofZ(rf, add(wallGeom(r, bm.wall).at(wallGeom(r, bm.wall).L / 2), mul(st.inw, st.d0 + 0.005)), rf.pieces0); if (isFinite(z) && z <= st.z + 1e-3) h += '<div class="st warn">Mit diesen Werten liegt die Unterkante über der Dachfläche: die Pfette ist nicht sichtbar.</div>'; }
  h += '<div class="note">Abstand waagrecht und senkrecht zur Wand bis zur nahen Kante. Die Pfette läuft parallel zur Wand durch den ganzen Raum; Flächen nach WoFlV zählen bis zur Dachfläche, vom Volumen wird sie abgezogen.</div>';
  h += '<div class="btns"><button class="btn dng" data-act="delBeam:' + bm.id + '">Löschen</button></div></div>';
  return h;
}
// Stärke (Dach, Gaubendach, Decke): leer = Standard aus den Einstellungen; im Schnitt als Band über der Decke
function thRow(lbl, key, attrs, v, def) {
  return '<div class="row"><label>' + lbl + '</label><input class="txt" style="width:110px" inputmode="decimal" data-in="' + key + '" ' + attrs + ' value="' + (v != null ? fmt(v, 3) : '') + '" placeholder="' + fmt(def, 2) + '"></div>';
}
// Decke / Kehlbalken (gilt für den ganzen Raum)
function topCard(r) {
  let h = '<div class="card sel"><h3>Decke / Kehlbalken<button class="btn" data-act="sdesel">✕</button></h3>' + fld('h:' + r.id, {label: 'Höhe über Boden'}) + thRow('Deckenstärke (m)', 'ceilT', '', r.ct, P.settings.ceilT);
  if (r.hE != null && mv(r.h) == null) h += '<div class="btns"><button class="btn" data-act="topClear">Geschätzte Decke entfernen</button></div>';
  return h + '<div class="note">Gilt für den ganzen Raum. Leer lassen, wenn die Schrägen bis zum First gehen.</div></div>';
}
// Seitenleiste in der Schnittansicht: gewähltes Bauteil, sonst Übersicht des Schnitts
// Mehrfachauswahl (Rahmen) im Grundriss
function mselCard() {
  const by = {}; UI.msel.forEach(m => { (by[m.room] = by[m.room] || []).push(m.i); });
  const list = Object.entries(by).map(([id, is]) => { const r = roomById(id); return r ? '<div class="arow"><span class="k">' + esc(r.name) + '</span><span>' + is.sort((a, b) => a - b).map(letter).join(', ') + '</span></div>' : ''; }).join('');
  return '<div class="card sel"><h3>' + UI.msel.length + (UI.msel.length === 1 ? ' Ecke' : ' Ecken') + ' gewählt<button class="btn" data-act="mselClear">✕</button></h3>' + list +
    '<div class="note">An einer gewählten Ecke (oder im Rahmen) ziehen: alle wandern zusammen. Die Ecken am Rand der Auswahl gleiten dabei auf der Nachbarwand, so bleiben deren Richtungen erhalten. Feste Wandmaße bleiben fest.</div>' +
    '<div class="btns"><button class="btn" data-act="mselClear">Auswahl aufheben</button></div></div>';
}
function secPanel(r, s) {
  const nt = UI.note && P.notes.find(x => x.id === UI.note);
  if (nt) return noteCard(nt);
  const q = UI.ssel;
  let h = '';
  if (q && q.kind === 'roof') h = roofCard(r, q.wall, true);
  else if (q && (q.kind === 'dormer' || q.kind === 'opening')) { const o = r.openings.find(x => x.id === q.id); h = o ? openingCard(r, o, true) : ''; }
  else if (q && q.kind === 'beam') { const bm = (r.beams || []).find(x => x.id === q.id); h = bm ? beamCard(r, bm, true) : ''; }
  else if (q && q.kind === 'top') h = topCard(r);
  else if (q && q.kind === 'part') { const pt = (r.parts || []).find(x => x.id === q.id); h = pt ? partCard(r, pt, true) : ''; }
  if (h) return h + '<div class="btns"><button class="btn" data-act="sdesel">Übersicht ' + esc(s.name) + '</button></div>';
  return sectionCard(r, s, true);
}
function sectionCard(r, s, inView) {
  const ln = sectionLine(r, s), p = 's:' + r.id + ':' + s.id + ':', pr = ln ? sectionProfile(r, s) : null, n = r.walls.length;
  const ref = s.pos.ref || s.prefRef || ((s.pos.t != null ? s.pos.t : .5) > 0.5 ? 'b' : 'a');
  let h = '<div class="card sel"><h3>Schnitt ' + esc(s.name) + ' · ' + esc(r.name) + (inView ? '' : '<button class="btn" data-act="desel">✕</button>') + '</h3>';
  if (!inView) h += '<div class="btns" style="margin:0 0 6px"><button class="btn pri" data-view="sec:' + s.id + '">Schnitt öffnen</button></div>';
  if (ln) h += '<div class="kv"><span>Von Wand</span><span>' + wallName(r, s.wall) + '</span><span>Bis Wand</span><span>' + wallName(r, ln.wallEnd) + '</span><span>Breite</span><span>' + fmtM(ln.W) + ' m</span>' + (pr ? '<span>Größte Höhe</span><span>' + fmt(pr.maxZ, 2) + ' m</span>' : '') + '</div>';
  else h += '<div class="st err">Der Schnitt trifft keine gegenüberliegende Wand.</div>';
  h += '<div class="row" style="margin-top:6px"><span class="k">Lage ab</span><div class="seg"><button data-act="sref:a" class="' + (ref === 'a' ? 'on' : '') + '">Ecke ' + letter(s.wall) + '</button><button data-act="sref:b" class="' + (ref === 'b' ? 'on' : '') + '">Ecke ' + letter((s.wall + 1) % n) + '</button></div></div>';
  h += fld(p + 'd', {label: 'Abstand zu Ecke ' + refLetter(r, s.wall, ref), est: ln ? (ref === 'a' ? ln.pos : ln.g.L - ln.pos) : null});
  h += '<div class="row"><label>Winkel zur Wand (°)</label><input class="txt" style="width:90px" inputmode="decimal" data-in="secAng" value="' + fmt(s.ang, 1) + '"></div>';
  h += '<div class="btns"><button class="btn sm" data-act="secPerp:L">⟂ zu Wand ' + wallName(r, s.wall) + '</button>' + (ln ? '<button class="btn sm" data-act="secPerp:R">⟂ zu Wand ' + wallName(r, ln.wallEnd) + '</button>' : '') + '</div>';
  if (!inView) h += '<div class="note">Drehen: am Kreis (⟳) am Ende der Schnittlinie ziehen. Er rastet senkrecht zu jeder Wand ein.</div>';
  h += '</div>';
  if (inView && pr) {
    const it = (sel, name, val, warn) => '<div class="it pick" data-ssel="' + sel + '"><span class="k">' + name + '</span><span class="m' + (warn ? ' warn' : '') + '">' + val + '</span></div>';
    const roofLine = w => { const rv = roofVals(r, w); return rv ? 'Kniestock ' + (rv.est.hk ? '≈' : '') + fmt(rv.hk, 2) + ' · ' + (rv.est.a ? '≈' : '') + fmt(rv.a, 0) + '°' + (rv.segs.length > 1 ? ' · ' + (rv.segs.length - 1) + ' Knick' : '') : 'senkrecht'; };
    const seen = new Set(pr.prof0.map(sg => segOwner(pr.rf, sg.pl)).filter(o => o.kind === 'roof').map(o => o.wall));
    const walls = [pr.ends.L.wall, pr.ends.R.wall].concat([...seen].filter(w => w !== pr.ends.L.wall && w !== pr.ends.R.wall));
    let l = walls.map((w, k) => it('roof:' + w, 'Dach Wand ' + wallName(r, w) + (k === 0 ? ' (links)' : k === 1 ? ' (rechts)' : ''), roofLine(w))).join('');
    if (pr.prof.some(sg => !sg.pl)) l += it('top:', 'Decke / Kehlbalken', (pr.topEst ? '≈' : '') + fmt(pr.top, 2));
    const dms = [...new Set(pr.prof0.map(sg => segOwner(pr.rf, sg.pl)).filter(o => o.kind === 'dormer').map(o => o.id))];
    dms.forEach(id => { const o = r.openings.find(x => x.id === id); if (o) { const dv = dormerVals(o); l += it('dormer:' + id, openingName(r, o) + ' (Wand ' + wallName(r, o.wall) + ')', 'Wand ' + (dv.est.gh ? '≈' : '') + fmt(dv.gh, 2) + ' · ' + (dv.est.ga ? '≈' : '') + fmt(dv.ga, 0) + '°'); } });
    sectionOpenings(r, s, pr.ln).forEach(op => { l += it('opening:' + op.o.id, openingName(r, op.o) + ' (Wand ' + wallName(r, op.o.wall) + ')', (op.type === 'window' ? 'Brüstung ' + (op.est.sill ? '≈' : '') + fmt(op.sill, 2) + ' · ' : '') + 'Höhe ' + (op.est.h ? '≈' : '') + fmt(op.h, 2)); });
    const kss = kehlSection(r, pr);
    (r.beams || []).forEach(bm => { if (isCross(bm)) { const ks = kss.find(q => q.kg.bm === bm), kv = kehlVals(bm); l += it('beam:' + bm.id, esc(beamName(r, bm)) + ' (quer zu ' + wallName(r, bm.wall) + ')', ks ? (ks.kind === 'view' ? 'dahinter · ' : '') + 'UK ' + (kv.est.z ? '≈' : '') + fmt(kv.z, 2) : 'nicht im Schnitt', !ks); return; }
      const bp = pr.beams.find(x => x.bm === bm), bv = beamVals(bm); l += it('beam:' + bm.id, esc(beamName(r, bm)) + ' (Wand ' + wallName(r, bm.wall) + ')', bp ? (bp.visible ? 'UK ' + (bv.est.z ? '≈' : '') + fmt(bv.z, 2) : 'über der Decke') : 'nicht im Schnitt', bp && !bp.visible); });
    h += '<div class="card"><h3>Im Schnitt</h3><div class="list">' + l + '</div>' +
      '<div class="btns"><button class="btn sm" data-act="addBeamW:' + pr.ends.L.wall + '">+ Pfette an ' + wallName(r, pr.ends.L.wall) + '</button><button class="btn sm" data-act="addBeamW:' + pr.ends.R.wall + '">+ Pfette an ' + wallName(r, pr.ends.R.wall) + '</button></div>' +
      '<div class="note">Bauteil im Bild oder hier antippen: dann erscheinen seine Werte und die Kreise zum Ziehen. Eine Zahl im Bild antippen: messen oder eintippen. Werte gehören zur Wand, Gaube oder Pfette und gelten in allen Schnitten.</div></div>';
  }
  h += '<div class="btns">' + (inView ? '<button class="btn" data-view="plan">Zum Grundriss</button>' : '') + '<button class="btn dng" data-act="delSec:' + s.id + '">Schnitt löschen</button></div>';
  return h;
}
function panel3D() {
  let h = '<div class="card"><h3>Räume in 3D</h3><div class="list rl">';
  P.floors.forEach(f => {
    const rs = P.rooms.filter(r => r.floor === f.id); if (!rs.length) return;
    const vis = rs.some(r => !r.hidden);
    h += '<div class="it" style="margin-top:6px"><button class="eye' + (vis ? '' : ' off') + '" data-act="hideFloor:' + f.id + '" title="Ganzes Geschoss ein-/ausblenden">' + (vis ? EYE : EYE_OFF) + '</button><span class="k"><b>' + esc(f.name) + '</b> · ' + fmt(f.elev || 0, 2) + ' m</span><span class="m">' + rs.filter(r => !r.hidden).length + '/' + rs.length + '</span></div>';
    rs.forEach(r => {
      const sol = solveRoom(r);
      h += '<div class="it' + (r.id === UI.room ? ' sel' : '') + '" style="padding-left:22px"><button class="eye' + (r.hidden ? ' off' : '') + '" data-act="hide:' + r.id + '">' + (r.hidden ? EYE_OFF : EYE) + '</button><span class="k" data-room3="' + r.id + '">' + esc(r.name) + '</span><span class="m">' + fmt(sol.area, 2) + ' m² · ' + fmt(roomMaxH(r), 2) + ' m</span></div>';
    });
  });
  h += '</div><div class="note">Auge am Geschoss blendet alle seine Räume aus oder ein, Auge am Raum nur diesen (auch im Grundriss). Raumname antippen wählt den Raum.</div><div class="note">Bearbeiten in 3D: Bauteil antippen (Wand, Dach, Fenster, Einbau, Objekt, Balken, Boden). Rechts stehen dann seine Werte zum Messen und Eintippen. Verschieben und Zeichnen geht im Grundriss und im Schnitt.</div></div>';
  return h;
}

/* ---------- Aktionen der Seitenleiste ---------- */
function startEdit(path) { UI.editing = path; renderPanel(); }
function commitEdit(path, text) {
  const f = field(path); UI.editing = null;
  if (!f) { renderAll(); return; }
  const v = parseNum(text);
  if (v === null) { if (f.get()) { f.set(null); commit(); } renderAll(); return; }
  if (isNaN(v)) { toast('Bitte eine Zahl eingeben, z. B. 3,455'); renderAll(); return; }
  // Einbau: Abstand von der Wand und Höhe über Boden dürfen 0 sein
  if (f.kind === 'len' && !((v > 0 || (v === 0 && /^e:.*:(zb|d)$/.test(path))) && v < 100)) { toast(v >= 100 ? 'Bitte in Metern eingeben, z. B. 3,455' : 'Bitte eine Länge größer 0 eingeben'); renderAll(); return; }
  if (f.kind === 'ang') {
    const isCorner = path.startsWith('c:'), isKink = /:K[^:]*_a$/.test(path), isDormer = /:ga$/.test(path), isPartA = /^e:.*:(a|S[^:]*_a)$/.test(path);
    if (isCorner ? !(v > 0 && v < 360) : isKink ? !(v > -60 && v < 89) : isDormer ? !(v >= 0 && v < 60) : isPartA ? !(v > -360 && v < 360) : !(v > 0 && v < 90)) { toast('Winkel außerhalb des sinnvollen Bereichs'); renderAll(); return; }
  }
  f.set(M(v, 'hand')); commit();
  if (UI.active === path) UI.active = nextField(path);
  renderAll(); flashField(path);
}
function onPanelClick(e) {
  const t = e.target;
  const ok = t.closest('[data-ok]'); if (ok) { const inp = $('#edIn'); commitEdit(ok.dataset.ok, inp ? inp.value : ''); return; }
  const ed = t.closest('[data-edit]'); if (ed) { startEdit(ed.dataset.edit); return; }
  const lk = t.closest('[data-lock]'); if (lk) { toggleLock(lk.dataset.lock, lk.dataset.est); return; }
  const vw = t.closest('[data-view]'); if (vw) { setView(vw.dataset.view); return; }
  const tl = t.closest('[data-tool]'); if (tl) { setView('plan'); setTool(tl.dataset.tool); return; }
  const r3 = t.closest('[data-room3]'); if (r3) { const rr = roomById(r3.dataset.room3); if (rr) { if (rr.floor !== UI.floor) { UI.floor = rr.floor; if (UI.overlay === rr.floor) UI.overlay = null; P.ui = {floor: UI.floor, overlay: UI.overlay}; } UI.room = rr.id; UI.sel = {kind: 'room'}; UI.active = null; renderAll(); } return; }   // 3D: Raum wählen
  const rm = t.closest('[data-room]'); if (rm) { UI.room = rm.dataset.room; UI.sel = null; UI.roomList = false; renderAll(); return; }
  const ss = t.closest('[data-ssel]');
  if (ss) {
    const [k, id] = ss.dataset.ssel.split(':'), f = findSection(UI.view.slice(4));
    UI.ssel = k === 'roof' ? {kind: 'roof', wall: +id} : k === 'top' ? {kind: 'top'} : {kind: k, id}; UI.note = null;
    if (k === 'beam' && f) { const bm = (f.r.beams || []).find(x => x.id === id); UI.active = firstOpen('b:' + f.r.id + ':' + id + ':', bm ? beamOrder(bm) : ['z', 'x', 'b']); }
    if (k === 'roof' && f && wallRoof(f.r, +id) && mv(wallRoof(f.r, +id).hk) == null) UI.active = 'rf:' + f.r.id + ':' + id + ':hk';
    renderAll(); return;
  }
  const pk = t.closest('[data-pick]'); if (pk) { const [k, id] = pk.dataset.pick.split(':'); selectItem(roomById(UI.room), {kind: k, id}); return; }
  const ac = t.closest('[data-act]'); if (ac && ac.tagName !== 'INPUT') { doAct(ac.dataset.act); return; }
  if (t.tagName === 'INPUT') return;
  const fl = t.closest('.fld[data-path]');
  if (fl && UI.editing !== fl.dataset.path) {
    const path = fl.dataset.path, f = field(path);
    if (UI.chip && f && f.kind === 'len') { useChip(UI.chip, path); return; }
    if (UI.editing) UI.editing = null;
    if (f && f.kind === 'ang') { startEdit(path); return; }
    setActive(UI.active === path ? null : path); renderPanel(); draw();
  }
}
function onPanelChange(e) {
  const t = e.target, r = roomById(UI.room);
  if (t.dataset.in === 'noteText') { const nt = P.notes.find(n => n.id === UI.note); if (nt) { if (t.value.trim()) nt.text = t.value; else { P.notes = P.notes.filter(n => n !== nt); UI.note = null; } commit(); renderAll(); } return; }
  if (!t.dataset.in || !r) return;
  const k = t.dataset.in;
  if (k === 'name') { r.name = t.value.trim() || r.name; commit(); renderAll(); }
  else if (k === 'nr') { r.nr = t.value.trim(); commit(); }
  else if (k === 'wallT') {
    const v = parseNum(t.value), i = +t.dataset.i;
    if (v === null) r.walls[i].t = null; else if (v > 0 && v < 2) r.walls[i].t = v; else { toast('Wandstärke in Metern, z. B. 0,24'); renderPanel(); return; }
    commit(); renderAll();
  } else if (k === 'roofT' || k === 'dormT' || k === 'ceilT') {   // Stärke Dach / Gaubendach / Decke (0.8)
    const v = parseNum(t.value);
    if (!(v === null || (v >= 0 && v < 2))) { toast('Stärke in Metern, z. B. 0,30'); renderPanel(); return; }
    if (k === 'roofT') { const rf = ensureRoof(r, +t.dataset.i); rf.th = v; }
    else if (k === 'dormT') { const o = r.openings.find(q => q.id === t.dataset.id); if (o) o.th = v; }
    else r.ct = v;
    commit(); renderAll();
  } else if (k === 'dockE') {
    const v = parseNum(t.value);
    if (r.dock && v != null && !isNaN(v) && Math.abs(v) < 100) { r.dock.e = v; commit(); renderAll(); } else { toast('Versatz in Metern, z. B. 0,5 oder -1,2'); renderPanel(); }
  } else if (k === 'partWall') { partWallChange(r, t.dataset.id, +t.value);
  } else if (k === 'partName') { const pt = (r.parts || []).find(q => q.id === t.dataset.id); if (pt) { pt.name = t.value.trim(); commit(); renderAll(); }
  } else if (k === 'beamWall') {
    const bm = (r.beams || []).find(q => q.id === t.dataset.id); if (bm) { bm.wall = +t.value; commit(); renderAll(); }
  } else if (k === 'rotDeg') {
    const v = parseNum(t.value); t.value = '';
    if (v != null && isFinite(v) && Math.abs(v) > 1e-6 && Math.abs(v) <= 360) rotateRoom(r, v); else toast('Drehwinkel in Grad, z. B. 90 oder -12,5');
  } else if (k === 'secAng') {
    const f = findSection(UI.sel && UI.sel.kind === 'section' ? UI.sel.id : UI.view.slice(4)); const v = parseNum(t.value);
    if (f && v > 5 && v < 175) { f.s.ang = v; commit(); renderAll(); } else { toast('Winkel zwischen 5° und 175°'); renderPanel(); }
  }
}
async function toggleLock(path, est) {
  const f = field(path); if (!f) return;
  const m = f.get();
  if (m) {
    if (m.src !== 'lock' && !(await ask('Gemessenen Wert ' + fmtM(m.v) + ' m freigeben? Er wird gelöscht und wieder aus der Skizze geschätzt.', 'Freigeben'))) return;
    f.set(null); commit(); renderAll(); toast(f.label + ' freigegeben'); return;
  }
  const v = parseFloat(est);
  if (!isFinite(v) || v <= 0) { toast('Kein Wert zum Sperren vorhanden'); return; }
  const k = Math.pow(10, P.settings.decimals);
  f.set(M(Math.round(v * k) / k, 'lock')); commit();
  if (UI.active === path) UI.active = nextField(path);
  renderAll(); flashField(path); toast(f.label + ' gesperrt: ' + fmtM(Math.round(v * k) / k) + ' m');
}
async function doAct(a) {
  const r = roomById(UI.room);
  const [k, x, y] = a.split(':');
  const secOf = () => { const id = UI.view.startsWith('sec:') ? UI.view.slice(4) : UI.sel && UI.sel.id; const f = findSection(id); return f && f.s; };
  const selId = (UI.view.startsWith('sec:') && UI.ssel ? UI.ssel.id : null) || (UI.sel && UI.sel.id);
  if (k === 'desel') { UI.sel = null; renderAll(); return; }
  if (k === 'sdesel') { UI.ssel = null; UI.note = null; if (UI.view === '3d') UI.sel = null; renderAll(); return; }
  if (k === 'go3') { act3(a.slice(4)); return; }   // Bearbeiten in 3D (edit_3d.js)
  if (k === 'sel3wall' && r) { selectItem(r, {kind: 'wall', i: +x}); return; }
  if (k === 'hideFloor') {
    const rs = P.rooms.filter(q => q.floor === x), vis = rs.some(q => !q.hidden);
    rs.forEach(q => { q.hidden = vis; }); commit(); if (UI.view === '3d') fit3D(); renderAll(); return;
  }
  if (k === 'noteClose') { UI.note = null; renderAll(); return; }
  if (k === 'noteDel') { P.notes = P.notes.filter(n => n.id !== UI.note); UI.note = null; commit(); renderAll(); toast('Notiz gelöscht'); return; }
  if (k === 'noteSize') { const nt = P.notes.find(n => n.id === UI.note); if (nt) { nt.size = +x; commit(); renderAll(); } return; }
  if (k === 'roomList') { UI.roomList = !UI.roomList; renderPanel(); return; }
  if (k === 'fold') { UI.unfold[x] = !UI.unfold[x]; renderPanel(); return; }
  if (k === 'dockStart') { setTool('dock'); TOOLSTATE = {kind: 'dock', room: r.id, wall: +x}; renderActbar(); draw(); return; }
  if (k === 'undock') { undock(r); return; }
  if (k === 'linkDoor') { linkDoor(r, x); return; }
  if (k === 'hide') {
    const rr = roomById(x); if (!rr) return;
    rr.hidden = !rr.hidden; commit();
    if (rr.hidden && UI.room === rr.id) { const v = planRooms().find(q => q !== rr); UI.room = v ? v.id : UI.room; UI.sel = null; }
    if (UI.view === '3d') fit3D();
    renderAll(); return;
  }
  if (!r) return;
  if (partAct(k, x, y, r)) return;   // Einbauten, Außenraum (parts.js)
  if (kehlAct(k, x, y, r)) return;   // Balken quer (kehl.js)
  if (k === 'delRoom') {
    if (!(await ask('Raum „' + r.name + '“ mit allen Maßen löschen?', 'Löschen'))) return;
    P.rooms.filter(c => c.dock && c.dock.to === r.id).forEach(c => { rebaseSketch(c); unlinkDoors(c); c.walls[c.dock.wall].t = dockT(c); c.dock = null; solveCache.delete(c.id); });
    P.rooms = P.rooms.filter(x => x !== r); UI.room = null; UI.sel = null; commit(); renderAll(); return;
  }
  if (k === 'addOp') { addOpening(r, x, +y, null); return; }
  if (k === 'split') { splitWall(r, +x); return; }
  if (k === 'delCorner') { deleteCorner(r, +x); return; }
  if (k === 'cmode') {
    const i = UI.sel.i, c = r.corners[i];
    if (x === 'fix') { c.mode = 'fix'; if (c.ang == null) c.ang = Math.round(solveRoom(r).angles[i] * 10) / 10; }
    else { c.mode = x; c.ang = null; }
    commit(); renderAll(); if (x === 'fix') startEdit('c:' + r.id + ':' + i); return;
  }
  if (k === 'diagFrom') { setTool('diag'); TOOLSTATE = {kind: 'diag', room: r.id, a: +x}; renderActbar(); draw(); return; }
  if (k === 'otype') { const o = r.openings.find(z => z.id === selId); if (o) { o.type = x; commit(); renderAll(); } return; }
  if (k === 'oswing' || k === 'odin') {
    const o = r.openings.find(z => z.id === selId); if (!o) return;
    if (k === 'oswing') o.swing = x;
    else if (doorDin(r, o) !== x) o.hinge = (o.hinge || 'a') === 'a' ? 'b' : 'a';
    commit(); renderAll(); return;
  }
  if (k === 'oref') {
    const o = r.openings.find(z => z.id === selId); if (!o) return;
    const sp = openingSpan(r, o);
    if (o.pos.ref && mv(o.pos.d) != null) {
      if (o.pos.ref !== x) { o.pos = {ref: x, d: M(x === 'a' ? sp.s0 : sp.g.L - sp.s1, o.pos.d.src)}; toast('Abstand auf Ecke ' + refLetter(r, o.wall, x) + ' umgerechnet'); }
    } else o.prefRef = x;
    commit(); renderAll(); return;
  }
  if (k === 'delOp') {
    const od = r.openings.find(o => o.id === x);
    if (od && od.link && r.dock) { r.dock.noLink = (r.dock.noLink || []).concat([od.link]); toast('Tür nur in diesem Raum entfernt. Sie bleibt im Nachbarraum.'); }   // nicht wieder automatisch verbinden
    r.openings = r.openings.filter(o => o.id !== x);
    if (r.dock && r.dock.door === x) r.dock.door = null;
    P.rooms.forEach(c => { if (c.dock && c.dock.to === r.id) { const lo = c.openings.find(o => o.link === x); if (lo) { rebaseSketch(c); c.openings = c.openings.filter(o => o !== lo); if (c.dock.door === lo.id) c.dock.door = null; } } });
    UI.sel = null; UI.ssel = null; commit(); renderAll(); return;
  }
  if (k === 'delDiag') { r.diags = r.diags.filter(o => o.id !== x); UI.sel = null; commit(); renderAll(); return; }
  if (k === 'delSec') {
    if (!(await ask('Schnitt löschen?', 'Löschen'))) return;
    r.sections = r.sections.filter(o => o.id !== x); P.notes = P.notes.filter(nt => nt.sec !== x); UI.sel = null; if (UI.view === 'sec:' + x) setView('plan'); commit(); renderAll(); return;
  }
  if (k === 'ron') { const rf = ensureRoof(r, +x); rf.on = y === '1'; if (rf.on && mv(rf.hk) == null) UI.active = 'rf:' + r.id + ':' + x + ':hk'; commit(); renderAll(); return; }
  if (k === 'addKink') { addKink(r, +x); return; }
  if (k === 'delKink') { const rf = r.walls[+x] && r.walls[+x].roof; if (rf) rf.kinks = rf.kinks.filter(q => q.id !== y); commit(); renderAll(); return; }
  if (k === 'kby') {   // kby:rf:<wand>:<knick>:z|d  bzw.  kby:o:<öffnung>:<knick>:z|d
    const [, kind, ref, kid, by] = a.split(':');
    if (kind === 'rf') { const rf = r.walls[+ref] && r.walls[+ref].roof, kk = rf && rf.kinks.find(q => q.id === kid); if (kk) setKinkBy(roofVals(r, +ref).segs, kk, by); }
    else { const o = r.openings.find(q => q.id === ref), kk = o && (o.kinks || []).find(q => q.id === kid); if (kk) setKinkBy(dormerVals(o).segs, kk, by); }
    commit(); renderAll(); return;
  }
  if (k === 'rfz') {   // Fußboden gleich/höher/tiefer
    const rr = roomById(x); if (!rr) return;
    if (y === 'eq') { rr.fz = null; rr.fzDn = false; UI.fzOpen = null; if (UI.active === 'fz:' + rr.id) UI.active = null; }
    else { rr.fzDn = y === 'dn'; UI.fzOpen = rr.id; if (mv(rr.fz) == null) UI.active = 'fz:' + rr.id; }
    commit(); renderAll(); if (y !== 'eq' && mv(rr.fz) == null) toast('Höhenunterschied messen oder eintippen (z. B. 3 Stufen ≈ 0,51)'); return;
  }
  if (k === 'kdir') {   // kdir:rf:<wand>:<knick>:up|down  bzw.  kdir:o:<öffnung>:<knick>:up|down
    const [, kind, ref, kid, dir] = a.split(':');
    const kk = kind === 'rf' ? (r.walls[+ref] && r.walls[+ref].roof && r.walls[+ref].roof.kinks.find(q => q.id === kid)) : ((r.openings.find(q => q.id === ref) || {}).kinks || []).find(q => q.id === kid);
    if (kk) { setKinkDir(kk, dir); commit(); renderAll(); }
    return;
  }
  if (k === 'addDKink') { const o = r.openings.find(q => q.id === x); if (o) addDormerKink(r, o); return; }
  if (k === 'delDKink') { const o = r.openings.find(q => q.id === x); if (o) { o.kinks = (o.kinks || []).filter(q => q.id !== y); commit(); renderAll(); } return; }
  if (k === 'mselClear') { UI.msel = []; renderAll(); return; }
  if (k === 'addBeamW') { addBeam(r, +x, null); return; }
  if (k === 'delBeam') {
    r.beams = (r.beams || []).filter(q => q.id !== x);
    if (UI.active && UI.active.startsWith('b:' + r.id + ':' + x + ':')) UI.active = null;
    UI.ssel = null; if (UI.sel && UI.sel.kind === 'beam') UI.sel = null;
    commit(); renderAll(); return;
  }
  if (k === 'bkind') { const bm = (r.beams || []).find(q => q.id === x); if (bm) { if (y === 'Kehlbalken') setBeamDir(r, bm, true); else if (PURLINS.includes(y)) setBeamDir(r, bm, false); bm.kind = y; commit(); renderAll(); } return; }
  if (k === 'rotRoom') { rotateRoom(r, +x); return; }
  if (k === 'topClear') { delete r.hE; commit(); renderAll(); return; }
  if (k === 'secPerp') {
    const s = secOf(), ln = s && sectionLine(r, s); if (!s) return;
    if (x === 'L') { const old = s.ang; s.ang = 90; if (!sectionLine(r, s)) { s.ang = old; toast('So trifft der Schnitt keine Wand'); return; } commit(); renderAll(); toast(s.name + ' steht senkrecht auf Wand ' + wallName(r, s.wall)); return; }
    if (!ln) return;
    // Schnitt an der Gegenwand neu ansetzen: dort senkrecht, an der Stelle, wo er sie jetzt trifft
    const w = ln.wallEnd, g = wallGeom(r, w), old = JSON.stringify([s.wall, s.pos, s.ang]);
    s.wall = w; s.pos = {t: clamp(posOnWall(r, w, ln.E) / g.L, 0.02, 0.98)}; s.ang = 90; delete s.prefRef;
    if (!sectionLine(r, s)) { [s.wall, s.pos, s.ang] = JSON.parse(old); toast('Von Wand ' + wallName(r, w) + ' aus trifft der Schnitt keine Wand'); return; }
    P.notes.forEach(nt => { if (nt.sec !== s.id) return; const W = ln.W, fl = q => [W - q[0], q[1]]; if (nt.type === 'text') nt.p = fl(nt.p); else nt.pts = nt.pts.map(fl); });   // Blickrichtung kehrt sich um
    delete SV[s.id]; commit(); renderAll(); toast(s.name + ' setzt jetzt senkrecht an Wand ' + wallName(r, w) + ' an'); return;
  }
  if (k === 'sref') {
    const s = secOf(); if (!s) return;
    const ln = sectionLine(r, s);
    if (s.pos.ref && mv(s.pos.d) != null && s.pos.ref !== x && ln) s.pos = {ref: x, d: M(x === 'a' ? ln.pos : ln.g.L - ln.pos, s.pos.d.src)};
    else if (!s.pos.ref) s.prefRef = x;
    commit(); renderAll(); return;
  }
}

// Richtung nach dem Knick: steigend (zur Raummitte hin höher) oder fallend (negative Neigung)
function kinkDirRow(act, k) {
  const a = or3(k.a, k.aE, 0), dn = a < 0;
  return '<div class="row"><label>Danach</label><div class="seg"><button data-act="' + act + ':up" class="' + (!dn ? 'on' : '') + '">steigend</button><button data-act="' + act + ':down" class="' + (dn ? 'on' : '') + '">fallend</button></div></div>';
}
function setKinkDir(k, dir) {
  const neg = dir === 'down', f = v => v == null ? v : (neg ? -Math.abs(v) : Math.abs(v));
  if (mv(k.a) != null) k.a = Object.assign({}, k.a, {v: f(mv(k.a))});
  k.aE = f(k.aE != null ? k.aE : (neg ? -5 : 5));
  if (mv(k.a) == null && Math.abs(k.aE) < 0.5) k.aE = neg ? -5 : 5;
}
// Lage eines Knicks: über die Höhe oder über den Abstand von der Wand (für flache Stücke)
function kinkByRow(act, k) {
  const d = k.by === 'd';
  return '<div class="row"><label>Lage über</label><div class="seg"><button data-act="' + act + ':z" class="' + (!d ? 'on' : '') + '">Höhe</button><button data-act="' + act + ':d" class="' + (d ? 'on' : '') + '">Abstand</button></div></div>';
}
// neuer Knick hinter dem letzten Abschnitt; flaches Stück: Lage über den Abstand (teilt z. B. ein flaches Gaubendach)
function newKink(segs, depthEnd, upper) {
  const last = segs[segs.length - 1], flat = last.a < 3;
  if (flat) {
    const end = isFinite(depthEnd) && depthEnd > last.d0 + 0.1 ? depthEnd : last.d0 + 1.0;
    return {id: uid(), by: 'd', d: null, a: null, dE: Math.round((last.d0 + end) / 2 * 20) / 20, aE: 20};
  }
  const z = last.z0 + Math.max(0.3, (upper - last.z0) * 0.5), a = last.a >= 30 ? Math.max(5, last.a - 20) : Math.min(70, last.a + 20);
  return {id: uid(), z: null, a: null, zE: Math.round(z * 20) / 20, aE: Math.round(a)};
}
// Dach teilen: neuer Knick oberhalb des letzten (Schätzwerte, im Schnitt an den Kreisen ziehbar)
function addKink(r, w) {
  const rf = ensureRoof(r, w); rf.on = true;
  const rv = roofVals(r, w), rr = roomRoof(r), last = rv.segs[rv.segs.length - 1];
  const topZ = isFinite(rr.top) ? rr.top : Math.max(rr.maxZ, last.z0 + 1.2);
  const k = newKink(rv.segs, Infinity, topZ);
  rf.kinks.push(k);
  UI.active = 'rf:' + r.id + ':' + w + ':K' + k.id + '_' + kinkKey(k);
  commit(); renderAll(); toast('Knick angelegt: ' + (k.by === 'd' ? 'Abstand von der Wand' : 'Höhe') + ' messen und Neigung danach eintippen – oder im Schnitt an den Kreisen ziehen.');
}
function addDormerKink(r, o) {
  o.kinks = o.kinks || [];
  const dv = dormerVals(o), dg = dormerGeom(r, o);
  const k = newKink(dv.segs, dg.xg, dv.segs[dv.segs.length - 1].z0 + 0.6);
  o.kinks.push(k);
  UI.active = 'o:' + r.id + ':' + o.id + ':K' + k.id + '_' + kinkKey(k);
  commit(); renderAll(); toast(k.by === 'd' ? 'Gaubendach geteilt: Abstand von der Wand messen, Neigung danach eintippen.' : 'Knick im Gaubendach angelegt: Höhe messen, Neigung danach eintippen.');
}
// Knick zwischen Lage über Höhe und Lage über Abstand umschalten (aktuelle Lage bleibt als Schätzwert erhalten)
function setKinkBy(segs, k, by) {
  if (kinkKey(k) === by) return;
  const j = segs.findIndex(sg => sg.kink === k), sg = j >= 0 ? segs[j] : null;
  if (by === 'd') { k.by = 'd'; k.d = null; if (sg) k.dE = Math.round(sg.d1 * 1000) / 1000; else if (k.dE == null) k.dE = 1; }
  else { delete k.by; k.z = null; if (sg) k.zE = Math.round(segZ(sg, sg.d1) * 1000) / 1000; else if (k.zE == null) k.zE = 2; }
}
