// The code that links a phone to its receivers, e.g. "K7QF-M2XD-9T4B".
// Made and shown by the phone, typed in on the PC. The first group names the
// room, the other two (40 random bits) are its password.

export const APP_ID = 'phryniszak/phone-inclinometer'

// Crockford's base 32: no I, L, O or U, so nothing looks alike.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

const group = s => s.match(/.{4}/g).join('-')

export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return group([...bytes].map(b => ALPHABET[b & 31]).join(''))
}

/** Accepts lower case, missing dashes and O/I/L; null if it isn't a code. */
export function parseCode(text) {
  const s = String(text ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (s.length !== 12 || [...s].some(c => !ALPHABET.includes(c))) return null
  return {code: group(s), room: s.slice(0, 4), password: s.slice(4)}
}
