'use strict';
// Run from the project root:  node admin-author-and-views.js
//  1) removes the "الكاتب" (author) field from the article form in the admin panel
//     (the author stays the logged-in user, existing articles keep their author)
//  2) hides the number of views from visitors on the article page
// Safe to run twice.
const fs = require('fs');
const PLAN = [
 {
  "file": "src/routes/admin/articles.js",
  "ops": [
   {
    "re": "\\$\\{authors\\.length \\? `<label>[\\s\\S]*?</select></label>` : ''\\}\\n",
    "replace": "",
    "done": "the author field was removed"
   },
   {
    "find": "const authors = req.can('articles.edit_any') ? (await db.prepare(`SELECT id, name_ar, name_fr, username FROM users WHERE is_active = 1 ORDER BY name_ar`).all()) : [];",
    "replace": "const authors = []; // the author field was removed from the form (the author is the logged-in user)",
    "done": "the author field was removed"
   }
  ]
 },
 {
  "file": "src/views/public/pages.js",
  "ops": [
   {
    "find": "</time> · ${num(a.view_count, lang)} ${esc(t('views'))} · ",
    "replace": "</time> · ",
    "done": "</time> · ${content.readingMinutes("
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
