// AB Live GizSmart — local server
// Serves both UIs, keeps one shared state for every screen, and talks to the Gizmo Web API
// (so your operator login stays on this PC and the browser never hits CORS).
// No npm install needed: plain Node 18+.

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PUB = path.join(__dirname, 'public');
let DATA = __dirname, SETTINGS_FILE, STATE_FILE;
function setDataDir(d) {
  DATA = d; fs.mkdirSync(d, { recursive: true });
  SETTINGS_FILE = path.join(d, 'settings.json'); STATE_FILE = path.join(d, 'state.json');
}

// ---- Live push (Server-Sent Events) so the Output screen updates instantly ----
const clients = new Set();
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) { try { c.write(msg); } catch {} }
}

const DEFAULT_SETTINGS = {
  gizmo: {
    enabled: false,
    baseUrl: 'http://127.0.0.1:8080', // Gizmo Server PC + Web API port (Server settings > General)
    username: 'admin',
    password: '',
    hostsPath: '/api/hosts',          // check the list on your Web API index page and change if needed
    pollSeconds: 20,
    // A PC counts as DOWN when any of these fields is truthy on the host record (case-insensitive):
    downFields: ['isOutOfOrder', 'outOfOrder', 'isDeleted', 'isDisabled'],
    // ...or when this field is explicitly false:
    onlineField: 'isConnected',
    treatLockedAsDown: false,
    // A PC shows as IN USE (orange seat) when any of these fields is truthy:
    inUseFields: ['isInUse', 'inUse', 'hasUser', 'userId', 'currentUserId', 'sessionId', 'isLoggedIn'],
    // Session countdowns: time left on the PC (a number) or the time the session ends (a date)
    timeLeftFields: ['timeLeft', 'remainingTime', 'timeRemaining', 'usageTimeLeft', 'sessionTimeLeft', 'userTimeLeft'],
    timeLeftUnit: 'seconds', // or 'minutes'
    endTimeFields: ['sessionEnd', 'endTime', 'expires', 'expiresAt', 'timeEnds'],
    userNameFields: ['userName', 'username', 'currentUserName', 'user'],
    // Selling time through Gizmo. Off until you fill in the command from your Web API page.
    // {pc} {hostId} {hostName} {minutes} {seconds} {username} {productId} are filled in for you.
    sell: { enabled: false, method: 'POST', path: '', body: '', productId: '' },
    docsUrl: '',          // Gizmo's command list page, e.g. http://gizmo.local/doc/
    tokenPath: '',        // only if Gizmo wants a login token (newer API versions); blank = send username/password each time
    cursorParam: 'Pagination.Cursor', // for paged lists on newer API versions
    statusPath: '',       // optional second list (e.g. active sessions) merged into each PC as status.*
    rules: null,
    // Gizmo admin web page reader (desktop app only): reads the PC boxes off the page and can replay the selling clicks
    web: { use: false, url: 'http://gizmo.local/', user: '', pass: '', autoLogin: true, zoom: 1, timerMode: 'left', timerFormat: 'auto',
           learn: null, flow: [], stopBeforeLast: true, sellOn: false, stepDelay: 0.5, endFlow: [], endOn: false, endStopBeforeLast: false },          // field matching set up on the Gizmo tab; null = the built-in guesses above
  },
};

let APP_VERSION = '';
try { APP_VERSION = require('./package.json').version || ''; } catch {}
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2));
const settings = () => {
  const s = readJSON(SETTINGS_FILE, {});
  const g = { ...DEFAULT_SETTINGS.gizmo, ...(s.gizmo || {}) };
  g.web = { ...DEFAULT_SETTINGS.gizmo.web, ...((s.gizmo && s.gizmo.web) || {}) };
  return { gizmo: g };
};

// ---- Fonts: bundled ones in public/fonts, plus any added from the app (saved in the data folder) ----
function fontInfo(buf) { // reads family / style / weight from a TTF or OTF name table
  try {
    const n = buf.readUInt16BE(4); let nameOff = -1, os2 = -1;
    for (let i = 0; i < n; i++) { const r = 12 + i * 16, tag = buf.toString('latin1', r, r + 4), off = buf.readUInt32BE(r + 8);
      if (tag === 'name') nameOff = off; if (tag === 'OS/2') os2 = off; }
    const names = {};
    if (nameOff >= 0) {
      const count = buf.readUInt16BE(nameOff + 2), store = nameOff + buf.readUInt16BE(nameOff + 4);
      for (let i = 0; i < count; i++) {
        const r = nameOff + 6 + i * 12, plat = buf.readUInt16BE(r), id = buf.readUInt16BE(r + 6), len = buf.readUInt16BE(r + 8), off = store + buf.readUInt16BE(r + 10);
        if (![1, 2, 4, 16, 17].includes(id)) continue;
        let str;
        if (plat === 3 || plat === 0) { const b = Buffer.from(buf.subarray(off, off + len)); b.swap16(); str = b.toString('utf16le'); }
        else if (plat === 1) str = buf.toString('latin1', off, off + len);
        if (str && (plat === 3 || !names[id])) names[id] = str;
      }
    }
    const weight = os2 >= 0 ? buf.readUInt16BE(os2 + 4) : 400, italic = os2 >= 0 ? !!(buf.readUInt16BE(os2 + 62) & 1) : /italic|oblique/i.test(names[2] || '');
    const family = names[16] || names[1], sub = names[17] || names[2] || 'Regular';
    return family ? { family, sub, weight, style: italic ? 'italic' : 'normal', label: names[4] || `${family} ${sub}` } : null;
  } catch { return null; }
}
const FONT_EXT = /\.(ttf|otf|woff2?)$/i;
const fontCache = {};
function listFonts() {
  const out = [];
  const scan = (dir, urlBase, user) => {
    let files = []; try { files = fs.readdirSync(dir).filter((f) => FONT_EXT.test(f)); } catch {}
    for (const f of files) {
      const full = path.join(dir, f), st = fs.statSync(full), k = full + st.mtimeMs;
      if (!(k in fontCache)) fontCache[k] = /\.woff2?$/i.test(f) ? { family: f.replace(FONT_EXT, '').replace(/[-_](Regular|Bold|Italic|Heavy|Light)+$/i, ''), sub: 'Regular', weight: 400, style: 'normal', label: f.replace(FONT_EXT, '') } : fontInfo(fs.readFileSync(full));
      if (fontCache[k]) out.push({ ...fontCache[k], url: urlBase + encodeURIComponent(f), file: f, user });
    }
  };
  scan(path.join(PUB, 'fonts'), '/fonts/', false);
  scan(path.join(DATA, 'fonts'), '/userfonts/', true);
  return out.sort((a, b) => a.family.localeCompare(b.family) || a.weight - b.weight || a.style.localeCompare(b.style));
}

const MIME = { '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function raw(req, limit = 25e6) {
  return new Promise((ok, no) => { const ch = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { no(new Error('Too large')); req.destroy(); } else ch.push(c); });
    req.on('end', () => ok(Buffer.concat(ch))); });
}
async function body(req) { try { return JSON.parse((await raw(req)).toString('utf8') || '{}'); } catch { return {}; } }

// ---- Gizmo ----------------------------------------------------------------
const pick = (o, names) => {
  const lower = Object.fromEntries(Object.keys(o).map((k) => [k.toLowerCase(), k]));
  for (const n of names) { const k = lower[n.toLowerCase()]; if (k !== undefined && o[k] !== undefined && o[k] !== null) return o[k]; }
  return undefined;
};

