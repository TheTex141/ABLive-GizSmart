// AB Live GizSmart — desktop app (Electron)
const { app, BrowserWindow, screen, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const srv = require('./server');
const { start } = srv;
const { GizmoWebDriver } = require('./gizmoweb-driver');
const updater = require('./updater');

let base, control, output, editor, gzWin = null, quitting = false;
const prefsFile = () => path.join(app.getPath('userData'), 'window.json');
const prefs = () => { try { return JSON.parse(fs.readFileSync(prefsFile(), 'utf8')); } catch { return {}; } };
const savePrefs = (p) => fs.writeFileSync(prefsFile(), JSON.stringify({ ...prefs(), ...p }, null, 2));

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (control) { if (control.isMinimized()) control.restore(); control.focus(); } });

// ---- Fit-to-window scaling --------------------------------------------------
// The control app and the layout designer were laid out for ~1440x900. When the window is
// bigger (maximised, full screen, a 4K screen) or smaller (a laptop), zoom the page so the
// whole layout fills the window at the same proportions. Ctrl + / Ctrl - / Ctrl 0 fine-tune it.
// Each window has its own session partition, because Chromium shares zoom between windows of the same site.
// The public output never zooms: it already sizes itself to its screen.
const BASE = { control: [1440, 900], editor: [1600, 900] };
function fitZoom(win, kind) {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize(), [bw, bh] = BASE[kind];
  const user = (prefs().uiScale || {})[kind] || 1;
  const f = Math.max(0.6, Math.min(3, Math.min(w / bw, h / bh) * user));
  win.webContents.setZoomFactor(Math.round(f * 20) / 20);
}
function wireWindow(win, kind) {
  const refit = () => fitZoom(win, kind);
  for (const ev of ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'restore']) win.on(ev, () => setTimeout(refit, 30));
  win.webContents.on('did-finish-load', refit);
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); return; }
    if (!input.control) return;
    const all = prefs().uiScale || {}, cur = all[kind] || 1;
    let next = null;
    if (input.key === '=' || input.key === '+') next = cur + 0.1;
    else if (input.key === '-') next = cur - 0.1;
    else if (input.key === '0') next = 1;
    if (next !== null) { e.preventDefault(); savePrefs({ uiScale: { ...all, [kind]: Math.max(0.5, Math.min(2, Math.round(next * 10) / 10)) } }); refit(); }
  });
}

function notify() { if (control && !control.isDestroyed()) control.webContents.send('output-changed'); }

function openControl() {
  const p = prefs();
  control = new BrowserWindow({
    width: p.w || 1440, height: p.h || 900, minWidth: 900, minHeight: 600, backgroundColor: '#090b10', title: 'AB Live GizSmart',
    icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: 'persist:control' },
  });
  if (p.maximized) control.maximize();
  wireWindow(control, 'control');
  control.on('maximize', () => savePrefs({ maximized: true })); control.on('unmaximize', () => savePrefs({ maximized: false }));
  control.loadURL(`${base}/${p.ui === 'v1' ? 'v1' : 'v2'}`);
  control.on('resize', () => { if (control.isMaximized() || control.isFullScreen()) return; const [w, h] = control.getSize(); savePrefs({ w, h }); });
  control.on('closed', () => { control = null; quitting = true; app.quit(); });
  control.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(base)) return { action: 'allow' };
    shell.openExternal(url); return { action: 'deny' };
  });
}

function openOutput(displayId) {
  const d = screen.getAllDisplays().find((x) => x.id === displayId) || screen.getAllDisplays().find((x) => x.id !== screen.getPrimaryDisplay().id) || screen.getPrimaryDisplay();
  if (output && !output.isDestroyed()) output.close();
  output = new BrowserWindow({
    x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height, frame: false, fullscreen: true, backgroundColor: '#000',
    title: 'AB Live GizSmart Output', skipTaskbar: false, icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: 'persist:output' },
  });
  output.webContents.on('did-finish-load', () => output && output.webContents.setZoomFactor(1));
  output.setMenu(null);
  output.loadURL(`${base}/output.html?locked=1`);
  output.webContents.on('before-input-event', (e, input) => { if (input.key === 'Escape' && input.type === 'keyDown' && input.shift) output.close(); });
  output.on('closed', () => { output = null; savePrefs({ outputOpen: false }); notify(); });
  savePrefs({ outputDisplay: d.id, outputOpen: true });
  notify();
}

function openEditor() {
  if (editor && !editor.isDestroyed()) return editor.focus();
  editor = new BrowserWindow({ width: 1600, height: 900, backgroundColor: '#000', title: 'Design output layout', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: 'persist:editor' } });
  editor.maximize();
  wireWindow(editor, 'editor');
  editor.loadURL(`${base}/output.html?edit=1`);
  editor.on('closed', () => (editor = null));
}

