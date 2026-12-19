// In-app updates from the GitHub Releases page (TheTex141/ABLive-GizSmart), the same way RouteBridge does it.
//
// The app downloads the right file itself (so macOS doesn't quarantine it), then installs it:
//  - Mac:               swaps the new app into place from the universal .dmg and reopens it
//  - Windows installed: runs the new installer silently and reopens the app
//  - Windows portable:  replaces the .exe and starts the new one
// Nothing ever restarts on its own: a downloaded update installs with "Restart & update", or quietly when you close
// the app (Updates panel). Checks when the app starts and every 6 hours; the version badge checks now.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, shell, BrowserWindow, net, powerMonitor } = require('electron');
const files = require('./update-install');

const OWNER = 'TheTex141', REPO = 'ABLive-GizSmart';
const RELEASES = `https://github.com/${OWNER}/${REPO}/releases`;
const EVERY = 6 * 60 * 60 * 1000;
const get = (u, o) => (net && net.fetch ? net.fetch(u, o) : fetch(u, o));

function flavour(platform = process.platform, env = process.env) {
  if (platform === 'darwin') return 'mac';
  if (platform === 'win32') return env.PORTABLE_EXECUTABLE_FILE ? 'win-portable' : 'win';
  return 'other';
}
const FL = flavour();
const KIND = { mac: 'Mac', win: 'Windows', 'win-portable': 'Windows portable', other: 'this' }[FL];
const canInstall = app.isPackaged && FL !== 'other';

const state = {
  current: app.getVersion(), latest: '', status: 'idle',   // idle | checking | none | available | downloading | ready | error
  mode: canInstall ? 'install' : 'download',                // install = updates itself, download = opens the download
  percent: 0, notes: '', page: RELEASES, asset: '', error: '', checkedAt: 0, kind: KIND
};
let getSettings = () => ({}), log = () => {}, beforeQuit = () => {};
let info = null, file = '', busy = false;

function parseVer(v) {
  const m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  return m ? { nums: [+m[1], +m[2], +m[3]], pre: m[4] || '' } : null;
}
function isNewer(a, b) {   // is b newer than a?
  const A = parseVer(a), B = parseVer(b);
  if (!A || !B) return false;
  for (let i = 0; i < 3; i++) if (A.nums[i] !== B.nums[i]) return B.nums[i] > A.nums[i];
  return !!(A.pre && !B.pre);
}
function pickAsset(assets, fl = FL) {
  const pats = {
    mac: [/mac-universal\.dmg$/i, new RegExp(`mac-${process.arch === 'arm64' ? 'arm64' : 'x64'}\\.dmg$`, 'i'), /\.dmg$/i],
    win: [/win-x64\.exe$/i], 'win-portable': [/win-portable\.exe$/i]
  }[fl] || [];
  for (const re of pats) { const a = (assets || []).find(x => re.test(x.name)); if (a) return { name: a.name, url: a.browser_download_url, size: a.size, sha256: (String(a.digest || '').match(/^sha256:([0-9a-f]{64})$/i) || [])[1] || null }; }
  return null;
}
function set(patch) {
  Object.assign(state, patch);
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('update:changed', { ...state });
}

async function check({ manual = false } = {}) {
  if (['checking', 'downloading'].includes(state.status)) return { ...state };
  if (state.status === 'ready') return { ...state };
  set({ status: 'checking', error: '' });
  try {
    const r = await get(`https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AB-Live-GizSmart' }, cache: 'no-store'
    });
    if (!r.ok) throw new Error(r.status === 404 ? 'No releases published yet' : `GitHub answered ${r.status}`);
    const rel = await r.json();
    const latest = String(rel.tag_name || '').replace(/^v/i, '');
    if (!isNewer(state.current, latest)) { set({ status: 'none', latest, checkedAt: Date.now() }); return { ...state }; }
    info = { latest, asset: pickAsset(rel.assets), page: rel.html_url || RELEASES };
    set({ status: 'available', latest, notes: String(rel.body || '').slice(0, 1500), page: info.page, asset: info.asset ? info.asset.url : '', checkedAt: Date.now() });
    log(`Update available: ${state.current} -> ${latest}`);
    if (state.mode === 'install' && info.asset && (getSettings().autoDownload !== false || manual)) download();
  } catch (e) {
    set({ status: 'error', error: e.message || String(e), checkedAt: Date.now() });
  }
  return { ...state };
}

async function download() {
  if (state.mode !== 'install' || !info || !info.asset) { open(); return; }
  if (busy || state.status === 'ready') return;
  busy = true;
  set({ status: 'downloading', percent: 0 });
  const dest = path.join(os.tmpdir(), info.asset.name.replace(/[^\w.\-]+/g, '_'));
  try {
    const res = await get(info.asset.url, { redirect: 'follow', cache: 'no-store' });
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
    const total = Number(res.headers.get('content-length')) || info.asset.size || 0;
    const out = fs.createWriteStream(dest);
    const reader = res.body.getReader();
    let got = 0, last = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        if (!out.write(Buffer.from(value))) await new Promise(r => out.once('drain', r));
        if (total && Date.now() - last > 250) { last = Date.now(); set({ percent: Math.min(99, Math.round(got / total * 100)) }); }
      }
    } finally { await new Promise(r => out.end(r)); }
    if (total && got !== total) throw new Error('The download was incomplete. Try again.');
    if (!files.verify(dest, info.asset)) throw new Error('The download was damaged. Try again.');
    file = dest;
    set({ status: 'ready', percent: 100 });
    log(`Update ${state.latest} downloaded`);
  } catch (e) {
    try { fs.unlinkSync(dest); } catch (_) {}
    set({ status: 'error', error: e.message || String(e) });
  } finally { busy = false; }
}

// Start the installer. relaunch=false when the app is just being closed.
function runInstaller(relaunch) {
  const why = files.blocked(app, FL); if (why) return { mode: 'manual', reason: why };
  return files.install(file, app, FL, relaunch);
}

let installing = false;
function install() {
  if (state.status !== 'ready' || installing) return { ...state };
  const r = runInstaller(true);
  if (r.mode === 'restart') {
    installing = true;
    log(`Installing ${state.latest} and restarting`);
    beforeQuit();
    setTimeout(() => app.quit(), 300);
  } else {
    shell.openPath(file);
    set({ status: 'error', error: r.reason || 'Open the downloaded file to finish the update.' });
  }
  return { ...state };
}
function open() { shell.openExternal(state.asset || state.page || RELEASES); }

function init(opts = {}) {
  getSettings = opts.settings || getSettings;
  log = opts.log || log;
  beforeQuit = opts.beforeQuit || beforeQuit;
  // A downloaded update installs quietly when the app is closed (unless turned off).
  app.on('will-quit', () => {
    if (installing || state.status !== 'ready' || getSettings().installOnQuit === false) return;
    installing = true;
    try { runInstaller(false); log(`Installing ${state.latest} on quit`); } catch (_) {}
  });
  app.whenReady().then(() => powerMonitor.on('shutdown', () => { installing = true; }));   // never start replacing files while the computer turns off
  const auto = () => { if (getSettings().autoCheck !== false && app.isPackaged) check(); };
  setTimeout(auto, 8000);                      // let the app settle first
  setInterval(auto, EVERY);
}

module.exports = { init, check, download, install, open, getState: () => ({ ...state }), isNewer, pickAsset, flavour };