// ---- Auth: Basic by default; a Bearer token when a token path is set (or Basic is refused and one is known)
let tokenCache = { key: '', token: '', at: 0 };
const basicAuth = (g) => 'Basic ' + Buffer.from(`${g.username}:${g.password}`).toString('base64');
async function getToken(g, force) {
  const key = g.baseUrl + g.tokenPath + g.username;
  if (!force && tokenCache.key === key && tokenCache.token && Date.now() - tokenCache.at < 30 * 60000) return tokenCache.token;
  const base = g.baseUrl.replace(/\/+$/, ''), qs = `username=${encodeURIComponent(g.username)}&password=${encodeURIComponent(g.password)}`;
  const tries = [
    () => fetch(`${base}${g.tokenPath}${g.tokenPath.includes('?') ? '&' : '?'}${qs}`, { headers: { Accept: 'application/json' } }),
    () => fetch(base + g.tokenPath, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ username: g.username, password: g.password }) }),
    () => fetch(`${base}${g.tokenPath}${g.tokenPath.includes('?') ? '&' : '?'}${qs}`, { method: 'POST', headers: { Accept: 'application/json' } }),
  ];
  let last = '';
  for (const t of tries) {
    try {
      const r = await t(); last = `${r.status}`;
      if (!r.ok) continue;
      const text = await r.text(); let j; try { j = JSON.parse(text); } catch { j = text; }
      const pickTok = (o) => !o ? '' : typeof o === 'string' ? o : o.token || o.accessToken || o.access_token || o.Token || pickTok(o.result) || pickTok(o.data);
      const tok = pickTok(j);
      if (tok && typeof tok === 'string') { tokenCache = { key, token: tok.replace(/^"|"$/g, ''), at: Date.now() }; return tokenCache.token; }
    } catch (e) { last = e.message; }
  }
  throw new Error(`Couldn't get a login token from ${g.tokenPath} (${last}). Check the username/password and the token path.`);
}
async function authHeader(g, forceToken) { return g.tokenPath ? 'Bearer ' + (await getToken(g, forceToken)) : basicAuth(g); }
// fetch with auth; one retry with a fresh token on 401
async function gfetch(g, url, opts = {}) {
  let r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: await authHeader(g) } });
  if (r.status === 401 && g.tokenPath) r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: await authHeader(g, true) } });
  // plain login refused, but the command list showed a token command: try it, and keep it if it works
  if (r.status === 401 && !g.tokenPath && g.tokenGuess) {
    try {
      const tg = { ...g, tokenPath: g.tokenGuess };
      const r2 = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + (await getToken(tg, true)) } });
      if (r2.ok) { g.tokenPath = g.tokenGuess; const cur = readJSON(SETTINGS_FILE, {}); cur.gizmo = { ...(cur.gizmo || {}), tokenPath: g.tokenGuess }; writeJSON(SETTINGS_FILE, cur); return r2; }
    } catch {}
  }
  return r;
}

async function gizmoFetch(g) { return fetchList(g, g.hostsPath, 'hosts'); }
async function fetchList(g, listPath, what = 'list') {
  const base = g.baseUrl.replace(/\/+$/, '');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    // Gizmo v2/v3 pages lists: ask for up to 1000 rows at once, newest first for session-type lists
    const first = new URL(base + listPath);
    if (/\/v[23](\.\d+)?\//.test(listPath)) {
      if (!first.searchParams.has('Pagination.Limit')) first.searchParams.set('Pagination.Limit', '1000');
      if (/session|log|transaction|history/i.test(first.pathname) && !first.searchParams.has('Pagination.IsAsc')) first.searchParams.set('Pagination.IsAsc', 'false');
    }
    let url = first.toString(), all = [], guard = 0, lastCur = null;
    while (url && guard++ < 25) {
      const r = await gfetch(g, url, { headers: { Accept: 'application/json' }, signal: ctl.signal });
      if (r.status === 401) throw new Error(g.tokenPath ? 'Gizmo refused the login token (401). Check the username/password.' : 'Gizmo rejected the login (401). Check the operator username/password. Newer Gizmo versions need a login token: press Read command list so the app can find it.');
      if (!r.ok) { const txt = (await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200); throw new Error(`Gizmo replied ${r.status} for ${listPath}${txt ? ': ' + txt : ''}. ${what === 'hosts' ? 'Press Read command list to pick the hosts list command.' : ''}`); }
      const j = await r.json();
      // unwrap common envelopes: {data:[...]}, {result:[...]}, {result:{data:[...]}}
      let arr = Array.isArray(j) ? j : j.data ?? j.result ?? j.Result ?? j.items;
      const box = arr && !Array.isArray(arr) ? arr : j;
      if (arr && !Array.isArray(arr)) arr = arr.data ?? arr.items ?? arr.Data ?? arr.hosts;
      if (!Array.isArray(arr)) throw new Error(`Gizmo replied, but not with a list of ${what}.`);
      all = all.concat(arr);
      // follow the next-page cursor. Gizmo v3 sends it as an object {id, name, value, ...}
      const findCursor = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 3) return null; for (const [k, v] of Object.entries(o)) { if (/next.?cursor/i.test(k) && v) return v; if (typeof v === 'object' && !Array.isArray(v) && !/prev/i.test(k)) { const c = findCursor(v, d + 1); if (c) return c; } } return null; };
      let cur = findCursor(box) || findCursor(j);
      if (cur && typeof cur === 'object') cur = cur.value ?? cur.Value ?? cur.cursor ?? null;
      if (!cur || typeof cur === 'object' || !arr.length || cur === lastCur || all.length >= 5000) break;
      lastCur = cur;
      const u = new URL(url); u.searchParams.set(g.cursorParam || 'Pagination.Cursor', String(cur)); url = u.toString();
    }
    return all;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`No answer from ${g.baseUrl} within 15s. Is the address right and Gizmo running?`);
    if (e.cause && e.cause.code) throw new Error(`Can't reach ${g.baseUrl} (${e.cause.code}). Check the address. If ".local" names don't work on this PC, use the Gizmo server's IP address instead.`);
    throw e;
  } finally { clearTimeout(t); }
}

