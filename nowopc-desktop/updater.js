'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const crypto = require('crypto');
const { app, BrowserWindow } = require('electron');
const { pathToFileURL } = require('url');

// 开源版：默认不启用远程热更新，避免 fork 后被上游内容覆盖。
// 需要热更新时设置环境变量 NOWOPC_UPDATE_URL 指向你自己的 latest.json。
const DEFAULT_MANIFEST_URL = '';
const MANIFEST_URL = process.env.NOWOPC_UPDATE_URL || DEFAULT_MANIFEST_URL;
const CONTENT_DIR = 'content';
const STORAGE_PARTITION = 'persist:adsopc';
const MANIFEST_TIMEOUT_MS = Number(process.env.NOWOPC_UPDATE_MANIFEST_TIMEOUT || 2000);
const DOWNLOAD_TIMEOUT_MS = Number(process.env.NOWOPC_UPDATE_DOWNLOAD_TIMEOUT || 12000);

function contentRoot() {
  return path.join(app.getPath('userData'), CONTENT_DIR);
}

function activeFile() {
  return path.join(contentRoot(), 'index.html');
}

function backupFile() {
  return path.join(contentRoot(), 'index.backup.html');
}

function versionFile() {
  return path.join(contentRoot(), 'version.json');
}

function migratedFile() {
  return path.join(contentRoot(), 'legacy-migrated.json');
}

function bundledFile() {
  return path.join(__dirname, 'app', 'index.html');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(file, value) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // If an old file is locked, the rename below still gives the clearest error.
  }
  fs.renameSync(tmp, file);
}

function hashBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function hashFile(file) {
  return hashBuffer(fs.readFileSync(file));
}

function normalizeVersion(value) {
  return String(value || '').trim().replace(/^v/i, '');
}

function compareVersions(left, right) {
  const a = normalizeVersion(left).split(/[.+-]/).map((part) => Number(part) || 0);
  const b = normalizeVersion(right).split(/[.+-]/).map((part) => Number(part) || 0);
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if ((a[i] || 0) > (b[i] || 0)) return 1;
    if ((a[i] || 0) < (b[i] || 0)) return -1;
  }
  return 0;
}

function getActiveContent() {
  const file = activeFile();
  const meta = readJson(versionFile());
  if (fs.existsSync(file) && fs.statSync(file).size > 0) {
    return {
      path: file,
      version: normalizeVersion(meta?.version || app.getVersion()),
      hash: meta?.hash || hashFile(file),
      source: 'cache',
    };
  }
  const bundled = bundledFile();
  return {
    path: bundled,
    version: normalizeVersion(app.getVersion()),
    hash: fs.existsSync(bundled) ? hashFile(bundled) : '',
    source: 'bundled',
  };
}

function ensureInitialContent() {
  const target = activeFile();
  if (fs.existsSync(target) && fs.statSync(target).size > 0) return;
  const source = bundledFile();
  if (!fs.existsSync(source)) throw new Error('bundled content missing');
  ensureDir(contentRoot());
  fs.copyFileSync(source, target);
  writeJson(versionFile(), {
    version: normalizeVersion(app.getVersion()),
    hash: hashFile(target),
    updatedAt: new Date().toISOString(),
    source: 'bundled',
  });
}

function requestBuffer(target, timeoutMs, redirectsLeft = 4) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(target);
    } catch {
      reject(new Error(`bad update url: ${target}`));
      return;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      reject(new Error(`unsupported update protocol: ${parsed.protocol}`));
      return;
    }
    const transport = parsed.protocol === 'https:' ? https : http;
    const request = transport.get(parsed, {
      headers: {
        'User-Agent': `NOWOPC-Desktop/${app.getVersion()}`,
        Accept: 'application/json,text/html;q=0.9,*/*;q=0.8',
        'Cache-Control': 'no-cache',
      },
    }, (response) => {
      const status = response.statusCode || 0;
      const location = response.headers.location;
      if (status >= 300 && status < 400 && location && redirectsLeft > 0) {
        response.resume();
        resolve(requestBuffer(new URL(location, target).toString(), timeoutMs, redirectsLeft - 1));
        return;
      }
      if (status !== 200) {
        response.resume();
        reject(new Error(`update request failed: HTTP ${status}`));
        return;
      }
      const chunks = [];
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      response.on('end', () => resolve(Buffer.concat(chunks)));
      response.on('error', reject);
    });
    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error('update request timeout'));
    });
    request.on('error', reject);
  });
}

async function fetchManifest() {
  if (!MANIFEST_URL) return null;
  const buffer = await requestBuffer(MANIFEST_URL, MANIFEST_TIMEOUT_MS);
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    throw new Error('latest.json is not valid JSON');
  }
  if (!manifest || typeof manifest !== 'object') throw new Error('latest.json is empty');
  const version = normalizeVersion(manifest.version);
  if (!version) throw new Error('latest.json missing version');
  if (!manifest.sha256 || !/^[a-f0-9]{64}$/i.test(String(manifest.sha256))) {
    throw new Error('latest.json missing valid sha256');
  }
  const asset = manifest.url || manifest.file;
  if (!asset) throw new Error('latest.json missing url/file');
  return { ...manifest, version, sha256: String(manifest.sha256).toLowerCase(), assetUrl: new URL(String(asset), MANIFEST_URL).toString() };
}

