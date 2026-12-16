const { contextBridge, ipcRenderer } = require('electron');

const desktopApi = {
  isDesktop: true,
  setBrandIcon: (dataUrl) => ipcRenderer.invoke('brand:set-icon', dataUrl),
  getOverview: () => ipcRenderer.invoke('pc:overview'),
  getRoots: () => ipcRenderer.invoke('pc:roots'),
  getQuickStatus: () => ipcRenderer.invoke('pc:quick-status'),
  chooseFolder: () => ipcRenderer.invoke('pc:choose-folder'),
  listFolder: (target) => ipcRenderer.invoke('pc:list-folder', target),
  openPath: (target) => ipcRenderer.invoke('pc:open-path', target),
  scanJunk: () => ipcRenderer.invoke('pc:scan-junk'),
  cleanJunk: (ids) => ipcRenderer.invoke('pc:clean-junk', ids),
  searchFiles: (payload) => ipcRenderer.invoke('pc:search-files', payload),
  backup: {
    list: () => ipcRenderer.invoke('bk:list'),
    create: (payload) => ipcRenderer.invoke('bk:create', payload),
    read: (id) => ipcRenderer.invoke('bk:read', id),
    export: (snapshot) => ipcRenderer.invoke('bk:export', snapshot),
    importFile: () => ipcRenderer.invoke('bk:import'),
    openFolder: () => ipcRenderer.invoke('bk:open-folder'),
  },
  onCommand: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload || {});
    ipcRenderer.on('butler:command', listener);
    return () => ipcRenderer.removeListener('butler:command', listener);
  },
};

contextBridge.exposeInMainWorld('adsopcDesktop', desktopApi);
contextBridge.exposeInMainWorld('nowopcDesktop', desktopApi);
