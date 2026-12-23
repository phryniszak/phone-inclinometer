// Writes a fingerprint of every script into docs/index.html: npm run stamp
// GitHub Pages lets browsers keep files for 10 minutes. With the fingerprint in
// its address a changed script is a new file, so a reload never mixes versions.
import {createHash} from 'node:crypto'
import {readFileSync, writeFileSync} from 'node:fs'

const docs = new URL('../docs/', import.meta.url)
const stamped = file => `./${file}?v=${createHash('sha256').update(readFileSync(new URL(file, docs))).digest('hex').slice(0, 10)}`

/** index.html with up-to-date fingerprints. */
export function stamp(html) {
  const imports = Object.fromEntries(['js/angle.js', 'js/code.js', 'vendor/trystero.js'].map(f => [`./${f}`, stamped(f)]))
  return html.replace(/<!-- scripts -->[^]*<!-- end -->/, `<!-- scripts -->
<script type="importmap">${JSON.stringify({imports})}</script>
<script type="module" src="${stamped('js/app.js')}"></script>
<!-- end -->`)
}

export const page = new URL('index.html', docs)
if (process.argv[1] === import.meta.filename) writeFileSync(page, stamp(readFileSync(page, 'utf8')))
