import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {page} from '../tools/stamp.js'

test('the manifest has what Chrome needs to install the page', () => {
  const link = readFileSync(page, 'utf8').match(/rel="manifest" href="([^"]+)"/)[1]
  const file = new URL(link, page), manifest = JSON.parse(readFileSync(file, 'utf8'))
  assert.ok(manifest.name && manifest.short_name)
  assert.equal(manifest.display, 'standalone')
  assert.equal(new URL(manifest.start_url, file).href, new URL('./', page).href)
  for (const {src, sizes} of manifest.icons) {
    const png = readFileSync(new URL(src, file))
    assert.equal(png.toString('latin1', 1, 4), 'PNG')
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src)
  }
  for (const size of ['192x192', '512x512']) assert.ok(manifest.icons.some(i => i.sizes === size && i.purpose === 'any'), size)
})
