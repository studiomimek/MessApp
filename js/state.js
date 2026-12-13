/* MessApp – Zustand, Verlauf (Rückgängig) und Speichern
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   7  Zustand, Verlauf (Rückgängig) und Speichern
   ========================================================= */
let P = null;                 // aktuelles Projekt
const UI = {
  view: 'plan',               // 'plan' | 'sec:<id>' | '3d'
  tool: 'select',
  room: null,                 // gewählter Raum (id)
  sel: null,                  // {kind:'wall'|'corner'|'opening'|'diag'|'section', i|id}
  active: null,               // Ziel für den nächsten Messwert (Feldpfad)
  editing: null,              // Feldpfad mit offener Handeingabe
  chip: null,                 // gewählter Wert aus der Ablage
  panelOpen: true,
  unfold: {walls: true},       // aufgeklappte Listen in der Seitenleiste
  floor: null,                 // bearbeitetes Geschoss (id)
  overlay: null,               // halbtransparent eingeblendetes Geschoss (id)
  noteMode: 'pen',
  note: null,                  // gewählte Notiz (id)
};
const LS_KEY = 'messapp.project.v1', LS_BAK = 'messapp.backup.';
let hist = [], hi = -1, saveT = null, lastBackup = 0;

function commit(label) {
  P.modified = new Date().toISOString();
  const s = JSON.stringify(P);
  if (hi >= 0 && hist[hi] === s) return;
  hist = hist.slice(0, hi + 1); hist.push(s);
  if (hist.length > 200) hist.shift();
  hi = hist.length - 1;
  scheduleSave();
  updateUndo();
}
function undo() { if (hi > 0) { hi--; P = JSON.parse(hist[hi]); afterRestore(); toast('Rückgängig'); } }
function redo() { if (hi < hist.length - 1) { hi++; P = JSON.parse(hist[hi]); afterRestore(); toast('Wiederholt'); } }
function afterRestore() {
  if (UI.room && !roomById(UI.room)) UI.room = null;
  validateSel(); scheduleSave(); updateUndo(); renderAll();
}
function updateUndo() { $('#bUndo').disabled = hi <= 0; $('#bRedo').disabled = hi >= hist.length - 1; }
function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(saveLocal, 400); }
function saveLocal() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(P));
    if (Date.now() - lastBackup > 10 * 60 * 1000 && P.rooms.length) { backup(); lastBackup = Date.now(); }
  } catch (e) { toast('Speichern im Browser fehlgeschlagen: ' + e.message); }
}
function backup() {
  try {
    for (let i = 2; i >= 1; i--) { const v = localStorage.getItem(LS_BAK + i); if (v) localStorage.setItem(LS_BAK + (i + 1), v); }
    localStorage.setItem(LS_BAK + 1, JSON.stringify(P));
  } catch (_) {}
}
function loadLocal() {
  try { const s = localStorage.getItem(LS_KEY); if (s) return migrate(JSON.parse(s)); } catch (e) { console.warn(e); }
  return null;
}
// Ältere Projekte: Gauben-Höhen standen im Schnitt; jetzt gehören sie zur Gaube im Grundriss
function migrateDormers() {
  P.rooms.forEach(r => r.sections.forEach(s => {
    const ln = sectionLine(r, s);
    ['L', 'R'].forEach(k => {
      const sd = s[k]; if (!sd.g) return;
      const o = sectionDormer(r, s, ln, k); if (!o) return;
      if (!o.gh && sd.gh) o.gh = sd.gh;
      if (!o.ga && sd.ga) o.ga = sd.ga;
      sd.g = false; sd.gh = null; sd.ga = null;
    });
  }));
}
function setProject(p, keepHist) {
  P = p;
  solveCache.clear();
  try { migrateDormers(); } catch (e) { console.warn(e); }
  UI.room = P.rooms.length ? P.rooms[P.rooms.length - 1].id : null;
  const fr = roomById(UI.room);
  UI.floor = (P.ui && P.floors.some(f => f.id === P.ui.floor) && P.ui.floor) || (fr ? fr.floor : P.floors[0].id);
  UI.overlay = P.ui && P.floors.some(f => f.id === P.ui.overlay) ? P.ui.overlay : null;
  if (fr && fr.floor !== UI.floor) { const x = P.rooms.filter(q => q.floor === UI.floor); UI.room = x.length ? x[x.length - 1].id : null; }
  UI.sel = null; UI.active = null; UI.view = 'plan'; UI.editing = null;
  if (!keepHist) { hist = [JSON.stringify(P)]; hi = 0; }
  solveCache.clear();
  saveLocal(); updateUndo();
}
function validateSel() {
  if (!P.floors.some(f => f.id === UI.floor)) UI.floor = P.floors[0].id;
  if (UI.overlay && (!P.floors.some(f => f.id === UI.overlay) || UI.overlay === UI.floor)) UI.overlay = null;
  if (UI.note && !P.notes.some(n => n.id === UI.note && n.floor === UI.floor)) UI.note = null;
  if (UI.room && roomById(UI.room) && roomById(UI.room).floor !== UI.floor) UI.room = null;
  if (!UI.room) { const x = P.rooms.filter(q => q.floor === UI.floor && !q.hidden); if (x.length) UI.room = x[x.length - 1].id; }
  const r = roomById(UI.room);
  if (!r) { UI.sel = null; UI.active = null; }
  else if (UI.sel) {
    const s = UI.sel;
    if ((s.kind === 'wall' || s.kind === 'corner') && s.i >= r.sketch.length) UI.sel = null;
    if (s.kind === 'opening' && !r.openings.find(o => o.id === s.id)) UI.sel = null;
    if (s.kind === 'diag' && !r.diags.find(o => o.id === s.id)) UI.sel = null;
    if (s.kind === 'section' && !r.sections.find(o => o.id === s.id)) UI.sel = null;
  }
  if (UI.active && !field(UI.active)) UI.active = null;
  if (UI.view.startsWith('sec:') && !findSection(UI.view.slice(4))) UI.view = 'plan';
}
function findSection(id) {
  for (const r of P.rooms) { const s = r.sections.find(x => x.id === id); if (s) return {r, s}; }
  return null;
}
