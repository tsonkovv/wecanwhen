// Serves the static export like Hostinger does: clean URLs, 404 page and the
// `Header always set` lines from public/.htaccess (incl. CSP). Usage: node e2e/serve.cjs [port]
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'out');
const port = Number(process.argv[2] || process.env.PORT || 3100);
const headers = [...fs.readFileSync(path.join(__dirname, '..', 'public', '.htaccess'), 'utf8')
  .matchAll(/^\s*Header always set (\S+) "(.*)"\s*$/gm)].map((m) => [m[1], m[2]]);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const file = (p) => { try { return fs.statSync(p).isFile() ? p : null; } catch { return null; } };
http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/+$/, '') || '/';
  const base = path.join(root, path.normalize(url).replace(/^(\.\.[/\\])+/, ''));
  const hit = url === '/' ? file(path.join(root, 'index.html')) : file(base) || file(base + '.html');
  for (const [k, v] of headers) res.setHeader(k, v);
  const target = hit || path.join(root, '404.html');
  res.writeHead(hit ? 200 : 404, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
}).listen(port, () => console.log(`serving out/ on http://localhost:${port} with ${headers.length} .htaccess headers`));
