'use strict';
// Smoke tests for the Arabic-only site (categories are kept).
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

let catSlug, catId;

test('publishing with a category works, in Arabic only', async () => {
  const boss = new Client(); await boss.login('boss');
  const cat = await db.prepare("SELECT c.id, ct.slug FROM categories c JOIN category_translations ct ON ct.category_id = c.id AND ct.lang = 'ar' ORDER BY c.sort_order LIMIT 1").get();
  assert.ok(cat, 'default categories are seeded');
  catId = cat.id; catSlug = cat.slug;
  const r = await boss.p('/admin/articles', { title_ar: 'خبر بتصنيف', content_ar: '<p>نص</p>', enabled_ar: '1', type: 'news', category_id: String(catId), intent: 'publish' });
  assert.equal(r.headers.get('location'), '/admin/articles?m=published');
  const a = await db.prepare("SELECT a.id, a.category_id, t.slug FROM articles a JOIN article_translations t ON t.article_id = a.id WHERE t.title = 'خبر بتصنيف'").get();
  assert.equal(a.category_id, catId);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM article_translations WHERE article_id = ? AND lang <> 'ar'").get(a.id)).n, 0, 'no French translation is created');
  const page = await new Client().get(`/ar/article/${a.id}-${encodeURIComponent(a.slug)}`);
  assert.equal(page.status, 200);
  assert.ok(page.text_.includes(`/ar/category/${encodeURIComponent(catSlug)}`), 'article links to its category');
  assert.ok(!/hreflang="fr"|Français|lang="fr"/.test(page.text_), 'no French on the page');
  assert.match((await new Client().get('/ar')).text_, /خبر بتصنيف/);
});

test('an article without a valid category is rejected', async () => {
  const boss = new Client(); await boss.login('boss');
  const r = await boss.p('/admin/articles', { title_ar: 'بلا تصنيف', content_ar: '<p>نص</p>', enabled_ar: '1', type: 'news', category_id: '999999', intent: 'publish' });
  assert.notEqual(r.headers.get('location'), '/admin/articles?m=published');
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM article_translations WHERE title = 'بلا تصنيف'").get()).n, 0);
});

