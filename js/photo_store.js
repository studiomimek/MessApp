/* MessApp – photos: store image data (IndexedDB) and prepare it
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md).
   The images themselves are NOT in the project P (localStorage would be too small), but in the
   IndexedDB "messapp-photos", key = photo id. The project only holds position, size and marks.
   In the project file (.messapp.json) the images are saved as data: URLs under "photoData". */
'use strict';

const PHOTO_MAX = 2400, THUMB_MAX = 480, PHOTO_Q = 0.86;
const PhotoDB = {
  db: null, mem: new Map(), failed: false,
  open() {
    if (this.db) return Promise.resolve(this.db);
    if (this.failed || !window.indexedDB) return Promise.resolve(null);
    return new Promise(res => {
      let rq;
      try { rq = indexedDB.open('messapp-photos', 1); } catch (_) { this.failed = true; res(null); return; }
      rq.onupgradeneeded = () => rq.result.createObjectStore('img');
      rq.onsuccess = () => { this.db = rq.result; res(this.db); };
      rq.onerror = () => { this.failed = true; console.warn('IndexedDB nicht verfügbar', rq.error); res(null); };
    });
  },
  async tx(mode, fn) {
    const db = await this.open();
    if (!db) return fn(null);
    return new Promise((res, rej) => {
      const t = db.transaction('img', mode), st = t.objectStore('img'); let out;
      const r = fn(st); if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  // rec = {full: Blob, thumb: Blob, w, h}
  async put(id, rec) { this.mem.set(id, rec); try { await this.tx('readwrite', st => st && st.put(rec, id)); } catch (e) { console.warn(e); toast('Foto nur vorläufig gespeichert: ' + e.message); } },
  async get(id) { if (this.mem.has(id)) return this.mem.get(id); try { const r = await this.tx('readonly', st => st && st.get(id)); if (r) this.mem.set(id, r); return r || null; } catch (_) { return null; } },
  async del(id) { this.mem.delete(id); try { await this.tx('readwrite', st => st && st.delete(id)); } catch (_) {} },
  async keys() { try { return (await this.tx('readonly', st => st && st.getAllKeys())) || [...this.mem.keys()]; } catch (_) { return [...this.mem.keys()]; } },
};

// Load an image from a file (the browser applies the EXIF rotation), scale it down, store as JPEG
async function loadImageEl(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image(); im.decoding = 'async';
    await new Promise((res, rej) => { im.onload = res; im.onerror = () => rej(new Error('Bild nicht lesbar')); im.src = url; });
    return im;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
function scaledJpeg(src, sw, sh, max, q) {
  const k = Math.min(1, max / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
  return new Promise(res => c.toBlob(b => res({blob: b, w, h}), 'image/jpeg', q));
}
async function prepPhoto(file) {
  const im = await loadImageEl(file);
  const full = await scaledJpeg(im, im.naturalWidth, im.naturalHeight, PHOTO_MAX, PHOTO_Q);
  const th = await scaledJpeg(im, im.naturalWidth, im.naturalHeight, THUMB_MAX, 0.8);
  return {full: full.blob, thumb: th.blob, w: full.w, h: full.h};
}

// Images for drawing (preview in the plan, full image in the photo view), loads in the background
const photoImgs = new Map();   // id → {thumb, full, busyT, busyF}
function photoImage(id, wantFull) {
  let e = photoImgs.get(id); if (!e) { e = {}; photoImgs.set(id, e); }
  const k = wantFull ? 'full' : 'thumb';
  if (e[k]) return e[k];
  if (!e['busy' + k]) {
    e['busy' + k] = true;
    PhotoDB.get(id).then(rec => rec && rec[k] ? loadImageEl(rec[k]) : null).then(im => { if (im) { e[k] = im; draw(); if (typeof pvDraw === 'function') pvDraw(); } else e.missing = true; })
      .catch(() => { e.missing = true; });
  }
  return wantFull ? e.thumb || null : null;   // show the preview while the full image is loading
}
const photoMissing = id => !!(photoImgs.get(id) || {}).missing;

const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
async function dataURLToBlob(u) { return (await fetch(u)).blob(); }

// Project file: attach images as data: URLs, or put them back into IndexedDB when opening
async function photoDataForFile(p) {
  const out = {};
  for (const ph of p.photos || []) { const rec = await PhotoDB.get(ph.id); if (rec && rec.full) out[ph.id] = await blobToDataURL(rec.full); }
  return out;
}
async function importPhotoData(p) {
  const data = p.photoData; delete p.photoData;
  if (!data) return 0;
  let k = 0;
  for (const id of Object.keys(data)) {
    try {
      const blob = await dataURLToBlob(data[id]), im = await loadImageEl(blob), th = await scaledJpeg(im, im.naturalWidth, im.naturalHeight, THUMB_MAX, 0.8);
      await PhotoDB.put(id, {full: blob, thumb: th.blob, w: im.naturalWidth, h: im.naturalHeight}); photoImgs.delete(id); k++;
    } catch (e) { console.warn('Foto ' + id + ' nicht lesbar', e); }
  }
  return k;
}
// Delete images that are referenced neither by the project nor by a backup in the browser
async function photoGC() {
  try {
    const used = new Set((P.photos || []).map(ph => ph.id));
    for (let i = 1; i <= 3; i++) { try { const b = JSON.parse(localStorage.getItem(LS_BAK + i) || 'null'); (b && b.photos || []).forEach(ph => used.add(ph.id)); } catch (_) {} }
    hist.forEach(s => { if (s.indexOf('"photos"') >= 0) try { (JSON.parse(s).photos || []).forEach(ph => used.add(ph.id)); } catch (_) {} });
    for (const id of await PhotoDB.keys()) if (!used.has(id)) await PhotoDB.del(id);
  } catch (e) { console.warn(e); }
}
