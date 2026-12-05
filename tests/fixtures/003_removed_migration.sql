-- Arabic-only site + removal of the categories feature.
--   * deletes every French row (article / tag translations, French settings)
--   * rebuilds `articles` without category_id, then drops categories + category_translations
-- Child rows are backed up and restored, so nothing survives or is lost depending on whether
-- the database enforces foreign keys (ON DELETE CASCADE) while `articles` is replaced.
PRAGMA foreign_keys = OFF;
BEGIN;

-- 1. French content
DELETE FROM article_translations WHERE lang <> 'ar';
DELETE FROM tag_translations WHERE lang <> 'ar';
DELETE FROM article_revisions WHERE article_id NOT IN (SELECT article_id FROM article_translations);
DELETE FROM article_tags WHERE article_id NOT IN (SELECT article_id FROM article_translations);
DELETE FROM article_views WHERE article_id NOT IN (SELECT article_id FROM article_translations);
DELETE FROM comments WHERE article_id NOT IN (SELECT article_id FROM article_translations);
DELETE FROM articles WHERE id NOT IN (SELECT article_id FROM article_translations);
DELETE FROM article_tags WHERE tag_id NOT IN (SELECT tag_id FROM tag_translations);
DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM tag_translations);
UPDATE users SET ui_lang = 'ar', name_fr = '', bio_fr = '';
UPDATE media SET alt_fr = '', caption_fr = '';
UPDATE roles SET name_fr = '';
DELETE FROM settings WHERE key IN ('site_name_fr', 'description_fr', 'seo_keywords_fr', '_seed_version');
UPDATE settings SET value = 'ar' WHERE key IN ('available_langs', 'default_lang');
UPDATE settings SET value = replace(replace(value, ',categories', ''), 'categories,', '') WHERE key = 'home_sections';

-- 2. categories permission
DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE key = 'categories.manage');
DELETE FROM user_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE key = 'categories.manage');
DELETE FROM permissions WHERE key = 'categories.manage';

-- 3. the "between sections" ad slot no longer exists
UPDATE advertisements SET is_active = 0 WHERE placement = 'home_between';

-- 4. rebuild articles without category_id
CREATE TABLE _bk_translations AS SELECT * FROM article_translations;
CREATE TABLE _bk_revisions AS SELECT * FROM article_revisions;
CREATE TABLE _bk_tags AS SELECT * FROM article_tags;
CREATE TABLE _bk_views AS SELECT * FROM article_views;
CREATE TABLE _bk_comments AS SELECT * FROM comments;

CREATE TABLE articles_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'news' CHECK (type IN ('news','opinion','interview','investigation','video')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','rejected','scheduled','published','archived')),
  featured_slot TEXT CHECK (featured_slot IN ('main','secondary')),
  is_breaking INTEGER NOT NULL DEFAULT 0,
  image_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  video_url TEXT NOT NULL DEFAULT '',
  author_label TEXT NOT NULL DEFAULT '',
  comments_enabled INTEGER NOT NULL DEFAULT 1,
  publish_at TEXT,
  published_at TEXT,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT NOT NULL DEFAULT '',
  view_count INTEGER NOT NULL DEFAULT 0,
  archived_from TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  attach_image_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  video_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  cover_kind TEXT NOT NULL DEFAULT 'none'
);
INSERT INTO articles_new (id, author_id, type, status, featured_slot, is_breaking, image_id, video_url, author_label, comments_enabled, publish_at, published_at, reviewed_by, review_note, view_count, archived_from, created_at, updated_at, attach_image_id, video_id, cover_kind)
  SELECT id, author_id, type, status, featured_slot, is_breaking, image_id, video_url, author_label, comments_enabled, publish_at, published_at, reviewed_by, review_note, view_count, archived_from, created_at, updated_at, attach_image_id, video_id, cover_kind FROM articles;
DROP TABLE articles;
ALTER TABLE articles_new RENAME TO articles;
CREATE INDEX idx_articles_status_pub ON articles(status, published_at DESC);
CREATE INDEX idx_articles_author ON articles(author_id);
CREATE INDEX idx_articles_type ON articles(type, status, published_at DESC);
CREATE INDEX idx_articles_featured ON articles(featured_slot);
CREATE INDEX idx_articles_views ON articles(view_count DESC);

-- children: put back whatever a cascade may have removed
INSERT OR IGNORE INTO article_translations SELECT * FROM _bk_translations;
INSERT OR IGNORE INTO article_revisions SELECT * FROM _bk_revisions;
INSERT OR IGNORE INTO article_tags SELECT * FROM _bk_tags;
INSERT OR IGNORE INTO article_views SELECT * FROM _bk_views;
INSERT OR IGNORE INTO comments SELECT * FROM _bk_comments;
DROP TABLE _bk_translations;
DROP TABLE _bk_revisions;
DROP TABLE _bk_tags;
DROP TABLE _bk_views;
DROP TABLE _bk_comments;

-- 5. categories are gone
DROP TABLE category_translations;
DROP TABLE categories;

COMMIT;

PRAGMA foreign_keys = ON;
