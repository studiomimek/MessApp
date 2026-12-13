/* MessApp – Projektdatei, Einstellungen, Start
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   15  Projektdatei, Einstellungen, Start
   ========================================================= */
async function saveProjectFile() {
  const name = fileSafe(P.name) + '_' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.messapp.json';
  const ov = document.createElement('div'); ov.className = 'ov on';
  ov.innerHTML = '<div class="dlg"><h2><span>Projektdatei sichern</span><button class="close">✕</button></h2><div class="note">Enthält alle Räume und Messwerte. Damit lässt sich das Projekt später wieder öffnen oder auf ein anderes Gerät bringen.</div><div class="btns" id="pfOut"></div></div>';
  ov.querySelector('.close').onclick = () => ov.remove();
  document.body.appendChild(ov);
  offerFile(ov.querySelector('#pfOut'), await projectFileJson(), name, 'application/json');   // [Fotos] Bilder kommen mit in die Datei
}
function openProjectFile(file) {
  const rd = new FileReader();
  rd.onload = async () => {
    try {
      const p = migrate(JSON.parse(rd.result));
      if (P.rooms.length && !(await ask('Aktuelles Projekt „' + P.name + '“ durch „' + p.name + '“ ersetzen? Das aktuelle wird vorher als Sicherung im Browser abgelegt.', 'Öffnen'))) return;
      const nPh = await importPhotoData(p);   // [Fotos] Bilder aus der Datei in den Browser-Speicher
      backup(); setProject(p); fitPlan(); renderAll(); toast('Projekt „' + p.name + '“ geöffnet' + (nPh ? ' (' + nPh + ' Fotos)' : ''));
    } catch (e) { toast('Datei nicht lesbar: ' + e.message); }
  };
  rd.readAsText(file);
}
function openSettings() {
  openOv('#ovSettings');
  $('#sName').value = P.name; $('#sFloor').value = (P.floors.find(f => f.id === UI.floor) || P.floors[0]).name;
  $('#sWallT').value = fmt(P.settings.wallT, 3); $('#sRoomH').value = fmt(P.settings.roomH, 2); $('#sRoofT').value = fmt(P.settings.roofT, 3);
  $('#sSound').checked = P.settings.sound; $('#sAuto').checked = P.settings.autoConnect; $('#sAwake').checked = P.settings.keepAwake; $('#sHL').checked = P.settings.heightLines !== false;
  document.querySelectorAll('#sDec button').forEach(b => b.classList.toggle('on', +b.dataset.v === P.settings.decimals));
  document.querySelectorAll('#sRef button').forEach(b => b.classList.toggle('on', b.dataset.v === P.settings.measRef));
}
function applySettings() {
  const wt = parseNum($('#sWallT').value), rh = parseNum($('#sRoomH').value);
  P.name = $('#sName').value.trim() || P.name;
  { const cf = P.floors.find(f => f.id === UI.floor) || P.floors[0]; cf.name = $('#sFloor').value.trim() || cf.name; }
  if (wt > 0 && wt < 2) P.settings.wallT = wt;
  if (rh > 1 && rh < 10) P.settings.roomH = rh;
  { const rt = parseNum($('#sRoofT').value); if (rt >= 0 && rt < 2) P.settings.roofT = rt; }
  const dec = document.querySelector('#sDec button.on'); if (dec) P.settings.decimals = +dec.dataset.v;
  const ref = document.querySelector('#sRef button.on'); if (ref) P.settings.measRef = ref.dataset.v;
  P.settings.sound = $('#sSound').checked; P.settings.autoConnect = $('#sAuto').checked; P.settings.keepAwake = $('#sAwake').checked; P.settings.heightLines = $('#sHL').checked;
  commit(); closeOv(); renderAll();
}

