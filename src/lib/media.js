'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const sharp = require('sharp');
const db = require('../db');
const config = require('../config');

// ---- storage backend ----
// On Vercel, uploaded files live in the database (media_files) and are served by this app with long CDN caching, so a
// file is read from the database about once per region and deployment. With `npm start`, they live on the local disk.
// Vercel Blob is only an old source: files uploaded there before are copied to the database the first time they are
// asked for. While Blob is suspended the site's default cover is shown in place of a missing image.
const useDb = config.isVercel || !!config.blobToken;
const MIME = { webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm' };
const DEFAULT_COVER = path.join(config.root, 'public/img/default-cover.jpg');
// Pictures from the site's Facebook page, shown only while the original cannot be read from Blob: <24 hex id>.webp
const STAND_INS = path.join(config.root, 'public/img/stand-ins');
const BLOB_TIMEOUT_MS = 8000;
function blobBase() {
  if (config.blobBaseUrl) return config.blobBaseUrl;
  // token format: vercel_blob_rw_<storeId>_<secret>
  const m = /^vercel_blob_rw_([a-z0-9]+)_/i.exec(config.blobToken);
  return m ? `https://${m[1].toLowerCase()}.public.blob.vercel-storage.com` : '';
}
if (!useDb) { try { fs.mkdirSync(config.uploadDir, { recursive: true }); } catch { /* read-only file system */ } }

const saveToDb = (name, buffer, mime) => db.prepare('INSERT INTO media_files (name, mime, data) VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET mime = excluded.mime, data = excluded.data').run(name, mime, buffer);

async function storeFile(name, buffer, contentType) {
  if (useDb) await saveToDb(name, buffer, contentType);
  else await fs.promises.writeFile(path.join(config.uploadDir, name), buffer);
}
async function removeFile(name) {
  if (!useDb) { await fs.promises.unlink(path.join(config.uploadDir, path.basename(name))).catch(() => { /* already gone */ }); return; }
  await db.prepare('DELETE FROM media_files WHERE name = ?').run(name);
  if (config.blobToken) {
    try { const { del } = require('@vercel/blob'); await del(`${blobBase()}/uploads/${name}`, { token: config.blobToken }); } catch { /* already gone, or Blob is suspended */ }
  }
}

// Copy one old file from Vercel Blob to the database. null when Blob does not give it.
async function importFromBlob(name) {
  if (!blobBase()) return null;
  try {
    const r = await fetch(`${blobBase()}/uploads/${name}`, { signal: AbortSignal.timeout(BLOB_TIMEOUT_MS) });
    if (!r.ok) return null;
    const file = { mime: MIME[name.split('.').pop()], data: Buffer.from(await r.arrayBuffer()) };
    await saveToDb(name, file.data, file.mime);
    return file;
  } catch (e) { console.error('[media] import from Blob failed:', name, e.message); return null; }
}

function sendFile(req, res, file) {
  res.set({ 'Content-Type': file.mime, 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' });
  const ranges = req.range(file.data.length); // Safari plays a video only when byte ranges work
  if (ranges === -1) return res.status(416).set('Content-Range', `bytes */${file.data.length}`).end();
  if (Array.isArray(ranges) && ranges.type === 'bytes' && ranges.length === 1) {
    const { start, end } = ranges[0];
    return res.status(206).set('Content-Range', `bytes ${start}-${end}/${file.data.length}`).end(file.data.subarray(start, end + 1));
  }
  res.set('Content-Length', String(file.data.length)).end(file.data);
}

// express handler for /media-files/* and /uploads/*
function serve(ready) {
  if (!useDb) return express.static(config.uploadDir, { maxAge: '30d', immutable: true, index: false, dotfiles: 'deny', setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff') });
  const r = express.Router();
  r.get('/:file', async (req, res) => {
    const name = req.params.file;
    if (!/^[\w-]+\.(webp|gif|mp4|webm)$/.test(name)) return res.status(404).end();
    await ready();
    const row = await db.prepare('SELECT mime, data FROM media_files WHERE name = ?').get(name);
    if (row) return sendFile(req, res, { mime: row.mime, data: Buffer.from(row.data) });
    // only names the site knows are looked up in Blob, so invented addresses cannot use up its quota
    const known = await db.prepare('SELECT 1 AS ok FROM media WHERE file = @n OR thumb = @n OR medium = @n').get({ n: name });
    if (!known) return res.status(404).end();
    const old = await importFromBlob(name);
    if (old) return sendFile(req, res, old);
    res.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
    if (!MIME[name.split('.').pop()].startsWith('image/')) return res.status(404).end();
    const standIn = path.join(STAND_INS, `${name.slice(0, 24)}.webp`);
    res.sendFile(fs.existsSync(standIn) ? standIn : DEFAULT_COVER, { cacheControl: false });
  });
  return r;
}

// Browsers that visited before still remember a permanent redirect from /uploads/x to Vercel Blob. Pages therefore
// point to /media-files/x; the database keeps /uploads/x, which also still works.
const publicUrls = (html) => html.replace(/\/uploads\/(?=[\w-]+\.(?:webp|gif|mp4|webm)\b)/g, '/media-files/');

// detect real type from magic bytes (never trust client mime / extension)
function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'image', mime: 'image/jpeg' };
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { kind: 'image', mime: 'image/png' };
  if (buf.slice(0, 4).toString('ascii') === 'GIF8') return { kind: 'image', mime: 'image/gif' };
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return { kind: 'image', mime: 'image/webp' };
  if (buf.slice(4, 8).toString('ascii') === 'ftyp') {
    // HEIC / AVIF photos share the ISO-BMFF container with MP4: reject them instead of storing a photo as a "video"
    if (/^(heic|heix|hevc|hevx|mif1|msf1|avif|avis)$/.test(buf.slice(8, 12).toString('ascii'))) return null;
    return { kind: 'video', mime: 'video/mp4', ext: 'mp4' };
  }
  if (buf.slice(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return { kind: 'video', mime: 'video/webm', ext: 'webm' };
  return null;
}

async function saveUpload(file, userId, folder = 'general') {
  const t = sniff(file.buffer);
  if (!t) throw new Error('unsupported');
  if (t.kind === 'image' && file.size > config.maxImageBytes) throw new Error('too_large');
  if (t.kind === 'video' && file.size > config.maxVideoBytes) throw new Error('too_large');
  const base = crypto.randomBytes(12).toString('hex');
  const original = String(file.originalname || '').replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 120);
  let rec;
  if (t.kind === 'image') {
    const img = sharp(file.buffer, { failOn: 'error', limitInputPixels: 60e6 }).rotate(); // auto-orient; output carries no EXIF
    const meta = await sharp(file.buffer).metadata();
    const keepGif = t.mime === 'image/gif' && meta.pages > 1;
    const main = `${base}.webp`, thumb = `${base}-400.webp`, medium = `${base}-900.webp`;
    const webp = (w, q) => img.clone().resize({ width: w, withoutEnlargement: true }).webp({ quality: q }).toBuffer();
    if (keepGif) {
      const gif = `${base}.gif`;
      await storeFile(gif, file.buffer, 'image/gif');
      await storeFile(thumb, await webp(400, 78), 'image/webp');
      rec = { file: gif, thumb, medium: gif, mime: 'image/gif', w: meta.width, h: meta.height, size: file.size };
    } else {
      const big = await img.clone().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
      await storeFile(main, big.data, 'image/webp');
      await storeFile(medium, await webp(900, 80), 'image/webp');
      await storeFile(thumb, await webp(400, 76), 'image/webp');
      rec = { file: main, thumb, medium, mime: 'image/webp', w: big.info.width, h: big.info.height, size: big.info.size };
    }
  } else {
    const main = `${base}.${t.ext}`;
    await storeFile(main, file.buffer, t.mime);
    rec = { file: main, thumb: null, medium: null, mime: t.mime, w: null, h: null, size: file.size };
  }
  const info = await db.prepare(`INSERT INTO media (kind, file, thumb, medium, original_name, mime, size, width, height, folder, uploaded_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(t.kind, rec.file, rec.thumb, rec.medium, original, rec.mime, rec.size, rec.w, rec.h, folder, userId);
  return (await db.prepare('SELECT * FROM media WHERE id = ?').get(info.lastInsertRowid));
}

async function deleteVideoPoster(m) {
  if (m.kind !== 'video' || !m.poster_id) return;
  const p = await db.prepare("SELECT * FROM media WHERE id = ? AND folder = 'video-thumbs'").get(m.poster_id);
  if (!p) return;
  await db.prepare('DELETE FROM media WHERE id = ?').run(p.id);
  await deleteMediaFiles(p);
}
async function deleteMediaFiles(m) {
  for (const f of new Set([m.file, m.thumb, m.medium].filter(Boolean))) await removeFile(f);
}

// link a generated thumbnail (an image media row) to an uploaded video; the video row mirrors its sizes
async function attachPoster(videoId, posterRow) {
  if (!posterRow || posterRow.kind !== 'image') return;
  await db.prepare('UPDATE media SET poster_id = ?, thumb = ?, medium = ?, width = ?, height = ? WHERE id = ? AND kind = ?')
    .run(posterRow.id, posterRow.thumb, posterRow.medium, posterRow.width, posterRow.height, videoId, 'video');
}

const url = (m, size = 'file') => (m ? '/uploads/' + (m[size] || m.file) : null);

module.exports = { attachPoster, deleteVideoPoster, saveUpload, deleteMediaFiles, url, sniff, serve, publicUrls, storeFile };
