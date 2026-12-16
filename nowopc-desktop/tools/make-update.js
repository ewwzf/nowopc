'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const version = (args[0] || '').replace(/^v/i, '').trim();
const notes = args[1] || '';
const sourceArg = args[2] || '';
const minShell = process.env.NOWOPC_MIN_SHELL || '1.3.2';

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('用法: node tools/make-update.js <版本号，如 1.3.3> [更新说明] [源 HTML]');
  process.exit(1);
}

const source = path.resolve(sourceArg ? (path.isAbsolute(sourceArg) ? sourceArg : path.join(root, sourceArg)) : path.join(root, 'app', 'index.html'));
if (!fs.existsSync(source)) {
  console.error('找不到内容文件:', source);
  process.exit(1);
}

const outDir = path.join(root, 'updates');
fs.mkdirSync(outDir, { recursive: true });
const assetName = `nowopc-${version}.html`;
const assetPath = path.join(outDir, assetName);
fs.copyFileSync(source, assetPath);
const buffer = fs.readFileSync(assetPath);
const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
const manifest = {
  version,
  url: assetName,
  sha256,
  minShell,
  notes,
  published_at: new Date().toISOString(),
};
fs.writeFileSync(path.join(outDir, 'latest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(JSON.stringify({
  version,
  assetPath,
  manifestPath: path.join(outDir, 'latest.json'),
  sha256,
  bytes: buffer.length,
  minShell,
}, null, 2));
