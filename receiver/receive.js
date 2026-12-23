import {closeSync, existsSync, openSync, readFileSync, writeFileSync, writeSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {joinRoom} from 'trystero'
import {RTCPeerConnection} from 'werift'
import {APP_ID, parseCode} from '../docs/js/code.js'
import {CSV_HEADER, Phone, csvRow} from './phone.js'
import {servePlot} from './plot.js'

const USAGE = `Usage: node receiver/receive.js [CODE ...] [--csv FILE] [--json] [--port N] [--no-save]

CODE       shown by the phone page, e.g. K7QF-M2XD-9T4B; one per phone.
           Without a code the last ones are used again.
--csv      write every sample to a new file
--json     print every sample as a line of JSON instead of the summary
--port     port of the live plot on this PC (default 8770, 0 = no plot)
--no-save  don't remember the codes

Phone page: https://phryniszak.github.io/phone-inclinometer/`

function quit(text) {
  console.error(text)
  process.exit(2)
}

// ---- command line ----
let args
try {
  args = parseArgs({allowPositionals: true, options: {
    csv: {type: 'string'}, json: {type: 'boolean'}, help: {type: 'boolean', short: 'h'},
    port: {type: 'string', default: '8770'}, 'no-save': {type: 'boolean'}
  }})
} catch (e) { quit(`${e.message}\n\n${USAGE}`) }
const options = args.values
if (options.help) { console.log(USAGE); process.exit(0) }

const CODES_FILE = new URL('../.codes.json', import.meta.url)
let typed = args.positionals
if (!typed.length && existsSync(CODES_FILE)) typed = JSON.parse(readFileSync(CODES_FILE, 'utf8'))
const links = typed.map(parseCode)
if (!links.length) quit(USAGE)
if (links.includes(null)) quit(`Not a code: ${typed[links.indexOf(null)]}\n\n${USAGE}`)
if (new Set(links.map(l => l.room)).size < links.length) quit('Two of the codes start with the same four characters. Make a new code on one of the phones.')

let csv = null
if (options.csv) {
  try { csv = openSync(options.csv, 'wx') } catch (e) {
    quit(e.code === 'EEXIST' ? `${options.csv} exists already; it is left as it is.` : e.message)
  }
  writeSync(csv, CSV_HEADER)
}
if (!options['no-save']) writeFileSync(CODES_FILE, JSON.stringify(links.map(l => l.code)) + '\n', {mode: 0o600})

// ---- output ----
const live = process.stdout.isTTY && !options.json
const clearLine = () => { if (live) process.stdout.write('\r\x1b[K') }
const log = text => { clearLine(); console.error(text) }
const plot = Number(options.port) ? servePlot(Number(options.port), log) : () => {}

function onRow(row) {
  if (csv !== null) writeSync(csv, csvRow(row))
  if (options.json) console.log(JSON.stringify({...row, time: +row.time.toFixed(4)}))
  plot(row)
}

// ---- phones ----
const REASONS = {
  'peer-connect-failed': 'found the other side, but there is no direct connection to it. Are phone and PC on the same network?',
  'decrypt-failed': 'somebody in this room uses another password. Is the code typed correctly?'
}

const phones = links.map(link => {
  const phone = new Phone(link.room, onRow)
  const say = text => log(`${phone.name}: ${text}`)
  const room = joinRoom({appId: APP_ID, password: link.password, rtcPolyfill: RTCPeerConnection,
    relayConfig: {warnOnRelayFailure: false}}, link.room)
  const hello = room.makeAction('hello')
  const clock = room.makeAction('clock', {kind: 'request'})
  let peer = null

  async function matchClock(target) {
    for (let i = 0; peer === target; i++) {
      const asked = Date.now()
      try {
        const phoneTime = await clock.request(null, {target, timeoutMs: 2000})
        if (peer === target) phone.addClock(asked, phoneTime, Date.now())
      } catch { /* the phone is busy or gone; try again */ }
      await new Promise(r => setTimeout(r, i < 10 ? 50 : 2000))
    }
  }

  room.onPeerJoin(({peerId}) => {
    hello.send({role: 'receiver'}, {target: peerId}).catch(e => say(String(e)))
  }, {replay: true})

  // Only a phone sends its settings: once on connecting, then whenever they change.
  room.makeAction('settings').onMessage((s, {peerId}) => {
    phone.name = String(s.name || link.room).slice(0, 40)
    say(`${s.mounting} mounting, direction ${s.sign > 0 ? '+' : '-'}, offset ${Number(s.offset).toFixed(2)} deg`)
    if (peer === peerId) return
    peer = peerId
    phone.reconnect()
    say('connected')
    matchClock(peerId)
  })
  room.makeAction('sample').onMessage((sample, {peerId}) => {
    if (peerId === peer) phone.addSample(sample, Date.now())
  })
  room.onPeerLeave(({peerId}) => { if (peerId === peer) { peer = null; say('left') } })
  room.onError(e => say(REASONS[e.code] ?? `${e.code ?? 'error'} ${e.message ?? e}`))
  say('waiting for the phone')
  return {phone, room}
})

function summaryLine() {
  return phones.map(({phone}) => {
    const s = phone.recent.length && phone.summary(Date.now())
    return s && `${phone.name} ${s.angle.toFixed(2).padStart(7)} deg  noise ${s.noise.toFixed(2)}  `
      + `${s.rate} samples/s  delay ${s.delay.toFixed(0)} ms  gaps ${phone.gaps}`
  }).filter(Boolean).join('  |  ')
}
if (!options.json) setInterval(() => {
  const line = summaryLine()
  if (live) process.stdout.write('\r\x1b[K' + line.slice(0, process.stdout.columns - 1))
  else if (line) console.log(line)
}, live ? 250 : 1000)

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  clearLine()
  if (csv !== null) {
    closeSync(csv)
    csv = null
    console.error(`${phones.reduce((n, p) => n + p.phone.rows, 0)} samples in ${options.csv}`)
  }
  await Promise.all(phones.map(p => p.room.leave()))
  process.exit(0)
})
