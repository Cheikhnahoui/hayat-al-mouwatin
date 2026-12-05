'use strict';
// A first Arabic-only release re-created a generic set of categories (الوطنية، الدولية، ... plus "عامة") on databases
// that had lost theirs. This replaces that generic set with the client's real categories.
// It only runs when the fingerprint of that release is present (the "general" category), only removes categories that
// still have their generic default name, and moves their articles to "الأخبار". Everywhere else it does nothing.
const TARGET = [
  ['news', 'الأخبار', 210, 'الأخبار'],
  ['politics', 'السياسة', 15, 'السياسة'],
  ['economy', 'الاقتصاد', 40, 'الاقتصاد'],
  ['citizens', 'قضايا المواطنين', 160, 'قضايا-المواطنين'],
  ['society', 'المجتمع', 130, 'المجتمع'],
  ['sports', 'الرياضة', 100, 'الرياضة'],
  ['culture', 'الثقافة', 285, 'الثقافة'],
  ['opinions', 'مقالات', 25, 'مقالات'],
  ['videos', 'الفيديوهات', 190, 'الفيديوهات'],
];
const GENERIC = { general: 'عامة', national: 'الوطنية', international: 'الدولية', technology: 'التكنولوجيا' };

module.exports = async (client) => {
  const q = async (sql, args = []) => (await client.execute({ sql, args })).rows;
  const hasTable = (await q("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'categories'")).length > 0;
  if (!hasTable) return;
  if (!(await q("SELECT id FROM categories WHERE key = 'general'")).length) return;   // not the database of that release

  // 1. make sure the client's categories exist, in the right order
  const ids = {};
  for (let i = 0; i < TARGET.length; i++) {
    const [key, name, hue, slug] = TARGET[i];
    let row = (await q('SELECT id FROM categories WHERE key = ?', [key]))[0];
    if (!row) {
      const r = await client.execute({ sql: 'INSERT INTO categories (key, hue, sort_order) VALUES (?,?,?)', args: [key, hue, i + 1] });
      const id = Number(r.lastInsertRowid);
      await client.execute({ sql: "INSERT INTO category_translations (category_id, lang, name, slug, description) VALUES (?, 'ar', ?, ?, ?)", args: [id, name, slug, 'آخر الأخبار المحلية'] });
      row = { id };
    } else {
      await client.execute({ sql: 'UPDATE categories SET sort_order = ? WHERE id = ?', args: [i + 1, row.id] });
    }
    ids[key] = Number(row.id);
  }

  // 2. remove the generic ones that are still untouched; their articles go to "الأخبار"
  for (const [key, defaultName] of Object.entries(GENERIC)) {
    const c = (await q("SELECT c.id, ct.name FROM categories c LEFT JOIN category_translations ct ON ct.category_id = c.id AND ct.lang = 'ar' WHERE c.key = ?", [key]))[0];
    if (!c || c.name !== defaultName) continue;
    await client.execute({ sql: 'UPDATE articles SET category_id = ? WHERE category_id = ?', args: [ids.news, c.id] });
    await client.execute({ sql: 'DELETE FROM categories WHERE id = ?', args: [c.id] });
  }
};
