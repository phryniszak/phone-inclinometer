import {joinRoom} from '../vendor/trystero.js'
import {inPlane, meanAngle, rawAngle} from './angle.js'
import {APP_ID, newCode, parseCode} from './code.js'

const $ = id => document.getElementById(id)
const fail = text => { $('error').textContent = text }

const now = () => performance.timeOrigin + performance.now()

// What is sent: the sensor's own values, not interpreted. Receivers get this
// description first, and each decides for itself what the values mean.
const SOURCE = {format: 2, sensor: 'RelativeOrientationSensor', values: ['qx', 'qy', 'qz', 'qw'], frequency: 60}

// ---- connection: this phone's code names the room, any number of receivers join it ----
let link = parseCode(localStorage.code)
if (!link) link = parseCode(localStorage.code = newCode())
$('code').textContent = link.code

const receivers = new Set()
const showLink = () => {
  $('link').textContent = receivers.size === 0 ? 'no receiver connected'
    : receivers.size === 1 ? '1 receiver connected' : `${receivers.size} receivers connected`
}
showLink()

const room = joinRoom({appId: APP_ID, password: link.password, identity: 'none'}, link.room)
const samples = room.makeAction('sample')
const source = room.makeAction('source')
// The receivers ask for this phone's time, to turn sample times into PC time.
room.makeAction('clock', {kind: 'request'}).onRequest(now)
// Receivers say hello, so that other phones or tabs in the room get no samples.
room.makeAction('hello').onMessage((data, {peerId}) => {
  if (data?.role !== 'receiver') return
  receivers.add(peerId)
  source.send(SOURCE, {target: peerId}).catch(e => fail(String(e)))
  fail('')
  showLink()
})
room.onPeerLeave(({peerId}) => { receivers.delete(peerId); showLink() })
const reasons = {
  'peer-connect-failed': 'A receiver was found, but there is no direct connection to it. Are phone and PC on the same Wi-Fi?',
  'decrypt-failed': 'A receiver tried to connect with a wrong code.'
}
room.onError(e => fail(reasons[e.code] ?? `Connection: ${e.code ?? ''} ${e.message ?? e}`))

$('renew').onclick = async () => {
  if (!confirm('Make a new code? Receivers using the present one lose the connection.')) return
  localStorage.code = newCode()
  await room.leave()
  location.reload()
}

// ---- sensor ----
let seq = 0, count = 0
let recent = []   // samples of the last 0.5 s, for the display

function onReading(sensor) {
  const v = [...sensor.quaternion]
  const t = performance.timeOrigin + sensor.timestamp
  recent.push({t, v})
  while (recent[0].t < t - 500) recent.shift()
  count++
  // Two times: the sensor's stamp and this page's clock. On Android they are
  // different clocks, only the sensor's runs on while the phone sleeps.
  const sample = {n: seq++, t, s: now(), v}
  if (receivers.size) samples.send(sample, {target: [...receivers]}).catch(e => fail(String(e)))
}

// The display is for this screen only: clock-hand angle of an upright phone,
// tilt of one that lies flat.
let mounting = 'side'
setInterval(() => {
  if (!recent.length) return
  mounting = inPlane(recent.at(-1).v, 'side') > 0.5 ? 'side' : 'face'
  $('angle').textContent = meanAngle(recent.map(s => rawAngle(s.v, mounting))).toFixed(1) + '°'
}, 100)
setInterval(() => { if (seq) $('info').textContent = `${mounting === 'side' ? 'upright' : 'lying flat'}, ${count} samples/s`; count = 0 }, 1000)

// Chrome may refuse, e.g. in battery saver mode, or while the page is hidden.
async function keepScreenOn() {
  try {
    await navigator.wakeLock.request('screen')
    $('screen').textContent = ''
  } catch {
    if (!document.hidden) $('screen').textContent = 'Chrome does not keep the screen on (battery saver?). The samples stop when it goes off.'
  }
}

let running = false
function start() {
  if (!('RelativeOrientationSensor' in window)) return fail('This browser has no RelativeOrientationSensor. Use Chrome on Android.')
  fail('')
  const sensor = new RelativeOrientationSensor({frequency: SOURCE.frequency})
  sensor.onreading = () => onReading(sensor)
  sensor.onerror = e => {
    fail(`Sensor: ${e.error.name} ${e.error.message}`)
    running = false
    $('start').hidden = false
  }
  sensor.start()
  running = true
  $('start').hidden = true
  keepScreenOn()
}
// Starts by itself; the button is only for another try after an error.
$('start').onclick = start
start()

// Chrome stops the sensor and drops the wake lock while the page is hidden.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && running) keepScreenOn()
})
