/* MessApp – Werkzeuge, Aktionsleiste, Reiter
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   12  Werkzeuge, Reiter, Seitenleiste
   ========================================================= */
const IC = {
  select: '<path d="M6 3l12 9-6 1.2L9.5 20z"/>',
  sketch: '<path d="M4 18c3-6 5 2 8-4s5-2 8-8"/><path d="M3 21h4"/>',
  corners: '<path d="M5 19V6h9v6h5v7z"/><circle cx="5" cy="6" r="1.6"/><circle cx="14" cy="6" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
  door: '<path d="M4 20h16M6 20V6M6 6l9 3v11"/><path d="M6 6a12 12 0 0 1 12 12" stroke-dasharray="2 2"/>',
  window: '<rect x="4" y="5" width="16" height="14"/><path d="M12 5v14M4 12h16"/>',
  dormer: '<path d="M3 19l9-12 9 12"/><path d="M9 15h6v4H9z"/>',
  diag: '<rect x="4" y="5" width="16" height="14"/><path d="M4 19L20 5" stroke-dasharray="3 2"/>',
  section: '<path d="M3 12h18" stroke-dasharray="6 2 1 2"/><path d="M5 12V7M19 12V7M3 9l2-2 2 2M17 9l2-2 2 2"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  note: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/><path d="M13 20h7"/>',
  beam: '<path d="M3 9l18 0M3 13l18 0"/><path d="M3 9v4M21 9v4"/><path d="M6 13l3-4M10 13l3-4M14 13l3-4" stroke-width="1.1"/><path d="M4 19h16" stroke-dasharray="4 2 1 2"/>',
  part: '<rect x="4" y="4" width="7" height="7"/><path d="M4 4l7 7M11 4l-7 7" stroke-width="1.1"/><path d="M14 20V13h7"/><path d="M14 13l7 7" stroke-dasharray="2 2"/>',
  snap: '<path d="M6 4v7a6 6 0 0 0 12 0V4"/><path d="M6 4h3v7a3 3 0 0 0 6 0V4h3"/><path d="M6 8h3M15 8h3"/>',
};
const TOOLS = [['select', 'Auswahl'], ['sketch', 'Skizze'], ['corners', 'Ecken'], ['rect', 'Rechteck'], '-', ['door', 'Tür'], ['window', 'Fenster'], ['dormer', 'Gaube'], ['beam', 'Balken'], ['part', 'Einbau'], '-', ['diag', 'Diagonale'], ['section', 'Schnitt'], ['note', 'Notiz'], '-', ['snap', 'Fang']];
const svgI = k => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + IC[k] + '</svg>';

