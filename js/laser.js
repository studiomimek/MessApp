/* MessApp – Laser: Bosch UniversalDistance 50C über Web Bluetooth
   Teil der App, wird von index.html in fester Reihenfolge geladen (siehe doku/ARCHITEKTUR.md). */
'use strict';

/* =========================================================
   10  Laser: Bosch UniversalDistance 50C über Web Bluetooth (Bluefy)
   Protokoll siehe Projektgedächtnis: Dienst FDE8, ein Merkmal für Senden und Empfangen,
   Rahmen C0 cmd len data crc, CRC-8 Polynom 0xA6 Startwert 0xAA.
   ========================================================= */
const Laser = (() => {
  const SVC = '0000fde8-0000-1000-8000-00805f9b34fb';
  const CHR = '02a6c0d2-0451-4000-b000-fb3210111989';
  const MODES = {1: 'Länge', 2: 'Dauermessung', 10: 'Indirekte Höhe', 11: 'Indirekte Länge', 13: 'Doppelt indirekte Höhe', 16: 'Länge addiert', 17: 'Länge subtrahiert'};
  const OTHER = {3: 'Fläche', 4: 'Fläche', 5: 'Volumen', 6: 'Volumen', 7: 'Volumen', 8: 'Winkel', 14: 'Wandfläche', 15: 'Wandfläche', 18: 'Fläche', 19: 'Fläche', 20: 'Volumen', 21: 'Volumen', 22: 'Libelle'};
  const REF = ['Vorderkante', 'Stativ', 'Hinterkante', 'Pin'];
  let dev = null, ch = null, state = 'off', manual = false, queue = Promise.resolve();
  let buf = [], bufT = null, lastCmd = null, lastKey = '', reconBusy = false, reconStop = false, measT = null;
  const hooked = new WeakSet(), devHooked = new WeakSet();
  const lines = [];

  const h2 = b => b.toString(16).padStart(2, '0').toUpperCase();
  const hex = a => Array.from(a, h2).join(' ');
  function crc8(bytes) {
    let c = 0xAA;
    for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = (c & 0x80) ? ((c << 1) ^ 0xA6) & 0xFF : (c << 1) & 0xFF; }
    return c;
  }
  const frame = (cmd, data = []) => { const f = [0xC0, cmd, data.length, ...data]; f.push(crc8(f)); return new Uint8Array(f); };
  function normUuid(u) {
    u = String(u).toLowerCase();
    if (/^[0-9a-f]{4}$/.test(u)) return '0000' + u + '-0000-1000-8000-00805f9b34fb';
    if (/^[0-9a-f]{8}$/.test(u)) return u + '-0000-1000-8000-00805f9b34fb';
    return u;
  }
  function errText(e) {
    if (typeof e === 'number') return 'Bluefy-Fehler ' + e + (e === 2 ? ' (Laser nicht erreichbar oder Auswahl abgebrochen)' : '');
    if (e && (e.name || e.message)) return (e.name || '') + ': ' + (e.message || '');
    let s; try { s = JSON.stringify(e); } catch (_) {}
    return (s && s !== '{}' ? s : String(e));
  }
  function log(msg) {
    const t = new Date();
    lines.push(t.toLocaleTimeString('de-DE') + '.' + String(t.getMilliseconds()).padStart(3, '0') + '  ' + msg);
    if (lines.length > 3000) lines.splice(0, 500);
    if ($('#ovLog').classList.contains('on')) { const el = $('#logTxt'); el.value = lines.join('\n'); el.scrollTop = el.scrollHeight; }
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + ': Zeitüberschreitung')), ms))]);
  const connected = () => !!(dev && dev.gatt && dev.gatt.connected && ch);

  function setState(s) { state = s; updateLaserUI(); }
  function updateLaserUI() {
    const pill = $('#laserPill'), b = $('#bMeasure');
    const name = dev ? (dev.name || 'Laser') : 'Laser';
    pill.className = 'pill ' + ({ok: 'ok', busy: 'busy', lost: 'lost'}[state] || '');
    pill.textContent = state === 'ok' ? name : state === 'busy' ? 'Verbinde …' : 'Laser verbinden';
    pill.title = state === 'ok' ? 'Verbunden – tippen zeigt das Protokoll' : 'Tippen: Laser in der Liste auswählen';
    b.classList.toggle('off', state !== 'ok');
  }

  function send(bytes, label) {
    queue = queue.then(async () => {
      if (!ch) { log('✗ Nicht verbunden: ' + (label || hex(bytes))); return; }
      lastCmd = bytes[0] === 0xC0 ? bytes[1] : null;
      log('→ ' + hex(bytes) + (label ? '   (' + label + ')' : ''));
      try {
        const p = ch.properties || {};
        if (p.write && ch.writeValueWithResponse) await ch.writeValueWithResponse(bytes);
        else if (ch.writeValueWithoutResponse) await ch.writeValueWithoutResponse(bytes);
        else await ch.writeValue(bytes);
      } catch (e) { log('✗ Senden fehlgeschlagen: ' + errText(e)); }
      await sleep(60);
    });
    return queue;
  }

  // ---- Verbinden ----
  async function pick(all) {
    const bt = navigator.bluetooth;
    if (!bt) { toast('Kein Web Bluetooth: bitte die Seite in Bluefy öffnen'); log('✗ Web Bluetooth nicht verfügbar'); return; }
    reconStop = true;
    const t0 = Date.now();
    let d;
    log(all ? 'Geräteauswahl: alle Geräte' : 'Geräteauswahl: Bosch-Dienst FDE8');
    try {
      d = await bt.requestDevice(all ? {acceptAllDevices: true, optionalServices: [SVC]} : {filters: [{services: [0xFDE8]}, {services: [SVC]}], optionalServices: [SVC]});
    } catch (e) {
      if (!all && Date.now() - t0 < 700) {
        log('   Filter abgelehnt (' + errText(e) + '), zweiter Versuch');
        try { d = await bt.requestDevice({filters: [{services: [SVC]}], optionalServices: [SVC]}); }
        catch (e2) { log('✗ Keine Auswahl: ' + errText(e2)); return; }
      } else { log('✗ Keine Auswahl: ' + errText(e)); reconStop = false; setState(dev ? 'lost' : 'off'); return; }
    }
    reconStop = false;
    await use(d);
  }
  async function use(d) {
    if (dev && dev !== d && dev.gatt && dev.gatt.connected) { manual = true; try { dev.gatt.disconnect(); } catch (_) {} }
    dev = d; manual = false;
    log('Gerät: „' + (d.name || '(ohne Namen)') + '“');
    if (!devHooked.has(d)) { d.addEventListener('gattserverdisconnected', onDisc); devHooked.add(d); }
    try { localStorage.setItem('messapp.laserId', d.id); } catch (_) {}
    const ok = await connect();
    if (!ok) { toast('Laser nicht erreichbar: Laser einschalten, Bluetooth am Laser an, dann nochmal „Laser verbinden“'); if (P.settings.autoConnect) reconnectLoop(30); }
  }
  let failRun = 0;
  async function connect(quiet) {
    if (!dev) return false;
    setState('busy');
    try {
      const server = await withTimeout(dev.gatt.connect(), 12000, 'Verbinden');
      let svc = null;
      try {
        const all = await server.getPrimaryServices();
        svc = all.find(s => normUuid(s.uuid) === SVC) || null;
      } catch (e) { log('   Dienstliste nicht lesbar (' + errText(e) + ')'); }
      if (!svc) svc = await server.getPrimaryService(SVC);
      const cs = await svc.getCharacteristics();
      const c = cs.find(x => normUuid(x.uuid) === CHR) || cs.find(x => x.properties.notify);
      if (!c) throw new Error('Bosch-Merkmal nicht gefunden');
      ch = c;
      if (!hooked.has(c)) { c.addEventListener('characteristicvaluechanged', onNotify); hooked.add(c); }
      await c.startNotifications();
      log('✓ Verbunden, Empfang aktiv');
      failRun = 0;
      setState('ok');
      await send(frame(85, [1, 0]), 'AutoSync an: Laser sendet Messungen selbst');
      awake(true);
      return true;
    } catch (e) {
      failRun++;
      if (!quiet || failRun === 1) log('✗ Verbindung fehlgeschlagen: ' + errText(e));
      ch = null;
      try { if (dev.gatt.connected) dev.gatt.disconnect(); } catch (_) {}
      setState(dev ? 'lost' : 'off');
      return false;
    }
  }
  function onDisc() {
    ch = null;
    awake(false);
    if (manual) { log('Getrennt (von Hand)'); setState('off'); return; }
    log('✗ Laser hat die Verbindung getrennt');
    setState('lost');
    if (P.settings.autoConnect) reconnectLoop(90);
  }
  // Wiederverbinden mit Zeitlimit (Sekunden); danach muss der Nutzer „Laser verbinden“ tippen
  async function reconnectLoop(limitS) {
    if (reconBusy) return;
    reconBusy = true; reconStop = false; failRun = 0;
    const t0 = Date.now();
    let n = 0;
    try {
      while (dev && !manual && !reconStop && !connected() && Date.now() - t0 < limitS * 1000 && P.settings.autoConnect) {
        n++;
        if (n === 1) log('Verbinde neu …');
        if (await connect(true)) break;
        if (n > 1) log('   noch nicht erreichbar (Versuch ' + n + ')');
        await sleep(Math.min(2000 + n * 1500, 8000));
      }
    } finally { reconBusy = false; }
    if (!connected() && dev && !reconStop) { log('Automatisches Verbinden beendet. Laser einschalten, dann oben „Laser verbinden“ tippen.'); setState('lost'); }
  }
  async function auto() {
    const bt = navigator.bluetooth;
    if (!bt || typeof bt.getDevices !== 'function' || !P.settings.autoConnect) return;
    let ds = [];
    try { ds = await bt.getDevices(); } catch (e) { log('Frühere Geräte nicht abrufbar: ' + errText(e)); return; }
    let last = null; try { last = localStorage.getItem('messapp.laserId'); } catch (_) {}
    const d = ds.find(x => x.id === last) || ds.find(x => /^UD|bosch|plr|glm/i.test(x.name || ''));
    if (d) { log('Früherer Laser gefunden: „' + (d.name || '') + '“'); dev = d; if (!devHooked.has(d)) { d.addEventListener('gattserverdisconnected', onDisc); devHooked.add(d); } reconnectLoop(12); }
  }
  // Tippen auf „Laser verbinden“: immer die Geräteauswahl von Bluefy (zuverlässigster Weg)
  async function tap() {
    if (state === 'ok') { openLog(); return; }
    manual = false;
    pick(false);
  }
  function disconnect() { if (dev && dev.gatt && dev.gatt.connected) { manual = true; dev.gatt.disconnect(); } }
  async function measure() {
    if (!connected()) { toast('Laser ist nicht verbunden: bitte in der Liste auswählen'); manual = false; pick(false); return; }
    const ref = P.settings.measRef === 'front' ? 0 : 2;
    await send(frame(64, [ref]), 'Messen (Direktbefehl, ' + REF[ref] + ')');
    clearTimeout(measT);
    measT = setTimeout(() => log('   Keine Antwort auf die Messung'), 4000);
  }
  function awake(on) {
    try { if (navigator.bluetooth && typeof navigator.bluetooth.setScreenDimEnabled === 'function') navigator.bluetooth.setScreenDimEnabled(!(on && P.settings.keepAwake)); } catch (_) {}
  }

  // ---- Empfang ----
  function onNotify(e) {
    const v = e.target.value;
    const bytes = Uint8Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    log('← ' + hex(bytes));
    feed(bytes);
  }
  function frameLen(a) {
    if (a[0] === 0xC0) return a.length < 3 ? null : a[2] + 4;
    if (a[0] > 0x3F) return -1;
    return a.length < 2 ? null : a[1] + 3;
  }
  function feed(bytes) {
    clearTimeout(bufT);
    buf.push(...bytes);
    while (buf.length) {
      const need = frameLen(buf);
      if (need === -1 || need > 80) { log('   Unbekanntes Format, verworfen'); buf = []; return; }
      if (need === null || buf.length < need) { bufT = setTimeout(() => { if (buf.length) { log('   Unvollständig, verworfen: ' + hex(buf)); buf = []; } }, 1500); return; }
      const f = buf.slice(0, need); buf = buf.slice(need);
      handle(f);
    }
  }
  function handle(f) {
    if (crc8(f.slice(0, -1)) !== f[f.length - 1]) { log('   Prüfsumme falsch, verworfen'); return; }
    if (f[0] === 0xC0) {
      const cmd = f[1], d = f.slice(3, -1);
      if (cmd === 85 && d.length >= 16) return edc(d, 'Taste am Laser');
      return log('   Meldung vom Laser: Befehl ' + cmd + ', ' + d.length + ' Byte');
    }
    const st = f[0], d = f.slice(2, -1);
    if (st !== 0) { log('   Fehlerstatus ' + st); if (lastCmd === 64) { clearTimeout(measT); toast('Laser meldet Fehler ' + st); } return; }
    if (d.length === 4 && lastCmd === 64) {
      clearTimeout(measT);
      const raw = (d[0] | (d[1] << 8) | (d[2] << 16) | (d[3] << 24)) >>> 0;
      if (!raw) { log('   Messfehler (0)'); toast('Messfehler am Laser – nochmal messen'); return; }
      const m = Math.round(raw * 50) / 1e6;
      log('   Messwert (Direktbefehl): ' + m.toFixed(4) + ' m');
      return deliver(m, 'Direktbefehl');
    }
    if (d.length >= 16) return edc(d, 'Antwort');
  }
  function edc(d, src) {
    const dm = d[0] >> 2, ref = d[0] & 3, id = d[2] | (d[3] << 8);
    const dv = new DataView(Uint8Array.from(d).buffer);
    const r = dv.getFloat32(4, true), c1 = dv.getFloat32(8, true);
    if (dm === 63) { log('   Laser meldet Fehler Nr. ' + dv.getUint32(4, true)); toast('Fehler am Laser'); return; }
    if (dm === 0 || dm >= 59) { log('   Statusmeldung (Modus ' + dm + ', Bezug ' + REF[ref] + ')'); return; }
    const key = id + ':' + r.toFixed(5);
    if (MODES[dm]) {
      if (!(r > 0)) { log('   ' + MODES[dm] + ' ohne Ergebnis' + (c1 ? ', Zwischenwert ' + c1.toFixed(4) : '')); return; }
      if (key === lastKey) { log('   doppelt, ignoriert'); return; }
      lastKey = key;
      const m = Math.round(r * 1e5) / 1e5;
      log('   ' + MODES[dm] + ': ' + m.toFixed(4) + ' m · Bezug ' + REF[ref] + ' · Nr. ' + id + ' · ' + src);
      return deliver(m, MODES[dm] + ', ' + REF[ref]);
    }
    log('   ' + (OTHER[dm] || 'Modus ' + dm) + ': ' + r.toFixed(4) + ' (wird nicht übernommen)');
    toast((OTHER[dm] || 'Dieser Modus') + ' wird nicht übernommen – am Laser „Länge“ wählen');
  }
  function deliver(m, info) {
    if (!(m > 0 && m < 300)) return;
    assignValue(m, 'laser', info);
  }

  // Testzugang (für automatische Tests ohne Gerät)
  return {pick, use, auto, tap, measure, disconnect, log, lines, crc8, frame, updateLaserUI, get state() { return state; }, _handle: handle, _feed: feed};
})();