function init() {
  $('#verLbl').textContent = 'Version ' + APP_VERSION;
  // beim Wechsel in eine andere App sofort speichern
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && P) { clearTimeout(saveT); saveLocal(); } });
  window.addEventListener('pagehide', () => { if (P) { clearTimeout(saveT); saveLocal(); } });
  // Kopfleiste
  $('#bMenu').onclick = () => openOv('#ovMenu');
  $('#bUndo').onclick = undo; $('#bRedo').onclick = redo;
  $('#laserPill').onclick = () => Laser.tap();
  $('#bMeasure').onclick = () => Laser.measure();
  $('#bFit').onclick = () => setTool('fit');
  $('#pname').onclick = openFloors;
  $('#ovFloors').addEventListener('click', onFloorsClick);
  $('#ovFloors').addEventListener('change', onFloorsChange);
  $('#bPanel').onclick = () => { UI.panelOpen = !UI.panelOpen; renderPanel(); setTimeout(resize, 0); };
  $('#tabs').onclick = e => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); };
  $('#tools').onclick = e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); };
  $('#actbar').onclick = e => {
    const b = e.target.closest('[data-ab]'); if (!b) return;
    if (b.dataset.ab === 'done') finishCorners();
    if (b.dataset.ab === 'pwdone') finishPartWall();
    if (b.dataset.ab === 'undo' && TOOLSTATE && TOOLSTATE.pts) { TOOLSTATE.pts.pop(); if (!TOOLSTATE.pts.length) TOOLSTATE = null; }
    if (b.dataset.ab === 'cancel') TOOLSTATE = null;
    if (['pen', 'erase', 'text', 'box'].includes(b.dataset.ab)) { UI.noteMode = b.dataset.ab; UI.notesSel = []; if (b.dataset.ab === 'box') toast('Rechteck um die Notizen ziehen, dann im Rahmen ziehen zum Verschieben'); }
    if (b.dataset.ab === 'nsClear') UI.notesSel = [];
    if (b.dataset.ab === 'nsDel') { const ids = new Set(UI.notesSel); P.notes = P.notes.filter(nt => !ids.has(nt.id)); toast(ids.size + ' Notiz' + (ids.size > 1 ? 'en' : '') + ' gelöscht'); UI.notesSel = []; commit(); }
    if (b.dataset.ab === 'toSelect') { setTool('select'); return; }
    if (b.dataset.ab.startsWith('bk:')) { UI.beamKind = b.dataset.ab.slice(3); toast(UI.beamKind === 'kb' ? 'Kehlbalken: in den Raum tippen, wo er liegt (läuft quer zur nächsten Wand mit Schräge)' : 'Pfette: neben die Wand tippen, zu der sie parallel läuft'); }
    if (b.dataset.ab.startsWith('pk:') && typeof setPartKind === 'function') setPartKind(b.dataset.ab.slice(3));
    if (b.dataset.ab === 'noteClear') { const ids = new Set(floorNotes().map(n => n.id)); ask('Alle ' + ids.size + ' Notizen ' + (UI.view.startsWith('sec:') ? 'in diesem Schnitt' : 'in diesem Geschoss') + ' löschen?', 'Löschen').then(ok => { if (ok) { P.notes = P.notes.filter(nt => !ids.has(nt.id)); commit(); renderActbar(); draw(); } }); return; }
    renderActbar(); draw();
  };
  $('#targetOff').onclick = () => { setActive(null); renderPanel(); draw(); };
  $('#targetSkip').onclick = () => {
    const a = UI.active; if (!a) return;
    const [k, rid, i] = a.split(':'), r = roomById(rid);
    let nx = nextField(a);
    if (k === 'w' && r) nx = 'w:' + rid + ':' + ((+i + 1) % r.walls.length);
    setActive(nx); renderPanel(); draw();
  };
  $('#inbox').onclick = e => {
    const del = e.target.closest('[data-chipdel]');
    if (del) { P.inbox = P.inbox.filter(c => c.id !== del.dataset.chipdel); if (UI.chip === del.dataset.chipdel) UI.chip = null; commit(); renderInbox(); return; }
    const c = e.target.closest('[data-chip]'); if (!c) return;
    if (UI.active && field(UI.active)) { useChip(c.dataset.chip, UI.active); return; }
    UI.chip = UI.chip === c.dataset.chip ? null : c.dataset.chip; renderInbox();
    if (UI.chip) toast('Jetzt eine Wand oder ein Feld antippen');
  };
  initQE();
  // Seitenleiste
  const pn = $('#panel');
  pn.addEventListener('click', onPanelClick);
  pn.addEventListener('change', onPanelChange);
  pn.addEventListener('keydown', e => {
    if (e.target.id !== 'edIn') return;
    if (e.key === 'Enter') { e.preventDefault(); const path = e.target.closest('[data-path]').dataset.path; commitEdit(path, e.target.value); }
    if (e.key === 'Escape') { UI.editing = null; renderPanel(); }
  });
  pn.addEventListener('focusout', e => {
    if (e.target.id !== 'edIn') return;
    const path = e.target.closest('[data-path]').dataset.path, val = e.target.value;
    setTimeout(() => { if (UI.editing === path) commitEdit(path, val); }, 150);
  });
  // Dialoge
  document.querySelectorAll('.ov').forEach(o => o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-close]')) o.classList.remove('on'); }));
  $('#mExport').onclick = openExport; $('#expGo').onclick = doExport;
  $('#mSave').onclick = () => { closeOv(); saveProjectFile(); };
  $('#mOpen').onclick = () => { closeOv(); $('#fileIn').click(); };
  $('#fileIn').onchange = e => { const f = e.target.files[0]; if (f) openProjectFile(f); e.target.value = ''; };
  $('#mNew').onclick = async () => {
    closeOv();
    if (P.rooms.length && !(await ask('Neues Projekt beginnen? Das aktuelle Projekt wird als Sicherung im Browser abgelegt. Besser vorher als Projektdatei sichern.', 'Neu beginnen'))) return;
    backup(); setProject(newProject()); fitPlan(); renderAll();
  };
  $('#mSettings').onclick = openSettings; $('#sOk').onclick = applySettings;
  ['#sDec', '#sRef'].forEach(id => $(id).onclick = e => { const b = e.target.closest('button'); if (b) $(id).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#mLog').onclick = openLog; $('#mHelp').onclick = () => openOv('#ovHelp');
  $('#logCopy').onclick = async () => {
    const txt = Laser.lines.join('\n');
    try { await navigator.clipboard.writeText(txt); toast('Protokoll kopiert'); }
    catch (_) { const el = $('#logTxt'); el.focus(); el.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (__) {} toast(ok ? 'Protokoll kopiert' : 'Text ist markiert: bitte „Kopieren“ wählen'); }
  };
  if (navigator.share) { $('#logShare').hidden = false; $('#logShare').onclick = () => navigator.share({title: 'MessApp Laser-Protokoll', text: Laser.lines.join('\n')}).catch(() => {}); }
  $('#logClear').onclick = () => { Laser.lines.length = 0; $('#logTxt').value = ''; };
  $('#logPick').onclick = () => { closeOv(); Laser.pick(true); };
  // Tastatur (Rechner)
  window.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    if (e.key === 'Escape') { TOOLSTATE = null; setTool('select'); }
    if (e.key === 'Enter' && TOOLSTATE && TOOLSTATE.kind === 'corners') finishCorners();
    if (e.key === 'Enter' && TOOLSTATE && TOOLSTATE.kind === 'pwall') finishPartWall();
  });
  window.addEventListener('resize', resize);
  document.addEventListener('gesturestart', e => e.preventDefault());

  setProject(loadLocal() || newProject());
  renderTools();
  resize(); fitPlan(); renderAll();
  Laser.updateLaserUI();
  Laser.log('MessApp ' + APP_VERSION + ' geladen · ' + navigator.userAgent);
  Laser.log('HTTPS: ' + (window.isSecureContext ? 'ja' : 'NEIN') + ' · Web Bluetooth: ' + (navigator.bluetooth ? 'verfügbar' : 'NICHT verfügbar'));
  if (!navigator.bluetooth) toast('Ohne Bluetooth: Maße von Hand eingeben. Für den Laser die Seite in Bluefy öffnen.');
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (_) {}
  Laser.auto();
}
init();
