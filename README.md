# rockfoxproject.com

The website of Rockfoxproject. Plain HTML, CSS and JavaScript, no framework and no dependencies. Hosted on Cloudflare Pages.

## Add or change a project

Edit [`projects.json`](projects.json) (GitHub's web editor is fine). Each project appears in the "Latest projects" feed on the home page, newest first, and in the projects menu on every page.

```json
{
  "name": "Rockfox",
  "summary": "One or two short sentences.",
  "url": "/browser",
  "icon": "/assets/img/logo-128.webp",
  "date": "2026-12-08",
  "label": "Beta version"
}
```

Only `name` and `url` are required. `url` and `icon` start with `/` (a page or file of this site) or `https://`. `date` is year-month-day. If the file has a mistake, the deploy stops with a message saying what to fix, and the site that is online stays as it was.

A new project page is a new HTML file in `src/` (copy `src/browser.html`); `src/foo.html` is served at `/foo` and added to the sitemap automatically.

## Layout

- `src/` is the site. `src/partials/` holds the header and footer shared by every page.
- `build.mjs` copies `src/` to `dist/`, fills in the header, footer and projects, adds a hash to the CSS and JS file names for caching, and writes `sitemap.xml`.
- `src/_headers` and `src/_redirects` are read by Cloudflare Pages.

## Test locally

```sh
node dev.mjs
```

Open http://localhost:8788. The preview works like Cloudflare Pages (clean URLs, the `/home` redirect, the 404 page, the security headers) and rebuilds when you change a file in `src/` or `projects.json`: reload the page to see it. Stop it with Ctrl+C. Node 18 or newer, nothing to install.

To only build, run `node build.mjs`: the result is in `dist/`.

## Cloudflare Pages settings

- Framework preset: None
- Build command: `node build.mjs`
- Build output directory: `dist`

## Credits

The Inter typeface is used under the SIL Open Font License 1.1 (`src/assets/fonts/OFL.txt`).