function applyContent(buffer, manifest) {
  const hash = hashBuffer(buffer);
  if (hash !== manifest.sha256) {
    throw new Error(`content hash mismatch: ${hash} != ${manifest.sha256}`);
  }
  ensureDir(contentRoot());
  const target = activeFile();
  const backup = backupFile();
  const staging = path.join(contentRoot(), `index.${process.pid}.staging.html`);
  fs.writeFileSync(staging, buffer);
  if (fs.existsSync(target) && fs.statSync(target).size > 0) {
    fs.copyFileSync(target, backup);
  }
  try {
    fs.rmSync(target, { force: true });
    fs.renameSync(staging, target);
  } catch (error) {
    try {
      if (fs.existsSync(backup)) fs.copyFileSync(backup, target);
    } catch {
      // Restore failure is reported by the original error.
    }
    try { fs.rmSync(staging, { force: true }); } catch {}
    throw error;
  }
  writeJson(versionFile(), {
    version: manifest.version,
    hash,
    updatedAt: new Date().toISOString(),
    source: manifest.assetUrl,
    notes: manifest.notes || '',
  });
  return { path: target, version: manifest.version, hash, source: 'remote' };
}

async function prepareContent(options = {}) {
  ensureInitialContent();
  const local = getActiveContent();
  if (options.skipRemote || (process.env.ADSOPC_SMOKE === '1' && process.env.NOWOPC_UPDATE_TEST !== '1')) {
    return { ...local, checked: false, updated: false };
  }
  try {
    const manifest = await fetchManifest();
    if (manifest.minShell && compareVersions(app.getVersion(), manifest.minShell) < 0) {
      return { ...local, checked: true, updated: false, reason: 'shell-too-old', remoteVersion: manifest.version };
    }
    if (compareVersions(manifest.version, local.version) <= 0) {
      return { ...local, checked: true, updated: false, remoteVersion: manifest.version };
    }
    const buffer = await requestBuffer(manifest.assetUrl, DOWNLOAD_TIMEOUT_MS);
    const applied = applyContent(buffer, manifest);
    console.log(`NOWOPC_CONTENT_UPDATED ${local.version} -> ${applied.version}`);
    return { ...applied, checked: true, updated: true, remoteVersion: manifest.version };
  } catch (error) {
    console.warn('NOWOPC_UPDATE_CHECK_FAILED', error?.message || String(error));
    return { ...local, checked: true, updated: false, error: error?.message || String(error) };
  }
}

function waitForLoad(win, url, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error('migration window load timeout'));
    }, timeoutMs);
    const finish = (error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    win.webContents.once('did-finish-load', () => finish());
    win.webContents.once('did-fail-load', (_event, code, description) => finish(new Error(`load failed ${code}: ${description}`)));
    win.loadURL(url).catch(finish);
  });
}

async function readLocalStorage(win) {
  const value = await win.webContents.executeJavaScript(`(() => {
    try {
      const output = {};
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        output[key] = localStorage.getItem(key);
      }
      return output;
    } catch (error) {
      return { __error: String(error) };
    }
  })()`, true);
  if (!value || value.__error) throw new Error(value?.__error || 'localStorage read failed');
  return value;
}

async function writeLocalStorage(win, entries) {
  const payload = JSON.stringify(entries);
  await win.webContents.executeJavaScript(`(() => {
    try {
      const data = ${payload};
      for (const [key, value] of Object.entries(data)) {
        localStorage.setItem(key, String(value));
      }
      return Object.keys(data).length;
    } catch (error) {
      return { __error: String(error) };
    }
  })()`, true);
}

async function migrateLegacyStorage() {
  const marker = migratedFile();
  if (fs.existsSync(marker)) return { migrated: false, reason: 'already-migrated' };
  if (!fs.existsSync(activeFile())) return { migrated: false, reason: 'no-active-content' };

  const baseWindow = {
    show: false,
    width: 960,
    height: 640,
    backgroundColor: '#f4f7fb',
    webPreferences: {
      partition: STORAGE_PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  };

  let legacy;
  try {
    legacy = new BrowserWindow(baseWindow);
    await waitForLoad(legacy, `${pathToFileURL(bundledFile()).toString()}#today`, 3500);
    const entries = await readLocalStorage(legacy);
    legacy.destroy();
    const count = Object.keys(entries).length;
    if (!count) {
      writeJson(marker, { migrated: true, count: 0, at: new Date().toISOString(), reason: 'empty-legacy-storage' });
      return { migrated: false, reason: 'empty-legacy-storage' };
    }

    const fresh = new BrowserWindow(baseWindow);
    await waitForLoad(fresh, `${pathToFileURL(activeFile()).toString()}#today`, 3500);
    await writeLocalStorage(fresh, entries);
    fresh.destroy();
    writeJson(marker, { migrated: true, count, at: new Date().toISOString(), from: pathToFileURL(bundledFile()).toString() });
    console.log(`NOWOPC_LEGACY_STORAGE_MIGRATED ${count}`);
    return { migrated: true, count };
  } catch (error) {
    try { legacy?.destroy(); } catch {}
    console.warn('NOWOPC_LEGACY_STORAGE_MIGRATE_FAILED', error?.message || String(error));
    return { migrated: false, error: error?.message || String(error) };
  }
}

module.exports = {
  MANIFEST_URL,
  prepareContent,
  getActiveContent,
  migrateLegacyStorage,
  compareVersions,
};
