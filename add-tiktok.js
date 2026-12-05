'use strict';
// Run from the project root:  node add-tiktok.js
// Adds a TikTok link setting (admin Settings field + shown in the public site). No database change. Safe to run twice.
const fs = require('fs');
function edit(file, pairs) {
  if (!fs.existsSync(file)) { console.error('MISSING FILE: ' + file + ' (run from the project root)'); process.exit(1); }
  let s = fs.readFileSync(file, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
  for (const [from, to, done] of pairs) {
    if (s.includes(done)) { console.log('  already done: ' + file); continue; }
    const n = s.split(from).length - 1;
    if (n !== 1) { console.error('Expected text exactly once in ' + file + ' (found ' + n + '):\n  ' + from); process.exit(1); }
    s = s.replace(from, () => to); console.log('  edited ' + file);
  }
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
}
edit('src/lib/settings.js', [["social_whatsapp: '',", "social_whatsapp: '', social_tiktok: '',", "social_tiktok"]]);
edit('src/routes/admin/misc.js', [
  ["['facebook', 'x', 'youtube', 'instagram', 'whatsapp'].map(", "['facebook', 'x', 'youtube', 'instagram', 'whatsapp', 'tiktok'].map(", "'whatsapp', 'tiktok'].map("],
  ["of ['facebook', 'x', 'youtube', 'instagram', 'whatsapp'])", "of ['facebook', 'x', 'youtube', 'instagram', 'whatsapp', 'tiktok'])", "'whatsapp', 'tiktok'])"],
]);
edit('src/views/public/layout.js', [["['whatsapp', 'WhatsApp']];", "['whatsapp', 'WhatsApp'], ['tiktok', 'TikTok']];", "['tiktok', 'TikTok']"]]);
console.log('Done. Now run: npm test');
