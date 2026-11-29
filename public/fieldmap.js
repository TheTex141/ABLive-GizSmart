/* AB Live GizSmart - "Match Gizmo's PC details": shows what this Gizmo sends for each PC,
 * guesses which field means online / in use / time left, and previews every PC live.
 * Used on the Gizmo tab of both versions. */
(function (root) {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CSS = `
  .fm { display:grid; gap:10px; }
  .fm-roles { display:grid; grid-template-columns: 150px minmax(0,1fr) 120px 110px; gap:6px 8px; align-items:center; }
  .fm-roles .lbl { font-size:13px; }
  .fm-roles .hint { grid-column: 2 / -1; font-size:11px; opacity:.65; margin-top:-3px; }
  .fm-roles select, .fm-roles input { width:100%; min-width:0; }
  .fm-tot { font-size:13px; }
  .fm-tot b { font-variant-numeric:tabular-nums; }
  .fm-prev { max-height:300px; overflow:auto; }
  .fm-prev table { width:100%; border-collapse:collapse; font-size:12px; }
  .fm-prev th, .fm-prev td { text-align:left; padding:3px 8px; white-space:nowrap; }
  .fm-prev th { position:sticky; top:0; }
  .fm-prev td.st-free { color:#1fa86e; font-weight:600; } .fm-prev td.st-use { color:#d9891a; font-weight:600; } .fm-prev td.st-down { color:#e0384a; font-weight:600; }
  .fm-fields { max-height:240px; overflow:auto; font: 12px Consolas, monospace; }
  .fm-fields div { padding:2px 0; } .fm-fields b { font-weight:600; }
  .fm-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .fm-err { color:#e0384a; font-size:13px; }`;
  function css() { if (document.getElementById('fm-css')) return; const s = document.createElement('style'); s.id = 'fm-css'; s.textContent = CSS; document.head.appendChild(s); }

  const TESTS = {
    online: [['true', 'is true'], ['false', 'is false'], ['set', 'has a value'], ['eq', 'equals'], ['neq', 'is not']],
    flag: [['true', 'is true'], ['set', 'has a value'], ['eq', 'equals'], ['neq', 'is not'], ['gt', 'is more than'], ['false', 'is false']],
  };
  const ROLES = [
    { id: 'number', label: 'PC number', kind: 'field', hint: 'The number shown on the PC. Blank = the number at the end of its name.' },
    { id: 'online', label: 'Online when', kind: 'rule', tests: 'online', hint: 'Seats show unavailable when this is not met. Leave blank if Gizmo sends nothing for it.' },
    { id: 'down.0', label: 'Unavailable when', kind: 'rule', tests: 'flag', hint: 'e.g. out of order. Blank = never.' },
    { id: 'down.1', label: '…or when', kind: 'rule', tests: 'flag' },
    { id: 'inUse.0', label: 'In use when', kind: 'rule', tests: 'flag', hint: 'Seats show busy (orange) when this is met.' },
    { id: 'inUse.1', label: '…or when', kind: 'rule', tests: 'flag' },
    { id: 'timeLeft', label: 'Time left', kind: 'time', hint: 'Countdown on the seat.' },
    { id: 'endTime', label: 'Session ends at', kind: 'field', hint: 'Used if there is no time-left field.' },
    { id: 'user', label: 'Customer name', kind: 'field' },
  ];

  function mount(el, opt) {
    css();
    const B = opt.btn || '', I = opt.input || '';
    let fields = [], rules = null, guess = null, statusPath = opt.statusPath || '', timer, loadedStatus = null;
    el.innerHTML = `<div class="fm">
      <div class="fm-row"><button class="${B}" data-fm="load">Read PCs from Gizmo</button><button class="${B}" data-fm="guess">Use best guess</button><button class="${B} ${opt.primary || ''}" data-fm="save">Save matches</button><button class="${B}" data-fm="reset">Back to built-in</button><span class="fm-msg" style="font-size:12px;opacity:.75"></span></div>
      <div class="fm-row"><button class="${B}" data-fm="probe">Find session data automatically</button><button class="${B}" data-fm="diag">Save diagnostics file</button>
        <span style="font-size:11px;opacity:.65">Use these if PCs in use or their time left aren't showing.</span></div>
      <div class="fm-probe" hidden></div>
      <div class="fm-row"><label style="font-size:13px">Extra lists (optional)&nbsp;<input class="${I}" data-fm="status" list="fm-status-list" style="width:420px" placeholder="e.g. /api/v3/usersessions; /api/v3/hostcomputers" value="${esc(statusPath)}"></label><datalist id="fm-status-list"></datalist>
        <span style="font-size:11px;opacity:.65">Separate several with ; Their fields appear named after the list (e.g. usersessions.…)</span></div>
      <div class="fm-roles"></div>
      <div class="fm-tot"></div>
      <div class="fm-prev fm-main"></div>
      <details><summary style="cursor:pointer;font-size:13px">Everything Gizmo sends for each PC</summary><div class="fm-fields"></div></details>
    </div>`;
    const $ = (s) => el.querySelector(s);
    const msg = (t, bad) => { const m = $('.fm-msg'); m.textContent = t; m.style.color = bad ? '#e0384a' : ''; };

    const fieldOpts = (cur) => `<option value="">(none)</option>` + fields.map((f) => {
      const ex = f.values.slice(0, 3).map(([v]) => v.length > 18 ? v.slice(0, 18) + '…' : v).join(', ');
      return `<option value="${esc(f.field)}" ${f.field === cur ? 'selected' : ''}>${esc(f.field)}  —  ${esc(ex)}</option>`;
    }).join('') + (cur && !fields.find((f) => f.field === cur) ? `<option value="${esc(cur)}" selected>${esc(cur)} (not sent now)</option>` : '');
    const getRule = (id) => { const [a, i] = id.split('.'); const v = rules && rules[a]; return i != null ? (v || [])[+i] : v; };
    function renderRoles() {
      $('.fm-roles').innerHTML = ROLES.map((r) => {
        const cur = getRule(r.id);
        const fieldVal = typeof cur === 'string' ? cur : (cur && cur.field) || '';
        let extra = '<span></span><span></span>';
        if (r.kind === 'rule') {
          const t = (cur && cur.test) || 'true';
          extra = `<select class="${I}" data-role="${r.id}" data-k="test">${TESTS[r.tests].map(([v, l]) => `<option value="${v}" ${v === t ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <input class="${I}" data-role="${r.id}" data-k="value" value="${esc((cur && cur.value) ?? '')}" ${['eq', 'neq', 'gt'].includes(t) ? '' : 'style="visibility:hidden"'} placeholder="value">`;
        } else if (r.kind === 'time') {
          const u = (cur && cur.unit) || 'seconds';
          extra = `<select class="${I}" data-role="${r.id}" data-k="unit">${[['seconds', 'in seconds'], ['minutes', 'in minutes'], ['ms', 'in milliseconds']].map(([v, l]) => `<option value="${v}" ${v === u ? 'selected' : ''}>${l}</option>`).join('')}</select><span></span>`;
        }
        return `<span class="lbl">${r.label}</span><select class="${I}" data-role="${r.id}" data-k="field">${fieldOpts(fieldVal)}</select>${extra}${r.hint ? `<span class="hint">${esc(r.hint)}</span>` : ''}`;
      }).join('');
    }
    function readRoles() {
      const R = { number: '', down: [], inUse: [] };
      for (const r of ROLES) {
        const q = (k) => el.querySelector(`[data-role="${r.id}"][data-k="${k}"]`);
        const field = q('field').value;
        const [a, i] = r.id.split('.');
        let v;
        if (r.kind === 'field') v = a === 'number' ? field : field ? { field } : null;
        else if (r.kind === 'time') v = field ? { field, unit: q('unit').value } : null;
        else v = field ? { field, test: q('test').value, value: q('value').value } : null;
        if (i != null) { if (v) R[a].push(v); } else R[a] = v;
      }
      return R;
    }
    function renderFields() {
      $('.fm-fields').innerHTML = fields.map((f) => `<div><b>${esc(f.field)}</b>: ${f.values.map(([v, c]) => `${esc(v.length > 40 ? v.slice(0, 40) + '…' : v)} ×${c}`).join(' · ')}</div>`).join('') || 'Nothing read yet.';
    }
    async function preview() {
      const r = await fetch('/api/gizmo/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: readRoles(), statusPath: $('[data-fm=status]').value.trim() }) }).then((x) => x.json()).catch(() => ({ ok: false, error: 'No reply' }));
      if (!r.ok) { $('.fm-tot').innerHTML = `<span class="fm-err">${esc(r.error)}</span>`; $('.fm-main').innerHTML = ''; return; }
      const t = r.totals, now = Date.now();
      $('.fm-tot').innerHTML = `With these matches: <b>${t.up - t.inUse}</b> free · <b>${t.inUse}</b> in use · <b>${t.timed}</b> with time left · <b>${t.down}</b> unavailable${r.unmapped ? ` · ${r.unmapped} without a PC number` : ''}. <span style="opacity:.7">Check this against Gizmo before saving.</span>`;
      const fmt = (e) => { if (!e) return ''; const s = Math.max(0, Math.round((e - now) / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
      $('.fm-main').innerHTML = `<table><thead><tr><th>PC</th><th>Shows as</th><th>Time left</th><th>Customer</th><th>Why unavailable</th><th>Name in Gizmo</th></tr></thead><tbody>${r.rows.map((x) => {
        const st = !x.up ? 'down' : x.inUse ? 'use' : 'free';
        return `<tr><td>${x.n}</td><td class="st-${st}">${{ free: 'Free', use: 'In use', down: 'Unavailable' }[st]}</td><td>${fmt(x.endsAt)}</td><td>${esc(x.user)}</td><td>${esc(x.reason)}</td><td>${esc(x.name)}</td></tr>`; }).join('')}</tbody></table>`;
    }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(preview, 250); };

    // keep = the matches currently on screen; a re-read only fills the empty lines
    const merge = (keep, g) => {
      if (!keep) return g; const out = { ...g, ...keep };
      for (const k of ['number', 'online', 'timeLeft', 'endTime', 'user']) if (!keep[k] || (typeof keep[k] === 'object' && !keep[k].field)) out[k] = g[k];
      for (const k of ['down', 'inUse']) out[k] = (keep[k] && keep[k].length) ? keep[k] : g[k];
      return out;
    };
    async function load(keep) {
      msg('Reading…');
      loadedStatus = $('[data-fm=status]').value.trim();
      const r = await fetch('/api/gizmo/fields', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ statusPath: $('[data-fm=status]').value.trim() }) }).then((x) => x.json()).catch(() => ({ ok: false, error: 'No reply' }));
      if (!r.ok) { msg(r.error, true); return; }
      fields = r.fields; guess = r.guess;
      if (keep) { // forget choices that point at fields this source no longer sends
        const have = new Set(fields.map((f) => f.field)), ok = (x) => x && (typeof x === 'string' ? have.has(x) : have.has(x.field));
        for (const k of ['number', 'online', 'timeLeft', 'endTime', 'user']) if (keep[k] && !ok(keep[k])) keep[k] = null;
        for (const k of ['down', 'inUse']) keep[k] = (keep[k] || []).filter(ok);
      }
      rules = keep ? merge(keep, guess) : (r.rules || guess);
      msg(`Read ${r.count} PCs.${r.statusError ? ' Extra list: ' + r.statusError : ''}${keep ? ' New fields added; your choices kept.' : r.rules ? ' Showing your saved matches.' : ' Showing best guesses (not saved yet).'}`, !!r.statusError);
      renderRoles(); renderFields(); preview();
    }
    el.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.k === 'test') { const v = el.querySelector(`[data-role="${t.dataset.role}"][data-k="value"]`); v.style.visibility = ['eq', 'neq', 'gt'].includes(t.value) ? '' : 'hidden'; }
      if (t.dataset.fm === 'status') { if (t.value.trim() !== loadedStatus) load(fields.length ? readRoles() : null); return; }
      if (t.dataset.role) schedule();
    });
    el.addEventListener('input', (e) => { if (e.target.dataset.k === 'value') schedule(); });
    el.addEventListener('click', async (e) => {
      const pb = e.target.closest('[data-probe]');
      if (pb) {
        const x = $('.fm-probe')._results[+pb.dataset.probe];
        if (x.kind === 'expand') { await GP.Store.putSettings({ gizmo: { hostsPath: x.path } }); const hp = document.querySelector('#gzPath'); if (hp) hp.value = x.path; }
        else { const inp = $('[data-fm=status]'), cur = inp.value.split(/\s*;\s*/).filter(Boolean); if (!cur.includes(x.path)) cur.push(x.path); inp.value = cur.join('; '); }
        pb.textContent = 'Added'; pb.disabled = true;
        await load(fields.length ? readRoles() : null); msg(`Added ${x.path}. Check the preview, change any line that's wrong, then Save matches.`); return;
      }
      const b = e.target.closest('[data-fm]'); if (!b || b.tagName !== 'BUTTON') return;
      const a = b.dataset.fm;
      if (a === 'load') load();
      if (a === 'probe') {
        const box = $('.fm-probe'); box.hidden = false; box.innerHTML = '<span style="font-size:13px">Trying each session-looking command on your Gizmo… this can take a few seconds.</span>';
        const r = await fetch('/api/gizmo/probe').then((x) => x.json()).catch(() => ({ ok: false, error: 'No reply' }));
        if (!r.ok) { box.innerHTML = `<span class="fm-err">${esc(r.error)}</span>`; return; }
        const good = r.results.filter((x) => x.score > 0);
        box.innerHTML = `<div style="font-size:13px;margin-bottom:6px">Tried ${r.tried} commands. ${good.length ? 'Best matches first. Press Use on one or more (they add up), then check the preview. "Each customer" ones need a sessions list added first.' : "None of them lined up with your PCs. Save a diagnostics file and send it over."}</div>
          <div class="fm-prev" style="max-height:220px"><table><thead><tr><th></th><th>Command</th><th>Lines up with PCs</th><th>Time fields</th><th>Name fields</th></tr></thead><tbody>${r.results.map((x, i) => `<tr>
            <td>${x.score > 0 ? `<button class="${B}" data-probe="${i}" style="padding:2px 10px">Use</button>` : ''}</td>
            <td title="${esc(x.summary || '')}"><code>${esc(x.path)}</code>${{ 'per-pc': ' <i>(each PC)</i>', 'per-customer': ' <i>(each customer)</i>', expand: ' <i>(PC list + details)</i>' }[x.kind] || ''}</td>
            <td>${x.error ? `<span class="fm-err">${esc(x.error)}</span>` : x.kind === 'list' ? `${x.joins} PCs (${x.rows} rows)` : (x.extraFields && x.extraFields.length ? `${x.extraFields.length} extra fields` : 'no extra fields')}</td>
            <td>${esc((x.timeFields || []).join(', '))}</td><td>${esc((x.userFields || []).join(', '))}</td></tr>`).join('')}</tbody></table></div>`;
        box._results = r.results;
      }
      if (a === 'diag') {
        msg('Collecting…');
        try {
          const r = await fetch('/api/gizmo/diagnostics'); const blob = await r.blob();
          const name = (r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'gizsmart-diagnostics.json';
          const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
          msg(`Saved ${name}. It has what Gizmo sends for each PC (no passwords). Send it to Claude.`);
        } catch (err) { msg('Could not collect the diagnostics: ' + err.message, true); }
      }
      if (a === 'guess') { if (!guess) return load(); rules = guess; renderRoles(); preview(); msg('Best guesses filled in. Check the preview, then Save matches.'); }
      if (a === 'reset') { rules = null; await GP.Store.putSettings({ gizmo: { rules: null, statusPath: $('[data-fm=status]').value.trim() } }); msg('Back to the built-in matching.'); opt.onSaved && opt.onSaved(); load(); }
      if (a === 'save') {
        rules = readRoles();
        const r = await GP.Store.putSettings({ gizmo: { rules, statusPath: $('[data-fm=status]').value.trim() } });
        msg(r && r.ok ? `Saved. ${r.count} PCs · ${r.inUse} in use · ${r.timed} with time left · ${r.down} unavailable.` : `Saved, but Gizmo said: ${(r && r.error) || 'no reply'}`, !(r && r.ok));
        opt.onSaved && opt.onSaved();
      }
    });
    return {
      load,
      setStatusCandidates(list) { $('#fm-status-list').innerHTML = (list || []).map((x) => `<option value="${esc(x.path)}">${esc(x.summary || '')}</option>`).join(''); },
    };
  }
  root.FieldMap = { mount };
})(typeof window !== 'undefined' ? window : globalThis);
