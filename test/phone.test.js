import test from 'node:test'
import assert from 'node:assert/strict'
import {CSV_HEADER, Phone, csvRow} from '../receiver/phone.js'

const AHEAD = 5000   // the simulated phone's clock, ms ahead of the PC's
const PC = 1.8e12
const sample = (n, ms, a = 10) => ({n, t: PC + ms + AHEAD, q: [0, 0, 0, 1], r: a, a})

function phone() {
  const rows = [], p = new Phone('arm', r => rows.push(r))
  return {p, rows}
}

test('samples are put on PC time, also those from before the first clock reading', () => {
  const {p, rows} = phone()
  p.addSample(sample(0, 0), PC + 8)
  assert.equal(rows.length, 0)
  p.addClock(PC, PC + 10 + AHEAD, PC + 20)
  p.addSample(sample(1, 16), PC + 24)
  assert.deepEqual(rows.map(r => Math.round(r.time * 1000 - PC)), [0, 16])
  assert.ok(Math.abs(p.summary(PC + 30).delay - 8) < 1e-6)
})

test('the quickest clock reading wins over slow, lopsided ones', () => {
  const {p} = phone()
  p.addClock(PC, PC + 190 + AHEAD, PC + 200)
  assert.equal(p.offset, AHEAD + 90)
  p.addClock(PC, PC + 2 + AHEAD, PC + 4)
  p.addClock(PC, PC + 5 + AHEAD, PC + 100)
  assert.equal(p.offset, AHEAD)
})

test('gaps: pauses, missing numbers and reconnects', () => {
  const {p, rows} = phone()
  p.addClock(PC, PC + AHEAD, PC)
  for (const [n, ms] of [[0, 0], [1, 17], [3, 50], [4, 67], [5, 400], [6, 417]]) p.addSample(sample(n, ms), PC + ms)
  p.reconnect()
  p.addClock(PC, PC + AHEAD, PC)
  for (const [n, ms] of [[0, 3000], [1, 3017]]) p.addSample(sample(n, ms), PC + ms)
  assert.deepEqual(rows.map(r => r.gap), [false, false, true, false, true, false, true, false])
  assert.equal(p.gaps, 3)
})

test('the average works across 180 degrees; old samples give no summary', () => {
  const {p} = phone()
  p.addClock(PC, PC + AHEAD, PC)
  for (let i = 0; i < 30; i++) p.addSample(sample(i, i * 17, i % 2 ? 179 : -179), PC + i * 17)
  const s = p.summary(PC + 500)
  assert.ok(Math.abs(Math.abs(s.angle) - 180) < 1e-9)
  assert.ok(Math.abs(s.noise - 1) < 1e-9)
  assert.equal(p.summary(PC + 5000), null)
})

test('CSV rows match the header; awkward names are quoted', () => {
  const row = {time: 1.5, name: 'arm', angle: 90, raw: -1.23456, q: [0, 0, 0, 1], gap: true}
  assert.equal(csvRow(row), '1.5000,arm,90.000,-1.235,0.000000,0.000000,0.000000,1.000000,1\n')
  assert.equal(csvRow(row).split(',').length, CSV_HEADER.split(',').length)
  assert.match(csvRow({...row, name: 'a,"b"'}), /^1\.5000,"a,""b""",/)
})
