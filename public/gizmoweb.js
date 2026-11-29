/* AB Live GizSmart - "Read the Gizmo admin page": the app keeps the Gizmo web page open in its own
 * window, reads every PC box (free / in use / unavailable, time left) and can do the selling clicks.
 * Used on the Gizmo tab of both versions. Desktop app only (needs window.desktop.gw). */
(function (root) {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CSS = `
  .gw { display:grid; gap:12px; }
  .gw h4 { margin:8px 0 0; font-size:12px; letter-spacing:.12em; text-transform:uppercase; opacity:.8; }
  .gw-grid { display:grid; grid-template-columns: 170px minmax(0,1fr); gap:6px 10px; align-items:center; max-width:720px; }
  .gw-grid input[type=text], .gw-grid input[type=password], .gw-grid select { width:100%; min-width:0; box-sizing:border-box; }
  .gw-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .gw-chk { display:flex; gap:8px; align-items:center; }
  .gw-status { font-size:13px; }
  .gw-status .bad { color:#e0384a; } .gw-status .ok { color:#1fa86e; }
  .gw-chips { display:flex; flex-wrap:wrap; gap:4px; max-height:190px; overflow:auto; }
  .gw-chips span { min-width:38px; padding:3px 4px; text-align:center; font:700 12px/1.15 var(--display, sans-serif); border-radius:4px; color:#fff; }
  .gw-chips span small { display:block; font-weight:600; font-size:10px; opacity:.9; }
  .gw-chips .free { background:#1f9d57; } .gw-chips .busy { background:#d93a3a; } .gw-chips .off { background:#666; }
  .gw-msg { font-size:13px; min-height:1.2em; }
  .gw-steps { margin:0; padding-left:22px; font-size:13px; display:grid; gap:4px; }
  .gw-steps li span.v { opacity:.7; margin-left:6px; }
  .gw-steps li label { margin-left:10px; font-size:12px; }
  .gw-steps li button { margin-left:8px; font-size:11px; padding:1px 6px; min-width:0 !important; width:auto !important; }
  .gw-note { font-size:12px; opacity:.75; margin:0; }
  .gw-warn { font-size:13px; padding:8px 10px; border-left:3px solid #e0a020; background:rgba(224,160,32,.12); }
  .gw-small { width:70px !important; }`;
  function css() { if (document.getElementById('gw-css')) return; const s = document.createElement('style'); s.id = 'gw-css'; s.textContent = CSS; document.head.appendChild(s); }
  const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 5 ? 'just now' : s < 90 ? `${s}s ago` : `${Math.round(s / 60)} min ago`; };
  const fmtLeft = (s) => s == null ? '' : s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}` : `${Math.ceil(s / 60)}m`;
  const label = (s) => {
    if (s.pc != null) return `${s.act === 'right' ? 'Right-click' : s.ctrl ? 'Ctrl-click' : 'Click'} PC box ${s.pc} <i>(becomes the PCs you pick)</i>`;
    const t = s.target || {}, what = esc(t.text || t.aria || t.title || t.placeholder || t.label || t.name || t.tag || 'item');
    return s.act === 'type' ? `Type into "${what}"` : s.act === 'key' ? `Press ${esc(s.key)}` : s.act === 'right' ? `Right-click "${what}"` : `Click "${what}"`;
  };

  function mount(el, opts = {}) {
    css();
    const B = opts.btn || '', P = opts.primary || '', I = opts.input || '';
    const desk = root.desktop && root.desktop.gw ? root.desktop : null;
    el.innerHTML = `<div class="gw">
      ${desk ? '' : '<div class="gw-warn">This only works in the installed app (the .exe), not in a web browser.</div>'}
      <p class="gw-note">GizSmart opens your Gizmo admin page in its own window and reads the PC boxes off it, the same boxes you see: free, in use with their time left, or unavailable. Use this if the Web API connection below doesn't give the right PC states.</p>
      <div class="gw-grid">
        <span>Admin page address</span><input type="text" class="${I}" data-k="url" placeholder="http://gizmo.local/">
        <span>Username</span><input type="text" class="${I}" data-k="user" autocomplete="off" placeholder="admin">
        <span>Password</span><input type="password" class="${I}" data-k="pass" autocomplete="new-password">
        <span></span><label class="gw-chk"><input type="checkbox" data-k="autoLogin"> Log in by itself when Gizmo asks</label>
        <span>Page zoom</span><select class="${I}" data-k="zoom"><option value="1">100%</option><option value="0.9">90%</option><option value="0.8">80%</option><option value="0.67">67%</option><option value="0.5">50% (fits more PCs)</option></select>
      </div>
      <div class="gw-row"><button class="${B} ${P}" data-a="save">Save</button><button class="${B}" data-a="show">Open Gizmo window</button><button class="${B}" data-a="hide">Hide it</button><button class="${B}" data-a="reload">Reload page</button></div>
      <p class="gw-note">Open the Gizmo window once, log in if needed, and go to the page with the PC boxes. It stays logged in and keeps reading even when hidden. Every PC must be on screen: if some are cut off, lower the page zoom.</p>
      <label class="gw-chk"><input type="checkbox" data-k="use"> <b>Use the Gizmo page for PC status</b>&nbsp;(instead of the Web API)</label>
      <div class="gw-status" data-r="status">-</div>
      <div class="gw-chips" data-r="chips"></div>

      <h4>Teach it (only if the colours above don't match Gizmo)</h4>
      <div class="gw-row">
        <button class="${B}" data-pick="tile">Show it which box is a PC</button>
        <button class="${B}" data-pick="free">This is a free PC</button>
        <button class="${B}" data-pick="busy">This is a busy PC</button>
        <button class="${B}" data-pick="off">This is an unavailable PC</button>
        <button class="${B}" data-a="forget">Forget teaching</button>
      </div>
      <div class="gw-msg" data-r="pickmsg"></div>
      <div class="gw-grid">
        <span>Timer on the page shows</span><select class="${I}" data-k="timerMode"><option value="left">Time left</option><option value="used">Time used (no countdown here)</option></select>
        <span>Timer looks like</span><select class="${I}" data-k="timerFormat"><option value="auto">Work it out</option><option value="hmm">1:45 = 1 hour 45 min</option><option value="mmss">45:00 = 45 min</option></select>
      </div>

      <h4>Sell time through the Gizmo page</h4>
      <p class="gw-note">Press <b>Record</b>, then in the Gizmo window sell time to one PC exactly as you normally would: click the PC, right-click, Sell, type the minutes (e.g. 45), Payment, Pay. Then press <b>Stop</b>. GizSmart repeats those clicks when you book, with the PCs and minutes from the Book dialog. Tip: record on a spare PC and cancel at the last step, then keep "Stop before the last step" on.</p>
      <div class="gw-row"><button class="${B}" data-a="rec" data-kind="sell">Record selling steps</button><button class="${B}" data-a="stop" data-kind="sell">Stop recording</button><span class="gw-msg" data-r="recmsg-sell"></span></div>
      <ol class="gw-steps" data-r="steps-sell"></ol>
      <div class="gw-grid"><span>Pause between steps</span><select class="${I}" data-k="stepDelay"><option value="0.3">0.3 seconds (fast)</option><option value="0.5">0.5 seconds</option><option value="1">1 second</option><option value="1.5">1.5 seconds</option><option value="2">2 seconds</option><option value="3">3 seconds</option><option value="5">5 seconds (slow)</option></select></div>
      <p class="gw-note">Gizmo slow to open a menu or the payment window? Make the pause longer, or add an extra wait before just that step in the list above.</p>
      <label class="gw-chk"><input type="checkbox" data-k="stopBeforeLast"> Stop before the last step, so I can check it and take the payment myself</label>
      <label class="gw-chk"><input type="checkbox" data-k="sellOn"> Sell through the Gizmo page when I book with "Sell the time in Gizmo too"</label>
      <div class="gw-row">Test: PC <input type="text" class="${I} gw-small" data-r="tpc" placeholder="12"> for <input type="text" class="${I} gw-small" data-r="tmin" value="45"> min <button class="${B}" data-a="test">Run a test sale</button></div>
      <div class="gw-msg" data-r="testmsg"></div>

      <h4>Stop a session through the Gizmo page</h4>
      <p class="gw-note">Press <b>Record</b>, then in the Gizmo window end the session on one busy PC exactly as you normally would (e.g. click the PC, right-click, Stop / Log off, Yes). Then press <b>Stop recording</b>. GizSmart repeats those clicks when you choose <b>End session in Gizmo</b> on a seat, or end a booking.</p>
      <div class="gw-row"><button class="${B}" data-a="rec" data-kind="end">Record stop-session steps</button><button class="${B}" data-a="stop" data-kind="end">Stop recording</button><span class="gw-msg" data-r="recmsg-end"></span></div>
      <ol class="gw-steps" data-r="steps-end"></ol>
      <label class="gw-chk"><input type="checkbox" data-k="endStopBeforeLast"> Stop before the last step, so I can check it and finish it myself</label>
      <label class="gw-chk"><input type="checkbox" data-k="endOn"> End the Gizmo session too when I end a booking, and add "End session in Gizmo" to the seat menu</label>
      <div class="gw-row">Test: PC <input type="text" class="${I} gw-small" data-r="epc" placeholder="12"> <button class="${B}" data-a="testEnd">Run a test stop</button></div>
      <div class="gw-msg" data-r="endmsg"></div>

      <h4>Sessions not showing?</h4>
      <div class="gw-row"><button class="${B}" data-a="check">Check why sessions aren't showing</button></div>
      <ol class="gw-steps" data-r="check"></ol>
      <div class="gw-row"><button class="${B}" data-a="snap">Save page snapshot (for support)</button></div>
    </div>`;
    const $ = (s) => el.querySelector(s), $$ = (s) => [...el.querySelectorAll(s)];
    const r = (k) => $(`[data-r="${k}"]`);
    let web = {}, last = null;
    const flows = { sell: [], end: [] }, dirty = { sell: false, end: false }, FKEY = { sell: 'flow', end: 'endFlow' };

    function fill(w) {
      web = w;
      for (const inp of $$('[data-k]')) {
        if (inp === document.activeElement || inp.dataset.edited) continue;
        const k = inp.dataset.k, v = w[k];
        if (inp.type === 'checkbox') inp.checked = k === 'autoLogin' || k === 'stopBeforeLast' ? v !== false : !!v;
        else if (k === 'pass') inp.placeholder = w.hasPass ? '(saved - type to change)' : '';
        else inp.value = v ?? '';
      }
      for (const k of ['sell', 'end']) if (!dirty[k]) { flows[k] = Array.isArray(w[FKEY[k]]) ? w[FKEY[k]] : []; drawSteps(k); }
    }
    function form() {
      const o = {};
      for (const inp of $$('[data-k]')) {
        const k = inp.dataset.k;
        if (inp.type === 'checkbox') o[k] = inp.checked;
        else if (k === 'zoom') o[k] = +inp.value || 1;
        else if (k === 'stepDelay') o[k] = +inp.value || 0.5;
        else if (k === 'pass') { if (inp.value) o.pass = inp.value; }
        else o[k] = inp.value.trim();
      }
      return o;
    }
    async function save(extra = {}) {
      const body = { gizmo: { web: { ...form(), ...extra } } };
      await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
      $('[data-k="pass"]').value = ''; $$('[data-k]').forEach((i) => delete i.dataset.edited);
      await load();
      opts.onSaved && opts.onSaved();
    }
    async function load() {
      const j = await (await fetch('/api/gizmo/web')).json().catch(() => null); if (!j) return;
      last = j; fill(j.web); drawState(j);
    }
    function drawState(j) {
      const st = j.state || {}, tiles = st.tiles || [];
      const c = { free: 0, busy: 0, off: 0 }; for (const t of tiles) c[t.state] = (c[t.state] || 0) + 1;
      r('status').innerHTML = !j.app ? '<span class="bad">Not running in the installed app.</span>'
        : !st.at ? 'Not reading yet. Fill in the address, Save, then Open Gizmo window.'
        : st.ok ? `<span class="ok">Reading ${tiles.length} PCs</span>: ${c.free} free, ${c.busy} in use, ${c.off} unavailable · updated ${ago(st.at)}${j.web.use ? '' : ' · <b>not used yet</b>: tick "Use the Gizmo page for PC status"'}`
        : `<span class="bad">${esc(st.error || 'Not readable')}</span>${st.at ? ` · ${ago(st.at)}` : ''}`;
      r('chips').innerHTML = tiles.slice().sort((a, b) => a.n - b.n).map((t) => `<span class="${t.state}" title="${esc(t.text)}">${t.n}${t.state === 'busy' ? `<small>${esc(fmtLeft(t.left) || t.timer || 'busy')}</small>` : ''}</span>`).join('');
    }
    function drawSteps(kind) {
      const ol = r('steps-' + kind), flow = flows[kind];
      ol.innerHTML = flow.length ? flow.map((s, i) => `<li>${label(s)}${s.act === 'type' ? `<span class="v">${esc(s.param === 'minutes' ? '= booking minutes' : s.param === 'name' ? '= customer name' : `"${s.value}"`)}</span>
          <label><select data-param="${kind}:${i}"><option value="">always type "${esc(s.value)}"</option><option value="minutes" ${s.param === 'minutes' ? 'selected' : ''}>type the booking minutes</option><option value="name" ${s.param === 'name' ? 'selected' : ''}>type the customer name</option></select></label>` : ''}<label title="Extra wait before this step">wait first <select data-wait="${kind}:${i}">${[0, 0.5, 1, 2, 3, 5, 10].map((v) => `<option value="${v}" ${(+s.wait || 0) === v ? 'selected' : ''}>${v ? v + ' s' : 'no'}</option>`).join('')}</select></label><button class="${B}" data-del="${kind}:${i}" title="Remove this step">✕</button></li>`).join('')
        : `<li style="list-style:none;margin-left:-22px;opacity:.7">No ${kind === 'end' ? 'stop-session' : 'selling'} steps recorded yet.</li>`;
    }
    const saveFlow = async (kind) => { dirty[kind] = false; await save({ [FKEY[kind]]: flows[kind] }); };
    const split = (v) => { const [k, i] = String(v).split(':'); return [k, +i]; };

    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const a = b.dataset.a, pick = b.dataset.pick, del = b.dataset.del;
      if (del != null) { const [k, i] = split(del); flows[k].splice(i, 1); drawSteps(k); saveFlow(k); return; }
      if (a === 'save') return save();
      if (!desk && a !== 'forget') { r('pickmsg').textContent = 'Only works in the installed app.'; return; }
      if (a === 'show') { await save(); return desk.gw('show'); }
      if (a === 'hide') return desk.gw('hide');
      if (a === 'reload') { await save(); return desk.gw('reload'); }
      if (a === 'forget') { await save({ learn: null }); r('pickmsg').textContent = 'Forgotten. Back to reading the colours by itself.'; return; }
      if (pick) {
        const what = { tile: 'any PC box', free: 'a FREE PC box', busy: 'a BUSY PC box', off: 'an UNAVAILABLE PC box' }[pick];
        r('pickmsg').textContent = `Now click ${what} in the Gizmo window...`;
        const res = await desk.gw('pick', pick);
        r('pickmsg').textContent = res.ok ? (pick === 'tile' ? `Got it: PC ${res.pc}. It will read boxes like that one.` : `Got it: PC ${res.pc} looks like a ${pick === 'off' ? 'unavailable' : pick} PC.`) + ' Teach the other kinds too for the best match.' : res.error;
        setTimeout(load, 800); return;
      }
      if (a === 'rec') {
        const kind = b.dataset.kind || 'sell', msg = r('recmsg-' + kind);
        await save(); const res = await desk.gw('recStart', kind);
        msg.textContent = res.ok ? `Recording... ${kind === 'end' ? 'end the session on one PC' : 'do the sale'} in the Gizmo window, then press Stop recording.` : res.error || 'Could not start';
        clearInterval(mount.recT); mount.recT = setInterval(async () => { const n = await desk.gw('recCount'); if (n < 0) return clearInterval(mount.recT); msg.textContent = `Recording... ${n} step${n === 1 ? '' : 's'} so far. Press Stop recording when done.`; }, 1000);
        return;
      }
      if (a === 'stop') {
        const kind = b.dataset.kind || 'sell', msg = r('recmsg-' + kind);
        clearInterval(mount.recT);
        const res = await desk.gw('recStop', kind);
        if (!res.ok) { msg.textContent = res.error || 'Not recording'; return; }
        const flow = flows[kind] = res.steps || []; dirty[kind] = false; drawSteps(kind);
        const hasPc = flow.some((s) => s.pc != null), hasMin = flow.some((s) => s.param === 'minutes');
        msg.textContent = !flow.length ? 'Nothing was recorded.' : !hasPc ? 'Saved, but no PC box was clicked. Record again starting with a click on the PC.' : kind === 'sell' && !hasMin ? 'Saved. No minutes were typed: if Gizmo asks for the time, pick "type the booking minutes" on that step.' : `Saved ${flow.length} steps.`;
        setTimeout(load, 500); return;
      }
      if (a === 'testEnd') {
        const pc = parseInt(r('epc').value, 10);
        if (!pc) { r('endmsg').textContent = 'Type a PC number to test on.'; return; }
        if (!confirm(`End the Gizmo session on PC ${pc} now?`)) return;
        r('endmsg').textContent = 'Working in the Gizmo window...';
        const res = await desk.gw('end', { pcs: [pc] });
        r('endmsg').textContent = !res.ok ? `Stopped: ${res.error}` : res.waiting ? `Done up to the last step. Check the Gizmo window and finish it (${res.last}).` : res.unconfirmed && res.unconfirmed.length ? `Clicked through, but PC ${res.unconfirmed.join(', ')} still shows as busy. Check the Gizmo window.` : `Done. PC ${pc} is no longer busy.`;
        return;
      }
      if (a === 'test') {
        const pc = parseInt(r('tpc').value, 10), m = parseInt(r('tmin').value, 10) || 45;
        if (!pc) { r('testmsg').textContent = 'Type a PC number to test on.'; return; }
        const stop = $('[data-k="stopBeforeLast"]').checked;
        if (!confirm(`Sell ${m} minutes on PC ${pc} in Gizmo now?${stop ? '\n\nIt will stop before the last step so you can check it.' : '\n\nThis goes all the way through, including the last step (payment).'}`)) return;
        r('testmsg').textContent = 'Working in the Gizmo window...';
        const res = await desk.gw('sell', { pcs: [pc], minutes: m, name: 'Test' });
        r('testmsg').textContent = !res.ok ? `Stopped: ${res.error}` : res.waiting ? `Done up to the last step. Check the Gizmo window and finish it (${res.last}) or cancel.` : res.unconfirmed && res.unconfirmed.length ? `Clicked through, but PC ${res.unconfirmed.join(', ')} doesn't show as busy yet. Check the Gizmo window.` : `Done. PC ${pc} now shows as busy.`;
        return;
      }
      if (a === 'check') { runCheck(); return; }
      if (a === 'snap') {
        const snap = await desk.gw('snapshot');
        const blob = new Blob([JSON.stringify(snap, null, 1)], { type: 'application/json' });
        const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'gizmo-page-snapshot.json'; link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      }
    });
    el.addEventListener('input', (e) => { if (e.target.dataset.k && e.target.type !== 'checkbox') e.target.dataset.edited = '1'; });
    el.addEventListener('change', (e) => {
      const p = e.target.dataset.param;
      if (p != null) { const [k, i] = split(p); flows[k][i].param = e.target.value || undefined; drawSteps(k); saveFlow(k); return; }
      const wt = e.target.dataset.wait;
      if (wt != null) { const [k, i] = split(wt); flows[k][i].wait = +e.target.value || 0; saveFlow(k); return; }
      if (e.target.dataset.k && e.target.type === 'checkbox' || e.target.tagName === 'SELECT' && e.target.dataset.k) save();
    });
    // walk the chain Gizmo page -> app -> live screen and say where busy PCs get lost
    async function runCheck() {
      const out = r('check'); out.innerHTML = '<li>Checking...</li>';
      const [w, h, st] = await Promise.all([fetch('/api/gizmo/web').then((x) => x.json()).catch(() => null), fetch('/api/gizmo/hosts').then((x) => x.json()).catch(() => null), fetch('/api/state').then((x) => x.json()).catch(() => null)]);
      const lines = [], ok = (t) => lines.push(`<li>✅ ${t}</li>`), bad = (t) => lines.push(`<li>❌ ${t}</li>`), warn = (t) => lines.push(`<li>⚠️ ${t}</li>`);
      const tiles = (w && w.state && w.state.tiles) || [], busyT = tiles.filter((t) => t.state === 'busy');
      if (!w || !w.app) bad('Not running in the installed app, so the Gizmo page can\'t be read.');
      else if (!w.state || !w.state.at) bad('The Gizmo page hasn\'t been read yet. Save the address and press Open Gizmo window.');
      else if (!w.state.ok) bad('Reading the Gizmo page: ' + esc(w.state.error || 'not readable'));
      else ok(`Reading the Gizmo page: ${tiles.length} PCs found.`);
      if (w && w.state && w.state.ok) {
        if (busyT.length) ok(`It sees ${busyT.length} busy: ${busyT.slice(0, 12).map((t) => `PC ${t.n}${t.left ? ' (' + fmtLeft(t.left) + ')' : t.timer ? ' (' + esc(t.timer) + ')' : ''}${t.user ? ' ' + esc(t.user) : ''}`).join(', ')}${busyT.length > 12 ? '…' : ''}.`);
        else bad('It sees no busy PCs. If Gizmo shows some, press "This is a busy PC" and click one in the Gizmo window, then "This is a free PC" on a free one.');
        const noTime = busyT.filter((t) => !t.left);
        if (busyT.length && noTime.length) warn(`${noTime.length} busy PC${noTime.length > 1 ? 's have' : ' has'} no time left read (${noTime.slice(0, 8).map((t) => t.n).join(', ')}): they show busy but without a countdown. Check "Timer on the page shows" / "Timer looks like".`);
      }
      if (w && !w.web.use) bad('"Use the Gizmo page for PC status" is not ticked, so the app ignores what it reads.');
      else if (w) ok('"Use the Gizmo page for PC status" is on.');
      if (h && h.enabled && h.ok) ok(`The app has PC status from ${h.source === 'page' ? 'the Gizmo page' : 'the Web API'}: ${h.inUse} in use, ${h.timed} with time left, ${h.down} unavailable.`);
      else if (h && h.enabled) bad('The app has no PC status: ' + esc(h.error || ''));
      if (st && busyT.length) {
        const nums = new Set(); for (const r of ((st.layout || {}).rows || [])) for (const m of String(r.range || r.pcs || '').matchAll(/(\d+)\s*-\s*(\d+)|(\d+)/g)) { if (m[3]) nums.add(+m[3]); else for (let i = +m[1]; i <= +m[2]; i++) nums.add(i); }
        const seats = new Set(((((st.display || {}).grid || {}).items) || []).filter((x) => x.pc != null && x.pc !== '').map((x) => +x.pc));
        const notRow = busyT.filter((t) => !nums.has(t.n)), notSeat = busyT.filter((t) => seats.size && !seats.has(t.n));
        if (notRow.length) bad(`Busy PCs not in any row's PC numbers (Rows & games): ${notRow.map((t) => t.n).join(', ')}.`); else ok('Every busy PC is in a row.');
        if (notSeat.length) bad(`Busy PCs with no seat on the live screen's seat map: ${notSeat.map((t) => t.n).join(', ')}. Number those seats in Design layout.`); else if (seats.size) ok('Every busy PC has a seat on the seat map.');
      }
      const tm = (st && st.display && st.display.timers) || {};
      if (st && st.display && st.display.mode === 'cards') warn('The live screen shows Row cards, not the seat map: busy PCs show as orange numbers there.');
      if (tm.gizmo === false) bad('Design layout > Timers: "Gizmo countdowns" is off, so no times show on the live screen.'); else ok('Gizmo countdowns are on for the live screen.');
      if (!tm.names) warn('Player names are off on the live screen (Design layout > Timers > Names).');
      out.innerHTML = lines.join('');
    }
    load();
    const t = setInterval(() => { if (!el.isConnected) return clearInterval(t); if (el.offsetParent) load(); }, 2500);
    return { load };
  }
  root.GizmoWeb = { mount };
})(typeof window !== 'undefined' ? window : globalThis);
