# حياة المواطن · Hayat Al Mouwatin

Arabic-only (RTL) Mauritanian news platform with a full CMS, editorial workflow, role-based administration, media library, advertising, comments, a live news ticker, notifications and SEO.

The original single-file prototype is preserved in [`legacy/prototype.html`](legacy/prototype.html). Its design (burgundy / white palette, Cairo font, editorial layout) is carried over in `public/css/site.css`, with the redesign in `theme.css` and Arabic typography tweaks in `arabic.css`.

> **History:** the site used to be bilingual (Arabic / French). It is now Arabic only; the French interface and the French fields were removed from the code, but **no data is deleted** (see [Upgrading an existing database](#upgrading-an-existing-database)). Articles are organised with **categories** (the site menu) and **tags**.

## Stack

Node.js >= 22 · Express 5 · SQLite through libSQL (local file in development, hosted Turso database in production / on Vercel) · server-rendered pages (SEO-friendly, no client framework) · sharp (image optimisation) · sanitize-html · helmet.
Locally nothing external is needed: one process, one database file, one uploads folder. On Vercel you add a Turso database and a Blob store (both have free tiers).

## Quick start (development)

```bash
npm install
cp .env.example .env          # edit values (NODE_ENV=development for local work)
npm run migrate               # create / update the database schema
npm run seed                  # roles, permissions, default categories, default settings (idempotent)
npm run create-admin          # create the first Super Admin (interactive, password is never echoed)
npm run seed:demo             # OPTIONAL, dev only: 11 sample articles, demo staff, demo ads
npm run dev                   # http://localhost:3000   (admin: /admin)
npm test                      # tests (use a temporary database)
```

`seed:demo` refuses to run when `NODE_ENV=production` and prints random passwords for the demo accounts once. Demo data is kept in separate scripts and never mixed with production seed.

### Creating the first Super Admin

* Interactive: `npm run create-admin`
* Non-interactive (Docker / CI): `ADMIN_USERNAME=... ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... npm run create-admin`

Passwords need at least 10 characters with letters and digits. No credentials are hardcoded anywhere.

## Environment variables

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `production` enables secure cookies, HSTS and enforces `APP_SECRET` |
| `PORT` | HTTP port |
| `SITE_URL` | Public URL (canonical links, sitemap, Open Graph) |
| `DATABASE_PATH` | Local SQLite file (default `./data/hayat.db`), used when `DATABASE_URL` is empty |
| `DATABASE_URL`, `DATABASE_AUTH_TOKEN` | Hosted libSQL / Turso database (required on Vercel) |
| `BLOB_READ_WRITE_TOKEN` | Old Vercel Blob store: only read, to copy earlier uploads into the database (set automatically by Vercel) |
| `BLOB_PUBLIC_URL` | Optional override of the public Blob URL |
| `CRON_SECRET` | Protects `/api/cron` |
| `UPLOAD_DIR` | Media folder (default `./data/uploads`) |
| `APP_SECRET` | 32+ random characters (`openssl rand -hex 32`) |
| `TRUST_PROXY` | `1` when behind nginx / Caddy / Cloudflare |
| `MAX_IMAGE_MB`, `MAX_VIDEO_MB` | Upload limits (4 MB on Vercel) |

## Production deployment

```bash
git clone https://github.com/Cheikhnahoui/hayat-al-mouwatin.git && cd hayat-al-mouwatin
npm ci --omit=dev
cp .env.example .env && nano .env      # NODE_ENV=production, SITE_URL, APP_SECRET, TRUST_PROXY=1
npm run migrate && npm run seed
npm run create-admin
npm start                              # or: pm2 start src/server.js --name hayat
```

* Put nginx or Caddy in front for HTTPS and proxy to `PORT`; set `TRUST_PROXY=1`.
* Back up `data/hayat.db` (`sqlite3 data/hayat.db ".backup backup.db"`) and the `data/uploads/` folder.
* Update: `git pull && npm ci --omit=dev && npm run migrate && pm2 restart hayat`.
* There is no build step. GitHub Pages cannot host this app because it needs a Node server: use a VPS, Render, Railway, Fly.io, etc.

## Deploying on Vercel

Vercel runs the app as a serverless function, so it needs a hosted database (Turso), which also stores the uploaded files (table `media_files`). Everything else is already wired (`vercel.json`, `api/index.js`).

1. **Database (Turso).** Create a free account at turso.tech, then create a database and a token:
   ```bash
   turso db create hayat
   turso db show hayat --url          # -> DATABASE_URL  (libsql://...)
   turso db tokens create hayat       # -> DATABASE_AUTH_TOKEN
   ```
2. **Vercel project.** Import the GitHub repo in Vercel (Framework preset: *Other*; no build command needed).
3. **Uploaded files** need no setup: they are kept in the database and cached by Vercel's CDN. A Blob store connected earlier must stay connected until its files have been copied (each one is copied the first time it is requested).
4. **Environment variables** (Project -> Settings -> Environment Variables, Production):

   | Name | Value |
   |---|---|
   | `APP_SECRET` | `openssl rand -hex 32` |
   | `SITE_URL` | your public URL, e.g. `https://your-site.vercel.app` (no trailing slash) |
   | `DATABASE_URL` | from step 1 |
   | `DATABASE_AUTH_TOKEN` | from step 1 |
   | `CRON_SECRET` | any long random string |

   `NODE_ENV` and `VERCEL` are provided by Vercel.
5. **Deploy**, then create the first Super Admin **from your own computer**, pointing at the same database. Put `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in your local `.env` (and `NODE_ENV=development`), then run `npm run create-admin`. The schema is created automatically on the first request (and by this command).
6. Open `https://your-site.vercel.app/admin`.

Notes and limits on Vercel:
* **Upload size:** Vercel functions accept request bodies up to 4.5 MB, so images are limited to 4 MB and videos are not supported through the uploader (embed YouTube / Vimeo instead).
* **Scheduled articles:** there are no background timers. Scheduled publishing runs on visitor traffic (at most every 30 s) and from a daily Vercel Cron call (`/api/cron`, Hobby plan limit). On a Pro plan you can change the schedule in `vercel.json` to `* * * * *`.
* **Rate limiting** (login, comments) is per function instance, so it is best-effort on serverless. Account lockout and comment throttling are stored in the database and are exact.
* The demo seed (`npm run seed:demo`) is for local development only.

## Upgrading an existing database

The Arabic-only change is **non-destructive**: French translations that already exist in the database are left in place (they are simply not shown or edited any more), and categories are kept.

`004_restore_categories.js` is a conditional migration for one specific case: a database that already ran the removed `003_arabic_only_no_categories` migration (which dropped the categories). On such a database it recreates `categories`, `category_translations` and `articles.category_id`; the seed then adds the default categories, puts articles that have no category into "الأخبار", and re-enables the home-page category sections. On every other database it does nothing.

`005_client_categories.js` fixes databases that went through the first Arabic-only release, which had created a generic set of categories (الوطنية، الدولية، ... and «عامة»): it replaces the untouched generic ones with the client's categories and moves their articles to «الأخبار». Categories that were renamed by the client are kept. Old article-to-category links that `003` deleted cannot be recovered; restore a backup for that, then re-assign categories in the admin.

Back up your database before any upgrade (`sqlite3 data/hayat.db ".backup backup.db"`, or a Turso dump).

## Architecture

```
src/server.js          app, security headers (CSP), start-up (migrations), scheduled jobs (timer, lazy, /api/cron)
api/index.js           Vercel serverless entry point (see vercel.json)
src/db/                async libSQL layer, migrations (.sql and conditional .js), seed, demo seed
src/lib/               rbac, auth, articles (workflow + revisions), content (public queries), media,
                       ads, comments, settings, notify, audit, sanitize
src/routes/public.js   /ar site, sitemap.xml, robots.txt, RSS, live ticker JSON, ad click redirect
src/routes/admin/      /admin (dashboard, articles, categories + tags, media, ads, users / settings / misc)
src/views/             server-rendered templates (public + admin)
src/i18n/              Arabic interface dictionary
public/                css (site, theme, arabic, admin), client js, logo, default cover
tests/arabic-only.test.js   end-to-end tests (7)
legacy/                original prototype
```

### Language model

The site is Arabic only. Public URLs live under `/ar/...` (`/ar/category/<slug>`, `/ar/article/<id>-<slug>`, ...); `/` and `/fr` redirect to `/ar`. Articles still use an `articles` row (stable identity) plus an `article_translations` row, which keeps the schema ready for adding a language later, but only `ar` is enabled. Nothing is auto-translated.

### Content model

Every article belongs to one **category** (defaults: الأخبار، السياسة، الاقتصاد، قضايا المواطنين، المجتمع، الرياضة، الثقافة، مقالات، الفيديوهات; the menu always starts with a fixed «الرئيسية» link; the seed only creates them when there are none) (managed in Admin > Categories; the categories form the site menu and the footer links) and can have **tags**. The home page is built from configurable sections (default: `hero, latest, popular, trending, categories, interviews, investigations, opinions, videos`, editable in Admin > Settings); the `categories` section shows one block per category marked "show on home". Articles without an image or video get the default cover (`public/img/default-cover.jpg`). Visitors do not see author names or view counts.

### Live news ticker

Articles flagged "show in the moving news bar" appear in an RTL scrolling ticker under the header. The browser refreshes it every minute from `/ar/ticker.json`. Settings: `breaking_enabled`, `breaking_count`, and `breaking_mode` (`flagged` = only flagged articles, `latest` = newest articles).

### Roles

Super Admin (everything), Admin, Editor, Journalist, Advertising Manager, built from 24 permissions. Permissions are defined in `src/lib/rbac.js` and stored in the database. Every route checks them on the server (`req.can(...)`) and workflow transitions re-check them in `src/lib/articles.js`. Super Admins can also grant or revoke individual permissions per user.

### Editorial workflow

`draft -> pending -> published | scheduled` or `rejected` (with a note), plus unpublish, archive / restore, delete and a revision history with restore. Notifications are stored in the database (read / unread). Scheduled articles are published by a job that runs every minute on a long-running server, and on traffic / cron on Vercel.

### Security

scrypt password hashing · server-side sessions (hashed token, httpOnly, SameSite=Lax, Secure in production) · CSRF tokens on authenticated POSTs and a double-submit cookie on login · login rate limit and 5-failure / 15-minute lockout · parameterized SQL only · allow-list HTML sanitisation of article content (video iframes limited to YouTube / Vimeo) · output escaping · strict CSP (`script-src 'self'`) · upload validation by magic bytes (SVG rejected), EXIF stripped, images re-encoded to WebP · comment honeypot, time-trap, per-IP throttle and spam filter · audit log.

## Tests

```bash
npm test      # node --test tests/arabic-only.test.js
```

Seven end-to-end tests run against a temporary database: publishing with a category, rejection of an invalid category, category pages / menu / sitemap and the `/fr` redirect, the ticker markup, the Arabic-only admin screens with the category manager, and two upgrade paths: a database that lost its categories, and one that got the first release's generic categories (`tests/fixtures/003_removed_migration.sql` reproduces what the removed migration did).

See [`docs/PROGRESS.md`](docs/PROGRESS.md) for the checklist and follow-ups.
