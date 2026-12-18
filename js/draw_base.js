/* MessApp – drawing: canvas, view, shared drawing helpers
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md). */
'use strict';

/* =========================================================
   11  Drawing: plan, section, 3D
   ========================================================= */
const cv = $('#cv'), ctx = cv.getContext('2d');
// Separate layer for the pen stroke in progress: only the new piece is drawn, the drawing below stays as it is (smooth writing)
const ink = $('#ink'), ictx = ink ? ink.getContext('2d') : null;
let inkOn = false;
function inkClear() { if (!ictx) return; ictx.setTransform(1, 0, 0, 1, 0, 0); ictx.clearRect(0, 0, ink.width, ink.height); inkOn = false; }
function inkSeg(a, b, color, width) {
  if (!ictx) return false;
  ictx.setTransform(DPR, 0, 0, DPR, 0, 0); ictx.strokeStyle = color; ictx.lineWidth = width; ictx.lineCap = 'round'; ictx.lineJoin = 'round';
  ictx.beginPath(); ictx.moveTo(a[0], a[1]); ictx.lineTo(b[0], b[1]); ictx.stroke(); inkOn = true; return true;
}
function inkDot(p, color, width) {
  if (!ictx) return false;
  ictx.setTransform(DPR, 0, 0, DPR, 0, 0); ictx.fillStyle = color; ictx.beginPath(); ictx.arc(p[0], p[1], width / 2, 0, 7); ictx.fill(); inkOn = true; return true;
}
let CW = 0, CH = 0, DPR = 1, drawQueued = false;
const V = {s: 60, ox: 200, oy: 500};            // Plan: pixels per metre, origin
const SV = {};                                   // Section views: per section {s, ox, oy}
const CAM = {yaw: -2.2, pitch: 0.55, dist: 14, t: [0, 0, 1.2], init: false};
let TOOLSTATE = null;                            // tool action in progress
let secTargets = [], secHandles = [];                             // Tap targets in the section view

// View of the canvas: plan V, or in a section that section's view (x = position along the section, y = height)
const curT = () => (UI.view.startsWith('sec:') && SV[UI.view.slice(4)]) || V;
const w2s = p => { const T = curT(); return [T.ox + p[0] * T.s, T.oy - p[1] * T.s]; };
const s2w = q => { const T = curT(); return [(q[0] - T.ox) / T.s, (T.oy - q[1]) / T.s]; };
const sv2 = (n, v) => [n[0], -n[1]];             // World vector → screen vector

function resize() {
  const rc = cv.getBoundingClientRect();
  DPR = window.devicePixelRatio || 1;
  CW = rc.width; CH = rc.height;
  cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR);
  if (ink) { ink.width = cv.width; ink.height = cv.height; inkOn = false; }
  draw();
}
function draw() { if (!drawQueued) { drawQueued = true; requestAnimationFrame(() => { drawQueued = false; drawNow(); }); } }
function drawNow() {
  if (inkOn) inkClear();   // full drawing includes the stroke itself
  if (pvOpen()) { pvDrawNow(); return; }   // [Photos] the photo view lies on top of the canvas
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, CW, CH);
  ctx.fillStyle = '#f6f5f2'; ctx.fillRect(0, 0, CW, CH);
  $('#status3').textContent = '';
  if (UI.view === 'plan') drawPlan();
  else if (UI.view === '3d') draw3D();
  else drawSection(UI.view.slice(4));
}
const visRooms = () => P.rooms.filter(r => !r.hidden);                          // 3D: all storeys
const planRooms = () => P.rooms.filter(r => !r.hidden && r.floor === UI.floor);  // Plan: only the storey being edited
// Notes of the current view: in the plan those of the storey, in a section those of the section (section coordinates)
const floorNotes = () => UI.view.startsWith('sec:') ? P.notes.filter(nt => nt.sec === UI.view.slice(4)) : P.notes.filter(nt => !nt.sec && (nt.floor || P.floors[0].id) === UI.floor);
function fitPlan() {
  const pts = [];
  const rs = planRooms().length ? planRooms() : P.rooms.filter(r => r.floor === UI.floor);
  rs.forEach(r => solveRoom(r).pts.forEach(p => pts.push(p)));
  floorNotes().forEach(nt => (nt.pts || [nt.p]).forEach(p => pts.push(p)));
  if (UI.view === 'plan') floorPhotos().forEach(ph => photoCorners(ph).forEach(p => pts.push(p)));   // [Photos]
  if (!pts.length && UI.overlay) P.rooms.filter(r => r.floor === UI.overlay).forEach(r => solveRoom(r).pts.forEach(p => pts.push(p)));
  if (!pts.length) { V.s = 60; V.ox = CW * 0.3; V.oy = CH * 0.7; return; }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 1;
  V.s = clamp(Math.min(CW / (x1 - x0), CH / (y1 - y0)), 10, 400);
  V.ox = CW / 2 - (x0 + x1) / 2 * V.s; V.oy = CH / 2 + (y0 + y1) / 2 * V.s;
}

function grid(step, color) {
  const a = s2w([0, CH]), b = s2w([CW, 0]);
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = Math.ceil(a[0] / step) * step; x <= b[0]; x += step) { const X = Math.round(V.ox + x * V.s) + .5; ctx.moveTo(X, 0); ctx.lineTo(X, CH); }
  for (let y = Math.ceil(a[1] / step) * step; y <= b[1]; y += step) { const Y = Math.round(V.oy - y * V.s) + .5; ctx.moveTo(0, Y); ctx.lineTo(CW, Y); }
  ctx.stroke();
}
function poly(pts, close = true) { ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); if (close) ctx.closePath(); }
function label(txt, x, y, opt = {}) {
  ctx.save();
  ctx.translate(x, y); if (opt.rot) ctx.rotate(opt.rot);
  ctx.font = (opt.italic ? 'italic ' : '') + (opt.weight || 600) + ' ' + (opt.size || 13) + 'px -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = opt.align || 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(txt).width;
  if (opt.bg) {
    const pad = 4, x0 = opt.align === 'left' ? -pad : opt.align === 'right' ? -w - pad : -w / 2 - pad;
    ctx.fillStyle = opt.bg; roundRect(x0, -10, w + 2 * pad, 20, 5); ctx.fill();
    if (opt.border) { ctx.strokeStyle = opt.border; ctx.lineWidth = 1.5; ctx.stroke(); }
  }
  ctx.fillStyle = opt.color || '#1d1d1f'; ctx.fillText(txt, 0, 0.5);
  ctx.restore();
  return w;
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function readableRot(dx, dy) { let a = Math.atan2(dy, dx); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; return a; }
