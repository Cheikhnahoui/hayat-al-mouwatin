'use strict';
// Run from the project root:  node hide-author.js
// Hides the name of whoever published an article from visitors:
//  hero overlay, opinions block on the home page, the "by ..." line and the author box on the article page, and the author in the search-engine data.
// (Admin pages are not affected. Safe to run twice.)
const fs = require('fs');
const PLAN = [
 {
  "file": "src/views/public/components.js",
  "ops": [
   {
    "find": "<span class=\"meta\">${esc(a.author)}${a.author ? ' · ' : ''}${fmtDate(a.published_at, ctx.lang)}</span>",
    "replace": "<span class=\"meta\">${fmtDate(a.published_at, ctx.lang)}</span>",
    "done": "<h2>${esc(a.title)}</h2><span class=\"meta\">${fmtDate("
   }
  ]
 },
 {
  "file": "src/views/public/pages.js",
  "ops": [
   {
    "find": "<span class=\"meta\">${esc(a.author)} · ${fmtDate(a.published_at, lang)}</span>",
    "replace": "<span class=\"meta\">${fmtDate(a.published_at, lang)}</span>",
    "done": "<h3>${esc(a.title)}</h3><span class=\"meta\">${fmtDate(a.published_at, lang)}</span>"
   },
   {
    "re": "(<div class=\"meta\">)\\$\\{a\\.author \\? [\\s\\S]*?: ''\\}(<time datetime=)",
    "replace": "$1$2",
    "done": "const auth = null"
   },
   {
    "re": "\\$\\{auth \\? `<div class=\"auth-box\">[\\s\\S]*?` : ''\\}\\n",
    "replace": "",
    "done": "const auth = null"
   },
   {
    "find": "const auth = (await content.author(a.author_id));",
    "replace": "const auth = null; // the author is not shown to visitors",
    "done": "const auth = null"
   }
  ]
 },
 {
  "file": "src/routes/public.js",
  "ops": [
   {
    "find": "author: a.author ? [{ '@type': 'Person', name: a.author, ...(a.author_id ? { url: abs(authorPath(lang, a.author_id)) } : {}) }] : [{ '@type': 'Organization', name: siteName }],",
    "replace": "author: [{ '@type': 'Organization', name: siteName }],",
    "done": "author: [{ '@type': 'Organization', name: siteName }],"
   }
  ]
 }
];
for (const { file, ops } of PLAN) {
  if (!fs.existsSync(file)) { console.error('MISSING FILE: ' + file + ' (run this from the project root)'); process.exit(1); }
  let s = fs.readFileSync(file, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  for (const op of ops) {
    if (s.includes(op.done)) { console.log('  already done: ' + file); continue; }
    if (op.re) {
      const re = new RegExp(op.re);
      if (!re.test(s)) { console.error('Expected block not found in ' + file + ': ' + op.re.slice(0, 70)); process.exit(1); }
      s = s.replace(re, op.replace); console.log('  edited: ' + file); continue;
    }
    const n = s.split(op.find).length - 1;
    if (n !== 1) { console.error('Expected text exactly once in ' + file + ' (found ' + n + '):\n  ' + op.find.slice(0, 90)); process.exit(1); }
    s = s.replace(op.find, () => op.replace); console.log('  edited: ' + file);
  }
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
}
console.log('Done. Now run: npm test  (with DATABASE_URL disabled in .env)');
