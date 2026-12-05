'use strict';
// Run from the project root:  node remove-users-page.js
// Removes ONLY the admin "Users" page (/admin/users) and its references. Safe to run twice.
const fs = require('fs');
function edit(file, pairs) {
  if (!fs.existsSync(file)) { console.error('MISSING FILE: ' + file + ' (run from the project root)'); process.exit(1); }
  let s = fs.readFileSync(file, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  for (const [from, to, done] of pairs) {
    if (done && s.includes(done)) { console.log('  already done: ' + file); continue; }
    if (from instanceof RegExp) {
      if (!from.test(s)) { if (!done) { console.log('  nothing to change: ' + file); continue; } console.error('Expected pattern not found in ' + file + ': ' + from); process.exit(1); }
      s = s.replace(from, () => to);
    } else {
      const n = s.split(from).length - 1;
      if (n === 0 && !s.includes(from)) { console.log('  already done (text gone): ' + file); continue; }
      if (n !== 1) { console.error('Expected text exactly once in ' + file + ':\n  ' + from.slice(0, 100)); process.exit(1); }
      s = s.replace(from, () => to);
    }
    console.log('  edited ' + file);
  }
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
}
edit('src/routes/admin/index.js', [
  ["router.use('/users', require('./users'));\n", '', null],
  ['(articles|categories|users|ads|media)', '(articles|categories|ads|media)', null],
]);
edit('src/views/admin/kit.js', [
  ["  ['users', '/admin/users', '☻', ['المستخدمون', 'Utilisateurs'], ['users.view', 'users.manage', 'journalists.manage']],\n", '', null],
]);
edit('src/routes/admin/dashboard.js', [
  ["req.can('users.view') ? '/admin/users' : ''", "''", null],
]);
edit('tests/e2e.test.js', [
  ["['/admin/users', '/admin/settings',", "['/admin/settings',", null],
  ["'/admin/users', '/admin/users/new', '/admin/users/1', ", '', null],
  ["const users = (await boss.get('/admin/users')).text_;", "const users = (await boss.get('/admin/articles')).text_;", null],
  [", ['/admin/users/1/edit', '/admin/users/1']", '', null],
  [/test\('user management: escalation guard[\s\S]*?\n\}\);\n\n(?=test\('settings are editable)/, '', null],
]);
if (fs.existsSync('src/routes/admin/users.js')) { fs.unlinkSync('src/routes/admin/users.js'); console.log('  deleted src/routes/admin/users.js'); }
console.log('Done. Now run: npm test  (with DATABASE_URL disabled in .env so tests do not touch your real database)');
