'use strict';

/**
 * NOWOPC AI usage adapters.
 *
 * The service only reads aggregate usage data. It never sends a provider key
 * to the renderer, and it never writes a key to localStorage.
 */

const PROVIDER_META = Object.freeze({
  openai: {
    key: 'openai',
    label: 'OpenAI',
    env: 'OPENAI_ADMIN_KEY',
    credential: 'Admin API Key',
    hint: '组织 Admin Key，需具备 Usage API 读取权限。',
    docs: 'https://platform.openai.com/docs/api-reference/usage',
  },
  anthropic: {
    key: 'anthropic',
    label: 'Anthropic',
    env: 'ANTHROPIC_ADMIN_KEY',
    credential: 'Admin API Key',
    hint: '组织 Admin Key，用于 Usage 与 Cost Report。',
    docs: 'https://docs.anthropic.com/en/api/usage-cost-api',
  },
  openrouter: {
    key: 'openrouter',
    label: 'OpenRouter',
    env: 'OPENROUTER_API_KEY',
    credential: 'API Key',
    hint: '普通 API Key 即可读取 Key 级月用量与额度。',
    docs: 'https://openrouter.ai/docs/api/reference/limits',
  },
  deepseek: {
    key: 'deepseek',
    label: 'DeepSeek',
    env: 'DEEPSEEK_API_KEY',
    credential: 'API Key',
    hint: '只提供账户余额，不提供本月请求与 Token 历史。',
    docs: 'https://api-docs.deepseek.com/zh-cn/api/get-user-balance/',
  },
});

const PROVIDER_KEYS = Object.keys(PROVIDER_META);
const REQUEST_TIMEOUT = Math.max(5000, Number(process.env.AI_SYNC_TIMEOUT_MS) || 20000);

function isMock() {
  return /^(1|true|yes|on)$/i.test(String(process.env.AI_SYNC_MOCK || process.env.MOCK || ''));
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round(value, digits = 6) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function monthWindow(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return {
    start,
    end: now,
    startSec: Math.floor(start.getTime() / 1000),
    endSec: Math.floor(now.getTime() / 1000),
    startIso: start.toISOString(),
    endIso: now.toISOString(),
    period: `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`,
  };
}

function safeMessage(value, max = 240) {
  let text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  text = text
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/g, (m) => `${m.slice(0, 3)}-***`)
    .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi, 'Bearer ***')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '***');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

async function requestJson(url, { headers = {}, method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const response = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        ...headers,
      },
      body,
      signal: controller.signal,
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      const message = data?.error?.message
        || data?.error?.type
        || data?.message
        || text
        || response.statusText;
      const error = new Error(`${response.status}${message ? ` · ${safeMessage(message)}` : ''}`);
      error.status = response.status;
      error.providerBody = data;
      throw error;
    }
    return data;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('请求超时');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function sumOpenAICosts(payload) {
  let total = 0;
  let currency = 'USD';
  for (const bucket of payload?.data || []) {
    for (const row of bucket?.results || []) {
      const amount = row?.amount;
      total += toNumber(amount?.value ?? amount);
      if (amount?.currency) currency = String(amount.currency).toUpperCase();
    }
  }
  return { total: round(total), currency };
}

function sumOpenAIUsage(payload) {
  let inputTokens = 0;
  let outputTokens = 0;
  let requests = 0;
  for (const bucket of payload?.data || []) {
    for (const row of bucket?.results || []) {
      inputTokens += toNumber(row?.input_tokens);
      outputTokens += toNumber(row?.output_tokens);
      requests += toNumber(row?.num_model_requests ?? row?.num_requests);
    }
  }
  return {
    inputTokens: Math.round(inputTokens),
    outputTokens: Math.round(outputTokens),
    requests: Math.round(requests),
  };
}

function anthropicInputTokens(row) {
  if (row && row.input_tokens !== undefined && row.input_tokens !== null) {
    return toNumber(row.input_tokens);
  }
  const cache = row?.cache_creation || {};
  return toNumber(row?.uncached_input_tokens)
    + toNumber(row?.cache_read_input_tokens)
    + toNumber(cache.ephemeral_1h_input_tokens)
    + toNumber(cache.ephemeral_5m_input_tokens);
}

function sumAnthropicUsage(payload) {
  let inputTokens = 0;
  let outputTokens = 0;
  let requests = null;
  for (const bucket of payload?.data || []) {
    for (const row of bucket?.results || []) {
      inputTokens += anthropicInputTokens(row);
      outputTokens += toNumber(row?.output_tokens);
      if (row?.requests !== undefined && row?.requests !== null) {
        requests = (requests || 0) + toNumber(row.requests);
      }
    }
  }
  return {
    inputTokens: Math.round(inputTokens),
    outputTokens: Math.round(outputTokens),
    requests: requests === null ? null : Math.round(requests),
  };
}

