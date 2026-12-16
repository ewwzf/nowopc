const { app, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { searchFiles } = require('./search');

const APP_URL = pathToFileURL(path.join(__dirname, 'app', 'index.html')).toString();
const DAY = 24 * 60 * 60 * 1000;
const TEMP_MAX_AGE = 7 * DAY;
const DOWNLOAD_MAX_AGE = 30 * DAY;
const INSTALLER_EXTENSIONS = new Set(['.exe', '.msi', '.msix', '.zip', '.7z', '.rar', '.iso']);
const JUNK_IDS = new Set(['temp', 'crash', 'downloads']);
const SKIP_NAMES = new Set(['$Recycle.Bin', 'System Volume Information', '.git', 'node_modules']);

let getWindow = () => null;
let overviewCache = null;

function localAppData() {
  return process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
}

function safeAppPath(name, fallback) {
  try {
    return app.getPath(name);
  } catch {
    return fallback;
  }
}

function isWithin(root, target) {
  const rootPath = path.resolve(root);
  const targetPath = path.resolve(target);
  const relative = path.relative(rootPath, targetPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function assertSender(event) {
  const senderUrl = event.senderFrame && event.senderFrame.url;
  if (!senderUrl || !senderUrl.startsWith(APP_URL)) {
    throw new Error('拒绝来自未知页面的请求');
  }
}

function assertFolderPath(target) {
  if (typeof target !== 'string' || !path.isAbsolute(target) || target.length > 4096) {
    throw new Error('文件夹路径无效');
  }
}

async function folderStat(root, limit = 6000) {
  const state = { bytes: 0, files: 0, dirs: 0, visited: 0, truncated: false };
  async function walk(dir) {
    if (state.visited >= limit) {
      state.truncated = true;
      return;
    }
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (state.visited >= limit) {
        state.truncated = true;
        return;
      }
      if (SKIP_NAMES.has(entry.name) || entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        state.dirs += 1;
        state.visited += 1;
        await walk(full);
      } else if (entry.isFile()) {
        state.visited += 1;
        try {
          const stat = await fsp.stat(full);
          state.bytes += stat.size;
          state.files += 1;
        } catch {
          // A file can disappear or be locked while scanning. Skip it.
        }
      }
    }
  }
  await walk(root);
  return state;
}

function diskList() {
  const result = [];
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = `${letter}:\\`;
    if (!fs.existsSync(root)) continue;
    try {
      const stat = fs.statfsSync(root);
      const total = Number(stat.bsize) * Number(stat.blocks);
      const free = Number(stat.bsize) * Number(stat.bavail);
      if (total <= 0) continue;
      result.push({
        letter,
        root,
        total,
        free,
        used: Math.max(0, total - free),
        usedPct: Math.max(0, Math.min(100, Math.round((1 - free / total) * 100))),
      });
    } catch {
      // A drive may be removable, disconnected, or inaccessible. Skip it.
    }
  }
  return result;
}

async function getOverview() {
  if (overviewCache && Date.now() - overviewCache.at < 30_000) {
    return overviewCache.value;
  }

  const folders = [
    { key: 'desktop', label: '桌面', icon: 'grid', path: safeAppPath('desktop', path.join(os.homedir(), 'Desktop')) },
    { key: 'downloads', label: '下载', icon: 'download', path: safeAppPath('downloads', path.join(os.homedir(), 'Downloads')) },
    { key: 'documents', label: '文档', icon: 'folder', path: safeAppPath('documents', path.join(os.homedir(), 'Documents')) },
    { key: 'pictures', label: '图片', icon: 'image', path: safeAppPath('pictures', path.join(os.homedir(), 'Pictures')) },
    { key: 'videos', label: '视频', icon: 'video', path: safeAppPath('videos', path.join(os.homedir(), 'Videos')) },
    { key: 'music', label: '音乐', icon: 'music', path: safeAppPath('music', path.join(os.homedir(), 'Music')) },
  ];

  const folderRows = [];
  for (const folder of folders) {
    if (!folder.path || !fs.existsSync(folder.path)) {
      folderRows.push({ ...folder, exists: false, bytes: 0, files: 0, dirs: 0, truncated: false });
      continue;
    }
    const stats = await folderStat(folder.path);
    folderRows.push({ ...folder, exists: true, ...stats });
  }

  const value = {
    user: os.userInfo().username,
    host: os.hostname(),
    platform: process.platform,
    release: os.release(),
    arch: process.arch,
    cpu: os.cpus()[0] ? os.cpus()[0].model : '未知处理器',
    memory: { total: os.totalmem(), free: os.freemem(), used: os.totalmem() - os.freemem() },
    home: os.homedir(),
    temp: os.tmpdir(),
    disks: diskList(),
    folders: folderRows,
    generatedAt: Date.now(),
  };
  overviewCache = { at: Date.now(), value };
  return value;
}

async function walkFiles(root, visit, limit = 15000) {
  let count = 0;
  async function walk(dir) {
    if (count >= limit) return;
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (count >= limit) return;
      if (entry.isSymbolicLink() || SKIP_NAMES.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        count += 1;
        await visit(full, entry);
      }
    }
  }
  await walk(root);
  return count;
}

