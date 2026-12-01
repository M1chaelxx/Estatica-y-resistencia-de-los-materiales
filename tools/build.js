#!/usr/bin/env node
/* Genera dist/ (copia src/ y estampa el service worker con versión y lista de precache). node tools/build.js [--out dir] */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SRC = path.resolve(__dirname, '../src');
const walk = (d, b = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), b) : [path.relative(b, path.join(d, e.name)).split(path.sep).join('/')])).sort();
function build(out = path.resolve(__dirname, '../dist')) {
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const files = walk(SRC), h = crypto.createHash('sha256');
  for (const f of files) { const data = fs.readFileSync(path.join(SRC, f)); h.update(f); h.update(data); fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), data); }
  const version = h.digest('hex').slice(0, 10), pre = ['./', ...files.filter((f) => f !== 'sw.js' && f !== '_headers').map((f) => './' + f)];
  const sw = fs.readFileSync(path.join(SRC, 'sw.js'), 'utf8').replace("'__VERSION__'", JSON.stringify(version)).replace('/*__PRECACHE__*/ []', JSON.stringify(pre));
  fs.writeFileSync(path.join(out, 'sw.js'), sw); return { out, files, version };
}
module.exports = { build };
if (require.main === module) { const i = process.argv.indexOf('--out'), r = build(i > -1 ? process.argv[i + 1] : undefined); console.log(`dist listo: ${r.files.length} archivos, versión ${r.version}`); }
