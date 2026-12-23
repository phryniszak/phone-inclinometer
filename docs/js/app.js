import {joinRoom} from '../vendor/trystero.js'
import {rawAngle} from './angle.js'

const APP_ID = 'phryniszak/phone-inclinometer'
const $ = id => document.getElementById(id)
const fail = text => { $('error').textContent = text }

// ---- connection: the link's # part holds "<room>.<password>" ----
const [roomId, password] = location.hash.slice(1).split('.')
let samples = null
const receivers = new Set()

function showLink() {
  $('link').textContent = !roomId ? 'none (scan its QR code)'
    : receivers.size ? 'connected' : 'searching…'
}

if (roomId && password) {
  const room = joinRoom({appId: APP_ID, password, identity: 'none'}, roomId)
  samples = room.makeAction('sample')
  const hello = room.makeAction('hello')
  hello.onMessage((data, {peerId}) => {
    if (data?.role === 'receiver') { receivers.add(peerId); showLink() }
  })
  room.onPeerLeave(({peerId}) => { receivers.delete(peerId); showLink() })
  room.onError(e => fail(`Connection: ${e.code ?? ''} ${e.message ?? e}`))
}
showLink()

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
