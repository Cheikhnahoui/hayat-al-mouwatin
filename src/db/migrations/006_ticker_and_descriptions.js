'use strict';
// 1. The news ticker now always shows the newest articles: raise the stored default count from 5 to 10
//    (a count the admin changed on purpose is kept).
// 2. Category descriptions that were generated automatically ("آخر أخبار <category>") become "آخر الأخبار المحلية".
//    Descriptions edited by hand are left alone.
module.exports = async (client) => {
  const q = async (sql, args = []) => (await client.execute({ sql, args })).rows;
  const cnt = (await q("SELECT value FROM settings WHERE key = 'breaking_count'"))[0];
  if (!cnt || cnt.value === '5' || cnt.value === '') {
    await client.execute({ sql: "INSERT INTO settings (key, value) VALUES ('breaking_count', '10') ON CONFLICT(key) DO UPDATE SET value = excluded.value", args: [] });
  }
  const hasTable = (await q("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'category_translations'")).length > 0;
  if (hasTable) {
    await client.execute({ sql: "UPDATE category_translations SET description = 'آخر الأخبار المحلية' WHERE lang = 'ar' AND (description LIKE 'آخر أخبار %' OR description = '')", args: [] });
  }
};
