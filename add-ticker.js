'use strict';
// Run from the project root:  node add-ticker.js
// Upgrades the existing breaking bar into a live news ticker:
//  - checkbox "إظهار في شريط الأخبار المتحرك" in the article form (uses the existing is_breaking column: no database change)
//  - /ar/ticker.json (read-only) + a small script that refreshes the headlines every minute
//  - ticker design: red label, right-to-left motion, separators, pause on hover, responsive
// Safe to run twice: steps already applied are skipped.
const fs = require('fs');
const PLAN = [
 {
  "file": "src/views/public/layout.js",
  "ops": [
   {
    "re": "const brk = ctx\\.breaking\\.length[\\s\\S]*?: '';\\n",
    "replace": "const tkChars = ctx.breaking.reduce((n, a) => n + a.title.length, 0);\n  const brk = `<div class=\"brk\" role=\"region\" aria-label=\"${esc(t('breaking'))}\" data-ticker=\"/${lang}/ticker.json\"${ctx.breaking.length ? '' : ' hidden'}><div class=\"w\"><em>${esc(t('breaking'))}</em><div class=\"t\"><span class=\"tk\" style=\"--dur:${Math.max(20, Math.round(tkChars * 0.3))}s\">${ctx.breaking.map((a) => `<a href=\"/${lang}/article/${a.id}-${encodeURIComponent(a.slug)}\">${esc(a.title)}</a>`).join('<i class=\"sep\" aria-hidden=\"true\"></i>')}</span></div></div></div>`;\n",
    "done": "data-ticker"
   }
  ]
 },
 {
  "file": "src/routes/public.js",
  "ops": [
   {
    "find": "req.path !== '/feed.xml'",
    "replace": "!['/feed.xml', '/ticker.json'].includes(req.path)",
    "done": "'/ticker.json'].includes(req.path)"
   },
   {
    "find": "// 404 inside a language",
    "replace": "// live ticker: the current headlines as JSON (polled by the browser every minute)\nL.get('/ticker.json', (req, res) => {\n  const { lang } = req.ctx;\n  res.set('Cache-Control', 'public, max-age=15').json(req.ctx.breaking.map((a) => ({ title: a.title, url: articlePath(lang, a) })));\n});\n\n// 404 inside a language",
    "done": "L.get('/ticker.json'"
   }
  ]
 },
 {
  "file": "public/js/site.js",
  "ops": [
   {
    "append": "\n// live news ticker: refresh the headlines every minute without reloading the page\n(function () {\n  var bar = document.querySelector('.brk[data-ticker]');\n  if (!bar) return;\n  var track = bar.querySelector('.tk'), url = bar.getAttribute('data-ticker');\n  function sigOf(items) { return items.map(function (i) { return i.url + '|' + i.title; }).join('\\n'); }\n  var cur = sigOf([].slice.call(track.querySelectorAll('a')).map(function (a) { return { url: a.getAttribute('href'), title: a.textContent }; }));\n  function render(items) {\n    items = items.filter(function (i) { return i && typeof i.title === 'string' && typeof i.url === 'string' && i.url.charAt(0) === '/'; });\n    var s = sigOf(items);\n    if (s === cur) return;\n    cur = s;\n    if (!items.length) { bar.hidden = true; return; }\n    while (track.firstChild) track.removeChild(track.firstChild);\n    var chars = 0;\n    items.forEach(function (it, i) {\n      if (i) { var sep = document.createElement('i'); sep.className = 'sep'; sep.setAttribute('aria-hidden', 'true'); track.appendChild(sep); }\n      var a = document.createElement('a'); a.href = it.url; a.textContent = it.title; track.appendChild(a);\n      chars += it.title.length;\n    });\n    track.style.setProperty('--dur', Math.max(20, Math.round(chars * 0.3)) + 's');\n    bar.hidden = false;\n  }\n  function poll() {\n    if (document.hidden) return;\n    fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; })\n      .then(function (j) { if (Array.isArray(j)) render(j); }).catch(function () { /* keep the current headlines */ });\n  }\n  setInterval(poll, 60000);\n  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });\n})();\n",
    "done": "data-ticker"
   }
  ]
 },
 {
  "file": "public/css/theme.css",
  "ops": [
   {
    "append": "\n/* live news ticker */\n.brk em{flex:none;display:flex;align-items:center;gap:8px;font-size:14px;letter-spacing:.2px}\n.brk em::before{content:\"\";width:8px;height:8px;border-radius:50%;background:#fff;animation:tkpulse 1.6s ease-in-out infinite}\n.brk .t{position:relative;overflow:hidden;flex:1;min-width:0;display:flex;align-items:center;-webkit-mask-image:linear-gradient(to right,transparent,#000 26px,#000 calc(100% - 26px),transparent);mask-image:linear-gradient(to right,transparent,#000 26px,#000 calc(100% - 26px),transparent)}\n.brk .t .tk{display:inline-block;min-width:100%;white-space:nowrap;padding:9px 0;color:#fff;font-size:15px;font-weight:700;animation:tkr var(--dur,30s) linear infinite;will-change:transform}\n.brk .t:hover .tk,.brk .t:focus-within .tk{animation-play-state:paused}\n.brk .tk a{color:#fff}.brk .tk a:hover,.brk .tk a:focus-visible{color:#ffd9dd;text-decoration:underline}\n.brk .tk .sep{display:inline-block;width:8px;height:8px;margin-inline:24px;background:var(--red);border-radius:1px;transform:rotate(45deg);vertical-align:middle;box-shadow:0 0 0 2px rgba(255,255,255,.2)}\n@keyframes tkr{from{transform:translateX(100%)}to{transform:translateX(-100%)}}\n@keyframes tkpulse{0%,100%{opacity:1}50%{opacity:.35}}\n@media (max-width:860px){.brk .t{overflow:hidden}.brk .t .tk{animation:tkr var(--dur,30s) linear infinite;display:inline-block;font-size:14px}.brk em{padding:0 12px;font-size:13px}}\n@media (prefers-reduced-motion:reduce){.brk .t .tk{animation:none}.brk .t{overflow-x:auto;-webkit-mask-image:none;mask-image:none}.brk em::before{animation:none}}\n",
    "done": "/* live news ticker */"
   }
  ]
 },
 {
  "file": "src/routes/admin/articles.js",
  "ops": [
   {
    "find": "<label class=\"chk\"><input type=\"checkbox\" name=\"comments_enabled\"",
    "replace": "<label class=\"chk\"><input type=\"checkbox\" name=\"is_breaking\" value=\"1\" ${(values ? values.is_breaking === '1' : art ? art.is_breaking : false) ? 'checked' : ''} ${dis}> ${esc(L('إظهار في شريط الأخبار المتحرك', 'Afficher dans le bandeau défilant'))}</label>\n<label class=\"chk\"><input type=\"checkbox\" name=\"comments_enabled\"",
    "done": "name=\"is_breaking\""
   },
   {
    "find": "comments_enabled: b.comments_enabled ? '1' : '0', publish_at",
    "replace": "comments_enabled: b.comments_enabled ? '1' : '0', is_breaking: b.is_breaking ? '1' : '0', publish_at",
    "done": "is_breaking: b.is_breaking ?"
   }
  ]
 },
 {
  "file": "src/lib/articles.js",
  "ops": [
   {
    "find": "const commentsEnabled = f.comments_enabled === '1' ? 1 : 0;",
    "replace": "const commentsEnabled = f.comments_enabled === '1' ? 1 : 0;\n  let breaking = existing ? existing.is_breaking : 0; // shown in the live news ticker (once published)\n  if ('is_breaking' in f) breaking = f.is_breaking === '1' ? 1 : 0;",
    "done": "let breaking ="
   },
   {
    "find": "const have = new Set(trs.map((t) => t.lang));",
    "replace": "(await db.prepare('UPDATE articles SET is_breaking = ? WHERE id = ?').run(breaking, aid));\n    const have = new Set(trs.map((t) => t.lang));",
    "done": ".run(breaking, aid)"
   }
  ]
 },
 {
  "file": "tests/e2e.test.js",
  "ops": [
   {
    "append": "\ntest('news ticker: only flagged published articles appear; ticker.json is live and drops unpublished ones', async () => {\n  const boss = new Client(); await boss.login('boss');\n  const flagged = await newPublished(boss, { title_ar: 'عنوان في الشريط المتحرك', is_breaking: '1' });\n  const plain = await newPublished(boss, { title_ar: 'خبر ليس في الشريط' });\n  assert.equal((await db.prepare('SELECT is_breaking b FROM articles WHERE id=?').get(flagged)).b, 1);\n  assert.equal((await db.prepare('SELECT is_breaking b FROM articles WHERE id=?').get(plain)).b, 0);\n  const list = async () => JSON.parse((await new Client().get('/ar/ticker.json')).text_);\n  const j = await list();\n  assert.ok(j.some((x) => x.title === 'عنوان في الشريط المتحرك' && x.url.startsWith('/ar/article/' + flagged + '-')));\n  assert.ok(!j.some((x) => x.title === 'خبر ليس في الشريط'));\n  const home = (await new Client().get('/ar')).text_;\n  assert.match(home, /class=\"tk\"/); assert.match(home, /data-ticker=\"\\/ar\\/ticker\\.json\"/);\n  await boss.p(`/admin/articles/${flagged}/unpublish`, {});\n  assert.ok(!(await list()).some((x) => x.title === 'عنوان في الشريط المتحرك'));\n});\n",
    "done": "news ticker"
   }
  ]
 }
];
let failed = false;
for (const { file, ops } of PLAN) {
  if (!fs.existsSync(file)) { console.error('MISSING FILE: ' + file + ' (run this from the project root)'); process.exit(1); }
  let s = fs.readFileSync(file, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  for (const op of ops) {
    if (s.includes(op.done)) { console.log('  already done: ' + file); continue; }
    if (op.append !== undefined) { s = s.replace(/\n*$/, '\n') + op.append; console.log('  appended: ' + file); continue; }
    if (op.re) {
      const re = new RegExp(op.re);
      if (!re.test(s)) { console.error('Expected block not found in ' + file + ': ' + op.re.slice(0, 60)); process.exit(1); }
      s = s.replace(re, () => op.replace); console.log('  edited: ' + file); continue;
    }
    const n = s.split(op.find).length - 1;
    if (n !== 1) { console.error('Expected text exactly once in ' + file + ' (found ' + n + '):\n  ' + op.find.slice(0, 90)); process.exit(1); }
    s = s.replace(op.find, () => op.replace); console.log('  edited: ' + file);
  }
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
}
console.log('Done. Now run: npm test  (with DATABASE_URL disabled in .env)');
