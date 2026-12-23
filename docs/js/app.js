import {joinRoom} from '../vendor/trystero.js'
import {rawAngle} from './angle.js'
import {APP_ID, newCode, parseCode} from './code.js'

const $ = id => document.getElementById(id)
const fail = text => { $('error').textContent = text }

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
// Receivers say hello, so that other phones or tabs in the room get no samples.
room.makeAction('hello').onMessage((data, {peerId}) => {
  if (data?.role !== 'receiver') return
  receivers.add(peerId)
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
setInterval(() => { if (seq) $('info').textContent = `${count} samples/s`; count = 0 }, 1000)

function onReading(sensor) {
  const q = [...sensor.quaternion]
  $('angle').textContent = rawAngle(q).toFixed(1) + '°'
  count++
  const t = performance.timeOrigin + sensor.timestamp
  const message = {n: seq++, t, q}
  if (receivers.size) samples.send(message, {target: [...receivers]}).catch(e => fail(String(e)))
}

$('start').onclick = async () => {
  fail('')
  if (!('RelativeOrientationSensor' in window)) return fail('This browser has no RelativeOrientationSensor. Use Chrome on Android.')
  const sensor = new RelativeOrientationSensor({frequency: 60})
  sensor.onreading = () => onReading(sensor)
  sensor.onerror = e => fail(`Sensor: ${e.error.name} ${e.error.message}`)
  sensor.start()
  $('start').hidden = true
  try { await navigator.wakeLock?.request('screen') } catch { /* screen may switch off */ }
}
