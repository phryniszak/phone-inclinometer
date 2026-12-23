import test from 'node:test'
import assert from 'node:assert/strict'
import {newCode, parseCode} from '../docs/js/code.js'

test('new codes are valid and differ', () => {
  const codes = new Set(Array.from({length: 1000}, newCode))
  assert.equal(codes.size, 1000)
  for (const c of codes) assert.equal(parseCode(c).code, c)
})

test('codes survive sloppy typing', () => {
  const want = {code: '10QF-M2XD-9T4B', room: '10QF', password: 'M2XD9T4B'}
  for (const t of ['10QF-M2XD-9T4B', 'loqf m2xd 9t4b', 'IOqfm2xd9t4b']) assert.deepEqual(parseCode(t), want)
})

test('anything else is refused', () => {
  for (const t of ['', undefined, null, '10QF-M2XD', '10QF-M2XD-9T4U', '10QF-M2XD-9T4B-1']) assert.equal(parseCode(t), null)
})
