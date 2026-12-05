'use strict';
// Smoke tests for the Arabic-only site without categories.
// (The previous end-to-end suite, bilingual and category based, is kept as tests/e2e.legacy.js for reference.)
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os'), fs = require('fs'), path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-'));
process.env.DATABASE_PATH = path.join(tmp, 't.db');
process.env.UPLOAD_DIR = path.join(tmp, 'up');
process.env.SITE_URL = 'http://test.local';
process.env.NODE_ENV = 'test';

const db = require('../src/db');
const { createApp, ready } = require('../src/server');
const auth = require('../src/lib/auth');

const PW = 'Passw0rd-test1';
let base, server;

class Client {
  constructor() { this.jar = {}; }
  async req(p, opt = {}) {
    const headers = { cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(opt.headers || {}) };
    const r = await fetch(base + p, { redirect: 'manual', ...opt, headers });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); this.jar[kv.slice(0, i)] = kv.slice(i + 1); }
    r.text_ = await r.text();
    return r;
  }
  get(p) { return this.req(p); }
  post(p, body) { return this.req(p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() }); }
  async login(u) {
    const r = await this.get('/admin/login');
    const lc = r.text_.match(/name="lc" value="([^"]+)"/)[1];
    await this.post('/admin/login', { identifier: u, password: PW, lc });
    this.csrf = (await this.get('/admin')).text_.match(/data-csrf="([^"]+)"/)?.[1];
  }
  p(path, body) { return this.post(path, { _csrf: this.csrf, ...body }); }
}

test.before(async () => {
  await ready();
  server = await new Promise((r) => { const s = createApp().listen(0, () => r(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
  const id = (await db.prepare('INSERT INTO users (username,email,password_hash,name_ar) VALUES (?,?,?,?)').run('boss', 'boss@t.io', auth.hashPassword(PW), 'boss')).lastInsertRowid;
  await db.prepare("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE key = 'super_admin'").run(id);
});
test.after(() => { server.close(); });

test('publishing works without any category, in Arabic only', async () => {
  const boss = new Client(); await boss.login('boss');
  const r = await boss.p('/admin/articles', { title_ar: 'خبر بلا تصنيف', content_ar: '<p>نص</p>', enabled_ar: '1', type: 'news', intent: 'publish' });
  assert.equal(r.headers.get('location'), '/admin/articles?m=published');
  const a = await db.prepare("SELECT a.id, t.slug FROM articles a JOIN article_translations t ON t.article_id = a.id WHERE t.title = 'خبر بلا تصنيف'").get();
  const page = await new Client().get(`/ar/article/${a.id}-${encodeURIComponent(a.slug)}`);
  assert.equal(page.status, 200);
  assert.ok(!/hreflang="fr"|Français|lang="fr"/.test(page.text_), 'no French left on the page');
  assert.match((await new Client().get('/ar')).text_, /خبر بلا تصنيف/);
});

test('/fr redirects to /ar and category URLs are gone', async () => {
  const c = new Client();
  for (const p of ['/fr', '/fr/search']) { const r = await c.get(p); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/ar'); }
  assert.equal((await c.get('/ar/category/anything')).status, 404);
  assert.ok(!(await c.get('/sitemap.xml')).text_.includes('/fr'));
  assert.ok(!(await c.get('/ar')).text_.includes('/category/'));
});

test('ticker: no "عاجل" text in the badge, RTL animation present', async () => {
  const html = (await new Client().get('/ar')).text_;
  assert.ok(!html.includes('<em>عاجل</em>'));
  assert.match(html, /<em aria-hidden="true"><\/em>/);
  assert.match(html, /arabic\.css/);
  assert.match((await new Client().get('/css/arabic.css')).text_, /@keyframes tkl/);
});

test('database: categories and French data are gone', async () => {
  const tables = (await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).map((r) => r.name);
  assert.ok(!tables.includes('categories') && !tables.includes('category_translations'));
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM article_translations WHERE lang <> 'ar'").get()).n, 0);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM settings WHERE key LIKE '%\\_fr' ESCAPE '\\'").get()).n, 0);
});

test('admin pages render, with no French and no category field', async () => {
  const boss = new Client(); await boss.login('boss');
  for (const p of ['/admin', '/admin/articles', '/admin/articles/new', '/admin/media', '/admin/ads', '/admin/ads/new', '/admin/analytics', '/admin/settings', '/admin/profile', '/admin/comments']) {
    const r = await boss.get(p); assert.ok(r.status < 400, `${p} -> ${r.status}`);
    assert.ok(!/Français/.test(r.text_), `${p} still shows French`);
  }
  const form = (await boss.get('/admin/articles/new')).text_;
  assert.ok(!form.includes('name="category_id"') && !form.includes('name="title_fr"'));
  assert.notEqual((await boss.get('/admin/categories')).status, 200);
});
