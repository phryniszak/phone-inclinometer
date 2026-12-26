import {joinRoom} from '../vendor/trystero.js'
import {rollPitch, upVector} from './angle.js'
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
const linkFail = text => { $('link-error').textContent = text }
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
  source.send(SOURCE, {target: peerId}).catch(e => linkFail(String(e)))
  linkFail('')
  showLink()
})
room.onPeerLeave(({peerId}) => { receivers.delete(peerId); linkFail(''); showLink() })
const reasons = {
  'peer-connect-failed': 'Found a receiver, or another page with this code, but no direct connection to it. Are phone and PC on the same Wi-Fi?',
  'decrypt-failed': 'A receiver tried to connect with a wrong code.'
}
// Not while a receiver is connected: then it is about an attempt that no longer
// matters, or about another receiver, which reports it on its own PC.
room.onError(e => { if (!receivers.size) linkFail(reasons[e.code] ?? `Connection: ${e.code ?? ''} ${e.message ?? e}`) })

$('renew').onclick = async () => {
  if (!confirm('Make a new code? Receivers using the present one lose the connection.')) return
  localStorage.code = newCode()
  await room.leave()
  location.reload()
}

// ---- install as an app ----
// Chrome sends this event only while the page can be installed and isn't yet.
// It is good for one question; if refused, Chrome sends another one later.
let installer = null
const offerInstall = event => { installer = event; $('install').hidden = !event }
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); offerInstall(event) })
window.addEventListener('appinstalled', () => offerInstall(null))
$('install').onclick = () => {
  installer.prompt().catch(e => fail(`Install: ${e.message}`))
  offerInstall(null)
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
  if (receivers.size) samples.send(sample, {target: [...receivers]}).catch(e => linkFail(String(e)))
}

// The display is for this screen only.
const show = (id, angle) => { $(id).textContent = angle.toFixed(1).replace(/^-(0\.0)$/, '$1').replace('-', '−') + '°' }
setInterval(() => {
  if (!recent.length) return
  const {roll, pitch} = rollPitch(recent.map(s => upVector(s.v)))
  show('roll', roll)
  show('pitch', pitch)
}, 100)
setInterval(() => { if (seq) $('info').textContent = `${count} samples/s`; count = 0 }, 1000)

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
