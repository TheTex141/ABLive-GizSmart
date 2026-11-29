// GizSmart page reader. Injected into the Gizmo admin web page by the app (main process).
// It never changes anything on the page by itself: it reads the PC boxes, and when asked it
// records the operator's clicks, finds buttons for the replay, or fills in the login form.
(() => {
  const V = 3;
  if (window.__gz && window.__gz.v === V) return;
  const gz = { v: V };
  window.__gz = gz;

  const NUM_RE = /^\s*(?:pc|host|seat|#)?\s*[-#:]?\s*0*(\d{1,3})\s*$/i;
  const TIMER_HMS = /(\d{1,2}):(\d{2}):(\d{2})/;
  const TIMER_HM = /(?:^|[^\d:])(\d{1,3}):(\d{2})(?![\d:])/;
  const TIMER_WORDS = /(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?(?:\s*(\d+)\s*s(?:ec(?:ond)?s?)?)?/i;
  const STATE_WORDS = /^(active|selected|hover|focus|focused|checked|busy|free|online|offline|in-?use|used|available|locked|disabled|error|warning|success|danger|ok|on|off|green|red|grey|gray|orange|yellow|blue|state-?\w*|is-?\w*|has-?\w*|status-?\w*|ng-\w+|cdk-\w+|mat-\w*focus\w*|ripple\w*)$/i;

  const vis = (el) => {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity !== 0;
  };
  const ownText = (el) => { let t = ''; for (const n of el.childNodes) if (n.nodeType === 3) t += n.nodeValue; return t.trim(); };
  const depth = (el) => { let d = 0; while (el && el.parentElement) { d++; el = el.parentElement; } return d; };
  const stableClasses = (el) => [...(el.classList || [])].filter((c) => !STATE_WORDS.test(c) && !/\d{3,}|^_|^css-|^sc-|^jss\d|^makeStyles/.test(c)).sort();
  const groupKey = (el) => `${el.tagName}|${depth(el)}|${stableClasses(el).slice(0, 2).join('.')}`;

  // ---------- colours ----------
  function colourName(c) {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c || ''); if (!m) return '';
    const [r, g, b] = [+m[1], +m[2], +m[3]], a = m[4] == null ? 1 : +m[4]; if (a < 0.15) return '';
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
    if (s < 0.22 || mx - mn < 28) return l > 0.85 ? 'white' : l < 0.14 ? 'black' : 'grey';
    let h; if (mx === r) h = ((g - b) / (mx - mn)) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4; h = (h * 60 + 360) % 360;
    return h < 18 || h >= 335 ? 'red' : h < 45 ? 'orange' : h < 70 ? 'yellow' : h < 165 ? 'green' : h < 200 ? 'cyan' : h < 260 ? 'blue' : 'purple';
  }

  // ---------- PC boxes ----------
  function numberEls(known) {
    const out = [];
    const all = document.body ? document.body.getElementsByTagName('*') : [];
    for (const el of all) {
      if (el.children.length > 2 || /^(SCRIPT|STYLE|OPTION|TITLE|INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) continue;
      const t = el.children.length ? ownText(el) : (el.textContent || '').trim();
      const m = NUM_RE.exec(t); if (!m) continue;
      const n = +m[1]; if (!n || (known && known.size && !known.has(n))) continue;
      if (!vis(el)) continue;
      out.push({ el, n });
    }
    return out;
  }
  // the PC box is the biggest element around the number that holds no other PC number
  function tileOf(numEl, numSet) {
    let t = numEl;
    for (let i = 0; i < 8; i++) {
      const p = t.parentElement; if (!p || p === document.body) break;
      let others = 0; for (const x of numSet) if (x !== numEl && p.contains(x)) { others++; break; }
      if (others) break;
      const r = p.getBoundingClientRect(); if (r.width > innerWidth * 0.5 || r.height > innerHeight * 0.5) break;
      t = p;
    }
    return t;
  }
  function findTiles(cfg) {
    const known = cfg.known && cfg.known.length ? new Set(cfg.known) : null;
    let nums = numberEls(known);
    if (!nums.length && known) nums = numberEls(null);
    const set = new Set(nums.map((x) => x.el));
    const tiles = nums.map(({ el, n }) => { const t = tileOf(el, set); return { el: t, numEl: el, n, key: groupKey(t) }; });
    // keep the biggest family of look-alike boxes (or the one the operator pointed at)
    const fam = {}; for (const t of tiles) (fam[t.key] = fam[t.key] || []).push(t);
    let keep = cfg.group && fam[cfg.group] ? cfg.group : Object.keys(fam).sort((a, b) => fam[b].length - fam[a].length)[0];
    if (!keep) return [];
    // nested layouts: a learned family that matches nothing falls back to the biggest family
    const list = fam[keep];
    const seen = new Set(), out = [];
    for (const t of list) if (!seen.has(t.n)) { seen.add(t.n); out.push(t); }
    return out;
  }

  function features(tile, numEl) {
    const f = new Set(), els = [tile, ...tile.querySelectorAll('*')].slice(0, 40);
    for (const e of els) {
      for (const c of e.classList || []) if (!/\d{4,}|^css-|^sc-|^jss\d/.test(c)) f.add('c:' + c);
      const cs = getComputedStyle(e);
      for (const [k, v] of [['bd', cs.borderTopColor], ['bd', cs.borderBottomColor], ['bd', cs.borderLeftColor], ['bg', cs.backgroundColor], ['fg', cs.color], ['sh', (/rgba?\([^)]*\)/.exec(cs.boxShadow) || [''])[0]]]) {
        if (k === 'bd' && cs.borderTopStyle === 'none' && cs.borderBottomStyle === 'none' && cs.borderLeftStyle === 'none') continue;
        const n = colourName(v); if (n) f.add(k + ':' + n);
      }
      if (e.tagName === 'svg' || e.tagName === 'IMG' || e.tagName === 'I') f.add('icon:' + (e.getAttribute('data-icon') || e.getAttribute('alt') || [...(e.classList || [])].join('.') || e.tagName).slice(0, 40));
      const t = e.getAttribute && (e.getAttribute('title') || e.getAttribute('aria-label')); if (t) f.add('t:' + t.toLowerCase().slice(0, 40));
    }
    if (tile.style && +getComputedStyle(tile).opacity < 0.75) f.add('faded');
    return f;
  }

  const lastTimer = {};
  function readTimer(text, n, cfg) {
    let secs = null, ticking = false;
    let m = TIMER_HMS.exec(text);
    if (m) secs = +m[1] * 3600 + +m[2] * 60 + +m[3], ticking = true;
    else if ((m = TIMER_HM.exec(text))) {
      const a = +m[1], b = +m[2], prev = lastTimer[n];
      const fmt = cfg.timerFormat || 'auto';
      let mmss = fmt === 'mmss' ? true : fmt === 'hmm' ? false : null;
      if (mmss === null) mmss = !!(prev && prev.secTick) || a > 23;
      if (prev && prev.raw !== m[0] && Date.now() - prev.changedAt < 20000) (lastTimer[n] = lastTimer[n] || {}).secTick = true;
      secs = mmss ? a * 60 + b : a * 3600 + b * 60;
    } else {
      const w = text.match(/\d+\s*(?:h|hr|hrs|hours?|m|min|mins|minutes?)\b(?:\s*\d+\s*(?:m|min|mins|minutes?|s|sec|secs)\b)?/i);
      if (w && (m = TIMER_WORDS.exec(w[0])) && (m[1] || m[2])) secs = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
    }
    const raw = m ? m[0] : '';
    const prev = lastTimer[n];
    if (!prev || prev.raw !== raw) lastTimer[n] = { raw, changedAt: Date.now(), secTick: prev ? prev.secTick || (prev.raw && raw && Date.now() - prev.changedAt < 20000) : false };
    return { secs, raw, ticking };
  }

  function classify(feat, hasTimer, cfg) {
    const ex = cfg.examples || {};
    const states = ['free', 'busy', 'off'].filter((s) => ex[s] && ex[s].length);
    if (states.length) {
      // each taught state: the marks only its examples have (class names, colours, timer).
      // A box counts as that state when it has most of those marks.
      let best = null, bestScore = 0;
      for (const s of states) {
        const others = new Set(states.filter((o) => o !== s).flatMap((o) => ex[o].flat()));
        let sc = 0;
        for (const e of ex[s]) {
          const uniq = e.filter((t) => !others.has(t)); if (!uniq.length) continue;
          const hit = uniq.filter((t) => feat.has(t)).length / uniq.length;
          const extra = [...feat].filter((t) => others.has(t) && !e.includes(t)).length;
          sc = Math.max(sc, hit - extra * 0.15);
        }
        if (sc > bestScore) { bestScore = sc; best = s; }
      }
      if (best && bestScore >= 0.6) {
        if (best === 'free' && hasTimer && !ex.free.some((e) => e.includes('timer'))) return 'busy';
        return best;
      }
    }
    // not taught (or no clear match): go by colour, a running timer means busy
    if (hasTimer) return 'busy';
    const has = (c) => [...feat].some((t) => /^(bd|bg|sh):/.test(t) && t.endsWith(':' + c));
    const fg = (c) => feat.has('fg:' + c);
    if (has('red') || has('orange') || has('purple')) return 'busy';
    if (has('green') || has('cyan')) return 'free';
    if (feat.has('faded') || has('grey') && !fg('white')) return 'off';
    if (fg('green')) return 'free';
    if (fg('red') || fg('orange')) return 'busy';
    return 'off';
  }

  gz.read = (cfg = {}) => {
    const login = gz.loginForm();
    if (login) return { login: true, tiles: [], url: location.href, title: document.title };
    const tiles = findTiles(cfg);
    const out = tiles.map((t) => {
      const text = (t.el.innerText || '').replace(/\s+/g, ' ').trim();
      const feat = features(t.el, t.numEl);
      const tm = readTimer(text.replace(new RegExp('^\\D*' + t.n + '\\b'), ' '), t.n, cfg);
      const hasTimer = tm.secs != null && tm.secs > 0;
      if (hasTimer) feat.add('timer');
      const state = classify(feat, hasTimer, cfg);
      const user = text.split(/\s+/).filter((w) => w !== String(t.n) && !/^[-–—·|]+$/.test(w) && !(tm.raw && tm.raw.includes(w)) && !/^\d+$/.test(w)).join(' ').replace(/\b\d+\s*(h|m|min|mins|s)\b/gi, '').trim().slice(0, 40);
      return { n: t.n, state, left: state === 'busy' && cfg.timerMode !== 'used' && hasTimer ? tm.secs : null, timer: tm.raw, user: state === 'busy' ? user : '', text: text.slice(0, 80) };
    });
    return { login: false, tiles: out, url: location.href, title: document.title, families: null };
  };

  // where the operator clicked: which PC box, and what it looks like (for teaching)
  function tileAtPoint(el, cfg) {
    const nums = numberEls(null), set = new Set(nums.map((x) => x.el));
    // the number element inside, or the closest number element containing/near the click
    for (const { el: ne, n } of nums) { const t = tileOf(ne, set); if (t.contains(el) || el.contains(ne)) return { el: t, numEl: ne, n, key: groupKey(t) }; }
    return null;
  }

  // ---------- pointing at a PC box (teach) ----------
  let pickState = null, hl = null;
  function highlight(el) {
    if (!hl) { hl = document.createElement('div'); hl.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:3px solid #ff4655;background:rgba(255,70,85,.12);border-radius:6px;transition:all .08s'; document.documentElement.appendChild(hl); }
    if (!el) { hl.style.display = 'none'; return; }
    const r = el.getBoundingClientRect(); Object.assign(hl.style, { display: 'block', left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px' });
  }
  function banner(text) {
    let b = document.getElementById('__gzBanner');
    if (!text) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = '__gzBanner'; b.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:10px;transform:translateX(-50%);background:#ff4655;color:#fff;font:600 15px/1.3 Segoe UI,sans-serif;padding:10px 18px;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.4);pointer-events:none;max-width:90vw;text-align:center'; document.documentElement.appendChild(b); }
    b.textContent = text;
  }
  gz.banner = banner;
  const onMove = (e) => { if (!pickState) return; const t = tileAtPoint(e.target); highlight(t && t.el); };
  const onPick = (e) => {
    if (!pickState) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (e.type !== 'click') return;
    const t = tileAtPoint(e.target);
    if (!t) { banner('That is not a PC box. Click on a box with a PC number in it.'); return; }
    const text = (t.el.innerText || '').replace(/\s+/g, ' ').trim();
    const tm = readTimer(text, t.n, {});
    const feat = features(t.el, t.numEl); if (tm.secs) feat.add('timer');
    pickState.result = { n: t.n, group: t.key, features: [...feat], text: text.slice(0, 80) };
    gz.stopPick();
  };
  gz.startPick = (message) => {
    pickState = { result: null };
    banner(message || 'Click a PC box');
    for (const ev of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'contextmenu']) addEventListener(ev, onPick, true);
    addEventListener('mousemove', onMove, true);
  };
  gz.stopPick = () => {
    const r = pickState && pickState.result;
    for (const ev of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'contextmenu']) removeEventListener(ev, onPick, true);
    removeEventListener('mousemove', onMove, true);
    highlight(null); banner('');
    if (pickState) pickState.done = true;
    return r;
  };
  gz.pickResult = () => (pickState && pickState.done ? { done: true, result: pickState.result } : { done: false });

  // ---------- describing / finding buttons ----------
  const ACT = 'button,a,[role=button],[role=menuitem],[role=option],[role=tab],[role=checkbox],[role=radio],li,label,input,select,textarea,[onclick],[tabindex],td,th,mat-option,.btn,.button';
  function cssPath(el) {
    const parts = [];
    while (el && el.nodeType === 1 && el !== document.body && parts.length < 7) {
      let p = el.tagName.toLowerCase();
      if (el.id && !/\d{3,}/.test(el.id)) { parts.unshift('#' + CSS.escape(el.id)); break; }
      const sc = stableClasses(el).slice(0, 2); if (sc.length) p += '.' + sc.map((c) => CSS.escape(c)).join('.');
      const sib = el.parentElement ? [...el.parentElement.children].filter((x) => x.tagName === el.tagName) : [];
      if (sib.length > 1) p += `:nth-of-type(${[...el.parentElement.children].filter((x) => x.tagName === el.tagName).indexOf(el) + 1})`;
      parts.unshift(p); el = el.parentElement;
    }
    return parts.join(' > ');
  }
  const short = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  function describe(el) {
    const a = el.closest(ACT) || el;
    return { tag: a.tagName.toLowerCase(), text: /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) ? '' : short(a.innerText),
      aria: short(a.getAttribute('aria-label')), title: short(a.getAttribute('title')), placeholder: short(a.getAttribute('placeholder')), name: a.getAttribute('name') || '',
      type: a.getAttribute('type') || '', role: a.getAttribute('role') || '', cls: stableClasses(a).slice(0, 4), path: cssPath(a),
      label: short(a.labels && a.labels[0] ? a.labels[0].innerText : '') };
  }
  function scoreEl(el, d) {
    let s = 0;
    const text = short(el.innerText);
    if (d.text) { if (text.toLowerCase() === d.text.toLowerCase()) s += 6; else if (text && text.toLowerCase().includes(d.text.toLowerCase()) && text.length < d.text.length * 2 + 6) s += 3; else if (text) s -= 3; }
    for (const k of ['aria', 'title', 'placeholder']) if (d[k] && short(el.getAttribute(k === 'aria' ? 'aria-label' : k)) === d[k]) s += 4;
    if (d.name && el.getAttribute('name') === d.name) s += 4;
    if (d.type && el.getAttribute('type') === d.type) s += 1;
    if (d.role && el.getAttribute('role') === d.role) s += 1;
    if (d.label && el.labels && el.labels[0] && short(el.labels[0].innerText) === d.label) s += 4;
    const cl = new Set(stableClasses(el)); for (const c of d.cls || []) if (cl.has(c)) s += 0.5;
    try { if (d.path && document.querySelector(d.path) === el) s += 3; } catch (e) {}
    // things in a dialog or pop-up menu that is on top right now win
    const z = topLayerBonus(el); s += z;
    return s;
  }
  function topLayerBonus(el) {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.position === 'fixed' || cs.position === 'absolute' && +cs.zIndex > 0 || e.getAttribute('role') === 'dialog' || e.getAttribute('role') === 'menu' || /modal|dialog|popup|popover|menu|overlay/i.test(e.className && e.className.baseVal == null ? e.className : '')) return 1.5;
    }
    return 0;
  }
  function centre(el) {
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(r.height / 2, 18)), w: Math.round(r.width), h: Math.round(r.height) };
  }
  gz.locate = (d, cfg = {}) => {
    if (d.pc != null) {
      const t = findTiles(cfg).find((x) => x.n === +d.pc); if (!t) return null;
      return { ...centre(t.numEl.getBoundingClientRect().width ? t.numEl : t.el), pc: d.pc };
    }
    const sel = d.tag === 'input' || d.tag === 'textarea' || d.tag === 'select' ? d.tag : ACT + (d.tag ? ',' + d.tag : '');
    let best = null, bs = -1e9;
    for (const el of document.querySelectorAll(sel)) {
      if (!vis(el) || (el.disabled && d.tag !== 'input')) continue;
      if (d.tag && el.tagName.toLowerCase() !== d.tag && !(d.text && short(el.innerText).toLowerCase() === d.text.toLowerCase())) continue;
      const s = scoreEl(el, d); if (s > bs) { bs = s; best = el; }
    }
    const need = d.text || d.aria || d.title || d.placeholder || d.name || d.label ? 3 : 2;
    if (!best || bs < need) return null;
    return { ...centre(best), score: bs, disabled: !!best.disabled };
  };
  gz.ctxAt = (x, y) => {
    const el = document.elementFromPoint(x, y); if (!el) return false;
    const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2, buttons: 2, view: window };
    el.dispatchEvent(new MouseEvent('mousedown', o)); el.dispatchEvent(new MouseEvent('mouseup', o)); el.dispatchEvent(new MouseEvent('contextmenu', o));
    return true;
  };
  gz.focusValue = () => { const a = document.activeElement; return a && 'value' in a ? String(a.value) : null; };
  gz.setValue = (d, value) => {
    const r = gz.locate(d); if (!r) return false;
    const el = document.elementFromPoint(r.x, r.y); const inp = el && (el.matches('input,textarea,select') ? el : el.querySelector('input,textarea,select')); if (!inp) return false;
    const proto = inp.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : inp.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(inp, value);
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };

  // ---------- recording the operator's selling steps ----------
  let rec = null;
  const pcOf = (el) => { const t = tileAtPoint(el); return t ? t.n : null; };
  const recClick = (e) => {
    if (!rec || e.target.closest('#__gzBanner')) return;
    if (e.type === 'click' && e.button !== 0) return;
    const pc = pcOf(e.target), d = describe(e.target);
    const step = { act: e.type === 'contextmenu' ? 'right' : 'click', ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, target: d, pc };
    rec.steps.push(step);
  };
  const recInput = (e) => {
    if (!rec) return;
    const el = e.target; if (!el.matches('input,textarea,select')) return;
    if (el.type === 'password') return;
    const d = describe(el), last = rec.steps[rec.steps.length - 1];
    const value = el.type === 'checkbox' || el.type === 'radio' ? null : String(el.value);
    if (value == null) return;
    if (last && last.act === 'type' && last.target.path === d.path) last.value = value;
    else rec.steps.push({ act: 'type', target: d, value });
  };
  const recKey = (e) => {
    if (!rec || !['Enter', 'Tab', 'Escape'].includes(e.key)) return;
    rec.steps.push({ act: 'key', key: e.key, target: describe(e.target) });
  };
  gz.startRec = () => {
    rec = { steps: [], at: Date.now() };
    addEventListener('click', recClick, true); addEventListener('contextmenu', recClick, true);
    addEventListener('input', recInput, true); addEventListener('change', recInput, true); addEventListener('keydown', recKey, true);
    banner('Recording: sell time the normal way (pick the PC, right-click, Sell, type the time, payment...). Then press Stop in GizSmart.');
    setTimeout(() => banner(rec ? 'Recording...' : ''), 6000);
  };
  gz.stopRec = () => {
    removeEventListener('click', recClick, true); removeEventListener('contextmenu', recClick, true);
    removeEventListener('input', recInput, true); removeEventListener('change', recInput, true); removeEventListener('keydown', recKey, true);
    banner('');
    const steps = rec ? rec.steps : []; rec = null;
    // a click on a box straight after typing into it is just focus: drop clicks immediately followed by typing in the same box
    return steps.filter((s, i) => !(s.act === 'click' && steps[i + 1] && steps[i + 1].act === 'type' && steps[i + 1].target.path === s.target.path));
  };
  gz.recording = () => (rec ? rec.steps.length : -1);

  // ---------- login ----------
  gz.loginForm = () => {
    const pw = [...document.querySelectorAll('input[type=password]')].find(vis);
    return !!pw;
  };
  gz.fillLogin = (user, pass) => {
    const pw = [...document.querySelectorAll('input[type=password]')].find(vis); if (!pw) return { ok: false, why: 'no form' };
    const form = pw.form || pw.closest('form') || document;
    const inputs = [...form.querySelectorAll('input')].filter((i) => vis(i) && !['hidden', 'password', 'checkbox', 'radio', 'submit', 'button'].includes(i.type));
    const u = inputs.filter((i) => i.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING).pop() || inputs[0];
    const set = (el, v) => { el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur && el.blur(); };
    if (u && user) set(u, user);
    set(pw, pass || '');
    const btn = [...form.querySelectorAll('button,input[type=submit],[role=button]')].filter(vis)
      .sort((a, b) => (/log\s*in|sign\s*in|login|enter|submit|continue|ok/i.test((b.innerText || b.value || '')) ? 1 : 0) - (/log\s*in|sign\s*in|login|enter|submit|continue|ok/i.test((a.innerText || a.value || '')) ? 1 : 0))[0];
    setTimeout(() => { if (btn) btn.click(); else if (pw.form) (pw.form.requestSubmit ? pw.form.requestSubmit() : pw.form.submit()); else pw.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, 150);
    return { ok: true, user: !!u };
  };

  // ---------- support snapshot ----------
  gz.snapshot = (cfg = {}) => {
    const clone = document.documentElement.cloneNode(true);
    clone.querySelectorAll('script,noscript,iframe,#__gzBanner').forEach((e) => e.remove());
    clone.querySelectorAll('input[type=password]').forEach((e) => e.setAttribute('value', ''));
    let html = clone.outerHTML; if (html.length > 3e6) html = html.slice(0, 3e6) + '<!-- cut -->';
    let read = null; try { read = gz.read(cfg); } catch (e) { read = { error: String(e) }; }
    const fams = {}; try { const nums = numberEls(null), set = new Set(nums.map((x) => x.el)); for (const { el, n } of nums) { const k = groupKey(tileOf(el, set)); (fams[k] = fams[k] || []).push(n); } } catch (e) {}
    return { url: location.href, title: document.title, size: [innerWidth, innerHeight], read, families: fams, html };
  };
})();
