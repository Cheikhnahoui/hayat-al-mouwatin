'use strict';
// Production seed: roles, permissions, categories, default settings. Idempotent. Contains NO users and NO demo content.
const db = require('./index');
const { PERMISSIONS, ROLES } = require('../lib/rbac');
const settings = require('../lib/settings');
const { slugify } = require('../lib/util');

const CATEGORIES = [
  { key: 'national', ar: 'الوطنية', hue: 345, slug_ar: 'وطنية' },
  { key: 'international', ar: 'الدولية', hue: 210, slug_ar: 'دولية' },
  { key: 'politics', ar: 'السياسة', hue: 15, slug_ar: 'سياسة' },
  { key: 'economy', ar: 'الاقتصاد', hue: 40, slug_ar: 'اقتصاد' },
  { key: 'society', ar: 'المجتمع', hue: 130, slug_ar: 'مجتمع' },
  { key: 'sports', ar: 'الرياضة', hue: 100, slug_ar: 'رياضة' },
  { key: 'culture', ar: 'الثقافة', hue: 285, slug_ar: 'ثقافة' },
  { key: 'technology', ar: 'التكنولوجيا', hue: 190, slug_ar: 'تكنولوجيا' },
];

async function seed() {
  (await db.migrate());
  (await db.transaction(async () => {
    const insPerm = db.prepare('INSERT INTO permissions (key, description) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET description = excluded.description');
    for (const [k, d] of Object.entries(PERMISSIONS)) (await insPerm.run(k, d));
    const insRole = db.prepare('INSERT INTO roles (key, name_ar, name_fr) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET name_ar = excluded.name_ar, name_fr = excluded.name_fr');
    const link = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.key = ? AND p.key = ?');
    for (const [k, r] of Object.entries(ROLES)) {
      (await insRole.run(k, r.ar, ''));
      for (const p of r.perms) (await link.run(k, p));
    }
    if (!(await db.prepare('SELECT 1 FROM categories LIMIT 1').get())) {
      for (const [i, c] of CATEGORIES.entries()) {
        const id = (await db.prepare('INSERT INTO categories (key, hue, sort_order) VALUES (?,?,?)').run(c.key, c.hue, i + 1)).lastInsertRowid;
        const t = db.prepare('INSERT INTO category_translations (category_id, lang, name, slug, description) VALUES (?,?,?,?,?)');
        (await t.run(id, 'ar', c.ar, c.slug_ar, `آخر أخبار ${c.ar}`));
      }
    }
  })());
  // articles without a category (a database that once lost its categories): adopt them into a default one
  if (await db.prepare('SELECT 1 FROM articles WHERE category_id IS NULL LIMIT 1').get()) {
    let gid = (await db.prepare("SELECT id FROM categories WHERE key = 'general'").get())?.id;
    if (!gid) {
      gid = (await db.prepare("INSERT INTO categories (key, hue, sort_order) VALUES ('general', 0, 0)").run()).lastInsertRowid;
      (await db.prepare('INSERT INTO category_translations (category_id, lang, name, slug, description) VALUES (?,?,?,?,?)').run(gid, 'ar', 'عامة', 'عامة', 'أخبار عامة'));
    }
    (await db.prepare('UPDATE articles SET category_id = ? WHERE category_id IS NULL').run(gid));
  }
  // make sure every default setting exists in DB so it shows up in the settings screen
  const have = new Set((await db.prepare('SELECT key FROM settings').all()).map((r) => r.key));
  const missing = Object.fromEntries(Object.entries(settings.DEFAULTS).filter(([k]) => !have.has(k)));
  (await settings.set(missing));
}
// Cheap start-up check for serverless cold starts: run the (many-statement) seed only when the
// role / permission definitions changed since the last run.
async function ensureSeeded() {
  await db.migrate();
  const version = require('crypto').createHash('sha1').update(JSON.stringify([PERMISSIONS, ROLES, CATEGORIES, 3])).digest('hex');
  const row = await db.prepare("SELECT value FROM settings WHERE key = '_seed_version'").get();
  if (row && row.value === version) return false;
  await seed();
  await db.prepare("INSERT INTO settings (key, value) VALUES ('_seed_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(version);
  return true;
}
module.exports = { seed, ensureSeeded, CATEGORIES };

if (require.main === module) {
  seed().then(() => {
    console.log('Seed complete: roles, permissions, categories and default settings are in place.');
    console.log('Next: create the first Super Admin with `npm run create-admin`.');
  }).catch((e) => { console.error(e); process.exit(1); });
}
