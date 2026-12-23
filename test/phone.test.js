import test from 'node:test'
import assert from 'node:assert/strict'
import {CSV_HEADER, DEFAULTS, Phone, applySettings, csvRow} from '../receiver/phone.js'

const AHEAD = 5000   // the simulated phone's clock, ms ahead of the PC's
const PC = 1.8e12
// An upright phone turned by `angle`, as in angle.test.js.
const upright = angle => {
  const h = angle * Math.PI / 360, c = Math.SQRT1_2
  return [c * Math.cos(h), -c * Math.sin(h), c * Math.sin(h), c * Math.cos(h)]
}
const sample = (n, ms, angle = 10) => ({n, t: PC + ms + AHEAD, v: upright(angle)})
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)

function phone(settings) {
  const rows = [], p = new Phone('K7QF', settings, r => rows.push(r))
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
  near(Math.abs(s.angle), 180)
  near(s.noise, 1)
  assert.equal(p.summary(PC + 5000), null)
})

test('name, direction and set angle are applied here, the raw angle is kept', () => {
  const {p, rows} = phone({name: 'forearm', sign: -1})
  assert.throws(() => p.change({known: 90}), /No samples/)
  p.addClock(PC, PC + AHEAD, PC)
  p.addSample(sample(0, 0, 30), PC)
  p.change({known: 90})
  p.addSample(sample(1, 17, 35), PC + 17)
  assert.deepEqual(rows.map(r => r.name), ['forearm', 'forearm'])
  near(rows[0].angle, -30); near(rows[1].angle, 85); near(rows[1].raw, 35)
})

test('a wrong mounting is noticed', () => {
  const {p} = phone()
  p.addClock(PC, PC + AHEAD, PC)
  p.addSample(sample(0, 0), PC)
  assert.equal(p.summary(PC).usable, true)
  p.addSample({...sample(1, 17), v: [0, 0, 0, 1]}, PC + 17)
  assert.equal(p.summary(PC + 17).usable, false)
  p.change({mounting: 'face'})
  p.addSample({...sample(2, 34), v: [0, 0, 0, 1]}, PC + 34)
  assert.equal(p.summary(PC + 34).usable, true)
})

test('nonsense settings are ignored', () => {
  assert.deepEqual(applySettings(DEFAULTS, {mounting: 'up', sign: 0, offset: 'x', name: 5, other: 1}), DEFAULTS)
  assert.deepEqual(applySettings(DEFAULTS, null), DEFAULTS)
  assert.equal(applySettings(DEFAULTS, {offset: 270}).offset, -90)
})

test('CSV rows match the header; awkward names are quoted', () => {
  const row = {time: 1.5, name: 'arm', angle: 90, raw: -1.23456, q: [0, 0, 0, 1], gap: true}
  assert.equal(csvRow(row), '1.5000,arm,90.000,-1.235,0.000000,0.000000,0.000000,1.000000,1\n')
  assert.equal(csvRow(row).split(',').length, CSV_HEADER.split(',').length)
  assert.match(csvRow({...row, name: 'a,"b"'}), /^1\.5000,"a,""b""",/)
})
