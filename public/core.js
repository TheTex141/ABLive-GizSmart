/* AB Live GizSmart — shared core (used by the app and the live screen)
 * Rows, games, availability rules and self error-checking.
 */
(function (root) {
  'use strict';

  // ---- Default layout, transcribed from the venue sheet -------------------
  // range  = Gizmo host numbers for that row, e.g. "21-32" or "1-4,9". Blank until you set it.
  // pcs    = optional restriction for one game inside a row (e.g. AOE2 only on 21-24).
  const DEFAULT_LAYOUT = {
    rows: [
      { id: 'couch', name: 'Couch PCs', tag: '', range: '', games: [
        'Brawlhalla', 'Golf With Your Friends', 'Moving Out 2', 'Overcooked 2',
        'Tekken 8', 'Witch Cabin Cleanup', 'Sort the Capybaras',
        'A Way Out', 'Astro Playroom', 'Speedstorm', 'F1 25', 'GT 7', 'Outbound', 'Top Spin'] },
      { id: 'r1', name: 'Row 1', tag: '', range: '', games: [
        'Among Us', 'Chained Together', 'Content Warning', 'Brawlhalla',
        'Sonic Crossworlds', 'Wreckfest', 'Cuphead'] },
      { id: 'r2', name: 'Row 2', tag: '', range: '', games: [
        { name: 'AOE2', pcs: '21-24' }, 'Brawlhalla', 'Peak', 'Repo', 'League of Legends',
        'Teamfight Tactics', 'Bloons TD Battles 2', 'Supermarket Together', 'Aniimo'] },
      { id: 'r3', name: 'Row 3', tag: '', range: '', games: [
        'Team Fortress 2', 'Rocket League', 'Fall Guys'] },
      { id: 'r4', name: 'Row 4', tag: '', range: '', games: [
        'Valorant', 'Teamfight Tactics', 'League of Legends', 'Marvel Rivals', 'Fortnite'] },
      { id: 'r5', name: 'Row 5', tag: '18+', range: '', games: [
        'Doom', 'Helldivers 2', 'COD Black Ops 6', 'Wardogs', 'CS2',
        'Rainbow 6 Siege', 'Destiny 2', { name: 'Dusk', pcs: '69-72' }] },
    ],
    // Sections for the games list on the output screen (from the Free Play graphic).
    // A game can sit in more than one section. Only games that are live show.
    sections: [
      { id: 's-couch', name: 'Couch Games', games: ['Brawlhalla', 'Golf With Your Friends', 'Moving Out 2', 'Overcooked 2', 'Tekken 8',
        'Witch Cabin Cleanup', 'Sort the Capybaras', 'A Way Out', 'Astro Playroom', 'Speedstorm', 'F1 25', 'GT 7', 'Outbound', 'Top Spin'] },
      { id: 's-coop', name: 'Co-op Party Games', games: ['Among Us', 'Chained Together', 'Content Warning', 'Brawlhalla', 'Sonic Crossworlds',
        'Wreckfest', 'Cuphead', 'AOE2', 'Peak', 'Repo', 'League of Legends', 'Teamfight Tactics', 'Bloons TD Battles 2',
        'Supermarket Together', 'Aniimo', 'Rocket League', 'Fall Guys'] },
      { id: 's-18', name: '18+ Games', games: ['Doom', 'Helldivers 2', 'COD Black Ops 6', 'Wardogs', 'CS2', 'Rainbow 6 Siege', 'Destiny 2', 'Dusk'] },
      { id: 's-fps', name: 'FPS Games', games: ['Valorant', 'Marvel Rivals', 'Fortnite', 'Team Fortress 2'] },
    ],
  };

  // ---- Helpers --------------------------------------------------------------
  const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // "21-24, 30" -> {ok, pcs:[21,22,23,24,30]} ; "" -> {ok:true, pcs:null}
  function parseRange(str) {
    const s = String(str || '').trim();
    if (!s) return { ok: true, pcs: null };
    const out = new Set();
    for (const part of s.split(/[,\s]+/).filter(Boolean)) {
      const m = part.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) return { ok: false, error: `"${part}" isn't a PC number or range` };
      let a = +m[1], b = m[2] ? +m[2] : a;
      if (b < a) [a, b] = [b, a];
      if (b - a > 500) return { ok: false, error: `"${part}" is too large a range` };
      for (let i = a; i <= b; i++) out.add(i);
    }
    return { ok: true, pcs: [...out].sort((x, y) => x - y) };
  }

  function normaliseLayout(layout) {
    const secs = Array.isArray(layout.sections) ? layout.sections : DEFAULT_LAYOUT.sections;
    return {
      sections: secs.map((x, i) => ({ id: x.id || 's' + i, name: String(x.name || 'Section'), games: (x.games || []).map((g) => String(g).trim()).filter(Boolean) })),
      rows: (layout.rows || []).map((r) => ({
        id: r.id, name: r.name, tag: r.tag || '', range: r.range || '',
        games: (r.games || []).map((g) => (typeof g === 'string' ? { name: g, pcs: '' } : { name: g.name, pcs: g.pcs || '' })),
      })),
    };
  }

  // ---- Self error-check -----------------------------------------------------
  // Returns [{level:'error'|'warn'|'info', code, msg}]
  function validate(layout) {
    const L = normaliseLayout(layout);
    const issues = [];
    const add = (level, code, msg) => issues.push({ level, code, msg });

    const rowPcs = {};
    const ids = new Set();
    for (const r of L.rows) {
      if (ids.has(r.id)) add('error', 'row-id', `Two rows share the id "${r.id}".`);
      ids.add(r.id);
      const pr = parseRange(r.range);
      if (!pr.ok) add('error', 'range', `${r.name}: PC range ${pr.error}.`);
      rowPcs[r.id] = pr.ok ? pr.pcs : null;
      if (!r.games.length) add('warn', 'empty-row', `${r.name} has no games.`);
    }

    // Overlapping PC ranges between rows (one message per pair of rows)
    const owner = {}, clash = {};
    for (const r of L.rows) for (const pc of rowPcs[r.id] || []) {
      if (owner[pc] && owner[pc] !== r.name) (clash[`${owner[pc]}|${r.name}`] = clash[`${owner[pc]}|${r.name}`] || []).push(pc);
      else owner[pc] = r.name;
    }
    for (const k in clash) { const [a, b] = k.split('|'); add('error', 'overlap', `${a} and ${b} both claim PC${clash[k].length > 1 ? 's' : ''} ${clash[k].join(', ')}.`); }
    const blank = L.rows.filter((r) => parseRange(r.range).ok && !parseRange(r.range).pcs).map((r) => r.name);
    if (blank.length) add('warn', 'range-blank', `No PC numbers set for ${blank.join(', ')}, so Gizmo can't spot those PCs going down. Their row switches still work by hand. Add ranges under Settings.`);

    // Games: duplicates, spelling drift, multi-row, restrictions
    const seen = {}; // key -> {spellings:Set, rows:[]}
    for (const r of L.rows) {
      const inRow = new Set();
      for (const g of r.games) {
        const k = key(g.name);
        if (!k) { add('error', 'blank-game', `${r.name} has a blank game name.`); continue; }
        if (inRow.has(k)) add('error', 'dup-in-row', `"${g.name}" is listed twice in ${r.name}.`);
        inRow.add(k);
        (seen[k] = seen[k] || { spellings: new Set(), rows: [] }).spellings.add(g.name.trim());
        seen[k].rows.push(r.name);

        if (g.pcs) {
          const gp = parseRange(g.pcs);
          if (!gp.ok) add('error', 'restrict', `${g.name} (${r.name}): ${gp.error}.`);
          else if (rowPcs[r.id]) {
            const outside = gp.pcs.filter((p) => !rowPcs[r.id].includes(p));
            if (outside.length) add('error', 'restrict-outside', `${g.name} is limited to PCs ${g.pcs}, but ${outside.join(', ')} ${outside.length > 1 ? "aren't" : "isn't"} in ${r.name} (${r.range}).`);
          }
        }
      }
    }
    // Sections
    const inSection = new Set();
    for (const sec of L.sections) {
      const here = new Set();
      for (const name of sec.games) {
        const k = key(name);
        if (here.has(k)) add('error', 'sec-dup', `"${name}" is listed twice in the ${sec.name} section.`);
        here.add(k); inSection.add(k);
        if (!seen[k]) add('warn', 'sec-unknown', `"${name}" is in the ${sec.name} section but isn't on any row, so it can never show. Check the spelling or add it to a row.`);
      }
      if (!sec.games.length) add('warn', 'sec-empty', `The ${sec.name} section is empty.`);
    }
    const loose = Object.keys(seen).filter((k) => !inSection.has(k)).map((k) => [...seen[k].spellings][0]);
    if (L.sections.length && loose.length) add('warn', 'sec-missing', `Not in any section, so they show under "Other" on the output: ${loose.join(', ')}.`);

    for (const k in seen) {
      const s = seen[k];
      if (s.spellings.size > 1) add('warn', 'spelling', `Same game spelled differently: ${[...s.spellings].map((x) => `"${x}"`).join(' / ')}. Treated as one game.`);
      const uniq = [...new Set(s.rows)];
      if (uniq.length > 1) add('info', 'multi-row', `${[...s.spellings][0]} is on ${uniq.join(', ')}. It stays available until all of those rows are down.`);
    }
    return issues;
  }

  // ---- Availability ---------------------------------------------------------
  // state = { rowsOff:{rowId:true}, gamesOff:{gameKey:true}, hosts:{pcNumber:{up:bool,reason}} | null }
  function compute(layout, state) {
    const L = normaliseLayout(layout);
    const rowsOff = state.rowsOff || {};
    const gamesOff = state.gamesOff || {};
    const hosts = state.hosts || null;

    const rows = L.rows.map((r) => {
      const pr = parseRange(r.range);
      const pcs = pr.ok ? pr.pcs : null;
      let up = null, down = null, downPcs = [], usePcs = [];
      if (hosts && pcs) {
        up = 0; down = 0;
        for (const p of pcs) {
          const h = hosts[p];
          if (h && h.up === false) { down++; downPcs.push(p); } else { up++; if (h && h.inUse) usePcs.push(p); }
        }
      }
      const manualOff = !!rowsOff[r.id];
      const gizmoOff = up === 0 && pcs && pcs.length > 0;
      return { ...r, pcs, manualOff, gizmoOff, available: !manualOff && !gizmoOff, pcsUp: up, pcsDown: down, downPcs, usePcs };
    });
    const rowById = Object.fromEntries(rows.map((r) => [r.id, r]));

    const games = {};
    for (const r of rows) for (const g of r.games) {
      const k = key(g.name);
      if (!k) continue;
      const G = (games[k] = games[k] || { key: k, name: g.name.trim(), entries: [], tags: new Set() });
      if (r.tag) G.tags.add(r.tag);
      // entry is live if its row is live and (if restricted + gizmo known) at least one allowed PC is up
      let live = r.available;
      let note = '';
      if (live && g.pcs && hosts) {
        const gp = parseRange(g.pcs);
        if (gp.ok && gp.pcs) {
          const anyUp = gp.pcs.some((p) => !(hosts[p] && hosts[p].up === false));
          if (!anyUp) { live = false; note = `PCs ${g.pcs} down`; }
        }
      }
      G.entries.push({ rowId: r.id, rowName: r.name, pcs: g.pcs, live, note });
    }

    const list = Object.values(games).map((G) => {
      const liveEntries = G.entries.filter((e) => e.live);
      const onRows = liveEntries.length > 0;
      let status;
      if (!onRows) status = 'removed';          // every row it lives on is down
      else if (gamesOff[G.key]) status = 'off'; // staff unticked it
      else if (liveEntries.length < G.entries.length) status = 'partial';
      else status = 'on';
      const reason = !onRows
        ? G.entries.map((e) => `${e.rowName} ${e.note || (rowById[e.rowId].manualOff ? 'switched off' : 'offline in Gizmo')}`).join(' · ')
        : status === 'partial'
          ? `Still on ${liveEntries.map((e) => e.rowName).join(', ')}`
          : '';
      return { ...G, tags: [...G.tags], liveRows: liveEntries.map((e) => e.rowName), selectable: onRows, status, reason };
    }).sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

    const available = list.filter((g) => g.status === 'on' || g.status === 'partial');
    const avByKey = Object.fromEntries(available.map((g) => [g.key, g]));
    const placed = new Set();
    const sections = L.sections.map((sec) => {
      const games = [];
      for (const n of sec.games) { const g = avByKey[key(n)]; if (g && !games.includes(g)) { games.push(g); placed.add(g.key); } }
      return { id: sec.id, name: sec.name, games };
    });
    const other = available.filter((g) => !placed.has(g.key));
    if (other.length && L.sections.length) sections.push({ id: '__other', name: 'Other', games: other });
    return { rows, games: list, available, sections, removed: list.filter((g) => g.status === 'removed') };
  }

  // Runtime check: games ticked as "available" whose rows are all down get flagged
  function runtimeIssues(result) {
    // Games taken off because their rows are down: expected behaviour, so one grouped note per reason
    const by = {};
    for (const g of result.removed) (by[g.reason] = by[g.reason] || []).push(g.name);
    return Object.entries(by).map(([why, names]) => ({ level: 'info', code: 'auto-removed', msg: `Off the list (${why}): ${names.join(', ')}.` }));
  }

  // ---- Persistence (shared server state if running via server.js, else this browser) ---
  const Store = {
    served: typeof location !== 'undefined' && location.protocol.startsWith('http'),
    async load() {
      if (this.served) {
        try { const r = await fetch('/api/state'); if (r.ok) return await r.json(); } catch (e) {}
      }
      try { return JSON.parse(localStorage.getItem('abl-gamepicker') || 'null') || {}; } catch (e) { return {}; }
    },
    async save(data) {
      try { localStorage.setItem('abl-gamepicker', JSON.stringify(data)); } catch (e) {}
      if (this.served) {
        try { await fetch('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); } catch (e) {}
      }
    },
    async gizmo(force) {
      if (!this.served) return { enabled: false, error: 'Open via the server (start.bat) to connect to Gizmo.' };
      try { const r = await fetch('/api/gizmo/hosts' + (force ? '?force=1' : '')); return await r.json(); }
      catch (e) { return { enabled: true, ok: false, error: 'GizSmart server not reachable.' }; }
    },
    async getSettings() { if (!this.served) return null; try { return await (await fetch('/api/settings')).json(); } catch (e) { return null; } },
    async putSettings(s) {
      const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) });
      return r.json();
    },
  };

  // ---- Seat map self-check (grid editor on the output screen) ----------------
  function rowOfPc(layout, pc) {
    if (pc == null || pc === '') return null;
    for (const r of normaliseLayout(layout).rows) { const pr = parseRange(r.range); if (pr.ok && pr.pcs && pr.pcs.includes(+pc)) return r.id; }
    return null;
  }
  function validateMap(display, layout) {
    const issues = [], add = (level, code, msg) => issues.push({ level, code, msg: 'Seat map: ' + msg });
    const items = (display && display.grid && display.grid.items) || [];
    const seats = items.filter((i) => i.t === 'chair' || i.t === 'couch');
    if (!seats.length) return issues;
    const L = normaliseLayout(layout), anyRange = L.rows.some((r) => parseRange(r.range).pcs);
    const byPc = {};
    for (const s of seats) if (s.pc != null && s.pc !== '') (byPc[s.pc] = byPc[s.pc] || []).push(s);
    for (const pc in byPc) if (byPc[pc].length > 1) add('error', 'map-dup', `PC ${pc} is placed ${byPc[pc].length} times.`);
    if (anyRange) {
      const stray = Object.keys(byPc).filter((pc) => !rowOfPc(L, pc) && !byPc[pc].every((s) => s.row));
      if (stray.length) add('warn', 'map-stray', `PC${stray.length > 1 ? 's' : ''} ${stray.join(', ')} ${stray.length > 1 ? "aren't" : "isn't"} in any row's PC numbers, so ${stray.length > 1 ? 'they' : 'it'} can't follow a row.`);
      const missing = [];
      for (const r of L.rows) for (const pc of parseRange(r.range).pcs || []) if (!byPc[pc]) missing.push(pc);
      if (missing.length) add('info', 'map-missing', `Not placed on the map yet: PC ${compactList(missing)}.`);
    }
    const loose = seats.filter((s) => (s.pc == null || s.pc === '') && !s.row).length;
    if (loose) add('warn', 'map-loose', `${loose} seat${loose > 1 ? 's have' : ' has'} no PC number or row, so ${loose > 1 ? 'they' : 'it'} always show${loose > 1 ? '' : 's'} as free.`);
    return issues;
  }
  function compactList(nums) {
    const a = [...new Set(nums.map(Number))].sort((x, y) => x - y), out = [];
    for (let i = 0; i < a.length; i++) { let j = i; while (a[j + 1] === a[j] + 1) j++; out.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`); i = j; }
    return out.join(', ');
  }

  // ---- Seat map decor: zones (coloured areas), front desk, barriers ----------
  // Shared by the public output, the designer and both Bookings maps so they all draw the same.
  const DECOR = { zone: 1, frontdesk: 1, barrier: 1 };
  const isDecor = (i) => !!DECOR[i.t];
  const hexA = (hex, a) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return hex || 'transparent'; const n = parseInt(m[1], 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  // inner SVG for a front desk (top-down: curved counter, monitor, till, staff chair) - w x h squares
  function frontDeskSvg(it, edge) {
    const rot = it.rot || 0, vert = rot % 180 !== 0, W = (vert ? it.h : it.w) * 40, H = (vert ? it.w : it.h) * 40, c = it.color || '#8b93a7', e = edge || '#333';
    const d = Math.min(H * 0.42, 34);
    const body = `<path d="M4 ${H - 4} L4 ${d + 10} Q4 4 ${d + 10} 4 L${W - d - 10} 4 Q${W - 4} 4 ${W - 4} ${d + 10} L${W - 4} ${H - 4} L${W - 4 - d} ${H - 4} L${W - 4 - d} ${d + 14} Q${W - 4 - d} ${d + 4} ${W - 14 - d} ${d + 4} L${d + 14} ${d + 4} Q${4 + d} ${d + 4} ${4 + d} ${d + 14} L${4 + d} ${H - 4} Z" fill="${c}" stroke="${e}" stroke-width="3"/>`;
    const mon = `<rect x="${W / 2 - 22}" y="${d * 0.25 + 4}" width="44" height="7" rx="2" fill="${e}" opacity=".85"/><rect x="${W / 2 - 4}" y="${d * 0.25 + 11}" width="8" height="${Math.max(4, d * 0.3)}" fill="${e}" opacity=".6"/>`;
    const till = `<rect x="${W - d - 2 - 26}" y="${d * 0.3 + 4}" width="20" height="${Math.max(10, d * 0.45)}" rx="2" fill="${e}" opacity=".55"/>`;
    const chair = H > 60 ? `<circle cx="${W / 2}" cy="${Math.min(H - 18, d + 30)}" r="12" fill="${hexA(c, .55)}" stroke="${e}" stroke-width="2.5"/>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:100%;display:block;transform-origin:50% 50%">${body}${mon}${till}${chair}</svg>`;
  }
  // barrier: posts every square with a belt between, along the long side
  function barrierSvg(it) {
    const c = it.color || '#c9a227', belt = it.belt || '#d33a3a', horiz = it.w >= it.h, n = Math.max(it.w, it.h), L = n * 40, T = 40;
    const posts = Array.from({ length: n + 1 }, (_, k) => k * (L - 16) / n + 8);
    const style = it.style || 'belt';
    const line = style === 'fence' ? `<rect x="8" y="${T / 2 - 5}" width="${L - 16}" height="10" fill="${c}" opacity=".8"/>`
      : style === 'rope' ? `<path d="${posts.slice(1).map((x, k) => `M${posts[k]} ${T / 2} Q${(posts[k] + x) / 2} ${T / 2 + 10} ${x} ${T / 2}`).join(' ')}" fill="none" stroke="${belt}" stroke-width="5" stroke-linecap="round"/>`
      : `<line x1="8" y1="${T / 2}" x2="${L - 8}" y2="${T / 2}" stroke="${belt}" stroke-width="6" stroke-linecap="round"/>`;
    const dots = posts.map((x) => `<circle cx="${x}" cy="${T / 2}" r="8" fill="${c}" stroke="#222" stroke-width="2"/>`).join('');
    const inner = `${line}${dots}`;
    return horiz ? `<svg viewBox="0 0 ${L} ${T}" preserveAspectRatio="none" style="width:100%;height:100%;display:block">${inner}</svg>`
      : `<svg viewBox="0 0 ${T} ${L}" preserveAspectRatio="none" style="width:100%;height:100%;display:block"><g transform="translate(${T},0) rotate(90)">${inner}</g></svg>`;
  }
  // the inner markup for a decor item (the caller positions the box)
  function decorInner(it, opts = {}) {
    if (it.t === 'zone') {
      const a = it.opacity ?? 0.22, col = it.color || '#5aa9ff';
      return { style: `background:${hexA(col, a)};${it.border !== false ? `border:2px ${it.dash ? 'dashed' : 'solid'} ${hexA(col, Math.min(1, a + 0.45))};` : ''}border-radius:${it.round ?? 10}px;`,
        html: it.text ? `<span class="zl" style="color:${it.labelColor || hexA(col, .95)}">${String(it.text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))}</span>` : '' };
    }
    if (it.t === 'frontdesk') return { style: '', html: `${frontDeskSvg(it, opts.edge)}${it.text ? `<span class="fdl">${String(it.text).replace(/[&<>"']/g, '')}</span>` : ''}` };
    if (it.t === 'barrier') return { style: '', html: barrierSvg(it) };
    return { style: '', html: '' };
  }
  // one zone per row around its seats and labels, coloured from a palette (18+ red, couch purple)
  const ZONE_COLORS = ['#3d8bfd', '#2ee59d', '#ffb547', '#20c997', '#e76f51', '#9b8cff', '#f06595', '#74c0fc'];
  function autoZones(grid, rows) {
    const keep = grid.items.filter((i) => !(i.t === 'zone' && i.auto));
    const zones = []; let ci = 0;
    for (const r of rows) {
      const mine = keep.filter((i) => (i.t === 'chair' || i.t === 'couch' || i.t === 'label') && (i.row === r.id || (i.pc != null && r.pcs && r.pcs.includes(+i.pc))));
      if (!mine.filter((i) => i.t !== 'label').length) continue;
      const x1 = Math.min(...mine.map((i) => i.x)), y1 = Math.min(...mine.map((i) => i.y)), x2 = Math.max(...mine.map((i) => i.x + i.w)), y2 = Math.max(...mine.map((i) => i.y + i.h));
      const color = /18/.test(r.tag || '') ? '#ff4655' : /couch|sofa/i.test(r.name) ? '#9b8cff' : ZONE_COLORS[ci++ % ZONE_COLORS.length];
      zones.push({ id: 'z' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: 'zone', auto: true, row: r.id, x: x1, y: y1, w: x2 - x1, h: y2 - y1, color, opacity: 0.18, text: '' });
    }
    return { ...grid, items: [...zones, ...keep] };
  }

  // ---- Seat map builder (starting layout from the rows) ----------------------
  const isCouchRow = (r) => /couch|sofa/i.test(r.name);
  const shortLabel = (r) => { const m = r.name.match(/(\d+)\s*$/); return m ? m[1] : isCouchRow(r) ? 'C' : r.name.slice(0, 2).toUpperCase(); };
  let _n = 0; const nid = () => 'i' + Date.now().toString(36) + (_n++).toString(36);
  // rows: computed rows (with .pcs). Numbered rows top to bottom, couch row at the back, like a seating plan.
  function buildSeatMap(rows) {
    const order = [...rows.filter((r) => !isCouchRow(r)), ...rows.filter(isCouchRow)];
    const nums = (r) => r.pcs || Array.from({ length: isCouchRow(r) ? 4 : 10 }, () => null);
    const width = (r) => (isCouchRow(r) ? nums(r).length * 4 - 1 : nums(r).length);
    const inner = Math.max(8, ...order.map(width)), cols = inner + 6, items = [];
    items.push({ id: nid(), t: 'screen', x: 3, y: 0, w: cols - 6, h: 2, text: '' });
    let y = 3;
    order.forEach((r, i) => {
      if (isCouchRow(r) && i > 0) y += 1;
      const w = width(r), x0 = Math.floor((cols - w) / 2);
      items.push({ id: nid(), t: 'label', x: x0 - 2, y, w: 1, h: 1, text: shortLabel(r), sub: r.tag || '', row: r.id });
      items.push({ id: nid(), t: 'label', x: x0 + w + 1, y, w: 1, h: 1, text: shortLabel(r), sub: r.tag || '', row: r.id });
      nums(r).forEach((pc, k) => items.push(isCouchRow(r)
        ? { id: nid(), t: 'couch', x: x0 + k * 4, y, w: 3, h: 1, rot: 0, pc, row: r.id, name: `Couch ${k + 1}` }
        : { id: nid(), t: 'chair', x: x0 + k, y, w: 1, h: 1, rot: 0, pc, row: r.id }));
      y += 2;
    });
    items.push({ id: nid(), t: 'legend', x: 1, y, w: 10, h: 1 });
    return { cols, rows: y + 1, items };
  }

  // ---- Bookings & timers ---------------------------------------------------
  const seatKey = (item) => (item.pc != null && item.pc !== '' ? 'pc:' + item.pc : 'item:' + item.id);
  function fmtLeft(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
  }

  // ---- Gizmo sell command helper: turn a discovered endpoint into a path + body template ----
  function sellTemplate(ep) {
    const unknown = [];
    const mapName = (n, inPath) => {
      const k = String(n).toLowerCase().replace(/[^a-z]/g, '');
      if (/^(hostid|host)$/.test(k) || (k === 'id' && /host/i.test(ep.path))) return '{hostId}';
      if (/^(hostnumber|number|hostno)$/.test(k)) return '{pc}';
      if (/^(minutes|mins|timeminutes|durationminutes)$/.test(k)) return '{minutes}';
      if (/^(seconds|secs|time|timeseconds|duration|durationseconds|usagetime)$/.test(k)) return '{seconds}';
      if (/^(username|user|login|name)$/.test(k)) return inPath ? '{username}' : '"{username}"';
      if (/^(productid|timeproductid|offerid|timeofferid)$/.test(k)) return '{productId}';
      if (/^(quantity|qty|count)$/.test(k)) return '1';
      unknown.push(n); return null;
    };
    const path = ep.path.replace(/\{([^}]+)\}/g, (m, n) => mapName(n, true) || m);
    const fields = ep.bodyFields || [];
    const parts = fields.map((f) => { const v = mapName(f, false); return v === null ? null : `"${f}": ${v}`; }).filter(Boolean);
    const body = ep.method === 'GET' || !fields.length ? '' : `{${parts.join(', ')}}`;
    return { method: ep.method || 'POST', path, body, unknown: [...new Set(unknown)] };
  }

  // short form for small seat badges: 1h59 / 12:05
  function fmtShort(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); if (s >= 3600) { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h}h${String(m).padStart(2, '0')}`; } return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

  // ---- Games textarea <-> layout (accepts the sheet's own "Dusk (69-72 only)" style) ---
  function parseGameLines(text) {
    return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^(.*?)\s*[\(\[]\s*([\d\s,\-]+?)\s*(?:only)?\s*[\)\]]\s*$/i);
      return m ? { name: m[1].trim(), pcs: m[2].replace(/\s+/g, '') } : { name: l, pcs: '' };
    });
  }
  const gameLines = (games) => games.map((g) => (g.pcs ? `${g.name} (${g.pcs} only)` : g.name)).join('\n');

  // ---- App controller shared by both UIs ----------------------------------
  function createApp(render) {
    const app = {
      layout: normaliseLayout(DEFAULT_LAYOUT),
      state: { rowsOff: {}, gamesOff: {}, bookings: {}, reservations: [] },
      gizmo: { enabled: false },
      log: [],
      display: null,
      async init() {
        const saved = await Store.load();
        this.apply(saved);
        this.prevRemoved = new Set(this.view().result.removed.map((g) => g.key));
        render(this);
        this.gizmo = await Store.gizmo();
        this.after(false);
        if (Store.served && typeof EventSource !== 'undefined') {
          const es = new EventSource('/api/events');
          es.addEventListener('state', () => this.sync());
          es.addEventListener('gizmo', (e) => { try { this.gizmo = JSON.parse(e.data); this.after(false); } catch (x) {} });
          es.onopen = () => this.sync();
          this.live = es;
        }
        setInterval(() => this.poll(), 30000); // safety net
      },
      apply(saved) {
        if (saved.layout && saved.layout.rows) this.layout = normaliseLayout(saved.layout);
        if (saved.state) this.state = { rowsOff: saved.state.rowsOff || {}, gamesOff: saved.state.gamesOff || {}, bookings: saved.state.bookings || {}, reservations: saved.state.reservations || [] };
        if (saved.display) this.display = saved.display;
        this.bgRev = saved.bgRev || 0; this.logoRev = saved.logoRev || 0;
      },
      snapshot() { return { layout: this.layout, state: this.state, display: this.display, bgRev: this.bgRev, logoRev: this.logoRev }; },
      async sync() { // pick up changes made on another screen
        // just saved here: the server may not have our change yet, so look again shortly instead of rolling back
        if (Date.now() - (this.savedAt || 0) < 1500) { clearTimeout(this.syncT); this.syncT = setTimeout(() => this.sync(), 1600); return; }
        const saved = await Store.load();
        const mine = JSON.stringify(this.snapshot());
        const theirs = JSON.stringify({ layout: saved.layout ? normaliseLayout(saved.layout) : this.layout, state: saved.state || this.state, display: saved.display || this.display, bgRev: saved.bgRev || 0, logoRev: saved.logoRev || 0 });
        if (mine !== theirs) { this.apply(saved); this.after(false); }
      },
      async poll(force) {
        this.gizmo = await Store.gizmo(force);
        this.after(false);
      },
      saveDisplay(d) { this.display = d; this.after(); },
      bumpBg() { this.bgRev = Date.now(); this.after(); },
      view() {
        const st = { ...this.state, hosts: this.gizmo && this.gizmo.ok ? this.gizmo.hosts : null };
        const result = compute(this.layout, st);
        const issues = [...validate(this.layout), ...validateMap(this.display, this.layout), ...runtimeIssues(result)];
        if (this.gizmo.enabled && !this.gizmo.ok && this.gizmo.error) issues.unshift({ level: 'error', code: 'gizmo', msg: `Gizmo: ${this.gizmo.error} Row switches still work manually.` });
        return { result, issues, gizmo: this.gizmo, layout: this.layout, state: this.state, log: this.log };
      },
      after(save = true) {
        const v = this.view();
        const now = new Set(v.result.removed.map((g) => g.key));
        const t = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        for (const g of v.result.removed) if (!this.prevRemoved || !this.prevRemoved.has(g.key)) this.log.unshift(`${t}  ${g.name} removed (${g.reason})`);
        if (this.prevRemoved) for (const k of this.prevRemoved) if (!now.has(k)) { const g = v.result.games.find((x) => x.key === k); if (g) this.log.unshift(`${t}  ${g.name} back (${g.liveRows.join(', ')})`); }
        this.log = this.log.slice(0, 40);
        this.prevRemoved = now;
        if (save) { const now = Date.now(); for (const k in this.state.bookings) if (this.state.bookings[k].endsAt < now - 60000) delete this.state.bookings[k];
          this.savedAt = Date.now(); Store.save(this.snapshot()); }
        render(this);
      },
      // Every bookable seat: PCs from the rows' numbers, plus seats on the map without a PC number (couches etc.)
      bookables() {
        const res = this.view().result, out = [], seen = new Set();
        const grid = this.display && this.display.grid && this.display.grid.items;
        const seatOf = {};
        if (grid) for (const it of grid) if ((it.t === 'chair' || it.t === 'couch') && it.pc != null && it.pc !== '') seatOf[it.pc] = it;
        for (const r of res.rows) for (const pc of r.pcs || []) {
          const k = 'pc:' + pc; if (seen.has(k)) continue; seen.add(k);
          const it = seatOf[pc];
          out.push({ key: k, pc, label: it && it.name ? it.name : `PC ${pc}`, kind: it ? it.t : isCouchRow(r) ? 'couch' : 'chair', row: r, gizmo: true });
        }
        if (grid) {
          let n = 0;
          for (const it of grid) {
            if (!(it.t === 'chair' || it.t === 'couch')) continue;
            const k = seatKey(it); if (seen.has(k)) continue; seen.add(k); n++;
            const r = it.row ? res.rows.find((x) => x.id === it.row) : rowOfPc(this.layout, it.pc) ? res.rows.find((x) => x.id === rowOfPc(this.layout, it.pc)) : null;
            out.push({ key: k, pc: it.pc ?? null, label: it.name || (it.pc != null && it.pc !== '' ? `PC ${it.pc}` : `${it.t === 'couch' ? 'Couch' : 'Seat'} ${n}`), kind: it.t, row: r, gizmo: it.pc != null && it.pc !== '' });
          }
        }
        return out;
      },
      booking(key) { const b = this.state.bookings[key]; return b && b.endsAt > Date.now() ? b : null; },
      gizmoHost(pc) { return pc != null && this.gizmo && this.gizmo.ok && this.gizmo.hosts ? this.gizmo.hosts[pc] : null; },
      // timer to show for a seat: an app booking wins, otherwise Gizmo's own session time
      timerFor(key) {
        const b = this.booking(key); if (b) return { endsAt: b.endsAt, name: b.name || '', src: 'app' };
        const m = /^pc:(\d+)$/.exec(key), h = m && this.gizmoHost(+m[1]);
        if (h && h.endsAt && h.endsAt > Date.now()) return { endsAt: h.endsAt, name: h.user || '', src: 'gizmo' };
        return null;
      },
      book(key, minutes, info = {}) {
        const now = Date.now();
        this.state.bookings[key] = { startedAt: now, endsAt: now + minutes * 60000, minutes, name: info.name || '', note: info.note || '', sold: !!info.sold };
        this.after();
      },
      extend(key, minutes) { const b = this.booking(key); if (!b) return this.book(key, minutes); b.endsAt += minutes * 60000; b.minutes += minutes; this.after(); },
      endBooking(key) { delete this.state.bookings[key]; this.after(); },
      // ---- Reservations (operator side only; never shown on the public screen)
      // A reservation just holds seats for a name (and the game they'll play) until check-in.
      reservations() { return (this.state.reservations || []).slice().sort((a, b) => (a.created || 0) - (b.created || 0)); },
      reservationsFor(key) { return this.reservations().filter((r) => r.keys.includes(key)); },
      nextReservation(key) { return this.reservationsFor(key)[0] || null; },
      reserve(keys, info) {
        const r = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), keys: [...keys], name: info.name || '', game: info.game || '', created: Date.now() };
        (this.state.reservations = this.state.reservations || []).push(r); this.after(); return r;
      },
      updateReservation(id, patch) { const r = (this.state.reservations || []).find((x) => x.id === id); if (r) { Object.assign(r, patch); this.after(); } },
      cancelReservation(id) { this.state.reservations = (this.state.reservations || []).filter((x) => x.id !== id); this.after(); },
      // check-in books the seats for `minutes` (chosen at check-in) and clears the reservation
      checkIn(id, minutes, extra = {}) {
        const r = (this.state.reservations || []).find((x) => x.id === id); if (!r) return;
        const m = minutes || 60, now = Date.now();
        for (const k of r.keys) if (!extra.skip || !extra.skip.includes(k)) this.state.bookings[k] = { startedAt: now, endsAt: now + m * 60000, minutes: m, name: extra.name ?? r.name, note: r.game ? `Playing ${r.game}` : '', game: r.game || '', sold: !!(extra.sold && extra.sold[k]), fromReservation: true };
        this.state.reservations = this.state.reservations.filter((x) => x.id !== id); this.after();
      },
      // reservations holding this seat (booking it would take it from them)
      clashes(key) { return this.reservationsFor(key); },
      toggleRow(id, off) { const v = off ?? !this.state.rowsOff[id]; if (v) this.state.rowsOff[id] = true; else delete this.state.rowsOff[id]; this.after(); },
      toggleGame(k, off) { const v = off ?? !this.state.gamesOff[k]; if (v) this.state.gamesOff[k] = true; else delete this.state.gamesOff[k]; this.after(); },
      setAll(on) { this.state.gamesOff = {}; if (!on) for (const g of this.view().result.games) this.state.gamesOff[g.key] = true; this.after(); },
      allRowsOn() { this.state.rowsOff = {}; this.after(); },
      // Returns issues; only saves when there are no errors (or force)
      saveLayout(layout, force) {
        const L = normaliseLayout(layout);
        const issues = validate(L);
        if (issues.some((i) => i.level === 'error') && !force) return { saved: false, issues };
        this.layout = L;
        const keys = new Set(compute(L, this.state).games.map((g) => g.key));
        for (const k in this.state.gamesOff) if (!keys.has(k)) delete this.state.gamesOff[k];
        for (const id in this.state.rowsOff) if (!L.rows.find((r) => r.id === id)) delete this.state.rowsOff[id];
        this.after();
        return { saved: true, issues };
      },
      resetLayout() { this.layout = normaliseLayout(DEFAULT_LAYOUT); this.after(); },
      availableText() {
        const v = this.view();
        return v.result.available.map((g) => g.name + (g.tags.length ? ` (${g.tags.join(', ')})` : '')).join('\n');
      },
    };
    return app;
  }
  root.GP = { createApp, isDecor, decorInner, autoZones, hexA, fmtShort, sellTemplate, buildSeatMap, seatKey, fmtLeft, validateMap, rowOfPc, compactList, parseGameLines, gameLines, DEFAULT_LAYOUT, parseRange, normaliseLayout, validate, compute, runtimeIssues, key, Store };
  if (typeof module !== 'undefined') module.exports = root.GP;
})(typeof window !== 'undefined' ? window : globalThis);
