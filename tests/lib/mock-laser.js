// Replica of the Bosch UniversalDistance 50C for tests (Web Bluetooth interface as in Bluefy: UUIDs upper-case and shortened)
(() => {
  function crc8(bytes) { let c = 0xAA; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = (c & 0x80) ? ((c << 1) ^ 0xA6) & 0xFF : (c << 1) & 0xFF; } return c; }
  const L = window.__laser = {sent: [], uid: 30, connectFails: 0, dist: 2.145, silent: false};
  const ch = new EventTarget();
  ch.uuid = '02A6C0D2-0451-4000-B000-FB3210111989';
  ch.properties = {writeWithoutResponse: true, notify: true, write: false, read: false, indicate: false};
  ch.startNotifications = async () => ch;
  function emit(arr) {
    const f = arr.slice(); f.push(crc8(f));
    const u = new Uint8Array(f);
    ch.value = new DataView(u.buffer);
    ch.dispatchEvent(new Event('characteristicvaluechanged'));
  }
  function edc(dm, ref, m) {
    const d = new Uint8Array(16), dv = new DataView(d.buffer);
    d[0] = (dm << 2) | ref; d[1] = 1; d[2] = L.uid & 255; d[3] = L.uid >> 8;
    dv.setFloat32(4, m, true);
    return Array.from(d);
  }
  ch.writeValueWithoutResponse = async bytes => {
    const b = Array.from(bytes); L.sent.push(b.map(x => x.toString(16).padStart(2, '0')).join(' '));
    if (L.silent) return;
    setTimeout(() => {
      if (b[1] === 0x55) emit([0x00, 0x10, ...edc(0, 2, 0)]);
      else if (b[1] === 0x40) { const raw = Math.round(L.dist / 50e-6); emit([0x00, 0x04, raw & 255, (raw >> 8) & 255, (raw >> 16) & 255, (raw >> 24) & 255]); }
      else emit([0x00, 0x00]);
    }, 30);
  };
  // Measure button on the laser
  L.press = (m, dm = 1) => { L.uid++; emit([0xC0, 0x55, 0x10, ...edc(dm, 2, m)]); };
  L.pressTwice = m => { L.uid++; const f = [0xC0, 0x55, 0x10, ...edc(1, 2, m)]; emit(f); emit(f); };
  const svc = {uuid: 'FDE8', getCharacteristics: async () => [ch]};
  const dis = {uuid: '180A', getCharacteristics: async () => []};
  const server = {getPrimaryServices: async () => [dis, svc], getPrimaryService: async () => svc};
  const dev = new EventTarget();
  dev.id = 'dev-0001'; dev.name = 'UD 50C x0001';
  dev.gatt = {connected: false,
    connect: async () => { if (L.connectFails > 0) { L.connectFails--; throw Object.assign(new Error('Device out of range'), {name: 'NetworkError'}); } dev.gatt.connected = true; return server; },
    disconnect: () => { if (!dev.gatt.connected) return; dev.gatt.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); }};
  L.drop = () => { dev.gatt.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); };
  L.dev = dev;
  const bt = {requestDevice: async () => dev, getDevices: async () => (L.known ? [dev] : []), getAvailability: async () => true, setScreenDimEnabled: v => { L.dim = v; },
    addEventListener() {}, removeEventListener() {}};
  Object.defineProperty(navigator, 'bluetooth', {value: bt, configurable: true});
})();
