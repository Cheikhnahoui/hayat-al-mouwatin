'use strict';
// Run from the project root:  node remove-footer-rights.js
// Removes only the copyright line from the public footer. Safe to run twice.
const fs = require('fs');
const file = 'src/views/public/layout.js';
if (!fs.existsSync(file)) { console.error('MISSING FILE: ' + file + ' (run from the project root)'); process.exit(1); }
let s = fs.readFileSync(file, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const from = "<small>${esc(t('rights', { y: new Date().getUTCFullYear(), name: siteName }))}</small></div></footer>";
if (!s.includes(from)) { console.log('Already removed (or text not found). Nothing changed.'); process.exit(0); }
if (s.split(from).length !== 2) { console.error('Text found more than once, aborting.'); process.exit(1); }
s = s.replace(from, () => '</div></footer>');
fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('Done: footer copyright line removed.');
