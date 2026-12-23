// Angle maths, shared by receiver, phone page and tests.
// Quaternions are [x, y, z, w], the order the Generic Sensor API uses. They turn
// phone coordinates into world coordinates (world z is up). Phone axes: x to the
// right of the screen, y to its top, z out of the screen.

const DEG = 180 / Math.PI

/** Wrap to -180 (excluded) ... +180 (included). */
export function wrap(deg) {
  const r = ((deg % 360) + 360) % 360
  return r > 180 ? r - 360 : r
}

/** Unit vector pointing up, seen from the phone. */
export function upVector([x, y, z, w]) {
  return [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]
}

/**
 * Angle of the phone in degrees, before direction and offset.
 * side: phone upright, turning like a clock hand; 0 = top edge up.
 * face: phone lying on the link; 0 = level, positive = top edge raised.
 */
export function rawAngle(q, mounting = 'side') {
  const [ux, uy, uz] = upVector(q)
  if (mounting === 'side') return Math.atan2(ux, uy) * DEG
  if (mounting === 'face') return Math.atan2(uy, uz) * DEG
  throw new Error(`unknown mounting: ${mounting}`)
}

/**
 * How much of gravity lies in the measuring plane, 0...1. Near 0 the angle is
 * meaningless, e.g. a phone set to "side" that lies flat on a table.
 */
export function inPlane(q, mounting = 'side') {
  const [ux, uy, uz] = upVector(q)
  return mounting === 'side' ? Math.hypot(ux, uy) : Math.hypot(uy, uz)
}

/**
 * Slope of the phone's edges against the horizontal, -90 to 90 degrees.
 * pitch: long edge, positive = top raised; roll: short edge, positive = right
 * side raised. Both stay steady in every position, also with the phone upright.
 * `ups` are upVector results; their mean is used.
 */
export function rollPitch(ups) {
  const [x, y, z] = [0, 1, 2].map(i => ups.reduce((sum, u) => sum + u[i], 0))
  return {roll: Math.atan2(x, Math.hypot(y, z)) * DEG, pitch: Math.atan2(y, Math.hypot(x, z)) * DEG}
}

/** Joint angle from the raw angle; sign is +1 or -1. */
export const jointAngle = (raw, {sign = 1, offset = 0} = {}) => wrap(sign * raw + offset)

/** Offset that makes the present raw angle read as `known`. */
export const offsetFor = (raw, known, sign = 1) => wrap(known - sign * raw)

/** Mean of nearby angles; as differences from one, so that 179 and -179 give 180. */
export function meanAngle(angles) {
  const ref = angles[0]
  return wrap(ref + angles.reduce((sum, a) => sum + wrap(a - ref), 0) / angles.length)
}
