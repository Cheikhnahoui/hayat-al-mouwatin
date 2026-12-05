'use strict';
// Run from the project root:  node simplify-article-form.js
// Article form (admin): the "category" list is relabelled "القسم (يظهر في القائمة)" and the separate "type" list is hidden
// (its value is still sent, so existing articles keep their type). Presentation only. Safe to run twice.
const fs = require('fs');
const file = 'src/routes/admin/articles.js';
if (!fs.existsSync(file)) { console.error('MISSING FILE: ' + file + ' (run from the project root)'); process.exit(1); }
let s = fs.readFileSync(file, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
function once(from, to, name) {
  if (s.includes(to)) { console.log('  already done: ' + name); return; }
  const n = s.split(from).length - 1;
  if (n !== 1) { console.error('Expected text exactly once for "' + name + '" (found ' + n + '):\n  ' + from); process.exit(1); }
  s = s.replace(from, () => to); console.log('  edited: ' + name);
}
once("<label>${esc(L('التصنيف', 'Catégorie'))}<select name=\"category_id\" ${dis}>",
     "<label>${esc(L('القسم (يظهر في القائمة)', 'Rubrique (affichée dans le menu)'))}<select name=\"category_id\" ${dis}>", 'section label');
once("<label>${esc(L('النوع', 'Type'))}<select name=\"type\" ${dis}>",
     "<label style=\"display:none\">${esc(L('النوع', 'Type'))}<select name=\"type\" ${dis}>", 'hide type list');
fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('Done.');
