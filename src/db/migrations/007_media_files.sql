-- The bytes of every uploaded file (each size of an image is one row). See src/lib/media.js.
CREATE TABLE media_files (
  name TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
