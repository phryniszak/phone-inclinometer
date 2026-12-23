import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {page, stamp} from '../tools/stamp.js'

test('index.html names the present scripts (else: npm run stamp)', () => {
  const html = readFileSync(page, 'utf8')
  assert.match(html, /app\.js\?v=[0-9a-f]{10}/)
  assert.equal(html, stamp(html))
})

test('every script the page imports has a fingerprint', () => {
  const app = readFileSync(new URL('js/app.js', page), 'utf8')
  for (const [, file] of app.matchAll(/from '\.\.?\/([^']+)'/g)) assert.ok(readFileSync(page, 'utf8').includes(`${file}?v=`), file)
})
