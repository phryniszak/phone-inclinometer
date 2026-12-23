// What the receiver works out from one phone's messages: PC time, gaps, averages.
// No network and no files here, so that the tests can drive it.
import {jointAngle, wrap} from '../docs/js/angle.js'

const GAP_MS = 100      // longest time between two samples that isn't a gap
const CLOCK_KEPT = 30   // clock readings considered, about a minute's worth

export class Phone {
  constructor(name, onRow) {
    this.name = name
    this.onRow = onRow
    this.gaps = 0
    this.rows = 0
    this.recent = []
    this.reconnect()
  }

  /** A new connection may be another page load: numbering and clock start afresh. */
  reconnect() {
    this.clock = []
    this.offset = null
    this.waiting = []
    this.lastN = null
  }

  /**
   * One clock exchange, all in ms: PC time when asked, phone time in the answer,
   * PC time when it arrived. The quickest recent exchange is the most exact one;
   * its error is at most half its duration.
   */
  addClock(asked, phoneTime, answered) {
    this.clock.push({took: answered - asked, offset: phoneTime - (asked + answered) / 2})
    if (this.clock.length > CLOCK_KEPT) this.clock.shift()
    this.offset = this.clock.reduce((a, b) => (b.took <= a.took ? b : a)).offset
    for (const [sample, arrived] of this.waiting.splice(0)) this.addSample(sample, arrived)
  }

  /** sample: {n, t, q, r, a} as the phone sends it; arrived: PC time in ms. */
  addSample(sample, arrived) {
    if (this.offset === null) { this.waiting.push([sample, arrived]); return }
    const ms = sample.t - this.offset
    const gap = this.lastMs !== undefined
      && (ms - this.lastMs > GAP_MS || (this.lastN !== null && sample.n !== this.lastN + 1))
    if (gap) this.gaps++
    this.lastMs = ms
    this.lastN = sample.n
    this.rows++
    const row = {time: ms / 1000, name: this.name, angle: sample.a, raw: sample.r, q: sample.q, gap}
    this.recent.push({ms, angle: sample.a, arrived, delay: arrived - ms})
    while (this.recent[0].ms < ms - 1000) this.recent.shift()
    this.onRow(row)
  }

  /** Mean and noise over the last 0.5 s, rate and delay over the last 1 s. */
  summary(now) {
    const second = this.recent.filter(s => s.arrived > now - 1000)
    const half = second.filter(s => s.ms > second.at(-1).ms - 500)
    if (!half.length) return null
    // Averaged as differences from one sample, so that 179 and -179 give 180.
    const ref = half[0].angle
    const d = half.map(s => wrap(s.angle - ref))
    const mean = d.reduce((a, b) => a + b, 0) / d.length
    const noise = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length)
    const delay = second.reduce((a, s) => a + s.delay, 0) / second.length
    return {angle: jointAngle(ref, {offset: mean}), noise, rate: second.length, delay}
  }
}

export const CSV_HEADER = 'time,name,angle,raw,qx,qy,qz,qw,gap\n'

export function csvRow({time, name, angle, raw, q, gap}) {
  const text = /[",\n\r]/.test(name) ? `"${name.replace(/"/g, '""')}"` : name
  return [time.toFixed(4), text, angle.toFixed(3), raw.toFixed(3), ...q.map(v => v.toFixed(6)), gap ? 1 : 0].join(',') + '\n'
}
