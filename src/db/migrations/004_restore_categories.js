'use strict';
// Categories are part of the site. A database that already ran the removed "003_arabic_only_no_categories"
// migration lost its categories table and articles.category_id; this recreates them (empty). The seed then
// adds the default categories and gives existing articles a default one. On every other database it does nothing.
module.exports = async (client) => {
  const cols = (await client.execute('PRAGMA table_info(articles)')).rows.map((r) => r.name);
  if (cols.includes('category_id')) return;
  await client.executeMultiple(`
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  hue INTEGER NOT NULL DEFAULT 0,
  image_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  show_on_home INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS category_translations (
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  lang TEXT NOT NULL CHECK (lang IN ('ar','fr')),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (category_id, lang),
  UNIQUE (lang, slug)
);
ALTER TABLE articles ADD COLUMN category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_articles_cat ON articles(category_id, status, published_at DESC);
UPDATE settings SET value = replace(value, 'trending,', 'trending,categories,') WHERE key = 'home_sections' AND value NOT LIKE '%categories%';
INSERT OR IGNORE INTO permissions (key, description) VALUES ('categories.manage', 'Manage categories');
`);
};