// ---- Field matching -------------------------------------------------------------
// Gizmo versions name things differently and nest them, so every host record is flattened
// to "a.b.c" keys and matched with rules the operator can see and change in the app.
function flatten(o, prefix = '', out = {}, depth = 0) {
  if (o === null || typeof o !== 'object') { out[prefix] = o; return out; }
  if (Array.isArray(o)) { out[prefix + (prefix ? '.' : '') + 'length'] = o.length; if (o.length && typeof o[0] === 'object' && depth < 3) flatten(o[0], prefix + '[0]', out, depth + 1); return out; }
  if (depth > 3) return out;
  for (const [k, v] of Object.entries(o)) flatten(v, prefix ? `${prefix}.${k}` : k, out, depth + 1);
  return out;
}
const getF = (flat, field) => { if (!field) return undefined; if (field in flat) return flat[field]; const lf = field.toLowerCase(); for (const k in flat) if (k.toLowerCase() === lf) return flat[k]; return undefined; };
const isTrue = (v) => v === true || (typeof v === 'number' && v !== 0) || (typeof v === 'string' && /^(true|yes|1|on)$/i.test(v.trim()));
const isSet = (v) => v !== undefined && v !== null && v !== '' && v !== false && v !== 0 && v !== '0' && !(typeof v === 'string' && /^(false|null|none|0001-01-01)/i.test(v)) && !(typeof v === 'string' && /^0+(:0+)*$/.test(v));
function test(flat, rule) {
  if (!rule || !rule.field) return null;
  const v = getF(flat, rule.field);
  switch (rule.test) {
    case 'true': return isTrue(v);
    case 'false': return v !== undefined && !isTrue(v) && v !== null;
    case 'set': return isSet(v);
    case 'unset': return !isSet(v);
    case 'eq': return v !== undefined && String(v).toLowerCase() === String(rule.value ?? '').toLowerCase();
    case 'neq': return v !== undefined && String(v).toLowerCase() !== String(rule.value ?? '').toLowerCase();
    case 'gt': return v !== undefined && +v > +(rule.value || 0);
    default: return isTrue(v);
  }
}
const toMs = (v, unit) => {
  if (v == null || v === '') return 0;
  if (typeof v === 'string' && /^-?\d{1,3}:\d{2}(:\d{2})?(\.\d+)?$/.test(v)) { const p = v.split(':').map(parseFloat); return (p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]) * 1000; }
  if (typeof v === 'string' && /^\d+\.\d{1,2}:\d{2}:\d{2}/.test(v)) { const [d, rest] = v.split('.'); return +d * 86400000 + toMs(rest); } // .NET TimeSpan d.hh:mm:ss
  const n = +v; if (isNaN(n) || n <= 0) return 0;
  return n * (unit === 'minutes' ? 60000 : unit === 'ms' ? 1 : 1000);
};
// pull an extra per-host list (e.g. active sessions) and merge it in as "status.*"
const JOIN_RE = /(^|\.)(hostid|hostnumber|hostcomputerid|computerid|hostno|host\.id|host\.number|host\.hostid|computer\.id)$/i;
const joinVals = (sf) => Object.entries(sf).filter(([k, v]) => v != null && typeof v !== 'object' && JOIN_RE.test(k)).map(([, v]) => String(v));
const hostIds = (f) => [getF(f, 'id'), getF(f, 'hostId'), getF(f, 'number'), getF(f, 'hostNumber')].filter((x) => x != null).map(String);
const unwrapOne = (j) => { let o = j && (j.result ?? j.data ?? j.Result ?? j); if (o && o.data && !Array.isArray(o.data) && typeof o.data === 'object') o = o.data; return o; };
// Extra lists/commands (statusPath, separated by ";") are merged into each PC under a short name:
//   a list (e.g. /api/v3/usersessions) is joined by host id / number, picking the active row;
//   a per-PC command has {hostId} or {pc}; a per-customer command has {userId} (taken from what's merged so far).
const statusPaths = (g) => String(g.statusPath || '').split(/\s*[;\n]\s*/).map((x) => x.trim()).filter(Boolean);
function prefixFor(path, used) {
  if (/\{(hostId|id|pc|number|hostNumber)\}/i.test(path)) var n = 'pc';
  else if (/\{userId\}/i.test(path)) n = 'customer';
  else { const segs = new URL(path, 'http://x').pathname.split('/').filter((x) => x && !/^v\d/.test(x) && x !== 'api' && x !== 'user' && !/^\{/.test(x));
    n = segs.length ? segs[segs.length - 1] : 'extra'; if (/^(active|current|list|all|state|status)$/i.test(n) && segs.length > 1) n = segs[segs.length - 2] + '_' + n; }
  n = n.replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'extra'; let k = n, i = 2; while (used.has(k)) k = n + i++; used.add(k); return k;
}
// pick the row that's live now: active flag set, no end time, newest start
function bestRow(rows) {
  if (rows.length < 2) return rows[0];
  const score = (r) => { let sc = 0, t = 0;
    for (const [k, v] of Object.entries(r)) {
      const last = k.split('.').pop();
      if (/^(is)?(active|current|loggedin|logged|open|running|ongoing)$/i.test(last)) sc += isTrue(v) ? 10 : -10;
      if (/(end|ended|finish|logout|close|stop)(ed)?(time|date|at|on|utc)?$/i.test(last)) sc += isSet(v) ? -6 : 4;
      if (/(start|login|created|begin|opened)(ed)?(time|date|at|on|utc)?$/i.test(last)) { const d = Date.parse(v); if (!isNaN(d)) t = Math.max(t, d); }
    }
    return sc * 1e13 + t; };
  return rows.slice().sort((a, b) => score(b) - score(a))[0];
}
async function withStatus(g, arr) {
  const flats = arr.map((h) => flatten(h));
  const paths = statusPaths(g); if (!paths.length) return flats;
  const used = new Set(), errors = [];
  const base = g.baseUrl.replace(/\/+$/, '');
  for (const sp of paths) {
    const pre = prefixFor(sp, used);
    try {
      if (/\{(hostId|id|pc|number|hostNumber|userId)\}/i.test(sp)) {
        let i = 0; const work = async () => {
          while (i < flats.length) {
            const f = flats[i++], id = getF(f, 'id') ?? getF(f, 'hostId'), num = getF(f, 'number') ?? getF(f, 'hostNumber');
            let uid = null;
            if (/\{userId\}/i.test(sp)) { for (const [k, v] of Object.entries(f)) if (/(^|\.)userid$|(^|\.)user\.id$/i.test(k) && isSet(v)) { uid = v; break; } if (uid == null) continue; }
            const path = sp.replace(/\{(hostId|id)\}/gi, encodeURIComponent(id ?? '')).replace(/\{(pc|number|hostNumber)\}/gi, encodeURIComponent(num ?? '')).replace(/\{userId\}/gi, encodeURIComponent(uid ?? ''));
            try { const r = await gfetch(g, base + path, { headers: { Accept: 'application/json' } }); if (r.ok) { const o = unwrapOne(await r.json()); if (o && typeof o === 'object') for (const [k, v] of Object.entries(flatten(o))) f[pre + '.' + k] = v; } } catch {}
          }
        };
        await Promise.all(Array.from({ length: 8 }, work));
        continue;
      }
      const st = (await fetchList(g, sp, pre)).map((x) => flatten(x));
      for (const f of flats) {
        const ids = hostIds(f);
        const rows = st.filter((sf) => joinVals(sf).some((v) => ids.includes(v)));
        const m = bestRow(rows);
        if (m) for (const [k, v] of Object.entries(m)) f[pre + '.' + k] = v;
      }
    } catch (e) { errors.push(`${sp}: ${e.message}`); }
  }
  if (errors.length) flats._statusError = errors.join(' | ');
  return flats;
}
// try the commands that might hold session data and score how well each lines up with the PCs
let lastDiscovery = null, lastProbe = null;
const TIME_RE = /time.?left|remaining|usage.?time|time.?balance|balance.?time|duration|session.?time|end(s|ed)?(time|date|at)?$|expire/i, USER_RE = /user.?name|username|login|nickname|member|first.?name/i;
async function probeStatus(g) {
  const disc = lastDiscovery && lastDiscovery.base === g.baseUrl.replace(/\/+$/, '') ? lastDiscovery : await discover(g);
  if (!disc.ok) return { ok: false, error: disc.error };
  lastDiscovery = disc;
  const hostsRaw = await gizmoFetch(g), hosts = hostsRaw.map((h) => flatten(h));
  const idset = new Set(hosts.flatMap(hostIds));
  const hostKeys = new Set(hosts.flatMap((f) => Object.keys(f)));
  const all = disc.allEndpoints || [];
  const base = g.baseUrl.replace(/\/+$/, '');
  const out = []; let tried = 0;
  const fieldsOf = (rows) => { const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))]; return { keys, timeF: keys.filter((k) => TIME_RE.test(k.split('.').pop())), userF: keys.filter((k) => USER_RE.test(k.split('.').pop())) }; };

  // a. the hosts list itself with Expand= (pulls related data such as the current session into each PC)
  const hostsEp = all.find((e) => e.method === 'GET' && e.path === g.hostsPath.split('?')[0]);
  const expQ = hostsEp && (hostsEp.query || []).find((q) => /^expand$/i.test(q.name));
  if (expQ) {
    const tryVals = expQ.values && expQ.values.length ? expQ.values : ['HostComputer', 'UserSession', 'Session', 'CurrentSession', 'User', 'Sessions', 'HostComputers'];
    const good = [];
    for (const v of tryVals.slice(0, 15)) {
      tried++;
      try { const u = new URL(base + g.hostsPath); u.searchParams.append('Expand', v); const rows = (await fetchList(g, u.pathname + u.search, 'hosts')).map((x) => flatten(x));
        const extra = fieldsOf(rows).keys.filter((k) => !hostKeys.has(k)); if (extra.length) good.push({ v, extra }); } catch {}
    }
    if (good.length) {
      const u = new URL(base + g.hostsPath); good.forEach((x) => u.searchParams.append('Expand', x.v));
      const keys = [...new Set(good.flatMap((x) => x.extra))];
      out.push({ path: u.pathname + u.search, summary: `PC list with extra details: ${good.map((x) => x.v).join(', ')}`, kind: 'expand', extraFields: keys.slice(0, 12),
        timeFields: keys.filter((k) => TIME_RE.test(k.split('.').pop())).slice(0, 6), userFields: keys.filter((k) => USER_RE.test(k.split('.').pop())).slice(0, 4), score: 6 + (keys.some((k) => TIME_RE.test(k)) ? 4 : 0) });
    }
  }

  // b. lists that might hold session / connection data, joined to PCs by host id or number
  const looks = (e) => /session|usage|activ|state|status|login|logged|occupan|current|online|hostcomputer|computer|connection/i.test(e.path + ' ' + e.summary + ' ' + e.tag)
    && !/report|history|logs?\b|option|setting|config|group|layout|image|icon|picture|avatar|stat(istic)?s\b|deviceauth|companion/i.test(e.path);
  const lists = all.filter((e) => e.method === 'GET' && !/\{/.test(e.path) && e.path !== g.hostsPath.split('?')[0] && looks(e)).slice(0, 20);
  let sampleUserId = null;
  for (const e of lists) {
    tried++;
    // use an "active only" filter if the command has one
    const act = (e.query || []).find((q) => /^(is)?(active|current|loggedin|online|open)$/i.test(q.name) && (!q.type || q.type === 'boolean'));
    const path = act ? `${e.path}?${encodeURIComponent(act.name)}=true` : e.path;
    try {
      const rows = (await fetchList(g, path, 'list')).slice(0, 1000).map((x) => flatten(x));
      const joined = rows.filter((sf) => joinVals(sf).some((v) => idset.has(v)));
      const pcs = new Set(joined.map((sf) => joinVals(sf).find((v) => idset.has(v))));
      const { timeF, userF } = fieldsOf(rows);
      if (!sampleUserId) for (const r of joined) { for (const [k, v] of Object.entries(r)) if (/(^|\.)userid$|(^|\.)user\.id$/i.test(k) && isSet(v)) { sampleUserId = v; break; } if (sampleUserId) break; }
      out.push({ path, summary: e.summary, kind: 'list', rows: rows.length, joins: pcs.size, timeFields: timeF.slice(0, 6), userFields: userF.slice(0, 4),
        score: (pcs.size ? 5 + Math.min(pcs.size, 20) : 0) + (timeF.length ? 4 : 0) + (userF.length ? 2 : 0) + (act ? 2 : 0) });
    } catch (err) { out.push({ path, summary: e.summary, kind: 'list', error: String(err.message).slice(0, 140), score: -1 }); }
  }

  // c. per-PC detail commands (e.g. /hosts/{hostId}) that carry more than the list does
  const perHost = all.filter((e) => e.method === 'GET' && /\/(hosts?|hostcomputers?)\/\{[^}]+\}(\/[a-z]+)?$/i.test(e.path) && (e.path.match(/\{/g) || []).length === 1).slice(0, 8);
  for (const e of perHost) {
    tried++;
    const tpl = e.path.replace(/\{[^}]+\}/, /number/i.test(e.path) ? '{pc}' : '{hostId}');
    const extra = new Set(); let okCount = 0;
    for (const f of hosts.slice(0, 3)) {
      const id = getF(f, 'id') ?? getF(f, 'hostId'), num = getF(f, 'number');
      try { const r = await gfetch(g, base + tpl.replace('{hostId}', id).replace('{pc}', num), { headers: { Accept: 'application/json' } }); if (!r.ok) continue; okCount++;
        const fl = flatten(unwrapOne(await r.json()) || {}); for (const k of Object.keys(fl)) if (!hostKeys.has(k)) extra.add(k); } catch {}
    }
    const keys = [...extra], timeF = keys.filter((k) => TIME_RE.test(k.split('.').pop())), userF = keys.filter((k) => USER_RE.test(k.split('.').pop()));
    if (okCount) out.push({ path: tpl, summary: (e.summary || 'Details for one PC') + ' (read for every PC)', kind: 'per-pc', extraFields: keys.slice(0, 12), timeFields: timeF.slice(0, 6), userFields: userF.slice(0, 4), score: (keys.length ? 2 : 0) + (timeF.length ? 4 : 0) + (userF.length ? 2 : 0) });
  }

  // d. per-customer commands (time left usually belongs to the customer's account)
  if (sampleUserId != null) {
    const perUser = all.filter((e) => e.method === 'GET' && /\/users?\/\{[^}]+\}\/[a-z\/]*?(time|balance|usage|session|state|info)/i.test(e.path) && (e.path.match(/\{/g) || []).length === 1).slice(0, 10);
    for (const e of perUser) {
      tried++;
      const tpl = e.path.replace(/\{[^}]+\}/, '{userId}');
      try { const r = await gfetch(g, base + tpl.replace('{userId}', sampleUserId), { headers: { Accept: 'application/json' } }); if (!r.ok) continue;
        const keys = Object.keys(flatten(unwrapOne(await r.json()) || {})), timeF = keys.filter((k) => TIME_RE.test(k.split('.').pop()));
        out.push({ path: tpl, summary: (e.summary || 'Customer details') + ' (for each logged-in customer)', kind: 'per-customer', extraFields: keys.slice(0, 12), timeFields: timeF.slice(0, 6), userFields: keys.filter((k) => USER_RE.test(k.split('.').pop())).slice(0, 4), score: timeF.length ? 7 : 1 });
      } catch {}
    }
  }
  out.sort((a, b) => b.score - a.score);
  lastProbe = { at: new Date().toISOString(), results: out };
  return { ok: true, results: out, tried, needsSessions: sampleUserId != null };
}

