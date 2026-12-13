/* MessApp – Fotos auf der Zeichenfläche (Grundriss): einfügen, zeigen, wählen, verschieben, Größe ändern
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).
   Datenmodell (P.photos, nur Metadaten; die Bilder liegen in der IndexedDB, siehe photo_store.js):
     {id, n, name, floor, room, p: [x, y], rel: [dx, dy] | null, w, ar, iw, ih, at, pdf, marks: [...]}
   n = laufende Nummer (F1, F2 …), p = Mitte im Grundriss (m), w = Breite im Grundriss (m), ar = Höhe/Breite,
   iw/ih = Pixelgröße des gespeicherten Bilds, room = geheftet an Raum (rel = Lage relativ zur Raummitte, wandert mit),
   pdf = im Aufmaßblatt zeigen (Standard ja), marks = Markierungen und Maße auf dem Foto (photo_view.js). */
'use strict';

const PH_COL = '#0b7285';
const photos = () => P.photos || (P.photos = []);
const photoById = id => (P.photos || []).find(x => x.id === id) || null;
const floorPhotos = () => photos().filter(ph => (ph.floor || P.floors[0].id) === UI.floor);
const photoTitle = ph => 'F' + ph.n + (ph.name ? ' · ' + ph.name : '');
UI.photo = null;   // gewähltes Foto im Grundriss

// Werkzeug „Foto“ in der Werkzeugleiste (nach „Notiz“)
IC.photo = '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.6"/><path d="M8 6l1.6-2.4h4.8L16 6"/>';
{ const k = TOOLS.findIndex(t => t[0] === 'note'); TOOLS.splice(k >= 0 ? k + 1 : TOOLS.length, 0, ['photo', 'Foto']); }

/* ---------- Lage ---------- */
function photoCenter(ph) {
  const r = ph.room && roomById(ph.room);
  if (r && ph.rel) { const c = polyCentroid(solveRoom(r).pts); return [c[0] + ph.rel[0], c[1] + ph.rel[1]]; }
  return ph.p;
}
function setPhotoCenter(ph, w) {
  const R = v => Math.round(v * 1000) / 1000;
  ph.p = [R(w[0]), R(w[1])];
  const r = ph.room && roomById(ph.room);
  if (r) { const c = polyCentroid(solveRoom(r).pts); ph.rel = [R(w[0] - c[0]), R(w[1] - c[1])]; } else ph.rel = null;
}
function photoAttach(ph, roomId) { const c = photoCenter(ph); ph.room = roomId || null; setPhotoCenter(ph, c); }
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
  if (!ph || (ph.floor || P.floors[0].id) !== UI.floor) { UI.photo = null; return null; }
  return ph;
}

/* ---------- Zeichnen im Grundriss (über den Räumen, unter den Notizen) ---------- */
function drawPhotosPlan() {
  const sel = photoSel();
  floorPhotos().forEach(ph => {
    const [x0, y0, x1, y1] = photoScreenRect(ph), W = x1 - x0, H = y1 - y0, isSel = ph === sel;
    if (x1 < -20 || y1 < -40 || x0 > CW + 20 || y0 > CH + 20) return;
    ctx.save();
    if (ph.room && isSel) {   // Verbindung zum Raum
      const r = roomById(ph.room); if (r) { const c = w2s(polyCentroid(solveRoom(r).pts)); ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo((x0 + x1) / 2, (y0 + y1) / 2); ctx.strokeStyle = PH_COL; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]); }
    }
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
      label(photoMissing(ph.id) ? 'Bild fehlt' : 'lädt …', (x0 + x1) / 2, (y0 + y1) / 2, {size: 12, color: '#868e96'});
    }
    ctx.lineWidth = isSel ? 2.5 : 1; ctx.strokeStyle = isSel ? '#1c6fd1' : '#ced4da'; ctx.strokeRect(x0 - 3, y0 - 3, W + 6, H + 6);
    label(photoTitle(ph), x0 - 3, y1 + 14, {size: 12, weight: 700, color: '#fff', bg: isSel ? '#1c6fd1' : PH_COL, align: 'left'});
    if (isSel) {   // Griff zum Vergrößern
      ctx.beginPath(); ctx.arc(x1 + 3, y1 + 3, 9, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#1c6fd1'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x1 - 1, y1 + 7); ctx.lineTo(x1 + 7, y1 - 1); ctx.moveTo(x1 + 3, y1 + 7); ctx.lineTo(x1 + 7, y1 + 3); ctx.stroke();
    }
    ctx.restore();
  });
}

/* ---------- Wählen und Ziehen (Werkzeug „Auswahl“) ---------- */
function photoHitPlan(p) {
  const list = floorPhotos(), sel = photoSel();
  if (sel) { const r = photoScreenRect(sel); if (dist(p, [r[2] + 3, r[3] + 3]) < 18) return {kind: 'photo', id: sel.id, part: 'size'}; }
  for (let k = list.length - 1; k >= 0; k--) {
    const ph = list[k], [x0, y0, x1, y1] = photoScreenRect(ph);
    if (p[0] >= x0 - 4 && p[0] <= x1 + 4 && p[1] >= y0 - 4 && p[1] <= y1 + 22) return {kind: 'photo', id: ph.id, part: 'body'};
  }
  return null;
}
// Ziehen: nur ein gewähltes Foto lässt sich verschieben (sonst verschiebt Ziehen die Ansicht)
function startPhotoDrag(h, p0) {
  const ph = photoById(h.id);
  if (!ph || UI.photo !== ph.id) return {kind: 'pan', p0, V0: {...V}};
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
    UI.photo = hit.id; UI.sel = null; UI.note = null; renderAll(); return true;
  }
  if (UI.photo) { UI.photo = null; if (!hit) { renderAll(); return true; } }
  return false;
}