function sumAnthropicCost(payload) {
  let totalCents = 0;
  for (const bucket of payload?.data || []) {
    for (const row of bucket?.results || []) {
      // The legacy Cost Report returns a decimal string in cents, while the
      // newer analytics endpoint may return a plain USD amount. The legacy
      // endpoint is used here; a currency field makes the unit explicit.
      totalCents += toNumber(row?.amount);
    }
  }
  return round(totalCents / 100);
}

async function fetchOpenAI(key, now) {
  const window = monthWindow(now);
  const query = new URLSearchParams({
    start_time: String(window.startSec),
    end_time: String(window.endSec),
    bucket_width: '1d',
    limit: '31',
  });
  const headers = { Authorization: `Bearer ${key}` };
  const [costs, usage] = await Promise.allSettled([
    requestJson(`https://api.openai.com/v1/organization/costs?${query}`, { headers }),
    requestJson(`https://api.openai.com/v1/organization/usage/completions?${query}`, { headers }),
  ]);
  const warnings = [];
  let spent = null;
  let currency = 'USD';
  let requests = null;
  let inputTokens = null;
  let outputTokens = null;

  if (costs.status === 'fulfilled') {
    const result = sumOpenAICosts(costs.value);
    spent = result.total;
    currency = result.currency;
  } else {
    warnings.push(`费用读取失败：${safeMessage(costs.reason?.message || costs.reason)}`);
  }

  if (usage.status === 'fulfilled') {
    const result = sumOpenAIUsage(usage.value);
    requests = result.requests;
    inputTokens = result.inputTokens;
    outputTokens = result.outputTokens;
  } else {
    warnings.push(`Token 读取失败：${safeMessage(usage.reason?.message || usage.reason)}`);
  }

  if (costs.status === 'rejected' && usage.status === 'rejected') {
    return {
      ok: false,
      key: 'openai',
      label: 'OpenAI',
      error: warnings.join('；') || 'OpenAI 用量读取失败',
    };
  }

  return {
    ok: true,
    key: 'openai',
    label: 'OpenAI',
    data: {
      spent,
      currency,
      requests,
      inputTokens,
      outputTokens,
      period: window.period,
      tokensPartial: true,
    },
    warnings,
  };
}

async function fetchAnthropic(key, now) {
  const window = monthWindow(now);
  const headers = {
    'x-api-key': key,
    'anthropic-version': process.env.ANTHROPIC_VERSION || '2023-06-01',
    'content-type': 'application/json',
  };
  const usageQuery = new URLSearchParams({
    starting_at: window.startIso,
    ending_at: window.endIso,
    bucket_width: '1d',
    limit: '31',
  });
  const costQuery = new URLSearchParams({
    starting_at: window.startIso,
    ending_at: window.endIso,
    bucket_width: '1d',
    limit: '31',
  });
  const [usage, costs] = await Promise.allSettled([
    requestJson(`https://api.anthropic.com/v1/organizations/usage_report/messages?${usageQuery}`, { headers }),
    requestJson(`https://api.anthropic.com/v1/organizations/cost_report?${costQuery}`, { headers }),
  ]);
  const warnings = [];
  let spent = null;
  let requests = null;
  let inputTokens = null;
  let outputTokens = null;

  if (usage.status === 'fulfilled') {
    const result = sumAnthropicUsage(usage.value);
    requests = result.requests;
    inputTokens = result.inputTokens;
    outputTokens = result.outputTokens;
  } else {
    warnings.push(`Token 读取失败：${safeMessage(usage.reason?.message || usage.reason)}`);
  }

  if (costs.status === 'fulfilled') {
    spent = sumAnthropicCost(costs.value);
  } else {
    warnings.push(`费用读取失败：${safeMessage(costs.reason?.message || costs.reason)}`);
  }

  if (usage.status === 'rejected' && costs.status === 'rejected') {
    return {
      ok: false,
      key: 'anthropic',
      label: 'Anthropic',
      error: warnings.join('；') || 'Anthropic 用量读取失败',
    };
  }

  return {
    ok: true,
    key: 'anthropic',
    label: 'Anthropic',
    data: {
      spent,
      currency: 'USD',
      requests,
      inputTokens,
      outputTokens,
      period: window.period,
    },
    warnings,
  };
}

async function fetchOpenRouter(key, now) {
  const window = monthWindow(now);
  const payload = await requestJson('https://openrouter.ai/api/v1/key', {
    headers: { Authorization: `Bearer ${key}` },
  });
  const info = payload?.data || payload || {};
  const hasMonthly = info.usage_monthly !== undefined && info.usage_monthly !== null;
  const warnings = [
    'OpenRouter 只提供 Key 级月用量，无法拆分到单模型；当前卡片按这个 Key 汇总。',
  ];
  if (!hasMonthly) {
    warnings.push('接口未返回 usage_monthly，未写入本月花费。');
  }
  return {
    ok: true,
    key: 'openrouter',
    label: 'OpenRouter',
    data: {
      spent: hasMonthly ? round(toNumber(info.usage_monthly)) : null,
      currency: 'USD',
      requests: null,
      inputTokens: null,
      outputTokens: null,
      period: window.period,
      usageTotal: info.usage !== undefined ? round(toNumber(info.usage)) : null,
      limit: info.limit !== undefined ? round(toNumber(info.limit), 4) : null,
      remaining: info.limit_remaining !== undefined ? round(toNumber(info.limit_remaining), 4) : null,
    },
    warnings,
  };
}

