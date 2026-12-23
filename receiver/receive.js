import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {joinRoom} from 'trystero'
import {RTCPeerConnection} from 'werift'
import {rawAngle} from '../docs/js/angle.js'
import {APP_ID, parseCode} from '../docs/js/code.js'

// Codes come from the command line, one per phone; without any, the last ones are used.
const CODES_FILE = new URL('../.codes.json', import.meta.url)
let typed = process.argv.slice(2)
if (!typed.length && existsSync(CODES_FILE)) typed = JSON.parse(readFileSync(CODES_FILE, 'utf8'))
const links = typed.map(parseCode)
if (!links.length || links.includes(null)) {
  console.error('Usage: npm start CODE [CODE ...]\n'
    + 'CODE is shown by the phone page, e.g. K7QF-M2XD-9T4B:\n'
    + 'https://phryniszak.github.io/phone-inclinometer/')
  process.exit(2)
}
writeFileSync(CODES_FILE, JSON.stringify(links.map(l => l.code)) + '\n', {mode: 0o600})

const rooms = links.map(link => {
  const name = link.room
  const log = (...text) => console.error(`${name}:`, ...text)
  const room = joinRoom({appId: APP_ID, password: link.password, rtcPolyfill: RTCPeerConnection,
    relayConfig: {warnOnRelayFailure: false}}, name)
  const hello = room.makeAction('hello')

  room.onPeerJoin(({peerId}) => {
    hello.send({role: 'receiver'}, {target: peerId}).catch(e => log(String(e)))
  }, {replay: true})
  const reasons = {
    'peer-connect-failed': 'found the other side, but there is no direct connection to it. Are phone and PC on the same network?',
    'decrypt-failed': 'somebody in this room uses another password. Is the code typed correctly?'
  }
  room.onError(e => log(reasons[e.code] ?? `${e.code ?? 'error'} ${e.message ?? e}`))

  let phone = null, count = 0, last = null, gaps = 0
  room.makeAction('sample').onMessage((d, {peerId}) => {
    if (peerId !== phone) { log('phone connected'); phone = peerId; last = null }
    if (last && d.n !== last.n + 1) gaps++
    last = d
    count++
  })
  room.onPeerLeave(({peerId}) => { if (peerId === phone) { log('phone left'); phone = last = null } })
  setInterval(() => {
    if (last) console.log(`${name} ${rawAngle(last.q).toFixed(2)} deg  ${count} samples/s  gaps ${gaps}`)
    count = 0
  }, 1000)
  log('waiting for the phone')
  return room
})

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => {
  await Promise.all(rooms.map(r => r.leave()))
  process.exit(0)
})
