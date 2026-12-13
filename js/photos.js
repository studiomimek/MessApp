/* MessApp – Fotos auf der Zeichenfläche (Grundriss): einfügen, zeigen, wählen, verschieben, Größe ändern
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).
   Ab 0.7 auch an einer Wand und im Schnitt.
   Datenmodell (P.photos, nur Metadaten; die Bilder liegen in der IndexedDB, siehe photo_store.js):
     {id, n, name, floor, room, wall, sec, p: [x, y], rel: [a, b] | null, w, ar, iw, ih, at, pdf, marks: [...]}
   n = laufende Nummer (F1, F2 …), p = Mitte (m; im Grundriss [x, y], im Schnitt [t, z]), w = Breite (m), ar = Höhe/Breite,
   iw/ih = Pixelgröße des gespeicherten Bilds, room = gehört zu Raum, wall = gehört zu dieser Wand des Raums (oder null),
   sec = liegt im Schnitt mit dieser id (dann p in Schnitt-Metern, room = Raum des Schnitts),
   rel = Lage relativ zur Raummitte (Achsen x/y) bzw. zur Wandmitte (entlang der Wand / nach außen), wandert mit,
   pdf = im Aufmaßblatt zeigen (Standard ja), marks = Markierungen und Maße auf dem Foto (photo_view.js). */
'use strict';

const PH_COL = '#0b7285';
const photos = () => P.photos || (P.photos = []);
const photoById = id => (P.photos || []).find(x => x.id === id) || null;
const isSecPhoto = ph => !!(ph.sec && findSection(ph.sec));                      // Foto in einem (noch vorhandenen) Schnitt
const floorPhotos = () => photos().filter(ph => !isSecPhoto(ph) && (ph.floor || P.floors[0].id) === UI.floor);
const secPhotos = id => photos().filter(ph => ph.sec === id && isSecPhoto(ph));
const curSec = () => UI.view.startsWith('sec:') ? UI.view.slice(4) : null;
const viewPhotos = () => curSec() ? secPhotos(curSec()) : UI.view === 'plan' ? floorPhotos() : [];   // Fotos der aktuellen Ansicht
const photoWallOk = ph => { const r = ph.room && roomById(ph.room); return !!(r && !ph.sec && ph.wall != null && ph.wall < r.walls.length); };
const photoTitle = ph => 'F' + ph.n + (ph.name ? ' · ' + ph.name : '');
UI.photo = null;   // gewähltes Foto im Grundriss

// Werkzeug „Foto“ in der Werkzeugleiste (nach „Notiz“)
IC.photo = '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.6"/><path d="M8 6l1.6-2.4h4.8L16 6"/>';
{ const k = TOOLS.findIndex(t => t[0] === 'note'); TOOLS.splice(k >= 0 ? k + 1 : TOOLS.length, 0, ['photo', 'Foto']); }

