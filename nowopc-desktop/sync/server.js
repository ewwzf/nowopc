'use strict';

const fs = require('fs');
const path = require('path');
const { startAISyncServer } = require('./service');

function loadDotEnv(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index <= 0) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv(path.join(__dirname, '.env'));

const dataDir = process.env.NOWOPC_SYNC_DATA
  ? path.resolve(process.env.NOWOPC_SYNC_DATA)
  : path.join(__dirname, 'data');
const port = Number(process.env.NOWOPC_AI_SYNC_PORT || process.env.PORT || 8765) || 8765;

(async () => {
  try {
    const instance = await startAISyncServer({
      dataDir,
      port,
      logger: console,
    });
    console.log('');
    console.log('  NOWOPC AI 用量同步服务已启动');
    console.log(`  地址: ${instance.url}`);
    console.log(`  数据: ${dataDir}`);
    console.log(`  模式: ${process.env.AI_SYNC_MOCK === '1' || process.env.MOCK === '1' ? 'MOCK（不会调用厂商）' : 'LIVE'}`);
    console.log('');
    console.log('  在 AI 管理页打开「同步设置」，粘贴各厂商 Key 后即可同步。');
    console.log('  按 Ctrl+C 停止服务。');
    console.log('');

    const shutdown = async () => {
      console.log('\n正在停止 AI 同步服务…');
      await instance.close();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (error) {
    if (error?.code === 'EADDRINUSE') {
      console.error(`端口 ${port} 已被占用。可能已经有一个 NOWOPC 同步服务在运行。`);
    } else {
      console.error('AI 同步服务启动失败：', error?.message || error);
    }
    process.exitCode = 1;
  }
})();