// ---- Gizmo admin web page (read PC boxes, replay selling clicks) -----------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let gzUrl = '', gzZoom = 1;
const gzAdapter = {
  eval: (js) => (gzWin && !gzWin.isDestroyed() ? gzWin.webContents.executeJavaScript(js, true) : Promise.reject(new Error('Gizmo window is closed'))),
  async click(x, y, o = {}) {
    const wc = gzWin.webContents, z = wc.getZoomFactor(), X = Math.round(x * z), Y = Math.round(y * z);
    const modifiers = [...(o.ctrl ? ['control'] : []), ...(o.shift ? ['shift'] : [])], button = o.button || 'left';
    wc.sendInputEvent({ type: 'mouseMove', x: X, y: Y, modifiers });
    await sleep(30);
    wc.sendInputEvent({ type: 'mouseDown', x: X, y: Y, button, clickCount: 1, modifiers });
    await sleep(50);
    wc.sendInputEvent({ type: 'mouseUp', x: X, y: Y, button, clickCount: 1, modifiers });
  },
  async insertText(t) { await gzWin.webContents.insertText(t); },
  async selectAll() { gzWin.webContents.selectAll(); await sleep(50); },
  async key(k) {
    const wc = gzWin.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: k });
    if (k === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: k });
  },
  async show(focus, focus2) {
    ensureGzWin();
    if (focus || focus2) { gzWin.show(); gzWin.focus(); } else if (!gzWin.isVisible()) gzWin.showInactive();
    await sleep(150);
  },
};
const gzDriver = new GizmoWebDriver({
  adapter: gzAdapter,
  agentSource: fs.readFileSync(path.join(__dirname, 'gizmo-agent.js'), 'utf8'),
  getWeb: () => srv.getWeb(),
  saveWeb: async (patch) => srv.saveWeb(patch),
  onState: (st) => srv.setWebState(st),
  known: () => { try { return srv.knownPcs(); } catch { return []; } },
});
function ensureGzWin() {
  if (gzWin && !gzWin.isDestroyed()) return gzWin;
  const w = srv.getWeb();
  gzWin = new BrowserWindow({ width: 1600, height: 1000, show: false, title: 'Gizmo - read by GizSmart', autoHideMenuBar: true, backgroundColor: '#1b2233',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { partition: 'persist:gizmoweb', backgroundThrottling: false, contextIsolation: true, sandbox: true } });
  gzWin.setMenu(null);
  const wc = gzWin.webContents;
  gzWin.on('close', (e) => { if (!quitting) { e.preventDefault(); gzWin.hide(); } });
  gzWin.on('page-title-updated', (e) => { e.preventDefault(); });
  wc.on('did-fail-load', (_, code, desc, url, isMain) => { if (isMain && code !== -3) gzDriver.pageFailed(desc, url); });
  wc.on('did-finish-load', () => { gzDriver.pageLoaded(); wc.setZoomFactor(gzZoom); });
  wc.setWindowOpenHandler(({ url }) => { wc.loadURL(url); return { action: 'deny' }; }); // keep pop-ups in this window
  gzZoom = +w.zoom || 1; gzUrl = w.url;
  if (w.url) gzWin.loadURL(w.url).catch(() => {});
  return gzWin;
}
// the Gizmo page may use the browser's own login box (HTTP auth)
app.on('login', (e, wc, details, auth, cb) => {
  if (!gzWin || gzWin.isDestroyed() || wc !== gzWin.webContents) return;
  const w = srv.getWeb(); if (!w.user) return;
  e.preventDefault(); cb(w.user, w.pass || '');
});
async function gzLoop() {
  try {
    const w = srv.getWeb();
    if (w.use || w.sellOn || (gzWin && !gzWin.isDestroyed())) {
      ensureGzWin();
      if (w.url && w.url !== gzUrl) { gzUrl = w.url; gzWin.loadURL(w.url).catch(() => {}); }
      if ((+w.zoom || 1) !== gzZoom) { gzZoom = +w.zoom || 1; gzWin.webContents.setZoomFactor(gzZoom); }
      if (!gzWin.webContents.isLoading()) await gzDriver.tick();
    }
  } catch (e) {}
  setTimeout(gzLoop, 2000);
}
srv.setPageEnder(async ({ pcs }) => {
  ensureGzWin();
  const wasVisible = gzWin.isVisible();
  const r = await gzDriver.end({ pcs });
  if (r.ok && !r.waiting && !wasVisible) setTimeout(() => gzWin && !gzWin.isDestroyed() && gzWin.hide(), 2500);
  return r;
});
srv.setPageSeller(async ({ pcs, minutes, name }) => {
  ensureGzWin();
  const wasVisible = gzWin.isVisible();
  const r = await gzDriver.sell({ pcs, minutes, name });
  if (r.ok && !r.waiting && !wasVisible) setTimeout(() => gzWin && !gzWin.isDestroyed() && gzWin.hide(), 2500);
  return r;
});
ipcMain.handle('gw', async (_, cmd, arg) => {
  const w = srv.getWeb();
  switch (cmd) {
    case 'status': return { app: true, open: !!(gzWin && !gzWin.isDestroyed() && gzWin.isVisible()), recording: !!gzDriver.recording, picking: gzDriver.picking || null, busy: gzDriver.busy };
    case 'show': ensureGzWin(); gzWin.show(); gzWin.focus(); return { ok: true };
    case 'hide': if (gzWin && !gzWin.isDestroyed()) gzWin.hide(); return { ok: true };
    case 'reload': ensureGzWin(); gzUrl = w.url; await gzWin.loadURL(w.url).catch(() => {}); return { ok: true };
    case 'pick': ensureGzWin(); return gzDriver.pick(arg);
    case 'cancelPick': await gzDriver.cancelPick(); return { ok: true };
    case 'recStart': ensureGzWin(); return gzDriver.recStart(arg);
    case 'recStop': { const r = await gzDriver.recStop(); if (r.steps && r.steps.length) srv.saveWeb({ [r.kind === 'end' ? 'endFlow' : 'flow']: r.steps }); if (control && !control.isDestroyed()) control.focus(); return r; }
    case 'recCount': return gzDriver.recCount();
    case 'sell': { ensureGzWin(); const r = await gzDriver.sell(arg || {}); return r; }
    case 'end': { ensureGzWin(); return gzDriver.end(arg || {}); }
    case 'snapshot': ensureGzWin(); return gzDriver.snapshot();
    default: return { ok: false, error: 'Unknown command' };
  }
});

