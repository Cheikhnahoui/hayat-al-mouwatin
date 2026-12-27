'use strict';
// Uploaded files are kept in the database on Vercel; old files are copied over from Vercel Blob when it answers.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http'), os = require('os'), fs = require('fs'), path = require('path');
const sharp = require('sharp');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-media-'));
let blobStatus = 403, blobHits = 0, server, blob, base, db, media, oldImage;

test.before(async () => {
  oldImage = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#0a0' } }).webp().toBuffer();
  blob = await new Promise((r) => { const s = http.createServer((q, a) => { blobHits++; a.statusCode = blobStatus; a.end(blobStatus === 200 ? oldImage : 'suspended'); }).listen(0, () => r(s)); });
  Object.assign(process.env, { DATABASE_PATH: path.join(tmp, 't.db'), SITE_URL: 'http://test.local', NODE_ENV: 'test', VERCEL: '1', BLOB_READ_WRITE_TOKEN: '', BLOB_PUBLIC_URL: `http://127.0.0.1:${blob.address().port}` });
  db = require('../src/db'); media = require('../src/lib/media');
  const { createApp, ready } = require('../src/server');
  await ready();
  server = await new Promise((r) => { const s = createApp().listen(0, () => r(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); blob.close(); });

test('a new upload is stored and served without Blob', async () => {
  const png = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#a00' } }).png().toBuffer();
  const m = await media.saveUpload({ buffer: png, size: png.length, originalname: 'a.png' }, null);
  for (const f of [m.file, m.medium, m.thumb]) {
    for (const dir of ['media-files', 'uploads']) {
      const r = await fetch(`${base}/${dir}/${f}`, { redirect: 'manual' });
      assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/webp');
      assert.match(r.headers.get('cache-control'), /s-maxage=31536000/); assert.equal(r.headers.get('set-cookie'), null);
      assert.equal((await sharp(Buffer.from(await r.arrayBuffer())).metadata()).format, 'webp');
    }
  }
  assert.equal(blobHits, 0);
  await media.deleteMediaFiles(m);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM media_files').get()).n, 0);
});

test('byte ranges work, for video in Safari', async () => {
  await media.storeFile('v.mp4', Buffer.from('0123456789'), 'video/mp4');
  const r = await fetch(`${base}/media-files/v.mp4`, { headers: { range: 'bytes=2-4' } });
  assert.equal(r.status, 206); assert.equal(r.headers.get('content-range'), 'bytes 2-4/10'); assert.equal(await r.text(), '234');
  assert.equal((await fetch(`${base}/media-files/v.mp4`, { headers: { range: 'bytes=50-' } })).status, 416);
});

test('an old file shows the default cover while Blob is suspended, then is copied once', async () => {
  await db.prepare("INSERT INTO media (kind, file, mime) VALUES ('image','old.webp','image/webp')").run();
  let r = await fetch(`${base}/media-files/old.webp`);
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal(r.headers.get('cache-control'), 'public, max-age=300, s-maxage=3600');
  blobStatus = 200;
  r = await fetch(`${base}/media-files/old.webp`);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), oldImage);
  const hits = blobHits; blobStatus = 403;
  r = await fetch(`${base}/media-files/old.webp`);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), oldImage);
  assert.equal(blobHits, hits, 'Blob is not asked again');
});

test('unknown names are refused without asking Blob', async () => {
  const hits = blobHits;
  assert.equal((await fetch(`${base}/media-files/invented.webp`)).status, 404);
  assert.equal((await fetch(`${base}/uploads/x.html`)).status, 404);
  assert.equal(blobHits, hits);
});

test('public pages point to the new address', () => {
  assert.equal(media.publicUrls('<img src="/uploads/ab-400.webp" srcset="/uploads/ab.webp 2000w">'), '<img src="/media-files/ab-400.webp" srcset="/media-files/ab.webp 2000w">');
});
