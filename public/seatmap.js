/* AB Live GizSmart - seat map used on the Bookings tab and the live screen.
 * Draws the same layout as the public output (desks, couches, labels, screen) and adds
 * selection, right-click menus and live countdowns. All bookings are visible here,
 * whatever the public-screen setting is.
 */
(function (root) {
  'use strict';
  const SEAT_SVG = {
    chair: `<svg class="desk" viewBox="0 0 150 100" preserveAspectRatio="xMidYMid meet">
      <rect class="p" x="3" y="15" width="144" height="82" rx="9"/>
      <path class="ln" d="M75 14 V26 M75 26 L40 36 M75 26 L110 36"/>
      <path class="ln thin" d="M90 14 C92 34 72 36 72 50"/>
      <rect class="p" x="20" y="6" width="110" height="9" rx="4"/>
      <rect class="p" x="67" y="1" width="16" height="8" rx="3"/>
      <rect class="p" x="34" y="50" width="70" height="32" rx="4"/>
      <path class="keys" d="M39 57.5 H99 M39 65 H99 M39 72.5 H99"/>
      <rect class="p" x="112" y="55" width="17" height="26" rx="8.5"/>
      <path class="ln thin" d="M120.5 55 V64"/></svg>`,
    couch: `<svg class="sofa" viewBox="0 0 260 100" preserveAspectRatio="xMidYMid meet">
      <rect class="p" x="3" y="4" width="28" height="92" rx="9"/><rect class="p" x="229" y="4" width="28" height="92" rx="9"/>
      <rect class="p" x="31" y="4" width="99" height="62" rx="7"/><rect class="p" x="130" y="4" width="99" height="62" rx="7"/>
      <rect class="p" x="31" y="66" width="99" height="30" rx="7"/><rect class="p" x="130" y="66" width="99" height="30" rx="7"/></svg>`,
  };
  const CSS = `
  .sm-wrap { position:relative; width:100%; height:100%; overflow:hidden; background:var(--sm-bg, #333); user-select:none; }
  .sm-grid { position:absolute; --cell:30px; }
  .sm-gi { position:absolute; left:calc(var(--cell) * var(--x)); top:calc(var(--cell) * var(--y)); width:calc(var(--cell) * var(--w)); height:calc(var(--cell) * var(--h)); }
  .sm-seat { cursor:pointer; border-radius:4px; }
  .sm-seat:hover { background:rgba(255,255,255,.08); }
  .sm-seat.sel { background:rgba(255,70,85,.18); outline:2px solid var(--sm-accent, #E3141F); outline-offset:-1px; }
  .sm-seat .rot { position:absolute; left:50%; top:50%; transform:translate(-50%, -50%) rotate(var(--r, 0deg)); pointer-events:none; }
  .sm-seat svg { display:block; width:100%; height:100%; }
  .sm-seat .p { fill:var(--c); stroke:var(--sm-edge, #333); transition: fill .3s; }
  .sm-seat svg.desk .p { stroke-width:4; } .sm-seat svg.sofa .p { stroke-width:5; }
  .sm-seat .ln { fill:none; stroke:var(--sm-edge, #333); stroke-width:4; stroke-linecap:round; } .sm-seat .ln.thin { stroke-width:2.5; }
  .sm-seat .keys { fill:none; stroke:var(--sm-edge, #333); stroke-width:5; stroke-dasharray:6 2; opacity:.45; }
  .sm-seat.free { --c:var(--sm-up, #d8d8d8); } .sm-seat.booked, .sm-seat.gizmo { --c:var(--sm-use, #f5a623); } .sm-seat.down { --c:var(--sm-down, #4b4b4b); }
  .sm-seat.booked .p { stroke:var(--sm-accent, #E3141F); }
  .sm-seat b { position:absolute; inset:0; display:grid; place-items:center; padding-top:24%; font: 700 calc(var(--cell) * .25)/1 "Barlow Condensed", "Bahnschrift", sans-serif; color:#1a1a1a; pointer-events:none;
    text-shadow: 0 0 2px var(--c), 0 0 2px var(--c), 0 0 3px var(--c), 0 0 3px var(--c); }
  .sm-seat.down b { color:#999; }
  .sm-seat i { position:absolute; left:50%; transform:translateX(-50%); white-space:nowrap; pointer-events:none; font: 700 calc(var(--cell) * .26)/1.15 "Barlow Condensed", "Bahnschrift", sans-serif;
               font-style:normal; font-variant-numeric:tabular-nums; padding:.08em .32em; border-radius:.25em; z-index:2; }
  .sm-seat i.tm { bottom:calc(var(--cell) * -.18); background:rgba(0,0,0,.82); color:#fff; }
  .sm-seat i.tm.soon { background:#E3141F; }
  .sm-seat i.nm { top:calc(var(--cell) * -.22); background:#fff; color:#111; font-weight:600; max-width:calc(var(--cell) * var(--w) * .98); overflow:hidden; text-overflow:ellipsis; box-sizing:border-box; }
  .sm-lab { display:flex; flex-direction:column; align-items:center; justify-content:center; color:var(--sm-up, #d8d8d8); font: 700 calc(var(--cell) * .62 * var(--sz, 1))/1 "Barlow Condensed", "Bahnschrift", sans-serif; white-space:nowrap; pointer-events:none; }
  .sm-lab small { font-size:.4em; color:var(--sm-accent, #E3141F); margin-top:.15em; }
  .sm-lab.down { color:var(--sm-down, #4b4b4b); }
  .sm-scr { pointer-events:none; } .sm-scr svg { width:100%; height:100%; display:block; overflow:visible; }
  .sm-box { position:absolute; border:1px dashed var(--sm-accent, #E3141F); background:rgba(255,70,85,.1); pointer-events:none; display:none; }
  /* "tiles" theme (used in the app): outlined icons like Gizmo's PC tiles - green free, red in use, grey unavailable */
  .sm-wrap.tiles .sm-seat.free { --c:rgba(46,229,157,.16); --e:#2ee59d; --t:#2ee59d; }
  .sm-wrap.tiles .sm-seat.gizmo { --c:rgba(255,59,59,.22); --e:#ff3b3b; --t:#ff6b6b; }
  .sm-wrap.tiles .sm-seat.booked { --c:rgba(255,59,59,.6); --e:#ff6b6b; --t:#fff; }
  .sm-wrap.tiles .sm-seat.down { --c:rgba(140,146,160,.12); --e:rgba(140,146,160,.6); --t:#8c92a0; }
  .sm-wrap.tiles .sm-seat .p { stroke:var(--e); }
  .sm-leg { display:flex; align-items:center; gap:2em; font: 700 calc(var(--cell) * .45)/1 var(--display, "Barlow Condensed", sans-serif); color:rgba(244,246,251,.8); white-space:nowrap; pointer-events:none; }
  .sm-leg i { display:inline-block; width:1em; height:1em; vertical-align:-.12em; margin-right:.5em; border-radius:.15em; border:1px solid; }
  .sm-leg i.free { background:rgba(46,229,157,.16); border-color:#2ee59d; } .sm-leg i.gizmo { background:rgba(255,59,59,.22); border-color:#ff3b3b; } .sm-leg i.down { background:rgba(140,146,160,.12); border-color:rgba(140,146,160,.6); }
  .sm-wrap.tiles .sm-seat svg.desk .p { stroke-width:3.5; } .sm-wrap.tiles .sm-seat svg.sofa .p { stroke-width:4; }
  .sm-wrap.tiles .sm-seat .ln, .sm-wrap.tiles .sm-seat .keys { stroke:var(--e); }
  .sm-wrap.tiles .sm-seat.booked .p { stroke:#ffd08a; }
  .sm-wrap.tiles .sm-seat b { color:var(--t); text-shadow:0 0 3px rgba(0,0,0,.9), 0 0 3px rgba(0,0,0,.9); }
  .sm-wrap.tiles .sm-seat.booked b { text-shadow:none; color:#fff; text-shadow:0 0 3px rgba(0,0,0,.8); }
  .sm-wrap.tiles .sm-lab { color:#f4f6fb; } .sm-wrap.tiles .sm-lab.down { color:rgba(255,70,85,.7); }
  .sm-seat.resv::after { content:''; position:absolute; inset:-2px; border:2px dashed #9b8cff; border-radius:5px; pointer-events:none; }
  .sm-seat i.rvb { bottom:calc(var(--cell) * -.18); background:#6c5ce7; color:#fff; font-size:calc(var(--cell) * .21); padding:.05em .22em; letter-spacing:-.02em; }
  .sm-seat i.rvb.due { background:#E3141F; }
  .sm-zone { pointer-events:none; }
  .sm-zone .zl { position:absolute; left:.5em; top:.3em; font: 700 calc(var(--cell) * .4 * var(--sz, 1))/1 "Barlow Condensed", "Bahnschrift", sans-serif; letter-spacing:.08em; text-transform:uppercase; white-space:nowrap; }
  .sm-zone.down { filter:grayscale(1) opacity(.55); }
  .sm-fd, .sm-bar { pointer-events:none; }
  .sm-fd .rot { position:absolute; left:50%; top:50%; transform:translate(-50%, -50%) rotate(var(--r, 0deg)); }
  .sm-fd .fdl { position:absolute; inset:0; display:grid; place-items:center; font: 700 calc(var(--cell) * .32)/1 "Barlow Condensed", "Bahnschrift", sans-serif; color:#fff; text-shadow:0 1px 3px rgba(0,0,0,.8); letter-spacing:.06em; text-transform:uppercase; text-align:center; }
  .sm-seat, .sm-lab { z-index:1; }
  .sm-empty { position:absolute; inset:0; display:grid; place-items:center; color:#aaa; font: 14px "Barlow Condensed", "Bahnschrift", sans-serif; text-align:center; padding:20px; }`;
  function injectCss() { if (document.getElementById('sm-css')) return; const s = document.createElement('style'); s.id = 'sm-css'; s.textContent = CSS; document.head.appendChild(s); }
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isSeat = (i) => i.t === 'chair' || i.t === 'couch';
  const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  // Everything known about one seat
  function info(app, key, res, item) {
    res = res || app.view().result;
    const b = (app._bkIndex || {})[key] || app.bookables().find((x) => x.key === key) || { key, label: key, row: null, pc: null };
    const pc = b.pc != null && b.pc !== '' ? +b.pc : null;
    const row = b.row || (item && item.row ? res.rows.find((r) => r.id === item.row) : null);
    const booking = app.booking(key), timer = app.timerFor(key), host = pc != null ? app.gizmoHost(pc) : null;
    const down = !!(row && (!row.available || (pc != null && row.downPcs.includes(pc))));
    const state = down ? 'down' : booking ? 'booked' : (timer || (host && host.inUse)) ? 'gizmo' : 'free';
    let why = '';
    if (down) why = !row.available ? (row.manualOff ? `${row.name} is switched off` : `${row.name} is offline in Gizmo`) : host && host.reason ? `Gizmo: ${host.reason}` : 'Down in Gizmo';
    const reservation = app.nextReservation ? app.nextReservation(key) : null;
    return { key, label: b.label, kind: b.kind || (item && item.t) || 'chair', pc, row, booking, timer, host, state, why, gizmo: pc != null, reservation };
  }

  function grid(app, res) {
    const d = app.display || {};
    return d.grid && Array.isArray(d.grid.items) && d.grid.items.length ? d.grid : GP.buildSeatMap(res.rows);
  }

  // Draw the map into `el`. opts.sel = Set of selected keys.
  function render(el, app, opts = {}) {
    injectCss();
    const res = app.view().result, g = grid(app, res), seat = (app.display && app.display.seat) || {};
    app._bkIndex = Object.fromEntries(app.bookables().map((b) => [b.key, b]));
    const sel = opts.sel || new Set();
    if (!el.classList.contains('sm-wrap')) el.classList.add('sm-wrap');
    el.classList.toggle('tiles', opts.theme === 'tiles');
    const st = el.style;
    st.setProperty('--sm-up', seat.up || '#d8d8d8'); st.setProperty('--sm-use', seat.use || '#f5a623');
    st.setProperty('--sm-down', seat.down || '#4b4b4b'); st.setProperty('--sm-edge', seat.edge || '#333333');
    if (opts.bg) st.setProperty('--sm-bg', opts.bg);
    const seats = g.items.filter(isSeat);
    if (!seats.length) { el.innerHTML = `<div class="sm-empty">No seats on the map yet.<br>Add PC numbers to rows, or open Output &gt; Design layout to place desks and couches.</div>`; return; }
    let html = '';
    const ordered = [...g.items.filter((i) => i.t === 'zone'), ...g.items.filter((i) => i.t !== 'zone')];
    for (const it of ordered) {
      const pos = `--x:${it.x};--y:${it.y};--w:${it.w};--h:${it.h}`;
      if (isSeat(it)) {
        const key = GP.seatKey(it), s = info(app, key, res, it), rot = it.rot || 0, sw = rot % 180 ? it.h : it.w, sh = rot % 180 ? it.w : it.h;
        const tip = [s.label, s.reservation ? `Reserved${s.reservation.name ? ' for ' + s.reservation.name : ''}${s.reservation.game ? ' (' + s.reservation.game + ')' : ''}` : '', s.row ? s.row.name : '', s.state === 'booked' ? `Booked${s.booking.name ? ' - ' + s.booking.name : ''}` : s.state === 'gizmo' ? 'Gizmo session' : s.state === 'down' ? s.why : 'Free'].filter(Boolean).join('\n');
        let name = s.state === 'booked' ? s.booking.name : s.state === 'gizmo' && s.timer && s.timer.name ? s.timer.name : '';
        // public screen: same look, but no reservations, and names / times only if allowed
        const pub = !!opts.public;
        let timer = s.timer;
        if (pub) {
          if (!opts.names) name = '';
          if (timer && !(timer.src === 'app' ? opts.appTimes : opts.times)) timer = null;
          if (s.reservation) s.reservation = null;
        }
 html += `<div class="sm-gi sm-seat ${s.state}${s.reservation ? ' resv' : ''}${sel.has(key) ? ' sel' : ''}" data-key="${esc(key)}" style="${pos}"${pub ? '' : ` title="${esc(tip)}"`}>
          <div class="rot" style="--r:${rot}deg;width:calc(var(--cell) * ${sw - 0.1});height:calc(var(--cell) * ${sh * 0.9})">${SEAT_SVG[it.t]}</div>
          ${s.pc != null && !(pub && opts.numbers === false) ? `<b>${s.pc}</b>` : ''}${timer ? `<i class="tm" data-ends="${timer.endsAt}"></i>` : ''}${name ? `<i class="nm">${esc(name)}</i>` : ''}
          ${s.reservation && !s.timer && s.state !== 'booked' ? `<i class="rvb" title="Reserved${s.reservation.name ? ' for ' + esc(s.reservation.name) : ''}">R</i>` : ''}</div>`;
      } else if (it.t === 'label') {
        const r = it.row ? res.rows.find((x) => x.id === it.row) : null;
        html += `<div class="sm-gi sm-lab${r && !r.available ? ' down' : ''}" style="${pos};--sz:${it.size || 1}">${esc(it.text)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div>`;
      } else if (it.t === 'zone') {
        const r = it.row ? res.rows.find((x) => x.id === it.row) : null, d = GP.decorInner(it);
        html += `<div class="sm-gi sm-zone${r && !r.available ? ' down' : ''}" style="${pos};--sz:${it.size || 1};${d.style}">${d.html}</div>`;
      } else if (it.t === 'frontdesk') {
        const rot = it.rot || 0, sw = rot % 180 ? it.h : it.w, sh = rot % 180 ? it.w : it.h, d = GP.decorInner({ ...it, text: '' }, { edge: seat.edge });
        html += `<div class="sm-gi sm-fd" style="${pos}"><div class="rot" style="--r:${rot}deg;width:calc(var(--cell) * ${sw});height:calc(var(--cell) * ${sh})">${d.html}</div>${it.text ? `<span class="fdl">${esc(it.text)}</span>` : ''}</div>`;
      } else if (it.t === 'barrier') {
        html += `<div class="sm-gi sm-bar" style="${pos}">${GP.decorInner(it).html}</div>`;
      } else if (it.t === 'legend' && opts.public) {
        html += `<div class="sm-gi sm-leg" style="${pos}"><span><i class="free"></i>Free</span><span><i class="gizmo"></i>In use</span><span><i class="down"></i>Unavailable</span></div>`;
      } else if (it.t === 'screen') {
        html += `<div class="sm-gi sm-scr" style="${pos}"><svg viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M1 17 Q50 -5 99 17" fill="none"  stroke="${opts.theme === 'tiles' ? 'rgba(244,246,251,.55)' : esc(seat.up || '#d8d8d8')}" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></div>`;
      }
    }
    let gEl = el.querySelector('.sm-grid');
    if (!gEl) { el.innerHTML = `<div class="sm-grid"></div><div class="sm-box"></div>`; gEl = el.querySelector('.sm-grid'); }
    gEl.innerHTML = html; gEl.dataset.cols = g.cols; gEl.dataset.rows = g.rows;
    size(el); tick(el);
    if (!el._ro && typeof ResizeObserver !== 'undefined') { el._ro = new ResizeObserver(() => size(el)); el._ro.observe(el); }
  }
  function size(el) {
    const g = el.querySelector('.sm-grid'); if (!g) return;
    const cols = +g.dataset.cols, rows = +g.dataset.rows, W = el.clientWidth, H = el.clientHeight;
    const cell = Math.max(6, Math.min(W * 0.95 / cols, H * 0.92 / rows));
    g.style.setProperty('--cell', cell + 'px'); g.style.width = cell * cols + 'px'; g.style.height = cell * rows + 'px';
    g.style.left = (W - cell * cols) / 2 + 'px'; g.style.top = (H - cell * rows) / 2 + 'px';
  }
  function tick(el) {
    const now = Date.now();
    for (const t of el.querySelectorAll('i.tm[data-ends]')) { const l = +t.dataset.ends - now; t.textContent = GP.fmtShort(l); t.classList.toggle('soon', l < 300000); }
  }

  // Click / shift-click / drag-box selection, and right-click. cb.onSelect(set), cb.onMenu(keys, x, y)
  function bind(el, sel, cb) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const s = e.target.closest('.sm-seat');
      if (s) {
        const k = s.dataset.key;
        if (e.shiftKey || e.ctrlKey) { sel.has(k) ? sel.delete(k) : sel.add(k); } else { sel.clear(); sel.add(k); }
        cb.onSelect(sel); return;
      }
      if (!(e.shiftKey || e.ctrlKey)) sel.clear();
      const box = el.querySelector('.sm-box'), r0 = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
      const mv = (ev) => {
        const x1 = Math.min(x0, ev.clientX), y1 = Math.min(y0, ev.clientY), x2 = Math.max(x0, ev.clientX), y2 = Math.max(y0, ev.clientY);
        Object.assign(box.style, { display: 'block', left: x1 - r0.left + 'px', top: y1 - r0.top + 'px', width: x2 - x1 + 'px', height: y2 - y1 + 'px' });
        mv.r = { x1, y1, x2, y2 };
      };
      const up = () => {
        removeEventListener('pointermove', mv); removeEventListener('pointerup', up); box.style.display = 'none';
        if (mv.r) for (const s2 of el.querySelectorAll('.sm-seat')) { const b = s2.getBoundingClientRect(); if (b.left < mv.r.x2 && b.right > mv.r.x1 && b.top < mv.r.y2 && b.bottom > mv.r.y1) sel.add(s2.dataset.key); }
        cb.onSelect(sel);
      };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const s = e.target.closest('.sm-seat'); if (!s) return;
      if (!sel.has(s.dataset.key)) { sel.clear(); sel.add(s.dataset.key); cb.onSelect(sel); }
      cb.onMenu([...sel], e.clientX, e.clientY);
    });
  }

  // The menu items for a set of seats (each UI styles them its own way)
  function menuFor(app, keys) {
    const ss = keys.map((k) => info(app, k));
    const n = ss.length, booked = ss.filter((s) => s.state === 'booked'), bookable = ss.filter((s) => s.state !== 'down' && s.state !== 'booked');
    const items = [];
    const what = n === 1 ? ss[0].label : `${n} seats`;
    items.push({ head: what + (n === 1 ? ` · ${{ free: 'Free', booked: 'Booked', gizmo: 'Gizmo session', down: 'Unavailable' }[ss[0].state]}` : '') });
    if (bookable.length) items.push({ id: 'book', label: bookable.length === n ? 'Book…' : `Book ${bookable.length} free seat${bookable.length > 1 ? 's' : ''}…`, bold: true });
    const reservable = ss.filter((s) => s.state !== 'down' && !s.reservation);
    if (reservable.length) items.push({ id: 'reserve', label: reservable.length === n ? 'Reserve…' : `Reserve ${reservable.length} seats…` });
    const resv = [...new Map(ss.filter((s) => s.reservation).map((s) => [s.reservation.id, s.reservation])).values()];
    if (resv.length === 1) {
      items.push({ sep: true }, { head: `Reserved${resv[0].name ? ' for ' + resv[0].name : ''}${resv[0].game ? ' · ' + resv[0].game : ''}` });
      items.push({ id: 'checkin:' + resv[0].id, label: 'Check in…' }, { id: 'unreserve:' + resv[0].id, label: 'Cancel reservation', danger: true });
    } else if (resv.length > 1) items.push({ sep: true }, { head: `${resv.length} reservations on these seats` });
    if (booked.length) {
      items.push({ sep: true });
      for (const m of [15, 30, 60]) items.push({ id: 'ext:' + m, label: `Add ${m} min${booked.length < n ? ` (${booked.length} booked)` : ''}` });
      if (booked.length === 1) items.push({ id: 'rename', label: 'Change name…' });
      items.push({ id: 'end', label: booked.length > 1 ? `End ${booked.length} bookings` : 'End booking', danger: true });
    }
    // stop the session in Gizmo through the Gizmo page (set up on the Gizmo tab)
    const gzEnd = app.pageEnd ? ss.filter((s) => s.pc != null && (s.state === 'gizmo' || s.state === 'booked')) : [];
    if (gzEnd.length) { if (!booked.length) items.push({ sep: true }); items.push({ id: 'gzend', label: gzEnd.length > 1 ? `End ${gzEnd.length} sessions in Gizmo` : 'End session in Gizmo', danger: true }); }
    if (!bookable.length && !booked.length && !gzEnd.length) items.push({ id: 'none', label: ss[0].why || 'Unavailable', disabled: true });
    items.push({ sep: true }, { id: 'details', label: 'Details' });
    return items;
  }

  // Estimated wait per row. Free seats (not held by a reservation) = no wait. Otherwise the wait is
  // until the next seat frees up, after the parties already queued for that row (reservations).
  // Seats in use with no known end time can't be estimated.
  function waits(app, o = {}) {
    const res = app.view().result, now = Date.now(), buf = (+o.buffer || 0) * 60000;
    const seats = app.bookables(), avail = new Set(res.available.map((g) => g.key)), out = [];
    for (const r of res.rows) {
      const mine = seats.filter((x) => x.row && x.row.id === r.id);
      if (!mine.length) continue;
      let free = 0, down = 0, unknown = 0, held = 0; const ends = [], resv = new Set();
      for (const x of mine) {
        const i = info(app, x.key, res);
        const rv = app.reservationsFor ? app.reservationsFor(x.key) : [];
        for (const v of rv) resv.add(v.id);
        if (i.state === 'down') { down++; continue; }
        if (i.state === 'free') { if (rv.length) held++; else free++; continue; }
        const end = i.timer && i.timer.endsAt; if (end) ends.push(Math.max(end, now) + buf); else unknown++;
      }
      ends.sort((a, b) => a - b);
      const live = mine.length - down, queue = Math.max(0, resv.size - held);
      let status, nextAt = null;
      if (!r.available || live === 0) status = 'closed';
      else if (free > 0) status = 'free';
      else { nextAt = ends[queue] != null ? ends[queue] : null; status = nextAt ? 'wait' : 'unknown'; }
      out.push({ id: r.id, name: r.name, tag: r.tag || '', total: mine.length, live, free, held, inUse: live - free - held, unknown, queue, nextAt,
        waitMin: nextAt ? Math.max(0, Math.ceil((nextAt - now) / 60000)) : null, status, couch: /couch|sofa/i.test(r.name),
        games: (r.games || []).map((g) => g.name).filter((n) => avail.has(GP.key(n))) });
    }
    return out;
  }
  root.SeatMap = { render, size, tick, bind, info, menuFor, waits, SEAT_SVG };
})(typeof window !== 'undefined' ? window : globalThis);
