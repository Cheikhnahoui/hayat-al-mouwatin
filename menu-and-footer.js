'use strict';
// Run from the project root:  node menu-and-footer.js
// 1) Footer "links" list: Home + ALL categories (was: first 5 categories only)
// 2) Header menu: removes the extra "videos" link (the menu lists Home + categories). Safe to run twice.
const fs = require('fs');
const file = 'src/views/public/layout.js';
if (!fs.existsSync(file)) { console.error('MISSING FILE: ' + file + ' (run from the project root)'); process.exit(1); }
let s = fs.readFileSync(file, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
function once(from, to) {
  if (!s.includes(from)) return false;
  if (s.split(from).length !== 2) { console.error('Text found more than once, aborting:\n  ' + from); process.exit(1); }
  s = s.replace(from, () => to); return true;
}
const a = once("</a>`, `<a href=\"/${lang}#videos\">${esc(t('videos'))}</a>`]", "</a>`]");
console.log(a ? '  header: extra videos link removed' : '  header: already fine');
const b = once("<h4>${esc(t('links'))}</h4>${ctx.cats.slice(0, 5).map(", "<h4>${esc(t('links'))}</h4><a href=\"/${lang}\">${esc(t('home'))}</a>${ctx.cats.map(");
console.log(b ? '  footer: now lists Home + all categories' : '  footer: already done (or text not found)');
fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('Done.');
