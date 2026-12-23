// What the receiver makes of one phone's messages: PC time, gaps, and the joint
// angle. The phone sends plain sensor values; all interpretation is here.
// No network and no files here, so that the tests can drive it.
import {inPlane, jointAngle, meanAngle, offsetFor, rawAngle, wrap} from '../docs/js/angle.js'

const GAP_MS = 100      // longest time between two samples that isn't a gap
const PAUSE_MS = 1000   // after a longer silence the phone may have slept
const CLOCK_KEPT = 30   // clock readings considered, about a minute's worth

// Shown while the phone's position gives no meaningful angle for its mounting.
const HINTS = {
  side: 'Phone lies flat: choose Face in Settings',
  face: 'Phone stands on its side edge: choose Side in Settings'
}

export const DEFAULTS = {name: '', mounting: 'side', sign: 1, offset: 0}

/** Keep the valid parts of `changes`, whatever their origin. */
export function applySettings(settings, changes) {
  const next = {...settings}
  if (typeof changes?.name === 'string') next.name = changes.name.trim().slice(0, 40)
  if (['side', 'face'].includes(changes?.mounting)) next.mounting = changes.mounting
  if ([1, -1].includes(changes?.sign)) next.sign = changes.sign
  if (Number.isFinite(changes?.offset)) next.offset = wrap(changes.offset)
  return next
}

export class Phone {
  constructor(id, settings, onRow) {
    this.id = id
    this.settings = applySettings(DEFAULTS, settings)
    this.onRow = onRow
    this.gaps = 0
    this.rows = 0
    this.recent = []
    this.reconnect()
  }

  get name() { return this.settings.name || this.id }

  /** changes: any of name, mounting, sign, offset; or known: the angle right now. */
  change(changes) {
    const before = this.settings
    this.settings = applySettings(before, changes)
    if (this.settings.mounting !== before.mounting) this.recent = []
    if (Number.isFinite(changes?.known)) {
      const half = this.lastHalfSecond()
      if (!half.length) throw new Error('No samples from the phone at the moment.')
      this.settings.offset = offsetFor(meanAngle(half.map(s => s.raw)), changes.known, this.settings.sign)
    }
  }

  /** A new connection may be another page load: numbering and clock start afresh. */
  reconnect() {
    this.waiting = []
    this.lastArrived = undefined
    this.lastN = null
    this.forgetClocks()
  }

  /** Until the next clock exchange, samples wait. */
  forgetClocks() {
    this.clock = []
    this.offset = null
    this.stampLag = Infinity
  }

  /**
   * One clock exchange, all in ms: PC time when asked, phone time in the answer,
   * PC time when it arrived. The quickest recent exchange is the most exact one;
   * its error is at most half its duration.
   */
  addClock(asked, phoneTime, answered) {
    this.clock.push({took: answered - asked, offset: phoneTime - (asked + answered) / 2})
    if (this.clock.length > CLOCK_KEPT) this.clock.shift()
    // A slow first exchange may have been held up by a sleeping phone.
    if (this.offset === null && answered - asked > 200 && this.clock.length < 5) return
    this.offset = this.clock.reduce((a, b) => (b.took <= a.took ? b : a)).offset
    for (const [sample, arrived] of this.waiting.splice(0)) this.addSample(sample, arrived)
  }

  /**
   * sample: {n, t, s, v} as the phone sends it: number, the sensor's time stamp,
   * the page's clock on reading it, sensor values. arrived: PC time in ms.
   */
  addSample(sample, arrived) {
    if (arrived - this.lastArrived > PAUSE_MS) this.forgetClocks()
    this.lastArrived = Math.max(arrived, this.lastArrived ?? 0)
    this.stampLag = Math.min(this.stampLag, sample.s - sample.t)
    if (this.offset === null) { this.waiting.push([sample, arrived]); return }
    // The sensor's stamp comes from the page's own clock if the page reads it a
    // moment later. Otherwise it is off by the time the phone has slept, and the
    // quickest reading so far tells by how much.
    const sameClock = this.stampLag >= 0 && this.stampLag < 100
    const ms = sample.t + (sameClock ? 0 : this.stampLag) - this.offset
    const gap = this.lastMs !== undefined
      && (ms - this.lastMs > GAP_MS || (this.lastN !== null && sample.n !== this.lastN + 1))
    if (gap) this.gaps++
    this.lastMs = ms
    this.lastN = sample.n
    this.rows++
    const raw = rawAngle(sample.v, this.settings.mounting)
    const row = {time: ms / 1000, name: this.name, angle: jointAngle(raw, this.settings), raw, q: sample.v, gap}
    this.recent.push({ms, raw, q: sample.v, arrived})
    while (this.recent[0].ms < ms - 1000) this.recent.shift()
    this.onRow(row, this)
  }

  lastHalfSecond() {
    return this.recent.filter(s => s.ms > this.lastMs - 500)
  }

  /** Mean and noise over the last 0.5 s, rate and delay over the last 1 s. */
  summary(now) {
    const second = this.recent.filter(s => s.arrived > now - 1000)
    if (!second.length) return null
    const half = this.lastHalfSecond(), mean = meanAngle(half.map(s => s.raw))
    return {
      angle: jointAngle(mean, this.settings),
      noise: Math.sqrt(half.reduce((sum, s) => sum + wrap(s.raw - mean) ** 2, 0) / half.length),
      rate: second.length,
      delay: second.reduce((sum, s) => sum + s.arrived - s.ms, 0) / second.length,
      hint: inPlane(half.at(-1).q, this.settings.mounting) > 0.5 ? '' : HINTS[this.settings.mounting]
    }
  }
}

export const CSV_HEADER = 'time,name,angle,raw,qx,qy,qz,qw,gap\n'

export function csvRow({time, name, angle, raw, q, gap}) {
  const text = /[",\n\r]/.test(name) ? `"${name.replace(/"/g, '""')}"` : name
  return [time.toFixed(4), text, angle.toFixed(3), raw.toFixed(3), ...q.map(v => v.toFixed(6)), gap ? 1 : 0].join(',') + '\n'
}
