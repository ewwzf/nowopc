'use strict';

const fs = require('fs');
const path = require('path');
const { PROVIDER_META, PROVIDER_KEYS, isMock } = require('./providers');

const CONFIG_FILE = 'ai-sync.json';

function keyTail(key) {
  const value = String(key || '');
  if (!value) return '';
  return value.slice(-4).toUpperCase();
}

function inputError(message) {
  const error = new Error(message);
  error.code = 'INVALID_INPUT';
  return error;
}

function validateKey(provider, key) {
  const value = String(key || '').trim();
  if (!PROVIDER_META[provider]) throw inputError('不支持的同步服务商');
  if (value.length < 8) throw inputError('Key 太短，请粘贴完整的 API Key');
  if (/\s/.test(value)) throw inputError('Key 里不能有空格或换行');
  return value;
}

function createConfigStore(dataDir) {
  const root = path.resolve(dataDir || path.join(__dirname, 'data'));
  const file = path.join(root, CONFIG_FILE);

  function ensureDir() {
    fs.mkdirSync(root, { recursive: true });
  }

  function readConfig() {
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        // A malformed config should not take the whole service down. Keep a
        // copy for inspection and start from an empty provider map.
        try {
          ensureDir();
          fs.copyFileSync(file, `${file}.broken-${Date.now()}`);
        } catch {
          // Ignore backup failures; the service can still run without keys.
        }
      }
      return {};
    }
  }

  function writeConfig(config) {
    ensureDir();
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(config, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temp, file);
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      // Windows does not always honor chmod; the file still lives in the
      // per-user application data directory.
    }
  }

  function envKey(provider) {
    const meta = PROVIDER_META[provider];
    if (!meta) return '';
    return String(process.env[meta.env] || '').trim();
  }

  function getKey(provider) {
    if (!PROVIDER_META[provider]) return { key: '', source: 'none', locked: false };
    const fromEnv = envKey(provider);
    if (fromEnv) return { key: fromEnv, source: 'env', locked: true };
    if (isMock()) return { key: 'MOCK', source: 'mock', locked: true };
    const config = readConfig();
    const saved = config?.[provider];
    const value = typeof saved?.key === 'string' ? saved.key.trim() : '';
    return { key: value, source: value ? 'file' : 'none', locked: false };
  }

  function providerStatus(provider) {
    const info = getKey(provider);
    return {
      key: provider,
      label: PROVIDER_META[provider].label,
      configured: !!info.key,
      source: info.source,
      locked: info.locked,
      keyTail: info.key ? keyTail(info.key) : '',
    };
  }

  function status() {
    const providers = {};
    for (const provider of PROVIDER_KEYS) providers[provider] = providerStatus(provider);
    return providers;
  }

  function keys() {
    const out = {};
    for (const provider of PROVIDER_KEYS) out[provider] = getKey(provider).key;
    return out;
  }

  function setKey(provider, key) {
    if (!PROVIDER_META[provider]) throw inputError('不支持的同步服务商');
    const existing = getKey(provider);
    if (existing.source === 'env') {
      const error = new Error(`该 Key 由环境变量 ${PROVIDER_META[provider].env} 管理，不能在页面里覆盖`);
      error.code = 'ENV_LOCKED';
      throw error;
    }
    if (existing.source === 'mock') {
      const error = new Error('Mock 模式不会保存 Key');
      error.code = 'MOCK_LOCKED';
      throw error;
    }
    const clean = validateKey(provider, key);
    const config = readConfig();
    config[provider] = {
      key: clean,
      savedAt: new Date().toISOString(),
    };
    writeConfig(config);
    return providerStatus(provider);
  }

  function clearKey(provider) {
    if (!PROVIDER_META[provider]) throw inputError('不支持的同步服务商');
    const existing = getKey(provider);
    if (existing.source === 'env') {
      const error = new Error(`该 Key 由环境变量 ${PROVIDER_META[provider].env} 管理，不能在这里移除`);
      error.code = 'ENV_LOCKED';
      throw error;
    }
    if (existing.source === 'mock') {
      const error = new Error('Mock 模式不会保存或移除 Key');
      error.code = 'MOCK_LOCKED';
      throw error;
    }
    const config = readConfig();
    delete config[provider];
    writeConfig(config);
    return providerStatus(provider);
  }

  return {
    root,
    file,
    status,
    keys,
    getKey,
    setKey,
    clearKey,
  };
}

module.exports = { createConfigStore, keyTail, validateKey };
