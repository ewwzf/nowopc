const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const CACHE_TTL = 90 * 1000;
const ROOT_LIMIT = 6000;
const RESULT_LIMIT = 200;
const CONTENT_FILE_LIMIT = 600;
const CONTENT_FILE_BYTES = 1250 * 1024;
const SKIP_NAMES = new Set(['$Recycle.Bin', 'System Volume Information', '.git', 'node_modules']);
const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.json', '.csv', '.tsv', '.log', '.html', '.htm',
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.css', '.scss', '.less',
  '.yml', '.yaml', '.toml', '.ini', '.xml', '.sql', '.py', '.go', '.rs',
  '.java', '.c', '.h', '.cpp', '.hpp', '.sh', '.ps1', '.bat', '.env', '.conf',
]);

let cache = new Map();
let cacheStamp = 0;

function assertRoots(roots) {
  if (!Array.isArray(roots) || !roots.length) throw new Error('请选择至少一个搜索目录');
  const unique = [];
  for (const value of roots.slice(0, 8)) {
    if (typeof value !== 'string' || !path.isAbsolute(value) || value.length > 4096) continue;
    if (!fs.existsSync(value)) continue;
    const resolved = path.resolve(value);
    if (!unique.includes(resolved)) unique.push(resolved);
  }
  if (!unique.length) throw new Error('搜索目录不存在');
  return unique;
}

async function buildRoot(root, out, limit) {
  let count = 0;
  let truncated = false;
  async function walk(dir) {
    if (count >= limit) {
      truncated = true;
      return;
    }
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (count >= limit) {
        truncated = true;
        return;
      }
      if (SKIP_NAMES.has(entry.name) || entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      let stat;
      try {
        stat = await fsp.stat(full);
      } catch {
        continue;
      }
      const isDir = entry.isDirectory();
      out.push({
        name: entry.name,
        path: full,
        parent: path.dirname(full),
        isDir,
        size: isDir ? 0 : stat.size,
        mtime: stat.mtimeMs,
        ext: isDir ? '' : path.extname(entry.name).toLowerCase(),
      });
      count += 1;
      if (isDir) await walk(full);
    }
  }
  await walk(root);
  return { count, truncated };
}

async function getIndex(roots, refresh) {
  const key = roots.slice().sort().join('|');
  const cached = cache.get(key);
  if (!refresh && cached && Date.now() - cached.at < CACHE_TTL) {
    return { ...cached, cacheHit: true };
  }
  const entries = [];
  let truncated = false;
  let scannedRoots = 0;
  for (const root of roots) {
    const result = await buildRoot(root, entries, ROOT_LIMIT);
    scannedRoots += 1;
    if (result.truncated) truncated = true;
  }
  const value = { at: Date.now(), key, roots, entries, truncated, scannedRoots };
  cache.set(key, value);
  if (cache.size > 4) {
    for (const oldKey of cache.keys()) {
      if (oldKey !== key) {
        cache.delete(oldKey);
        break;
      }
    }
  }
  cacheStamp += 1;
  return { ...value, cacheHit: false, cacheStamp };
}

function snippetAround(text, query, radius = 54) {
  const lower = text.toLowerCase();
  const at = lower.indexOf(query);
  if (at < 0) return '';
  const start = Math.max(0, at - radius);
  const end = Math.min(text.length, at + query.length + radius);
  let snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
  if (start > 0) snippet = '…' + snippet;
  if (end < text.length) snippet += '…';
  return snippet;
}

async function contentMatches(index, query, already) {
  const hits = [];
  let checked = 0;
  for (const entry of index.entries) {
    if (hits.length >= 80) break;
    if (entry.isDir || already.has(entry.path)) continue;
    if (!TEXT_EXTENSIONS.has(entry.ext) || entry.size <= 0 || entry.size > CONTENT_FILE_BYTES) continue;
    checked += 1;
    if (checked > CONTENT_FILE_LIMIT) break;
    try {
      const text = await fsp.readFile(entry.path, 'utf8');
      const lower = text.toLowerCase();
      const at = lower.indexOf(query);
      if (at < 0) continue;
      hits.push({ ...entry, matchType: 'content', snippet: snippetAround(text, query) });
    } catch {
      // Binary, locked or non-UTF8 files are skipped.
    }
  }
  return hits;
}

async function searchFiles(payload) {
  const query = String(payload?.query || '').trim();
  if (!query || query.length > 80) throw new Error('搜索词需要 1–80 个字符');
  const roots = assertRoots(payload.roots);
  const started = Date.now();
  const index = await getIndex(roots, !!payload.refresh);
  const needle = query.toLowerCase();
  const byPath = new Map();
  for (const entry of index.entries) {
    if (entry.name.toLowerCase().includes(needle)) {
      byPath.set(entry.path, { ...entry, matchType: 'name', snippet: '' });
    }
  }
  if (payload.content && needle.length >= 2) {
    const contentHits = await contentMatches(index, needle, byPath);
    for (const entry of contentHits) byPath.set(entry.path, entry);
  }
  const items = Array.from(byPath.values())
    .sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(needle) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(needle) ? 0 : 1;
      if (a.matchType !== b.matchType) return a.matchType === 'name' ? -1 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return b.mtime - a.mtime;
    })
    .slice(0, RESULT_LIMIT);
  return {
    items,
    total: byPath.size,
    scanned: index.entries.length,
    truncated: index.truncated || byPath.size > RESULT_LIMIT,
    roots,
        tookMs: Date.now() - started,
    cacheHit: index.cacheHit,
    content: !!payload.content,
  };
}

module.exports = { searchFiles };
