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
--no-save  don't remember the codes and settings

Name, mounting, direction and "set angle" are set in the live plot page and
kept on this PC.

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

// Remembered on this PC: the codes used last, and what this PC makes of each phone.
const STORE = new URL('../.phones.json', import.meta.url)
const store = existsSync(STORE) ? JSON.parse(readFileSync(STORE, 'utf8')) : {last: [], settings: {}}
const save = () => {
  if (!options['no-save']) writeFileSync(STORE, JSON.stringify(store, null, 2) + '\n', {mode: 0o600})
}
const typed = args.positionals.length ? args.positionals : store.last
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
store.last = links.map(l => l.code)
save()

// ---- output ----
const live = process.stdout.isTTY && !options.json
const clearLine = () => { if (live) process.stdout.write('\r\x1b[K') }
const log = text => { clearLine(); console.error(text) }
const plot = Number(options.port) ? servePlot(Number(options.port), {log, status, change}) : () => {}

/** Everything the plot page shows besides the samples. */
function status() {
  return phones.map(({phone}) => {
    const s = phone.summary(Date.now())
    return {id: phone.id, ...phone.settings, connected: !!s, hint: s?.hint ?? ''}
  })
}

function change(id, changes) {
  const {phone, code} = phones.find(p => p.phone.id === id)
  phone.change(changes)
  store.settings[code] = phone.settings
  save()
  log(`${phone.name}: ${describe(phone.settings)}`)
}

const describe = s => `${s.mounting} mounting, ${s.sign > 0 ? '' : 'reversed, '}offset ${s.offset.toFixed(2)} deg`

function onRow(row, phone) {
  if (csv !== null) writeSync(csv, csvRow(row))
  if (options.json) console.log(JSON.stringify({...row, time: +row.time.toFixed(4)}))
  plot(phone.id, row)
}

// ---- phones ----
const REASONS = {
  'peer-connect-failed': 'found the other side, but there is no direct connection to it. Are phone and PC on the same network?',
  'decrypt-failed': 'somebody in this room uses another password. Is the code typed correctly?'
}

const phones = links.map(link => {
  const phone = new Phone(link.room, store.settings[link.code], onRow)
  const say = text => log(`${phone.name}: ${text}`)
  const room = joinRoom({appId: APP_ID, password: link.password, rtcPolyfill: RTCPeerConnection,
    relayConfig: {warnOnRelayFailure: false}}, link.room)
  const hello = room.makeAction('hello')
  const clock = room.makeAction('clock', {kind: 'request'})
  // One code can have several pages open, e.g. the installed app and a forgotten
  // tab in Chrome. Only the visible one sends samples; `peer` is the one in use.
  const pages = new Set()
  let peer = null, heard = 0, turn = 0

  function use(peerId) {
    peer = peerId
    heard = 0
    phone.reconnect()
    say(`connected; ${describe(phone.settings)}`)
    matchClock(peerId, ++turn)
  }

  async function matchClock(target, own) {
    const current = () => peer === target && turn === own
    for (let i = 0; current(); i++) {
      const asked = Date.now()
      try {
        const phoneTime = await clock.request(null, {target, timeoutMs: 2000})
        if (current()) phone.addClock(asked, phoneTime, Date.now())
      } catch { /* the phone is busy or gone; try again */ }
      // Every 2 s; at once when samples are waiting for it.
      const pause = i < 10 ? 50 : 2000
      for (let ms = 0; ms < pause && (ms === 0 || phone.offset !== null); ms += 50) await new Promise(r => setTimeout(r, 50))
    }
  }

  room.onPeerJoin(({peerId}) => {
    hello.send({role: 'receiver'}, {target: peerId}).catch(e => say(String(e)))
  }, {replay: true})

  // A phone answers "hello" with a description of what it sends.
  room.makeAction('source').onMessage((source, {peerId}) => {
    if (source?.sensor !== 'RelativeOrientationSensor') return say(`sends ${source?.sensor}, which this receiver can't read`)
    if (source.format !== 2) return say('the page on the phone is out of date. Reload it.')
    pages.add(peerId)
    use(peerId)
  })
  room.makeAction('sample').onMessage((sample, {peerId}) => {
    if (!pages.has(peerId)) return
    if (peerId !== peer) {
      if (Date.now() - heard < 1000) return
      use(peerId)
    }
    heard = Date.now()
    phone.addSample(sample, heard)
  })
  room.onPeerLeave(({peerId}) => {
    pages.delete(peerId)
    if (peerId === peer) { peer = null; heard = 0; say('left') }
  })
  room.onError(e => say(REASONS[e.code] ?? `${e.code ?? 'error'} ${e.message ?? e}`))
  say('waiting for the phone')
  return {phone, room, code: link.code}
})

function summaryLine() {
  return phones.map(({phone}) => {
    const s = phone.summary(Date.now())
    return s && `${phone.name} ${s.angle.toFixed(2).padStart(7)} deg  noise ${s.noise.toFixed(2)}  `
      + `${s.rate} samples/s  delay ${s.delay.toFixed(0)} ms  gaps ${phone.gaps}`
      + (s.hint && `  ${s.hint}`)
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
