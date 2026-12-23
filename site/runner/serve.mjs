// `npm start`: serves the built website (dist/) on this computer only, with
// the Run buttons working. Use it in a classroom; use `npm run dev` to edit.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachRunner } from './runner.mjs';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const port = Number(process.env.PORT) || 4321;
const host = '127.0.0.1'; // this computer only

if (!existsSync(join(root, 'index.html'))) {
  console.error('The website is not built yet. Run: npm run build');
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8', '.py': 'text/x-python; charset=utf-8', '.xml': 'application/xml',
};

function find(urlPath) {
  let p;
  try {
    p = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return null;
  }
  const full = normalize(join(root, p));
  if (!full.startsWith(root.endsWith(sep) ? root : root + sep) && full !== root.replace(/[\\/]$/, '')) return null;
  for (const f of [full, join(full, 'index.html'), full + '.html']) {
    if (existsSync(f) && statSync(f).isFile()) return f;
  }
  return null;
}

const server = createServer((req, res) => {
  const file = find(req.url || '/');
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    const nf = join(root, '404.html');
    return existsSync(nf) ? createReadStream(nf).pipe(res) : res.end('Not found');
  }
  const size = statSync(file).size;
  const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (range && size) {
    // videos need byte ranges to seek
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    return createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
  createReadStream(file).pipe(res);
});

attachRunner(server);
server.listen(port, host, () => {
  console.log(`\n  SO-101 Starter is running: http://localhost:${port}/\n  Open that address in Chrome, Edge or Firefox. Keep this window open; press Ctrl+C to quit.\n`);
});
