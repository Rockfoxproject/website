// Local preview that behaves like Cloudflare Pages: builds the site, serves dist/ with
// clean URLs, _redirects, the 404 page and the CSP from _headers, and rebuilds on changes.
// No dependencies. Run with: node dev.mjs   (PORT=3000 node dev.mjs for another port)
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const PORT = Number(process.env.PORT) || 8788;
const OUT = resolve('dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

const build = () => spawnSync(process.execPath, ['build.mjs'], { stdio: 'inherit' }).status === 0;
if (!build()) process.exit(1);

const read = (name) => { try { return readFileSync(join(OUT, name), 'utf8'); } catch { return ''; } };
const inside = (f) => f === OUT || f.startsWith(OUT + sep);

createServer((req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400); return res.end(); }

  const csp = read('_headers').match(/Content-Security-Policy: (.*)/)?.[1];
  const headers = { 'Cache-Control': 'no-store', ...(csp && { 'Content-Security-Policy': csp }) };

  for (const line of read('_redirects').split('\n')) {
    const [from, to, code] = line.trim().split(/\s+/);
    if (from && from === path) { res.writeHead(Number(code) || 302, { ...headers, Location: to }); return res.end(); }
  }
  if (path.endsWith('.html')) {
    res.writeHead(308, { ...headers, Location: path.replace(/(\/index)?\.html$/, '') || '/' });
    return res.end();
  }

  const target = resolve(join(OUT, path === '/' ? 'index.html' : path));
  const file = inside(target) && !/^\/_(headers|redirects)$/.test(path)
    ? [target, `${target}.html`, join(target, 'index.html')].find((f) => inside(f) && existsSync(f) && statSync(f).isFile())
    : null;

  if (!file) {
    res.writeHead(404, { ...headers, 'Content-Type': TYPES['.html'] });
    return res.end(read('404.html'));
  }
  res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(PORT, () => console.log(`\nRockfoxproject site: http://localhost:${PORT}  (Ctrl+C to stop)\n`));

// Rebuild when a source file changes. Polling is used because file watchers miss
// editors that replace files instead of writing into them.
const snapshot = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = join(dir, e.name);
  return e.isDirectory() ? snapshot(p) : [`${p}:${statSync(p).mtimeMs}:${statSync(p).size}`];
});
const state = () => [...snapshot('src'), ...snapshot('legal'), ...['projects.json', 'build.mjs'].map((f) => `${f}:${statSync(f).mtimeMs}`)].join('|');
let last = state();
setInterval(() => {
  let now;
  try { now = state(); } catch { return; }
  if (now === last) return;
  last = now;
  console.log('Change detected, rebuilding...');
  build();
}, 600);
