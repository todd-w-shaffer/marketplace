import type { Ended } from '../types'
import { baseName, outcomeDetail, planOf, sittingOf, splitCells, TOTALS } from './board'
import type { ArchivedClaim, Ending, RawStatus } from './board'

// RECENT: which finished sittings the pane lists, and what each row carries.
// The run store reads the progress files `recentCandidates` picks; `recentRows`
// turns what it read into the rows.

// How many finished sittings the pane lists under RECENT.
export const RECENT_LIMIT = 10

/** A progress file in the log directory: `<brief name>.progress`. */
export type ProgressFile = { name: string; mtimeMs: number }

// A sitting's progress file. `README.progress` and other strays are not, and
// neither is an early savor's `<brief name>.early.progress`, which belongs to
// no run.
const SITTING_PROGRESS = /^(.*s\d+-.+?)(?<!\.early)\.progress$/

/**
 * The progress files to read for RECENT, newest first: sittings only, no
 * early savor, none that is running. A run truncates its file when it starts,
 * so a running sitting's file holds no outcome yet. Twice the limit leaves room for files
 * that end on no `finished:` line.
 */
export function recentCandidates(files: readonly ProgressFile[], running: readonly string[]): ProgressFile[] {
  const live = new Set(running.map(baseName))
  return files
    .filter(f => {
      const m = SITTING_PROGRESS.exec(f.name)
      return m !== null && !live.has(m[1] ?? '')
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, RECENT_LIMIT * 2)
}

/**
 * The newest sittings live in production, one each, from their records'
 * `end`. A stop and a red deploy are left out: they belong to BLOCKED. A run
 * that did not go live but whose sitting is in `archived` was finished by
 * hand: it is listed as `rescued`, with the totals of the run that stopped.
 * Each of `hands`, `handRuns`' answer, is listed as `hand` at its archive
 * time, and every row sorts by time before the newest RECENT_LIMIT are kept.
 * The records outlive the dispatcher, whose finished list starts empty each
 * time one starts. The lane comes from that list while it still holds the
 * run, and the cycle count from the record's `named_cycles`.
 */
export function recentOf(
  endings: readonly Ending[],
  finished: RawStatus['finished'],
  archived: ReadonlySet<string> = new Set(),
  hands: readonly HandRun[] = [],
): Ended[] {
  const laneOf = new Map<string, string>()
  for (const f of [...finished].sort((a, b) => a.entry - b.entry)) laneOf.set(baseName(f.brief), f.lane)
  const out: Ended[] = []
  for (const e of [...endings].sort((a, b) => b.mtimeMs - a.mtimeMs)) {
    const { end } = e.record
    if (end === null) continue
    const sitting = sittingOf(e.base)
    if (!end.live && !archived.has(sitting.sitting)) continue
    const totals = TOTALS.exec(end.text)
    out.push({
      ...sitting,
      lane: laneOf.get(e.base) ?? '',
      detail: outcomeDetail(end.live ? end.text : `rescued${totals?.[0] ?? ''}`),
      minutes: totals === null ? null : Number(totals[2]),
      usd: totals === null ? null : Number(totals[1]),
      endedMs: e.mtimeMs,
      split: splitCells(e.record.phaseSplit),
      phaseMs: Object.fromEntries(e.record.phaseMs.map(p => [p.label, p.ms])),
      plan: 'unread',
      cycles: e.record.namedCycles,
    })
  }
  // A hand run has no progress file: no time, no phase split and no cycles.
  // Its cost is its build's, which recentRows sets from plan-costs.mjs.
  // Hands are many and only the newest can reach the cut, so only those are drawn.
  for (const h of [...hands].sort((a, b) => b.endedMs - a.endedMs).slice(0, RECENT_LIMIT)) {
    out.push({ ...h, lane: '', detail: 'hand', minutes: null, usd: null, split: null, phaseMs: {}, plan: 'unread', cycles: 0, hand: true })
  }
  return out.sort((a, b) => b.endedMs - a.endedMs).slice(0, RECENT_LIMIT)
}

/** A sitting finished with no launcher run: its sitting, slug and the time its archive landed. */
export type HandRun = { sitting: string; slug: string; endedMs: number }

// An `archived` time as scripts/record-sitting.sh writes it. A bare day, an
// offset or a fraction is no time the board places.
const ARCHIVED_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/

// A progress file in the launcher's first form, `kickoff-sitting-636-<slug>`,
// with no `s` before the number, which SITTING_PROGRESS does not match.
const OLD_PROGRESS = /^kickoff-sitting-(\d+)-.+?(?<!\.early)\.progress$/

/**
 * The archived claims with no progress file for their sitting among `names`,
 * the log directory's file names: sittings run by hand, never by the
 * launcher. A claim whose `archived` is not a time is left out, and so is one
 * archived before `sinceMs`: RECENT reads launcher runs only that far back, so
 * an older hand run would take the place of a newer launcher run.
 */
export function handRuns(claims: readonly ArchivedClaim[], names: readonly string[], sinceMs = -Infinity): HandRun[] {
  const launched = new Set<string>()
  for (const name of names) {
    const m = SITTING_PROGRESS.exec(name)
    if (m !== null) launched.add(sittingOf(m[1] ?? '').sitting)
    const old = OLD_PROGRESS.exec(name)
    if (old !== null) launched.add(`S${old[1] ?? ''}`)
  }
  return claims.flatMap(c => {
    // The pattern passes a month 13 or an hour 25, which Date.parse refuses.
    const endedMs = ARCHIVED_TIME.test(c.archived) ? Date.parse(c.archived) : NaN
    return Number.isFinite(endedMs) && endedMs >= sinceMs && !launched.has(c.sitting) ? [{ sitting: c.sitting, slug: c.slug, endedMs }] : []
  })
}

/** What RECENT is drawn from: what one poll read. */
export type RecentInput = {
  /** The progress directory as the run store listed it; empty when the listing failed. */
  listing: readonly ProgressFile[]
  /** status.json's running briefs. */
  running: readonly string[]
  /** The runs that are not running, each with its record. */
  endings: readonly Ending[]
  /** status.json's finished list, which names each run's lane while it still holds the run. */
  finished: RawStatus['finished']
  /** The archived claims in `sittings.json`. */
  claims: readonly ArchivedClaim[]
  /** Each sitting's plan cost, the `plan` part scripts/plan-costs.mjs prints, or null when it could not be read. */
  plans: Readonly<Record<string, number>> | null
  /** Each sitting's build cost, the `build` part scripts/plan-costs.mjs prints, or null when it could not be read. */
  builds: Readonly<Record<string, number>> | null
}

/**
 * RECENT's rows, newest first, at most RECENT_LIMIT: the sittings live in
 * production, those rescued by hand after a stop, and the hand runs, each
 * with its plan cost, and a hand run with its build's cost.
 *
 * The window is the progress files `recentCandidates` picks from `listing`.
 * Once it is full, older files go unread, so a hand run archived before the
 * window's oldest file is left out: it would take the place of a newer
 * launcher run. With no candidate there is no window, and no hand run.
 */
export function recentRows(input: RecentInput): Ended[] {
  const candidates = recentCandidates(input.listing, input.running)
  const sinceMs = candidates.length < RECENT_LIMIT * 2 ? -Infinity : Math.min(...candidates.map(f => f.mtimeMs))
  const hands = candidates.length === 0 ? [] : handRuns(input.claims, input.listing.map(f => f.name), sinceMs)
  const archived = new Set(input.claims.map(c => c.sitting))
  return recentOf(input.endings, input.finished, archived, hands).map(d => ({
    ...d,
    plan: planOf(input.plans, d.sitting),
    usd: d.hand === true ? (input.builds?.[d.sitting] ?? null) : d.usd,
  }))
}
