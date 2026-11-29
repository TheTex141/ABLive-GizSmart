// In-app updates from the GitHub Releases page (TheTex141/ABLive-GizSmart).
//
//  - Windows, installed with the installer: downloads the new version in the background (electron-updater) and
//    installs it when the app closes, or straight away with "Restart & update". Never restarts on its own, so an
//    update can't interrupt a live show.
//  - Windows portable .exe (it can't replace itself): says a new version is out and opens the right download
//    with one click.
//
// Checks when the app starts and every 6 hours; the version badge in the app (or Start > About in 98 mode) checks now.
const { app, shell, BrowserWindow } = require('electron');

const OWNER = 'TheTex141', REPO = 'ABLive-GizSmart';
const RELEASES = `https://github.com/${OWNER}/${REPO}/releases`;
const EVERY = 6 * 60 * 60 * 1000;

let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch (_) { /* not installed (dev) -> download mode */ }

const portable = !!process.env.PORTABLE_EXECUTABLE_FILE;
const canInstall = !!autoUpdater && app.isPackaged && process.platform === 'win32' && !portable;

const state = {
  current: app.getVersion(), latest: '', status: 'idle',   // idle | checking | none | available | downloading | ready | error
  mode: canInstall ? 'install' : 'download',                // install = updates itself, download = opens the download
  percent: 0, notes: '', page: RELEASES, asset: '', error: '', checkedAt: 0, kind: platformName()
};
let getSettings = () => ({}), log = () => {};

function platformName() {
  if (process.platform === 'darwin') return 'Mac';
  return portable ? 'Windows portable' : 'Windows';
}
function newer(a, b) {   // is version a newer than b?
  const pa = String(a).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}
function pickAsset(assets) {
  const names = assets.map(a => ({ name: a.name, url: a.browser_download_url }));
  const find = re => (names.find(a => re.test(a.name)) || {}).url;
  if (process.platform === 'darwin') return find(new RegExp(`mac-${process.arch === 'arm64' ? 'arm64' : 'x64'}\\.dmg$`)) || find(/\.dmg$/);
  if (portable) return find(/portable\.exe$/);
  return find(/win-x64\.exe$/) || find(/\.exe$/);
}
function set(patch) {
  Object.assign(state, patch);
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('update:changed', { ...state });
}

async function check({ manual = false } = {}) {
  if (['checking', 'downloading'].includes(state.status)) return { ...state };
  set({ status: 'checking', error: '' });
  try {
    const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AB-Live-GizSmart' }
    });
    if (!r.ok) throw new Error(r.status === 404 ? 'No releases published yet' : `GitHub answered ${r.status}`);
    const rel = await r.json();
    const latest = String(rel.tag_name || rel.name || '').replace(/^v/, '');
    const notes = String(rel.body || '').slice(0, 1500);
    if (!newer(latest, state.current)) { set({ status: 'none', latest, checkedAt: Date.now() }); return { ...state }; }
    set({ status: 'available', latest, notes, page: rel.html_url || RELEASES, asset: pickAsset(rel.assets || []) || '', checkedAt: Date.now() });
    log(`Update available: ${state.current} -> ${latest}`);
    if (state.mode === 'install' && (getSettings().autoDownload !== false || manual)) download();
  } catch (e) {
    set({ status: 'error', error: e.message || String(e), checkedAt: Date.now() });
  }
  return { ...state };
}

function download() {
  if (state.mode !== 'install') { open(); return; }
  if (state.status === 'downloading' || state.status === 'ready') return;
  set({ status: 'downloading', percent: 0 });
  autoUpdater.checkForUpdates()
    .then(res => { if (!res || !res.updateInfo || !newer(res.updateInfo.version, state.current)) throw new Error('The update files aren\'t on the release yet. Try again in a few minutes.'); return autoUpdater.downloadUpdate(); })
    .catch(e => set({ status: 'error', error: e.message || String(e) }));
}
function install() {
  if (state.status !== 'ready') return;
  log(`Installing ${state.latest} and restarting`);
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
}
function open() { shell.openExternal(state.asset || state.page || RELEASES); }

function init(opts = {}) {
  getSettings = opts.settings || getSettings;
  log = opts.log || log;
  if (canInstall) {
    autoUpdater.autoDownload = false;          // we start downloads ourselves (respecting the setting)
    autoUpdater.autoInstallOnAppQuit = true;   // a downloaded update installs when the app is closed
    autoUpdater.on('download-progress', p => set({ status: 'downloading', percent: Math.round(p.percent || 0) }));
    autoUpdater.on('update-downloaded', info => { set({ status: 'ready', percent: 100, latest: info.version || state.latest }); log(`Update ${state.latest} downloaded`); });
    autoUpdater.on('error', e => set({ status: 'error', error: (e && e.message) || String(e) }));
  }
  const auto = () => { if (getSettings().autoCheck !== false && app.isPackaged) check(); };
  setTimeout(auto, 8000);                      // let the app settle first
  setInterval(auto, EVERY);
}

module.exports = { init, check, download, install, open, getState: () => ({ ...state }) };