function hostNumber(f, g) {
  const nf = g.rules && g.rules.number;
  let n = nf ? getF(f, nf) : undefined;
  if (n === undefined) n = getF(f, 'number') ?? getF(f, 'hostNumber');
  if ((n === undefined || isNaN(+n)) ) { const nm = String(getF(f, 'name') ?? getF(f, 'hostName') ?? ''); const m = nm.match(/(\d+)\s*$/); n = m ? +m[1] : undefined; }
  return n === undefined || n === null || isNaN(+n) ? undefined : +n;
}
// what one host means, using the saved rules (or the old defaults)
function readHost(f, g) {
  const R = g.rules;
  const reasons = [];
  let inUse = false, endsAt = null, user = '';
  if (R) {
    if (R.online && R.online.field && getF(f, R.online.field) !== undefined && !test(f, R.online)) reasons.push('offline');
    for (const r of R.down || []) if (r && r.field && test(f, r)) reasons.push(r.label || r.field);
    inUse = (R.inUse || []).some((r) => r && r.field && test(f, r));
    if (R.timeLeft && R.timeLeft.field) { const ms = toMs(getF(f, R.timeLeft.field), R.timeLeft.unit); if (ms > 0) endsAt = Date.now() + ms; }
    if (!endsAt && R.endTime && R.endTime.field) { const d = Date.parse(getF(f, R.endTime.field)); if (!isNaN(d) && d > Date.now()) endsAt = d; }
    if (R.user && R.user.field) { const u = getF(f, R.user.field); user = u != null && typeof u !== 'object' ? String(u) : ''; }
  } else {
    for (const k of g.downFields || []) if (isTrue(getF(f, k))) reasons.push(k);
    if (g.onlineField) { const on = getF(f, g.onlineField); if (on === false) reasons.push('offline'); }
    if (g.treatLockedAsDown && (isTrue(getF(f, 'isLocked')) || isTrue(getF(f, 'locked')))) reasons.push('locked');
    inUse = (g.inUseFields || []).some((k) => isSet(getF(f, k)));
    for (const k of g.timeLeftFields || []) { const ms = toMs(getF(f, k), g.timeLeftUnit); if (ms > 0) { endsAt = Date.now() + ms; break; } }
    if (!endsAt) for (const k of g.endTimeFields || []) { const d = Date.parse(getF(f, k)); if (!isNaN(d) && d > Date.now()) { endsAt = d; break; } }
    for (const k of g.userNameFields || []) { const u = getF(f, k); if (typeof u === 'string' && u) { user = u; break; } }
  }
  const up = reasons.length === 0;
  return { up, inUse: up && (inUse || !!endsAt), endsAt, user, reason: reasons.join(', '), id: getF(f, 'id') ?? getF(f, 'hostId'), name: getF(f, 'name') ?? getF(f, 'hostName') ?? '' };
}
// best guesses for the rules, from what the fields are called and what values they hold
function guessRules(flats) {
  const keys = {};
  for (const f of flats) for (const [k, v] of Object.entries(f)) { if (k.startsWith('_')) continue; (keys[k] = keys[k] || []).push(v); }
  const names = Object.keys(keys);
  const kind = (k) => { const vs = keys[k].filter((v) => v != null); if (!vs.length) return 'empty'; if (vs.every((v) => typeof v === 'boolean')) return 'bool'; if (vs.every((v) => typeof v === 'number')) return 'num'; if (vs.every((v) => typeof v === 'string' && !isNaN(Date.parse(v)) && /\d{4}-\d{2}-\d{2}/.test(v))) return 'date'; return 'str'; };
  const varied = (k) => new Set(keys[k].map(String)).size > 1;
  const find = (re, kinds, prefer) => { const c = names.filter((k) => re.test(k.split('.').pop()) || re.test(k)).filter((k) => !kinds || kinds.includes(kind(k))); if (!c.length) return null; c.sort((a, b) => (prefer ? (prefer(b) - prefer(a)) : 0) || (varied(b) - varied(a)) || a.length - b.length); return c[0]; };
  const R = { number: find(/^(number|hostNumber|hostNo|no)$/i, ['num', 'str']), down: [], inUse: [] };
  const on = find(/connected|online/i, ['bool']);
  if (on) R.online = { field: on, test: 'true' };
  else { const st = find(/(^|\.)(state|status|hostState|connectionState)$/i, ['str', 'num']); if (st) { const vals = [...new Set(keys[st].map(String))]; const good = vals.find((v) => /online|connected|ready|idle|available/i.test(v)); if (good) R.online = { field: st, test: 'eq', value: good }; } }
  for (const re of [/out.?of.?order/i, /maintenance/i, /disabled/i, /deleted/i]) { const k = find(re, ['bool']); if (k && R.down.length < 2 && keys[k].some((v) => v === true) && !keys[k].every((v) => v === true)) R.down.push({ field: k, test: 'true' }); }
  const iu = find(/in.?use|occupied|busy|logged.?in|has.?user|isUserLoggedIn/i, ['bool']);
  if (iu) R.inUse.push({ field: iu, test: 'true' });
  const uid = find(/(^|\.)(userId|currentUserId|loggedInUserId|activeUserId|sessionId|userSessionId|user\.id|session\.id|currentUser\.id)$/i, ['num', 'str', 'empty']);
  if (uid && R.inUse.length < 2) R.inUse.push({ field: uid, test: 'set' });
  const tl = find(/time.?left|remaining|timeRemaining|usage.?time.?left|time.?balance/i, ['num', 'str']);
  if (tl) { const nums = keys[tl].filter((v) => typeof v === 'number' && v > 0); R.timeLeft = { field: tl, unit: nums.length && Math.max(...nums) <= 1440 && nums.every((v) => Number.isInteger(v)) && Math.max(...nums) < 600 ? 'minutes' : 'seconds' }; }
  const et = find(/(end|expire|expiry|finish)/i, ['date']); if (et) R.endTime = { field: et };
  const un = find(/(^|\.)(userName|username|login|currentUserName|user\.name|user\.username)$/i, ['str', 'empty']); if (un) R.user = { field: un };
  // nothing says "in use" directly: a customer name or time left on the PC means it is
  if (!R.inUse.length && R.user) R.inUse.push({ field: R.user.field, test: 'set' });
  if (R.inUse.length < 2 && R.timeLeft) R.inUse.push({ field: R.timeLeft.field, test: 'set' });
  return R;
}
function fieldSummary(flats) {
  const keys = {};
  for (const f of flats) for (const [k, v] of Object.entries(f)) { if (k.startsWith('_')) continue; (keys[k] = keys[k] || []).push(v); }
  return Object.entries(keys).map(([k, vs]) => {
    const counts = {}; for (const v of vs) { const s = v === undefined ? '(missing)' : JSON.stringify(v); counts[s] = (counts[s] || 0) + 1; }
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { field: k, values: top, distinct: Object.keys(counts).length, present: vs.length };
  }).sort((a, b) => a.field.localeCompare(b.field));
}
let rawCache = { at: 0, key: '', flats: null };
async function rawFlats(g, force) {
  const key = g.baseUrl + g.hostsPath + (g.statusPath || '');
  if (!force && rawCache.flats && rawCache.key === key && Date.now() - rawCache.at < 8000) return rawCache.flats;
  const flats = await withStatus(g, await gizmoFetch(g));
  rawCache = { at: Date.now(), key, flats }; return flats;
}

