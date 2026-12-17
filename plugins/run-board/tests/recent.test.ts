import { expect, test } from 'claude-code/testing'

import { recordRead } from '../hooks/board'
import type { Ending } from '../hooks/board'
import type { ArchivedClaim } from '../hooks/brief-store'
import { RECENT_LIMIT, recentRows } from '../hooks/recent'
import type { ProgressFile, RecentInput } from '../hooks/recent'

// RECENT through its one interface: what a poll read in, the rows out.

const T = Date.parse('2026-12-13T00:00:00Z')
const MIN = 60_000

/** A record of version 1 that the board reads, with `end`. */
const record = (end: object | null): string =>
  JSON.stringify({
    version: 1,
    stage: 'shipped',
    phases: [],
    end,
    note: null,
    named_cycles: 0,
    phase_since: null,
    phase_ms: [],
    phase_split: null,
    launch_spans: [],
    launches: 1,
    mode: null,
    epic: null,
    after: null,
    split_from: null,
    cycles: null,
  })
const live = (usd: number, min: number) => ({ outcome: 'shipped', text: `shipped; production is live (run 1). ($${usd}, ${min} min)`, kind: null, live: true, deploy_run: null })
const stopped = (kind: string) => ({
  outcome: 'stopped',
  text: 'stopped: the brief is still in docs/briefs. Read the handoff. ($26.47, 70 min, peak 254k context)',
  kind,
  live: false,
  deploy_run: null,
})

const run = (n: number) => `kickoff-sitting-s${n}-run-${n}`

/** A run the store read: its progress file's mtime and its record's end. */
function ending(base: string, mtimeMs: number, end: object | null): Ending {
  const read = recordRead(record(end))
  if (read.kind !== 'record') throw new Error('the fixture is no record')
  return { base, text: '', mtimeMs, record: read.record }
}

const progress = (base: string, mtimeMs: number): ProgressFile => ({ name: `${base}.progress`, mtimeMs })
/** A time as scripts/record-sitting.sh writes `archived`. */
const at = (ms: number): string => new Date(ms).toISOString().replace('.000Z', 'Z')
const claim = (n: number, archived: string): ArchivedClaim => ({ sitting: `S${n}`, slug: `run-${n}`, archived })

/** A poll that read nothing, with no costs read. */
const input = (more: Partial<RecentInput> = {}): RecentInput => ({
  listing: [],
  running: [],
  endings: [],
  finished: [],
  claims: [],
  plans: null,
  builds: null,
  ...more,
})

const rowsOf = (rows: { sitting: string; detail: string }[]) => rows.map(d => `${d.sitting} ${d.detail.split(' · ')[0]}`)

/** `n` sittings that went live, a minute apart from `T`, each with its progress file. */
function liveRuns(n: number, from = 1): { listing: ProgressFile[]; endings: Ending[] } {
  const ns = Array.from({ length: n }, (_, i) => from + i)
  return {
    listing: ns.map(k => progress(run(k), T + k * MIN)),
    endings: ns.map(k => ending(run(k), T + k * MIN, live(10, 30))),
  }
}

test('RECENT lists the sittings live in production, newest first, with their lane and plan cost; a stop, a red deploy and a run with no end are left out', () => {
  const rows = recentRows(
    input({
      listing: [1, 2, 3, 4].map(k => progress(run(k), T + k * MIN)),
      endings: [
        ending(run(1), T + 1 * MIN, live(22.4, 60)),
        ending(run(2), T + 2 * MIN, stopped('decision')),
        ending(run(3), T + 3 * MIN, { ...stopped('deploy-red'), deploy_run: 7 }),
        ending(run(4), T + 4 * MIN, null),
        ending(run(5), T + 5 * MIN, live(8, 20)),
      ],
      finished: [{ entry: 1, brief: `docs/briefs/${run(5)}.md`, lane: 'epic', status: 0, outcome: '', kind: null }],
      plans: { S5: 6 },
    }),
  )
  expect(rows.map(d => [d.sitting, d.lane, d.minutes, d.usd, d.plan, d.endedMs])).toEqual([
    ['S5', 'epic', 20, 8, 6, T + 5 * MIN],
    ['S1', '', 60, 22.4, 'none', T + 1 * MIN],
  ])
})

test('a ledger that could not be read leaves every row its plan unread, and a hand run no cost', () => {
  const rows = recentRows(input({ listing: [progress(run(1), T)], endings: [ending(run(1), T, live(10, 30))], claims: [claim(9, '2026-12-13T12:00:00Z')] }))
  expect(rows.map(d => [d.sitting, d.plan, d.usd])).toEqual([
    ['S9', 'unread', null],
    ['S1', 'unread', 10],
  ])
})

test('a stopped run whose sitting is archived reads rescued at its stop, whatever its archived string; one with no archive is BLOCKED\'s', () => {
  const rows = recentRows(
    input({
      listing: [progress(run(1), T + MIN), progress(run(2), T + 2 * MIN)],
      endings: [ending(run(1), T + MIN, stopped('run-broke')), ending(run(2), T + 2 * MIN, stopped('decision'))],
      // A bare day, as S431's claim holds, is still an archive.
      claims: [claim(1, '2026-11-08')],
    }),
  )
  expect(rows.map(d => [d.sitting, d.detail, d.minutes, d.usd, d.endedMs, d.hand])).toEqual([['S1', 'rescued · 1h10m · $26.47 · peak 254k', 70, 26.47, T + MIN, undefined]])
})

