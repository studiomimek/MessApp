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
  sel: null,                  // Grundriss: {kind:'wall'|'corner'|'opening'|'diag'|'section'|'beam'|'part'|'room', i|id}
  ssel: null,                 // Schnitt: {kind:'roof', wall} | {kind:'dormer'|'beam'|'opening', id} | {kind:'top'}
  active: null,               // Ziel für den nächsten Messwert (Feldpfad)
  editing: null,              // Feldpfad mit offener Handeingabe
  chip: null,                 // gewählter Wert aus der Ablage
  panelOpen: true,
  unfold: {walls: true},       // aufgeklappte Listen in der Seitenleiste
  floor: null,                 // bearbeitetes Geschoss (id)
  overlay: null,               // halbtransparent eingeblendetes Geschoss (id)
  noteMode: 'pen',
  note: null,                  // gewählte Notiz (id)
  notesSel: [],                // per Rechteck gewählte Notizen (ids)
  msel: [],                    // per Rahmen gewählte Ecken im Grundriss [{room, i}]
};
const LS_KEY = 'messapp.project.v1', LS_BAK = 'messapp.backup.';
let hist = [], hi = -1, saveT = null, lastBackup = 0;

function commit(label) {
  if (typeof syncDockDoors === 'function') try { syncDockDoors(); } catch (e) { console.warn(e); }   // gemeinsame Türen angedockter Räume
  P.modified = new Date().toISOString();
  const s = JSON.stringify(P);
  if (hi >= 0 && hist[hi] === s) return;
  hist = hist.slice(0, hi + 1); hist.push(s);
  if (hist.length > 200) hist.shift();
  hi = hist.length - 1;
  scheduleSave();
  updateUndo();
}
function undo() { if (typeof flushNotes === 'function') flushNotes(); if (hi > 0) { hi--; P = JSON.parse(hist[hi]); afterRestore(); toast('Rückgängig'); } }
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
      const sd = s[k]; if (!sd || !sd.g) return;
      const o = sectionDormer(r, s, ln, k); if (!o) return;
      if (!o.gh && sd.gh) o.gh = sd.gh;
      if (!o.ga && sd.ga) o.ga = sd.ga;
      sd.g = false; sd.gh = null; sd.ga = null;
    });
  }));
}
// Version 0.5: Dachwerte der Schnitte gehen an ihre Wände, Decke an den Raum, Pfetten an den Raum (mit Wand)
function migrateV5() {
  P.rooms.forEach(r => {
    r.beams = r.beams || []; r.parts = r.parts || [];
    r.sections.forEach(s => {
      if (!s.L && !s.R && s.top === undefined && !s.beams) return;
      const ln = sectionLine(r, s);
      [['L', s.wall], ['R', ln ? ln.wallEnd : null]].forEach(([k, w]) => {
        const sd = s[k]; if (!sd || w == null || !r.walls[w]) return;
        const score = x => x ? (mv(x.hk) != null) + (mv(x.a) != null) + (x.on ? 0.5 : 0) : -1;
        const cand = {on: !!sd.on, hk: sd.hk || null, a: sd.a || null, kinks: []};
        if (sd.hkE != null) cand.hkE = sd.hkE; if (sd.aE != null) cand.aE = sd.aE;
        if (score(cand) > score(r.walls[w].roof)) r.walls[w].roof = cand;
      });
      if (mv(s.top) != null) r.h = s.top;
      if (s.topE != null && r.hE == null) r.hE = s.topE;
      (s.beams || []).forEach(bm => r.beams.push({id: bm.id, wall: bm.side === 'R' && ln ? ln.wallEnd : s.wall, kind: 'Pfette', x: bm.x || null, b: bm.b || null, z: bm.z || null, xE: bm.xE, bE: bm.bE, zE: bm.zE}));
      delete s.L; delete s.R; delete s.top; delete s.topE; delete s.beams;
    });
  });
  P.version = FORMAT_VERSION;
}
function setProject(p, keepHist) {
  P = p;
  solveCache.clear();
  try { migrateDormers(); } catch (e) { console.warn(e); }
  try { migrateV5(); } catch (e) { console.warn(e); }
  UI.room = P.rooms.length ? P.rooms[P.rooms.length - 1].id : null;
  const fr = roomById(UI.room);
  UI.floor = (P.ui && P.floors.some(f => f.id === P.ui.floor) && P.ui.floor) || (fr ? fr.floor : P.floors[0].id);
  UI.overlay = P.ui && P.floors.some(f => f.id === P.ui.overlay) ? P.ui.overlay : null;
  if (fr && fr.floor !== UI.floor) { const x = P.rooms.filter(q => q.floor === UI.floor); UI.room = x.length ? x[x.length - 1].id : null; }
  UI.sel = null; UI.ssel = null; UI.notesSel = []; UI.msel = []; UI.active = null; UI.view = 'plan'; UI.editing = null;
  if (!keepHist) { hist = [JSON.stringify(P)]; hi = 0; }
  solveCache.clear();
  saveLocal(); updateUndo();
}
function validateSel() {
  UI.msel = (UI.msel || []).filter(m => { const r = roomById(m.room); return r && r.floor === UI.floor && m.i < r.sketch.length; });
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
    if (s.kind === 'beam' && !(r.beams || []).find(o => o.id === s.id)) UI.sel = null;
    if (s.kind === 'part' && !(r.parts || []).find(o => o.id === s.id)) UI.sel = null;
  }
  if (UI.ssel) {
    const f = UI.view.startsWith('sec:') && findSection(UI.view.slice(4)), q = UI.ssel, rr = f && f.r;
    if (!rr || (q.kind === 'roof' && !(q.wall < rr.walls.length)) || ((q.kind === 'dormer' || q.kind === 'opening') && !rr.openings.find(o => o.id === q.id)) || (q.kind === 'beam' && !(rr.beams || []).find(o => o.id === q.id)) || (q.kind === 'part' && !(rr.parts || []).find(o => o.id === q.id))) UI.ssel = null;
  }
  if (UI.notesSel.length) { const ids = new Set(floorNotes().map(n => n.id)); UI.notesSel = UI.notesSel.filter(id => ids.has(id)); }
  if (UI.active && !field(UI.active)) UI.active = null;
  if (UI.view.startsWith('sec:') && !findSection(UI.view.slice(4))) UI.view = 'plan';
}
function findSection(id) {
  for (const r of P.rooms) { const s = r.sections.find(x => x.id === id); if (s) return {r, s}; }
  return null;
}