/* ---------- Lage ---------- */
// Bezugsrahmen: Wandmitte (d entlang der Wand, n nach außen) oder Raummitte (Achsen); im Schnitt keiner
function photoFrame(ph) {
  if (ph.sec) return null;
  const r = ph.room && roomById(ph.room); if (!r) return null;
  if (photoWallOk(ph)) { const g = wallGeom(r, ph.wall); return {o: g.at(g.L / 2), d: g.d, n: g.n, g}; }
  return {o: polyCentroid(solveRoom(r).pts), d: [1, 0], n: [0, 1]};
}
function photoCenter(ph) {
  if (ph.sec && !isSecPhoto(ph)) {   // Schnitt gelöscht: neben den Raum legen
    const r = ph.room && roomById(ph.room); if (!r) return ph.p;
    const pts = solveRoom(r).pts; return [Math.max(...pts.map(q => q[0])) + 0.6 + ph.w / 2, Math.max(...pts.map(q => q[1])) - ph.w * ph.ar / 2];
  }
  const f = photoFrame(ph);
  if (f && ph.rel) return add(f.o, add(mul(f.d, ph.rel[0]), mul(f.n, ph.rel[1])));
  return ph.p;
}
function setPhotoCenter(ph, w) {
  const R = v => Math.round(v * 1000) / 1000;
  ph.p = [R(w[0]), R(w[1])];
  const f = photoFrame(ph);
  if (f) { const v = sub(w, f.o); ph.rel = [R(dot(v, f.d)), R(dot(v, f.n))]; } else ph.rel = null;
}
// Zuordnung ändern, Lage bleibt
function photoAttach(ph, roomId, wall) {
  const c = photoCenter(ph);
  ph.room = roomId || null; ph.wall = ph.room && wall != null && wall !== '' ? +wall : null;
  if (ph.sec && !isSecPhoto(ph)) ph.sec = null;
  setPhotoCenter(ph, c);
}
// Wände geteilt bzw. Ecke gelöscht (aus ui_edit.js): Wandnummern der Fotos nachführen
function photosShiftWalls(r, i, d) {
  photos().forEach(ph => {
    if (ph.room !== r.id || ph.sec || ph.wall == null) return;
    if (ph.wall > i) ph.wall += d;
    else if (ph.wall === i && d > 0 && ph.rel) { const g = wallGeom(r, i); ph.rel = [ph.rel[0] + g.L / 2, ph.rel[1]]; }   // Mitte der alten Wand = neue Ecke
  });
}
function photosDeleteCorner(r, i, n) {
  const fixW = w => { if (w === i) w = (i - 1 + n) % n; if (w > i) w--; if (w >= n - 1) w = 0; return w; };
  photos().forEach(ph => { if (ph.room === r.id && !ph.sec && ph.wall != null) ph.wall = fixW(ph.wall); });
}
// Bildschirm-Rechteck [x0, y0, x1, y1] im Grundriss
function photoScreenRect(ph) {
  const c = photoCenter(ph), hw = ph.w / 2, hh = ph.w * ph.ar / 2;
  const a = w2s([c[0] - hw, c[1] + hh]), b = w2s([c[0] + hw, c[1] - hh]);
  return [a[0], a[1], b[0], b[1]];
}
function photoCorners(ph) {   // Ecken im Grundriss (mit Platz für die Beschriftung)
  const c = photoCenter(ph), hw = ph.w / 2, hh = ph.w * ph.ar / 2;
  return [[c[0] - hw, c[1] + hh], [c[0] + hw, c[1] - hh - 24 / V.s]];
}
function photoSel() {
  const ph = UI.photo && photoById(UI.photo);
  if (!ph || !viewPhotos().includes(ph)) { UI.photo = null; return null; }
  return ph;
}

