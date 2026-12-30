// Builds src/ into dist/: fills in partials and the projects from projects.json, turns the
// Markdown files in legal/ into pages, fingerprints CSS/JS and writes sitemap.xml.
// No dependencies. Run with: node build.mjs
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

const SITE = 'https://rockfoxproject.com';
const SRC = 'src';
const OUT = 'dist';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LEGAL = [
  { md: 'terms.md', out: 'terms.html', image: 'og-home.png', description: 'The general terms for the website, projects and software of Rockfoxproject.' },
  { md: 'privacy.md', out: 'privacy.html', image: 'og-home.png', description: 'How Rockfoxproject handles data on its website and when you contact it.' },
  { md: 'rockfox-browser-terms.md', out: 'browser/terms.html', image: 'og-browser.png', description: 'The terms for Rockfox, the web browser made by Rockfoxproject.' },
  { md: 'rockfox-browser-privacy.md', out: 'browser/privacy.html', image: 'og-browser.png', description: 'The privacy policy of Rockfox, the web browser made by Rockfoxproject.' },
];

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

// A small Markdown subset: headings, paragraphs, lists, bold, italic, code and links.
function inline(text, where) {
  const marks = /\[([^\]]+)\]\(([^)\s]+)\)|<([^\s<>@]+@[^\s<>@]+)>|<(https?:\/\/[^\s<>]+)>|\*\*(.+?)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*|`([^`]+)`/g;
  let out = '';
  let last = 0;
  for (const m of text.matchAll(marks)) {
    const [all, label, url, mail, auto, bold, italic, code] = m;
    out += esc(text.slice(last, m.index));
    last = m.index + all.length;
    if (label) {
      if (!/^(https?:\/\/|mailto:|\/(?!\/)|#)/.test(url)) fail(`${where}: this link is not allowed: ${url}`);
      out += `<a href="${esc(url)}">${inline(label, where)}</a>`;
    } else if (mail) out += `<a href="mailto:${esc(mail)}">${esc(mail)}</a>`;
    else if (auto) out += `<a href="${esc(auto)}">${esc(auto)}</a>`;
    else if (bold) out += `<strong>${inline(bold, where)}</strong>`;
    else if (italic) out += `<em>${inline(italic, where)}</em>`;
    else out += `<code>${esc(code)}</code>`;
  }
  return out + esc(text.slice(last));
}

function markdown(source, where) {
  const blocks = [];
  let open = null;
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) { open = null; continue; }
    if (/^\s*(```|~~~|>|\||!\[|#{4})|^\s+([-*+]|\d+\.)\s|^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) fail(`${where}: this Markdown is not supported: ${line.trim()}`);
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    const item = line.match(/^(?:([-*+])|\d+\.)\s+(.*)$/);
    if (heading) { blocks.push({ tag: `h${heading[1].length}`, text: heading[2].trim() }); open = null; }
    else if (item) {
      const tag = item[1] ? 'ul' : 'ol';
      if (open?.tag !== tag) blocks.push(open = { tag, items: [] });
      open.items.push(item[2].trim());
    } else if (open?.items) open.items[open.items.length - 1] += ` ${line.trim()}`;
    else if (open) open.text += ` ${line.trim()}`;
    else blocks.push(open = { tag: 'p', text: line.trim() });
  }
  return blocks;
}

function buildLegal() {
  const template = readFileSync(join(SRC, 'partials', 'legal.html'), 'utf8');
  for (const page of LEGAL) {
    const where = `legal/${page.md}`;
    if (!existsSync(where)) fail(`${where} not found`);
    const blocks = markdown(readFileSync(where, 'utf8'), where);
    const name = blocks[0]?.tag === 'h1' ? blocks[0].text : fail(`${where} must start with a "# Title" line`);
    const body = blocks.map((b) => {
      if (b.items) return `<${b.tag}>\n${b.items.map((i) => `<li>${inline(i, where)}</li>`).join('\n')}\n</${b.tag}>`;
      const cls = b.text.startsWith('Last updated:') ? ' class="updated"' : '';
      return `<${b.tag}${cls}>${inline(b.text, where)}</${b.tag}>`;
    }).join('\n');
    const values = {
      title: esc(name.includes('Rockfoxproject') ? name : `${name} · Rockfoxproject`),
      description: esc(page.description),
      url: `${SITE}/${page.out.replace(/\.html$/, '')}`,
      image: `${SITE}/assets/img/${page.image}`,
      body,
    };
    mkdirSync(join(OUT, dirname(page.out)), { recursive: true });
    writeFileSync(join(OUT, page.out), template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key]));
  }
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
buildLegal();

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
