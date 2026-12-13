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
  if (UI.view === '3d') h = panel3D();
  else if (UI.view.startsWith('sec:')) { const f = findSection(UI.view.slice(4)); h = f ? sectionCard(f.r, f.s, true) : ''; }
  else {
    const r = roomById(UI.room), nt = UI.note && P.notes.find(x => x.id === UI.note);
    if (nt) h = noteCard(nt) + (r ? roomHeader(r, true) : '');
    else if (!r) h = '<div class="card"><h3>Noch kein Raum</h3><div class="note">Links das Werkzeug <b>Skizze</b> wählen und den Raum grob zeichnen. Alternativ <b>Ecken</b> antippen oder ein <b>Rechteck</b> aufziehen.</div>' +
      '<div class="note">Laser: oben „Laser verbinden“ tippen. Messwerte ohne Ziel landen in der Ablage unten.</div></div>';
    else if (UI.sel && detailCard(r)) h = detailCard(r) + roomHeader(r, true);
    else h = roomCard(r);
  }
  const key = UI.view + '|' + (UI.sel ? UI.sel.kind + (UI.sel.id || UI.sel.i) : '') + '|' + UI.room;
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
  h += '<div class="note">Zum Verschieben die Notiz mit „Auswahl“ ziehen.</div>';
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
  if (!compact) { h += statusHtml(r); h += fld('h:' + r.id, {label: r.sections.length ? 'Höhe ohne Schräge' : 'Lichte Raumhöhe'}); h += areaHtml(r); }
  return h + '</div>';
}
// Flächen unter Schrägen (WoFlV) und Volumen
function areaHtml(r) {
  const rf = roomRoof(r), e = rf.est ? '≈' : '', f2 = v => e + fmt(v, 2);
  let h = '<div class="areas">';
  if (rf.sloped) {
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
    const ln = sectionLine(r, s), pr = ln ? sectionProfile(r, s, ln.W) : null;
    return '<div class="it" data-pick="section:' + s.id + '"><span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + SEC_COLORS[sectionIndex(s) % SEC_COLORS.length] + '"></span><span class="k">' + esc(s.name) + ' · ab Wand ' + wallName(r, s.wall) + '</span><span>' + (pr ? 'max. ' + fmt(pr.maxZ, 2) + ' m' : '') + '</span><button class="btn sm" data-view="sec:' + s.id + '">öffnen</button></div>';
  }).join('') + '</div>' : '<div class="note">Für Dachschrägen einen Schnitt quer durch den Raum ziehen.</div>';
  h += '</div>';
  // Diagonalen
  h += '<div class="card">' + foldHead('diag', 'Diagonalen', r.diags.length, '<button class="btn sm" data-tool="diag">+ Diagonale</button>');
  if (UI.unfold.diag) h += r.diags.length ? r.diags.map(d => fld('d:' + r.id + ':' + d.id, {label: 'Diagonale <b>' + letter(d.a) + '–' + letter(d.b) + '</b>', est: dist(sol.pts[d.a], sol.pts[d.b])})).join('') : '<div class="note">Zur Kontrolle, wenn der Raum nicht schließt oder Wände schief sind.</div>';
  h += '</div>';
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
      '<div class="btns"><button class="btn" data-act="addOp:door:' + i + '">+ Tür</button><button class="btn" data-act="addOp:window:' + i + '">+ Fenster</button><button class="btn" data-act="addOp:dormer:' + i + '">+ Gaube</button><button class="btn" data-act="split:' + i + '">Wand teilen</button></div></div>' +
      dockCard(r, i);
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
  if (s.kind === 'opening') {
    const o = r.openings.find(x => x.id === s.id); if (!o) return '';
    const sp = openingSpan(r, o), p = 'o:' + r.id + ':' + o.id + ':';
    const ref = o.pos.ref || o.prefRef || nearRef(r, o);
    if (o.link) {
      const par = roomById(r.dock && r.dock.to);
      return '<div class="card sel"><h3>' + openingName(r, o) + ' (gemeinsam) · Wand ' + wallName(r, o.wall) + '<button class="btn" data-act="desel">✕</button></h3>' +
        '<div class="note">Dieselbe Tür wie in ' + esc(par ? par.name : 'Nachbarraum') + '. Breite und Höhe gelten für beide Räume.</div>' +
        fld(p + 'w', {label: 'Breite'}) +
        '<div class="row"><span class="k">Abstand messen ab</span><div class="seg"><button data-act="oref:a" class="' + (ref === 'a' ? 'on' : '') + '">Ecke ' + letter(o.wall) + '</button><button data-act="oref:b" class="' + (ref === 'b' ? 'on' : '') + '">Ecke ' + letter((o.wall + 1) % n) + '</button></div></div>' +
        fld(p + 'd', {label: 'Abstand Ecke ' + letter(ref === 'a' ? o.wall : (o.wall + 1) % n) + ' (in diesem Raum)', est: ref === 'a' ? sp.s0 : sp.g.L - sp.s1}) +
        '<div class="note">' + (sp.locked ? 'Eingemessen: die Tür legt die Lage des Raums fest.' : 'Abstand in diesem Raum messen, dann rastet der Raum über die Tür ein.') + '</div>' +
        '<div class="btns"><button class="btn dng" data-act="delOp:' + o.id + '">Verbindung lösen</button></div></div>';
    }
    let h = '<div class="card sel"><h3>' + openingName(r, o) + ' · Wand ' + wallName(r, o.wall) + '<button class="btn" data-act="desel">✕</button></h3>' +
      '<div class="row"><div class="seg">' + Object.keys(TYPES).map(t => '<button data-act="otype:' + t + '" class="' + (o.type === t ? 'on' : '') + '">' + TYPES[t] + '</button>').join('') + '</div></div>' +
      fld(p + 'w', {label: 'Breite'}) +
      '<div class="row"><span class="k">Abstand messen ab</span><div class="seg"><button data-act="oref:a" class="' + (ref === 'a' ? 'on' : '') + '">Ecke ' + letter(o.wall) + '</button><button data-act="oref:b" class="' + (ref === 'b' ? 'on' : '') + '">Ecke ' + letter((o.wall + 1) % n) + '</button></div></div>' +
      fld(p + 'd', {label: 'Abstand Ecke ' + letter(ref === 'a' ? o.wall : (o.wall + 1) % n), est: ref === 'a' ? sp.s0 : sp.g.L - sp.s1});
    if (o.type === 'door') {
      const din = doorDin(r, o);
      h += '<div class="row"><span class="k">Aufschlag</span><div class="seg"><button data-act="oswing:in" class="' + (o.swing !== 'out' ? 'on' : '') + '">nach innen</button><button data-act="oswing:out" class="' + (o.swing === 'out' ? 'on' : '') + '">nach außen</button></div></div>' +
        '<div class="row"><span class="k">Anschlag</span><div class="seg"><button data-act="odin:L" class="' + (din === 'L' ? 'on' : '') + '">DIN links</button><button data-act="odin:R" class="' + (din === 'R' ? 'on' : '') + '">DIN rechts</button></div></div>';
    }
    if (o.type !== 'dormer') h += fld(p + 'h', {label: 'Höhe'});
    if (o.type === 'window') h += fld(p + 'sill', {label: 'Brüstung'});
    if (o.type === 'dormer') {
      const dg = dormerGeom(r, o);
      h += fld(p + 'gh', {label: 'Höhe Gaubenwand'}) + fld(p + 'ga', {label: 'Gaubendach (0° = flach)'}) +
        '<div class="kv" style="margin-top:6px"><span>Tiefe bis zur Schräge</span><span>≈' + fmt(dg.xg, 2) + ' m</span></div>' +
        '<div class="note">' + (dg.roofKnown ? 'Kniestock und Neigung kommen aus dem Schnitt an dieser Wand.' : 'Für die Tiefe braucht die Gaube einen Schnitt mit Schräge an dieser Wand.') + '</div>';
    }
    h += '<div class="note">' + (sp.locked ? 'Lage ist gesperrt 🔒. Zum Verschieben das Schloss beim Abstand antippen.' : 'Lage ist frei: in der Zeichnung verschieben, Abstand messen oder mit dem Schloss sperren.') + '</div>' +
      '<div class="btns"><button class="btn dng" data-act="delOp:' + o.id + '">Löschen</button></div></div>';
    return h;
  }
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
function linkDoor(r, poId) {
  const par = roomById(r.dock.to), po = par && par.openings.find(o => o.id === poId); if (!po) return;
  const o = {id: uid(), type: 'door', wall: r.dock.wall, link: po.id, w: null, h: null, sill: null, pos: {t: 0.5}};
  r.openings.push(o); r.dock.door = o.id;
  UI.sel = {kind: 'opening', id: o.id}; UI.active = 'o:' + r.id + ':' + o.id + ':d';
  commit(); renderAll();
  toast('Tür verbunden. Jetzt in diesem Raum den Abstand der Tür zur Ecke messen.');
}
function sectionCard(r, s, inView) {
  const ln = sectionLine(r, s), p = 's:' + r.id + ':' + s.id + ':';
  const pr = ln ? sectionProfile(r, s, ln.W) : null, n = r.walls.length;
  const ref = s.pos.ref || s.prefRef || ((s.pos.t != null ? s.pos.t : .5) > 0.5 ? 'b' : 'a');
  const side = (k, nm) => {
    const sd = s[k], dm = sectionDormer(r, s, ln, k);
    let h = '<div class="card"><h3>' + nm + '<span class="act"><div class="seg"><button data-act="son:' + k + ':1" class="' + (sd.on ? 'on' : '') + '">Schräge</button><button data-act="son:' + k + ':0" class="' + (!sd.on ? 'on' : '') + '">Wand</button></div></span></h3>';
    if (sd.on) {
      h += fld(p + k + 'hk', {label: 'Kniestock'}) + fld(p + k + 'a', {label: 'Neigung'});
      if (dm) {
        const op = 'o:' + r.id + ':' + dm.id + ':';
        h += '<div class="dormbox"><div class="dt">' + openingName(r, dm) + ' (aus dem Grundriss)</div>' + fld(op + 'gh', {label: 'Höhe Gaubenwand'}) + fld(op + 'ga', {label: 'Gaubendach (0° = flach)'}) + '</div>';
      } else if (sd.g) {
        h += '<label class="chk"><input type="checkbox" data-act="sg:' + k + '" checked> Gaube in diesem Schnitt (alt)</label>' + fld(p + k + 'gh', {label: 'Gaubenwand (Höhe)'}) + fld(p + k + 'ga', {label: 'Gaubendach-Neigung'});
      } else h += '<div class="note">Gaube? Im Grundriss mit dem Werkzeug „Gaube“ auf diese Wand setzen; trifft der Schnitt sie, erscheint sie hier.</div>';
    } else h += '<div class="note">Senkrechte Wand bis zur Decke.</div>';
    return h + '</div>';
  };
  let h = '<div class="card sel"><h3>Schnitt ' + esc(s.name) + ' · ' + esc(r.name) + (inView ? '' : '<button class="btn" data-act="desel">✕</button>') + '</h3>';
  if (!inView) h += '<div class="btns" style="margin:0 0 6px"><button class="btn pri" data-view="sec:' + s.id + '">Schnitt öffnen</button></div>';
  if (ln) h += '<div class="kv"><span>Von Wand</span><span>' + wallName(r, s.wall) + '</span><span>Bis Wand</span><span>' + wallName(r, ln.wallEnd) + '</span><span>Breite</span><span>' + fmtM(ln.W) + ' m</span>' + (pr ? '<span>Größte Höhe</span><span>' + fmt(pr.maxZ, 2) + ' m</span>' : '') + '</div>';
  else h += '<div class="st err">Der Schnitt trifft keine gegenüberliegende Wand.</div>';
  h += '<div class="row" style="margin-top:6px"><span class="k">Lage ab</span><div class="seg"><button data-act="sref:a" class="' + (ref === 'a' ? 'on' : '') + '">Ecke ' + letter(s.wall) + '</button><button data-act="sref:b" class="' + (ref === 'b' ? 'on' : '') + '">Ecke ' + letter((s.wall + 1) % n) + '</button></div></div>';
  h += fld(p + 'd', {label: 'Abstand zu Ecke ' + refLetter(r, s.wall, ref), est: ln ? (ref === 'a' ? ln.pos : ln.g.L - ln.pos) : null});
  h += '<div class="row"><label>Winkel zur Wand (°)</label><input class="txt" style="width:90px" inputmode="decimal" data-in="secAng" value="' + fmt(s.ang, 1) + '"></div></div>';
  h += side('L', 'Links (Wand ' + wallName(r, s.wall) + ')');
  h += '<div class="card"><h3>Oben</h3>' + fld(p + 'top', {label: 'Decke / Kehlbalken', est: pr && pr.top == null ? null : undefined}) +
    '<div class="note">Leer lassen, wenn die Schrägen bis zum First gehen.</div></div>';
  h += side('R', 'Rechts' + (ln ? ' (Wand ' + wallName(r, ln.wallEnd) + ')' : ''));
  h += '<div class="card"><h3>Pfetten / Balken</h3>';
  (s.beams || []).forEach(bm => {
    const pb = p + 'B' + bm.id + '_', bp = pr && pr.beams.find(q => q.bm === bm);
    h += '<div class="dormbox"><div class="dt" style="display:flex;align-items:center;justify-content:space-between;gap:8px"><span>' + beamName(s, bm) + ' · gemessen von ' + (bm.side === 'R' ? 'rechts' : 'links') + '</span><button class="btn sm dng" data-act="delBeam:' + bm.id + '">Löschen</button></div>' +
      fld(pb + 'z', {label: 'Unterkante über Boden'}) + fld(pb + 'x', {label: 'Abstand von Wand ' + (bm.side === 'R' ? (ln ? wallName(r, ln.wallEnd) : 'rechts') : wallName(r, s.wall))}) + fld(pb + 'b', {label: 'Breite (Unterseite)'}) +
      (bp && !bp.visible ? '<div class="st warn">Die Pfette liegt mit diesen Werten über der Decke und ist nicht sichtbar.</div>' : '') + '</div>';
  });
  h += '<div class="btns"><button class="btn" data-act="addBeam:L">+ Pfette links</button><button class="btn" data-act="addBeam:R">+ Pfette rechts</button></div>' +
    '<div class="note">Für Balken unter der Schräge, z. B. eine verputzte Mittelpfette. Sie läuft parallel zur Wand durch den ganzen Raum und erscheint auch in 3D und im Export.</div></div>';
  h += '<div class="btns">' + (inView ? '<button class="btn" data-view="plan">Zum Grundriss</button>' : '') + '<button class="btn dng" data-act="delSec:' + s.id + '">Schnitt löschen</button></div>';
  return h;
}
function panel3D() {
  let h = '<div class="card"><h3>Räume in 3D</h3><div class="list rl">';
  P.floors.forEach(f => { const rs = P.rooms.filter(r => r.floor === f.id); if (!rs.length) return;
  if (P.floors.length > 1) h += '<div class="note" style="margin:8px 0 2px"><b>' + esc(f.name) + '</b> · ' + fmt(f.elev || 0, 2) + ' m</div>';
  rs.forEach(r => {
    const sol = solveRoom(r);
    h += '<div class="it' + (r.id === UI.room ? ' sel' : '') + '"><button class="eye' + (r.hidden ? ' off' : '') + '" data-act="hide:' + r.id + '">' + (r.hidden ? EYE_OFF : EYE) + '</button><span class="k">' + esc(r.name) + '</span><span class="m">' + fmt(sol.area, 2) + ' m² · ' + fmt(roomMaxH(r), 2) + ' m</span></div>';
  }); });
  h += '</div><div class="note">Auge antippen blendet einen Raum im Grundriss und in 3D aus. Bearbeitet wird im Grundriss und in den Schnitten.</div></div>';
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
  if (f.kind === 'len' && !(v > 0 && v < 100)) { toast(v >= 100 ? 'Bitte in Metern eingeben, z. B. 3,455' : 'Bitte eine Länge größer 0 eingeben'); renderAll(); return; }
  if (f.kind === 'ang') {
    const isCorner = path.startsWith('c:'), isDormer = /ga$/.test(path);
    if (isCorner ? !(v > 0 && v < 360) : isDormer ? !(v >= 0 && v < 60) : !(v > 0 && v < 90)) { toast('Winkel außerhalb des sinnvollen Bereichs'); renderAll(); return; }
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
  const rm = t.closest('[data-room]'); if (rm) { UI.room = rm.dataset.room; UI.sel = null; UI.roomList = false; renderAll(); return; }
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
  if (t.dataset.act && t.dataset.act.startsWith('sg:')) { doAct(t.dataset.act); return; }
  if (t.dataset.in === 'noteText') { const nt = P.notes.find(n => n.id === UI.note); if (nt) { if (t.value.trim()) nt.text = t.value; else { P.notes = P.notes.filter(n => n !== nt); UI.note = null; } commit(); renderAll(); } return; }
  if (!t.dataset.in || !r) return;
  const k = t.dataset.in;
  if (k === 'name') { r.name = t.value.trim() || r.name; commit(); renderAll(); }
  else if (k === 'nr') { r.nr = t.value.trim(); commit(); }
  else if (k === 'wallT') {
    const v = parseNum(t.value), i = +t.dataset.i;
    if (v === null) r.walls[i].t = null; else if (v > 0 && v < 2) r.walls[i].t = v; else { toast('Wandstärke in Metern, z. B. 0,24'); renderPanel(); return; }
    commit(); renderAll();
  } else if (k === 'dockE') {
    const v = parseNum(t.value);
    if (r.dock && v != null && !isNaN(v) && Math.abs(v) < 100) { r.dock.e = v; commit(); renderAll(); } else { toast('Versatz in Metern, z. B. 0,5 oder -1,2'); renderPanel(); }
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
  if (k === 'desel') { UI.sel = null; renderAll(); return; }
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
  if (k === 'otype') { const o = r.openings.find(z => z.id === UI.sel.id); if (o) { o.type = x; commit(); renderAll(); } return; }
  if (k === 'oswing' || k === 'odin') {
    const o = r.openings.find(z => z.id === UI.sel.id); if (!o) return;
    if (k === 'oswing') o.swing = x;
    else if (doorDin(r, o) !== x) o.hinge = (o.hinge || 'a') === 'a' ? 'b' : 'a';
    commit(); renderAll(); return;
  }
  if (k === 'oref') {
    const o = r.openings.find(z => z.id === UI.sel.id); if (!o) return;
    const sp = openingSpan(r, o);
    if (o.pos.ref && mv(o.pos.d) != null) {
      if (o.pos.ref !== x) { o.pos = {ref: x, d: M(x === 'a' ? sp.s0 : sp.g.L - sp.s1, o.pos.d.src)}; toast('Abstand auf Ecke ' + refLetter(r, o.wall, x) + ' umgerechnet'); }
    } else o.prefRef = x;
    commit(); renderAll(); return;
  }
  if (k === 'delOp') {
    r.openings = r.openings.filter(o => o.id !== x);
    if (r.dock && r.dock.door === x) r.dock.door = null;
    P.rooms.forEach(c => { if (c.dock && c.dock.to === r.id) { const lo = c.openings.find(o => o.link === x); if (lo) { rebaseSketch(c); c.openings = c.openings.filter(o => o !== lo); if (c.dock.door === lo.id) c.dock.door = null; } } });
    UI.sel = null; commit(); renderAll(); return;
  }
  if (k === 'delDiag') { r.diags = r.diags.filter(o => o.id !== x); UI.sel = null; commit(); renderAll(); return; }
  if (k === 'delSec') {
    if (!(await ask('Schnitt löschen?', 'Löschen'))) return;
    r.sections = r.sections.filter(o => o.id !== x); UI.sel = null; if (UI.view === 'sec:' + x) UI.view = 'plan'; commit(); renderAll(); return;
  }
  if (k === 'addBeam') {
    const s = secOf(), ln = s && sectionLine(r, s); if (!ln) return;
    const pr = sectionProfile(r, s, ln.W), sv = pr[x], b = EST.beamB, W = ln.W;
    let z = Math.min(Math.max(pr.maxZ - 0.3, 1.9), 2.3);
    if (sv.on && z <= sv.hk + 0.2) z = sv.hk + Math.min(0.5, (pr.maxZ - sv.hk) / 2);
    let x0 = sv.on ? (z + 0.05 - sv.hk) / Math.tan(clamp(sv.a, 3, 85) * DEG) : W / 4;
    x0 = clamp(x0, 0.1, Math.max(0.1, W / 2 - b));
    const bm = {id: uid(), side: x, x: null, b: null, z: null, xE: Math.round(x0 * 100) / 100, bE: b, zE: Math.round(z * 100) / 100};
    s.beams = s.beams || []; s.beams.push(bm);
    UI.active = 's:' + r.id + ':' + s.id + ':B' + bm.id + '_z';
    commit(); renderAll(); toast(beamName(s, bm) + ' angelegt: Unterkante messen, dann Abstand von der Wand und Breite. Oder im Schnitt die Kreise ziehen.'); return;
  }
  if (k === 'delBeam') {
    const s = secOf(); if (!s) return;
    s.beams = (s.beams || []).filter(q => q.id !== x);
    if (UI.active && UI.active.includes(':B' + x + '_')) UI.active = null;
    commit(); renderAll(); return;
  }
  if (k === 'son') { const s = secOf(); if (s) { s[x].on = y === '1'; commit(); renderAll(); } return; }
  if (k === 'sg') { const s = secOf(); if (s) { s[x].g = !s[x].g; commit(); renderAll(); } return; }
  if (k === 'sref') {
    const s = secOf(); if (!s) return;
    const ln = sectionLine(r, s);
    if (s.pos.ref && mv(s.pos.d) != null && s.pos.ref !== x && ln) s.pos = {ref: x, d: M(x === 'a' ? ln.pos : ln.g.L - ln.pos, s.pos.d.src)};
    else if (!s.pos.ref) s.prefRef = x;
    commit(); renderAll(); return;
  }
}