function mapHosts(flats, g) {
  const hosts = {};
  let unmapped = 0;
  for (const f of flats) {
    const n = hostNumber(f, g);
    if (n === undefined) { unmapped++; continue; }
    hosts[n] = readHost(f, g);
  }
  return { hosts, unmapped };
}
function mapHostsOld(arr, g) {
  const hosts = {};
  let unmapped = 0;
  for (const h of arr) {
    let n = pick(h, ['number', 'hostNumber', 'Number']);
    if (n === undefined) { const nm = String(pick(h, ['name', 'hostName']) || ''); const m = nm.match(/(\d+)\s*$/); n = m ? +m[1] : undefined; }
    if (n === undefined || isNaN(+n)) { unmapped++; continue; }
    const reasons = [];
    for (const f of g.downFields) if (pick(h, [f])) reasons.push(f);
    if (g.onlineField) { const on = pick(h, [g.onlineField]); if (on === false) reasons.push('offline'); }
    if (g.treatLockedAsDown && pick(h, ['isLocked', 'locked'])) reasons.push('locked');
    const inUse = (g.inUseFields || []).some((f) => { const v = pick(h, [f]); return v && v !== '0' && v !== 0; });
    let endsAt = null;
    const tl = pick(h, g.timeLeftFields || []);
    if (tl != null && tl !== '' && !isNaN(+tl) && +tl > 0) endsAt = Date.now() + +tl * (g.timeLeftUnit === 'minutes' ? 60000 : 1000);
    else if (typeof tl === 'string' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(tl)) { const p = tl.split(':').map(Number); endsAt = Date.now() + (p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]) * 1000; }
    if (!endsAt) { const et = pick(h, g.endTimeFields || []); const d = et ? Date.parse(et) : NaN; if (!isNaN(d) && d > Date.now()) endsAt = d; }
    const un = pick(h, g.userNameFields || []);
    hosts[+n] = { up: reasons.length === 0, inUse: reasons.length === 0 && (inUse || !!endsAt), endsAt, user: typeof un === 'string' ? un : '',
                  id: pick(h, ['id', 'hostId']), reason: reasons.join(', '), name: pick(h, ['name', 'hostName']) || '' };
  }
  return { hosts, unmapped };
}

// ---- Find the commands this Gizmo server offers ----
// Reads the server's command list (its /doc page, Swagger or OpenAPI files) and returns the useful commands.
const DOC_PATHS = ['/doc/', '/doc/index.html', '/openapi/v3.json', '/openapi/v3.0.json', '/swagger/v3/swagger.json', '/swagger/v3.0/swagger.json',
  '/openapi/v2.json', '/swagger/v2/swagger.json', '/openapi/v1.json', '/swagger/v1/swagger.json', '/swagger/docs/v2', '/swagger/docs/v1',
  '/openapi.json', '/swagger.json', '/api/swagger.json', '/docs/', '/scalar/', '/'];
