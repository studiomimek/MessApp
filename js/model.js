/* MessApp – Datenmodell: Projekt, Geschoss, Raum, Wand, Öffnung, Schnitt
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   3  Datenmodell
   ========================================================= */
const DEFAULTS = {decimals: 3, wallT: 0.24, roofT: 0.30, ceilT: 0.20, roomH: 2.50, sound: true, autoConnect: true, keepAwake: true, measRef: 'back', snap: true, snapGhost: true, heightLines: true};
const EST = {door: [0.885, 2.01, 0], window: [1.01, 1.26, 0.88], dormer: [1.6, 1.4, 0], roofwin: [0.78, 1.18, 1.0], hk: 1.0, slope: 45, gh: 2.1, ga: 0, beamB: 0.24, beamH: 0.2, kehlB: 0.12, kehlH: 0.18};
const TYPES = {door: 'Tür', window: 'Fenster', dormer: 'Gaube', roofwin: 'Dachfenster'};
const SEC_COLORS = ['#7b3fe4', '#e0312b', '#0b8f5a', '#e08a00', '#1f6fd1', '#c2255c'];
const DORMER_COL = '#a0522d';   // Gauben: eigene Farbe (nicht wie ein Schnitt)

function newProject() {
  const fl = {id: uid(), name: 'DG', elev: 0};
  return {format: 'messapp', version: FORMAT_VERSION, id: uid(), name: 'Aufmaß', created: new Date().toISOString(), modified: new Date().toISOString(),
    settings: Object.assign({}, DEFAULTS), floors: [fl], rooms: [], notes: [], inbox: [], view: null};
}
function migrate(p) {
  if (!p || p.format !== 'messapp') throw new Error('Keine MessApp-Projektdatei');
  if (p.version > FORMAT_VERSION) throw new Error('Die Datei stammt aus einer neueren App-Version (' + p.version + ')');
  p.settings = Object.assign({}, DEFAULTS, p.settings || {});
  p.floors = p.floors && p.floors.length ? p.floors : [{id: uid(), name: 'DG', elev: 0}];
  p.rooms = p.rooms || []; p.inbox = p.inbox || []; p.notes = p.notes || [];
  p.rooms.forEach(r => {
    r.diags = r.diags || []; r.openings = r.openings || []; r.sections = r.sections || []; r.beams = r.beams || []; r.parts = r.parts || [];
    r.walls.forEach(w => { if (w.roof) w.roof.kinks = w.roof.kinks || []; });
    r.openings.forEach(o => { if (o.type === 'dormer') o.kinks = o.kinks || []; });
  });
  return p;
}
function newRoom(sketch) {
  const n = sketch.length;
  const r = {id: uid(), name: 'Raum ' + (P.rooms.length + 1), nr: '', use: '', floor: (typeof UI !== 'undefined' && UI.floor) || P.floors[0].id, h: null,
    sketch, walls: [], corners: [], diags: [], openings: [], sections: [], beams: [], parts: []};
  for (let i = 0; i < n; i++) { r.walls.push({len: null, t: null}); r.corners.push({mode: 'auto', ang: null}); }
  return r;
}
const M = (v, src) => ({v, src: src || 'hand', at: Date.now()});
const mv = m => (m && isFinite(m.v)) ? m.v : null;
const roomById = id => P.rooms.find(r => r.id === id) || null;
// Wandstärke: bei angedockten Wänden die eingetragene Stärke zwischen den Räumen
function wallT(r, i) {
  if (r.dock && r.dock.wall === i) return dockT(r);
  const ch = P.rooms.find(c => c.dock && c.dock.to === r.id && c.dock.toWall === i);
  if (ch) return dockT(ch);
  return (r.walls[i] && r.walls[i].t != null) ? r.walls[i].t : P.settings.wallT;
}
const dockT = r => mv(r.dock.t) != null ? mv(r.dock.t) : (r.walls[r.dock.wall] && r.walls[r.dock.wall].t != null ? r.walls[r.dock.wall].t : P.settings.wallT);
const floorOf = r => P.floors.find(f => f.id === r.floor) || P.floors[0];
// Fußboden des Raums gegenüber dem Geschoss (ab 0.8, Splitlevel, Stufen): r.fz Betrag (Messwert), r.fzDn = tiefer
const roomDz = r => mv(r.fz) != null ? (r.fzDn ? -1 : 1) * mv(r.fz) : 0;
const roomZ0 = r => (floorOf(r).elev || 0) + roomDz(r);
const roomH = r => mv(r.h) != null ? mv(r.h) : P.settings.roomH;
const wallName = (r, i) => letter(i) + '–' + letter((i + 1) % r.sketch.length);
