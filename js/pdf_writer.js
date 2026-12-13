/* MessApp – PDF erzeugen (kleine eigene Umsetzung, ohne Bibliothek)
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md).
   Koordinaten in Millimetern, Ursprung oben links, y nach unten (wie im Canvas).
   Schrift: die PDF-Standardschrift Helvetica (normal, fett, kursiv), Zeichensatz WinAnsi (deutsche Umlaute, °, ², ³, –, „“).
   Bilder: JPEG werden unverändert eingebettet (DCTDecode). Inhalte werden, wo der Browser es kann, komprimiert (FlateDecode). */
'use strict';

/* Zeichenbreiten der Helvetica (1/1000 der Schriftgröße) für die Zeichen 32…255 in WinAnsi */
const PDF_WIDTHS = {
  H: [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 761, 556, 0, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 0, 500, 667, 278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500],
  B: [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 761, 556, 0, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 0, 500, 667, 278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556],
};
PDF_WIDTHS.I = PDF_WIDTHS.H;   // kursiv hat dieselben Breiten
const PDF_FONTS = {H: ['F1', 'Helvetica'], B: ['F2', 'Helvetica-Bold'], I: ['F3', 'Helvetica-Oblique']};
// Unicode → WinAnsi (0x80…0x9F weichen von Latin-1 ab); Zeichen ohne Entsprechung werden ersetzt
const PDF_CP = {0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E,
  0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F};
