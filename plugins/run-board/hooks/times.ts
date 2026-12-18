// Times and durations: the launcher's stamps and totals read, and spans written
// as the cards write them. It imports nothing, so any module can read it.

export const HOUR_MS = 3600000
export const MINUTE_MS = 60000
const DAY_MS = 86400000

/** A time string in milliseconds, or null when it is no string or `Date.parse` cannot read it. */
export const parseMs = (v: unknown): number | null => {
  const ms = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(ms) ? ms : null
}

// The stamp the launcher writes above each progress write: `at: 2026-11-21T09:39:39Z`.
const STAMP = /^at: (.*)$/

/**
 * Each line's time: the time on the nearest `at:` line above it, an `at:`
 * line's own for itself. An `at:` line whose time does not parse, an empty
 * one included, is no stamp, so it and the lines under it keep the stamp
 * above it.
 */
export function lineTimes(progress: string): (number | null)[] {
  let at: number | null = null
  return progress.split('\n').map(line => {
    const m = STAMP.exec(line)
    if (m) at = parseMs((m[1] ?? '').trim()) ?? at
    return at
  })
}

/** The stamp of a progress file's last `finished:` line, or null when it has none or no stamp. */
export function finishedAt(progress: string): number | null {
  const lines = progress.split('\n')
  const times = lineTimes(progress)
  for (let i = lines.length - 1; i >= 0; i--) if ((lines[i] ?? '').startsWith('finished: ')) return times[i] ?? null
  return null
}

// The totals `scripts/autopilot.sh` ends an outcome with:
// ` ($27.53, 158 min)`, or ` ($27.53, 158 min, peak 385k context)`, then an
// optional effort clause: `, effort medium`, `, effort medium-high, agents
// low-xhigh`, or `, effort unknown` when no transcript named a level.
export const TOTALS =
  /\s*\(\$([0-9]+(?:\.[0-9]+)?), ([0-9]+) min(?:, peak ([0-9]+k) context)?(?:, effort ([a-z]+(?:-[a-z]+)?)(?:, agents ([a-z]+(?:-[a-z]+)?))?)?\)$/

/** A whole number in at least two digits: 4 reads as `04`. */
export const twoDigits = (n: number): string => String(n).padStart(2, '0')

/** Minutes as hours and minutes: 158 reads as `2h38m`, 24 as `24m`. */
export const hoursMinutes = (minutes: number): string =>
  minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${twoDigits(minutes % 60)}m`

/** The time between two instants: `2h38m`, or `24m` under an hour. */
export const elapsed = (fromMs: number, toMs: number): string =>
  hoursMinutes(Math.max(0, Math.floor((toMs - fromMs) / 60000)))

/** Whole seconds as a clock: 12 reads as `0:12`, 4412 as `1:13:32`. */
export function clockFace(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  return h === 0 ? `${m}:${twoDigits(s)}` : `${h}:${twoDigits(m)}:${twoDigits(s)}`
}

/** An instant's local day, counted from the epoch's, `offset` minutes from UTC. */
export const dayOf = (ms: number, offset: number): number => Math.floor((ms + offset * MINUTE_MS) / DAY_MS)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** An instant's local day as a card names it, `Dec 17`, `offset` minutes from UTC. */
export function monthDay(ms: number, offset: number): string {
  const local = new Date(ms + offset * MINUTE_MS)
  return `${MONTHS[local.getUTCMonth()] ?? ''} ${local.getUTCDate()}`
}

/** A local instant's hour on a 12-hour face, 1 to 12, and whether it is past noon. */
export function hour12(localMs: number): { hour: number; isPm: boolean } {
  const h = new Date(localMs).getUTCHours()
  return { hour: h % 12 === 0 ? 12 : h % 12, isPm: h >= 12 }
}

/** The offset `date +%z` prints, in minutes; null when it does not parse. */
export function offsetMinutes(utcOffset: string): number | null {
  const m = /^([+-])(\d{2})(\d{2})$/.exec(utcOffset.trim())
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : null
}