test('category pages and menu work; /fr redirects to /ar', async () => {
  const c = new Client();
  for (const p of ['/fr', '/fr/search']) { const r = await c.get(p); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/ar'); }
  const home = (await c.get('/ar')).text_;
  assert.ok(home.includes('id="mainnav"') && home.includes(`/ar/category/${encodeURIComponent(catSlug)}`), 'category menu is back');
  const page = await c.get(`/ar/category/${encodeURIComponent(catSlug)}`);
  assert.equal(page.status, 200);
  assert.match(page.text_, /خبر بتصنيف/);
  assert.equal((await c.get('/ar/category/does-not-exist')).status, 404);
  const sm = (await c.get('/sitemap.xml')).text_;
  assert.ok(!sm.includes('/fr') && sm.includes('/category/'));
});

test('ticker: no "عاجل" text in the badge, RTL animation present', async () => {
  const html = (await new Client().get('/ar')).text_;
  assert.ok(!html.includes('<em>عاجل</em>'));
  assert.match(html, /<em aria-hidden="true"><\/em>/);
  assert.match(html, /arabic\.css/);
  assert.match((await new Client().get('/css/arabic.css')).text_, /@keyframes tkl/);
});

test('admin: Arabic-only screens, category field and category manager', async () => {
  const boss = new Client(); await boss.login('boss');
  for (const p of ['/admin', '/admin/articles', '/admin/articles/new', '/admin/categories', '/admin/categories/new', '/admin/media', '/admin/ads', '/admin/ads/new', '/admin/analytics', '/admin/settings', '/admin/profile', '/admin/comments']) {
    const r = await boss.get(p); assert.ok(r.status < 400, `${p} -> ${r.status}`);
    assert.ok(!/Français/.test(r.text_), `${p} still shows French`);
  }
  const form = (await boss.get('/admin/articles/new')).text_;
  assert.ok(form.includes('name="category_id"') && !form.includes('name="title_fr"'));
  const nf = (await boss.get('/admin/categories/new')).text_;
  assert.ok(nf.includes('name="name_ar"') && !nf.includes('name="name_fr"'));
  const r = await boss.p('/admin/categories', { name_ar: 'تصنيف تجريبي', slug_ar: 'tajribi', hue: '10', sort_order: '50', is_active: '1', show_on_home: '1' });
  assert.equal(r.headers.get('location'), '/admin/categories?m=saved');
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM category_translations WHERE slug = 'tajribi' AND lang = 'ar'").get()).n, 1);
});

test('upgrade: a database that lost its categories gets them back (articles kept and visible)', () => {
  const { spawnSync } = require('child_process');
  const dbFile = path.join(tmp, 'restore.db');
  const script = `
    const fs = require('fs'), path = require('path');
    const db = require('./src/db');
    (async () => {
      await db.migrate();
      await db.prepare("INSERT INTO categories (key, hue, sort_order) VALUES ('old', 0, 1)").run();
      await db.prepare("INSERT INTO category_translations (category_id, lang, name, slug) VALUES (1, 'ar', 'الوطنية', 'watania')").run();
      await db.prepare("INSERT INTO articles (category_id, type, status, published_at) VALUES (1, 'news', 'published', datetime('now'))").run();
      await db.prepare("INSERT INTO article_translations (article_id, lang, title, slug, summary, content) VALUES (1, 'ar', 'مقال قديم', 'old', 's', '<p>x</p>')").run();
      await db.exec(fs.readFileSync(path.join('tests', 'fixtures', '003_removed_migration.sql'), 'utf8'));   // what the removed migration did
      const lost = (await db.prepare("SELECT name FROM sqlite_master WHERE name = 'categories'").get()) === undefined;
      await db.prepare("DELETE FROM _migrations WHERE name LIKE '004%'").run();
      await db.migrate();
      await require('./src/db/seed').seed();
      const cats = (await db.prepare('SELECT COUNT(*) n FROM categories').get()).n;
      const orphan = (await db.prepare('SELECT COUNT(*) n FROM articles WHERE category_id IS NULL').get()).n;
      const shown = (await require('./src/lib/content').list('ar', { limit: 10 })).map((a) => a.title);
      const names = (await db.prepare("SELECT ct.name FROM categories c JOIN category_translations ct ON ct.category_id = c.id AND ct.lang = 'ar' ORDER BY c.sort_order, c.id").all()).map((r) => r.name);
      const adopted = (await db.prepare("SELECT ct.name FROM articles a JOIN category_translations ct ON ct.category_id = a.category_id AND ct.lang = 'ar' WHERE a.id = 1").get()).name;
      const perm = (await db.prepare("SELECT COUNT(*) n FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE p.key = 'categories.manage'").get()).n;
      console.log(JSON.stringify({ lost, cats, names, adopted, orphan, shown, perm }));
    })().catch((e) => { console.error(e); process.exit(1); });`;
  const r = spawnSync(process.execPath, ['-e', script], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', env: { ...process.env, DATABASE_PATH: dbFile, DATABASE_URL: '', NODE_ENV: 'test' } });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(out.lost, true, 'test setup: the old migration really removed categories');
  assert.equal(out.cats, 9, "the client's 9 categories are back");
  assert.deepEqual(out.names, ['الأخبار', 'السياسة', 'الاقتصاد', 'قضايا المواطنين', 'المجتمع', 'الرياضة', 'الثقافة', 'مقالات', 'الفيديوهات']);
  assert.equal(out.adopted, 'الأخبار', 'the old article was put into الأخبار');
  assert.equal(out.orphan, 0, 'no article is left without a category');
  assert.deepEqual(out.shown, ['مقال قديم'], 'the old article is visible again');
  assert.ok(out.perm >= 1, 'categories.manage is granted again');
});

test('upgrade: the generic categories of the first release are replaced by the client\'s', () => {
  const { spawnSync } = require('child_process');
  const script = `
    const db = require('./src/db');
    (async () => {
      await db.migrate();
      const add = async (key, name, slug, n) => { const id = (await db.prepare('INSERT INTO categories (key, hue, sort_order) VALUES (?,?,?)').run(key, 0, n)).lastInsertRowid;
        await db.prepare("INSERT INTO category_translations (category_id, lang, name, slug) VALUES (?, 'ar', ?, ?)").run(id, name, slug); return id; };
      const general = await add('general', 'عامة', 'عامة', 0);
      await add('national', 'الوطنية', 'وطنية', 1); await add('international', 'الدولية', 'دولية', 2);
      await add('politics', 'السياسة', 'سياسة', 3); await add('economy', 'الاقتصاد', 'اقتصاد', 4);
      await add('society', 'المجتمع', 'مجتمع', 5); await add('sports', 'الرياضة', 'رياضة', 6);
      await add('culture', 'الثقافة', 'ثقافة', 7);
      const renamed = await add('technology', 'علوم', 'علوم', 8);   // edited by the client: must be kept
      await db.prepare("INSERT INTO articles (category_id, type, status, published_at) VALUES (?, 'news', 'published', datetime('now'))").run(general);
      await db.prepare("INSERT INTO article_translations (article_id, lang, title, slug, summary, content) VALUES (1, 'ar', 'مقال', 'm', 's', '<p>x</p>')").run();
      await db.prepare("DELETE FROM _migrations WHERE name LIKE '005%'").run();
      await db.migrate();
      const names = (await db.prepare("SELECT ct.name FROM categories c JOIN category_translations ct ON ct.category_id = c.id AND ct.lang = 'ar' ORDER BY c.sort_order, c.id").all()).map((r) => r.name);
      const art = (await db.prepare("SELECT ct.name FROM articles a JOIN category_translations ct ON ct.category_id = a.category_id AND ct.lang = 'ar' WHERE a.id = 1").get()).name;
      await db.prepare("DELETE FROM _migrations WHERE name LIKE '005%'").run();
      await db.migrate();   // second run must change nothing
      const again = (await db.prepare('SELECT COUNT(*) n FROM categories').get()).n;
      console.log(JSON.stringify({ names, art, again }));
    })().catch((e) => { console.error(e); process.exit(1); });`;
  const r = spawnSync(process.execPath, ['-e', script], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', env: { ...process.env, DATABASE_PATH: path.join(tmp, 'generic.db'), DATABASE_URL: '', NODE_ENV: 'test' } });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.deepEqual(out.names.filter((n) => n !== 'علوم'), ['الأخبار', 'السياسة', 'الاقتصاد', 'قضايا المواطنين', 'المجتمع', 'الرياضة', 'الثقافة', 'مقالات', 'الفيديوهات']);
  assert.ok(out.names.includes('علوم'), 'a category renamed by the client is kept');
  assert.ok(!out.names.some((n) => ['عامة', 'الوطنية', 'الدولية'].includes(n)), 'untouched generic ones are gone');
  assert.equal(out.art, 'الأخبار', 'articles of "عامة" moved to الأخبار');
  assert.equal(out.again, 10);
});

test('ticker: shows every newest article automatically (no flag needed), twice in the markup for an endless loop', async () => {
  const boss = new Client(); await boss.login('boss');
  const cat = await db.prepare('SELECT id FROM categories ORDER BY sort_order LIMIT 1').get();
  for (const t of ['شريط أول', 'شريط ثان', 'شريط ثالث']) {
    await boss.p('/admin/articles', { title_ar: t, content_ar: '<p>نص</p>', enabled_ar: '1', type: 'news', category_id: String(cat.id), intent: 'publish' });
    await db.prepare("UPDATE articles SET published_at = datetime('now', ?) WHERE id = (SELECT article_id FROM article_translations WHERE title = ?)").run(`-${4 - (['شريط أول', 'شريط ثان', 'شريط ثالث'].indexOf(t) + 1)} seconds`, t);
  }
  const json = JSON.parse((await new Client().get('/ar/ticker.json')).text_);
  const titles = json.map((x) => x.title);
  assert.ok(['شريط أول', 'شريط ثان', 'شريط ثالث'].every((t) => titles.includes(t)), 'all three appear');
  assert.ok(titles.indexOf('شريط ثالث') < titles.indexOf('شريط ثان') && titles.indexOf('شريط ثان') < titles.indexOf('شريط أول'), 'newest first');
  const html = (await new Client().get('/ar')).text_;
  assert.equal((html.match(/class="seg"/g) || []).length, 2, 'headlines written twice');
  assert.ok(!/name="is_breaking"/.test((await boss.get('/admin/articles/new')).text_), 'no manual ticker checkbox');
});

test('migration 006: ticker count 5 -> 10, automatic category descriptions renamed, custom ones kept', async () => {
  await db.prepare("INSERT INTO settings (key, value) VALUES ('breaking_count', '5') ON CONFLICT(key) DO UPDATE SET value = '5'").run();
  const ids = (await db.prepare('SELECT category_id FROM category_translations ORDER BY category_id LIMIT 2').all()).map((r) => r.category_id);
  await db.prepare("UPDATE category_translations SET description = 'آخر أخبار الأخبار' WHERE category_id = ? AND lang = 'ar'").run(ids[0]);
  await db.prepare("UPDATE category_translations SET description = 'وصف مخصص' WHERE category_id = ? AND lang = 'ar'").run(ids[1]);
  await require('../src/db/migrations/006_ticker_and_descriptions.js')(db.client);
  assert.equal((await db.prepare("SELECT value FROM settings WHERE key = 'breaking_count'").get()).value, '10');
  const d = async (id) => (await db.prepare("SELECT description FROM category_translations WHERE category_id = ? AND lang = 'ar'").get(id)).description;
  assert.equal(await d(ids[0]), 'آخر الأخبار المحلية');
  assert.equal(await d(ids[1]), 'وصف مخصص');
});
