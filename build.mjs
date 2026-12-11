// Builds src/ into dist/: fills in partials and the projects from projects.json,
// fingerprints CSS/JS for long-term caching and writes sitemap.xml.
// No dependencies. Run with: node build.mjs
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SITE = 'https://rockfoxproject.com';
const SRC = 'src';
const OUT = 'dist';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const fail = (msg) => { console.error(`build failed: ${msg}`); process.exit(1); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isUrl = (u) => typeof u === 'string' && (/^\/(?!\/)/.test(u) || /^https:\/\//.test(u));

function loadProjects() {
  let data;
  try { data = JSON.parse(readFileSync('projects.json', 'utf8')); }
  catch (e) { fail(`projects.json is not valid JSON (${e.message})`); }
  const list = data?.projects;
  if (!Array.isArray(list) || list.length === 0) fail('projects.json needs a non-empty "projects" list');
  list.forEach((p, i) => {
    const where = `projects.json, project ${i + 1}`;
    if (typeof p.name !== 'string' || !p.name.trim()) fail(`${where}: "name" is missing`);
    if (!isUrl(p.url)) fail(`${where}: "url" must start with / or https://`);
    for (const key of ['summary', 'label']) if (p[key] !== undefined && typeof p[key] !== 'string') fail(`${where}: "${key}" must be text`);
    if (p.icon !== undefined) {
      if (!isUrl(p.icon)) fail(`${where}: "icon" must start with / or https://`);
      if (p.icon.startsWith('/') && !existsSync(join(SRC, p.icon))) fail(`${where}: icon file src${p.icon} not found`);
    }
    if (p.date !== undefined) {
      const ok = /^\d{4}-\d{2}-\d{2}$/.test(p.date) && !Number.isNaN(Date.parse(`${p.date}T00:00:00Z`));
      if (!ok) fail(`${where}: "date" must look like 2026-12-08`);
    }
  });
  return list
    .map((p, i) => ({ ...p, i }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.i - b.i);
}

const formatDate = (d) => { const [y, m, day] = d.split('-').map(Number); return `${day} ${MONTHS[m - 1]} ${y}`; };
const linkAttrs = (url) => (url.startsWith('https://') ? ' rel="noopener"' : '');
const icon = (p, size) => (p.icon ? `<img src="${esc(p.icon)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">` : `<span class="ph" aria-hidden="true">${esc(p.name[0])}</span>`);
const ARROW = '<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';

function menuHtml(projects, page) {
  return projects.map((p) => {
    const current = p.url === page ? ' aria-current="page"' : '';
    return `<li><a href="${esc(p.url)}"${linkAttrs(p.url)}${current}>${icon(p, 40)}<span><strong>${esc(p.name)}</strong>${p.summary ? `<small>${esc(p.summary)}</small>` : ''}</span></a></li>`;
  }).join('\n');
}

function feedHtml(projects) {
  return projects.map((p) => `<li data-reveal>
<a class="card" href="${esc(p.url)}"${linkAttrs(p.url)}>
${icon(p, 56)}
<div class="card-body">
<div class="card-top"><h3>${esc(p.name)}</h3>${p.label ? `<span class="beta">${esc(p.label)}</span>` : ''}</div>
${p.summary ? `<p class="card-text">${esc(p.summary)}</p>` : ''}
${p.date ? `<time datetime="${p.date}">${formatDate(p.date)}</time>` : ''}
</div>
${ARROW}
</a>
</li>`).join('\n');
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function fingerprint(file) {
  const body = readFileSync(join(OUT, file));
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 10);
  const hashed = file.replace(/(\.[a-z]+)$/, `.${hash}$1`);
  renameSync(join(OUT, file), join(OUT, hashed));
  return [`/${file.split(sep).join('/')}`, `/${hashed.split(sep).join('/')}`];
}

function pagePath(file) {
  const rel = relative(OUT, file).split(sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return `/${rel.slice(0, -'index.html'.length)}`;
  return `/${rel.replace(/\.html$/, '')}`;
}

const projects = loadProjects();
rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true, filter: (p) => !p.split(sep).includes('partials') });

const assets = [join('assets', 'css', 'style.css'), join('assets', 'js', 'main.js')].map(fingerprint);
const partials = Object.fromEntries(['header', 'footer'].map((n) => [n, readFileSync(join(SRC, 'partials', `${n}.html`), 'utf8').trim()]));
const year = String(new Date().getUTCFullYear());
const pages = [];

for (const file of walk(OUT).filter((f) => f.endsWith('.html'))) {
  const page = pagePath(file);
  let html = readFileSync(file, 'utf8')
    .replace('<!--#header-->', partials.header)
    .replace('<!--#footer-->', partials.footer)
    .replace('<!--#menu-->', menuHtml(projects, page))
    .replace('<!--#feed-->', feedHtml(projects))
    .replaceAll('<!--#year-->', year);
  for (const [from, to] of assets) html = html.replaceAll(from, to);
  if (html.includes('<!--#')) fail(`${file} has an unknown <!--# --> marker`);
  writeFileSync(file, html);
  if (!/<meta name="robots" content="[^"]*noindex/.test(html)) pages.push(page);
}

pages.sort((a, b) => a.length - b.length || a.localeCompare(b));
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}
</urlset>
`);

console.log(`built ${pages.length} pages, ${projects.length} projects`);