/* ---------- Zeichnen (über den Räumen bzw. dem Schnitt, unter den Notizen) ---------- */
function drawPhotosPlan() { drawPhotoList(floorPhotos()); }
function drawPhotosSection(s) { drawPhotoList(secPhotos(s.id)); }   // aus drawSection (w2s rechnet dort in [t, z])
function drawPhotoList(list) {
  const sel = photoSel();
  list.forEach(ph => {
    const [x0, y0, x1, y1] = photoScreenRect(ph), W = x1 - x0, H = y1 - y0, isSel = ph === sel;
    const f = photoFrame(ph), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    ctx.save();
    if (f && (isSel || f.g)) {   // Verbindung zur Wand (immer, schwach) bzw. zum Raum (nur gewählt)
      const o = w2s(f.o);
      if (f.g && isSel) { const A = w2s(f.g.a), B = w2s(f.g.b); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.strokeStyle = 'rgba(11,114,133,.35)'; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt'; }
      ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(cx, cy); ctx.strokeStyle = PH_COL; ctx.globalAlpha = isSel ? 1 : 0.45; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
      if (f.g) { ctx.beginPath(); ctx.arc(o[0], o[1], 4, 0, 7); ctx.fillStyle = PH_COL; ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    if (x1 < -20 || y1 < -40 || x0 > CW + 20 || y0 > CH + 20) { ctx.restore(); return; }
    ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#fff'; ctx.fillRect(x0 - 3, y0 - 3, W + 6, H + 6);
    ctx.shadowColor = 'transparent';
    const im = photoImage(ph.id, W > 520);
    if (im) {
      ctx.drawImage(im, x0, y0, W, H);
      if (ph.marks && ph.marks.length && typeof drawMarks === 'function') {
        ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, W, H); ctx.clip();
        drawMarks(ctx, ph, {s: W / ph.iw, ox: x0, oy: y0}, {small: W < 260});
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#e9ecef'; ctx.fillRect(x0, y0, W, H);
      label(photoMissing(ph.id) ? 'Bild fehlt' : 'lädt …', cx, cy, {size: 12, color: '#868e96'});
    }
    ctx.lineWidth = isSel ? 2.5 : 1; ctx.strokeStyle = isSel ? '#1c6fd1' : '#ced4da'; ctx.strokeRect(x0 - 3, y0 - 3, W + 6, H + 6);
    const r = f && f.g && roomById(ph.room);
    label(photoTitle(ph) + (r ? ' · Wand ' + wallName(r, ph.wall) : ''), x0 - 3, y1 + 14, {size: 12, weight: 700, color: '#fff', bg: isSel ? '#1c6fd1' : PH_COL, align: 'left'});
    if (isSel) {   // Griff zum Vergrößern
      ctx.beginPath(); ctx.arc(x1 + 3, y1 + 3, 9, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1 - 1, y1 + 7); ctx.lineTo(x1 + 7, y1 - 1); ctx.moveTo(x1 + 3, y1 + 7); ctx.lineTo(x1 + 7, y1 + 3); ctx.stroke();
    }
    ctx.restore();
  });
}

/* ---------- Wählen und Ziehen (Werkzeug „Auswahl“) ---------- */
function photoHitPlan(p) {
  const list = viewPhotos(), sel = photoSel();
  if (sel) { const r = photoScreenRect(sel); if (dist(p, [r[2] + 3, r[3] + 3]) < 18) return {kind: 'photo', id: sel.id, part: 'size'}; }
  for (let k = list.length - 1; k >= 0; k--) {
    const ph = list[k], [x0, y0, x1, y1] = photoScreenRect(ph);
    if (p[0] >= x0 - 4 && p[0] <= x1 + 4 && p[1] >= y0 - 4 && p[1] <= y1 + 22) return {kind: 'photo', id: ph.id, part: 'body'};
  }
  return null;
}
const photoHitSection = p => photoHitPlan(p);   // im Schnitt dieselbe Prüfung (Fotos dieses Schnitts)
// Ziehen: nur ein gewähltes Foto lässt sich verschieben (sonst verschiebt Ziehen die Ansicht)
function startPhotoDrag(h, p0) {
  const ph = photoById(h.id);
  if (!ph || UI.photo !== ph.id) { const sid = curSec(); return sid ? {kind: 'panSec', p0, T0: SV[sid] ? {...SV[sid]} : null} : {kind: 'pan', p0, V0: {...V}}; }
  return {kind: 'dragPhoto', id: ph.id, part: h.part, w0: s2w(p0), c0: photoCenter(ph).slice(), wd0: ph.w};
}
function photoDragMove(p) {
  const g = G, ph = photoById(g.id); if (!ph) return;
  const d = sub(s2w(p), g.w0);
  if (g.part === 'size') {   // obere linke Ecke bleibt stehen
    const tl = [g.c0[0] - g.wd0 / 2, g.c0[1] + g.wd0 * ph.ar / 2];
    const w = clamp(Math.max(g.wd0 + d[0], (g.wd0 * ph.ar - d[1]) / ph.ar), 0.2, 50);
    ph.w = Math.round(w * 100) / 100;
    setPhotoCenter(ph, [tl[0] + ph.w / 2, tl[1] - ph.w * ph.ar / 2]);
  } else {
    let dd = d; if (snapOn()) dd = [snapV(d[0]), snapV(d[1])];
    setPhotoCenter(ph, add(g.c0, dd));
  }
  draw();
}
// Tippen: Foto wählen; gewähltes Foto nochmal antippen = öffnen. Gibt true zurück, wenn der Tipp ein Foto betraf.
function photoTapSelect(hit) {
  if (hit && hit.kind === 'photo') {
    if (UI.photo === hit.id && hit.part === 'body') { openPhotoView(hit.id); return true; }
    UI.photo = hit.id; UI.sel = null; UI.note = null; if (curSec()) UI.ssel = null; renderAll(); return true;
  }
  if (UI.photo) { UI.photo = null; if (!hit) { renderAll(); return true; } }
  return false;
}
// Tippen im Schnitt (aus onTap): true = erledigt; sonst geht der Tipp an den Schnitt (Bauteil wählen …)
function photoTapSection(p) {
  const hit = photoHitPlan(p);
  if (hit) return photoTapSelect(hit);
  if (UI.photo) { UI.photo = null; renderAll(); }
  return false;
}

/* ---------- Einfügen ---------- */
let photoInput = null, photoTarget = null;
function pickPhotos() {
  // Ziel merken: Schnitt, gewählte Wand oder gewählter Raum (die Auswahl kann sich bis zur Dateiwahl ändern)
  photoTarget = {sec: curSec(), room: UI.room, wall: UI.view === 'plan' && UI.sel && UI.sel.kind === 'wall' ? UI.sel.i : null};
  if (!photoInput) {
    photoInput = document.createElement('input'); photoInput.type = 'file'; photoInput.accept = 'image/*'; photoInput.multiple = true; photoInput.hidden = true;
    photoInput.onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) insertPhotos(fs); };
    document.body.appendChild(photoInput);
  }
  photoInput.click();
}
async function insertPhotos(files) {
  const tg = photoTarget || {sec: curSec(), room: UI.room, wall: null};
  const fs = tg.sec && findSection(tg.sec);
  const r0 = fs ? fs.r : roomById(tg.room), r = fs ? fs.r : (r0 && r0.floor === UI.floor && !r0.hidden ? r0 : null);
  const wall = !fs && r && tg.wall != null && tg.wall < r.walls.length ? tg.wall : null;
  const added = [], sc = Math.max(1, dist(w2s([0, 0]), w2s([1, 0])));   // Pixel je Meter der aktuellen Ansicht
  toast(files.length > 1 ? files.length + ' Fotos werden eingefügt …' : 'Foto wird eingefügt …');
  for (const f of files) {
    try {
      const rec = await prepPhoto(f), id = uid();
      await PhotoDB.put(id, rec);
      const n = photos().reduce((m, x) => Math.max(m, x.n || 0), 0) + 1;
      const w = clamp(Math.round(200 / sc * 10) / 10, 0.6, 6);
      const ph = {id, n, name: '', floor: r ? r.floor : UI.floor, room: r ? r.id : null, wall, sec: fs ? fs.s.id : null, p: [0, 0], rel: null, w, ar: rec.h / rec.w, iw: rec.w, ih: rec.h, at: Date.now(), pdf: true, marks: []};
      setPhotoCenter(ph, fs ? freeSecSpot(ph, fs) : freePhotoSpot(ph, r, wall));
      photos().push(ph); added.push(ph);
    } catch (e) { toast('Foto nicht lesbar: ' + e.message); }
  }
  photoTarget = null;
  if (!added.length) return;
  UI.photo = added[added.length - 1].id; UI.sel = null; UI.note = null; if (fs) UI.ssel = null;
  commit(); setTool('select');
  const rc = photoScreenRect(added[added.length - 1]);
  if (!fs && (rc[0] < 0 || rc[1] < 0 || rc[2] > CW || rc[3] + 24 > CH)) fitPlan();   // neues Foto muss sichtbar sein
  renderAll();
  const where = fs ? ' in Schnitt ' + fs.s.name : wall != null ? ' an Wand ' + wallName(r, wall) + ' von „' + r.name + '“ geheftet' : r ? ' und an „' + r.name + '“ geheftet' : '';
  toast(added.length > 1 ? added.length + ' Fotos eingefügt (' + added.map(x => 'F' + x.n).join(', ') + ')' + where : 'Foto F' + added[0].n + ' eingefügt' + where + '. Nochmal antippen zum Öffnen.');
}
// freier Platz: vor der Wand (außen), rechts neben dem Raum bzw. in der Bildschirmmitte, ohne andere Fotos zu überdecken
function freePhotoSpot(ph, r, wall) {
  const h = ph.w * ph.ar;
  const hits = q => floorPhotos().some(o => { const oc = photoCenter(o); return Math.abs(oc[0] - q[0]) < (o.w + ph.w) / 2 + 0.1 && Math.abs(oc[1] - q[1]) < (o.w * o.ar + h) / 2 + 0.1; });
  let c;
  if (r && wall != null) {
    const g = wallGeom(r, wall), ext = Math.abs(g.n[0]) * ph.w / 2 + Math.abs(g.n[1]) * h / 2, step = Math.abs(g.d[0]) * ph.w + Math.abs(g.d[1]) * h + 0.3;
    const c0 = add(g.at(g.L / 2), mul(g.n, wallT(r, wall) + 0.4 + ext));
    for (let k = 0; k < 30; k++) { c = add(c0, mul(g.d, (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step)); if (!hits(c)) return c; }
    return c0;
  }
  if (r) { const pts = solveRoom(r).pts, xs = pts.map(q => q[0]), ys = pts.map(q => q[1]); c = [Math.max(...xs) + 0.6 + ph.w / 2, Math.max(...ys) - h / 2]; }
  else c = s2w([CW / 2, CH / 2]);
  for (let k = 0; k < 40 && hits(c); k++) c = [c[0], c[1] - h - 0.35];
  return c;
}
// im Schnitt: rechts bzw. links neben dem Schnitt, sonst darüber, sonst Bildschirmmitte (immer sichtbar)
function freeSecSpot(ph, fs) {
  const pr = sectionProfile(fs.r, fs.s), h = ph.w * ph.ar, W = pr ? pr.W : 3, top = pr ? Math.max(pr.maxZ, 1) : 2.5;
  const others = secPhotos(fs.s.id);
  const free = c => !others.some(o => Math.abs(o.p[0] - c[0]) < (o.w + ph.w) / 2 + 0.1 && Math.abs(o.p[1] - c[1]) < (o.w * o.ar + h) / 2 + 0.1);
  const visible = c => { const a = w2s([c[0] - ph.w / 2, c[1] + h / 2]), b = w2s([c[0] + ph.w / 2, c[1] - h / 2]); return a[0] > 4 && a[1] > 4 && b[0] < CW - 4 && b[1] + 22 < CH; };
  const cands = [];
  for (let k = 0; k < 4; k++) cands.push([W + 0.7 + ph.w / 2, top - h / 2 - k * (h + 0.35)], [-0.7 - ph.w / 2, top - h / 2 - k * (h + 0.35)]);
  for (let k = 0; k < 3; k++) cands.push([W / 2 + (k - 1) * (ph.w + 0.3), top + 0.5 + h / 2]);
  return cands.find(c => visible(c) && free(c)) || s2w([CW / 2, CH / 2]);
}

/* ---------- Seitenleiste: Karte für ein gewähltes Foto ---------- */
const thumbURLs = new Map();
function photoThumbURL(id) {
  if (thumbURLs.has(id)) return thumbURLs.get(id);
  thumbURLs.set(id, null);
  PhotoDB.get(id).then(rec => { if (rec && rec.thumb) { thumbURLs.set(id, URL.createObjectURL(rec.thumb)); renderPanel(); } });
  return null;
}
function photoCard(ph) {
  const u = photoThumbURL(ph.id), rooms = P.rooms.filter(r => r.floor === (ph.floor || P.floors[0].id));
  const nm = (ph.marks || []).length, nl = (ph.marks || []).filter(m => m.t === 'line' || m.t === 'rect').length;
  let h = '<div class="card ph"><h3>Foto F' + ph.n + '<span class="act"><button class="btn sm" data-pv="close">✕</button></span></h3>';
  h += '<div class="phthumb" data-pv="open">' + (u ? '<img src="' + u + '" alt="">' : '<span>Bild lädt …</span>') + '</div>';
  h += '<div class="row"><input class="txt" data-pvin="name" value="' + esc(ph.name || '') + '" placeholder="Bezeichnung (z. B. Gaube Nord)"></div>';
  if (isSecPhoto(ph)) {
    const fs = findSection(ph.sec);
    h += '<div class="row"><span class="k">Liegt im Schnitt</span><span><b>' + esc(fs.s.name) + '</b> · ' + esc(fs.r.name || 'Raum') + '</span></div>';
  } else {
    h += '<div class="row"><label>Gehört zu Raum</label><select class="txt" data-pvin="room" style="width:170px"><option value="">– keinem –</option>' + rooms.map(r => '<option value="' + r.id + '"' + (r.id === ph.room ? ' selected' : '') + '>' + esc(r.name || 'Raum') + '</option>').join('') + '</select></div>';
    const r = ph.room && roomById(ph.room);
    if (r) h += '<div class="row"><label>Zu Wand</label><select class="txt" data-pvin="wall" style="width:170px"><option value="">– ganzer Raum –</option>' + r.walls.map((w, i) => '<option value="' + i + '"' + (i === ph.wall ? ' selected' : '') + '>Wand ' + wallName(r, i) + '</option>').join('') + '</select></div>';
  }
  h += '<label class="chk"><input type="checkbox" data-pvin="pdf"' + (ph.pdf !== false ? ' checked' : '') + '> Im Aufmaßblatt (PDF) zeigen</label>';
  h += '<div class="facts">' + (nm ? nm + ' Markierung' + (nm > 1 ? 'en' : '') + (nl ? ', davon ' + nl + ' Maß' + (nl > 1 ? 'e' : '') : '') : 'Noch keine Markierungen') + '</div>';
  h += '<div class="btns"><button class="btn pri" data-pv="open">Öffnen: beschriften und vermaßen</button></div>';
  h += '<div class="btns"><button class="btn" data-pv="front">Nach vorn</button><button class="btn dng" data-pv="del">Foto löschen</button></div>';
  h += '<div class="note">Ziehen verschiebt das gewählte Foto, der Griff unten rechts ändert die Größe. ' + (isSecPhoto(ph) ? 'Das Foto bleibt in diesem Schnitt.' : 'Ein Foto, das zu einem Raum oder einer Wand gehört, wandert mit.') + '</div>';
  return h + '</div>';
}
async function photoPanelAct(a) {
  const ph = photoSel() || (typeof PV !== 'undefined' && photoById(PV.id)); if (!ph) return;
  if (a === 'close') { UI.photo = null; renderAll(); return; }
  if (a === 'open') { openPhotoView(ph.id); return; }
  if (a === 'front') { P.photos = photos().filter(x => x !== ph).concat([ph]); commit(); renderAll(); return; }
  if (a === 'del') {
    if (!(await ask('Foto F' + ph.n + (ph.name ? ' „' + ph.name + '“' : '') + ' mit allen Markierungen löschen?', 'Löschen'))) return;
    P.photos = photos().filter(x => x !== ph); UI.photo = null;
    if (typeof PV !== 'undefined' && PV.id === ph.id) closePhotoView(true);
    if (UI.active && UI.active.startsWith('p:' + ph.id + ':')) UI.active = null;
    commit(); renderAll(); toast('Foto gelöscht (Rückgängig möglich)');
  }
}
function photoPanelInput(t) {
  const ph = photoSel() || (typeof PV !== 'undefined' && photoById(PV.id)); if (!ph) return;
  const k = t.dataset.pvin;
  if (k === 'name') { ph.name = t.value.trim(); commit(); renderAll(); }
  if (k === 'room') { photoAttach(ph, t.value, null); commit(); renderAll(); }
  if (k === 'wall') { photoAttach(ph, ph.room, t.value); commit(); renderAll(); }
  if (k === 'pdf') { ph.pdf = t.checked; commit(); }
}
$('#panel').addEventListener('click', e => {
  const b = e.target.closest('[data-pv]'); if (b) { photoPanelAct(b.dataset.pv); return; }
  const w = e.target.closest('[data-pvwall]'); if (!w) return;
  const [a, id] = w.dataset.pvwall.split(':');
  if (a === 'add') pickPhotos();
  else if (a === 'open') openPhotoView(id);
  else if (a === 'sel') { UI.photo = id; UI.sel = null; renderAll(); }
});
// Karte der gewählten Wand (aus detailCard): Fotos dieser Wand und „+ Foto zu dieser Wand“
function photoWallHtml(r, i) {
  const list = photos().filter(ph => ph.room === r.id && !ph.sec && ph.wall === i);
  let h = '<div class="card"><h3>Fotos zu Wand ' + wallName(r, i) + '</h3>';
  if (list.length) h += '<div class="list">' + list.map(ph => { const u = photoThumbURL(ph.id);
    return '<div class="it pick" data-pvwall="sel:' + ph.id + '">' + (u ? '<img class="phmini" src="' + u + '" alt="">' : '') + '<span class="k">' + esc(photoTitle(ph)) + '</span><button class="btn sm" data-pvwall="open:' + ph.id + '">öffnen</button></div>'; }).join('') + '</div>';
  else h += '<div class="note">Noch kein Foto an dieser Wand.</div>';
  return h + '<div class="btns"><button class="btn" data-pvwall="add">+ Foto zu dieser Wand</button></div></div>';
}
$('#panel').addEventListener('change', e => { if (e.target.dataset && e.target.dataset.pvin) photoPanelInput(e.target); });

/* ---------- Projektdatei: Bilder mitspeichern ---------- */
async function projectFileJson() {
  if (!(P.photos || []).length) return JSON.stringify(P, null, 1);
  const data = await photoDataForFile(P);
  return JSON.stringify(Object.assign({}, P, {photoData: data}), null, 1);
}

// Aufräumen: nicht mehr benutzte Bilder aus der IndexedDB löschen (einige Sekunden nach dem Start)
setTimeout(() => { if (P) photoGC(); }, 8000);