// Grundriss: alle Werkzeuge; Schnitt: Auswahl, Notiz, Fang; 3D: keine
const SEC_TOOLS = ['select', 'door', 'window', 'dormer', 'beam', 'note', 'photo', 'snap'];   // im Schnitt anlegen wie im Grundriss
function renderTools() {
  if (pvOpen()) { pvRenderTools(); return; }   // [Fotos]
  const plan = UI.view === 'plan', sec = UI.view.startsWith('sec:'), show = plan || sec;
  const tl = $('#tools'), was = tl.classList.contains('hide');
  tl.classList.toggle('hide', !show);
  if (was === show) setTimeout(resize, 0);
  let lastHr = true;
  $('#tools').innerHTML = TOOLS.map(t => {
    if (t === '-') { if (lastHr) return ''; lastHr = true; return '<hr>'; }
    if (!plan && !SEC_TOOLS.includes(t[0])) return '';
    lastHr = false;
    if (t[0] === 'snap') return '<button data-tool="snap" class="tg' + (P.settings.snap ? ' on' : '') + '" title="Fang: Raster und 45°-Winkel">' + svgI('snap') + (P.settings.snap ? 'Fang an' : 'Fang aus') + '</button>';
    return '<button data-tool="' + t[0] + '" class="' + (UI.tool === t[0] ? 'on' : '') + '">' + svgI(t[0]) + t[1] + '</button>';
  }).join('');
}
function setTool(t) {
  if (t === 'photo') { pickPhotos(); return; }   // [Fotos] öffnet Kamera/Mediathek
  if (t === 'fit') { if (UI.view === 'plan') fitPlan(); else if (UI.view === '3d') fit3D(); else delete SV[UI.view.slice(4)]; draw(); return; }
  if (t === 'snap') { P.settings.snap = !P.settings.snap; scheduleSave(); renderTools(); toast(P.settings.snap ? 'Fang an: Raster und 45°-Winkel' : 'Fang aus: frei zeichnen'); return; }
  if (TOOLSTATE && TOOLSTATE.kind === 'corners' && TOOLSTATE.pts.length >= 3 && t !== 'corners') finishCorners();
  if (TOOLSTATE && TOOLSTATE.kind === 'pwall' && TOOLSTATE.pts.length >= 2 && t !== 'part') finishPartWall(true);
  UI.tool = t; TOOLSTATE = null; UI.notesSel = []; if (t !== 'select') UI.msel = [];
  const hints = {sketch: 'Umriss des Raums grob zeichnen', corners: 'Ecken nacheinander antippen, zum Schließen die erste Ecke antippen', rect: 'Rechteck aufziehen',
    door: 'Auf die Wand tippen, wo die Tür ist', window: 'Auf die Wand tippen, wo das Fenster ist', dormer: 'Auf die Wand tippen, wo die Gaube ist',
    diag: 'Erste Ecke antippen, dann die gegenüberliegende', section: 'Linie quer durch den Raum ziehen, von der Wand mit der Schräge aus',
    note: 'Notizen frei zeichnen. Unten auf Text, Radierer oder Wählen (Rechteck) umschalten', beam: 'Unten Pfette oder Kehlbalken wählen, dann in den Raum tippen (Pfette: neben die Wand, zu der sie parallel läuft)',
    part: 'Wand: Anfang und jeden Knick antippen, letzten Punkt nochmal antippen = fertig. Stütze, Schräge, Bodenöffnung, Objekt: Art unten wählen, in den Raum tippen', 
    dock: 'Jetzt die Wand des Nachbarraums antippen, an die dieser Raum grenzt', movefloor: 'Ziehen verschiebt alle Räume und Notizen dieses Geschosses'};
  if (UI.view.startsWith('sec:')) Object.assign(hints, {door: 'Auf die linke oder rechte Wand tippen: die Tür kommt dorthin, wo der Schnitt die Wand trifft',
    window: 'Auf die linke oder rechte Wand tippen: das Fenster kommt dorthin, wo der Schnitt die Wand trifft. Auf die Dachschräge tippen: Dachflächenfenster', dormer: 'Auf die Seite mit der Schräge tippen: die Gaube kommt an diese Wand, an die Stelle des Schnitts',
    beam: 'Unten Pfette oder Kehlbalken wählen, dann dorthin tippen, wo die Unterkante im Schnitt sitzt', note: 'Notizen im Schnitt zeichnen. Unten auf Text, Radierer oder Wählen umschalten'});
  if (t === 'note' && !UI.noteMode) UI.noteMode = 'pen';
  const h = $('#hint'); h.textContent = hints[t] || ''; h.classList.toggle('on', !!hints[t] && UI.view !== '3d');
  renderTools(); renderActbar(); draw();
}
function renderTabs() {
  if (pvOpen()) { pvRenderTabs(); return; }   // [Fotos]
  // Grundriss und 3D stehen fest vorn, danach nur die Schnitte des gewählten Raums
  const tabs = [['plan', 'Grundriss'], ['3d', '3D']];
  const r = roomById(UI.room);
  if (r) r.sections.forEach(s => tabs.push(['sec:' + s.id, s.name, SEC_COLORS[sectionIndex(s) % SEC_COLORS.length]]));
  $('#tabs').innerHTML = tabs.map(t => '<button data-view="' + t[0] + '" class="' + (UI.view === t[0] ? 'on' : '') + '">' + (t[2] ? '<span class="dot" style="background:' + t[2] + '"></span>' : '') + esc(t[1]) + '</button>').join('');
}
function setView(v) {
  closePhotoView(true);   // [Fotos]
  if (UI.view !== v) { UI.ssel = null; UI.note = null; UI.notesSel = []; UI.msel = []; }
  UI.view = v; UI.editing = null; TOOLSTATE = null;
  if (typeof closeQE === 'function') closeQE();
  if (v.startsWith('sec:') && !SEC_TOOLS.includes(UI.tool)) UI.tool = 'select';
  if (v.startsWith('sec:')) { const f = findSection(v.slice(4)); if (f) { UI.room = f.r.id; UI.sel = {kind: 'section', id: f.s.id}; } }
  if (v === '3d') { const sig = visRooms().map(r => r.id).join(','); if (!(CAM.keep && CAM.sig === sig)) fit3D(); CAM.sig = sig; CAM.keep = false; }   // nach Sprung aus 3D: gleiche Ansicht
  $('#hint').classList.toggle('on', v !== '3d' && !!$('#hint').textContent && UI.tool !== 'select');
  renderAll();
}
function renderActbar() {
  const a = $('#actbar');
  if (UI.view === 'plan' && UI.tool === 'corners' && TOOLSTATE && TOOLSTATE.kind === 'corners' && TOOLSTATE.pts.length) {
    a.innerHTML = '<button data-ab="undo">Letzte Ecke weg</button><button data-ab="cancel">Abbrechen</button>' + (TOOLSTATE.pts.length >= 3 ? '<button class="pri" data-ab="done">Fertig (' + TOOLSTATE.pts.length + ' Ecken)</button>' : '');
    a.classList.add('on');
  } else if (UI.view !== '3d' && UI.tool === 'note') {
    const nm = UI.noteMode || 'pen', ns = (UI.notesSel || []).length;
    a.innerHTML = '<button data-ab="pen" class="' + (nm === 'pen' ? 'pri' : '') + '">✎ Stift</button><button data-ab="text" class="' + (nm === 'text' ? 'pri' : '') + '">T Text</button><button data-ab="erase" class="' + (nm === 'erase' ? 'pri' : '') + '">⌫ Radierer</button><button data-ab="box" class="' + (nm === 'box' ? 'pri' : '') + '">⬚ Wählen</button>' +
      (nm === 'box' && ns ? '<button data-ab="nsDel">' + ns + ' löschen</button><button data-ab="nsClear">Auswahl aufheben</button>' : '') +
      (nm !== 'box' && floorNotes().length ? '<button data-ab="noteClear">Alle löschen</button>' : '');
    a.classList.add('on');
  } else if (UI.view === 'plan' && UI.tool === 'part') {   // Einbau: Art wählen; Wand als Linienzug
    const pk = UI.partKind || 'wall', T = TOOLSTATE && TOOLSTATE.kind === 'pwall' ? TOOLSTATE : null;
    a.innerHTML = T ? '<button data-ab="undo">Letzten Punkt weg</button><button data-ab="cancel">Abbrechen</button>' + (T.pts.length >= 2 ? '<button class="pri" data-ab="pwdone">Fertig (' + (T.pts.length - 1) + ' Stück' + (T.pts.length > 2 ? 'e' : '') + ')</button>' : '')
      : Object.keys(PART_KINDS).map(k => '<button data-ab="pk:' + k + '" class="' + (pk === k ? 'pri' : '') + '">' + PART_KINDS[k] + '</button>').join('');
    a.classList.add('on');
  } else if (UI.view !== '3d' && UI.tool === 'beam') {   // Balken: Pfette (parallel zur Wand) oder Kehlbalken (quer)
    const bk = UI.beamKind || 'pf';
    a.innerHTML = '<button data-ab="bk:pf" class="' + (bk === 'pf' ? 'pri' : '') + '">Pfette (parallel zur Wand)</button><button data-ab="bk:kb" class="' + (bk === 'kb' ? 'pri' : '') + '">Kehlbalken (quer durch den Raum)</button>';
    a.classList.add('on');
  } else if (UI.view === 'plan' && (UI.tool === 'dock' || UI.tool === 'movefloor')) {
    a.innerHTML = UI.tool === 'dock' ? '<button data-ab="toSelect">Abbrechen</button>' : '<button class="pri" data-ab="toSelect">Fertig</button>';
    a.classList.add('on');
  } else if (UI.view === 'plan' && UI.tool === 'diag' && TOOLSTATE && TOOLSTATE.a != null) {
    a.innerHTML = '<button data-ab="cancel">Abbrechen</button>'; a.classList.add('on');
  } else a.classList.remove('on');
}
function renderTarget() {
  const f = UI.active && field(UI.active);
  $('#target').classList.toggle('on', !!f);
  if (f) $('#targetLbl').textContent = f.label;
}
function renderInbox() {
  const el = $('#inbox');
  if (!P.inbox.length) { el.classList.remove('on'); el.innerHTML = ''; return; }
  el.classList.add('on');
  el.innerHTML = '<span class="lbl">Ablage</span>' + P.inbox.slice(-8).map(c => '<span class="chip' + (UI.chip === c.id ? ' on' : '') + '" data-chip="' + c.id + '"><b>' + fmtM(c.v) + '</b><small>' +
    new Date(c.at).toLocaleTimeString('de-DE', {hour: '2-digit', minute: '2-digit'}) + '</small><button class="x" data-chipdel="' + c.id + '">✕</button></span>').join('');
}
function renderAll() {
  validateSel();
  renderFloorBtn();
  renderTabs(); renderTools(); renderActbar(); renderPanel(); renderTarget(); renderInbox(); draw();
  if (pvOpen()) pvRenderBar();   // [Fotos]
}
function flashField(path) {
  const el = document.querySelector('.fld[data-path="' + path + '"]');
  if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
}
