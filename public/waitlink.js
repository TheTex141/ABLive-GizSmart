/* AB Live GizSmart - "Wait times" web page controls (Output tab of both versions):
 * where to open it (with QR codes for phones), what it shows, and the live screen switch. */
(function (root) {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CSS = `
  .wl { display:grid; gap:10px; }
  .wl-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .wl-grid { display:grid; grid-template-columns: 160px minmax(0,1fr); gap:6px 10px; align-items:center; max-width:640px; }
  .wl-grid input[type=text], .wl-grid select { width:100%; min-width:0; box-sizing:border-box; }
  .wl-chk { display:flex; gap:8px; align-items:center; }
  .wl-urls { display:flex; flex-wrap:wrap; gap:14px; }
  .wl-url { display:flex; gap:10px; align-items:center; }
  .wl-url .qr { width:96px; height:96px; background:#fff; padding:4px; border-radius:4px; flex:none; }
  .wl-url .qr svg { width:100%; height:100%; display:block; }
  .wl-url a { font: 600 14px var(--mono, monospace); word-break:break-all; color:inherit; }
  .wl-note { font-size:12px; opacity:.75; margin:0; }
  .wl-seg button.on { outline:2px solid currentColor; }`;
  const DEF = { title: 'Wait times', subtitle: 'Estimated wait for a seat · updates live', games: true, round: 5, buffer: 0, hideClosed: false, couches: true };

  function mount(el, app, opts = {}) {
    if (!document.getElementById('wl-css')) { const s = document.createElement('style'); s.id = 'wl-css'; s.textContent = CSS; document.head.appendChild(s); }
    const B = opts.btn || '', I = opts.input || '';
    el.innerHTML = `<div class="wl">
      <p class="wl-note">A web page with the estimated wait for each row, worked out from the sessions running now (Gizmo times and app bookings) and the reservations queued for that row. It updates live. Open it on phones, a TV or a tablet on the venue Wi-Fi, or show it on the live screen.</p>
      <div class="wl-row"><span>Live screen shows</span><span class="wl-seg wl-row"><button class="${B}" data-scr="main">Seat map &amp; games</button><button class="${B}" data-scr="wait">Wait times</button></span></div>
      <div class="wl-urls" data-r="urls"></div>
      <div class="wl-grid">
        <span>Page title</span><input type="text" class="${I}" data-w="title">
        <span>Line under the title</span><input type="text" class="${I}" data-w="subtitle">
        <span>Round waits to</span><select class="${I}" data-w="round"><option value="1">the minute</option><option value="5">5 minutes</option><option value="10">10 minutes</option><option value="15">15 minutes</option></select>
        <span>Changeover time</span><select class="${I}" data-w="buffer"><option value="0">none</option><option value="2">add 2 min</option><option value="5">add 5 min</option><option value="10">add 10 min</option></select>
        <span></span><label class="wl-chk"><input type="checkbox" data-w="games"> Show each row's games</label>
        <span></span><label class="wl-chk"><input type="checkbox" data-w="couches"> Include couches</label>
        <span></span><label class="wl-chk"><input type="checkbox" data-w="hideClosed"> Hide closed rows</label>
      </div>
      <p class="wl-note">Other devices must be on the same network as this PC. If the page won't open on a phone, allow GizSmart through Windows Firewall (Private networks).</p>
    </div>`;
    const $$ = (s) => [...el.querySelectorAll(s)];
    let urlsDone = false;
    async function urls() {
      const j = await (await fetch('/api/lan')).json().catch(() => null);
      const local = `${location.origin}/wait`;
      const list = j && j.urls.length ? j.urls.map((u) => u + '/wait') : [local];
      el.querySelector('[data-r="urls"]').innerHTML = list.map((u) => `<div class="wl-url"><div class="qr">${root.makeQR ? root.makeQR(u) : ''}</div><div><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a><div class="wl-row" style="margin-top:6px"><button class="${B}" data-open="${esc(u)}">Open</button><button class="${B}" data-copy="${esc(u)}">Copy</button></div></div></div>`).join('');
      urlsDone = true;
    }
    function sync() {
      const d = app.display || {}, w = { ...DEF, ...(d.wait || {}) };
      for (const inp of $$('[data-w]')) { if (inp === document.activeElement) continue; const k = inp.dataset.w; if (inp.type === 'checkbox') inp.checked = !!w[k]; else inp.value = w[k]; }
      for (const b of $$('[data-scr]')) b.classList.toggle('on', (d.screen || 'main') === b.dataset.scr);
      if (!urlsDone) urls();
    }
    const saveD = (fn) => { const d = JSON.parse(JSON.stringify(app.display || {})); fn(d); app.saveDisplay(d); };
    el.addEventListener('change', (e) => {
      const k = e.target.dataset.w; if (!k) return;
      const v = e.target.type === 'checkbox' ? e.target.checked : ['round', 'buffer'].includes(k) ? +e.target.value : e.target.value;
      saveD((d) => { d.wait = { ...DEF, ...(d.wait || {}), [k]: v }; });
    });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.scr) { saveD((d) => { d.screen = b.dataset.scr; }); opts.toast && opts.toast(b.dataset.scr === 'wait' ? 'The live screen now shows wait times.' : 'The live screen now shows the seat map and games.'); }
      if (b.dataset.open) window.open(b.dataset.open, '_blank');
      if (b.dataset.copy) { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1500); } catch (x) {} }
    });
    sync();
    return { sync };
  }
  root.WaitLink = { mount };
})(typeof window !== 'undefined' ? window : globalThis);