ipcMain.handle('displays', () => {
  const prim = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d) => ({ id: d.id, bounds: d.bounds, primary: d.id === prim, label: d.label || '' }));
});
ipcMain.handle('output-open', (_, id) => openOutput(id));
ipcMain.handle('output-close', () => { if (output && !output.isDestroyed()) output.close(); });
ipcMain.handle('output-status', () => ({ open: !!(output && !output.isDestroyed()), displayId: prefs().outputDisplay ?? null }));
ipcMain.handle('output-edit', () => openEditor());
ipcMain.handle('set-ui', (_, ui) => { savePrefs({ ui }); control && control.loadURL(`${base}/${ui === 'v1' ? 'v1' : 'v2'}`); });
ipcMain.handle('toggle-fullscreen', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.setFullScreen(!w.isFullScreen()); });
ipcMain.handle('toggle-maximize', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.isMaximized() ? w.unmaximize() : w.maximize(); });
ipcMain.handle('minimize', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.minimize(); });
ipcMain.handle('close-self', (e) => { const w = BrowserWindow.fromWebContents(e.sender); w && w !== control && w.close(); });

// ---- in-app updates (see updater.js); settings live in window.json under "updates" ----
ipcMain.handle('update:state', () => updater.getState());
ipcMain.handle('update:check', () => updater.check({ manual: true }));
ipcMain.handle('update:download', () => updater.download());
ipcMain.handle('update:install', () => updater.install());
ipcMain.handle('update:open', () => updater.open());
ipcMain.handle('update:settings', (_, patch) => { if (patch && typeof patch === 'object') savePrefs({ updates: { ...(prefs().updates || {}), ...patch } }); return { autoCheck: true, autoDownload: true, ...(prefs().updates || {}) }; });

app.whenReady().then(async () => {
  updater.init({ settings: () => prefs().updates || {}, log: (m) => console.log('[update]', m) });
  // Windows: no menu bar. Mac: the standard app / edit / window menus, so Cmd+Q, Cmd+C / V and Cmd+W work.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  let r;
  try { r = await start({ dataDir: app.getPath('userData'), port: 4848 }); }
  catch { r = await start({ dataDir: app.getPath('userData'), port: 0 }); } // 4848 busy: pick any free port
  base = `http://127.0.0.1:${r.port}`;
  openControl();
  const p = prefs();
  if (p.outputOpen && screen.getAllDisplays().some((d) => d.id === p.outputDisplay)) openOutput(p.outputDisplay);
  screen.on('display-removed', notify); screen.on('display-added', notify);
  setTimeout(gzLoop, 1500);
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => app.quit());