async function scanTemp() {
  const root = os.tmpdir();
  const cutoff = Date.now() - TEMP_MAX_AGE;
  let bytes = 0;
  let count = 0;
  await walkFiles(root, async (full) => {
    try {
      const stat = await fsp.stat(full);
      if (stat.isFile() && stat.mtimeMs < cutoff) {
        bytes += stat.size;
        count += 1;
      }
    } catch {
      // Locked file: ignore it.
    }
  });
  return { id: 'temp', label: '临时文件', root, bytes, count, permanent: true };
}

async function scanCrash() {
  const root = path.join(localAppData(), 'CrashDumps');
  let bytes = 0;
  let count = 0;
  try {
    const entries = await fsp.readdir(root, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.dmp')) continue;
      try {
        const stat = await fsp.stat(path.join(root, entry.name));
        bytes += stat.size;
        count += 1;
      } catch {
        // Ignore files that disappear during the scan.
      }
    }
  } catch {
    // The folder does not exist on this machine.
  }
  return { id: 'crash', label: '崩溃转储', root, bytes, count, permanent: true };
}

async function scanDownloads() {
  const root = safeAppPath('downloads', path.join(os.homedir(), 'Downloads'));
  const cutoff = Date.now() - DOWNLOAD_MAX_AGE;
  let bytes = 0;
  let count = 0;
  try {
    const entries = await fsp.readdir(root, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!INSTALLER_EXTENSIONS.has(ext)) continue;
      try {
        const stat = await fsp.stat(path.join(root, entry.name));
        if (stat.mtimeMs < cutoff) {
          bytes += stat.size;
          count += 1;
        }
      } catch {
        // Ignore files that disappear during the scan.
      }
    }
  } catch {
    // Downloads may not exist.
  }
  return { id: 'downloads', label: '旧安装包', root, bytes, count, permanent: false };
}

async function scanJunk() {
  const [temp, crash, downloads] = await Promise.all([scanTemp(), scanCrash(), scanDownloads()]);
  const categories = [temp, crash, downloads];
  return {
    categories,
    totalBytes: categories.reduce((sum, item) => sum + item.bytes, 0),
    totalCount: categories.reduce((sum, item) => sum + item.count, 0),
    scannedAt: Date.now(),
  };
}

async function listFolder(target) {
  const dir = target || os.homedir();
  assertFolderPath(dir);
  const resolved = path.resolve(dir);
  const parent = path.dirname(resolved) === resolved ? null : path.dirname(resolved);
  const entries = await fsp.readdir(resolved, { withFileTypes: true });
  const visible = entries
    .filter((entry) => !SKIP_NAMES.has(entry.name))
    .slice(0, 400);
  const items = [];
  for (const entry of visible) {
    try {
      const full = path.join(resolved, entry.name);
      const stat = await fsp.stat(full);
      items.push({
        name: entry.name,
        path: full,
        isDir: entry.isDirectory(),
        size: entry.isFile() ? stat.size : 0,
        mtime: stat.mtimeMs,
        ext: entry.isFile() ? path.extname(entry.name).toLowerCase() : '',
      });
    } catch {
      // Skip inaccessible children.
    }
  }
  items.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    if (a.isDir) return a.name.localeCompare(b.name, 'zh-CN');
    return b.size - a.size;
  });
  return {
    path: resolved,
    name: path.basename(resolved) || resolved,
    parent,
    items,
    truncated: entries.length > visible.length,
  };
}

async function cleanTemp(out) {
  const root = os.tmpdir();
  const cutoff = Date.now() - TEMP_MAX_AGE;
  let scanned = 0;
  await walkFiles(root, async (full) => {
    if (scanned >= 15000) return;
    scanned += 1;
    if (!isWithin(root, full)) return;
    try {
      const stat = await fsp.stat(full);
      if (!stat.isFile() || stat.mtimeMs >= cutoff) return;
      await fsp.unlink(full);
      out.removed += 1;
      out.bytes += stat.size;
    } catch {
      out.failed += 1;
    }
  });
}

