const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  displays: () => ipcRenderer.invoke('displays'),
  openOutput: (id) => ipcRenderer.invoke('output-open', id),
  closeOutput: () => ipcRenderer.invoke('output-close'),
  outputStatus: () => ipcRenderer.invoke('output-status'),
  editOutput: () => ipcRenderer.invoke('output-edit'),
  setUI: (ui) => ipcRenderer.invoke('set-ui', ui),
  closeSelf: () => ipcRenderer.invoke('close-self'),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  toggleMaximize: () => ipcRenderer.invoke('toggle-maximize'),
  minimize: () => ipcRenderer.invoke('minimize'),
  gw: (cmd, arg) => ipcRenderer.invoke('gw', cmd, arg),
  onOutputChanged: (fn) => ipcRenderer.on('output-changed', () => fn()),
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    open: () => ipcRenderer.invoke('update:open'),
    settings: (patch) => ipcRenderer.invoke('update:settings', patch),
    onChange: (fn) => ipcRenderer.on('update:changed', (_, st) => fn(st)),
  },
});