/* ---------- Einfügen ---------- */
let photoInput = null;
function pickPhotos() {
  if (!photoInput) {
    photoInput = document.createElement('input'); photoInput.type = 'file'; photoInput.accept = 'image/*'; photoInput.multiple = true; photoInput.hidden = true;
    photoInput.onchange = e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) insertPhotos(fs); };
    document.body.appendChild(photoInput);
  }
  photoInput.click();
}
async function insertPhotos(files) {
  const r = roomById(UI.room), onFloor = r && r.floor === UI.floor && !r.hidden ? r : null;
  const added = [];
  toast(files.length > 1 ? files.length + ' Fotos werden eingefügt …' : 'Foto wird eingefügt …');
  for (const f of files) {
    try {
      const rec = await prepPhoto(f), id = uid();
      await PhotoDB.put(id, rec);
      const n = photos().reduce((m, x) => Math.max(m, x.n || 0), 0) + 1;
      const w = clamp(Math.round(200 / V.s * 10) / 10, 0.6, 6);
      const ph = {id, n, name: '', floor: UI.floor, room: onFloor ? onFloor.id : null, p: [0, 0], rel: null, w, ar: rec.h / rec.w, iw: rec.w, ih: rec.h, at: Date.now(), pdf: true, marks: []};
      setPhotoCenter(ph, freePhotoSpot(ph, onFloor));
      photos().push(ph); added.push(ph);
    } catch (e) { toast('Foto nicht lesbar: ' + e.message); }
  }
  if (!added.length) return;
  UI.photo = added[added.length - 1].id; UI.sel = null; UI.note = null;
  commit(); setTool('select');
  const rc = photoScreenRect(added[added.length - 1]);
  if (rc[0] < 0 || rc[1] < 0 || rc[2] > CW || rc[3] + 24 > CH) fitPlan();   // neues Foto muss sichtbar sein
  renderAll();
  toast(added.length > 1 ? added.length + ' Fotos eingefügt (' + added.map(x => 'F' + x.n).join(', ') + ')' : 'Foto F' + added[0].n + ' eingefügt' + (onFloor ? ' und an „' + onFloor.name + '“ geheftet' : '') + '. Nochmal antippen zum Öffnen.');
}
// freier Platz: rechts neben dem Raum bzw. in der Bildschirmmitte, ohne andere Fotos zu überdecken
function freePhotoSpot(ph, r) {
  const h = ph.w * ph.ar;
  let c;
  if (r) { const pts = solveRoom(r).pts, xs = pts.map(q => q[0]), ys = pts.map(q => q[1]); c = [Math.max(...xs) + 0.6 + ph.w / 2, Math.max(...ys) - h / 2]; }
  else c = s2w([CW / 2, CH / 2]);
  const hits = q => floorPhotos().some(o => { const oc = photoCenter(o); return Math.abs(oc[0] - q[0]) < (o.w + ph.w) / 2 + 0.1 && Math.abs(oc[1] - q[1]) < (o.w * o.ar + h) / 2 + 0.1; });
  for (let k = 0; k < 40 && hits(c); k++) c = [c[0], c[1] - h - 0.35];
  return c;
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
  h += '<div class="row"><label>Gehört zu Raum</label><select class="txt" data-pvin="room" style="width:170px"><option value="">– keinem –</option>' + rooms.map(r => '<option value="' + r.id + '"' + (r.id === ph.room ? ' selected' : '') + '>' + esc(r.name || 'Raum') + '</option>').join('') + '</select></div>';
  h += '<label class="chk"><input type="checkbox" data-pvin="pdf"' + (ph.pdf !== false ? ' checked' : '') + '> Im Aufmaßblatt (PDF) zeigen</label>';
  h += '<div class="facts">' + (nm ? nm + ' Markierung' + (nm > 1 ? 'en' : '') + (nl ? ', davon ' + nl + ' Maß' + (nl > 1 ? 'e' : '') : '') : 'Noch keine Markierungen') + '</div>';
  h += '<div class="btns"><button class="btn pri" data-pv="open">Öffnen: beschriften und vermaßen</button></div>';
  h += '<div class="btns"><button class="btn" data-pv="front">Nach vorn</button><button class="btn dng" data-pv="del">Foto löschen</button></div>';
  h += '<div class="note">Ziehen verschiebt das gewählte Foto, der Griff unten rechts ändert die Größe. Ein Foto, das zu einem Raum gehört, wandert mit dem Raum.</div>';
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
  if (k === 'room') { photoAttach(ph, t.value); commit(); renderAll(); }
  if (k === 'pdf') { ph.pdf = t.checked; commit(); }
}
$('#panel').addEventListener('click', e => { const b = e.target.closest('[data-pv]'); if (b) photoPanelAct(b.dataset.pv); });
$('#panel').addEventListener('change', e => { if (e.target.dataset && e.target.dataset.pvin) photoPanelInput(e.target); });

/* ---------- Projektdatei: Bilder mitspeichern ---------- */
async function projectFileJson() {
  if (!(P.photos || []).length) return JSON.stringify(P, null, 1);
  const data = await photoDataForFile(P);
  return JSON.stringify(Object.assign({}, P, {photoData: data}), null, 1);
}

// Aufräumen: nicht mehr benutzte Bilder aus der IndexedDB löschen (einige Sekunden nach dem Start)
setTimeout(() => { if (P) photoGC(); }, 8000);
