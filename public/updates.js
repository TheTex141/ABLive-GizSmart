/* AB Live GizSmart - in-app updates (UI). The work happens in updater.js (main process):
 * it checks the GitHub Releases page, downloads the new installer in the background and installs it when the
 * app closes (or now, with "Restart & update"). Here: the header badge, the Updates panel and a small notice. */
(function (root) {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CSS = `
  .upd-ov { position:fixed; inset:0; z-index:9000; display:none; align-items:center; justify-content:center; background:rgba(0,0,0,.5); }
  .upd-ov.on { display:flex; }
  .upd-box { width:min(560px, calc(100vw - 32px)); max-height:calc(100vh - 40px); overflow:auto; display:grid; gap:12px; padding:20px 22px; }
  .upd-box h3 { margin:0; font-size:18px; }
  .upd-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .upd-chk { display:flex; gap:8px; align-items:center; font-size:13px; }
  .upd-bar { height:8px; border-radius:4px; overflow:hidden; background:rgba(127,127,127,.25); }
  .upd-bar i { display:block; height:100%; background:#2ee59d; transition:width .3s; }
  .upd-notes { white-space:pre-wrap; font-size:12px; max-height:180px; overflow:auto; padding:8px 10px; opacity:.85; }
  .upd-small { font-size:12px; opacity:.7; margin:0; }
  .upd-st { font-size:14px; }
  /* modern */
  .upd-v2 .upd-box { background:#141821; color:#f4f6fb; border:1px solid rgba(255,255,255,.12); border-radius:12px; box-shadow:0 20px 60px rgba(0,0,0,.6); font-family:inherit; }
  .upd-v2 .upd-notes { background:rgba(255,255,255,.05); border-radius:6px; }
  .upd-v2 button { font:inherit; font-size:13px; padding:7px 14px; border-radius:6px; border:1px solid rgba(255,255,255,.18); background:transparent; color:inherit; cursor:pointer; }
  .upd-v2 button.pri { background:#ff4655; border-color:#ff4655; color:#fff; }
  .upd-v2 button:hover { border-color:#ff4655; }
  /* 98 */
  .upd-v1 .upd-box { background:#c0c0c0; color:#000; border:2px solid; border-color:#fff #404040 #404040 #fff; box-shadow:1px 1px 0 #000; font:12px "MS Sans Serif", Tahoma, sans-serif; padding:0 0 14px; gap:10px; }
  .upd-v1 .upd-box h3 { background:linear-gradient(90deg,#000080,#1084d0); color:#fff; font-size:12px; padding:4px 8px; margin:0; }
  .upd-v1 .upd-box > :not(h3) { margin:0 14px; }
  .upd-v1 .upd-notes { background:#fff; border:2px solid; border-color:#404040 #fff #fff #404040; }
  .upd-v1 .upd-bar { border-radius:0; background:#fff; border:2px solid; border-color:#404040 #fff #fff #404040; height:16px; }
  .upd-v1 .upd-bar i { background:#000080; }
  /* corner notice */
  .upd-note { position:fixed; right:18px; bottom:18px; z-index:8999; display:none; gap:10px; align-items:center; padding:10px 12px 10px 16px; font-size:13px; max-width:420px; cursor:pointer; }
  .upd-note.on { display:flex; }
  .upd-v2.upd-note { background:#141821; color:#f4f6fb; border:1px solid #2ee59d; border-radius:10px; box-shadow:0 10px 30px rgba(0,0,0,.5); }
  .upd-v1.upd-note { background:#ffffe1; color:#000; border:1px solid #000; font:12px Tahoma, sans-serif; }
  .upd-note b { white-space:nowrap; } .upd-note .x { margin-left:6px; opacity:.6; cursor:pointer; padding:0 4px; }
  .upd-badge[hidden] { display:none !important; }`;

  function mount(opts = {}) {
    if (!document.getElementById('upd-css')) { const s = document.createElement('style'); s.id = 'upd-css'; s.textContent = CSS; document.head.appendChild(s); }
    const theme = opts.theme === 'v1' ? 'upd-v1' : 'upd-v2';
    const api = root.desktop && root.desktop.update ? root.desktop.update : null;
    const ov = document.createElement('div'); ov.className = `upd-ov ${theme}`;
    ov.innerHTML = '<div class="upd-box" role="dialog" aria-label="Updates"></div>';
    document.body.appendChild(ov);
    const note = document.createElement('div'); note.className = `upd-note ${theme}`; document.body.appendChild(note);
    const box = ov.firstChild, badge = opts.badge || null;
    let st = null, prefs = { autoCheck: true, autoDownload: true }, seen = '';

    const statusText = (s) => {
      if (!api) return 'Updates are checked by the installed app (the .exe), not in a web browser.';
      switch (s.status) {
        case 'checking': return 'Checking for a new version...';
        case 'none': return `You have the newest version.${s.checkedAt ? ` Checked ${new Date(s.checkedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.` : ''}`;
        case 'available': return s.mode === 'install' ? `Version ${esc(s.latest)} is out.` : `Version ${esc(s.latest)} is out. ${s.kind === 'Windows portable' ? 'The portable version can\'t update itself: download the new .exe and use it instead of this one.' : ''}`;
        case 'downloading': return `Downloading version ${esc(s.latest)}... ${s.percent || 0}%`;
        case 'ready': return `Version ${esc(s.latest)} is downloaded. It installs by itself when you close GizSmart, or press Restart &amp; update now.`;
        case 'error': return `Couldn't update: ${esc(s.error)}`;
        default: return 'Not checked yet.';
      }
    };
    function draw() {
      const s = st || { current: '', status: 'idle', mode: 'download' };
      const btn = (a, t, pri) => `<button data-u="${a}"${pri ? ' class="pri"' : ''}>${t}</button>`;
      let acts = '';
      if (api) {
        if (s.status === 'available') acts += s.mode === 'install' ? btn('download', 'Download update', 1) : btn('open', 'Download the new version', 1);
        if (s.status === 'ready') acts += btn('install', 'Restart &amp; update now', 1);
        if (s.status === 'error' && s.latest && s.mode === 'install') acts += btn('download', 'Try again', 1);
        if (!['checking', 'downloading'].includes(s.status)) acts += btn('check', 'Check now');
        acts += btn('page', 'Releases page');
      }
      acts += btn('close', 'Close');
      box.innerHTML = `<h3>Updates</h3>
        <div class="upd-st">You have <b>v${esc(s.current || '?')}</b>${s.kind ? ` (${esc(s.kind)})` : ''}.<br>${statusText(s)}</div>
        ${s.status === 'downloading' ? `<div class="upd-bar"><i style="width:${s.percent || 0}%"></i></div>` : ''}
        ${s.notes && ['available', 'downloading', 'ready'].includes(s.status) ? `<div><b>What's new</b><div class="upd-notes">${esc(s.notes)}</div></div>` : ''}
        ${api ? `<label class="upd-chk"><input type="checkbox" data-p="autoCheck" ${prefs.autoCheck !== false ? 'checked' : ''}> Check for updates automatically (when GizSmart starts and every 6 hours)</label>
        ${s.mode === 'install' ? `<label class="upd-chk"><input type="checkbox" data-p="autoDownload" ${prefs.autoDownload !== false ? 'checked' : ''}> Download updates in the background</label>` : ''}` : ''}
        <div class="upd-row">${acts}</div>
        <p class="upd-small">${s.mode === 'install' ? 'GizSmart never restarts by itself, so an update can\'t interrupt the venue: it waits until you close the app. Your settings, layout and bookings are kept.' : 'Updates are published on the GizSmart Releases page on GitHub.'}</p>`;
      if (badge) {
        const map = { available: s.mode === 'install' ? `Update v${s.latest} downloading` : `Update v${s.latest}`, downloading: `Updating ${s.percent || 0}%`, ready: 'Restart to update' };
        const t = map[s.status];
        badge.hidden = !t; if (t) badge.textContent = t;
        badge.classList.toggle('ready', s.status === 'ready');
      }
      // one notice per new version/state
      const key = s.status === 'ready' ? 'r' + s.latest : s.status === 'available' && s.mode !== 'install' ? 'a' + s.latest : '';
      if (key && key !== seen) {
        seen = key;
        note.innerHTML = `<span>${s.status === 'ready' ? `<b>GizSmart v${esc(s.latest)}</b> is ready. It installs when you close the app.` : `<b>GizSmart v${esc(s.latest)}</b> is out.`}</span>${s.status === 'ready' ? '<button data-u="install" class="pri" style="white-space:nowrap">Restart now</button>' : ''}<span class="x" data-u="hide" title="Hide">✕</span>`;
        note.classList.add('on');
      }
      if (!['available', 'ready'].includes(s.status)) note.classList.remove('on');
    }
    async function act(a) {
      if (a === 'close') return ov.classList.remove('on');
      if (a === 'hide') return note.classList.remove('on');
      if (!api) return;
      if (a === 'check') { st = { ...(st || {}), status: 'checking' }; draw(); st = await api.check(); }
      if (a === 'download') api.download();
      if (a === 'install') { if (confirm('Close GizSmart, install the update and open it again?\n\nThe live screen goes off for a few seconds.')) api.install(); }
      if (a === 'open') api.open();
      if (a === 'page') window.open('https://github.com/TheTex141/ABLive-GizSmart/releases', '_blank');
      draw();
    }
    ov.addEventListener('click', (e) => { if (e.target === ov) return ov.classList.remove('on'); const b = e.target.closest('[data-u]'); if (b) act(b.dataset.u); });
    note.addEventListener('click', (e) => { const b = e.target.closest('[data-u]'); if (b) { e.stopPropagation(); act(b.dataset.u); } else open(); });
    ov.addEventListener('change', async (e) => { const k = e.target.dataset.p; if (!k || !api) return; prefs = await api.settings({ [k]: e.target.checked }); draw(); });
    if (badge) badge.addEventListener('click', () => open());
    function open() { ov.classList.add('on'); note.classList.remove('on'); draw(); }
    if (api) {
      api.onChange((s) => { st = s; draw(); });
      api.state().then((s) => { st = s; draw(); }).catch(() => {});
      api.settings().then((p) => { prefs = p; }).catch(() => {});
    } else fetch('/api/version').then((r) => r.json()).then((j) => { st = { current: j.version, status: 'idle', mode: 'download' }; draw(); }).catch(() => {});
    draw();
    return { open };
  }
  root.Updates = { mount };
})(typeof window !== 'undefined' ? window : globalThis);
