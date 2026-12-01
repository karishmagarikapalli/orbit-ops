import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const assets = new Map([
  ['index.html', 'text/html; charset=utf-8'], ['styles.css', 'text/css; charset=utf-8'],
  ['app.js', 'text/javascript; charset=utf-8'], ['engine.js', 'text/javascript; charset=utf-8'],
  ['orbit.svg', 'image/svg+xml']
]);
const port = Number(process.env.PORT || 4173);
createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    // The preview also serves /orbit-ops/ to exercise project Pages URLs.
    const name = pathname.replace(/^\/orbit-ops(?=\/)/, '').replace(/^\//, '') || 'index.html';
    if (!assets.has(name) || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404); res.end('Not found'); return;
    }
    const body = await readFile(path.join(root, name));
    res.writeHead(200, { 'Content-Type': assets.get(name), 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(500); res.end('Preview error');
  }
}).listen(port, '127.0.0.1', () => console.log(`Orbit Ops preview: http://127.0.0.1:${port}/orbit-ops/`));