async function cleanCrash(out) {
  const root = path.join(localAppData(), 'CrashDumps');
  try {
    const entries = await fsp.readdir(root, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.dmp')) continue;
      const full = path.join(root, entry.name);
      try {
        const stat = await fsp.stat(full);
        await fsp.unlink(full);
        out.removed += 1;
        out.bytes += stat.size;
      } catch {
        out.failed += 1;
      }
    }
  } catch {
    // Nothing to clean.
  }
}

async function cleanDownloads(out) {
  const root = safeAppPath('downloads', path.join(os.homedir(), 'Downloads'));
  const cutoff = Date.now() - DOWNLOAD_MAX_AGE;
  try {
    const entries = await fsp.readdir(root, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!INSTALLER_EXTENSIONS.has(ext)) continue;
      const full = path.join(root, entry.name);
      try {
        const stat = await fsp.stat(full);
        if (stat.mtimeMs >= cutoff) continue;
        await shell.trashItem(full);
        out.removed += 1;
        out.bytes += stat.size;
      } catch {
        out.failed += 1;
      }
    }
  } catch {
    // Downloads may not exist.
  }
}

function folderRoots() {
  const folders = [
    { key: 'desktop', label: '桌面', icon: 'grid', path: safeAppPath('desktop', path.join(os.homedir(), 'Desktop')) },
    { key: 'downloads', label: '下载', icon: 'download', path: safeAppPath('downloads', path.join(os.homedir(), 'Downloads')) },
    { key: 'documents', label: '文档', icon: 'folder', path: safeAppPath('documents', path.join(os.homedir(), 'Documents')) },
    { key: 'pictures', label: '图片', icon: 'image', path: safeAppPath('pictures', path.join(os.homedir(), 'Pictures')) },
    { key: 'videos', label: '视频', icon: 'video', path: safeAppPath('videos', path.join(os.homedir(), 'Videos')) },
    { key: 'music', label: '音乐', icon: 'music', path: safeAppPath('music', path.join(os.homedir(), 'Music')) },
  ];
  return folders.map((folder) => ({
    ...folder,
    exists: !!folder.path && fs.existsSync(folder.path),
  }));
}

function quickStatus() {
  const disks = diskList();
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  return {
    user: os.userInfo().username,
    host: os.hostname(),
    platform: process.platform,
    release: os.release(),
    cpu: os.cpus()[0] ? os.cpus()[0].model : '未知处理器',
    memory: { total, free, used, usedPct: total ? Math.round((used / total) * 100) : 0 },
    disks,
    totalFree: disks.reduce((sum, disk) => sum + disk.free, 0),
    generatedAt: Date.now(),
  };
}

function registerComputerHandlers({ getWindow: windowGetter }) {
  getWindow = windowGetter || getWindow;

  ipcMain.handle('pc:overview', async (event) => {
    assertSender(event);
    return getOverview();
  });

  ipcMain.handle('pc:roots', async (event) => {
    assertSender(event);
    return folderRoots();
  });

  ipcMain.handle('pc:quick-status', async (event) => {
    assertSender(event);
    return quickStatus();
  });

  ipcMain.handle('pc:scan-junk', async (event) => {
    assertSender(event);
    return scanJunk();
  });

  ipcMain.handle('pc:choose-folder', async (event) => {
    assertSender(event);
    const owner = getWindow();
    const options = {
      title: '选择一个本地文件夹',
      properties: ['openDirectory'],
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    return result.canceled || !result.filePaths[0] ? null : result.filePaths[0];
  });

  ipcMain.handle('pc:list-folder', async (event, target) => {
    assertSender(event);
    return listFolder(target);
  });

  ipcMain.handle('pc:search-files', async (event, payload) => {
    assertSender(event);
    return searchFiles(payload || {});
  });

  ipcMain.handle('pc:open-path', async (event, target) => {
    assertSender(event);
    assertFolderPath(target);
    if (!fs.existsSync(target)) throw new Error('路径不存在');
    const error = await shell.openPath(path.resolve(target));
    return { ok: !error, error };
  });

  ipcMain.handle('pc:clean-junk', async (event, ids) => {
    assertSender(event);
    if (!Array.isArray(ids) || !ids.every((id) => JUNK_IDS.has(id))) {
      throw new Error('清理项目无效');
    }
    const out = { removed: 0, bytes: 0, failed: 0, ids: [...new Set(ids)] };
    if (out.ids.includes('temp')) await cleanTemp(out);
    if (out.ids.includes('crash')) await cleanCrash(out);
    if (out.ids.includes('downloads')) await cleanDownloads(out);
    overviewCache = null;
    return out;
  });
}

module.exports = { registerComputerHandlers };
