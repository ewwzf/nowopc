const { app, BrowserWindow, Menu, Tray, nativeImage, globalShortcut, shell, screen, dialog, ipcMain } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const { prepareContent, migrateLegacyStorage } = require('./updater');
const { registerComputerHandlers } = require('./computer');
const { registerBackupHandlers } = require('./backup');
const { startAISyncServer } = require('./sync/service');

let APP_URL = pathToFileURL(path.join(__dirname, 'app', 'index.html')).toString();
let contentVersion = '';
let mainWindowCreated = false;
const SMOKE_TEST = process.env.ADSOPC_SMOKE === '1' || process.argv.includes('--smoke');
const SMOKE_VIEW_ARG = process.argv.find((arg) => arg.startsWith('--smoke-view='));
const SMOKE_VIEW = SMOKE_VIEW_ARG ? SMOKE_VIEW_ARG.split('=')[1] : (process.env.ADSOPC_SMOKE_VIEW || 'overview');
const SMOKE_SHOT_ARG = process.argv.find((arg) => arg.startsWith('--smoke-shot='));
const SMOKE_SHOT = process.env.ADSOPC_SMOKE_SHOT || (SMOKE_SHOT_ARG ? SMOKE_SHOT_ARG.split('=')[1] : '');
const SMOKE_WIDTH_ARG = process.argv.find((arg) => arg.startsWith('--smoke-width='));
const SMOKE_WIDTH = Number(process.env.ADSOPC_SMOKE_WIDTH || (SMOKE_WIDTH_ARG ? SMOKE_WIDTH_ARG.split('=')[1] : 0)) || 0;
const SMOKE_CLEAN = process.env.ADSOPC_SMOKE_CLEAN || '';
const HOTKEY = 'CommandOrControl+Alt+Space';
const STARTUP = process.argv.includes('--startup');

