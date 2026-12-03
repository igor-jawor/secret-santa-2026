// Local dev server: static files + the real Code.gs running in-memory at POST /api.
// Usage: node dev/server.js   then open http://localhost:8080  (group code: xmas, admin password: admin)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadBackend } = require('./gas-shim');

const root = path.join(__dirname, '..');
const backend = loadBackend();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/api') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      try { res.end(JSON.stringify(backend.call(JSON.parse(body)))); } catch (e) { res.statusCode = 500; res.end('{}'); }
    });
    return;
  }
  if (url.pathname === '/dev/outbox') {
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify(backend.outbox));
  }
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const full = path.join(root, file);
  if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory() || file.startsWith('dev')) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  let data = fs.readFileSync(full);
  if (file === 'config.js') data = data.toString().replace("BACKEND_URL: ''", "BACKEND_URL: '/api'");
  res.setHeader('Content-Type', types[path.extname(full)] || 'application/octet-stream');
  res.end(data);
}).listen(process.env.PORT || 8080, () => console.log('Dev server on http://localhost:' + (process.env.PORT || 8080)));
