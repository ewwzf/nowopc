const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { app, dialog, ipcMain, shell } = require('electron');
const { pathToFileURL } = require('url');

const APP_URL = pathToFileURL(path.join(__dirname, 'app', 'index.html')).toString();
const SCHEMA = 'adsopc-backup';
const VERSION = 1;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const AUTO_KEEP = 20;

function assertSender(event) {
  const senderUrl = event.senderFrame && event.senderFrame.url;
  if (!senderUrl || !senderUrl.startsWith(APP_URL)) throw new Error('拒绝来自未知页面的备份请求');
}

function backupDir() {
  return path.join(app.getPath('userData'), 'backups');
}

function ensureDir() {
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function stamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

function validateSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || raw.schema !== SCHEMA || raw.version !== VERSION) {
    throw new Error('不是有效的 adsopc 备份文件');
  }
  const storage = raw.data && raw.data.localStorage;
  if (!storage || typeof storage !== 'object' || Array.isArray(storage)) throw new Error('备份缺少本地数据');
  const clean = {};
  let total = 0;
  for (const [key, value] of Object.entries(storage)) {
    if (typeof key !== 'string' || key.length > 120 || !key.startsWith('adsopc-')) continue;
    if (typeof value !== 'string') continue;
    total += Buffer.byteLength(value, 'utf8');
    if (total > MAX_FILE_BYTES) throw new Error('备份数据超过 20MB');
    clean[key] = value;
  }
  if (!Object.keys(clean).length) throw new Error('备份里没有可恢复的数据');
  return {
    schema: SCHEMA,
    version: VERSION,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    app: 'adsopc',
    reason: String(raw.reason || 'backup').slice(0, 40),
    data: { localStorage: clean },
  };
}

function backupMeta(id) {
  const name = path.basename(String(id || ''));
  if (!/^adsopc-(auto|manual|export)-[0-9T-]+(-\d+)?\.json$/i.test(name)) throw new Error('备份标识无效');
  const full = path.join(ensureDir(), name);
  if (!fs.existsSync(full)) throw new Error('备份不存在');
  return { name, full };
}

function readBackup(id) {
  const { full, name } = backupMeta(id);
  const stat = fs.statSync(full);
  if (stat.size > MAX_FILE_BYTES) throw new Error('备份文件超过 20MB');
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch {
    throw new Error('备份文件无法解析');
  }
  return { snapshot: validateSnapshot(raw), name, size: stat.size };
}

function backupFiles() {
  const dir = ensureDir();
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^adsopc-(auto|manual|export)-[0-9T-]+(-\d+)?\.json$/i.test(entry.name))
    .map((entry) => {
      const full = path.join(dir, entry.name);
      const stat = fs.statSync(full);
      let createdAt = new Date(stat.mtimeMs).toISOString();
      let reason = entry.name.match(/^adsopc-([^-]+)-/)?.[1] || 'backup';
      try {
        const head = JSON.parse(fs.readFileSync(full, 'utf8'));
        if (typeof head.createdAt === 'string') createdAt = head.createdAt;
        if (typeof head.reason === 'string') reason = head.reason;
      } catch {
        // Metadata is only a convenience; a corrupt backup remains visible for deletion.
      }
      return { id: entry.name, name: entry.name, createdAt, size: stat.size, kind: entry.name.includes('-auto-') ? 'auto' : 'manual', reason };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function rotateAuto() {
  const dir = ensureDir();
  const files = fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^adsopc-auto-[0-9T-]+(-\d+)?\.json$/i.test(entry.name))
    .map((entry) => ({ full: path.join(dir, entry.name), mtime: fs.statSync(path.join(dir, entry.name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  for (const item of files.slice(AUTO_KEEP)) {
    try { fs.unlinkSync(item.full); } catch { }
  }
}

function writeBackup(snapshot, kind) {
  const clean = validateSnapshot(snapshot);
  const dir = ensureDir();
  const safeKind = kind === 'auto' ? 'auto' : 'manual';
  const created = new Date(clean.createdAt);
  const base = `adsopc-${safeKind}-${stamp(Number.isNaN(created.getTime()) ? new Date() : created)}`;
  let full = path.join(dir, `${base}.json`);
  let i = 2;
  while (fs.existsSync(full)) full = path.join(dir, `${base}-${i++}.json`);
  fs.writeFileSync(full, JSON.stringify(clean, null, 2), 'utf8');
  if (safeKind === 'auto') rotateAuto();
  const stat = fs.statSync(full);
  return { id: path.basename(full), name: path.basename(full), createdAt: clean.createdAt, size: stat.size, kind: safeKind };
}

async function exportBackup(snapshot, owner) {
  const clean = validateSnapshot(snapshot);
  const date = stamp(new Date(clean.createdAt)).slice(0, 8);
  const options = {
    title: '导出 adsopc 备份',
    defaultPath: path.join(app.getPath('documents'), `adsopc-backup-${date}.json`),
    filters: [{ name: 'adsopc 备份', extensions: ['json'] }],
  };
  const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, JSON.stringify(clean, null, 2), 'utf8');
  return { path: result.filePath, size: fs.statSync(result.filePath).size };
}

async function importBackup(owner) {
  const options = {
    title: '选择 adsopc 备份',
    properties: ['openFile'],
    filters: [{ name: 'adsopc 备份', extensions: ['json'] }],
  };
  const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  if (result.canceled || !result.filePaths[0]) return null;
  const full = result.filePaths[0];
  const stat = fs.statSync(full);
  if (stat.size > MAX_FILE_BYTES) throw new Error('备份文件超过 20MB');
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch {
    throw new Error('备份文件无法解析');
  }
  return { snapshot: validateSnapshot(raw), path: full, size: stat.size };
}

function registerBackupHandlers({ getWindow: windowGetter } = {}) {
  const owner = () => (windowGetter ? windowGetter() : null);
  ipcMain.handle('bk:list', (event) => {
    assertSender(event);
    return backupFiles();
  });

  ipcMain.handle('bk:create', (event, payload) => {
    assertSender(event);
    const kind = payload?.kind === 'auto' ? 'auto' : 'manual';
    return writeBackup(payload?.snapshot, kind);
  });

  ipcMain.handle('bk:read', (event, id) => {
    assertSender(event);
    return readBackup(id);
  });

  ipcMain.handle('bk:export', async (event, snapshot) => {
    assertSender(event);
    return exportBackup(snapshot, owner());
  });

  ipcMain.handle('bk:import', async (event) => {
    assertSender(event);
    return importBackup(owner());
  });

  ipcMain.handle('bk:open-folder', async (event) => {
    assertSender(event);
    const dir = ensureDir();
    const error = await shell.openPath(dir);
    return { ok: !error, path: dir, error };
  });
}

module.exports = { registerBackupHandlers };
