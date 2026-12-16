#!/usr/bin/env node
/**
 * NOWOPC 自检脚本（零依赖）
 *
 * 用法：node scripts/check.mjs
 *
 * 检查内容：
 *   1. 所有 JS 文件的语法（node --check）
 *   2. 页面内联脚本的语法（vm.Script 编译）
 *   3. JSON-LD 与关键 JSON 文件能否解析
 *   4. 官网页面与 README 的相对链接 / 资源引用是否存在
 *   5. LICENSE 是否为 GNU AGPL-3.0 全文
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => relative(ROOT, p).split(sep).join('/');

let failed = 0;
let passed = 0;

function ok(msg) {
  passed += 1;
  console.log(`  \u2713 ${msg}`);
}

function fail(msg) {
  failed += 1;
  console.log(`  \u2717 ${msg}`);
}

function section(title) {
  console.log(`\n${title}`);
}

function walk(dir, filter, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'dist' || name === '_private' || name === 'build' || name === 'updates') continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, filter, acc);
    else if (filter(full)) acc.push(full);
  }
  return acc;
}

/* ---------- 1. JS 文件语法 ---------- */
section('JS syntax (node --check)');
const jsFiles = [
  ...walk(join(ROOT, 'nowopc-desktop'), (f) => f.endsWith('.js')),
  ...walk(join(ROOT, 'nowopc-android'), (f) => f.endsWith('.js')),
  ...walk(join(ROOT, 'assets'), (f) => f.endsWith('.js')),
  ...walk(join(ROOT, 'scripts'), (f) => f.endsWith('.mjs') && !f.endsWith('check.mjs')),
];
for (const f of jsFiles) {
  const res = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (res.status === 0) ok(rel(f));
  else fail(`${rel(f)} — ${(res.stderr || '').trim().split('\n')[0]}`);
}
if (!jsFiles.length) fail('no JS files found');

/* ---------- 2. 内联脚本语法 ---------- */
section('Inline scripts (vm.Script compile)');
const htmlFiles = [
  ...walk(ROOT, (f) => dirname(f) === ROOT && f.endsWith('.html')),
  join(ROOT, 'nowopc-desktop', 'app', 'index.html'),
  join(ROOT, 'nowopc-android', 'app', 'assets', 'app', 'index.html'),
];
const jsonLd = [];
for (const f of htmlFiles) {
  if (!existsSync(f)) {
    fail(`missing ${rel(f)}`);
    continue;
  }
  const html = readFileSync(f, 'utf8');
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  let count = 0;
  let bad = 0;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    if (/\bsrc\s*=/.test(attrs)) continue;
    const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
    const type = (typeMatch ? typeMatch[1] : 'text/javascript').toLowerCase();
    if (type.includes('ld+json')) {
      jsonLd.push({ file: f, body });
      continue;
    }
    if (!type.includes('javascript') && type !== 'module') continue;
    if (!body.trim()) continue;
    count += 1;
    try {
      new vm.Script(body, { filename: rel(f) });
    } catch (err) {
      bad += 1;
      fail(`${rel(f)} inline script #${count}: ${err.message}`);
    }
  }
  if (bad === 0) ok(`${rel(f)} (${count} inline script${count === 1 ? '' : 's'})`);
}

/* ---------- 3. JSON / JSON-LD ---------- */
section('JSON & JSON-LD');
for (const { file, body } of jsonLd) {
  try {
    JSON.parse(body);
    ok(`JSON-LD in ${rel(file)}`);
  } catch (err) {
    fail(`JSON-LD in ${rel(file)}: ${err.message}`);
  }
}
const jsonFiles = [
  'site-config.json',
  'site-config.example.json',
  'nowopc-desktop/package.json',
  'nowopc-desktop/package-lock.json',
];
for (const j of jsonFiles) {
  const f = join(ROOT, j);
  if (!existsSync(f)) continue;
  try {
    JSON.parse(readFileSync(f, 'utf8'));
    ok(j);
  } catch (err) {
    fail(`${j}: ${err.message}`);
  }
}

/* ---------- 4. 链接与资源引用 ---------- */
section('Links & assets');
const sitePages = ['index.html', 'nowopc.html', 'product.html', 'modules.html', 'method.html', 'data.html', 'license.html', 'about.html'];
const isExternal = (u) => /^(https?:)?\/\//i.test(u) || /^(mailto:|tel:|javascript:|data:|#)/i.test(u);
const cleanUrl = (u) => u.split('#')[0].split('?')[0].trim();

function checkRefs(file, html) {
  let missing = 0;
  const refs = new Set();
  const attrRe = /\b(?:href|src)\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = attrRe.exec(html))) refs.add(m[1]);
  for (const raw of refs) {
    if (!raw || isExternal(raw)) continue;
    const url = decodeURIComponent(cleanUrl(raw));
    if (!url) continue;
    const target = url.startsWith('/') ? join(ROOT, url.slice(1)) : resolve(dirname(file), url);
    if (!existsSync(target)) {
      missing += 1;
      fail(`${rel(file)} -> ${raw}`);
    }
  }
  if (missing === 0) ok(`${rel(file)} (${refs.size} refs)`);
}

for (const page of sitePages) {
  const f = join(ROOT, page);
  if (!existsSync(f)) {
    fail(`missing ${page}`);
    continue;
  }
  checkRefs(f, readFileSync(f, 'utf8'));
}

// site-config assets
const cfgFile = join(ROOT, 'site-config.json');
if (existsSync(cfgFile)) {
  const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'));
  for (const k of ['logoUrl', 'faviconUrl']) {
    if (cfg[k] && !isExternal(cfg[k]) && !existsSync(resolve(ROOT, cfg[k]))) fail(`site-config.json ${k} -> ${cfg[k]}`);
    else if (cfg[k]) ok(`site-config.json ${k}`);
  }
}

// README relative refs
for (const md of ['README.md', 'README.en.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', 'docs/ARCHITECTURE.md', 'docs/DESIGN.md', 'docs/FAQ.md']) {
  const f = join(ROOT, md);
  if (!existsSync(f)) {
    fail(`missing ${md}`);
    continue;
  }
  const text = readFileSync(f, 'utf8');
  let missing = 0;
  let total = 0;
  const check = (raw) => {
    if (!raw || isExternal(raw) || raw.startsWith('..')) return;
    const url = decodeURIComponent(cleanUrl(raw));
    if (!url) return;
    total += 1;
    const target = resolve(dirname(f), url);
    if (!existsSync(target)) {
      missing += 1;
      fail(`${md} -> ${raw}`);
    }
  };
  for (const m of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) check(m[1]);
  for (const m of text.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) check(m[1]);
  if (missing === 0) ok(`${md} (${total} relative refs)`);
}

/* ---------- 5. LICENSE ---------- */
section('License');
const lic = join(ROOT, 'LICENSE');
if (!existsSync(lic)) {
  fail('LICENSE is missing');
} else {
  const text = readFileSync(lic, 'utf8');
  if (text.includes('GNU AFFERO GENERAL PUBLIC LICENSE') && text.includes('Version 3, 19 November 2007')) ok('LICENSE is GNU AGPL-3.0');
  else fail('LICENSE is not the GNU AGPL-3.0 text');
  if (text.length > 30000) ok(`LICENSE length ${text.length} chars`);
  else fail('LICENSE looks truncated');
}

/* ---------- summary ---------- */
console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'} — ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);