import test from 'node:test'
import assert from 'node:assert/strict'
import {rawAngle, inPlane, jointAngle, offsetFor, rollPitch, upVector, wrap} from '../docs/js/angle.js'

const D = Math.PI / 180
const mul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz
]
const rot = (axis, deg) => {
  const s = Math.sin(deg * D / 2), q = [0, 0, 0, Math.cos(deg * D / 2)]
  q['xyz'.indexOf(axis)] = s
  return q
}
// Heading about the world's vertical, then the attitude of the phone.
const side = (angle, heading) => mul(rot('z', heading), mul(rot('x', 90), rot('z', angle)))
const face = (angle, heading) => mul(rot('z', heading), rot('x', angle))

// Chrome's rounding of orientation sensors: rotation angle and the axis'
// azimuth and elevation, each to 0.1 degrees (platform_sensor_util.cc).
function chromeRound([x, y, z, w]) {
  const M = 0.1 * D, r = v => Math.sign(v) * M * Math.floor(Math.abs(v) / M + 0.5)
  const h = Math.acos(Math.max(-1, Math.min(1, w))), s = Math.sin(h)
  if (s < 1e-9) return [0, 0, 0, 1]
  const H = r(2 * h) / 2, az = r(Math.atan2(x / s, y / s))
  const el = r(Math.atan2(z / s, Math.hypot(x / s, y / s)))
  return [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)]
    .map(a => a * Math.sin(H)).concat(Math.cos(H))
}

for (const [mounting, pose] of Object.entries({side, face})) {
  test(`${mounting}: right angle through 360 degrees at any heading`, () => {
    for (let a = -180; a < 180; a += 7.5) for (let h = 0; h < 360; h += 40) {
      const q = pose(a, h)
      assert.ok(Math.abs(wrap(rawAngle(q, mounting) - a)) < 1e-9, `${a} at heading ${h}`)
      assert.ok(inPlane(q, mounting) > 0.999)
    }
  })
  test(`${mounting}: Chrome's rounding stays within 0.12 degrees`, () => {
    let worst = 0
    for (let a = -180; a < 180; a += 1.37) for (let h = 0; h < 360; h += 3.1)
      worst = Math.max(worst, Math.abs(wrap(rawAngle(chromeRound(pose(a, h)), mounting) - a)))
    assert.ok(worst < 0.12, `worst ${worst.toFixed(3)}`)
  })
}

test('a phone lying flat is reported as unusable for side mounting', () => {
  assert.ok(inPlane(face(0, 30), 'side') < 1e-9)
})

test('roll and pitch are the slopes of the edges, at any heading', () => {
  const near = (q, roll, pitch) => {
    const r = rollPitch([upVector(q)])
    assert.ok(Math.abs(r.roll - roll) < 1e-6 && Math.abs(r.pitch - pitch) < 1e-6, `${JSON.stringify(r)}, not ${roll}, ${pitch}`)
  }
  for (let h = 0; h < 360; h += 50) {
    near(face(0, h), 0, 0)
    near(face(30, h), 0, 30)
    near(mul(rot('z', h), rot('y', -20)), 20, 0)   // right side raised
    near(side(0, h), 0, 90)
    near(side(10, h), 10, 80)
    near(side(-90, h), -90, 0)
  }
})

test('direction and offset', () => {
  for (const sign of [1, -1]) {
    const offset = offsetFor(170, 90, sign)
    assert.ok(Math.abs(jointAngle(170, {sign, offset}) - 90) < 1e-9)
    assert.ok(Math.abs(jointAngle(175, {sign, offset}) - (90 + 5 * sign)) < 1e-9)
  }
  assert.equal(wrap(-180), 180)
  assert.equal(wrap(540), 180)
})