const WANT = /time|order|sell|product|session|deposit|credit|topup|top-up|login|logout|guest|host|user|balance|invoice|payment|lock|token|auth/i;
function parseSpec(doc, label) {
  const out = [];
  if (!doc || !doc.paths) return out;
  const defs = doc.definitions || (doc.components && doc.components.schemas) || {};
  const deref = (x) => (x && x.$ref ? defs[x.$ref.split('/').pop()] || {} : x || {});
  const props = (schema, depth = 0) => {
    schema = deref(schema); if (depth > 3) return [];
    if (schema.type === 'array') return props(schema.items, depth + 1);
    let p = Object.keys(schema.properties || {});
    for (const part of schema.allOf || []) p = p.concat(props(part, depth + 1));
    return [...new Set(p)];
  };
  for (const [path, ops] of Object.entries(doc.paths)) for (const [m, op] of Object.entries(ops || {})) {
    if (!/^(get|post|put|patch|delete)$/i.test(m)) continue;
    const params = [...(ops.parameters || []), ...(op.parameters || [])].map(deref);
    const bodyParam = params.find((x) => x.in === 'body');
    const rb = deref(op.requestBody), content = rb.content || {};
    const reqSchema = (content['application/json'] || content['application/*+json'] || content['text/json'] || Object.values(content)[0] || {}).schema;
    const enumOf = (p) => { const sc = deref(p.schema || {}); const it = sc.items ? deref(sc.items) : sc; return it.enum || (it.oneOf || []).map((x) => x.const).filter(Boolean) || []; };
    const query = params.filter((x) => x.in === 'query').map((x) => ({ name: x.name, type: (deref(x.schema || {}).type) || '', values: enumOf(x) }));
    out.push({ method: m.toUpperCase(), path, summary: op.summary || op.description || op.operationId || '', tag: (op.tags || [])[0] || '', api: label, query,
      params: params.filter((x) => x.in !== 'body').map((x) => x.name + (x.in ? `(${x.in})` : '')), bodyFields: props(reqSchema || (bodyParam && bodyParam.schema)) });
  }
  return out;
}
function specLinks(html, pageUrl) {
  const found = new Set();
  const add = (u) => { try { if (/^(data:|javascript:|#)/.test(u)) return; found.add(new URL(u.replace(/\\\//g, '/'), pageUrl).toString()); } catch {} };
  for (const m of html.matchAll(/data-url\s*=\s*["']([^"']+)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/["']?url["']?\s*:\s*["']([^"']+)["']/gi)) if (!/\.(css|png|svg|ico|woff2?)$/i.test(m[1])) add(m[1]);
  for (const m of html.matchAll(/["'`]([^"'`\s<>]+?\.(?:json|ya?ml))(?:\?[^"'`\s]*)?["'`]/gi)) add(m[1]);
  for (const m of html.matchAll(/["'`]([^"'`\s<>]*(?:openapi|swagger)[^"'`\s<>]*)["'`]/gi)) if (!/\.(js|css)$/i.test(m[1]) && m[1].length < 200) add(m[1]);
  return [...found];
}
async function discover(g) {
  const docs = (g.docsUrl || '').trim();
  let base = docs ? new URL(docs).origin : (g.baseUrl || '').replace(/\/+$/, '');
  if (!base) return { ok: false, error: 'Enter the Web API address (or the command list address) first.' };
  const queue = [], seen = new Set(), tried = [], specs = [], endpoints = [];
  const push = (u, front) => { const k = u.split('#')[0]; if (seen.has(k)) return; seen.add(k); front ? queue.unshift(k) : queue.push(k); };
  if (docs) {
    const du = new URL(docs); push(du.origin + du.pathname, true);
    const slug = (du.hash || '').replace(/^#\/?/, '').split('/')[0];
    if (slug) for (const p of [`/openapi/${slug}.json`, `/doc/${slug}.json`, `/swagger/${slug}/swagger.json`, `/openapi/${slug}`, `/doc/${slug}`]) push(du.origin + p);
  }
  for (const p of DOC_PATHS) push(base + p);
  let fetched = 0;
  while (queue.length && fetched < 40 && specs.length < 6) {
    const url = queue.shift(); fetched++;
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(url, { headers: { Authorization: basicAuth(g), Accept: 'application/json, text/html;q=0.9, */*;q=0.5' }, signal: ctl.signal }); clearTimeout(t);
      tried.push(`${url.replace(base, '')} → ${r.status}`);
      if (!r.ok) continue;
      const text = await r.text();
      let doc = null; try { doc = JSON.parse(text); } catch {}
      if (doc && doc.paths) {
        const label = (doc.info && (doc.info.title || '') + (doc.info.version ? ' ' + doc.info.version : '')) || url;
        specs.push({ url, title: label }); endpoints.push(...parseSpec(doc, label)); continue;
      }
      if (/<html|<body|<script/i.test(text)) {
        const links = specLinks(text, url);
        links.reverse().forEach((l) => push(l, true));
        // an HTML index that lists commands directly (older Gizmo)
        if (!links.length) for (const m of text.matchAll(/(GET|POST|PUT|DELETE|PATCH)?\s*(?:<[^>]+>\s*)*(\/api\/[A-Za-z0-9_\/{}\-.]+)/g))
          endpoints.push({ method: m[1] || '', path: m[2].replace(/[.,;)]+$/, ''), summary: '', params: [], bodyFields: [], api: 'web page' });
      }
    } catch (e) { tried.push(`${url.replace(base, '')} → ${e.name === 'AbortError' ? 'timeout' : (e.cause && e.cause.code) || e.message}`); }
  }
  const uniq = [...new Map(endpoints.map((e) => [e.method + ' ' + e.path, e])).values()];
  if (!uniq.length) return { ok: false, error: `Couldn't read a command list from ${docs || base}. Open it in a browser to check the address, then paste the exact page address into "Command list address".`, tried };
  const ver = (e) => +((e.path.match(/\/v(\d+)/) || [])[1] || 0);
  const score = (e) => { const t = e.path + ' ' + e.summary + ' ' + e.tag;
    return (/usertime|time.?offer|add.?time|time|order|sell|product|deposit|credit|top.?up/i.test(t) ? 4 : 0) + (/host|session|login|guest/i.test(t) ? 2 : 0)
      + (e.method === 'POST' || e.method === 'PUT' ? 1 : 0) - (/\/options\/|setting|config/i.test(e.path) ? 3 : 0) - (/\breports?\b|statistic|\blogs?\b|audit/i.test(t) ? 3 : 0) + ver(e) * 0.1; };
  const useful = uniq.filter((e) => WANT.test(e.path + ' ' + e.summary + ' ' + e.tag)).sort((a, b) => score(b) - score(a));
  const hosts = uniq.filter((e) => e.method === 'GET' && /\/hosts\/?$/i.test(e.path)).sort((a, b) => ver(b) - ver(a)).map((e) => e.path);
  const status = uniq.filter((e) => e.method === 'GET' && !/\{/.test(e.path) && /session|status|state|usage|activity|connection/i.test(e.path + ' ' + e.summary) && !/report|history|log/i.test(e.path)).sort((a, b) => ver(b) - ver(a)).map((e) => ({ path: e.path, summary: e.summary }));
  const token = uniq.filter((e) => /token/i.test(e.path) && /auth|token/i.test(e.path) && !/refresh|revoke|user\//i.test(e.path)).sort((a, b) => ver(b) - ver(a)).map((e) => ({ method: e.method, path: e.path }));
  return { ok: true, source: specs.map((x) => x.title).join(', ') || 'web page', total: uniq.length, endpoints: useful.slice(0, 150), all: useful.length ? undefined : uniq.slice(0, 150), hosts, token, status, base, allEndpoints: uniq.slice(0, 600) };
}

let cache = { at: 0, data: null };
function pageHosts(g) {
  const st = webState, age = Date.now() - (st.at || 0);
  if (!st.at || age > 20000) return { enabled: true, ok: false, source: 'page', at: new Date().toISOString(),
    error: !pageSeller ? 'Reading the Gizmo page only works in the installed app (the .exe).' : st.error || 'Not reading the Gizmo page yet. Check the address on the Gizmo tab.' };
  if (!st.ok) return { enabled: true, ok: false, source: 'page', error: st.error || 'Gizmo page not readable', at: new Date().toISOString() };
  const hosts = {};
  for (const t of st.tiles || []) {
    const endsAt = t.left ? Math.round((st.at + t.left * 1000) / 10000) * 10000 : null;
    hosts[t.n] = { up: t.state !== 'off', inUse: t.state === 'busy', endsAt, user: t.user || '', reason: t.state === 'off' ? 'Unavailable on the Gizmo page' : '', id: null, name: '' };
  }
  const hv = Object.values(hosts);
  return { enabled: true, ok: true, source: 'page', at: new Date(st.at).toISOString(), count: hv.length, unmapped: 0, hosts,
    inUse: hv.filter((h) => h.inUse).length, timed: hv.filter((h) => h.endsAt).length, down: hv.filter((h) => !h.up).length };
}
// ---- hooks for the desktop app (main.js) ----
let webState = { at: 0, ok: false, error: '', tiles: [] }, pageSeller = null, pageEnder = null;
function setWebState(st) { webState = st; gizmoHosts(true).catch(() => {}); }
function setPageSeller(fn) { pageSeller = fn; }
function setPageEnder(fn) { pageEnder = fn; }
function getWeb() { return settings().gizmo.web; }
function saveWeb(patch) { const all = readJSON(SETTINGS_FILE, {}); const g = all.gizmo || {}; g.web = { ...DEFAULT_SETTINGS.gizmo.web, ...(g.web || {}), ...patch }; all.gizmo = g; writeJSON(SETTINGS_FILE, all); }
// PC numbers the app knows about (rows + seat map), so stray numbers on the Gizmo page are ignored
function knownPcs() {
  const st = readJSON(STATE_FILE, {}), out = new Set();
  for (const r of ((st.layout || {}).rows || [])) for (const m of String(r.pcs || '').matchAll(/(\d+)\s*-\s*(\d+)|(\d+)/g)) {
    if (m[3]) out.add(+m[3]); else for (let i = +m[1]; i <= +m[2] && i - +m[1] < 400; i++) out.add(i);
  }
  for (const it of (((st.display || {}).grid || {}).items || [])) if (it.pc) out.add(+it.pc);
  return [...out].sort((a, b) => a - b);
}

async function gizmoHosts(force) {
  const g = settings().gizmo;
  if (g.web && g.web.use) {
    cache = { at: Date.now(), data: pageHosts(g) };
    const sig = JSON.stringify([cache.data.ok, cache.data.error, cache.data.hosts]);
    if (sig !== lastSig) { lastSig = sig; broadcast('gizmo', cache.data); }
    return cache.data;
  }
  if (!g.enabled) return { enabled: false };
  if (!force && cache.data && Date.now() - cache.at < Math.max(5, g.pollSeconds) * 1000 - 500) return cache.data;
  try {
    const flats = await rawFlats(g, true);
    const { hosts, unmapped } = mapHosts(flats, g);
    const hv = Object.values(hosts);
    cache = { at: Date.now(), data: { enabled: true, ok: true, at: new Date().toISOString(), count: hv.length, unmapped, hosts,
      inUse: hv.filter((h) => h.inUse).length, timed: hv.filter((h) => h.endsAt).length, down: hv.filter((h) => !h.up).length } };
  } catch (e) {
    cache = { at: Date.now(), data: { enabled: true, ok: false, error: e.message, at: new Date().toISOString() } };
  }
  const sig = JSON.stringify([cache.data.ok, cache.data.error, cache.data.hosts]);
  if (sig !== lastSig) { lastSig = sig; broadcast('gizmo', cache.data); }
  return cache.data;
}
let lastSig = '';
// background poll so every screen gets Gizmo changes pushed
let pollTimer;
function schedulePoll() {
  clearTimeout(pollTimer);
  const g = settings().gizmo;
  pollTimer = setTimeout(async () => { if (settings().gizmo.enabled) await gizmoHosts(true); schedulePoll(); }, Math.max(5, g.pollSeconds || 20) * 1000);
}

// ---- HTTP -----------------------------------------------------------------
const handler = async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 2000\n\n'); clients.add(res);
      const ka = setInterval(() => res.write(': ka\n\n'), 20000);
      req.on('close', () => { clearInterval(ka); clients.delete(res); });
      return;
    }
    if (u.pathname === '/api/lan') {
      // addresses other devices on the venue network can use to open pages (e.g. the wait times page)
      const ips = [];
      for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if ((a.family === 'IPv4' || a.family === 4) && !a.internal) ips.push(a.address);
      const port = req.socket.localPort;
      return send(res, 200, { port, urls: ips.map((ip) => `http://${ip}:${port}`), host: os.hostname() });
    }
    if (u.pathname === '/api/version') return send(res, 200, { version: APP_VERSION });
    if (u.pathname === '/api/state' && req.method === 'GET') return send(res, 200, readJSON(STATE_FILE, {}));
    if (u.pathname === '/api/state' && req.method === 'POST') {
      const st = await body(req); st.rev = Date.now(); writeJSON(STATE_FILE, st);
      broadcast('state', { rev: st.rev, from: u.searchParams.get('from') || '' });
      return send(res, 200, { ok: true, rev: st.rev });
    }
    if (u.pathname === '/api/fonts' && req.method === 'GET') return send(res, 200, listFonts());
    if (u.pathname === '/api/fonts' && req.method === 'POST') {
      const name = path.basename(decodeURIComponent(u.searchParams.get('name') || '')).replace(/[^\w.\- ]/g, '_');
      if (!FONT_EXT.test(name)) return send(res, 400, { error: 'Use a .ttf, .otf, .woff or .woff2 font file.' });
      const buf = await raw(req, 30e6);
      if (/\.(ttf|otf)$/i.test(name) && !fontInfo(buf)) return send(res, 400, { error: "That file doesn't look like a font." });
      fs.mkdirSync(path.join(DATA, 'fonts'), { recursive: true }); fs.writeFileSync(path.join(DATA, 'fonts', name), buf);
      broadcast('state', { rev: Date.now(), fonts: true }); return send(res, 200, { ok: true, fonts: listFonts() });
    }
    const fd = u.pathname.match(/^\/api\/fonts\/(.+)$/);
    if (fd && req.method === 'DELETE') { try { fs.unlinkSync(path.join(DATA, 'fonts', path.basename(decodeURIComponent(fd[1])))); } catch {}
      broadcast('state', { rev: Date.now(), fonts: true }); return send(res, 200, { ok: true, fonts: listFonts() }); }
    if (u.pathname.startsWith('/userfonts/')) {
      const f = path.join(DATA, 'fonts', path.basename(decodeURIComponent(u.pathname.slice(11))));
      if (!fs.existsSync(f)) return send(res, 404, 'Not found', 'text/plain');
      return send(res, 200, fs.readFileSync(f), MIME[path.extname(f).toLowerCase()] || 'application/octet-stream');
    }
    const am = u.pathname.match(/^\/api\/(background|logo|applogo|promo-[a-z0-9]{1,24}|promoqr-[a-z0-9]{1,24})$/);
    if (am) {
      const f = path.join(DATA, am[1] + '.bin');
      if (req.method === 'POST') {
        const buf = await raw(req); fs.writeFileSync(f, buf); fs.writeFileSync(f + '.type', req.headers['content-type'] || 'image/png');
        broadcast('state', { rev: Date.now(), asset: am[1] }); return send(res, 200, { ok: true });
      }
      if (req.method === 'DELETE') { try { fs.unlinkSync(f); } catch {} broadcast('state', { rev: Date.now(), asset: am[1] }); return send(res, 200, { ok: true }); }
      if (!fs.existsSync(f)) return send(res, 404, 'none', 'text/plain');
      return send(res, 200, fs.readFileSync(f), fs.readFileSync(f + '.type', 'utf8'));
    }
    if (u.pathname === '/api/settings' && req.method === 'GET') {
      const s = settings(); const { password, ...rest } = s.gizmo; const { pass, ...web } = rest.web;
      return send(res, 200, { gizmo: { ...rest, web: { ...web, hasPass: !!pass }, hasPassword: !!password } });
    }
    if (u.pathname === '/api/settings' && req.method === 'POST') {
      const inc = (await body(req)).gizmo || {};
      const cur = settings().gizmo;
      const next = { ...cur, ...inc, tokenGuess: cur.tokenGuess, rules: 'rules' in inc ? inc.rules : cur.rules, sell: { ...DEFAULT_SETTINGS.gizmo.sell, ...(cur.sell || {}), ...(inc.sell || {}) } };
      if (!inc.password) next.password = cur.password; // blank = keep existing
      next.web = { ...cur.web, ...(inc.web || {}) }; delete next.web.hasPass;
      if (inc.web && !inc.web.pass && !inc.web.clearPass) next.web.pass = cur.web.pass; delete next.web.clearPass;
      delete next.hasPassword;
      writeJSON(SETTINGS_FILE, { gizmo: next });
      cache = { at: 0, data: null }; schedulePoll();
      const r = await gizmoHosts(true); if (!next.enabled) broadcast('gizmo', r);
      return send(res, 200, r);
    }
    if (u.pathname === '/api/gizmo/hosts') return send(res, 200, await gizmoHosts(u.searchParams.has('force')));
    if (u.pathname === '/api/gizmo/web' && req.method === 'GET') {
      const { pass, ...web } = settings().gizmo.web;
      return send(res, 200, { app: !!pageSeller, state: webState, web: { ...web, hasPass: !!pass }, known: knownPcs().length });
    }
    if (u.pathname === '/api/gizmo/end' && req.method === 'POST') {
      const b = await body(req);
      if (!pageEnder) return send(res, 200, { ok: false, error: 'Ending sessions through the Gizmo page only works in the installed app (the .exe).' });
      const pcs = (b.pcs || [b.pc]).map(Number).filter(Boolean);
      const r = await pageEnder({ pcs }).catch((e) => ({ ok: false, error: e.message }));
      setTimeout(() => gizmoHosts(true).catch(() => {}), 3000);
      return send(res, 200, r);
    }
    if (u.pathname === '/api/gizmo/sell' && req.method === 'POST' && settings().gizmo.web.sellOn) {
      const b = await body(req);
      if (b.dryRun) return send(res, 200, { ok: true, dry: true, page: true });
      if (!pageSeller) return send(res, 200, { ok: false, error: 'Selling through the Gizmo page only works in the installed app (the .exe).' });
      const pcs = (b.pcs || [b.pc]).map(Number).filter(Boolean);
      const r = await pageSeller({ pcs, minutes: +b.minutes || 0, name: b.username || '' }).catch((e) => ({ ok: false, error: e.message }));
      setTimeout(() => gizmoHosts(true).catch(() => {}), 3000);
      return send(res, 200, r);
    }
    if (u.pathname === '/api/gizmo/sell' && req.method === 'POST') {
      const g = settings().gizmo, b = await body(req), sl = { ...DEFAULT_SETTINGS.gizmo.sell, ...(g.sell || {}), ...(b.dryRun && b.sell ? b.sell : {}) };
      if (!b.dryRun && (!g.enabled || !sl.enabled || !sl.path)) return send(res, 200, { ok: false, error: 'Selling through Gizmo is not set up. Add the command under Gizmo > Sell time.' });
      if (!sl.path) return send(res, 200, { ok: false, error: 'Pick or type a command path first.' });
      const host = (cache.data && cache.data.hosts && cache.data.hosts[b.pc]) || {};
      const vars = { pc: b.pc ?? '', hostId: host.id ?? b.pc ?? '', hostName: host.name || '', minutes: b.minutes ?? '', seconds: (b.minutes || 0) * 60, username: b.username || '', productId: b.productId || sl.productId || '' };
      const fill = (t, enc) => String(t || '').replace(/\{(\w+)\}/g, (_, k) => (k in vars ? (enc ? encodeURIComponent(vars[k]) : vars[k]) : _));
      const url = g.baseUrl.replace(/\/+$/, '') + fill(sl.path, true);
      const sendBody = (sl.method || 'POST') === 'GET' ? '' : fill(sl.body).replace(/:\s*(?=[,}\]])/g, ': null');
      if (b.dryRun) {
        let valid = true; if (sendBody) { try { JSON.parse(sendBody); } catch { valid = false; } }
        return send(res, 200, { ok: true, dry: true, method: sl.method || 'POST', url, body: sendBody, jsonOk: valid });
      }
      try {
        const r = await gfetch(g, url, { method: sl.method || 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: (sl.method || 'POST') === 'GET' ? undefined : sendBody || undefined });
        const text = (await r.text()).slice(0, 2000);
        setTimeout(() => gizmoHosts(true), 1500);
        return send(res, 200, { ok: r.ok, status: r.status, reply: text, error: r.ok ? '' : `Gizmo replied ${r.status}` });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (u.pathname === '/api/gizmo/discover') {
      // uses what's typed in the form (even before Save); a blank password means the saved one
      const g = { ...settings().gizmo }, inc = req.method === 'POST' ? await body(req) : {};
      for (const k of ['baseUrl', 'username']) if (inc[k] != null && inc[k] !== '') g[k] = String(inc[k]).trim();
      if (inc.docsUrl != null) g.docsUrl = String(inc.docsUrl).trim(); // an emptied box means "no command list address"
      if (inc.docsUrl === '' && inc.baseUrl) g.docsUrl = '';
      if (inc.password) g.password = inc.password;
      const out = await discover(g); if (out.ok) lastDiscovery = out;
      // remember the token command so Save & connect can use it automatically if the plain login is refused
      if (out.ok && out.token && out.token.length) { const cur = readJSON(SETTINGS_FILE, {}); cur.gizmo = { ...(cur.gizmo || {}), tokenGuess: out.token[0].path }; writeJSON(SETTINGS_FILE, cur); }
      const { allEndpoints, ...slim } = out;
      return send(res, 200, slim);
    }
    if (u.pathname === '/api/gizmo/fields') {
      // what this Gizmo actually sends for each PC, plus best guesses for matching
      const g = { ...settings().gizmo }, inc = req.method === 'POST' ? await body(req) : {};
      if (inc.statusPath != null) g.statusPath = String(inc.statusPath).trim();
      try {
        const flats = await rawFlats(g, true);
        return send(res, 200, { ok: true, count: flats.length, fields: fieldSummary(flats), guess: guessRules(flats), rules: g.rules, statusError: flats._statusError || '' });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (u.pathname === '/api/gizmo/preview' && req.method === 'POST') {
      // how every PC would read with these rules (nothing is saved)
      const g = { ...settings().gizmo }, inc = await body(req);
      if (inc.statusPath != null) g.statusPath = String(inc.statusPath).trim();
      g.rules = inc.rules || null;
      try {
        const flats = await rawFlats(g);
        const rows = flats.map((f) => ({ n: hostNumber(f, g), ...readHost(f, g) })).filter((x) => x.n !== undefined).sort((a, b) => a.n - b.n);
        return send(res, 200, { ok: true, rows, unmapped: flats.length - rows.length,
          totals: { up: rows.filter((r) => r.up).length, down: rows.filter((r) => !r.up).length, inUse: rows.filter((r) => r.inUse).length, timed: rows.filter((r) => r.endsAt).length } });
      } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (u.pathname === '/api/gizmo/probe') {
      try { return send(res, 200, await probeStatus({ ...settings().gizmo })); } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
    if (u.pathname === '/api/gizmo/diagnostics') {
      // everything needed to see why PCs read wrong - passwords and tokens left out
      const g = { ...settings().gizmo }; const safe = { ...g }; delete safe.password; delete safe.hasPassword;
      const out = { app: 'AB Live GizSmart', made: new Date().toISOString(), settings: safe, lastHostsReply: cache.data ? { ok: cache.data.ok, error: cache.data.error, count: cache.data.count, inUse: cache.data.inUse, timed: cache.data.timed, down: cache.data.down } : null };
      try { const arr = await gizmoFetch(g); out.hostsRaw = arr.slice(0, 120); out.hostsTotal = arr.length; } catch (e) { out.hostsError = e.message; }
      try { if (g.statusPath && !/\{/.test(g.statusPath)) out.statusRaw = (await fetchList(g, g.statusPath, 'sessions')).slice(0, 60); } catch (e) { out.statusError = e.message; }
      try { const flats = await rawFlats(g, true); out.fields = fieldSummary(flats); out.guess = guessRules(flats); out.readAs = flats.map((f) => ({ n: hostNumber(f, g), ...readHost(f, g) })).slice(0, 120); } catch (e) { out.readError = e.message; }
      const disc = lastDiscovery || (g.docsUrl || g.baseUrl ? await discover(g).catch(() => null) : null);
      if (disc && disc.ok) out.commands = (disc.allEndpoints || []).map((e) => `${e.method} ${e.path}  ${e.summary || ''}${e.bodyFields && e.bodyFields.length ? '  body: ' + e.bodyFields.join(',') : ''}`);
      out.probe = lastProbe;
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="gizsmart-diagnostics-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json"`, 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(out, null, 2));
    }
    if (u.pathname === '/api/gizmo/raw') { // first two host records exactly as Gizmo sends them, for field mapping
      const g = settings().gizmo;
      try { const arr = await gizmoFetch(g); return send(res, 200, { ok: true, total: arr.length, sample: arr.slice(0, 3) }); }
      catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }

    let p = u.pathname === '/' || u.pathname === '/v2' ? '/v2.html' : u.pathname === '/v1' ? '/v1.html' : u.pathname === '/output' ? '/output.html' : u.pathname === '/wait' ? '/wait.html' : u.pathname;
    const f = path.normalize(path.join(PUB, p));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(res, 404, 'Not found', 'text/plain');
    return send(res, 200, fs.readFileSync(f), MIME[path.extname(f).toLowerCase()] || 'application/octet-stream');
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
};

function start({ dataDir = __dirname, port = 4848, host = '0.0.0.0' } = {}) {
  setDataDir(dataDir);
  return new Promise((ok, no) => {
    const srv = http.createServer(handler);
    srv.on('error', no);
    srv.listen(port, host, () => { schedulePoll(); ok({ server: srv, port: srv.address().port }); });
  });
}
module.exports = { start, setWebState, setPageSeller, setPageEnder, getWeb, saveWeb, knownPcs };

if (require.main === module) {
  const port = +process.env.PORT || 4848;
  start({ port }).then(() => {
    console.log(`\n  AB Live GizSmart running`);
    console.log(`  V2 (Modern):      http://localhost:${port}/v2`);
    console.log(`  V1 (Windows 98):  http://localhost:${port}/v1`);
    console.log(`  Output screen:    http://localhost:${port}/output\n`);
  });
}