async function fetchDeepSeek(key, now) {
  const window = monthWindow(now);
  const payload = await requestJson('https://api.deepseek.com/user/balance', {
    headers: { Authorization: `Bearer ${key}` },
  });
  const balance = (payload?.balance_infos || []).map((row) => ({
    currency: String(row?.currency || 'CNY').toUpperCase(),
    total: String(row?.total_balance ?? '0'),
    granted: String(row?.granted_balance ?? '0'),
    toppedUp: String(row?.topped_up_balance ?? '0'),
  }));
  return {
    ok: true,
    key: 'deepseek',
    label: 'DeepSeek',
    data: {
      spent: null,
      currency: balance[0]?.currency || 'CNY',
      requests: null,
      inputTokens: null,
      outputTokens: null,
      period: window.period,
      available: payload?.is_available !== false,
      balance,
    },
    warnings: ['DeepSeek 只提供账户余额，不提供本月请求、Token 或花费历史；这些字段仍需手动记录。'],
  };
}

function mockResult(key, now) {
  const period = monthWindow(now).period;
  const base = { ok: true, key, label: PROVIDER_META[key].label, warnings: [], mock: true };
  if (key === 'openai') {
    return {
      ...base,
      data: { spent: 18.42, currency: 'USD', requests: 1736, inputTokens: 3320000, outputTokens: 910000, period, tokensPartial: true },
    };
  }
  if (key === 'anthropic') {
    return {
      ...base,
      data: { spent: 9.35, currency: 'USD', requests: 712, inputTokens: 2050000, outputTokens: 468000, period },
    };
  }
  if (key === 'openrouter') {
    return {
      ...base,
      data: { spent: 9.12, currency: 'USD', requests: null, inputTokens: null, outputTokens: null, period, usageTotal: 12.4, limit: 15, remaining: 5.88 },
      warnings: ['Mock 数据：OpenRouter 只提供 Key 级月用量，无法拆分到单模型。'],
    };
  }
  return {
    ...base,
    data: {
      spent: null,
      currency: 'CNY',
      requests: null,
      inputTokens: null,
      outputTokens: null,
      period,
      available: true,
      balance: [
        { currency: 'CNY', total: '110.00', granted: '10.00', toppedUp: '100.00' },
      ],
    },
    warnings: ['Mock 数据：DeepSeek 只提供账户余额。'],
  };
}

async function fetchProviderUsage(provider, key, now = new Date()) {
  const meta = PROVIDER_META[provider];
  if (!meta) throw new Error(`不支持的同步服务商：${provider}`);
  if (!key) {
    return {
      ok: false,
      key: provider,
      label: meta.label,
      error: `未配置 ${meta.label} 的 ${meta.credential}`,
    };
  }
  if (isMock()) return mockResult(provider, now);
  if (provider === 'openai') return fetchOpenAI(key, now);
  if (provider === 'anthropic') return fetchAnthropic(key, now);
  if (provider === 'openrouter') return fetchOpenRouter(key, now);
  if (provider === 'deepseek') return fetchDeepSeek(key, now);
  throw new Error(`不支持的同步服务商：${provider}`);
}

async function fetchAllProviders(keys, now = new Date()) {
  const providers = await Promise.all(
    PROVIDER_KEYS.map(async (key) => {
      if (isMock()) return mockResult(key, now);
      if (!keys?.[key]) {
        return {
          ok: false,
          skipped: true,
          key,
          label: PROVIDER_META[key].label,
          error: `未配置 ${PROVIDER_META[key].label} 的 ${PROVIDER_META[key].credential}`,
        };
      }
      try {
        return await fetchProviderUsage(key, keys?.[key], now);
      } catch (error) {
        return {
          ok: false,
          key,
          label: PROVIDER_META[key].label,
          error: safeMessage(error?.message || error),
        };
      }
    }),
  );
  const errors = providers
    .filter((result) => !result.ok && !result.skipped)
    .map((result) => `${result.label}: ${result.error}`);
  const skipped = providers.filter((result) => result.skipped).length;
  return {
    ok: true,
    service: 'nowopc-ai-sync',
    generatedAt: now.toISOString(),
    period: monthWindow(now).period,
    mock: isMock(),
    providers,
    errors,
    summary: {
      total: providers.length,
      ok: providers.filter((item) => item.ok).length,
      failed: errors.length,
      skipped,
      configured: providers.length - skipped,
    },
  };
}

module.exports = {
  PROVIDER_META,
  PROVIDER_KEYS,
  fetchAllProviders,
  fetchProviderUsage,
  isMock,
  monthWindow,
  safeMessage,
};
