#!/usr/bin/env node
/* Servidor estático mínimo: node tools/serve.js [carpeta=src] [puerto=8080] */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
function createServer(dir) { const root = path.resolve(dir); return http.createServer((q, s) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.normalize(path.join(root, p)); if (!f.startsWith(root)) { s.writeHead(403); return s.end(); } fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); return s.end('404'); } s.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); s.end(d); }); }); }
module.exports = { createServer };
if (require.main === module) createServer(process.argv[2] || 'src').listen(+process.argv[3] || 8080, () => console.log('http://localhost:' + (process.argv[3] || 8080)));
