/* MessApp – quick entry right at the dimension
   Part of the app, loaded by index.html in a fixed order (see docs/ARCHITECTURE.md).

   Tap a number in the drawing (wall dimension in the plan, any dimension in a section): a small field
   appears next to the finger. The dimension is also the target for the laser; alternatively type it in. */
'use strict';

const QE = {path: null};
function openQE(path, p) {
  const f = field(path); if (!f) return;
  QE.path = path;
  if (f.kind === 'len') UI.active = path;   // a laser value lands directly here
  const m = f.get(), ang = f.kind === 'ang', est = f.est ? f.est() : null;
  const cur = m ? (ang ? fmt(m.v, 1) : fmt(m.v, P.settings.decimals)) : '';
  const ph = est != null && isFinite(est) ? '≈' + fmt(est, ang ? 1 : 2) : (ang ? 'Grad' : 'Meter');
  const laserOk = Laser.state === 'ok';
  const el = $('#qe');
  el.innerHTML = '<div class="qh">' + esc(f.label) + '</div>' +
    '<div class="qr"><input id="qeIn" inputmode="decimal" autocomplete="off" value="' + cur + '" placeholder="' + ph + '"><span class="u">' + (ang ? '°' : 'm') + '</span><button class="btn pri" data-qe="ok">✓</button></div>' +
    (f.kind === 'len' ? '<div class="qn">' + (laserOk ? '📏 Jetzt am Laser messen: der Wert landet hier.' : 'Messen: Laser verbinden, dann am Laser auslösen. Oder eintippen.') + '</div>' : '') +
    '<div class="qb">' + (m ? '<button class="btn sm" data-qe="clear">Wert löschen</button>' : '') +
    (f.kind === 'len' && !m && est != null && isFinite(est) ? '<button class="btn sm" data-qe="lock">≈ übernehmen</button>' : '') +
    '<button class="btn sm" data-qe="close">Schließen</button></div>';
  el.classList.add('on');
  const W = el.offsetWidth || 270, H = el.offsetHeight || 140;
  let x = p[0] - W / 2, y = p[1] + 22;
  if (y + H > CH - 8) y = p[1] - H - 22;
  el.style.left = clamp(x, 8, Math.max(8, CW - W - 8)) + 'px'; el.style.top = clamp(y, 8, Math.max(8, CH - H - 8)) + 'px';
  if (ang || !penSeen) setTimeout(() => { const i = $('#qeIn'); if (i && QE.path === path) i.focus(); }, 30);
  renderTarget(); renderPanel(); draw();
}
function closeQE() {
  if (!QE.path) return;
  QE.path = null; $('#qe').classList.remove('on'); $('#qe').innerHTML = ''; draw();
}
function qeCommit() {
  const path = QE.path, inp = $('#qeIn'); if (!path || !inp) return;
  const txt = inp.value; closeQE();
  if (parseNum(txt) === null) { renderAll(); return; }   // empty: change nothing
  commitEdit(path, txt);
}
function initQE() {
  const el = $('#qe');
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-qe]'); if (!b) return;
    const k = b.dataset.qe, path = QE.path, f = field(path);
    if (k === 'ok') { qeCommit(); return; }
    if (k === 'close') { closeQE(); return; }
    if (k === 'clear' && f) { f.set(null); commit(); closeQE(); renderAll(); toast(f.label + ' gelöscht'); return; }
    if (k === 'lock' && f) { const e2 = f.est(); closeQE(); toggleLock(path, e2); }
  });
  el.addEventListener('keydown', e => {
    if (e.target.id !== 'qeIn') return;
    if (e.key === 'Enter') { e.preventDefault(); qeCommit(); }
    if (e.key === 'Escape') closeQE();
  });
}
