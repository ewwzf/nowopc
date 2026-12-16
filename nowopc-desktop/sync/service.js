'use strict';

const http = require('http');
const { URL } = require('url');
const { createConfigStore } = require('./config-store');
const {
  PROVIDER_META,
  PROVIDER_KEYS,
  fetchAllProviders,
  fetchProviderUsage,
  isMock,
  safeMessage,
} = require('./providers');

const SERVICE_NAME = 'nowopc-ai-sync';
const SERVICE_VERSION = '1.0.0';
const DEFAULT_PORT = 8765;

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (origin === 'null' || origin === 'file://') return true;
  return /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(origin);
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');
  // Chrome may send a Private Network Access preflight when a local file or
  // localhost page talks to another localhost port.
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        const error = new Error('请求体过大');
        error.code = 'BODY_TOO_LARGE';
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        const error = new Error('请求体不是有效 JSON');
        error.code = 'BAD_JSON';
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function friendlyError(error) {
  if (error?.code === 'ENV_LOCKED' || error?.code === 'MOCK_LOCKED') {
    return { status: 409, message: error.message };
  }
  if (error?.code === 'BODY_TOO_LARGE' || error?.code === 'BAD_JSON' || error?.code === 'INVALID_INPUT') {
    return { status: 400, message: error.message };
  }
  return { status: 500, message: safeMessage(error?.message || '服务内部错误') };
}

function createRequestHandler({ store, logger, version }) {
  let usageCache = null;
  let usageCacheAt = 0;

  function clearUsageCache() {
    usageCache = null;
    usageCacheAt = 0;
  }

  async function usageResponse(force = false) {
    if (!force && usageCache && Date.now() - usageCacheAt < 15000) {
      return { ...usageCache, cached: true };
    }
    const payload = await fetchAllProviders(store.keys());
    usageCache = payload;
    usageCacheAt = Date.now();
    return { ...payload, cached: false };
  }

  return async function handler(req, res) {
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin)) {
      sendJson(res, 403, { ok: false, error: '只允许本机工作台访问同步服务' });
      return;
    }

    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    let url;
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      sendJson(res, 400, { ok: false, error: '无效的请求地址' });
      return;
    }

    try {
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/api/ai')) {
        sendJson(res, 200, {
          ok: true,
          service: SERVICE_NAME,
          version,
          message: 'NOWOPC AI 用量同步服务正在运行',
          mock: isMock(),
          providers: store.status(),
        });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/ai/health') {
        sendJson(res, 200, {
          ok: true,
          service: SERVICE_NAME,
          version,
          mock: isMock(),
          providers: store.status(),
        });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/ai/config') {
        sendJson(res, 200, {
          ok: true,
          service: SERVICE_NAME,
          version,
          mock: isMock(),
          providers: store.status(),
        });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/ai/usage') {
        const provider = String(url.searchParams.get('provider') || '').trim();
        if (provider) {
          if (!PROVIDER_META[provider]) {
            sendJson(res, 400, { ok: false, error: '不支持的同步服务商' });
            return;
          }
          const keyInfo = store.getKey(provider);
          const result = await fetchProviderUsage(provider, keyInfo.key);
          sendJson(res, 200, {
            ok: true,
            service: SERVICE_NAME,
            generatedAt: new Date().toISOString(),
            mock: isMock(),
            providers: [result],
            errors: result.ok ? [] : [`${result.label}: ${result.error}`],
          });
          return;
        }
        const force = url.searchParams.get('refresh') === '1';
        const payload = await usageResponse(force);
        sendJson(res, 200, payload);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/ai/config') {
        const body = await readBody(req);
        const provider = String(body.provider || '').trim();
        const key = String(body.key || '');
        if (!provider || !key) {
          sendJson(res, 400, { ok: false, error: 'provider 和 key 不能为空' });
          return;
        }
        const status = store.setKey(provider, key);
        clearUsageCache();
        logger?.info?.(`AI_SYNC_KEY_SAVED provider=${provider} tail=${status.keyTail}`);
        sendJson(res, 200, {
          ok: true,
          provider: status,
          providers: store.status(),
          mock: isMock(),
        });
        return;
      }

      if (req.method === 'DELETE' && url.pathname === '/api/ai/config') {
        const provider = String(url.searchParams.get('provider') || '').trim();
        if (!provider) {
          sendJson(res, 400, { ok: false, error: '缺少 provider' });
          return;
        }
        const status = store.clearKey(provider);
        clearUsageCache();
        logger?.info?.(`AI_SYNC_KEY_REMOVED provider=${provider}`);
        sendJson(res, 200, {
          ok: true,
          provider: status,
          providers: store.status(),
          mock: isMock(),
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/ai/test') {
        const body = await readBody(req);
        const provider = String(body.provider || '').trim();
        if (!provider) {
          sendJson(res, 400, { ok: false, error: '缺少 provider' });
          return;
        }
        if (!PROVIDER_META[provider]) {
          sendJson(res, 400, { ok: false, error: '不支持的同步服务商' });
          return;
        }
        const keyInfo = store.getKey(provider);
        const result = await fetchProviderUsage(provider, keyInfo.key);
        sendJson(res, 200, { ok: true, result });
        return;
      }

      sendJson(res, 404, { ok: false, error: '没有这个接口' });
    } catch (error) {
      const friendly = friendlyError(error);
      if (friendly.status >= 500) {
        logger?.error?.(`AI_SYNC_HTTP_ERROR ${safeMessage(error?.message || error)}`);
      }
      sendJson(res, friendly.status, { ok: false, error: friendly.message });
    }
  };
}

function startAISyncServer(options = {}) {
  const dataDir = options.dataDir || process.env.NOWOPC_SYNC_DATA || `${__dirname}/data`;
  const port = Number(options.port ?? process.env.NOWOPC_AI_SYNC_PORT ?? DEFAULT_PORT) || DEFAULT_PORT;
  const host = options.host || '127.0.0.1';
  const logger = options.logger || console;
  const version = options.version || SERVICE_VERSION;
  const store = createConfigStore(dataDir);
  const handler = createRequestHandler({ store, logger, version });
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch((error) => {
      logger?.error?.('AI_SYNC_UNHANDLED', error);
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: '服务内部错误' });
      else res.end();
    });
  });

  server.on('clientError', (error, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    logger?.warn?.(`AI_SYNC_CLIENT_ERROR ${error?.code || ''}`);
  });

  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      server.on('error', (error) => logger?.error?.(`AI_SYNC_SERVER_ERROR ${safeMessage(error?.message || error)}`));
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      resolve({
        server,
        host,
        port: actualPort,
        url: `http://${host}:${actualPort}`,
        configPath: store.file,
        version,
        close: () => new Promise((done) => {
          server.close(() => done());
        }),
      });
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

module.exports = {
  startAISyncServer,
  SERVICE_NAME,
  SERVICE_VERSION,
  PROVIDER_KEYS,
};
