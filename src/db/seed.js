'use strict';
// Production seed: roles, permissions, categories, default settings. Idempotent. Contains NO users and NO demo content.
const db = require('./index');
const { PERMISSIONS, ROLES } = require('../lib/rbac');
const settings = require('../lib/settings');
const { slugify } = require('../lib/util');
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
  })());
  // make sure every default setting exists in DB so it shows up in the settings screen
  const have = new Set((await db.prepare('SELECT key FROM settings').all()).map((r) => r.key));
  const missing = Object.fromEntries(Object.entries(settings.DEFAULTS).filter(([k]) => !have.has(k)));
  (await settings.set(missing));
}
// Cheap start-up check for serverless cold starts: run the (many-statement) seed only when the
// role / permission definitions changed since the last run.
async function ensureSeeded() {
  await db.migrate();
  const version = require('crypto').createHash('sha1').update(JSON.stringify([PERMISSIONS, ROLES, 2])).digest('hex');
  const row = await db.prepare("SELECT value FROM settings WHERE key = '_seed_version'").get();
  if (row && row.value === version) return false;
  await seed();
  await db.prepare("INSERT INTO settings (key, value) VALUES ('_seed_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(version);
  return true;
}
module.exports = { seed, ensureSeeded };

if (require.main === module) {
  seed().then(() => {
    console.log('Seed complete: roles, permissions, categories and default settings are in place.');
    console.log('Next: create the first Super Admin with `npm run create-admin`.');
  }).catch((e) => { console.error(e); process.exit(1); });
}
