import {joinRoom} from '../vendor/trystero.js'
import {inPlane, jointAngle, offsetFor, rawAngle, wrap} from './angle.js'
import {APP_ID, newCode, parseCode} from './code.js'

const $ = id => document.getElementById(id)
const fail = text => { $('error').textContent = text }

const now = () => performance.timeOrigin + performance.now()

// ---- settings, kept on this phone ----
const settings = {name: '', mounting: 'side', sign: 1, offset: 0}
try { Object.assign(settings, JSON.parse(localStorage.settings ?? '{}')) } catch { /* start with the defaults */ }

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
const settingsAction = room.makeAction('settings')
const sendSettings = target => settingsAction.send(settings, {target}).catch(e => fail(String(e)))
// The receivers ask for this phone's time, to turn sample times into PC time.
room.makeAction('clock', {kind: 'request'}).onRequest(now)
// Receivers say hello, so that other phones or tabs in the room get no samples.
room.makeAction('hello').onMessage((data, {peerId}) => {
  if (data?.role !== 'receiver') return
  receivers.add(peerId)
  sendSettings(peerId)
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
let recent = []   // samples of the last 0.5 s, for the display and "Set"

function onReading(sensor) {
  const q = [...sensor.quaternion]
  const t = performance.timeOrigin + sensor.timestamp
  const r = rawAngle(q, settings.mounting)
  const a = jointAngle(r, settings)
  recent.push({t, q, r})
  while (recent[0].t < t - 500) recent.shift()
  count++
  const sample = {n: seq++, t, q, r, a}
  if (receivers.size) samples.send(sample, {target: [...receivers]}).catch(e => fail(String(e)))
}

/** Mean raw angle; as differences from one sample, so that 179 and -179 give 180. */
function meanRaw() {
  const ref = recent[0].r
  return wrap(ref + recent.reduce((sum, s) => sum + wrap(s.r - ref), 0) / recent.length)
}

setInterval(() => {
  if (!recent.length) return
  $('angle').textContent = jointAngle(meanRaw(), settings).toFixed(1) + '°'
  $('warning').textContent = inPlane(recent.at(-1).q, settings.mounting) > 0.5 ? ''
    : settings.mounting === 'side' ? 'The phone lies too flat for Side mounting.'
      : 'The phone is tilted too far sideways for Face mounting.'
}, 100)
setInterval(() => { if (seq) $('info').textContent = `${count} samples/s`; count = 0 }, 1000)

const keepScreenOn = () => navigator.wakeLock?.request('screen').catch(() => {})

$('start').onclick = () => {
  fail('')
  if (!('RelativeOrientationSensor' in window)) return fail('This browser has no RelativeOrientationSensor. Use Chrome on Android.')
  const sensor = new RelativeOrientationSensor({frequency: 60})
  sensor.onreading = () => onReading(sensor)
  sensor.onerror = e => {
    fail(`Sensor: ${e.error.name} ${e.error.message}`)
    $('start').hidden = false
  }
  sensor.start()
  $('start').hidden = true
  keepScreenOn()
}
// Chrome stops the sensor and drops the wake lock while the page is hidden.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && $('start').hidden) keepScreenOn()
})

// ---- settings form ----
function change(values) {
  Object.assign(settings, values)
  localStorage.settings = JSON.stringify(settings)
  if (receivers.size) sendSettings([...receivers])
}
$('name').value = settings.name
$('mounting').value = settings.mounting
$('sign').value = settings.sign
$('name').onchange = () => change({name: $('name').value.trim()})
$('mounting').onchange = () => { recent = []; change({mounting: $('mounting').value}) }
$('sign').onchange = () => change({sign: Number($('sign').value)})
$('reset').onclick = () => change({offset: 0})
$('set').onclick = () => {
  const known = $('known').valueAsNumber
  if (!recent.length) return fail('Press Start first.')
  if (!Number.isFinite(known)) return fail('Type the angle the joint has now.')
  fail('')
  change({offset: offsetFor(meanRaw(), known, settings.sign)})
}
