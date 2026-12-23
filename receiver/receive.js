import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {joinRoom} from 'trystero'
import {RTCPeerConnection} from 'werift'
import qrcode from 'qrcode-generator'
import {rawAngle} from '../docs/js/angle.js'

const APP_ID = 'phryniszak/phone-inclinometer'
const PAGE = process.env.PAGE ?? 'https://phryniszak.github.io/phone-inclinometer/'
const ROOM_FILE = new URL('../.room.json', import.meta.url)

function loadRoom() {
  if (existsSync(ROOM_FILE)) return JSON.parse(readFileSync(ROOM_FILE, 'utf8'))
  const fresh = {room: randomBytes(8).toString('hex'), password: randomBytes(16).toString('hex')}
  writeFileSync(ROOM_FILE, JSON.stringify(fresh) + '\n', {mode: 0o600})
  return fresh
}

const {room: roomId, password} = loadRoom()
const link = `${PAGE}#${roomId}.${password}`
const qr = qrcode(0, 'L')
qr.addData(link)
qr.make()
console.error(qr.createASCII(1, 2) + '\n' + link + '\n')

const room = joinRoom({appId: APP_ID, password, rtcPolyfill: RTCPeerConnection}, roomId)
const samples = room.makeAction('sample')
const hello = room.makeAction('hello')

room.onPeerJoin(({peerId}) => {
  console.error('connected', peerId)
  hello.send({role: 'receiver'}, {target: peerId}).catch(e => console.error(String(e)))
}, {replay: true})
room.onPeerLeave(({peerId}) => console.error('left', peerId))
room.onError(e => console.error('error', e.code ?? '', e.message ?? e))

let count = 0, last = null, lost = 0
samples.onMessage(d => {
  if (last && d.n !== last.n + 1) lost++
  last = d
  count++
})
setInterval(() => {
  if (last) console.log(`${rawAngle(last.q).toFixed(2)} deg  ${count} samples/s  gaps ${lost}`)
  count = 0
}, 1000)

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await room.leave(); process.exit(0) })
