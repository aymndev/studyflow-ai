// Shows the built website on this computer only: npm run website:preview
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const dist = path.join(import.meta.dirname, 'dist'), port = Number(process.env.PORT) || 4300;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.xml': 'application/xml' };
http.createServer((req, res) => {
  let file;
  try { file = path.join(dist, path.normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname))); } catch { res.writeHead(400).end(); return; }
  if (file.endsWith(path.sep)) file += 'index.html';
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end('Not found'); return; }
  const size = fs.statSync(file).size, head = { 'content-type': TYPES[path.extname(file)] || 'text/plain; charset=utf-8', 'accept-ranges': 'bytes' };
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); // videos need ranges to jump to a step
  const from = range ? +range[1] : 0, to = range?.[2] ? Math.min(+range[2], size - 1) : size - 1;
  if (from > to) { res.writeHead(416, { 'content-range': `bytes */${size}` }).end(); return; }
  res.writeHead(range ? 206 : 200, { ...head, 'content-length': to - from + 1, ...(range && { 'content-range': `bytes ${from}-${to}/${size}` }) });
  fs.createReadStream(file, { start: from, end: to }).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Website: http://localhost:${port}`));
