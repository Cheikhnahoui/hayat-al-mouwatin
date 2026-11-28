-- Automatic featured visual (no manual "featured image" choice any more).
--   attach_image_id : image uploaded by the editor for this article (becomes the cover automatically)
--   video_id        : video file uploaded for this article
--   cover_kind      : how the cover was derived: image | content | video | none   (computed on save)
--   articles.image_id stays the *resulting* cover image used by every card / list (computed on save)
--   media.poster_id : generated thumbnail (a media row of kind image) of an uploaded video
ALTER TABLE articles ADD COLUMN attach_image_id INTEGER REFERENCES media(id) ON DELETE SET NULL;
ALTER TABLE articles ADD COLUMN video_id INTEGER REFERENCES media(id) ON DELETE SET NULL;
ALTER TABLE articles ADD COLUMN cover_kind TEXT NOT NULL DEFAULT 'none';
ALTER TABLE media ADD COLUMN poster_id INTEGER REFERENCES media(id) ON DELETE SET NULL;
UPDATE articles SET attach_image_id = image_id WHERE image_id IS NOT NULL;
UPDATE articles SET cover_kind = CASE WHEN image_id IS NOT NULL THEN 'image' WHEN video_url <> '' THEN 'video' ELSE 'none' END;