const PDF_SUBST = {'≈': '~', '≥': '>=', '≤': '<=', '−': '-', '✓': '', '⚠': '!', '🔒': '', '📏': '', '✎': '', '→': '->', ' ': ' ', ' ': ' ', ' ': ' '};
function pdfEncode(s) {
  let out = '';
  for (const ch of String(s == null ? '' : s)) {
    if (PDF_SUBST[ch] != null) { out += pdfEncode(PDF_SUBST[ch]); continue; }
    const c = ch.codePointAt(0);
    if (c >= 32 && c < 127) out += ch;
    else if (c >= 0xA0 && c <= 0xFF) out += String.fromCharCode(c);
    else if (PDF_CP[c]) out += String.fromCharCode(PDF_CP[c]);
    else if (c === 10 || c === 9) out += ' ';
    else out += '?';
  }
  return out;
}
const pdfNum = v => { if (!isFinite(v)) v = 0; const s = (Math.round(v * 1000) / 1000).toString(); return s === '-0' ? '0' : s; };
const pdfStr = s => '(' + s.replace(/[\\()]/g, m => '\\' + m).replace(/\r/g, '\\r') + ')';
function pdfRGB(c) {
  if (Array.isArray(c)) return c;
  let h = String(c || '#000').replace('#', '');
  if (h.length === 3) h = h.split('').map(x => x + x).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

class PdfPage {
  constructor(doc, w, h) { this.doc = doc; this.w = w; this.h = h; this.ops = []; this.gs = new Set(); this.xo = new Set(); }
  op(s) { this.ops.push(s); return this; }
  save() { return this.op('q'); }
  restore() { return this.op('Q'); }
  stroke(c) { const [r, g, b] = pdfRGB(c); return this.op(pdfNum(r) + ' ' + pdfNum(g) + ' ' + pdfNum(b) + ' RG'); }
  fillColor(c) { const [r, g, b] = pdfRGB(c); return this.op(pdfNum(r) + ' ' + pdfNum(g) + ' ' + pdfNum(b) + ' rg'); }
  lw(mm) { return this.op(pdfNum(mm) + ' w'); }
  dash(arr) { return this.op('[' + (arr || []).map(pdfNum).join(' ') + '] 0 d'); }
  cap(k) { return this.op(({butt: 0, round: 1, square: 2}[k] || 0) + ' J'); }
  join(k) { return this.op(({miter: 0, round: 1, bevel: 2}[k] || 0) + ' j'); }
  alpha(a) {   // Deckkraft für Linien und Flächen
    const k = 'GS' + Math.round(a * 100); this.gs.add(k); this.doc.gstates.add(k); return this.op('/' + k + ' gs');
  }
  moveTo(x, y) { return this.op(pdfNum(x) + ' ' + pdfNum(y) + ' m'); }
  lineTo(x, y) { return this.op(pdfNum(x) + ' ' + pdfNum(y) + ' l'); }
  curveTo(x1, y1, x2, y2, x, y) { return this.op([x1, y1, x2, y2, x, y].map(pdfNum).join(' ') + ' c'); }
  close() { return this.op('h'); }
  rect(x, y, w, h) { return this.op([x, y, w, h].map(pdfNum).join(' ') + ' re'); }
  path(pts, close) { if (!pts.length) return this; this.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) this.lineTo(pts[i][0], pts[i][1]); if (close) this.close(); return this; }
  // Kreisbogen um (cx, cy), Winkel im Bildschirmsinn (y nach unten), a0 → a1
  arc(cx, cy, r, a0, a1, moveFirst = true) {
    const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2))), da = (a1 - a0) / n, k = 4 / 3 * Math.tan(da / 4);
    let a = a0;
    if (moveFirst) this.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); else this.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    for (let i = 0; i < n; i++) {
      const b = a + da, c0 = Math.cos(a), s0 = Math.sin(a), c1 = Math.cos(b), s1 = Math.sin(b);
      this.curveTo(cx + r * (c0 - k * s0), cy + r * (s0 + k * c0), cx + r * (c1 + k * s1), cy + r * (s1 - k * c1), cx + r * c1, cy + r * s1);
      a = b;
    }
    return this;
  }
  circle(cx, cy, r) { this.arc(cx, cy, r, 0, 2 * Math.PI); return this.close(); }
  doStroke() { return this.op('S'); }
  doFill(evenOdd) { return this.op(evenOdd ? 'f*' : 'f'); }
  doFillStroke(evenOdd) { return this.op(evenOdd ? 'B*' : 'B'); }
  clip(evenOdd) { return this.op(evenOdd ? 'W* n' : 'W n'); }
  // Linie in einem Zug
  line(a, b, opt = {}) {
    this.save(); if (opt.color) this.stroke(opt.color); if (opt.w != null) this.lw(opt.w); if (opt.dash) this.dash(opt.dash); if (opt.cap) this.cap(opt.cap);
    this.moveTo(a[0], a[1]).lineTo(b[0], b[1]).doStroke(); return this.restore();
  }
  polyline(pts, opt = {}) {
    if (pts.length < 2) return this;
    this.save(); if (opt.color) this.stroke(opt.color); if (opt.w != null) this.lw(opt.w); if (opt.dash) this.dash(opt.dash); this.cap('round'); this.join('round');
    this.path(pts, opt.close).doStroke(); return this.restore();
  }
  polygon(pts, opt = {}) {
    if (pts.length < 3) return this;
    this.save(); if (opt.fill) this.fillColor(opt.fill); if (opt.color) this.stroke(opt.color); if (opt.w != null) this.lw(opt.w); if (opt.dash) this.dash(opt.dash); if (opt.alpha != null) this.alpha(opt.alpha);
    this.path(pts, true);
    if (opt.fill && opt.color) this.doFillStroke(opt.evenOdd); else if (opt.fill) this.doFill(opt.evenOdd); else this.doStroke();
    return this.restore();
  }
  // Textbreite in mm (Schriftgröße in pt)
  textWidth(s, size, font = 'H') { return pdfTextWidth(s, size, font); }
  /* Text: size in pt; align left|center|right; valign baseline|middle|top|bottom; rot im Bildschirmsinn (Bogenmaß) */
  text(s, x, y, opt = {}) {
    const font = opt.font || 'H', size = opt.size || 9, mm = size * 25.4 / 72, enc = pdfEncode(s);
    if (!enc) return 0;
    const w = pdfTextWidth(enc, size, font, true), rot = opt.rot || 0, c = Math.cos(rot), sn = Math.sin(rot);
    let dx = opt.align === 'center' ? -w / 2 : opt.align === 'right' ? -w : 0;
    const dy = {middle: 0.35 * mm, top: 0.75 * mm, bottom: -0.22 * mm}[opt.valign] || 0;   // nach unten (Bildschirmsinn) verschieben
    const ox = x + c * dx - sn * dy, oy = y + sn * dx + c * dy;
    if (opt.bg) {   // Hintergrund hinter dem Text
      const pad = opt.pad != null ? opt.pad : 0.6, top = -0.78 * mm - pad, bot = 0.24 * mm + pad;
      const q = [[dx - pad, top], [dx + w + pad, top], [dx + w + pad, bot], [dx - pad, bot]].map(([u, v]) => [x + c * u - sn * (v + dy), y + sn * u + c * (v + dy)]);
      this.polygon(q, {fill: opt.bg, color: opt.border || null, w: opt.border ? 0.2 : null});
    }
    this.save().fillColor(opt.color || '#000');
    this.op('BT /' + PDF_FONTS[font][0] + ' ' + pdfNum(mm) + ' Tf ' + [c, sn, sn, -c, ox, oy].map(pdfNum).join(' ') + ' Tm ' + pdfStr(enc) + ' Tj ET');
    this.restore();
    return w;
  }
  // Text in eine Breite umbrechen; gibt die Zeilen zurück
  wrap(s, maxW, size, font = 'H') {
    const words = String(s || '').split(/\s+/), lines = []; let cur = '';
    words.forEach(wd => { const t = cur ? cur + ' ' + wd : wd; if (cur && pdfTextWidth(t, size, font) > maxW) { lines.push(cur); cur = wd; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  image(name, x, y, w, h) { this.xo.add(name); return this.save().op([w, 0, 0, -h, x, y + h].map(pdfNum).join(' ') + ' cm /' + name + ' Do').restore(); }
}
function pdfTextWidth(s, size, font = 'H', encoded) {
  const enc = encoded ? s : pdfEncode(s), W = PDF_WIDTHS[font] || PDF_WIDTHS.H;
  let u = 0; for (let i = 0; i < enc.length; i++) { const c = enc.charCodeAt(i); u += c >= 32 && c < 256 ? W[c - 32] || 556 : 556; }
  return u / 1000 * size * 25.4 / 72;
}

class PdfDoc {
  constructor(info = {}) { this.pages = []; this.images = []; this.gstates = new Set(); this.info = info; }
  addPage(w = 297, h = 210) { const p = new PdfPage(this, w, h); this.pages.push(p); return p; }
  // JPEG-Daten (Uint8Array) einbetten; Breite/Höhe in Pixeln werden aus der Datei gelesen
  addJpeg(bytes) {
    const sz = jpegSize(bytes); if (!sz) throw new Error('Bild ist kein lesbares JPEG');
    const name = 'Im' + (this.images.length + 1);
    this.images.push({name, bytes, w: sz.w, h: sz.h, comps: sz.comps});
    return {name, w: sz.w, h: sz.h};
  }
  async output() {
    const chunks = [], offs = [];
    let pos = 0;
    const put = s => { const b = typeof s === 'string' ? latin1Bytes(s) : s; chunks.push(b); pos += b.length; };
    const objs = [];   // [nr, (Kopf, Strom)] in Reihenfolge
    let nr = 0; const alloc = () => ++nr;
    const catalog = alloc(), pagesId = alloc(), infoId = alloc();
    const fontIds = {}; Object.keys(PDF_FONTS).forEach(k => { fontIds[k] = alloc(); });
    const gsIds = {}; [...this.gstates].forEach(k => { gsIds[k] = alloc(); });
    const imgIds = {}; this.images.forEach(im => { imgIds[im.name] = alloc(); });
    const pageIds = this.pages.map(() => [alloc(), alloc()]);
    const PT = 72 / 25.4;
    const body = [];
    body.push([catalog, '<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>']);
    body.push([pagesId, '<< /Type /Pages /Kids [' + pageIds.map(p => p[0] + ' 0 R').join(' ') + '] /Count ' + this.pages.length + ' >>']);
    const d = new Date(), z = n => String(n).padStart(2, '0');
    const dstr = 'D:' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
    body.push([infoId, '<< /Title ' + pdfStr(pdfEncode(this.info.title || 'Aufmaß')) + ' /Producer ' + pdfStr(pdfEncode(this.info.producer || 'MessApp')) + ' /CreationDate ' + pdfStr(dstr) + ' >>']);
    Object.keys(PDF_FONTS).forEach(k => body.push([fontIds[k], '<< /Type /Font /Subtype /Type1 /BaseFont /' + PDF_FONTS[k][1] + ' /Encoding /WinAnsiEncoding >>']));
    [...this.gstates].forEach(k => { const a = +k.slice(2) / 100; body.push([gsIds[k], '<< /Type /ExtGState /ca ' + pdfNum(a) + ' /CA ' + pdfNum(a) + ' >>']); });
    this.images.forEach(im => body.push([imgIds[im.name], '<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /' + (im.comps === 1 ? 'DeviceGray' : im.comps === 4 ? 'DeviceCMYK' : 'DeviceRGB') + ' /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>', im.bytes]));
    for (let i = 0; i < this.pages.length; i++) {
      const pg = this.pages[i], [pid, cid] = pageIds[i];
      const res = '<< /Font << ' + Object.keys(PDF_FONTS).map(k => '/' + PDF_FONTS[k][0] + ' ' + fontIds[k] + ' 0 R').join(' ') + ' >>' +
        (pg.gs.size ? ' /ExtGState << ' + [...pg.gs].map(k => '/' + k + ' ' + gsIds[k] + ' 0 R').join(' ') + ' >>' : '') +
        (pg.xo.size ? ' /XObject << ' + [...pg.xo].map(k => '/' + k + ' ' + imgIds[k] + ' 0 R').join(' ') + ' >>' : '') + ' >>';
      body.push([pid, '<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + pdfNum(pg.w * PT) + ' ' + pdfNum(pg.h * PT) + '] /Resources ' + res + ' /Contents ' + cid + ' 0 R >>']);
      // Seiteninhalt: mm, y nach unten
      const content = pdfNum(PT) + ' 0 0 ' + pdfNum(-PT) + ' 0 ' + pdfNum(pg.h * PT) + ' cm 1 J 1 j\n' + pg.ops.join('\n');
      const raw = latin1Bytes(content), zz = await pdfDeflate(raw);
      body.push([cid, '<< /Length ' + (zz || raw).length + (zz ? ' /Filter /FlateDecode' : '') + ' >>', zz || raw]);
    }
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    body.sort((a, b) => a[0] - b[0]).forEach(([id, dict, stream]) => {
      offs[id] = pos;
      put(id + ' 0 obj\n' + dict + '\n');
      if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
      put('endobj\n');
    });
    const xref = pos;
    let x = 'xref\n0 ' + (nr + 1) + '\n0000000000 65535 f \n';
    for (let i = 1; i <= nr; i++) x += String(offs[i] || 0).padStart(10, '0') + ' 00000 n \n';
    put(x + 'trailer\n<< /Size ' + (nr + 1) + ' /Root ' + catalog + ' 0 R /Info ' + infoId + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    const out = new Uint8Array(pos); let o = 0; chunks.forEach(c => { out.set(c, o); o += c.length; });
    return out;
  }
}
function latin1Bytes(s) { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
async function pdfDeflate(bytes) {
  if (typeof CompressionStream === 'undefined' || bytes.length < 512) return null;
  try {
    const cs = new CompressionStream('deflate'), w = cs.writable.getWriter(); w.write(bytes); w.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  } catch (_) { return null; }
}
// Größe eines JPEG aus dem SOF-Abschnitt
function jpegSize(b) {
  if (!b || b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if ((m >= 0xC0 && m <= 0xC3) || (m >= 0xC5 && m <= 0xC7) || (m >= 0xC9 && m <= 0xCB) || (m >= 0xCD && m <= 0xCF)) return {h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], comps: b[i + 9]};
    if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    i += 2 + len;
  }
  return null;
}