test('a sitting archived with no progress file of its own is a hand run at its archive time, costing its build', () => {
  const rows = recentRows(
    input({
      listing: [
        progress(run(1), T),
        // An early savor's file is no launch, so S2 was finished by hand.
        { name: `${run(2)}.early.progress`, mtimeMs: T },
        // The launcher's first form, with no `s`, is a launch of S636, though RECENT never reads it.
        { name: 'kickoff-sitting-636-sign-in-offer.progress', mtimeMs: T },
        { name: 'status.json', mtimeMs: T },
      ],
      endings: [ending(run(1), T, live(10, 30))],
      claims: [claim(1, '2026-12-13T01:00:00Z'), claim(2, '2026-12-13T02:00:00Z'), claim(636, '2026-12-13T03:00:00Z'), claim(3, '2026-12-13T04:00:00Z')],
      plans: { S3: 4 },
      builds: { S3: 12 },
    }),
  )
  expect(rows.map(d => [d.sitting, d.detail, d.hand, d.endedMs, d.usd, d.plan, d.minutes, d.split, d.cycles, d.lane])).toEqual([
    ['S3', 'hand', true, Date.parse('2026-12-13T04:00:00Z'), 12, 4, null, null, 0, ''],
    ['S2', 'hand', true, Date.parse('2026-12-13T02:00:00Z'), null, 'none', null, null, 0, ''],
    ['S1', 'shipped · 30m · $10 · run 1', undefined, T, 10, 'none', 30, null, 0, ''],
  ])
})

test('an archived time that is not a full UTC second, or that Date.parse refuses, places no hand run', () => {
  const rows = recentRows(
    input({
      listing: [progress(run(1), T)],
      claims: [
        // S278's claim holds a bare day.
        claim(278, '2026-10-28'),
        claim(2, '2026-12-13T08:00:00+00:00'),
        claim(3, '2026-12-13T08:00:00.500Z'),
        claim(4, '2026-13-01T00:00:00Z'),
        claim(5, '2026-12-13T25:00:00Z'),
        claim(6, '2026-12-13T08:00:00Z'),
      ],
    }),
  )
  expect(rows.map(d => d.sitting)).toEqual(['S6'])
})

test('once the window is full, a hand run archived before its oldest progress file is left out', () => {
  // The launcher runs went unrecorded, so only the hand runs can draw.
  const { listing } = liveRuns(RECENT_LIMIT * 2)
  const oldest = T + MIN
  // S901 was archived as the window's oldest file was written; S900 a second before.
  const rows = recentRows(input({ listing, claims: [claim(900, at(oldest - 1000)), claim(901, at(oldest))] }))
  expect(rowsOf(rows)).toEqual(['S901 hand'])
})

test('while the window is not full, a hand run of any age is listed', () => {
  const { listing, endings } = liveRuns(RECENT_LIMIT * 2 - 1)
  const rows = recentRows(input({ listing, endings: endings.slice(0, 1), claims: [claim(900, '2020-01-01T00:00:00Z')] }))
  expect(rowsOf(rows)).toEqual(['S1 shipped', 'S900 hand'])
})

test("a running sitting's file is no candidate: it neither fills the window nor sets its floor", () => {
  const { listing } = liveRuns(RECENT_LIMIT * 2 - 1)
  const runningFile = progress(run(99), T + 99 * MIN)
  const rows = recentRows(input({ listing: [...listing, runningFile], running: [`docs/briefs/${run(99)}.md`], claims: [claim(900, '2020-01-01T00:00:00Z')] }))
  expect(rowsOf(rows)).toEqual(['S900 hand'])
})

test('with no candidate there is no window, and no hand run: an empty listing, or one of early savors and strays', () => {
  const claims = [claim(900, '2026-12-13T12:00:00Z')]
  expect(recentRows(input({ claims }))).toEqual([])
  const strays = [{ name: `${run(2)}.early.progress`, mtimeMs: T }, { name: 'README.progress', mtimeMs: T }, { name: `${run(3)}.log`, mtimeMs: T }]
  expect(recentRows(input({ listing: strays, claims }))).toEqual([])
})

test('runs and hand runs sort by time together, and the newest RECENT_LIMIT are kept', () => {
  const { listing, endings } = liveRuns(RECENT_LIMIT)
  // Between the second and third runs, by time.
  const between = at(T + 2 * MIN + 30_000)
  const newest = at(T + 60 * MIN)
  const rows = recentRows(input({ listing, endings, claims: [claim(900, between), claim(901, newest)] }))
  expect(rows.length).toBe(RECENT_LIMIT)
  expect(rows.map(d => d.sitting)).toEqual(['S901', 'S10', 'S9', 'S8', 'S7', 'S6', 'S5', 'S4', 'S3', 'S900'])
})