app.setName('adsopc');
if (process.env.NOWOPC_USER_DATA) app.setPath('userData', path.resolve(process.env.NOWOPC_USER_DATA));

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  let mainWindow = null;
  let tray = null;
  let isQuitting = false;
  let trayHintShown = false;
  let aiSyncServer = null;

  function sendCommand(payload) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const fire = () => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('butler:command', payload);
    };
    if (mainWindow.webContents.isLoadingMainFrame()) mainWindow.webContents.once('did-finish-load', fire);
    else fire();
  }

  function showMainWindow(view = 'today', focusTask = false) {
    if (!mainWindow || mainWindow.isDestroyed()) createWindow();
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    sendCommand({ view, focusTask });
  }

  function toggleMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) {
      showMainWindow('today');
      return;
    }
    if (mainWindow.isVisible() && !mainWindow.isMinimized()) {
      mainWindow.hide();
    } else {
      showMainWindow();
    }
  }

  let updateCheckPromise = null;

  async function checkContentUpdate(manual = true) {
    if (updateCheckPromise) return updateCheckPromise;
    updateCheckPromise = (async () => {
      try {
        const result = await prepareContent();
        if (result?.updated) {
          contentVersion = result.version;
          rebuildTrayMenu();
          const answer = await dialog.showMessageBox({
            type: 'info',
            title: 'NOWOPC 内容更新',
            message: `内容版本 ${result.version} 已下载`,
            detail: '重启 NOWOPC 后使用新内容。当前窗口仍可继续使用。',
            buttons: ['立即重启', '稍后'],
            defaultId: 0,
            cancelId: 1,
            noLink: true,
          });
          if (answer.response === 0) {
            app.relaunch();
            app.exit(0);
          }
          return result;
        }
        if (manual) {
          await dialog.showMessageBox({
            type: result?.error ? 'warning' : 'info',
            title: 'NOWOPC 内容更新',
            message: result?.error ? '更新检查失败' : '当前已是最新内容',
            detail: result?.error || `内容版本 ${result?.version || contentVersion || app.getVersion()}，无需更新。`,
            buttons: ['知道了'],
            noLink: true,
          });
        }
        return result;
      } finally {
        updateCheckPromise = null;
      }
    })();
    return updateCheckPromise;
  }

  function createTray() {
    if (tray) return;
    let icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.ico'));
    if (icon.isEmpty()) icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png'));
    tray = new Tray(icon);
    tray.setToolTip('NOWOPC · 私人经营工作台');
    tray.on('click', toggleMainWindow);
    tray.on('double-click', () => showMainWindow('today'));
    rebuildTrayMenu();
  }

  function setBrandIcon(dataUrl) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return false;
    const image = nativeImage.createFromDataURL(dataUrl);
    if (!image || image.isEmpty()) return false;
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setIcon(image);
    if (tray) tray.setImage(image.resize({ width: 16, height: 16 }));
    return true;
  }

  ipcMain.handle('brand:set-icon', (_event, dataUrl) => setBrandIcon(dataUrl));

  function rebuildTrayMenu() {
    if (!tray) return;
    const login = app.getLoginItemSettings();
    const canAutoLaunch = app.isPackaged;
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开 NOWOPC 工作台', click: () => showMainWindow('today') },
      { label: '今日管家', click: () => showMainWindow('today', true) },
      { label: '本地搜索', click: () => showMainWindow('finder', true) },
      { label: '数据备份', click: () => showMainWindow('backup') },
      { label: '电脑管理', click: () => showMainWindow('pc') },
      { type: 'separator' },
      { label: `内容版本 ${contentVersion || app.getVersion()}`, enabled: false },
      { label: '检查内容更新', click: () => checkContentUpdate(true) },
      { type: 'separator' },
      {
        label: canAutoLaunch ? '开机自启' : '开机自启（安装后可用）',
        type: 'checkbox',
        checked: !!login.openAtLogin,
        enabled: canAutoLaunch,
        click: (item) => {
          app.setLoginItemSettings({
            openAtLogin: !!item.checked,
            path: process.execPath,
            args: process.platform === 'win32' ? ['--startup'] : [],
          });
          rebuildTrayMenu();
        },
      },
      { type: 'separator' },
      { label: '退出 NOWOPC', click: () => app.quit() },
    ]));
  }

  function createWindow() {
    const workArea = screen.getPrimaryDisplay().workAreaSize;
    const winWidth = SMOKE_WIDTH || Math.min(1440, Math.max(960, workArea.width - 40));
    const winHeight = SMOKE_WIDTH ? 820 : Math.min(920, Math.max(640, workArea.height - 40));
    mainWindow = new BrowserWindow({
      width: winWidth,
      height: winHeight,
      minWidth: 960,
      minHeight: 640,
      center: true,
      show: false,
      backgroundColor: '#f4f7fb',
      title: 'NOWOPC · 私人经营工作台',
      icon: path.join(__dirname, 'build', 'icon.ico'),
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        partition: 'persist:adsopc',
      },
    });

    Menu.setApplicationMenu(null);

    if (SMOKE_TEST) {
      mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
        if (level >= 2) console.log('RENDERER_CONSOLE', message, sourceId || '', line || '');
      });
    }

    mainWindow.once('ready-to-show', () => {
      if (!SMOKE_TEST && !STARTUP) mainWindow.show();
    });

    mainWindow.on('close', (event) => {
      if (isQuitting || !tray) return;
      event.preventDefault();
      mainWindow.hide();
      if (!trayHintShown && !SMOKE_TEST && tray) {
        trayHintShown = true;
        try {
          tray.displayBalloon({
            title: 'NOWOPC 还在运行',
            content: '窗口已收到托盘。用 Ctrl+Alt+Space 随时唤起，托盘菜单可以退出。',
          });
        } catch {
          // Notification balloons are optional on older Windows versions.
        }
      }
    });

    mainWindow.webContents.on('page-title-updated', (event, title) => {
      event.preventDefault();
      mainWindow.setTitle(title || 'NOWOPC · 私人经营工作台');
    });

    mainWindow.loadURL(`${APP_URL}#${SMOKE_VIEW}`);

    // Keep navigation inside the local workbench. Open real web links in the
    // user's default browser instead of replacing the app shell.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });

    mainWindow.webContents.on('will-navigate', (event, url) => {
      if (url.startsWith(`${APP_URL}#`) || url === APP_URL) return;
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    });

    if (SMOKE_TEST) {
      mainWindow.webContents.once('did-finish-load', async () => {
        try {
          // Smoke runs against a throwaway profile; unlock the local gate so the
          // visual checks can inspect the real workbench instead of the lock screen.
          await mainWindow.webContents.executeJavaScript(`(()=>{try{document.body.classList.remove('is-locked');if(typeof unlockApp==='function')unlockApp();document.querySelector('#lockForm')?.reset();}catch(e){}})();`);
          await new Promise((resolve) => setTimeout(resolve, 250));
          if (SMOKE_SHOT && !mainWindow.isVisible()) mainWindow.showInactive();
          await new Promise((resolve) => setTimeout(resolve, 300));
          const result = await mainWindow.webContents.executeJavaScript(`(async () => {
            const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
            const smokeClean = ${JSON.stringify(SMOKE_CLEAN)};
            if (location.hash === '#pc') {
              for (let i = 0; i < 80; i += 1) {
                if (document.querySelector('.pc-desktop-only') || document.querySelector('.pc-disk')) break;
                await wait(250);
              }
            }
            if (['#finder', '#backup', '#today'].includes(location.hash)) await wait(900);
            let apiProbe = null;
            if (location.hash === '#pc') {
              apiProbe = await (async () => {
                const api = window.adsopcDesktop;
                const out = {};
                let started = performance.now();
                try {
                  const overview = await api.getOverview();
                  out.overviewMs = Math.round(performance.now() - started);
                  out.disks = overview.disks.length;
                  out.folders = overview.folders.length;
                  out.host = overview.host;
                  started = performance.now();
                  const folder = await api.listFolder(overview.home);
                  out.folderMs = Math.round(performance.now() - started);
                  out.folderItems = folder.items.length;
                  started = performance.now();
                  const junk = await api.scanJunk();
                  out.junkMs = Math.round(performance.now() - started);
                  out.junkCategories = junk.categories.map((c) => c.id + ':' + c.count);
                } catch (error) {
                  out.error = error?.message || String(error);
                }
                return out;
              })();
            }
            const interactions = {};
            if (location.hash === '#pc') {
              const quick = document.querySelector('[data-pc-quick]');
              if (quick) {
                quick.click();
                await wait(700);
                interactions.folderPath = document.querySelector('.pc-path span')?.innerText || '';
              }
              const cleanButtonBefore = document.querySelector('[data-pc-action="clean"]');
              interactions.cleanDisabledBefore = !!cleanButtonBefore?.disabled;
              const tempCheckbox = document.querySelector('[data-pc-junk="temp"]');
              if (tempCheckbox) {
                tempCheckbox.checked = true;
                tempCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
                await wait(400);
              }
              const cleanButton = document.querySelector('[data-pc-action="clean"]');
              if (cleanButton) {
                interactions.cleanDisabled = cleanButton.disabled;
                cleanButton.click();
                await wait(250);
                interactions.cleanModal = document.querySelector('.modal-head h2')?.innerText || '';
                document.querySelector('[data-close-modal]')?.click();
                await wait(150);
              }
            }
            if (smokeClean) {
              try {
                interactions.cleanResult = await window.adsopcDesktop.cleanJunk([smokeClean]);
                const junkAfter = await window.adsopcDesktop.scanJunk();
                interactions.junkAfter = junkAfter.categories.map((c) => c.id + ':' + c.count);
              } catch (error) {
                interactions.cleanError = error?.message || String(error);
              }
            }
            if (location.hash === '#finder') {
              const input = document.querySelector('#finderQuery');
              const form = document.querySelector('#finderForm');
              if (input && form) {
                input.value = 'nowopc';
                input.dispatchEvent(new Event('input', { bubbles: true }));
                form.requestSubmit();
                await wait(2500);
                interactions.finderRows = document.querySelectorAll('.finder-result-row').length;
                interactions.finderStats = document.querySelector('.finder-stats')?.innerText || '';
                interactions.finderEmpty = document.querySelector('.finder-empty')?.innerText || '';
              }
            }
            return {
              title: document.title,
              hash: location.hash,
              locked: document.body.classList.contains('is-locked'),
              navItems: document.querySelectorAll('[data-nav]').length,
              assetCount: document.querySelector('[data-nav="assets"] .nav-count')?.innerText || '',
              desktopApi: typeof window.adsopcDesktop?.getOverview === 'function',
              pcNav: !!document.querySelector('[data-nav="pc"]'),
              pcLayout: !!document.querySelector('.pc-layout'),
              pcOnly: !!document.querySelector('.pc-desktop-only'),
              pcKpis: Array.from(document.querySelectorAll('.pc-kpis .kpi-val strong')).map((el) => el.innerText),
              pcJunkRows: document.querySelectorAll('.pc-junk-row').length,
              pcFolders: document.querySelectorAll('.pc-folder').length,
              pcFiles: document.querySelectorAll('.pc-file-row').length,
              pcDiskCards: document.querySelectorAll('.pc-disk').length,
              pcLoadingText: document.querySelector('.pc-loading')?.innerText || '',
              apiProbe,
              interactions,
              localStorageOK: (() => { try { localStorage.setItem('__adsopc_smoke__','ok'); return localStorage.getItem('__adsopc_smoke__') === 'ok'; } catch (e) { return false; } })(),
              bodyText: document.body.innerText.slice(0, 80)
            };
          })()`);
          console.log('SMOKE_RESULT ' + JSON.stringify(result));
          if (process.env.ADSOPC_SMOKE_SCROLL) {
            const scrollTop = Number(process.env.ADSOPC_SMOKE_SCROLL || 0);
            await mainWindow.webContents.executeJavaScript(`window.scrollTo(0, ${Number.isFinite(scrollTop) ? scrollTop : 0})`);
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          if (SMOKE_SHOT) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            const image = await mainWindow.webContents.capturePage();
            require('fs').writeFileSync(SMOKE_SHOT, image.toPNG());
          }
          setTimeout(() => app.quit(), 250);
        } catch (error) {
          console.error('SMOKE_ERROR', error);
          app.exit(1);
        }
      });
    }

    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  }

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.nowopc.desktop');
    registerComputerHandlers({ getWindow: () => mainWindow });
    registerBackupHandlers({ getWindow: () => mainWindow });
    const aiSyncPort = Number(process.env.NOWOPC_AI_SYNC_PORT || 8765) || 8765;
    try {
      aiSyncServer = await startAISyncServer({
        dataDir: app.getPath('userData'),
        port: aiSyncPort,
        logger: console,
        version: app.getVersion(),
      });
      console.log(`AI_SYNC_SERVER_READY ${aiSyncServer.url} config=${aiSyncServer.configPath}`);
    } catch (error) {
      if (error?.code === 'EADDRINUSE') {
        console.warn(`AI_SYNC_PORT_IN_USE ${aiSyncPort}（可能已有同步服务在运行）`);
      } else {
        console.error('AI_SYNC_START_FAILED', error?.message || error);
      }
    }
    try {
      const content = await prepareContent();
      APP_URL = pathToFileURL(content.path).toString();
      contentVersion = content.version;
      console.log(`NOWOPC_CONTENT_VERSION ${content.version} source=${content.source} updated=${!!content.updated} checked=${!!content.checked}`);
      if (!SMOKE_TEST || process.env.NOWOPC_MIGRATION_TEST === '1') await migrateLegacyStorage();
    } catch (error) {
      console.error('NOWOPC_CONTENT_PREPARE_FAILED', error);
      contentVersion = app.getVersion();
    }
    createWindow();
    mainWindowCreated = true;
    try {
      createTray();
    } catch (error) {
      console.error('TRAY_FAILED', error);
      tray = null;
    }
    const shortcutOK = globalShortcut.register(HOTKEY, () => showMainWindow('today', true));
    if (!shortcutOK) console.warn('GLOBAL_SHORTCUT_FAILED', HOTKEY);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      showMainWindow('today');
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    if (aiSyncServer) {
      const instance = aiSyncServer;
      aiSyncServer = null;
      instance.close().catch(() => {});
    }
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });

  app.on('second-instance', () => {
    showMainWindow('today');
  });

  app.on('window-all-closed', () => {
    // Keep the process alive in the tray. Quitting is explicit via the tray menu.
    if (mainWindowCreated && !tray && process.platform !== 'darwin') app.quit();
  });
}

