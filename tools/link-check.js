// Two simulated phones and the real receiver, over the public relays (about 25 s,
// needs internet). Each phone is a process of its own, as rooms joined by one
// process share an identity. The first phone also has a second page open that
// sends nothing, like a tab left in Chrome: npm run check-link
import {spawn} from 'node:child_process'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {joinRoom} from 'trystero'
import {RTCPeerConnection} from 'werift'
import {APP_ID, newCode, parseCode} from '../docs/js/code.js'

const SLEPT = 5e9   // ms the phone has slept: its sensor clock is that far ahead
const wait = ms => new Promise(r => setTimeout(r, ms))

// The angle is a function of true time, so that the log can be checked against it.
const angleAt = seconds => 60 + 20 * Math.sin(seconds)

function simulatePhone(code, ahead, silent) {
  const {room: id, password} = parseCode(code)
  const now = () => Date.now() + ahead
  const room = joinRoom({appId: APP_ID, password, identity: 'none', rtcPolyfill: RTCPeerConnection,
    relayConfig: {warnOnRelayFailure: false}}, id)
  const samples = room.makeAction('sample'), source = room.makeAction('source')
  room.makeAction('clock', {kind: 'request'}).onRequest(now)
  room.makeAction('hello').onMessage((_, {peerId}) => {
    source.send({format: 2, sensor: 'RelativeOrientationSensor'}, {target: peerId})
    if (silent) return
    let n = 0
    setInterval(() => {
      const h = angleAt(Date.now() / 1000) * Math.PI / 360, c = Math.SQRT1_2   // upright phone
      const v = [c * Math.cos(h), -c * Math.sin(h), c * Math.sin(h), c * Math.cos(h)]
      samples.send({n: n++, t: now() + SLEPT, s: now(), v}, {target: peerId}).catch(() => {})
    }, 16)
  })
}

if (process.argv[2] === 'phone') simulatePhone(process.argv[3], Number(process.argv[4]), process.argv[5] === 'silent')
else await check()

async function check() {
  const folder = mkdtempSync(join(tmpdir(), 'inclinometer-')), file = join(folder, 'log.csv')
  const start = p => { p.process = spawn(process.execPath, [import.meta.filename, 'phone', p.code, p.ahead], {stdio: 'inherit'}) }
  const phones = [{name: 'upper arm', ahead: 5000}, {name: 'forearm', ahead: -3000}]
  for (const p of phones) { p.code = newCode(); start(p) }
  const receiver = spawn(process.execPath, [new URL('../receiver/receive.js', import.meta.url).pathname,
    ...phones.map(p => p.code), '--csv', file, '--no-save', '--port', '0'], {stdio: 'inherit'})
  const tab = spawn(process.execPath, [import.meta.filename, 'phone', phones[0].code, 0, 'silent'], {stdio: 'inherit'})
  const ended = new Promise(r => receiver.on('exit', r))

  await wait(9000)
  phones[1].process.kill('SIGKILL')   // like a closed page or a lost network
  await wait(1000)
  start(phones[1])
  await wait(9000)
  receiver.kill('SIGINT')
  await ended
  for (const p of phones) p.process.kill()
  tab.kill()

  const rows = readFileSync(file, 'utf8').trim().split('\n').slice(1).map(l => l.split(','))
  rmSync(folder, {recursive: true})
  for (const [i, {name, code}] of phones.entries()) {
    const own = rows.filter(r => r[1] === code.slice(0, 4))
    const gaps = own.filter(r => r[8] === '1').length
    // The angle moves at up to 20 deg/s, so 1 ms of clock error shows as 0.02 deg.
    const worst = Math.max(...own.map(r => Math.abs(Number(r[2]) - angleAt(Number(r[0])))))
    console.log(`${name}: ${own.length} rows, ${gaps} gaps, clock error up to ${(worst / 20 * 1000).toFixed(1)} ms`)
    assert.ok(own.length > 500, 'too few rows')
    assert.ok(worst / 20 < 0.02, 'clock error above 20 ms')
    if (i === 1) assert.ok(gaps >= 1, 'the dropout is not marked')
  }
  console.log('ok')
  process.exit(0)
}
