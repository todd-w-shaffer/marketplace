import { expect, mock, test } from 'claude-code/testing'

import {
  clipLabel,
  healthLines,
  healthOf,
  countUp,
  epicCellsShown,
  epicColumns,
  ago,
  agoShort,
  shippedCount,
  dotDigits,
  handoffQuestion,
  handoffStops,
  buildBoard,
  buildLoop,
  finishedToast,
  laneTag,
  lanesOf,
  ledgerSpends,
  inFlight,
  localClock,
  loopCostOf,
  loopStageOf,
  newestRunDir,
  FOLD_KEY,
  outcomeDetail,
  phaseGlyphs,
  phaseLine,
  phaseName,
  splitCells,
  recordRead,
  parseStatus,
  segmentWidth,
  runStartedMs,
  stripOf,
  statusLine,
  tileFace,
  KIND_TAG,
  deployStageOf,
  deployStateOf,
  DEPLOY_LIVE,
  foldSummary,
  isFolded,
  historyTag,
  daySums,
  shortDollars,
  sparkGlyphs,
} from '../hooks/board'
import { buildLoopOf } from '../hooks/build-loop'
import { checksOf } from '../hooks/checks'
import {
  archivedClaims,
  briefFacts,
  briefFiles,
  briefsRead,
  cycleBlobMap,
  lsTreeBlobs,
  onDeckOf,
  planBlobs,
  planHeadings,
  recordedEpics,
  sittingsClaims,
  splitCounts,
  UNREAD_HEADER,
} from '../hooks/brief-store'
import { afterSittings, holdsEntry, sittingsOf } from '../hooks/queue-model'
import { recentCandidates, recentOf, recentRows } from '../hooks/recent'
import { briefKey } from '../hooks/run-name'
import { eventsOf, logOf, longResults, ran, skillLine, stamped as stampedLine, useLine } from './log-lines'
import { laneRows, TIMELINE_AHEAD_MS, TIMELINE_BACK_MS } from '../hooks/timeline'
import { lineTimes } from '../hooks/times'
import type { Board, Deck, Ended, Run, SittingState, Waiting } from '../types'
import type { Ending, RawStatus, RecordRead } from '../hooks/board'
import type { BriefFacts, BriefHeader } from '../hooks/brief-store'

const STATUS = JSON.stringify({
  written: '2026-10-31T16:49:25Z',
  dispatcher: 5147,
  running: [
    { entry: 5, brief: 'docs/briefs/kickoff-sitting-s299-one-full-check.md', lane: 'epic', pid: 79762, started: '2026-10-31T15:43:24Z', progress: 'x', session_cost: 7.65 },
    { entry: 6, brief: 'docs/briefs/kickoff-sitting-s300-loop-run-record.md', lane: 'fix', pid: 21491, started: '2026-10-31T15:11:36Z', progress: 'x', session_cost: 8 },
  ],
  queued: [{ entry: 7, brief: 'docs/briefs/kickoff-sitting-s301-time-limit-record.md', lane: 'epic', reason: 'S299' }],
  finished: [
    { entry: 2, brief: 'docs/briefs/kickoff-sitting-s298-tool-paths-by-default.md', status: 1, outcome: 'autopilot: main has commits origin/main does not. Push or drop them first.' },
    { entry: 4, brief: 'docs/briefs/kickoff-sitting-s298-tool-paths-by-default.md', lane: 'fix', status: 0, outcome: 'autopilot: kickoff-sitting-s298-tool-paths-by-default shipped; production is live (run 41212658012). ($27.53, 158 min)' },
  ],
})

const S300_BRIEF = 'docs/briefs/kickoff-sitting-s300-loop-run-record.md'
// S300's record: pushing the ship, $10.07 in.
const S300_READ = () => runRead({ stage: 'pushing', phases: phasesAt(1, 3), note: { text: 'The archive commit is pushing.', cost: 10.07 } })

const S300 = [
  'skill: commit-skill:commit S300 cycle 1: ...',
  'commit: feat(x): y',
  'skill: code-review xhigh /usr/bin/git diff a b -- c',
  'woke for a background task: success, 6 turns, $10.07 so far: The archive commit is pushing.',
  'bash: set -o pipefail; npm run push:checked -- origin HEAD:main 2>&1 | tail',
].join('\n')

const NOW = Date.parse('2026-10-31T16:49:25Z')

// ---------- the run record ----------

// A record as scripts/run-status.mjs writes it: pasted from
// ~/Library/Logs/shootsfilm-autopilot/kickoff-sitting-s727-gallery-edit-batch.run.json.
const RECORD_BASE = {
  version: 1,
  stage: 'finished',
  phases: [
    { label: 'savor', short: 'savor', state: 'done' },
    { label: 'cycle 1', short: 'c1', state: 'done' },
    { label: 'cycle 2', short: 'c2', state: 'done' },
    { label: 'simplify', short: 'simpl', state: 'done' },
    { label: 'review xhigh', short: 'xhigh', state: 'done' },
    { label: 'shipping', short: 'ship', state: 'done' },
    { label: 'archiving', short: 'arch', state: 'done' },
  ],
  end: {
    outcome: 'shipped',
    text: 'shipped; production is live (run 45194059532). ($23.27, 73 min, peak 226k context, effort medium, agents low-xhigh)',
    kind: null,
    live: true,
    deploy_run: null,
  },
  note: { text: 'S727 has shipped and is archived. The new `POST /api/gallery/:galleryId/edits` door is on `main` at 2d2f29a38..52c68e7bf', cost: 9 },
  named_cycles: 2,
  phase_since: null,
  phase_ms: [
    { label: 'cycle 1', ms: 478000 },
    { label: 'savor', ms: 480000 },
    { label: 'cycle 2', ms: 1070000 },
    { label: 'simplify', ms: 595000 },
    { label: 'review xhigh', ms: 1370000 },
    { label: 'shipping', ms: 243000 },
    { label: 'archiving', ms: 200000 },
  ],
  phase_split: { savor: 480000, cycles: 3473000, ship: 443000 },
  launch_spans: [{ slot: 2, start: '2026-11-23T13:15:56Z', end: '2026-11-23T14:25:34Z', live: true }],
  stops: [],
  handoff: null,
  brief: 'docs/briefs/kickoff-sitting-s727-gallery-edit-batch.md',
  mode: 'autopilot',
  epic: 'gallery-panels/E11',
  after: ['S725', 'S752'],
  split_from: [],
  cycles: 2,
  landed: true,
  launches: 1,
  progress: '/Users/toddwshaffer/Library/Logs/shootsfilm-autopilot/kickoff-sitting-s727-gallery-edit-batch.progress',
  log: '/Users/toddwshaffer/Library/Logs/shootsfilm-autopilot/kickoff-sitting-s727-gallery-edit-batch.log',
}

// The record `--print` answers, as
// `node scripts/run-status.mjs --print ~/Library/Logs/shootsfilm-autopilot/kickoff-sitting-s727-gallery-edit-batch.progress docs/archive/s727-gallery-edit-batch/kickoff-sitting-s727-gallery-edit-batch.md`
// printed it: the written record with the brief path it was given.
const PRINT_BASE = { ...RECORD_BASE, brief: 'docs/archive/s727-gallery-edit-batch/kickoff-sitting-s727-gallery-edit-batch.md' }

// A running chain at the xhigh review.
const XHIGH_PHASES = [
  { label: 'cycle 1', short: 'c1', state: 'done' },
  { label: 'cycle 2', short: 'c2', state: 'done' },
  { label: 'simplify', short: 'simpl', state: 'done' },
  { label: 'review xhigh', short: 'xhigh', state: 'live' },
  { label: 'shipping', short: 'ship', state: 'todo' },
  { label: 'archiving', short: 'arch', state: 'todo' },
]
/** A running run's record, from the base: at the xhigh review for nine minutes, $3 in. */
const runningRecord = (more: object = {}) => ({
  ...RECORD_BASE,
  stage: 'review xhigh',
  phases: XHIGH_PHASES,
  end: null,
  phase_since: new Date(NOW - 9 * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
  note: { text: 'reviewing', cost: 3 },
  launch_spans: [{ slot: 1, start: new Date(NOW - 30 * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z'), end: null, live: true }],
  ...more,
})

/**
 * The fixed chain over `cycles` cycles, each phase before index `live` done,
 * that one live and the rest to come: the phases a record lists.
 */
function phasesAt(cycles: number, live: number) {
  const names: [string, string][] = [
    ...Array.from({ length: cycles }, (_, i): [string, string] => [`cycle ${i + 1}`, `c${i + 1}`]),
    ['simplify', 'simpl'],
    ['review xhigh', 'xhigh'],
    ['shipping', 'ship'],
    ['archiving', 'arch'],
  ]
  return names.map(([label, short], i) => ({ label, short, state: i < live ? 'done' : i === live ? 'live' : 'todo' }))
}

/** A running record read through the board's reader, from `runningRecord(more)`. */
function runRead(more: object = {}): RecordRead {
  const read = recordRead(JSON.stringify(runningRecord(more)))
  if (read.kind !== 'record') throw new Error('the fixture is no record')
  return read
}


/** A record's end: shipped with production live when `kind` is null, else a stop of that kind. */
const endOf = (text: string, kind: string | null = null, more: object = {}) => ({
  outcome: /^[a-z-]+/.exec(text)?.[0] ?? 'unknown',
  text,
  kind,
  live: kind === null,
  deploy_run: null,
  ...more,
})

/**
 * A run that is not running, as the poll reads it: its run name, the record
 * the base gives with `end` and `more`, read through the board's reader, its
 * progress text and mtime. The record holds no spans or timings unless `more`
 * names them, and a null `end` is a run that has not ended.
 */
function ending(base: string, mtimeMs: number, end: object | null, more: object = {}, text = ''): Ending {
  const read = recordRead(recordJson(end, more))
  if (read.kind !== 'record') throw new Error('the fixture is no record')
  return { base, text, mtimeMs, record: read.record }
}

/** A record file's text: the base with `end` and `more`, and no spans or timings unless `more` names them. */
const recordJson = (end: object | null, more: object = {}): string =>
  JSON.stringify({ ...RECORD_BASE, phase_ms: [], phase_split: null, launch_spans: [], named_cycles: 0, launches: 0, ...more, end })

// What `--print` prints for each fixture brief's text, by the text: the facts
// the fixture states for it. A text with none prints as a brief with no mode yet.
type PrintedFacts = { mode: string | null; epic: string | null; after: string[]; split_from: string[]; cycles: number }
const FACTS = new Map<string, PrintedFacts>()
const NO_FACTS: PrintedFacts = { mode: 'none', epic: null, after: [], split_from: [], cycles: 0 }

/** Registers `text` as a brief whose printed record states `facts`, and answers the text. */
function briefWith(text: string, facts: Partial<PrintedFacts>): string {
  FACTS.set(text, { ...NO_FACTS, ...facts })
  return text
}

/** What `--print` prints for a brief made of `texts`, piped in: the first text's facts, from the base. */
const printedFor = (texts: readonly string[]): string => JSON.stringify({ ...PRINT_BASE, end: null, ...(FACTS.get(texts[0] ?? '') ?? NO_FACTS) })

/** The facts the board reads from that print. */
function factsFor(texts: readonly string[]): BriefFacts {
  const read = recordRead(printedFor(texts))
  const facts = read.kind === 'record' ? briefFacts(read.record) : null
  if (facts === null) throw new Error('the fixture prints no facts')
  return facts
}

/** A header as the board draws one. */
const hdr = (mode: BriefHeader['mode'], epic = '', after = '', splitFrom: string[] = []): BriefHeader => ({ epic, after, mode, splitFrom })

/**
 * The answer a stub gives the board's piped `--print` of a brief's blobs:
 * the print of their texts, or a failed read, exit 128, when `blob` answers
 * null for any of them, as `git cat-file` under `pipefail` does.
 */
function printAnswer(argv: readonly string[], blob: (sha: string) => string | null): { exitCode: number; stdout: string } | undefined {
  if (argv[0] !== 'sh' || !(argv[2] ?? '').includes('--print /dev/null /dev/stdin')) return undefined
  const texts = argv.slice(5).map(blob)
  if (texts.length === 0 || texts.some(t => t === null)) return { exitCode: 128, stdout: '' }
  return { exitCode: 0, stdout: printedFor(texts as string[]) }
}

/** A stamp `minutes` from NOW, as a record writes it. */
const stampAt = (minutes: number): string => new Date(NOW + minutes * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z')

/** A launch span as a record states it, its times in minutes from NOW; a null end leaves it open. */
const spanAt = (slot: number | null, from: number, to: number | null, live = true) => ({
  slot,
  start: stampAt(from),
  end: to === null ? null : stampAt(to),
  live,
})

test('a board reads runs, queue, outcomes and liveness', async () => {
  const raw = parseStatus(STATUS)
  expect(raw === null).toBe(false)
  if (raw === null) return
  const b = buildBoard(raw, new Set([5147, 21491]), NOW, { records: { [S300_BRIEF]: S300_READ() } })
  expect(b.isDispatcherLive).toBe(true)
  expect(b.running.map(r => `${r.sitting}:${r.stage}:${r.isAlive}`)).toEqual([
    'S299:starting:false',
    'S300:pushing:true',
  ])
  expect(b.running[1]?.cost).toBe(10.07)
  // An entry the dispatcher wrote without a lane carries no tag.
  expect(b.finished.map(d => `${d.entry}:${laneTag(d)}`)).toEqual(['4: (fix)', '2:'])
  const first = b.finished[0]
  if (first === undefined) throw new Error('no finished entry')
  expect(finishedToast(first)).toBe(
    '✓ S298 tool-paths-by-default (fix) · shipped · 2h38m · $27.53 · run 41212658012',
  )
  expect(statusLine(b)).toBe('✗ S299 launcher gone │ ● S300 ⣿⣿⣿⣤⣀⡇ ship 1h37m │ ○ 1 │ $17.72')
})

test('nothing running or queued clears the status line', async () => {
  const b = buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW)
  expect(statusLine(b)).toBe(undefined)
})

test('a file that is not the status shape reads as none', async () => {
  expect(parseStatus('not json')).toBe(null)
  expect(parseStatus('[]')).toBe(null)
})

test('a free slot has no card and no idle part on the hint line', async () => {
  const raw = parseStatus(STATUS)
  if (raw === null) throw new Error('status did not parse')
  const oneRun = { ...raw, running: raw.running.filter(r => r.lane === 'epic'), queued: [] }
  const b = buildBoard(oneRun, new Set([5147, 79762]), NOW)
  // S299 has no record, so it draws from status.json alone.
  expect(statusLine(b)).toBe('● S299 starting 1h06m │ $7.65')
  expect(lanesOf(b).map(l => `${l.lane}:${l.runs.length}`)).toEqual(['epic:1'])
})

// The run's described call, started 95 seconds ago.
const RUN_CALL = stampedLine(ran('1', 'npm test', 'Run the tests'), NOW - 95_000)

test("a running run's card shows the timer beside its action", async ($, on) => {
  expect([29, 30, 95, 3850].map(s => countUp(NOW - s * 1000, NOW))).toEqual(['', '0:30', '1:35', '1:04:10'])
  expect(countUp(null, NOW)).toBe('')
  const files = { [`${LOGS}/status.json`]: runningStatus(), [S758_RECORD]: JSON.stringify(runningRecord()), [`${LOGS}/${S758}.log`]: `${RUN_CALL}\n` }
  const { ui } = await pollPane($, on, files)
  expect(await has(ui, 'Bash: Run the tests')).toBe(true)
  expect(await has(ui, '1:35')).toBe(true)
  await ui.unmount()
})

test('the phase line says when the call it names started, and null when it names none', async () => {
  const raw = parseStatus(runningStatus())
  if (raw === null) throw new Error('status did not parse')
  const action = { text: 'Bash: Run the tests', sinceMs: NOW - 95_000 }
  const runOf = (stage: string, more: { limited?: boolean; text?: string; done?: boolean } = {}) => {
    const phases = phasesAt(3, more.done === true ? 7 : 1)
    const b = buildBoard(raw, new Set([11]), NOW, {
      records: { [S758_BRIEF]: runRead({ stage, phases }) },
      runLogs: { [S758_BRIEF]: { action: { ...action, text: more.text ?? action.text }, events: [] } },
      limited: new Set(more.limited === true ? [S758_BRIEF] : []),
    })
    const run = b.running[0]
    if (run === undefined) throw new Error('run missing')
    return phaseLine(run)
  }
  expect(runOf('working')).toEqual({ text: 'Bash: Run the tests', sinceMs: NOW - 95_000 })
  expect(runOf('committing')).toEqual({ text: 'committing · Bash: Run the tests', sinceMs: NOW - 95_000 })
  // A log that holds no call gives a line that names none, with no start.
  expect(runOf('working', { text: '' })).toEqual({ text: '', sinceMs: null })
  expect(runOf('working', { limited: true })).toEqual({ text: 'waiting on limit', sinceMs: null })
  expect(runOf('working', { done: true })).toEqual({ text: 'finishing', sinceMs: null })
})

// A `tail -c <bytes> <path>` that answers from the poll's files, as the real one would.
const tailOf = (files: Record<string, string>) => (argv: Argv) => {
  if (argv[0] !== 'tail') return undefined
  const text = files[argv.at(-1) ?? '']
  return text === undefined ? { exitCode: 1, stdout: '' } : { exitCode: 0, stdout: text.slice(-Number(argv[2])) }
}

test("a running card draws the run's newest call however much of its log came after it", async ($, on) => {
  const files = { [`${LOGS}/status.json`]: runningStatus(), [S758_RECORD]: JSON.stringify(runningRecord()), [`${LOGS}/${S758}.log`]: `${logOf(RUN_CALL, longResults())}\n` }
  const { ui } = await pollPane($, on, files, tailOf(files))
  expect(await has(ui, 'Bash: Run the tests')).toBe(true)
  expect(await has(ui, '1:35')).toBe(true)
  await ui.unmount()
})

test('a running card whose log could not be read draws no action', async ($, on) => {
  const files = { [`${LOGS}/status.json`]: runningStatus(), [S758_RECORD]: JSON.stringify(runningRecord()) }
  // Only `tail` could read the log.
  const { ui } = await pollPane($, on, files, tailOf({ [`${LOGS}/${S758}.log`]: `${RUN_CALL}\n` }))
  expect(await has(ui, 'S758')).toBe(true)
  expect(await has(ui, 'Bash: Run the tests')).toBe(false)
  await ui.unmount()
})
// S395's progress up to its xhigh review, and S393's in cycle 2, as their runs wrote them.
const S395 = [
  'skill: commit-skill:commit S395 cycle 1: test/migrations/username-keys.test.ts (new)',
  'commit: (no subject in the command)',
  'skill: code-review low git diff 99c79e1c 0970cf2c',
  'turn ended: success, 112 turns, $5.27 so far: Cycle 2 is building.',
  'skill: commit-skill:commit S395 cycle 2. Scope: test/sweeps/step-up-door.test.ts (new)',
  'commit: (no subject in the command)',
  'skill: code-review low git diff 0970cf2c 3fc618dc',
  "woke for a background task: success, 14 turns, $6.06 so far: Waiting for cycle 3's build.",
  'skill: commit-skill:commit S395 cycle 3: the auth edges, tests only',
  'commit: (no subject in the command)',
  'skill: code-review low git diff 3fc618dc 8370c5b4',
  'cut: session 1 handed over in /x.cut; session 2 starts at /simplify in /w',
  'skill: simplify Changed paths over 99c79e1c..HEAD: docs/auth.md',
  'skill: commit-skill:commit The /simplify pass for S395 over the changed test paths',
  'commit: (no subject in the command)',
  'skill: code-review xhigh git diff 99c79e1c f8420e3a',
].join('\n')
const S393 = [
  "turn ended: success, 96 turns, $6.07 so far: Rebuild is still running.",
  'skill: commit-skill:commit S393 cycle 1: the Images panel draws the arrangement',
  'commit: (no subject in the command)',
  'skill: code-review low 99c79e1c..250176e4',
  'skill: code-review low git diff 99c79e1c 250176e4',
  "woke for a background task: success, 65 turns, $10.62 so far: Cycle 2's build is running.",
].join('\n')

test('a ship-run call is a push in the strip', async () => {
  expect(stripOf(`${S395}\nbash: ship-run`, 'run-broke').map(c => `${c.stage}:${c.state}`)).toEqual([
    'savor:skip', 'cycles:done', 'push:broke', 'staging:todo', 'prod:todo',
  ])
})

test('bar blocks fit the pane, between 3 and 9 columns', async () => {
  expect(segmentWidth(60, 7)).toBe(7)
  expect(segmentWidth(40, 7)).toBe(4)
  expect(segmentWidth(12, 9)).toBe(3)
  expect(segmentWidth(200, 5)).toBe(9)
})

test('a phase label is the longest of its names that fits, never a cut word', async () => {
  const label = (p: string, room: number): string => phaseName({ label: p, short: '', state: 'todo' }, room)
  expect(label('simplify', 8)).toBe('simplify')
  expect(label('simplify', 6)).toBe('simpl')
  expect(label('simplify', 4)).toBe('simp')
  expect(label('simplify', 2)).toBe('si')
  expect(label('savor', 4)).toBe('sav')
  expect(label('archiving', 8)).toBe('archive')
  expect(label('archiving', 5)).toBe('arch')
  expect(label('review xhigh', 4)).toBe('xhi')
  expect(label('shipping', 8)).toBe('ship')
  expect(label('cycle 2', 8)).toBe('cycle 2')
  expect(label('cycle 2', 6)).toBe('c2')
  expect(label('cycle 12', 2)).toBe('c1')
})

test("a directory brief's blobs are every .md file directly in it, its README first", async () => {
  const ls = [
    '100644 blob aaa\tdocs/briefs/kickoff-sitting-s393-images-panel.md',
    '100644 blob bbb\tdocs/briefs/s410-big/README.md',
    '100644 blob ccc\tdocs/briefs/s410-big/cycles.md',
    '100644 blob ddd\tdocs/briefs/s410-big/notes/deep.md',
    '100644 blob eee\tdocs/briefs/s410-big/data.json',
    // A file that lists before README.md still pipes after it, so the header leads.
    '100644 blob aa1\tdocs/briefs/s411-cut/AAA.md',
    '100644 blob bb2\tdocs/briefs/s411-cut/README.md',
  ].join('\n')
  const byKey = cycleBlobMap(lsTreeBlobs(ls))
  expect(byKey.get('docs/briefs/kickoff-sitting-s393-images-panel.md')).toEqual(['aaa'])
  expect(byKey.get('docs/briefs/s410-big')).toEqual(['bbb', 'ccc'])
  expect(byKey.get('docs/briefs/s411-cut')).toEqual(['bb2', 'aa1'])
  expect(byKey.get('docs/briefs/gone.md')).toBe(undefined)
})

// A fill to two places, so a checkpoint's fraction compares exactly.
const near = (x: number | null): number | null => (x === null ? null : Math.round(x * 100) / 100)

test('a running card and the hint line show the phase, the stage and the newest tool call', async () => {
  const raw = parseStatus(STATUS)
  if (raw === null) throw new Error('status did not parse')
  const s393 = 'docs/briefs/kickoff-sitting-s393-images-panel.md'
  const s395 = 'docs/briefs/kickoff-sitting-s395-test-guards.md'
  const b = buildBoard(
    {
      ...raw,
      queued: [],
      running: [
        { entry: 1, brief: s393, lane: 'epic', pid: 79762, started: '2026-10-31T15:43:24Z', cost: 0 },
        { entry: 5, brief: s395, lane: 'fix', pid: 21491, started: '2026-10-31T15:11:36Z', cost: 0 },
      ],
    },
    new Set([5147, 79762, 21491]),
    NOW,
    {
      records: {
        [s393]: runRead({ stage: 'working', phases: phasesAt(2, 1), note: { text: "Cycle 2's build is running.", cost: 10.62 } }),
        [s395]: runRead({ phases: phasesAt(3, 4), note: { text: "Waiting for cycle 3's build.", cost: 6.06 } }),
      },
      cycles: { [s393]: 2, [s395]: 3 },
      runLogs: {
        [s393]: {
          action: { text: 'Bash: Run the focused check', sinceMs: null },
          events: eventsOf(logOf(skillLine('R1', 'code-review', 'low a~1..a'), useLine('E1', 'Edit', { file_path: '/x/a.ts' }))),
        },
      },
    },
  )
  const [epic, fix] = b.running
  if (epic === undefined || fix === undefined) throw new Error('runs missing')
  // The live phase fills from the run's log events; a run whose log was not read has no fill.
  expect(near(epic.fill)).toBe(0.2)
  expect(fix.fill).toBeNull()
  // The bar's lit label names the phase, so the phase line names neither the phase nor its session.
  expect(phaseLine(epic).text).toBe('Bash: Run the focused check')
  expect(phaseLine(fix).text).toBe('')
  expect(phaseLine({ ...epic, stage: 'committing', tool: '' }).text).toBe('committing')
  expect(phaseLine({ ...epic, stage: 'committing' }).text).toBe('committing · Bash: Run the focused check')
  expect(phaseLine({ ...epic, stage: 'review low', tool: '' }).text).toBe('')
  expect(phaseLine({ ...epic, phases: epic.phases.map(p => ({ ...p, state: 'done' as const })), tool: '' }).text).toBe('finishing')
  expect(statusLine(b)).toBe('● S393 ⣿⣤⣀⣀⣀⣀⡇ c2 1h06m │ ● S395 ⣿⣿⣿⣿⣤⣀⣀⡇ xhigh 1h37m │ $16.68')
})

test('the clock reads in the local offset, to the minute, on a 12-hour face', async () => {
  const t = Date.parse('2026-11-07T00:41:07Z')
  expect(localClock(t, '-0500')).toBe('7:41 PM')
  expect(localClock(t, '+0000')).toBe('12:41 AM')
  expect(localClock(t, '+0530')).toBe('6:11 AM')
  expect(localClock(Date.parse('2026-11-07T17:05:00Z'), '-0500')).toBe('12:05 PM')
  // An offset that does not parse reads as UTC, and says so.
  expect(localClock(t, '')).toBe('12:41 AM UTC')
})

test('the cost in flight adds every run and the loop', async () => {
  const raw = parseStatus(STATUS)
  if (raw === null) throw new Error('status did not parse')
  const b = buildBoard(raw, new Set([5147]), NOW, { utcOffset: '-0500', records: { [S300_BRIEF]: S300_READ() } })
  expect(inFlight(b)).toBe(17.72)
  expect(b.clock).toBe('11:49 AM')
})

test('figures draw as 3-by-7 dot numerals, two braille rows tall', async () => {
  expect(dotDigits('10')).toEqual(['⢺⠀⡏⡇', '⠼⠄⠧⠇'])
  expect(dotDigits('3.5')).toEqual(['⣉⡇⠀⣏⡁', '⠤⠇⠄⠤⠇'])
  expect(dotDigits('0')).toEqual(['⡏⡇', '⠧⠇'])
  expect(dotDigits('7')).toEqual(['⠉⡇', '⠀⠇'])
  // A character the font lacks draws as a blank cell, never a wrong glyph.
  expect(dotDigits('7x')).toEqual([dotDigits('7')[0] + '⠀', dotDigits('7')[1] + '⠀'])
})

test('a header tile sets its figure right-aligned over a rule, and its label in plain lowercase', async () => {
  // The label is wider: the figure shifts right, and the rule spans the label.
  expect(tileFace('7', 'queued')).toEqual({ top: '    ⠉⡇', bottom: '    ⠀⠇', rule: '──────', label: 'queued' })
  // The figure is wider: the label pads out to it, so every row of the tile is one width.
  const [top, bottom] = dotDigits('13402')
  expect(tileFace('13402', '$ month')).toEqual({ top, bottom, rule: '─'.repeat(10), label: '$ month   ' })
})

test('a phase block fills with braille: full when done, filled to its fraction in flight, a baseline to come', async () => {
  expect(phaseGlyphs('done', 4)).toBe('⣿⣿⣿⣿')
  expect(phaseGlyphs('todo', 3)).toBe('⣀⣀⣀')
  // Each cell climbs ⣀ ⣤ ⣶ ⣿, so a block of 6 has 18 steps.
  expect(phaseGlyphs('live', 6, 0.5)).toBe('⣿⣿⣿⣀⣀⣀')
  expect(phaseGlyphs('live', 6, 0.4)).toBe('⣿⣿⣤⣀⣀⣀')
  // A live block always shows a step, and never fills, however near done it reads.
  expect(phaseGlyphs('live', 6, 0)).toBe('⣤⣀⣀⣀⣀⣀')
  expect(phaseGlyphs('live', 6)).toBe('⣤⣀⣀⣀⣀⣀')
  expect(phaseGlyphs('live', 6, 1)).toBe('⣿⣿⣿⣿⣿⣶')
  expect(phaseGlyphs('live', 2, 0.99)).toBe('⣿⣶')
})

const LEDGER = [
  JSON.stringify({ kind: 'commit', ts: '2026-11-06T12:00:00Z', window: { start: '2026-11-06T11:00:00Z' }, cost: { usd: 6 } }),
  JSON.stringify({ kind: 'ship', ts: '2026-11-06T12:30:00Z', window: { start: '2026-11-06T12:20:00Z' }, overhead: { usd: 1.5 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-11-06T12:40:00Z', cost: { usd: null } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-20T12:00:00Z', window: { start: '2026-10-20T11:00:00Z' }, cost: { usd: 9 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-11-06T12:50:00Z', phase: 'plan', sitting: 682, cost: { usd: 2 } }),
  '{"kind":"commit","ts":"2026-11-06T13:0',
].join('\n')

test('the ledger reads as spends', async () => {
  const spends = ledgerSpends(LEDGER)
  expect(spends.length).toBe(4)
  expect(spends[0]).toEqual({ startMs: Date.parse('2026-11-06T11:00:00Z'), endMs: Date.parse('2026-11-06T12:00:00Z'), usd: 6, kind: 'commit' })
  expect(spends[3]).toEqual({ startMs: Date.parse('2026-11-06T12:50:00Z'), endMs: Date.parse('2026-11-06T12:50:00Z'), usd: 2, kind: 'commit' })
})

// A loop run's progress, copied from run 2026-10-28-0730 up to its first landing.
const LOOP_PROGRESS = [
  'turn ended: success, 9 turns, $7.49 so far',
  'stage: p1/review exited 0 ($7.49)',
  'stage: p1/verify-01 exited 0 ($0.51)',
  'stage: p1/plan-01 exited 0 ($2.28)',
  'autopilot: docs/briefs/kickoff-sitting-s276-app-code-length.md exited 0 ($8.91)',
  'turn ended: success, 2 turns, $0.30 so far',
].join('\n')

const file = (path: string, mtimeMs: number) => ({ path, mtimeMs })

test('the newest loop run directory is picked by name, and canary and residue dirs are skipped', async () => {
  expect(
    newestRunDir(['canary-2026-10-31-1509', '2026-10-28-0415-residues', '2026-10-28-0730', 's297', '2026-11-01-1417', '2026-11-01-1417-2']),
  ).toBe('2026-11-01-1417-2')
  expect(newestRunDir(['canary-2026-10-31-1509', 's297'])).toBe(null)
  expect(runStartedMs('2026-11-01-1417')).toBe(Date.parse('2026-11-01T14:17:00Z'))
})

test('the loop stage is the newest session log or landing output', async () => {
  expect(loopStageOf([], '')).toBe('starting')
  expect(loopStageOf([file('p1/review.log', 1), file('p1/review.log.err', 9)], '')).toBe('review p1')
  expect(loopStageOf([file('p1/review.log', 1), file('p1/verify-01.log', 2), file('p1/card-01.json', 9)], '')).toBe('verify 01')
  expect(loopStageOf([file('p1/verify-01.log', 2), file('p1/plan-01.log', 3)], '')).toBe('plan 01')
  expect(loopStageOf([file('p1/plan-01.log', 3), file('p1/plan-01.autopilot', 4)], '')).toBe('landing 01')
  expect(loopStageOf([file('p1/plan-residues.log', 3), file('p1/plan-residues.autopilot', 4)], '')).toBe('landing residues')
  expect(loopStageOf([file('p2/review.log', 5), file('p1/plan-01.autopilot', 4)], '')).toBe('review p2')
  expect(loopStageOf([file('p1/review.log', 1)], 'finished: ended: the cap ($54.44, 200 min)')).toBe('finishing')
})

test('the loop cost adds finished stages and landings, and the session in flight', async () => {
  expect(loopCostOf(LOOP_PROGRESS).toFixed(2)).toBe('19.49')
  // A finished stage carries its session's spend, so the so-far line before it is not counted twice.
  expect(loopCostOf('turn ended: success, 9 turns, $7.49 so far\nstage: p1/review exited 0 ($7.49)').toFixed(2)).toBe('7.49')
  expect(loopCostOf('')).toBe(0)
})

test('a live loop shows its stage, and tags a landing of its own', async () => {
  const at = Date.parse('2026-11-01T14:31:00Z')
  const idle = buildBoard(
    { dispatcher: null, running: [], queued: [], finished: [] },
    new Set(),
    at,
    { loop: buildLoop('2026-11-01-1417', [file('p1/review.log', 1)], 'turn ended: success, 3 turns, $3.20 so far', at) },
  )
  expect(statusLine(idle)).toBe('◐ loop review p1 14m │ $3.20')

  const landing = buildBoard(
    {
      dispatcher: 1,
      running: [{ entry: 20, brief: 'docs/briefs/kickoff-sitting-s316-x.md', lane: 'fix', pid: 7, started: '2026-11-01T14:21:00Z', cost: 2 }],
      queued: [],
      finished: [],
    },
    new Set([1, 7]),
    at,
    {
      loop: buildLoop('2026-11-01-1417', [file('p1/plan-01.autopilot', 4)], LOOP_PROGRESS, at),
      records: { 'docs/briefs/kickoff-sitting-s316-x.md': runRead({ phases: phasesAt(1, 0), note: null }) },
    },
  )
  expect(statusLine(landing)).toBe('● S316 ⣤⣀⣀⣀⣀⡇ c1 10m (loop) │ $21.49')
})

test('an outcome reads as one detail line, outcome then time then cost', async () => {
  expect(outcomeDetail('shipped; production is live (run 41303865474). ($26.11, 223 min, peak 385k context)')).toBe(
    'shipped · 3h43m · $26.11 · peak 385k · run 41303865474',
  )
  expect(
    outcomeDetail(
      'shipped; production is live (run 41751690490); Migrate Production applied migrations/0050_gallery-skip-not-copied.sql (run 41751863985). ($13.98, 63 min, peak 194k context)',
    ),
  ).toBe('shipped · 1h03m · $13.98 · peak 194k · run 41751690490 · migrated 0050')
  expect(outcomeDetail('stopped at review. ($4.10, 7 min)')).toBe('stopped at review. · 7m · $4.10')
  expect(
    outcomeDetail('stopped at review. ($15.21, 47 min, peak 159k context, effort medium-high, agents low-xhigh)'),
  ).toBe('stopped at review. · 47m · $15.21 · peak 159k · effort medium-high · agents low-xhigh')
  expect(outcomeDetail('stopped at review. ($15.21, 47 min, peak 159k context, effort medium)')).toBe(
    'stopped at review. · 47m · $15.21 · peak 159k · effort medium',
  )
  expect(outcomeDetail('stopped at review. ($15.21, 47 min, effort unknown)')).toBe(
    'stopped at review. · 47m · $15.21 · effort unknown',
  )
  expect(outcomeDetail('main has commits origin/main does not. Push or drop them first.')).toBe(
    'main has commits origin/main does not. Push or drop them first.',
  )
})

test('recent reads the last finished line of each sitting, newest first, and skips what runs', async () => {
  const files = [
    { name: 'kickoff-sitting-s340-e8-help-pages.progress', mtimeMs: 50 },
    { name: 'kickoff-sitting-s337-gallery-arrange-page.progress', mtimeMs: 40 },
    { name: 'kickoff-sitting-s339-background-suite.progress', mtimeMs: 30 },
    { name: 'kickoff-sitting-s336-no-outcome.progress', mtimeMs: 20 },
  ]
  const picked = recentCandidates(files, ['docs/briefs/kickoff-sitting-s340-e8-help-pages.md'])
  expect(picked.map(f => f.name)).toEqual([
    'kickoff-sitting-s337-gallery-arrange-page.progress',
    'kickoff-sitting-s339-background-suite.progress',
    'kickoff-sitting-s336-no-outcome.progress',
  ])
  // A run whose record has no end is no ending, so S336 is not among them.
  const ends = [
    ending('kickoff-sitting-s337-gallery-arrange-page', 40, endOf('shipped; production is live (run 41585826609). ($32.71, 108 min, peak 360k context)')),
    ending('kickoff-sitting-s339-background-suite', 30, endOf('stopped: the brief is still in docs/briefs. Read the handoff.', 'run-broke')),
    // A deploy that failed shipped code but put nothing live, so it is no ship.
    ending('kickoff-sitting-s338-red-deploy', 35, endOf('shipped; deploy failed (run 44071838536). ($80.79, 140 min)', 'deploy-red', { deploy_run: 44071838536 })),
  ]
  const recent = recentOf(
    ends,
    [{ entry: 51, brief: 'docs/briefs/kickoff-sitting-s337-gallery-arrange-page.md', lane: 'epic', status: 0, outcome: '', kind: null }],
  )
  // RECENT lists only runs live in production: a stop and a red deploy are left out.
  expect(recent.map(d => `${d.sitting}${laneTag(d)}:${d.endedMs}`)).toEqual(['S337 (epic):40'])
  expect(recent[0]?.detail).toBe('shipped · 1h48m · $32.71 · peak 360k · run 41585826609')
  expect(recent.map(d => [d.minutes, d.usd])).toEqual([[108, 32.71]])
})

test('a stopped run whose claim records an archive reads as rescued in RECENT', () => {
  const claims = sittingsClaims(
    JSON.stringify({
      claims: {
        s721: { slug: 'landing-outcomes', at: '2026-11-22T13:39:09Z', record: { archived: '2026-11-22', finishes: [] } },
        s722: { slug: 'step-up-controls', at: '2026-11-22T14:00:00Z' },
      },
    }),
  )
  expect(archivedClaims(claims).map(c => c.sitting)).toEqual(['S721'])
  const stop = endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($26.47, 70 min, peak 254k context)', 'run-broke')
  const recent = recentOf(
    [ending('kickoff-sitting-s721-landing-outcomes', 20, stop), ending('kickoff-sitting-s722-step-up-controls', 30, stop)],
    [],
    new Set(archivedClaims(claims).map(c => c.sitting)),
  )
  // S722 has no archive record, so its stop still belongs to BLOCKED.
  expect(recent.map(d => d.sitting)).toEqual(['S721'])
  expect(recent[0]?.detail).toBe('rescued · 1h10m · $26.47 · peak 254k')
  expect(recent.map(d => [d.minutes, d.usd])).toEqual([[70, 26.47]])
})

test('an archived claim with no progress file for its sitting lists in RECENT as a hand run, at its archive time', () => {
  const claims = sittingsClaims(
    JSON.stringify({
      claims: {
        s958: { slug: 'gallery-pass', at: 'x', record: { archived: '2026-10-31T12:00:00Z' } },
        // A progress file in the launcher's form: a rescued run, never a hand run.
        s721: { slug: 'landing-outcomes', at: 'x', record: { archived: '2026-10-31T11:00:00Z' } },
        // A progress file in the older form, with no `s`.
        s636: { slug: 'sign-in-offer', at: 'x', record: { archived: '2026-10-31T10:00:00Z' } },
        // An early savor's progress file belongs to no run.
        s900: { slug: 'early-only', at: 'x', record: { archived: '2026-10-31T09:00:00Z' } },
        s901: { slug: 'bare-day', at: 'x', record: { archived: '2026-10-31' } },
        s902: { slug: 'offset', at: 'x', record: { archived: '2026-10-31T08:00:00+00:00' } },
        s903: { slug: 'fraction', at: 'x', record: { archived: '2026-10-31T08:00:00.500Z' } },
        s904: { slug: 'number', at: 'x', record: { archived: 7 } },
        s905: { slug: 'no-record', at: 'x' },
      },
      history: { 's44-e2-groundwork': { archived: '2026-10-31T13:00:00Z' } },
    }),
  )
  const names = [
    'kickoff-sitting-s721-landing-outcomes.progress',
    'kickoff-sitting-636-sign-in-offer.progress',
    'kickoff-sitting-s900-early-only.early.progress',
    'status.json',
  ]
  const recent = recentRows({
    listing: names.map(name => ({ name, mtimeMs: 1 })),
    running: [],
    endings: [],
    finished: [],
    claims: archivedClaims(claims),
    plans: null,
    builds: null,
  })
  expect(recent.map(d => [d.sitting, d.slug, d.endedMs])).toEqual([
    ['S958', 'gallery-pass', Date.parse('2026-10-31T12:00:00Z')],
    ['S900', 'early-only', Date.parse('2026-10-31T09:00:00Z')],
  ])
  expect(recent.map(d => [d.sitting, d.hand, d.minutes, d.usd, d.split, d.cycles, d.lane])).toEqual([
    ['S958', true, null, null, null, 0, ''],
    ['S900', true, null, null, null, 0, ''],
  ])
  expect(recent[0]?.phaseMs).toEqual({})
})

test('a short age reads in minutes, then hours, then days', async () => {
  const at = Date.parse('2026-11-06T12:00:00Z')
  expect(agoShort(at - 14 * 60000, at)).toBe('14m')
  expect(agoShort(at - 5 * 3600000 - 50 * 60000, at)).toBe('5h')
  expect(agoShort(at - 3 * 86400000, at)).toBe('3d')
})

test('ago reads in hours and minutes for two days, then in days', async () => {
  const m = 60000
  expect(ago(0, 24 * m)).toBe('24m ago')
  expect(ago(0, 312 * m)).toBe('5h12m ago')
  expect(ago(0, 3 * 24 * 60 * m)).toBe('3d ago')
})

const LS_TREE = [
  '100644 blob aaa111\tdocs/briefs/README.md',
  '100644 blob bbb222\tdocs/briefs/kickoff-sitting-s342-gallery-pass-keeps-stars.md',
  '100644 blob ccc333\tdocs/briefs/kickoff-sitting-s340-e8-help-pages.md',
  '100644 blob ddd444\tdocs/briefs/rules/README.md',
  '100644 blob eee555\tdocs/briefs/rules/autopilot.md',
  '100644 blob fff666\tdocs/briefs/s350-split-work/README.md',
  '100644 blob 000777\tdocs/briefs/s350-split-work/session-1.md',
  '100644 blob 111888\tdocs/briefs/sittings.json',
  '100644 blob 222999\tdocs/briefs/kickoff-527-gallery-race.md',
].join('\n')

const S342 = [
  '# S342: a sync pass never undoes a star',
  '',
  '**Mode: autopilot.** `docs/briefs/rules/autopilot.md` governs this run.',
  '',
  'Epic: minisite/E4',
  'Finishes: issue 527',
  'After: S340, S341',
  'Touches: src/utils/gallery-pass.ts',
  '',
  '## What this delivers',
  'Epic: not/this',
].join('\n')

test('brief files are top-level kickoffs and directory READMEs, not rules or the index', async () => {
  expect(briefFiles(lsTreeBlobs(LS_TREE)).map(f => f.path)).toEqual([
    'docs/briefs/kickoff-sitting-s342-gallery-pass-keeps-stars.md',
    'docs/briefs/kickoff-sitting-s340-e8-help-pages.md',
    'docs/briefs/s350-split-work/README.md',
    'docs/briefs/kickoff-527-gallery-race.md',
  ])
  expect(briefFiles(lsTreeBlobs(LS_TREE))[0]?.sha).toBe('bbb222')
})

test("a brief's facts are its printed record's: its mode mapped, its After sittings joined, its cycles", () => {
  const facts = (more: object) => {
    const read = recordRead(JSON.stringify({ ...PRINT_BASE, end: null, ...more }))
    if (read.kind !== 'record') throw new Error('no record')
    return briefFacts(read.record)
  }
  expect(facts({ mode: 'autopilot', epic: 'minisite/E4', after: ['S340', 'S341'], split_from: ['S300'], cycles: 3 })).toEqual({
    header: { epic: 'minisite/E4', after: 'S340, S341', mode: 'ready', splitFrom: ['S300'] },
    cycles: 3,
  })
  expect(facts({ mode: 'interactive' })?.header.mode).toBe('interactive')
  expect(facts({ mode: 'none', epic: null, after: [], split_from: [], cycles: 0 })).toEqual({ header: UNREAD_HEADER, cycles: 0 })
  // A brief --print could not read prints no mode, and one of a mode the board does not know reads the same.
  expect(facts({ mode: null })).toBe(null)
  expect(facts({ mode: 'weekly' })).toBe(null)
})

test('an After line names its sittings', async () => {
  expect(afterSittings('S390, S393')).toEqual(['S390', 'S393'])
  expect(afterSittings('s340 and S341; issue #12')).toEqual(['S340', 'S341'])
  expect(afterSittings('')).toEqual([])
})

test('a queued entry carries its brief\'s After sittings', async () => {
  const raw = parseStatus(STATUS)
  if (raw === null) throw new Error('status did not parse')
  const key = briefKey('docs/briefs/kickoff-sitting-s301-time-limit-record.md')
  const b = buildBoard(raw, new Set(), NOW, { afters: { [key]: ['S299', 'S290'] } })
  expect(b.queued.map(q => q.after)).toEqual([['S299', 'S290']])
  expect(buildBoard(raw, new Set(), NOW).queued.map(q => q.after)).toEqual([[]])
})

const RUNNING = [
  { sitting: 'S403', slug: 'dashboard-groups', lane: 'epic' },
  { sitting: 'S396', slug: 'prune-test-overlaps', lane: 'fix' },
]
const waits = (entry: number, sitting: string, lane: string, after: string[], reason = '') => ({ entry, sitting, slug: sitting.toLowerCase(), lane, reason, after, next: 'machine', mode: 'autopilot', stop: null, first: false })
/**
 * The queue card's rows for these runs, entries and unqueued briefs, as a poll
 * builds them: each `after` is the brief's `After:` line on main.
 */
const treeOf = (running: Pick<Run, 'sitting' | 'slug' | 'lane'>[], queued: Waiting[], unqueued: Deck[] = []): Board['tree'] => {
  const brief = (r: { sitting: string; slug: string }): string => `${BRIEFS}${r.sitting.toLowerCase()}-${r.slug}.md`
  const raw: RawStatus = {
    dispatcher: 1,
    running: running.map((r, i) => ({ entry: i, brief: brief(r), lane: r.lane, pid: 1, started: '', cost: 0 })),
    queued: queued.map(q => ({ ...q, brief: brief(q) })),
    finished: [],
  }
  const afters = Object.fromEntries([...queued.map(q => [brief(q), q.after]), ...unqueued.map(d => [brief(d), afterSittings(d.after)])])
  return buildBoard(raw, new Set([1]), NOW, { afters, onDeck: unqueued }).tree
}
const drawn = (rows: Board['tree']) => rows.map(r => `${r.rails}${r.joint}${r.sitting} ${r.note}`.trimEnd())

test('the queue draws as a tree: each entry under what it needs, and one that needs nothing in the tree is a root', async () => {
  const queued = [
    waits(3, 'S405', 'epic', ['S404'], 'a free slot'),
    waits(4, 'S406', 'epic', ['S405']),
    waits(7, 'S397', 'fix', ['S395', 'S396']),
    waits(8, 'S398', 'fix', ['S397']),
    waits(12, 'S402', 'fix', ['S396']),
    waits(13, 'S407', 'epic', [], 'a free slot'),
  ]
  // S404 and S395 are neither running nor queued: they shipped, so they draw no edge.
  // S403 runs but nothing names it on an After line, so it draws no root, whatever the lanes say.
  expect(drawn(treeOf(RUNNING, queued))).toEqual([
    'S396',
    '├─S397',
    '│ └─S398',
    '└─S402',
    'S405 a free slot',
    '└─S406',
    'S407 a free slot',
  ])
  expect(treeOf(RUNNING, queued).map(r => r.kind)).toEqual(['run', 'after', 'after', 'after', 'free', 'after', 'free'])
})

test('a first entry leads the roots and its siblings whatever its number, marked, and its waiters stay under it', async ($, on) => {
  const queued = [
    waits(3, 'S9001', '', [], 'a free slot'),
    waits(4, 'S9002', '', ['S9001']),
    { ...waits(5, 'S9003', '', ['S9001']), first: true },
    { ...waits(9, 'S9004', '', [], 'a free slot'), first: true },
    waits(8, 'S9005', '', ['S9004']),
    { ...waits(12, 'S9006', '', [], 'a free slot'), first: true },
  ]
  expect(drawn(treeOf([], queued))).toEqual(['S9004 a free slot', '└─S9005', 'S9006 a free slot', 'S9001 a free slot', '├─S9003', '└─S9002'])
  expect(treeOf([], queued).filter(r => r.isFirst).map(r => r.sitting)).toEqual(['S9004', 'S9006', 'S9003'])
  // A record with no `first` field goes by entry number alone.
  const plain = queued.map(({ first: _, ...q }) => q as Waiting)
  expect(drawn(treeOf([], plain))).toEqual(['S9001 a free slot', '├─S9002', '└─S9003', 'S9004 a free slot', '└─S9005', 'S9006 a free slot'])
  const { ui } = await mountBoard($, on, { ...buildBoard({ dispatcher: 1, running: [], queued: [], finished: [] }, new Set([1]), NOW), tree: treeOf([], queued) })
  expect((await ui.findAll({ type: 'Text' })).filter(t => t.text === ' first')).toHaveLength(3)
})

test('an entry with no After line hangs under no run, even one whose lane matches', async () => {
  const rows = treeOf([{ sitting: 'S524', slug: 'challenge-read-once', lane: '' }], [waits(145, 'S522', '', [], 'a free slot')])
  expect(drawn(rows)).toEqual(['S522 a free slot'])
})

test('an entry that needs two hangs under the one deeper in the tree, and names only the other', async () => {
  const queued = [waits(7, 'S397', 'fix', ['S396']), waits(8, 'S398', 'fix', ['S397']), waits(12, 'S402', 'fix', ['S396', 'S398'])]
  expect(drawn(treeOf(RUNNING, queued))).toEqual(['S396', '└─S397', '  └─S398', '    └─S402 after S396'])
})

test('an entry with nothing in the tree to wait on is its own root, with the dispatcher\'s reason', async () => {
  const queued = [waits(9, 'S500', 'epic', ['S404'], 'S404, which is not queued')]
  // No epic run holds the lane, so S500 hangs under nothing; S396 has no waiters and stays out.
  const rows = treeOf(RUNNING.slice(1), queued)
  expect(drawn(rows)).toEqual(['S500 S404, which is not queued'])
  expect(rows.map(r => r.kind)).toEqual(['free'])
})

test('an entry held off a running run that shares its paths hangs under that run on a dashed joint', async () => {
  const running = [{ sitting: 'S518', slug: 'device-lab-webkit', lane: 'epic' }, { sitting: 'S519', slug: 'device-lab-simulator', lane: 'epic' }]
  const queued = [
    waits(10, 'S522', 'epic', [], 'kickoff-sitting-s518-device-lab-webkit in slot 1: both touch CLAUDE.md'),
    waits(11, 'S523', 'epic', [], 'kickoff-sitting-s519-device-lab-simulator (pid 4242): both touch package.json, docs/e2e-testing.md'),
    waits(12, 'S524', 'epic', ['S518']),
    waits(13, 'S525', 'epic', ['S522']),
  ]
  const rows = treeOf(running, queued)
  // Siblings go in queue order whatever the joint, and a held entry's own waiters hang under it.
  expect(drawn(rows)).toEqual(['S518', '├┄S522', '│ └─S525', '└─S524', 'S519', '└┄S523'])
  expect(rows.map(r => r.kind)).toEqual(['run', 'held', 'after', 'after', 'run', 'held'])
})

test('an entry held off a run the board does not show running is a root tagged held', async () => {
  const queued = [waits(10, 'S522', 'epic', [], 'kickoff-sitting-s518-device-lab-webkit in slot 1: both touch CLAUDE.md')]
  const rows = treeOf([], queued)
  expect(drawn(rows)).toEqual(['S522 held · S518'])
  expect(rows.map(r => r.kind)).toEqual(['held'])
})

test("a paths cause reads as the peer run that holds the entry, and holds nothing by itself", async () => {
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: 1,
      running: [],
      queued: [{ entry: 1, brief: `${BRIEFS}s522-x.md`, lane: '', reason: 'r', cause: { kind: 'paths', peer: 'kickoff-sitting-s518-device-lab-webkit', path: 'CLAUDE.md' } }],
      finished: [],
    }),
  )
  const cause = raw?.queued[0]?.cause
  expect(cause).toEqual({ kind: 'paths', peer: 'kickoff-sitting-s518-device-lab-webkit' })
  expect(cause == null ? null : holdsEntry(cause)).toBe(false)
})

test("an entry's paths cause hangs it under its peer run, and tags it held at a root, whatever its reason says", async () => {
  const paths = (peer: string) => ({ cause: { kind: 'paths' as const, peer } })
  const running = [{ sitting: 'S518', slug: 'device-lab-webkit', lane: 'epic' }]
  const queued = [
    { ...waits(10, 'S522', 'epic', [], 'held off a peer'), ...paths('kickoff-sitting-s518-device-lab-webkit') },
    { ...waits(11, 'S523', 'epic', [], 'held off a peer'), ...paths('kickoff-sitting-s519-device-lab-simulator') },
  ]
  const rows = treeOf(running, queued)
  expect(drawn(rows)).toEqual(['S518', '└┄S522', 'S523 held · S519'])
  expect(rows.map(r => r.kind)).toEqual(['run', 'held', 'held'])
})

test("an entry queued with --after and no After line hangs under the sitting its cause waits on", async () => {
  const waitsOn = (run: string) => ({ cause: { kind: 'after' as const, waitsOn: run } })
  const running = [{ sitting: 'S1', slug: 's1', lane: '' }]
  const queued = [{ ...waits(2, 'S2', '', [], 'S1'), ...waitsOn('kickoff-sitting-s1-first') }, { ...waits(3, 'S3', '', [], 'S2'), ...waitsOn('kickoff-sitting-s2-second') }]
  const rows = treeOf(running, queued)
  expect(drawn(rows)).toEqual(['S1', '└─S2', '  └─S3'])
  expect(rows.map(r => r.kind)).toEqual(['run', 'after', 'after'])
})

test("an entry whose After line and --after name the same sitting draws that edge once, with no after note", async () => {
  const running = [{ sitting: 'S1', slug: 's1', lane: '' }]
  const queued = [{ ...waits(2, 'S2', '', ['S1'], 'S1'), cause: { kind: 'after' as const, waitsOn: 'kickoff-sitting-s1-first' } }]
  expect(drawn(treeOf(running, queued))).toEqual(['S1', '└─S2'])
})

test("a cause that holds nothing draws the reason as written, even a reason that reads like a paths hold", async () => {
  const queued = [{ ...waits(10, 'S522', 'epic', [], 'kickoff-sitting-s518-device-lab-webkit in slot 1: both touch CLAUDE.md'), cause: null }]
  const rows = treeOf([{ sitting: 'S518', slug: 'device-lab-webkit', lane: 'epic' }], queued)
  expect(drawn(rows)).toEqual(['S522 kickoff-sitting-s518-device-lab-webkit in slot 1: both touch CLAUDE.md'])
  expect(rows.map(r => r.kind)).toEqual(['free'])
})

test('the unqueued briefs are the unheld briefs on main by sitting, epic lane from the Epic line', async () => {
  const headers: Record<string, BriefHeader> = { bbb222: hdr('ready', 'minisite/E4', 'S340, S341'), ccc333: hdr('ready', 'account-basics/E8'), fff666: hdr('ready'), '222999': hdr('enrich') }
  const briefs = briefFiles(lsTreeBlobs(LS_TREE)).map(f => ({ ...f, header: headers[f.sha] ?? UNREAD_HEADER }))
  const deck = onDeckOf(briefs, ['docs/briefs/kickoff-sitting-s340-e8-help-pages.md'])
  expect(deck.map(d => `${d.sitting} ${d.slug} ${d.lane}`)).toEqual([
    'S342 gallery-pass-keeps-stars epic',
    'S350 split-work fix',
    '#527 gallery-race fix',
  ])
  expect(deck.map(d => d.mode)).toEqual(['ready', 'ready', 'enrich'])
  expect(onDeckOf(briefs, ['docs/briefs/s350-split-work/README.md']).some(d => d.sitting === 'S350')).toBe(false)
})

const deckOf = (sitting: string, mode: Deck['mode'], after = ''): Deck => ({ sitting, slug: sitting.toLowerCase(), lane: 'fix', after, mode })

test('an unqueued brief hangs under the deepest live sitting on its After line, and one that names nothing live is a root', async () => {
  // S434 runs, S475 waits under it, and S429 has shipped.
  const running = [{ sitting: 'S434', slug: 's434', lane: 'epic' }]
  const queued = [waits(1, 'S475', 'fix', ['S434'])]
  const unqueued = [
    deckOf('S473', 'ready', 'S429'),
    deckOf('S472', 'enrich', 'S470'),
    deckOf('S471', 'ready', 'S434, S475'),
    deckOf('S470', 'ready', 'S429, S475'),
    deckOf('S467', 'interactive'),
  ]
  const rows = treeOf(running, queued, unqueued)
  expect(drawn(rows)).toEqual([
    'S434',
    '└─S475',
    '  ├─S470 not queued',
    '  │ └─S472 needs a decision pass',
    '  └─S471 after S434 · not queued',
    'S467 not queued',
    'S473 not queued',
  ])
  // Each unqueued row is Todd's, though no dispatcher record names a next for it.
  expect(rows.filter(r => r.isTodds).map(r => `${r.sitting} ${r.kind} ${r.next}`)).toEqual([
    'S470 unqueued machine',
    'S472 unqueued machine',
    'S471 unqueued machine',
    'S467 unqueued machine',
    'S473 unqueued machine',
  ])
})

test('a queued entry hangs under the unqueued brief it names, and unqueued roots follow the free roots and precede the blocks', async () => {
  const queued = [waits(1, 'S501', 'fix', ['S500']), waits(2, 'S502', 'fix', [], 'a free slot')]
  const stopped = { ...waits(3, 'S490', 'fix', []), cause: null, next: 'you', stop: 'decision' }
  const rows = treeOf([], [...queued, stopped], [deckOf('S500', 'ready'), deckOf('S499', 'ready')])
  expect(drawn(rows)).toEqual(['S502 a free slot', 'S499 not queued', 'S500 not queued', '└─S501', 'S490 blocked ↑'])
})

test('an After ring among unqueued briefs draws each brief once', async () => {
  const rows = treeOf([], [], [deckOf('S500', 'enrich', 'S501'), deckOf('S501', 'enrich', 'S500')])
  expect(drawn(rows)).toEqual(['S500 after S501 · needs a decision pass', '└─S501 needs a decision pass'])
})

test('a sitting that runs draws once, though a second brief of it waits', async () => {
  const rows = treeOf([{ sitting: 'S1', slug: 'first', lane: '' }], [waits(2, 'S2', '', ['S1'])], [{ ...deckOf('S1', 'ready'), slug: 'second' }])
  expect(drawn(rows)).toEqual(['S1', '└─S2'])
})

test('an entry whose cause names a sitting that runs again draws once, under the block', async () => {
  const queued = [{ ...waits(2, 'S2', '', ['S1']), cause: { kind: 'decision', sitting: 'S1' } }]
  expect(drawn(treeOf([{ sitting: 'S1', slug: 's1', lane: '' }], queued))).toEqual(['S1 blocked ↑ · holds 1', '└─S2'])
})

test('a brief that waits on the root of a block that does not hold it draws in the queue, and its note does not name the root', async () => {
  // The dispatcher names S1 as the stop that holds S2; no ending the board read says S1 stopped.
  const queued = [{ ...waits(1, 'S2', '', ['S1']), cause: { kind: 'decision', sitting: 'S1' } }]
  expect(drawn(treeOf([], queued, [deckOf('S1', 'ready'), deckOf('S3', 'ready', 'S1')]))).toEqual(['S3 not queued', 'S1 blocked ↑ · holds 1', '└─S2'])
})

test('a ring of queued entries draws where its first entry stands in the queue, not after the other roots', async () => {
  const queued = [waits(1, 'S502', 'fix', ['S501'], 'S501'), waits(2, 'S500', 'fix', [], 'a free slot'), waits(3, 'S501', 'fix', ['S502'], 'S502'), waits(4, 'S503', 'fix', ['S501'])]
  expect(drawn(treeOf([], queued))).toEqual(['S502 S501', '└─S501', '  └─S503', 'S500 a free slot'])
})

// S625's real stop: its progress file as the launcher wrote it, and the status
// file of the dispatcher that ran it, which writes no `kind` and no `cause`.
const S625_PROGRESS = [
  'skill: sittings:savor launch /Users/toddwshaffer/Desktop/apps/shootsfilm/.claude/worktrees/s625-galler',
  'skill: commit-skill:commit Stop 6 handoff for S625 (autopilot session 0). Commit both changed paths: docs/b',
  "commit: docs(handoff): hand off S625 at step 0's failed premise on the empty panel",
  'turn ended: success, 23 turns, $9.56 so far: Four reviewers running: systems, integration, testing strategy, and history.',
  "woke for a background task: success, 17 turns, $9.56 so far: **Subject:** docs(handoff): hand off S625 at step 0's failed premise on the empty panel",
  'pushes:',
  'kind: decision',
  'finished: stopped: the brief is still in docs/briefs. Read the handoff. ($9.56, 12 min, peak 159k context)',
].join('\n')
const S625_HANDOFF = [
  '# S625 handoff: stop 6, step 0 finds that an added empty panel does not survive the sort',
  '',
  '**Stop:** 6. The step 0 savor at launch (`/savor launch`) classified one finding as `premise fails`.',
  '',
  '**Question: how long does an empty panel the photographer added last, and what may the sort do to it?**',
].join('\n')
const BRIEFS = 'docs/briefs/kickoff-sitting-'
const S625_AFTERS = {
  [`${BRIEFS}s625-gallery-arrange-doors.md`]: ['S624'],
  [`${BRIEFS}s626-gallery-arrange-page.md`]: ['S625'],
  [`${BRIEFS}s627-gallery-arrange-options.md`]: ['S626'],
}
const S625_STATUS = {
  dispatcher: 927,
  running: [],
  queued: [],
  finished: [
    { entry: 281, brief: `${BRIEFS}s624-gallery-sort.md`, lane: '', status: 0, outcome: 'autopilot: kickoff-sitting-s624-gallery-sort shipped; production is live (run 44101392229). ($70.28, 114 min)', kind: null },
    { entry: 282, brief: `${BRIEFS}s625-gallery-arrange-doors.md`, lane: '', status: 1, outcome: 'autopilot: kickoff-sitting-s625-gallery-arrange-doors stopped: the brief is still in docs/briefs. Read the handoff. ($9.56, 12 min, peak 159k context)', kind: null },
    { entry: 283, brief: `${BRIEFS}s626-gallery-arrange-page.md`, lane: '', status: 1, outcome: 'autopilot: kickoff-sitting-s626-gallery-arrange-page refused: S625 stopped before it shipped.', kind: null },
  ],
}
const S625_END = endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($9.56, 12 min, peak 159k context)', 'decision')
const S625_ENDINGS = [
  ending('kickoff-sitting-s624-gallery-sort', 10, endOf('shipped; production is live (run 44101392229). ($70.28, 114 min)')),
  ending('kickoff-sitting-s625-gallery-arrange-doors', 20, S625_END, {}, S625_PROGRESS),
  ending('kickoff-sitting-s626-gallery-arrange-page', 21, endOf('refused: S625 stopped before it shipped (stopped: the brief is still in docs/briefs. Read the handoff.).', 'run-broke')),
]
/** A red deploy's end, naming deploy run `run`. */
const redEnd = (text: string, run: number) => endOf(text, 'deploy-red', { deploy_run: run })
const heldDeck = (sitting: string, slug: string): Deck => ({ sitting, slug, lane: 'epic', after: '', mode: 'ready' })

test('each live sitting has one state, the root it traces back to, and its waits', async () => {
  const q = (entry: number, slug: string, more: object = {}) => ({ entry, brief: `${BRIEFS}${slug}.md`, lane: '', reason: '', ...more })
  const raw: RawStatus = {
    dispatcher: 1,
    running: [{ entry: 1, brief: `${BRIEFS}s700-run.md`, lane: '', pid: 1, started: '', cost: 0 }],
    queued: [
      q(2, 's701-free', { cause: null }),
      q(3, 's702-paths', { cause: { kind: 'paths', peer: 'kickoff-sitting-s700-run' } }),
      q(4, 's703-decision', { cause: { kind: 'decision', sitting: 'S625' } }),
      q(5, 's704-deploy', { cause: { kind: 'deploy-red', run: 77 } }),
      q(6, 's705-stopped', { cause: null, stop: 'decision' }),
      q(7, 's706-after', { cause: { kind: 'after', waitsOn: 'kickoff-sitting-s707-other' } }),
      // A dispatcher older than the cause field: held through its After: line.
      q(8, 's708-old'),
    ],
    finished: [],
  }
  const afters = { ...S625_AFTERS, [`${BRIEFS}s708-old.md`]: ['S625'], [`${BRIEFS}s709-unqueued.md`]: [], 'docs/briefs/kickoff-528-issue.md': ['S625'] }
  const line = ([s, { state, root, waits }]: [string, SittingState]) => `${s} ${state} ${root ?? '-'} [${waits.join(',')}]`
  expect(Object.entries(sittingsOf({ raw, endings: S625_ENDINGS, afters })).map(line).sort()).toEqual([
    // An issue brief goes by its number, as the deck names it.
    '#528 held S625 [S625]',
    'S625 stuck S625 [S624]',
    // S626's run broke too, but S625 holds it: held outranks stuck.
    'S626 held S625 [S625]',
    'S627 held S625 [S626]',
    'S700 running - []',
    'S701 waiting - []',
    // A paths hold is a wait on the run that holds it, never a hold.
    'S702 waiting - [S700]',
    'S703 held S625 []',
    // A red deploy no stuck sitting names is its own root.
    'S704 held run 77 []',
    'S705 stuck S705 []',
    'S706 waiting - [S707]',
    'S708 held S625 [S625]',
    'S709 unqueued - []',
  ])
})

test("S625's decision stop is one block that holds S626 and S627, which draw only under it", async () => {
  const b = buildBoard(S625_STATUS, new Set([927]), NOW, {
    endings: S625_ENDINGS,
    afters: S625_AFTERS,
    handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': S625_HANDOFF },
    onDeck: [heldDeck('S625', 'gallery-arrange-doors'), heldDeck('S626', 'gallery-arrange-page'), heldDeck('S627', 'gallery-arrange-options'), heldDeck('S640', 'other')],
  })
  expect(b.blocked.length).toBe(1)
  const k = b.blocked[0]
  if (k === undefined) throw new Error('no block')
  // The kind comes from the record's end: status.json has none.
  expect(`${KIND_TAG[k.kind]} ${k.headline}`).toBe(
    '? you S625 asks: how long does an empty panel the photographer added last, and what may the sort do to it?',
  )
  expect(k.why).toBe('savor found a failed premise · nothing pushed · 12m · $9.56')
  expect(k.strip.map(c => `${c.stage}:${c.state}`)).toEqual(['savor:broke', 'cycles:todo', 'push:todo', 'staging:todo', 'prod:todo'])
  // The refused S626 is a hold, never a root of its own.
  expect(k.holds).toEqual([
    { sitting: 'S626', slug: 'gallery-arrange-page', parent: 'S625', after: ['S625'], next: 'machine', isUnqueued: false },
    { sitting: 'S627', slug: 'gallery-arrange-options', parent: 'S626', after: ['S626'], next: 'machine', isUnqueued: true, mode: 'ready' },
  ])
  expect(k.next).toBe('answer in the handoff, then relaunch S625')
  expect(b.onDeck.map(d => d.sitting)).toEqual(['S640'])
  // The refused S626 is stuck with no node, so it stays the machine's. S627 is a held brief that nothing
  // queues, Todd's to queue. Each draws once, under the block.
  expect(drawn(b.tree)).toEqual(['S640 not queued', 'S625 blocked ↑ · holds 2', '└─S626', '  └─S627 not queued'])
  expect(foldSummary('blocked', b)).toBe('1 cause · holds 2 · ? you S625')
  expect(b.recent).toEqual([])
})

test('a relaunched sitting is no longer stuck, and its chain waits in the queue', async () => {
  const raw = {
    ...S625_STATUS,
    queued: [
      { entry: 289, brief: `${BRIEFS}s625-gallery-arrange-doors.md`, lane: '', reason: 'a free slot' },
      { entry: 290, brief: `${BRIEFS}s626-gallery-arrange-page.md`, lane: '', reason: 'S625' },
    ],
  }
  const b = buildBoard(raw, new Set(), NOW, { endings: S625_ENDINGS, afters: S625_AFTERS })
  expect(b.blocked).toEqual([])
})

test("the dispatcher's cause holds a queued entry, and a null cause holds none", async () => {
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: 1,
      running: [],
      queued: [
        { entry: 1, brief: `${BRIEFS}s626-gallery-arrange-page.md`, lane: '', reason: 'S625', cause: { kind: 'decision', sitting: 'S625' } },
        { entry: 2, brief: `${BRIEFS}s640-other.md`, lane: '', reason: 'a free slot', cause: null },
        { entry: 3, brief: `${BRIEFS}s641-migrate.md`, lane: '', reason: 'a deploy newer than run 77', cause: { kind: 'deploy-red', run: 77 } },
      ],
      finished: [],
    }),
  )
  if (raw === null) throw new Error('no status')
  const endings = [
    ending('kickoff-sitting-s625-gallery-arrange-doors', 20, S625_END, {}, S625_PROGRESS),
    ending(
      'kickoff-sitting-s623-gallery-pins',
      30,
      redEnd('shipped; deploy failed (run 77). ($80.79, 140 min)', 77),
      {},
      'bash: npm run push:checked\nkind: deploy-red\nfinished: shipped; deploy failed (run 77). ($80.79, 140 min)',
    ),
  ]
  const b = buildBoard(raw, new Set(), NOW, { endings, afters: S625_AFTERS, deployStages: { '77': 'staging' } })
  expect(b.blocked.map(k => `${k.kind} ${k.sitting} holds ${k.holds.map(h => `${h.sitting}<${h.parent}`).join(',')}`)).toEqual([
    'decision S625 holds S626<S625,S627<S626',
    'deploy-red S623 holds S641<S623',
  ])
  const red = b.blocked[1]
  expect(red?.headline).toBe('Deploy red: S623 never went live')
  expect(red?.strip.map(c => `${c.stage}:${c.state}`)).toEqual(['savor:skip', 'cycles:done', 'push:done', 'staging:broke', 'prod:todo'])
  expect(red?.next).toBe('re-run it if it is a flake, else fix main; the next green deploy clears it and releases the one it holds')
})

test('a red deploy stops being stuck once a later run goes live', async () => {
  const endings = [
    ending('kickoff-sitting-s623-gallery-pins', 30, redEnd('shipped; deploy failed (run 77). ($8.00, 14 min)', 77)),
    ending('kickoff-sitting-s624-gallery-sort', 40, endOf('shipped; production is live (run 78). ($8.00, 14 min)')),
  ]
  const b = buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW, { endings })
  expect(b.blocked).toEqual([])
})

test('a red deploy stops being stuck once a re-run of its own run passes', async () => {
  const endings = [ending('kickoff-sitting-s658-dispatch-holds-on-held-gate', 30, redEnd('shipped; deploy failed (run 77). ($8.00, 14 min)', 77))]
  const raw = { dispatcher: null, running: [], queued: [], finished: [] }
  expect(buildBoard(raw, new Set(), NOW, { endings, deployStages: { '77': 'staging' } }).blocked.map(b => b.sitting)).toEqual(['S658'])
  expect(buildBoard(raw, new Set(), NOW, { endings, deployStages: { '77': DEPLOY_LIVE } }).blocked).toEqual([])
  expect(deployStateOf('success', [])).toBe(DEPLOY_LIVE)
  expect(deployStateOf('failure', ['Deploy to Staging & E2E'])).toBe('staging')
})

// S689's run 44933073127 failed in production, and run 44934802905, shipped by
// hand from an interactive session, went live on main with no autopilot end after it.
test('a red deploy stops being stuck once a newer deploy run on main goes live', async () => {
  const endings = [ending('kickoff-sitting-s689-nav-residues', 30, redEnd('shipped; deploy failed (run 44933073127). ($8.00, 14 min)', 44933073127))]
  const raw = { dispatcher: null, running: [], queued: [], finished: [] }
  const deployStages = { '44933073127': 'prod' }
  const blocked = (liveDeploy: string) => buildBoard(raw, new Set(), NOW, { endings, deployStages, liveDeploy }).blocked.map(b => b.sitting)
  expect(blocked('')).toEqual(['S689'])
  expect(blocked('44933073127')).toEqual(['S689'])
  expect(blocked('44930000000')).toEqual(['S689'])
  expect(blocked('44934802905')).toEqual([])
})

test('recent folds itself while BLOCKED shows, unless set by hand', async () => {
  expect(isFolded('recent', {}, true)).toBe(true)
  expect(isFolded('queued', {}, true)).toBe(false)
  expect(isFolded('recent', { recent: false }, true)).toBe(false)
  expect(isFolded('recent', {}, false)).toBe(false)
  expect(isFolded('blocked', { blocked: true }, true)).toBe(true)
  expect(deployStageOf(['Deploy to Staging & E2E'])).toBe('staging')
  expect(deployStageOf(['Deploy to Cloudflare Workers'])).toBe('prod')
})

test("the pane draws S625's block above a folded recent, and a header press keeps the fold", async ($, on) => {
  const endings = [...S625_ENDINGS, ending('kickoff-sitting-s629-board-blocked-hold', 5, endOf('shipped; production is live (run 9). ($27.48, 72 min)'))]
  const b = buildBoard(S625_STATUS, new Set([927]), NOW, {
    endings,
    afters: S625_AFTERS,
    handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': S625_HANDOFF },
    recent: recentOf(endings, []),
  })
  const { ui, sets } = await mountBoard($, on, b)
  expect((await ui.find({ type: 'Text', text: /^ \? you $/ })) === undefined).toBe(false)
  // The blocked card names the chain once, and the queue card draws it.
  expect(await has(ui, 'holds 2 ‖ S626 → S627, drawn in the queue ↓')).toBe(true)
  expect(await has(ui, '└─‖ S626 gallery-arrange-page')).toBe(true)
  expect(await has(ui, '  └─◇ S627 gallery-arrange-options')).toBe(true)
  expect(await has(ui, '⏸')).toBe(false)
  // Recent folds itself while BLOCKED shows, and keeps its one line.
  expect((await ui.find({ type: 'Text', text: /2 live · last S624/ })) === undefined).toBe(false)
  expect((await ui.findAll({ type: 'Button' })).length).toBe(4)
  await ui.press({ key: 'fold-recent' })
  expect(sets).toEqual([{ recent: false }, { recent: false }])
  await ui.unmount()
})

test('a handoff question reads both the bare and the addressed label', () => {
  expect(handoffQuestion('**Question: how long does an empty panel last?**')).toBe('how long does an empty panel last?')
  expect(
    handoffQuestion("**Question for Todd:** How should the home page's viewer behave when more than one gallery shows all photos?\n\nRule on it."),
  ).toBe("How should the home page's viewer behave when more than one gallery shows all photos?")
  expect(handoffQuestion('**Stop:** 6. No question here.')).toBe('')
})

// The shapes the pane's board and folds atoms are stored under; each moves with its type.
const BOARD_SHAPE = 'board-28'
const FOLDS_SHAPE = 'folds-2'

type Ui = {
  find: (q: { type: string; text?: RegExp }) => Promise<unknown>
  findAll: (q: { type: string }) => Promise<{ text?: string; props?: { color?: string; backgroundColor?: string } }[]>
}

/** Mounts the pane over `b`, `bodyColumns` wide, with `folds` as the folds set by hand, and records each write. */
async function mountBoard($: any, on: any, b: unknown, folds: Record<string, boolean> = {}, bodyColumns = 100) {
  const sets: unknown[] = []
  on('state.get', (_: unknown, e: { key: string }) => ({
    value: { value: e.key === 'board' ? { shape: BOARD_SHAPE, value: b } : { shape: FOLDS_SHAPE, value: folds }, version: 1 },
  }))
  on('state.set', (_: unknown, e: { value?: { value: unknown } }) => {
    sets.push((e.value ?? { value: undefined }).value)
    return { value: { isSet: true, version: 2 } }
  })
  on('store.set', (_: unknown, e: { value: unknown }) => {
    sets.push(e.value)
    return { value: undefined }
  })
  const ui = await $.ui.mount({
    plugin: 'run-board',
    component: 'Pane',
    requestId: 'run-board',
    surface: 'terminal',
    props: { title: 'Autopilot runs', isFocused: true, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} },
  })
  // A shape the pane declines draws the empty state, and every other assertion would read nothing.
  expect(await has(ui, 'no autopilot status yet')).toBe(false)
  return { ui, sets }
}

/** Whether a drawn Text holds `text`, its nested spans joined. */
const has = async (ui: Ui, text: string): Promise<boolean> => (await ui.findAll({ type: 'Text' })).some(t => (t.text ?? '').includes(text))

/** The index of the first drawn Text that holds `text`, in document order, or -1. */
const firstAt = async (ui: Ui, text: string): Promise<number> => (await ui.findAll({ type: 'Text' })).findIndex(t => (t.text ?? '').includes(text))

// S684's stop as the Paper "Now" pane drew it: S684 stopped at step 0's savor
// and holds the nav chain; S692 runs with two queued under it; S650 waits on
// nothing; S695 to S697 are briefs nothing queues.
const S684_BRIEFS: Record<string, string[]> = {
  's684-home-gallery-sections': [],
  's685-layout-gallery-rows': ['S684'],
  's686-dashboard-rail': ['S685'],
  's698-dashboard-frame': ['S686'],
  's687-admin-in-frame': ['S698'],
  's688-account-signed-in': ['S698'],
  's689-nav-addresses': ['S698'],
  's690-nav-overlays': ['S698'],
  's691-nav-words': ['S686', 'S688'],
  's692-design-tokens': [],
  's693-token-export': ['S692'],
  's694-system-catalogue': ['S693'],
  's695-admin-scale': ['S693'],
  's696-state-layers': ['S694', 'S695'],
  's697-admin-tables': ['S694', 'S695'],
  's650-stray-check': [],
}
const S684_AFTERS = Object.fromEntries(Object.entries(S684_BRIEFS).map(([k, v]) => [`${BRIEFS}${k}.md`, v]))
const S684_STATUS = {
  dispatcher: 1,
  running: [{ entry: 300, brief: `${BRIEFS}s692-design-tokens.md`, lane: '1', pid: 11, started: '2026-10-31T16:34:00Z', cost: 10.63 }],
  queued: [
    { entry: 301, brief: `${BRIEFS}s693-token-export.md`, lane: '', reason: 'S692' },
    { entry: 302, brief: `${BRIEFS}s694-system-catalogue.md`, lane: '', reason: 'S693' },
    { entry: 303, brief: `${BRIEFS}s650-stray-check.md`, lane: '', reason: 'a free slot' },
  ],
  finished: [{ entry: 299, brief: `${BRIEFS}s684-home-gallery-sections.md`, lane: '', status: 1, outcome: 'autopilot: stopped', kind: null }],
}
const S684_PROGRESS = [
  'skill: sittings:savor launch /w/docs/briefs/kickoff-sitting-s684-home-gallery-sections.md',
  'skill: commit-skill:commit Stop 6 handoff for S684 (autopilot session 0)',
  "commit: docs(handoff): hand off S684 at step 0's failed premise",
  'pushes:',
  'kind: decision',
  'finished: stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min, peak 150k context)',
].join('\n')
const S684_HANDOFF = [
  '# S684 handoff: stop 6',
  '',
  '**Stop:** 6. The step 0 savor at launch classified one finding as `premise fails`.',
  '',
  "**Question for Todd:** How should the home page's viewer behave when more than one gallery shows all photos?",
].join('\n')
const S684_DECK: Deck[] = [
  ...Object.keys(S684_BRIEFS)
    .filter(k => /s6(8[4-9]|9[01]|98)-/.test(k))
    .map(k => deckOf(`S${k.slice(1, 4)}`, 'ready', S684_BRIEFS[k]?.join(', ') ?? '')),
  deckOf('S695', 'ready', 'S693'),
  deckOf('S696', 'ready', 'S694, S695'),
  deckOf('S697', 'ready', 'S694, S695'),
]
/** S684's board; `launches` is the launch count its record states. */
const s684Board = (extra: Parameters<typeof buildBoard>[3] = {}, launches = 0) =>
  buildBoard(S684_STATUS, new Set([1, 11]), NOW, {
    endings: [
      ending(
        'kickoff-sitting-s684-home-gallery-sections',
        20,
        endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min, peak 150k context)', 'decision'),
        { launches },
        S684_PROGRESS,
      ),
    ],
    afters: S684_AFTERS,
    handoffs: { 'kickoff-sitting-s684-home-gallery-sections': S684_HANDOFF },
    onDeck: S684_DECK,
    cycles: { [`${BRIEFS}s692-design-tokens.md`]: 3 },
    ...extra,
  })

test("S684's held chain draws once, in the queue, under its block and after the free roots", async () => {
  const b = s684Board({ onDeck: [] })
  const rows = b.tree
  expect(drawn(rows)).toEqual([
    'S692',
    '└─S693',
    '  └─S694',
    'S650 a free slot',
    'S684 blocked ↑ · holds 8',
    '└─S685 not queued',
    '  └─S686 not queued',
    '    └─S698 not queued',
    '      ├─S687 not queued',
    '      ├─S688 not queued',
    '      │ └─S691 after S686 · not queued',
    '      ├─S689 not queued',
    '      └─S690 not queued',
  ])
  expect(rows.slice(4).every(r => r.kind !== 'after')).toBe(true)
  // The blocked card's holds are the queue's order, each under the same parent.
  expect(b.blocked[0]?.holds.map(h => `${h.sitting}<${h.parent}`)).toEqual([
    'S685<S684', 'S686<S685', 'S698<S686', 'S687<S698', 'S688<S698', 'S691<S688', 'S689<S698', 'S690<S698',
  ])
  expect(b.blocked[0]?.why).toBe('savor found a failed premise · nothing pushed · 19m · $13.12')
})

test('the pane draws the blocked card first, its chain on one line, and no hold list', async ($, on) => {
  const { ui } = await mountBoard($, on, s684Board())
  expect(await has(ui, 'holds 8 ‖ S685 → S686 → S698 +5, drawn in the queue ↓')).toBe(true)
  expect(await has(ui, '⏸')).toBe(false)
  const you = await firstAt(ui, ' ? you ')
  expect(you >= 0 && you < (await firstAt(ui, 'S692'))).toBe(true)
  await ui.unmount()
})

test('a stop reads in words from the table, a number off it reads stop N, and two numbers join', async () => {
  const whyWith = (stop: string): string =>
    buildBoard(S625_STATUS, new Set(), NOW, {
      endings: S625_ENDINGS,
      afters: S625_AFTERS,
      handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': `# x\n\n${stop}\n` },
    }).blocked[0]?.why ?? ''
  expect(whyWith('No stop line here.')).toBe('step 0 savor · nothing pushed · 12m · $9.56')
  expect(whyWith('**Stop:** 9. Not a stop the rules list.')).toBe('step 0 savor · stop 9 · nothing pushed · 12m · $9.56')
  expect(whyWith('**Stop:** 5 and 6.')).toBe('a come-up-for-air finding and savor found a failed premise · nothing pushed · 12m · $9.56')
})

test('only a line that starts with the marker is a stop line', () => {
  expect(handoffStops('**Stop:** 6.\n\nThe relaunch reads the `**Stop:** <n>.` line again.')).toEqual(['6'])
  expect(handoffStops('**Stop:** 6.\n\nA quoted **Stop:** 7. is prose.')).toEqual(['6'])
})

test('a broken run reads its stop in words, and a split leaves out the stop its headline says', () => {
  const blockOf = (kind: string, stop: string) =>
    buildBoard(S625_STATUS, new Set(), NOW, {
      endings: S625_ENDINGS.map(e =>
        e.text === S625_PROGRESS ? ending(e.base, e.mtimeMs, { ...S625_END, kind }, {}, S625_PROGRESS.replace('kind: decision', `kind: ${kind}`)) : e,
      ),
      afters: S625_AFTERS,
      handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': `# x\n\n${stop}\n` },
    }).blocked[0]
  expect(blockOf('run-broke', '**Stop:** 1. The hook stayed red.')?.why).toBe('the pre-push hook stayed red · nothing pushed · 12m · $9.56')
  expect(blockOf('run-broke', 'No stop line here.')?.why).toBe('stopped: the brief is still in docs/briefs. Read the handoff.')
  const split = blockOf('split', '**Stop:** 7.')
  expect(split?.headline).toBe('S625 is over its size ceiling')
  expect(split?.why).toBe('step 0 savor · nothing pushed · 12m · $9.56')
})

test('a folded queue card with nothing queued names only the holds', () => {
  const b = buildBoard(S625_STATUS, new Set([927]), NOW, {
    endings: S625_ENDINGS,
    afters: S625_AFTERS,
    handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': S625_HANDOFF },
  })
  expect(b.queued).toEqual([])
  expect(foldSummary('queued', b)).toBe('holds 2')
})

test('a ring of After lines inside a block draws each hold once', async () => {
  const raw = {
    dispatcher: 1,
    running: [],
    queued: [
      { entry: 1, brief: `${BRIEFS}s626-gallery-arrange-page.md`, lane: '', reason: 'S625', cause: { kind: 'decision', sitting: 'S625' } },
      { entry: 2, brief: `${BRIEFS}s627-gallery-arrange-options.md`, lane: '', reason: 'S625', cause: { kind: 'decision', sitting: 'S625' } },
    ],
    finished: [],
  }
  const afters = { ...S625_AFTERS, [`${BRIEFS}s626-gallery-arrange-page.md`]: ['S627'], [`${BRIEFS}s627-gallery-arrange-options.md`]: ['S626'] }
  const b = buildBoard(raw, new Set(), NOW, { endings: S625_ENDINGS, afters })
  expect(b.blocked[0]?.holds.map(h => h.sitting).sort()).toEqual(['S626', 'S627'])
  const rows = b.tree.map(r => r.sitting)
  expect(rows.filter(s => s === 'S626').length).toBe(1)
  expect(rows.filter(s => s === 'S627').length).toBe(1)
})

test('a red deploy that holds nothing draws no queue root and no chain line', async ($, on) => {
  const endings = [ending('kickoff-sitting-s658-dispatch-holds-on-held-gate', 30, redEnd('shipped; deploy failed (run 77). ($8.00, 14 min)', 77))]
  const b = buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW, { endings, deployStages: { '77': 'staging' } })
  expect(b.blocked.map(k => k.sitting)).toEqual(['S658'])
  expect(b.tree).toEqual([])
  const { ui } = await mountBoard($, on, b)
  expect(await has(ui, 'blocked ↑')).toBe(false)
  expect(await has(ui, 'drawn in the queue')).toBe(false)
  await ui.unmount()
})

test('the header draws three figures and one spend line, and a running card has no grey last sentence', async ($, on) => {
  const raw = parseStatus(STATUS)
  if (raw === null) throw new Error('status did not parse')
  // The October commit is 11 days back and the only day of spend; the November ones are after now.
  const spends = ledgerSpends(LEDGER)
  const spend = { days: daySums(spends, NOW, '') }
  const b = buildBoard(raw, new Set([5147, 21491]), NOW, { spend, records: { [S300_BRIEF]: S300_READ() } })
  const { ui } = await mountBoard($, on, b)
  expect(await has(ui, `spend ▁▁█${'▁'.repeat(11)}`)).toBe(true)
  expect(await has(ui, '$0 today · $9 14d')).toBe(true)
  expect(await has(ui, '24h')).toBe(false)
  for (const label of ['running', 'queued', 'yours']) expect(await has(ui, label)).toBe(true)
  expect(await has(ui, 'on deck')).toBe(false)
  expect(await has(ui, '$ in flight')).toBe(false)
  expect(await has(ui, 'The archive commit is pushing.')).toBe(false)
  await ui.unmount()
})

test('spend that could not be read draws no spend line', async ($, on) => {
  const raw = parseStatus(STATUS)
  if (raw === null) throw new Error('status did not parse')
  const { ui } = await mountBoard($, on, buildBoard(raw, new Set([5147]), NOW, { spend: null }))
  expect(await has(ui, 'spend ')).toBe(false)
  expect(await has(ui, '14d')).toBe(false)
  expect((await ui.findAll({ type: 'Text' })).some((t: { text?: string }) => /[▁-█]/.test(t.text ?? ''))).toBe(false)
  expect(await has(ui, 'queued')).toBe(true)
  await ui.unmount()
})

/** The colours of every drawn Text whose own text is exactly `text`. */
const coloursOf = async (ui: Ui, text: string): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' })).filter(t => t.text === text).map(t => t.props?.color ?? '')

test('an unqueued brief draws ◇ in text, its joint and cost squares in surface grey, under the queued sitting it names', async ($, on) => {
  const b = s684Board({ cycles: { [`${BRIEFS}s692-design-tokens.md`]: 3, [`${BRIEFS}s695-admin-scale.md`]: 2 } })
  expect(drawn(b.tree).slice(0, 7)).toEqual([
    'S692',
    '└─S693',
    '  ├─S694',
    '  │ ├─S696 after S695 · not queued',
    '  │ └─S697 after S695 · not queued',
    '  └─S695 not queued',
    'S650 a free slot',
  ])
  const { ui } = await mountBoard($, on, b)
  expect(await rowMarks(ui, 'S695')).toEqual([{ glyph: '◇', glyphColor: TEXT, idColor: TEXT }])
  expect(await jointsOf(ui, 'S695')).toEqual([`└─ ${SURFACE2}`])
  expect((await costBox(ui, 'S695 s695')).squares).toEqual([`■■ ${SURFACE2}`])
  // A held brief that nothing queues is Todd's too, and its chain stays yellow.
  expect(await rowMarks(ui, 'S685')).toEqual([{ glyph: '◇', glyphColor: TEXT, idColor: TEXT }])
  expect(await jointsOf(ui, 'S685')).toEqual([`└─ ${YELLOW}`])
  // ON DECK is gone: no card, no fold and no hotkey.
  const buttons: Drawn[] = await ui.findAll({ type: 'Button' })
  expect(buttons.some(x => x.props?.hotkey === 'd')).toBe(false)
  expect(Object.values(FOLD_KEY)).not.toContain('d')
  expect(await has(ui, '▾ on deck')).toBe(false)
  expect(await has(ui, '▸ on deck')).toBe(false)
  await ui.unmount()
})

test('with nothing queued, the queue card draws the unqueued briefs, and its folded summary counts them', async ($, on) => {
  const b = buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW, { onDeck: [deckOf('S800', 'ready', 'S429, S430'), deckOf('S801', 'enrich')] })
  expect(foldSummary('queued', b)).toBe('2 not queued')
  const { ui } = await mountBoard($, on, b)
  expect(await has(ui, '▾ queued')).toBe(true)
  // A wait that has shipped draws no wait.
  expect(drawn(b.tree)).toEqual(['S800 not queued', 'S801 needs a decision pass'])
  expect(await has(ui, 'needs a decision pass')).toBe(true)
  await ui.unmount()
})

// The Proposed pane's ten recent runs, newest first: minutes and cost.
const PROPOSED_RECENT: [string, number, number][] = [
  ['S682', 73, 22.4],
  ['S683', 99, 34.4],
  ['S680', 107, 38.4],
  ['S677', 297, 22.4],
  ['S678', 55, 29.4],
  ['S676', 117, 24.4],
  ['S679', 39, 19.4],
  ['S681', 32, 14.4],
  ['S675', 34, 17.4],
  ['S674', 39, 15.4],
]
const HOUR = 3600000
const endedOf = (rows: [string, number | null, number | null][]): Ended[] =>
  rows.map(([sitting, minutes, usd], i) => ({
    sitting,
    slug: sitting.toLowerCase(),
    lane: '',
    detail: '',
    minutes,
    usd,
    endedMs: NOW - ((i + 1) * 12 * HOUR) / rows.length,
    split: null,
    plan: 'unread',
    cycles: 0,
    phaseMs: {},
  }))
const recentBoard = (recent: Ended[], extra: Parameters<typeof buildBoard>[3] = {}) =>
  buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW, { recent, ...extra })

test('recent ends in a totals row: count, span, median, total time and the unrounded spend', async ($, on) => {
  const { ui } = await mountBoard($, on, recentBoard(endedOf(PROPOSED_RECENT)))
  expect(await has(ui, '10 live in 12h · median 1h04m')).toBe(true)
  expect(await has(ui, '14h52m')).toBe(true)
  // The rows round to $234; the total sums the unrounded costs, then rounds.
  expect(await coloursOf(ui, '$238')).toEqual(['#cad3f5'])
  expect(await has(ui, '$22.40')).toBe(false)
  expect(await has(ui, '$22')).toBe(true)
  // Over twice the median draws peach; S676's 1h57m is under it.
  expect(await coloursOf(ui, '4h57m')).toEqual(['#f5a97f'])
  expect(await coloursOf(ui, '1h57m')).toEqual(['#939ab7'])
  await ui.unmount()
})

test('a total wider than the rows widens its column, so the rows line up under it', async ($, on) => {
  const long = endedOf(PROPOSED_RECENT.map(([s]) => [s, 600, 1100] as [string, number, number]))
  const { ui } = await mountBoard($, on, recentBoard(long))
  const texts = (await (ui as Ui).findAll({ type: 'Text' })).map(t => t.text ?? '')
  expect(texts).toContain('100h00m')
  expect(texts).toContain(' 10h00m')
  expect(texts).toContain(' $11,000')
  expect(texts).toContain('  $1,100')
  await ui.unmount()
})

test('a run with no totals counts, and moves no median or sum', async ($, on) => {
  const eleven = endedOf([...PROPOSED_RECENT, ['S673', null, null]])
  const { ui } = await mountBoard($, on, recentBoard(eleven))
  expect(await has(ui, '11 live in 12h · median 1h04m')).toBe(true)
  expect(await has(ui, '14h52m')).toBe(true)
  expect(await has(ui, '$238')).toBe(true)
  await ui.unmount()
})


// A progress file as S699's launcher writes it: an `at:` line above each write.
const T0 = Date.parse('2026-10-31T10:00:00Z')
const stamped = (rows: readonly [number, string][]): string =>
  rows.flatMap(([minute, line]) => [`at: ${new Date(T0 + minute * 60000).toISOString().replace(/\.000Z$/, 'Z')}`, line]).join('\n')

test('each line takes the time of the nearest at line above it', () => {
  const text = `commit: before any stamp\n${stamped([[0, 'slot: 1'], [5, 'skill: simplify x']])}\nbash: under the last stamp`
  expect(lineTimes(text)).toEqual([null, T0, T0, T0 + 300000, T0 + 300000, T0 + 300000])
})

test("a run's split milliseconds round to six cells by largest remainder, ties to the earlier phase", () => {
  expect(splitCells({ savor: 10 * 60000, cycles: 40 * 60000, ship: 10 * 60000 })).toEqual({ savor: 1, cycles: 4, ship: 1 })
  // 7m, 46m and 7m give 0.7, 4.6 and 0.7 cells.
  expect(splitCells({ savor: 7 * 60000, cycles: 46 * 60000, ship: 7 * 60000 })).toEqual({ savor: 1, cycles: 4, ship: 1 })
  // Three even thirds: the earlier phases take the ties.
  expect(splitCells({ savor: 1, cycles: 1, ship: 1 })).toEqual({ savor: 2, cycles: 2, ship: 2 })
  expect(splitCells({ savor: 0, cycles: 0, ship: 0 })).toBe(null)
  expect(splitCells(null)).toBe(null)
})

// RECENT with one run per figure, each spending that many minutes in cycle 1.
const recentWithCycles = (minutes: number[]): Ended[] =>
  endedOf(minutes.map((_, i): [string, number, number] => [`S60${i}`, 60, 10])).map((d, i) => ({
    ...d,
    phaseMs: { 'cycle 1': (minutes[i] ?? 0) * 60000 },
  }))
// S692 started 16:34, and its record opened cycle 1 at 16:40.
const phaseClockBoard = (recent: Ended[]) =>
  buildBoard(S684_STATUS, new Set([1, 11]), NOW, {
    cycles: { [`${BRIEFS}s692-design-tokens.md`]: 3 },
    recent,
    records: { [`${BRIEFS}s692-design-tokens.md`]: runRead({ phases: phasesAt(3, 0), phase_since: '2026-10-31T16:40:00Z', note: null }) },
  })

test("the running card's header reads total · cost, and the lit label the phase time, peach under its median", async ($, on) => {
  const { ui } = await mountBoard($, on, phaseClockBoard(recentWithCycles([12, 20, 30])))
  expect(await coloursOf(ui, '9m')).toEqual(['#f5a97f'])
  expect(await headerFigures(ui)).toEqual(['15m · $10.63'])
  // The total and the cost draw alike; only the phase time carries a tint.
  expect(await coloursOf(ui, '15m')).toEqual(['#cad3f5'])
  expect(await coloursOf(ui, '$10.63')).toEqual(['#cad3f5'])
  await ui.unmount()
})

test("the time in phase turns red past the phase's median", async ($, on) => {
  const { ui } = await mountBoard($, on, phaseClockBoard(recentWithCycles([4, 6, 8])))
  expect(await coloursOf(ui, '9m')).toEqual(['#ed8796'])
  await ui.unmount()
})

test('with no recent run timing the phase, the time in phase stays peach', async ($, on) => {
  const { ui } = await mountBoard($, on, phaseClockBoard([]))
  expect(await coloursOf(ui, '9m')).toEqual(['#f5a97f'])
  await ui.unmount()
})

test('recent draws each run as a phase split, and a file with no times as the grey baseline', async ($, on) => {
  const live = endOf('shipped; production is live (run 1). ($22.40, 60 min)')
  // 10m of savor, 40m of cycles and 10m of ship, as a record states them; a record with no split draws the baseline.
  const files = [
    ending('kickoff-sitting-s682-dom-wait-quiet', NOW - 2 * HOUR, live, { phase_split: { savor: 600000, cycles: 2400000, ship: 600000 } }),
    ending('kickoff-sitting-s683-doc-tests-read-map', NOW - 3 * HOUR, live),
  ]
  const recent = recentOf(files, [])
  expect(recent.map(d => d.split)).toEqual([{ savor: 1, cycles: 4, ship: 1 }, null])
  const { ui } = await mountBoard($, on, recentBoard(recent))
  // Savor lavender, cycles green, ship blue; the legend in the card head names them.
  expect(await coloursOf(ui, '⣿')).toEqual(['#b7bdf8', '#8aadf4'])
  expect(await coloursOf(ui, '⣿⣿⣿⣿')).toEqual(['#a6da95'])
  expect(await coloursOf(ui, '⣀⣀⣀⣀⣀⣀')).toEqual(['#494d64'])
  expect(await has(ui, '▪ savor ▪ cycles ▪ ship')).toBe(true)
  await ui.unmount()
})

// The plan and build costs plan-costs.mjs prints, the board's stub answer:
// `node scripts/plan-costs.mjs ledger.jsonl` printed PLAN_COSTS_STDOUT in a scratch
// repository over S682's plan commits at $4 and $2, S683's at $40, and S958's
// build commit at $8 and build ship overhead at $4.
const PLAN_COSTS_STDOUT = '{"plan":{"S682":6,"S683":40},"build":{"S958":12}}\n'
const PLAN_COSTS: Record<string, number> = JSON.parse(PLAN_COSTS_STDOUT).plan
/** RECENT's rows with their plan costs as recentRows sets them from PLAN_COSTS. */
const planned = (recent: Ended[]): Ended[] => recent.map(d => ({ ...d, plan: PLAN_COSTS[d.sitting] ?? 'none' }))
/** Whether argv runs the main checkout's plan-costs.mjs. */
const isPlanCosts = (argv: readonly string[]): boolean => argv[0] === 'node' && (argv[1] ?? '').endsWith('/scripts/plan-costs.mjs')
// The sha a stub answers for `origin/main`.
const MAIN_SHA = 'c0ffee'.padEnd(40, '0')
// Ledger lines, which the spend sparkline reads.
const PLAN_LEDGER = [
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T08:00:00Z', phase: 'plan', sitting: 682, cost: { usd: 4 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T08:10:00Z', phase: 'plan', sitting: 682, cost: { usd: 2 } }),
  JSON.stringify({ kind: 'session', ts: '2026-10-31T08:20:00Z', phase: 'plan', sitting: 682, cost: { usd: 1 } }),
  JSON.stringify({ kind: 'ship', ts: '2026-10-31T08:30:00Z', phase: 'plan', sitting: 682, overhead: { usd: 3 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T09:00:00Z', sitting: 682, cost: { usd: 9 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T09:10:00Z', phase: 'plan', sitting: '682', cost: { usd: 5 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T09:20:00Z', phase: 'plan', sitting: 683, cost: { usd: 40 } }),
].join('\n')

test('recent draws each run its plan cost, dim, bright past the build cost, and +— with none', async ($, on) => {
  const recent = planned(endedOf(PROPOSED_RECENT.slice(0, 3)))
  const { ui } = await mountBoard($, on, recentBoard(recent))
  expect(await coloursOf(ui, '+$6')).toEqual(['#8087a2'])
  // S683's plan cost passes its $34 build.
  expect(await coloursOf(ui, '+$40')).toEqual(['#cad3f5'])
  expect(await coloursOf(ui, '+—')).toEqual(['#5b6078'])
  expect(await has(ui, '+ $46 plan')).toBe(true)
  await ui.unmount()
})

test('a ledger that could not be read draws no plan cell and no plan total', async ($, on) => {
  const { ui } = await mountBoard($, on, recentBoard(endedOf(PROPOSED_RECENT.slice(0, 3)), { plans: null }))
  expect(await has(ui, '+$')).toBe(false)
  expect(await has(ui, '+—')).toBe(false)
  expect(await has(ui, 'plan')).toBe(false)
  await ui.unmount()
})

const LONG_SLUG = 'a-slug-much-longer-than-the-old-cut-point-for-names'
const longSlugBoard = () => recentBoard(endedOf([['S682', 73, 22.4]]).map(d => ({ ...d, slug: LONG_SLUG })))

test('a recent slug draws whole where the pane is wide', async ($, on) => {
  const { ui } = await mountBoard($, on, longSlugBoard(), {}, 100)
  expect(await has(ui, `S682 ${LONG_SLUG}`)).toBe(true)
  await ui.unmount()
})

test('a recent slug is cut where the pane is narrow', async ($, on) => {
  const { ui } = await mountBoard($, on, longSlugBoard(), {}, 50)
  expect(await has(ui, LONG_SLUG)).toBe(false)
  expect(await has(ui, 'S682 a-slug')).toBe(true)
  expect(await has(ui, '…')).toBe(true)
  await ui.unmount()
})

// S684's plan commits, $11.36, and a plan ship and a plan session that name it.
const S684_RUN = 'kickoff-sitting-s684-home-gallery-sections'

test('the blocked why-line gives the plan cost and which launch stopped', async ($, on) => {
  const plans = { S684: 11.36 }
  const once = s684Board({ plans }, 1)
  expect(historyTag(once.blocked[0] ?? { plan: 'unread', launches: null })).toBe('+$11.36 plan · 1st launch')
  const { ui } = await mountBoard($, on, once)
  expect(await has(ui, '$13.12 +$11.36 plan · 1st launch')).toBe(true)
  await ui.unmount()
  // The second launch emptied the progress file; the record counts both launches.
  const twice = s684Board({ plans }, 2)
  expect(historyTag(twice.blocked[0] ?? { plan: 'unread', launches: null })).toBe('+$11.36 plan · 2nd launch')
  // A record of no launch gives no launch tag; no plan commit gives no plan tag.
  expect(historyTag(s684Board({ plans: {} }).blocked[0] ?? { plan: 'unread', launches: null })).toBe('')
})

const SPLIT_BRIEFS = [
  { path: `${BRIEFS}s686-dashboard-rail.md`, text: briefWith('# S686\n\nAfter: S685\n\n## a', { after: ['S685'] }) },
  { path: `${BRIEFS}s690-nav-overlays.md`, text: briefWith('# S690\n\nSplit from: S686\nAfter: S698\n\n## a\nSplit from: S1', { after: ['S698'], split_from: ['S686'] }) },
]
const SITTINGS_JSON = JSON.stringify({ floor: 60, claims: { s700: { slug: 'x', record: { split_from: ['s686', 's690'] } }, s650: { slug: 'y', record: { cards: [] } } } })

test("a split parent's queue row reads how many briefs were split from it", async ($, on) => {
  const headed = SPLIT_BRIEFS.map(b => ({ path: b.path, header: factsFor([b.text]).header }))
  const splits = splitCounts(headed, sittingsClaims(SITTINGS_JSON))
  expect(splits).toEqual({ S686: 2, S690: 1 })
  // A sittings.json that does not parse counts only the live briefs.
  expect(splitCounts(headed, sittingsClaims('{"claims": '))).toEqual({ S686: 1 })
  const raw = { dispatcher: 1, running: [], queued: [{ entry: 1, brief: `${BRIEFS}s686-dashboard-rail.md`, lane: '', reason: 'a free slot', cause: null }], finished: [] }
  const { ui } = await mountBoard($, on, buildBoard(raw, new Set([1]), NOW, { splits }))
  expect(await has(ui, 'S686 dashboard-rail split ×2')).toBe(true)
  await ui.unmount()
})

// The timeline at NOW: slot 1 ran S677 from 9h back to 7h back and runs S692
// since 30m back; slot 2 sat idle 3h, then ran S683, then S684, which stopped
// for a decision 19m back. S693 waits on S692, S695 on nothing, and S700 on a
// red deploy; S684 holds S685 and S686.
const MIN = 60000
const iso = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const stampedAt = (rows: readonly [number, string][]): string => rows.flatMap(([ms, line]) => [`at: ${iso(ms)}`, line]).join('\n')
const LIVE_OUTCOME = 'shipped; production is live (run 1). ($20.00, 60 min)'
const TL_STATUS = JSON.stringify({
  dispatcher: 1,
  running: [
    { entry: 300, brief: `${BRIEFS}s692-design-tokens.md`, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 5, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null },
  ],
  queued: [
    { entry: 301, brief: `${BRIEFS}s693-token-export.md`, lane: '', reason: 'S692', cause: null },
    { entry: 302, brief: `${BRIEFS}s695-admin-scale.md`, lane: '', reason: 'a free slot', cause: null },
    { entry: 303, brief: `${BRIEFS}s700-board-round-one.md`, lane: '', reason: 'run 77', cause: { kind: 'deploy-red', run: 77 } },
  ],
  finished: [
    { entry: 290, brief: `${BRIEFS}s677-drafts.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1, slot_taken: iso(NOW - 9 * HOUR), slot_released: iso(NOW - 7 * HOUR) },
    { entry: 295, brief: `${BRIEFS}s683-doc-tests.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 2, slot_taken: iso(NOW - 5 * HOUR), slot_released: iso(NOW - 3 * HOUR) },
  ],
})
const TL_AFTERS: Record<string, string[]> = {
  [`${BRIEFS}s684-home-gallery-sections.md`]: [],
  [`${BRIEFS}s685-layout-gallery-rows.md`]: ['S684'],
  [`${BRIEFS}s686-dashboard-rail.md`]: ['S685'],
  [`${BRIEFS}s692-design-tokens.md`]: [],
  [`${BRIEFS}s693-token-export.md`]: ['S692'],
  [`${BRIEFS}s695-admin-scale.md`]: [],
  [`${BRIEFS}s700-board-round-one.md`]: [],
}
// `kind:` and `finished:` share one stamp.
const S684_STOP = [
  stampedAt([
    [NOW - 40 * MIN, 'slot: 2'],
    [NOW - 40 * MIN, 'skill: sittings:savor launch /w/docs/briefs/kickoff-sitting-s684-home-gallery-sections.md'],
    [NOW - 19 * MIN, 'kind: decision'],
  ]),
  'finished: stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min)',
].join('\n')
/** S684's stop as its record states it: one launch on slot 2, from 40m back to its stop 19m back. */
const S684_ENDING = () =>
  ending(
    S684_RUN,
    NOW - 19 * MIN,
    endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min)', 'decision'),
    { launch_spans: [spanAt(2, -40, -19, false)] },
    S684_STOP,
  )
const tlBoard = (recent: Ended[] = endedOf(PROPOSED_RECENT)) => {
  const raw = parseStatus(TL_STATUS)
  if (raw === null) throw new Error('status did not parse')
  return buildBoard(raw, new Set([1, 11]), NOW, {
    recent,
    afters: TL_AFTERS,
    endings: [S684_ENDING()],
    utcOffset: '-0500',
  })
}
const barsOf = (b: ReturnType<typeof buildBoard>, slot: number): string[] =>
  (b.timeline.slots.find(l => l.slot === slot)?.bars ?? []).map(
    x => `${x.sitting} ${x.tone} ${(x.startMs - NOW) / MIN}..${(x.endMs - NOW) / MIN}${x.liveEndMs === x.endMs ? '' : ` live to ${(x.liveEndMs - NOW) / MIN}`}`,
  )

test('the timeline spans each slot from 8h back to 6h ahead: past runs, the run in flight, then the queue by its waits', () => {
  const b = tlBoard()
  expect([b.timeline.startMs, b.timeline.endMs]).toEqual([NOW - TIMELINE_BACK_MS, NOW + TIMELINE_AHEAD_MS])
  expect(b.timeline.slots.map(l => l.slot)).toEqual([1, 2])
  // S692 runs green to now and peach to its median end; S693 waits for that end on slot 1.
  expect(barsOf(b, 1)).toEqual(['S677 live -540..-420', 'S692 running -30..34 live to 0', 'S693 queued 34..98'])
  // S695 waits on nothing, so it takes the slot free at now.
  expect(barsOf(b, 2)).toEqual(['S683 live -300..-180', 'S684 stopped -40..-19', 'S695 queued 0..64'])
  expect(b.timeline.you).toEqual({ sitting: 'S684 ? 19m', tone: 'stopped', startMs: NOW - 19 * MIN, endMs: NOW, liveEndMs: NOW, isOverMedian: false })
  // S685 and S686 under BLOCKED, and S700 held by its cause, at the 1h04m median.
  expect(b.timeline.held).toEqual({ label: '3 held · ~3h12m', count: 3, ms: 192 * MIN })
  expect(b.timeline.hours.map(h => h.label)).toEqual(['4a', '6a', '8a', '10a', '12p', '2p', '4p'])
})

test('with RECENT empty there is no median: no projected bar, and held reads its count alone', () => {
  const b = tlBoard([])
  expect(barsOf(b, 1)).toEqual(['S677 live -540..-420', 'S692 running -30..0'])
  expect(barsOf(b, 2)).toEqual(['S683 live -300..-180', 'S684 stopped -40..-19'])
  expect(b.timeline.held).toEqual({ label: '3 held', count: 3, ms: null })
})

test('the timeline projects a queued entry after the sitting it waits on, whatever their entry order, and a path-held entry after the run that holds it', () => {
  // S701 waits on S702, which the dispatcher queued later and holds off S692's paths.
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: 1,
      running: [
        { entry: 300, brief: `${BRIEFS}s692-design-tokens.md`, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 5, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null },
      ],
      queued: [
        { entry: 401, brief: `${BRIEFS}s701-rail-rows.md`, lane: '', reason: 'S702', cause: { kind: 'after', waits_on: 'S702' } },
        { entry: 402, brief: `${BRIEFS}s702-button-affordance.md`, lane: '', reason: 'kickoff-sitting-s692-design-tokens in slot 1: both touch src/a.ts', cause: { kind: 'paths', peer: 'kickoff-sitting-s692-design-tokens', path: 'src/a.ts' } },
      ],
      finished: [
        { entry: 295, brief: `${BRIEFS}s683-doc-tests.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 2, slot_taken: iso(NOW - 5 * HOUR), slot_released: iso(NOW - 3 * HOUR) },
      ],
    }),
  )
  if (raw === null) throw new Error('status did not parse')
  const b = buildBoard(raw, new Set([11]), NOW, {
    recent: endedOf(PROPOSED_RECENT),
    afters: { [`${BRIEFS}s701-rail-rows.md`]: ['S702'], [`${BRIEFS}s702-button-affordance.md`]: [] },
    utcOffset: '-0500',
  })
  // S702 starts when S692's median end frees its paths, though slot 2 is free now; S701 follows S702.
  expect(barsOf(b, 1)).toEqual(['S692 running -30..34 live to 0', 'S702 queued 34..98', 'S701 queued 98..162'])
  expect(barsOf(b, 2)).toEqual(['S683 live -300..-180'])
  expect(b.timeline.held.count).toBe(0)
})

test('a first entry with the highest number takes the earliest projected bar, and a status with no first field goes by number', () => {
  const barsWith = (first: object): string[] => {
    const raw = parseStatus(
      JSON.stringify({
        dispatcher: 1,
        running: [{ entry: 1, brief: `${BRIEFS}s9000-run.md`, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 5, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null }],
        queued: [
          { entry: 2, brief: `${BRIEFS}s9001-a.md`, lane: '', reason: 'a free slot', cause: null },
          { entry: 3, brief: `${BRIEFS}s9002-b.md`, lane: '', reason: 'a free slot', cause: null, ...first },
        ],
        finished: [],
      }),
    )
    if (raw === null) throw new Error('status did not parse')
    return barsOf(buildBoard(raw, new Set([11]), NOW, { recent: endedOf(PROPOSED_RECENT), utcOffset: '-0500' }), 1)
  }
  expect(barsWith({ first: true })).toEqual(['S9000 running -30..34 live to 0', 'S9002 queued 34..98', 'S9001 queued 98..162'])
  expect(barsWith({})).toEqual(['S9000 running -30..34 live to 0', 'S9001 queued 34..98', 'S9002 queued 98..162'])
})

test('a run reads its slot from its record, else its stamped slot line, else the lowest slot free over its span', () => {
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: null,
      running: [],
      queued: [],
      finished: [
        { entry: 1, brief: `${BRIEFS}s677-drafts.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1, slot_taken: iso(NOW - 9 * HOUR), slot_released: iso(NOW - 7 * HOUR) },
        // The lane is not the slot.
        { entry: 2, brief: `${BRIEFS}s688-account.md`, lane: '2', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) },
        // A record whose slot fields are null draws nothing of its own.
        { entry: 3, brief: `${BRIEFS}s679-null-slot.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: null, slot_taken: null, slot_released: null },
      ],
    }),
  )
  if (raw === null) throw new Error('status did not parse')
  const done = 'finished: shipped; production is live (run 1). ($9.00, 40 min)'
  const live = endOf(done.slice('finished: '.length))
  const endings = [
    // The status record takes the span its stamp matches, so S677 draws once.
    ending('kickoff-sitting-s677-drafts', NOW - 7 * HOUR, live, { launch_spans: [spanAt(1, -540 + 0.05, -420)] }, stampedAt([[NOW - 9 * HOUR + 3000, 'slot: 1'], [NOW - 7 * HOUR, done]])),
    // The finished list no longer holds S681: its record's span places it.
    ending(
      'kickoff-sitting-s681-dropped',
      NOW - 290 * MIN,
      live,
      { launch_spans: [spanAt(2, -360, -300)] },
      stampedAt([[NOW - 6 * HOUR, 'slot: 2'], [NOW - 5 * HOUR, 'landed: a..b'], [NOW - 290 * MIN, done]]),
    ),
    // Neither: slot 1 holds S677 then, so slot 2 takes it.
    ending('kickoff-sitting-s679-null-slot', NOW - 430 * MIN, live, { launch_spans: [spanAt(null, -470, -430)] }, stampedAt([[NOW - 470 * MIN, 'slot: none'], [NOW - 430 * MIN, done]])),
    // Neither, and no slot is free over its span: not drawn.
    ending('kickoff-sitting-s678-no-room', NOW - 440 * MIN, live, {}, stampedAt([[NOW - 460 * MIN, 'skill: simplify x'], [NOW - 440 * MIN, done]])),
  ]
  const b = buildBoard(raw, new Set(), NOW, { endings, afters: {} })
  expect(barsOf(b, 1)).toEqual(['S677 live -540..-420', 'S688 live -120..-60'])
  expect(barsOf(b, 2)).toEqual(['S679 live -470..-430', 'S681 live -360..-300'])
})

test('a slot past the most a dispatcher runs reads as no slot, on a record and on a stamped line', () => {
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: null,
      running: [],
      queued: [],
      finished: [{ entry: 1, brief: `${BRIEFS}s677-drafts.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1e21, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) }],
    }),
  )
  if (raw === null) throw new Error('status did not parse')
  const done = 'finished: shipped; production is live (run 1). ($9.00, 40 min)'
  const endings = [ending('kickoff-sitting-s681-dropped', NOW - 5 * HOUR, endOf(done.slice('finished: '.length)), { launch_spans: [spanAt(99999999, -360, -300)] })]
  const b = buildBoard(raw, new Set(), NOW, { endings, afters: {} })
  expect(b.timeline.slots.map(l => l.slot)).toEqual([1])
})

const MANTLE = '#1e2030'
const GREEN = '#a6da95'
const IDLE = '#494d64'
/** The drawn rows of the timeline: the axis, then each slot, `you` and `held`, by their first word, past the label's own span. */
const rowsOf = async (ui: Ui): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' }))
    .map(t => t.text ?? '')
    .filter(t => t.length > 7 && (/^(slot \d+|you|held) /.test(t) || /^ {7}[ \d]*\d+[ap]( |$)/.test(t)))

test('the timeline card draws each lane in braille under the hour labels, with names inside their bars', async ($, on) => {
  const { ui } = await mountBoard($, on, tlBoard())
  const rows = await rowsOf(ui)
  const row = (name: string): string => rows.find(r => r.startsWith(`${name} `)) ?? ''
  // A slot's names are their last two digits.
  expect(row('slot 1')).toContain('◂ 77')
  expect(row('slot 1')).toContain('92')
  expect(row('slot 1')).toContain('93')
  expect(row('slot 1')).not.toContain('S6')
  // Slot 2 sits idle for 3h, a faint track, before S683.
  expect(row('slot 2')).toMatch(/^slot 2 ⣀{15,}⣿/)
  expect(row('slot 2')).toContain('83')
  expect(row('you')).toContain('S684 ? 19m')
  expect(row('held')).toContain('3 held · ~3h12m')
  // A name inside its bar is mantle on the bar's colour.
  const texts = await (ui as Ui).findAll({ type: 'Text' })
  expect(texts.filter(t => t.text === '92' && t.props?.backgroundColor !== undefined).map(t => [t.props?.color, t.props?.backgroundColor])).toEqual([[MANTLE, GREEN]])
  // Slot 2's idle span, longer than any phase block or RECENT's baseline.
  const idle = texts.filter(t => /^⣀{15,}$/.test(t.text ?? ''))
  expect(idle.length > 0 && idle.every(t => t.props?.color === IDLE)).toBe(true)
  await ui.unmount()
})

test("every run keeps its name, and a finished run's name never reaches the now-line", () => {
  // 84 cells over 14h: 10 minutes a cell, so now is cell 48.
  const t = { ...tlBoard([]).timeline, startMs: NOW - TIMELINE_BACK_MS, endMs: NOW + TIMELINE_AHEAD_MS, nowMs: NOW }
  const ran = (from: number, to: number, tone: 'live' | 'stopped' | 'running' = 'live') => ({
    sitting: 'S915', tone, startMs: NOW + from * MIN, endMs: NOW + to * MIN, liveEndMs: NOW + to * MIN, isOverMedian: false,
  })
  const rows = (bars: ReturnType<typeof ran>[]) => laneRows(t, bars, 84, true).map(r => r.map(c => c.ch).join(''))
  const drawn = (bars: ReturnType<typeof ran>[]) => rows(bars)[0] ?? ''
  // Two digits fit the bar of a 20-minute run.
  expect(drawn([ran(-50, -30)])).toMatch(/^⣀{43}15⣀{3}│/)
  // Too short for its name, with room before now: the name follows the bar.
  expect(drawn([ran(-120, -110)])).toMatch(/⣀15⣀+│/)
  // The name would cross now, so it leads the bar, and the now-line draws.
  for (const tone of ['live', 'stopped'] as const) {
    const row = drawn([ran(-20, -10, tone)])
    expect(row.indexOf('15')).toBe(43)
    expect(row[48]).toBe('│')
  }
  // No room on either side: the name goes under its bar, still left of now.
  const tight = rows([{ ...ran(-80, -20), sitting: 'S911' }, ran(-20, -10)])
  expect(tight.length).toBe(2)
  expect(tight[0]?.[48]).toBe('│')
  expect(tight[1]?.indexOf('15')).toBe(46)
  expect(tight[1]?.[48]).toBe('│')
  // Two names that would touch under the lane take a row each.
  const crowd = rows([ran(-40, -30), { ...ran(-30, -20), sitting: 'S916' }, { ...ran(-20, -10), sitting: 'S917' }])
  expect(crowd.length).toBe(3)
  for (const name of ['15', '16', '17']) expect(crowd.join('\n')).toContain(name)
  // A run in flight keeps its name past now.
  expect(drawn([ran(-10, 0, 'running')]).indexOf('15')).toBeGreaterThan(47)
})

test('at a narrow pane every timeline row is as long as the axis row', async ($, on) => {
  const { ui } = await mountBoard($, on, tlBoard(), {}, 61)
  const rows = await rowsOf(ui)
  expect(rows.length).toBe(5)
  expect(rows.map(r => r.length)).toEqual(rows.map(() => 61 - 4))
  await ui.unmount()
})

test('the timeline card sits under BLOCKED and above the running cards, reads t: ▾ timeline, and t folds it', async ($, on) => {
  const b = tlBoard()
  const { ui, sets } = await mountBoard($, on, b, { recent: false })
  const texts = (await (ui as Ui).findAll({ type: 'Text' })).map(t => t.text ?? '')
  // The card heads in order: BLOCKED, then the timeline, then the rest.
  const heads = texts.filter(t => /^[▾▸] /.test(t))
  expect(b.blocked.length > 0).toBe(true)
  expect(heads.slice(0, 2)).toEqual(['▾ blocked', '▾ timeline'])
  const head = texts.indexOf('▾ timeline')
  // The running card's sitting draws after the timeline's now-line and before the next card head.
  const nowLine = texts.findIndex((t, i) => i > head && t.trimStart() === 'now')
  const running = texts.findIndex((t, i) => i > nowLine && t === 'S692')
  const next = texts.findIndex((t, i) => i > head && /^[▾▸] /.test(t))
  expect(nowLine > head && running > nowLine && running < next).toBe(true)
  // A plain Button draws its hotkey, a colon, then its label: `t: ▾ timeline`.
  const buttons: { text?: string; props?: { hotkey?: string; plain?: boolean } }[] = await ui.findAll({ type: 'Button' })
  expect(buttons.filter(x => x.text === '▾ timeline').map(x => [x.props?.hotkey, x.props?.plain])).toEqual([['t', true]])
  await ui.press({ key: 'fold-timeline' })
  expect(sets[0]).toEqual({ recent: false, timeline: true })
  await ui.unmount()
})

test('a folded timeline keeps one line: what holds each slot now, and the held count', async ($, on) => {
  const b = tlBoard()
  expect(foldSummary('timeline', b)).toBe('slot 1 S692 · slot 2 idle · 3 held')
  const { ui } = await mountBoard($, on, b, { timeline: true })
  expect(await has(ui, 'S684 ? 19m')).toBe(false)
  expect(await has(ui, '▸ timeline')).toBe(true)
  expect(await has(ui, 'slot 1 S692 · slot 2 idle · 3 held')).toBe(true)
  await ui.unmount()
})

test('the timeline does not fold itself while BLOCKED shows', () => {
  expect(isFolded('timeline', {}, true)).toBe(false)
})

// One poll over a home whose files and commands the test answers by path and argv.
const HOME = '/h'
const LOGS = `${HOME}/Library/Logs/shootsfilm-autopilot`
// status.json's `sources` on the machine the defaults name; DEFAULT_STATUS heads every poll fixture's status.json.
const DEFAULT_SOURCES = { main: `${HOME}/Desktop/apps/shootsfilm`, log_dir: LOGS, archloop_log_dir: `${HOME}/Library/Logs/shootsfilm-archloop` }
const DEFAULT_STATUS = { version: 1, sources: DEFAULT_SOURCES }
// The main checkout's scripts directory as a poll lists it: the owner is there, so --print runs.
const OWNER_LISTING = { value: [{ name: 'run-status.mjs', kind: 'file' as const, size: 1, mtimeMs: NOW, isLink: false }] }
const POLL_FILES: Record<string, string> = {
  [`${LOGS}/status.json`]: JSON.stringify({ ...DEFAULT_STATUS, dispatcher: 1, running: [], queued: [], finished: [] }),
  [`${LOGS}/kickoff-sitting-s682-dom-wait-quiet.progress`]: stampedAt([[NOW - 3 * HOUR, 'slot: 1'], [NOW - 2 * HOUR, 'finished: shipped; production is live (run 1). ($22.40, 60 min)']]),
  [`${LOGS}/kickoff-sitting-s681-dropped.progress`]: stampedAt([[NOW - 6 * HOUR, 'slot: 2'], [NOW - 5 * HOUR, 'finished: shipped; production is live (run 2). ($9.00, 60 min)']]),
  [`${LOGS}/${S684_RUN}.progress`]: S684_STOP,
  [`${LOGS}/${S684_RUN}.launches`]: 'launch: 1 fresh slot 2 at 2026-10-31T16:09:25Z\n',
  // Each run's record beside its progress file, at the log directory status.json's `sources` names.
  [`${LOGS}/kickoff-sitting-s682-dom-wait-quiet.run.json`]: recordJson(endOf('shipped; production is live (run 1). ($22.40, 60 min)'), { launch_spans: [spanAt(1, -180, -120)] }),
  [`${LOGS}/kickoff-sitting-s681-dropped.run.json`]: recordJson(endOf('shipped; production is live (run 2). ($9.00, 60 min)'), { launch_spans: [spanAt(2, -360, -300)] }),
  [`${LOGS}/${S684_RUN}.run.json`]: recordJson(endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min)', 'decision'), {
    launches: 1,
    launch_spans: [spanAt(2, -40, -19, false)],
  }),
}
const POLL_MTIMES: Record<string, number> = {
  'kickoff-sitting-s682-dom-wait-quiet.progress': NOW - 2 * HOUR,
  'kickoff-sitting-s681-dropped.progress': NOW - 5 * HOUR,
  [`${S684_RUN}.progress`]: NOW - 19 * MIN,
  [`${S684_RUN}.launches`]: NOW - 40 * MIN,
  'kickoff-sitting-s682-dom-wait-quiet.run.json': NOW - 2 * HOUR,
  'kickoff-sitting-s681-dropped.run.json': NOW - 5 * HOUR,
  [`${S684_RUN}.run.json`]: NOW - 19 * MIN,
  'status.json': NOW,
}

test('one poll reads the files and the ledger, and writes a board with plan costs, launch tags and a dropped run on its slot', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { HOME })
  mock.store(on, { folds: { recent: false } })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'board' } }))
  on('ui.status', () => ({ value: undefined }))
  const ledger = `${PLAN_LEDGER}\n`
  const files = { ...POLL_FILES, [LEDGER_PATH]: ledger }
  on('fs.read', (_: unknown, e: { path: string; as?: string; offset?: number; length?: number }) => readOf(files, e))
  on('fs.stat', (_: unknown, e: { path: string }) => statOf(files, e.path))
  on('fs.list', (_: unknown, e: { path: string }) =>
    e.path === LOGS
      ? { value: Object.entries(POLL_MTIMES).map(([name, mtimeMs]) => ({ name, kind: 'file', size: 1, mtimeMs })) }
      : e.path === `${DEFAULT_SOURCES.main}/scripts`
        ? OWNER_LISTING
        : { deny: 'no such directory' },
  )
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => {
    const [cmd = '', ...args] = e.argv
    const out = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (cmd === 'git' && args[0] === 'ls-tree') return out(`100644 blob aaaa\tdocs/briefs/${S684_RUN}.md\n`)
    if (cmd === 'git' && args[0] === 'rev-parse') return out(`${MAIN_SHA}\n`)
    const printed = printAnswer(e.argv, sha => (sha === 'aaaa' ? '# S684\n\n**Mode: autopilot.**\n\n## x\n' : null))
    if (printed !== undefined) return out(printed.stdout, printed.exitCode)
    if (isPlanCosts(e.argv)) return out(PLAN_COSTS_STDOUT)
    if (cmd === 'stat') return out(String(ledger.length))
    if (cmd === 'date') return out('-0500')
    if (cmd === 'ps') return out('1\n')
    return out('', 1)
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(0)
  const ui = await $.ui.mount({
    plugin: 'run-board',
    component: 'Pane',
    requestId: 'run-board',
    surface: 'terminal',
    props: { title: 'Autopilot runs', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} },
  })
  expect(await has(ui, '+$6')).toBe(true)
  expect(await has(ui, '1st launch')).toBe(true)
  const rows = await rowsOf(ui)
  expect(rows.find(r => r.startsWith('slot 2 '))?.includes('81')).toBe(true)
  expect(rows.find(r => r.startsWith('slot 1 '))?.includes('82')).toBe(true)
  await ui.unmount()
})

const DONE_LIVE = 'finished: shipped; production is live (run 1). ($9.00, 40 min)'
const statusOf = (s: object) => {
  const raw = parseStatus(JSON.stringify({ dispatcher: null, running: [], queued: [], finished: [], ...s }))
  if (raw === null) throw new Error('status did not parse')
  return raw
}

test('a finished record whose slot was never released draws once, to its span end or the file mtime', () => {
  const raw = statusOf({
    finished: [
      { entry: 1, brief: `${BRIEFS}s681-dropped.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 2, slot_taken: iso(NOW - 4 * HOUR), slot_released: null },
      { entry: 2, brief: `${BRIEFS}s682-no-slot-line.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1, slot_taken: iso(NOW - 4 * HOUR), slot_released: null },
    ],
  })
  const live = endOf(DONE_LIVE.slice('finished: '.length))
  const endings = [
    ending('kickoff-sitting-s681-dropped', NOW - 3 * HOUR, live, { launch_spans: [spanAt(2, -240 + 0.05, -180)] }, stampedAt([[NOW - 4 * HOUR + 3000, 'slot: 2'], [NOW - 3 * HOUR, DONE_LIVE]])),
    // No span to match: the status record draws to the file's mtime.
    ending('kickoff-sitting-s682-no-slot-line', NOW - 150 * MIN, live, {}, stampedAt([[NOW - 4 * HOUR, 'skill: simplify x'], [NOW - 150 * MIN, DONE_LIVE]])),
  ]
  const b = buildBoard(raw, new Set(), NOW, { endings, afters: {} })
  expect(barsOf(b, 2)).toEqual(['S681 live -240..-180'])
  expect(barsOf(b, 1)).toEqual(['S682 live -240..-150'])
})

test('a running bar that ends at now holds its slot in the folded line', () => {
  expect(foldSummary('timeline', tlBoard([]))).toBe('slot 1 S692 · slot 2 idle · 3 held')
})

test("a relaunched run's earlier launches draw on their own slots", () => {
  const brief = `${BRIEFS}s684-home-gallery-sections.md`
  const raw = statusOf({
    running: [{ entry: 5, brief, lane: '', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 1, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null }],
  })
  // Its record: a launch on slot 2 that stopped two hours back, and the launch in flight on slot 1.
  const records = { [brief]: runRead({ launch_spans: [spanAt(2, -240, -120, false), spanAt(1, -30, null)] }) }
  const b = buildBoard(raw, new Set([11]), NOW, { records, endings: [], afters: {} })
  expect(barsOf(b, 2)).toEqual(['S684 stopped -240..-120'])
  expect(barsOf(b, 1)).toEqual(['S684 running -30..0'])
})

test("a run that is not running closes its record's open last span at its progress file's mtime", () => {
  // The record closed S681's first launch at the next slot line and left the last one open; neither run has ended.
  const endings = [
    ending(
      'kickoff-sitting-s681-dropped',
      NOW - 3 * HOUR,
      null,
      { launch_spans: [spanAt(2, -360, -300, false), spanAt(2, -300, null)] },
      stampedAt([[NOW - 6 * HOUR, 'slot: 2'], [NOW - 330 * MIN, 'skill: x'], [NOW - 5 * HOUR, 'slot: 2'], [NOW - 4 * HOUR, 'skill: y']]),
    ),
    ending('kickoff-sitting-s690-lone', NOW - 150 * MIN, null, { launch_spans: [spanAt(1, -200, null)] }, stampedAt([[NOW - 200 * MIN, 'slot: 1']])),
  ]
  const b = buildBoard(statusOf({}), new Set(), NOW, { endings, afters: {} })
  expect(barsOf(b, 2)).toEqual(['S681 stopped -360..-300', 'S681 stopped -300..-180'])
  expect(barsOf(b, 1)).toEqual(['S690 stopped -200..-150'])
})

test('an empty or unparsable at line keeps the stamp above it', () => {
  expect(lineTimes(`at: ${iso(T0)}\nslot: 1\nat: \nskill: x\nat: garbage\nbash: y`)).toEqual([T0, T0, T0, T0, T0, T0])
})

test("you starts at the stop of the ending BLOCKED reads, the sitting's newest", () => {
  const raw = parseStatus(TL_STATUS)
  if (raw === null) throw new Error('status did not parse')
  const older = `${stampedAt([[NOW - 4 * HOUR, 'skill: x'], [NOW - 3 * HOUR, 'kind: decision']])}\nfinished: stopped: an older stop. ($1.00, 60 min)`
  const b = buildBoard(raw, new Set([1, 11]), NOW, {
    recent: endedOf(PROPOSED_RECENT),
    afters: TL_AFTERS,
    endings: [ending('kickoff-sitting-s684-an-older-slug', NOW - 3 * HOUR, endOf('stopped: an older stop. ($1.00, 60 min)', 'decision'), {}, older), S684_ENDING()],
    utcOffset: '-0500',
  })
  expect(b.timeline.you?.sitting).toBe('S684 ? 19m')
})

test('a running record whose slot_taken does not parse draws on its slot from its start, projected', () => {
  const raw = statusOf({
    running: [{ entry: 5, brief: `${BRIEFS}s692-design-tokens.md`, lane: '', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 1, slot: 2, slot_taken: 'not a time', slot_released: null }],
  })
  const b = buildBoard(raw, new Set([11]), NOW, { recent: endedOf(PROPOSED_RECENT), endings: [], afters: {} })
  expect(barsOf(b, 1)).toEqual([])
  expect(barsOf(b, 2)).toEqual(['S692 running -30..34 live to 0'])
})

test("recent's totals put the time and cost under the rows' columns when plan cells show", async ($, on) => {
  const recent = planned(endedOf(PROPOSED_RECENT.slice(0, 3)))
  const { ui } = await mountBoard($, on, recentBoard(recent))
  const texts = (await (ui as Ui).findAll({ type: 'Text' })).map(t => t.text ?? '')
  // How many cells follow a figure's last cell in its line.
  const after = (line: string | undefined, figure: string): number => (line === undefined ? -1 : line.length - (line.indexOf(figure) + figure.length))
  const row = texts.find(t => t.includes('$34') && t.includes('+$40'))
  const total = texts.find(t => t.includes('$95') && t.includes('+ $46 plan'))
  expect(after(total, '$95')).toBe(after(row, '$34'))
  expect(after(total, '4h39m')).toBe(after(row, '1h39m'))
  await ui.unmount()
})

test('a lane label of two digits keeps a space before its track', async ($, on) => {
  const raw = statusOf({
    finished: [{ entry: 1, brief: `${BRIEFS}s677-drafts.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 16, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) }],
  })
  const { ui } = await mountBoard($, on, buildBoard(raw, new Set(), NOW, { endings: [], afters: {} }))
  const texts = (await (ui as Ui).findAll({ type: 'Text' })).map(t => t.text ?? '')
  const lanes = texts.filter(t => /^slot \d+/.test(t) && t.length > 8)
  expect(lanes.length).toBe(16)
  expect(lanes.filter(t => !/^slot \d+ +[^ ]/.test(t))).toEqual([])
  expect(new Set(lanes.map(t => t.length)).size).toBe(1)
  await ui.unmount()
})

test('a brief blob that fails to read is asked for again on the next poll', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { HOME })
  mock.store(on, { folds: {} })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'board' } }))
  on('ui.status', () => ({ value: undefined }))
  const status = JSON.stringify({ ...DEFAULT_STATUS, dispatcher: 1, running: [], queued: [{ entry: 1, brief: `${BRIEFS}s686-dashboard-rail.md`, lane: '', reason: 'a free slot', cause: null }], finished: [] })
  on('fs.read', (_: unknown, e: { path: string }) => (e.path === `${LOGS}/status.json` ? { value: status } : { deny: 'no such file' }))
  on('fs.list', (_: unknown, e: { path: string }) =>
    e.path === LOGS
      ? { value: [{ name: 'status.json', kind: 'file' as const, size: 1, mtimeMs: NOW, isLink: false }] }
      : e.path === `${DEFAULT_SOURCES.main}/scripts`
        ? OWNER_LISTING
        : { deny: 'no such directory' },
  )
  const blobs: Record<string, string> = { b686: SPLIT_BRIEFS[0]?.text ?? '', b690: SPLIT_BRIEFS[1]?.text ?? '', '5150': SITTINGS_JSON }
  let registryReads = 0
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => {
    const [cmd = '', ...args] = e.argv
    const out = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (cmd === 'git' && args[0] === 'ls-tree')
      return out(`100644 blob b686\t${BRIEFS}s686-dashboard-rail.md\n100644 blob b690\t${BRIEFS}s690-nav-overlays.md\n100644 blob 5150\tdocs/briefs/sittings.json\n`)
    if (cmd === 'git' && args[0] === 'cat-file') {
      const sha = args[2] ?? ''
      // The registry's first read fails.
      if (sha === '5150' && registryReads++ === 0) return out('', 128)
      return sha in blobs ? out(blobs[sha] ?? '') : out('', 128)
    }
    const printed = printAnswer(e.argv, sha => blobs[sha] ?? null)
    if (printed !== undefined) return out(printed.stdout, printed.exitCode)
    if (cmd === 'date') return out('-0500')
    if (cmd === 'ps') return out('1\n')
    return out('', 1)
  })
  const mount = () =>
    $.ui.mount({
      plugin: 'run-board',
      component: 'Pane',
      requestId: 'run-board',
      surface: 'terminal',
      props: { title: 'Autopilot runs', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} },
    })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(0)
  const first = await mount()
  expect(await has(first, 'split ×1')).toBe(true)
  await first.unmount()
  await clock.advance(5000)
  const second = await mount()
  expect(await has(second, 'split ×2')).toBe(true)
  await second.unmount()
})

// A brief's header and its cycle headings, as the planner writes them, registered with what --print prints for it.
const briefText = (sitting: string, epic: string, after: string, cycles: number): string =>
  briefWith(
  [
    `# ${sitting}`,
    '',
    '**Mode: autopilot.**',
    '',
    ...(epic === '' ? [] : [`Epic: ${epic}`]),
    ...(after === '' ? [] : [`After: ${after}`]),
    '',
    '## The cycles',
    ...Array.from({ length: cycles }, (_, i) => `### Cycle ${i + 1}: c${i + 1}`),
  ].join('\n'),
    { mode: 'autopilot', epic: epic === '' ? null : epic, after: afterSittings(after), cycles },
  )

// The epics as the artboard draws them: S692 shipped on dashboard/E2 with its
// brief still listed, S693 running and S694 queued under it, S684 stopped and
// holding S685 on multi-gallery/E4, S686 queued on dashboard/E1, S650 queued
// with no cycle headings, and S699 on deck on dashboard/E3, which the plan
// gives no heading. Each is its blob, its brief, its epic, its After line and its cycles.
const EPIC_BRIEFS: [string, string, string, string, number][] = [
  ['e692', 's692-design-tokens', 'dashboard/E2', '', 3],
  ['e693', 's693-token-export', 'dashboard/E2', 'S692', 2],
  ['e694', 's694-system-catalogue', 'dashboard/E2', 'S693', 3],
  ['e684', 's684-home-gallery-sections', 'multi-gallery/E4', '', 2],
  ['e685', 's685-layout-gallery-rows', 'multi-gallery/E4', 'S684', 3],
  ['e686', 's686-dashboard-rail', 'dashboard/E1', '', 1],
  ['e650', 's650-stray-check', '', '', 0],
  ['e699', 's699-later-arc', 'dashboard/E3', '', 2],
]
// `### E10:` sits above `### E1:`, and `### E4:` names an epic of another plan.
const DASHBOARD_PLAN = ['# Dashboard', '', '### E10: later', '', '### E1: nav', '', '### E2: design system', '', '### E4: x'].join('\n')
const EPIC_SITTINGS = JSON.stringify({ floor: 60, claims: { s692: { slug: 'design-tokens', record: { epic: ' dashboard/E2 ' } }, s650: { slug: 'stray-check' } } })
const EPIC_LS = [
  ...EPIC_BRIEFS.map(([sha, file]) => `100644 blob ${sha}\t${BRIEFS}${file}.md`),
  '100644 blob e515\tdocs/briefs/sittings.json',
  '100644 blob e901\tdocs/plans/dashboard.md',
].join('\n')
const EPIC_BLOBS: Record<string, string> = {
  ...Object.fromEntries(EPIC_BRIEFS.map(([sha, file, epic, after, cycles]) => [sha, briefText(`S${file.slice(1, 4)}`, epic, after, cycles)])),
  e515: EPIC_SITTINGS,
  e901: DASHBOARD_PLAN,
}

/** What the poll reads from an `ls-tree` and its blobs, for `buildBoard`: each brief's facts as --print prints them. */
const fromTree = (ls: string, blobs: Readonly<Record<string, string>>, raw: Parameters<typeof buildBoard>[0]) => {
  const tree = lsTreeBlobs(ls)
  const byKey = cycleBlobMap(tree)
  return briefsRead(
    tree,
    k => {
      const texts = (byKey.get(k) ?? []).map(sha => blobs[sha])
      return texts.length === 0 || texts.some(t => t === undefined) ? undefined : factsFor(texts as string[])
    },
    sha => blobs[sha] ?? null,
    raw.running.map(r => r.brief),
    raw.queued.map(r => r.brief),
  )
}

// Four live runs: $7.70 over 1 cycle, $30 over 2, $10 over 2, and $1 whose commits name no cycle, each its record's `named_cycles`.
const COST_FILES = (
  [
    ['s601-one', 1, '$7.70'],
    ['s602-two', 2, '$30.00'],
    ['s603-two', 2, '$10.00'],
    ['s604-fix', 0, '$1.00'],
  ] as const
).map(([name, named, usd], i) =>
  ending(`kickoff-sitting-${name}`, NOW - (i + 1) * HOUR, endOf(`shipped; production is live (run 1). (${usd}, 30 min)`), { named_cycles: named }),
)

const EPIC_STATUS = {
  dispatcher: 1,
  running: [{ entry: 10, brief: `${BRIEFS}s693-token-export.md`, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 2 }],
  queued: [
    { entry: 11, brief: `${BRIEFS}s694-system-catalogue.md`, lane: '', reason: 'S693', cause: null },
    { entry: 12, brief: `${BRIEFS}s686-dashboard-rail.md`, lane: '', reason: 'a free slot', cause: null },
    { entry: 13, brief: `${BRIEFS}s650-stray-check.md`, lane: '', reason: 'a free slot', cause: null },
  ],
  finished: [],
}

const epicBoard = (opts: { sittings?: string; recent?: Ended[]; drop?: string } = {}) => {
  const raw = statusOf(EPIC_STATUS)
  const tree = fromTree(EPIC_LS, { ...EPIC_BLOBS, e515: opts.sittings ?? EPIC_SITTINGS }, raw)
  const cycles = Object.fromEntries(Object.entries(tree.cycles).filter(([k]) => k !== opts.drop))
  return buildBoard(raw, new Set([1, 11]), NOW, {
    ...tree,
    cycles,
    endings: [
      ending(S684_RUN, NOW - 19 * MIN, endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min, peak 150k context)', 'decision'), {}, S684_PROGRESS),
    ],
    recent: opts.recent ?? recentOf(COST_FILES, []),
    records: { [`${BRIEFS}s693-token-export.md`]: runRead({ phases: phasesAt(2, 0), note: null }) },
  })
}

type Drawn = { text?: string; props?: { color?: string; dimColor?: boolean; hotkey?: string; plain?: boolean } }

/** Each cell run on the epics row whose Text starts with `label`, as its glyphs and colour. */
const epicCells = async (ui: Ui, label: string): Promise<string[]> => {
  const all: Drawn[] = await ui.findAll({ type: 'Text' })
  const at = all.findIndex(t => (t.text ?? '').startsWith(label))
  const out: string[] = []
  for (const t of at < 0 ? [] : all.slice(at + 1)) {
    if (/^\s*\d+\/\d+\s*$/.test(t.text ?? '')) break
    if (/^[■□]+$/.test(t.text ?? '')) out.push(`${t.text} ${t.props?.color ?? ''}`)
  }
  return out
}

/** The squares-and-cost Text of the row whose Text holds `name`, and its square runs with their colours. */
const costBox = async (ui: Ui, name: string): Promise<{ text: string; squares: string[] }> => {
  const all: Drawn[] = await ui.findAll({ type: 'Text' })
  const at = all.findIndex(t => (t.text ?? '').includes(name))
  const box = at < 0 ? -1 : all.findIndex((t, i) => i > at && (t.text ?? '').includes('~$'))
  const squares: string[] = []
  for (const t of box < 0 ? [] : all.slice(box + 1)) {
    if ((t.text ?? '').includes('~$')) break
    if (/^[■·]+$/.test(t.text ?? '')) squares.push(`${t.text} ${t.props?.color ?? ''}`)
  }
  return { text: box < 0 ? '' : (all[box]?.text ?? ''), squares }
}

const BLUE = '#8aadf4'
const PEACH = '#f5a97f'
const YELLOW = '#eed49f'
const SURFACE2 = '#5b6078'
const RED = '#ed8796'
const TEXT = '#cad3f5'
const OVERLAY1 = '#8087a2'

test('the epics card names each epic by its plan title, a cell per sitting, shipped over total, and the next state', async ($, on) => {
  const b = epicBoard()
  expect(b.epics.map(e => `${e.label} ${e.cells.join(',')} ${shippedCount(e)}/${e.cells.length} ${e.next?.kind} ${e.next?.sitting}`)).toEqual([
    'multi-gallery/E4 todo,todo 0/2 blocked S684',
    'nav todo 0/1 queued S686',
    'design system shipped,running,todo 1/3 running S693',
    'dashboard/E3 todo 0/1 deck S699',
  ])
  const { ui } = await mountBoard($, on, b)
  expect(await epicCells(ui, 'design system')).toEqual([`■ ${GREEN}`, `■ ${PEACH}`, `□ ${SURFACE2}`])
  expect(await has(ui, '1/3')).toBe(true)
  expect(await has(ui, '● S693 running')).toBe(true)
  expect(await has(ui, 'blocked at S684')).toBe(true)
  expect(await has(ui, '‖ held')).toBe(false)
  expect(await has(ui, 'queued')).toBe(true)
  // A plan with no `### E3` heading, and a plan file the listing lacks, give the raw value.
  expect(await epicCells(ui, 'dashboard/E3')).toEqual([`□ ${SURFACE2}`])
  expect(await epicCells(ui, 'multi-gallery/E4')).toEqual([`□□ ${SURFACE2}`])
  expect(await has(ui, 'later ')).toBe(false)
  // The card sits between the running cards and the queue.
  const head = await firstAt(ui, '▾ epics')
  expect(head > (await firstAt(ui, 'S693 token-export')) && head < (await firstAt(ui, '▾ queued'))).toBe(true)
  await ui.unmount()
})

test('a sittings.json that does not parse draws the same epics with no shipped cell', async ($, on) => {
  const b = epicBoard({ sittings: '{"claims": ' })
  expect(b.epics.map(e => e.label)).toEqual(['multi-gallery/E4', 'nav', 'design system', 'dashboard/E3'])
  const { ui } = await mountBoard($, on, b)
  expect(await epicCells(ui, 'design system')).toEqual([`■ ${PEACH}`, `□□ ${SURFACE2}`])
  expect(await has(ui, '0/3')).toBe(true)
  await ui.unmount()
})

test('a heading matches its epic id exactly, and a plan path is the part before the last slash', () => {
  expect(planHeadings(DASHBOARD_PLAN)).toEqual({ E10: 'later', E1: 'nav', E2: 'design system', E4: 'x' })
  expect(planBlobs(lsTreeBlobs(EPIC_LS))).toEqual([{ plan: 'dashboard', sha: 'e901' }])
  expect(recordedEpics(sittingsClaims(EPIC_SITTINGS))).toEqual({ S692: 'dashboard/E2' })
  expect(recordedEpics(sittingsClaims('not json'))).toEqual({})
})

test('the epics card starts open while BLOCKED shows, and e folds it to its one line', async ($, on) => {
  const b = epicBoard()
  expect(isFolded('epics', {}, true)).toBe(false)
  expect(foldSummary('epics', b)).toBe('multi-gallery/E4 0/2 · nav 0/1 · design system 1/3 · dashboard/E3 0/1')
  const { ui, sets } = await mountBoard($, on, b)
  const buttons: Drawn[] = await ui.findAll({ type: 'Button' })
  expect(buttons.filter(x => x.text === '▾ epics').map(x => [x.props?.hotkey, x.props?.plain])).toEqual([['e', true]])
  await ui.press({ key: 'fold-epics' })
  expect(sets[0]).toEqual({ epics: true })
  await ui.unmount()
})

test('a folded epics card keeps one line: each epic, shipped over total', async ($, on) => {
  const { ui } = await mountBoard($, on, epicBoard(), { epics: true })
  expect(await has(ui, '▸ epics')).toBe(true)
  expect(await has(ui, 'multi-gallery/E4 0/2 · nav 0/1 · design system 1/3 · dashboard/E3 0/1')).toBe(true)
  expect(await has(ui, 'blocked at S684')).toBe(false)
  await ui.unmount()
})

test('queue rows draw a square per cycle and the projected cost from the median cost per cycle', async ($, on) => {
  const b = epicBoard()
  // $7.70, $15 and $5 a cycle: the median is $7.70, so 3 cycles cost $23.10. The $1 run names no cycle.
  expect(Math.abs((b.costs.S694?.usd ?? 0) - 23.1) < 1e-9).toBe(true)
  expect(b.costs.S650).toEqual({ cycles: 0, usd: null })
  const { ui } = await mountBoard($, on, b)
  const s694 = await costBox(ui, 'S694 system-catalogue')
  expect(s694.squares).toEqual([`■■■ ${BLUE}`])
  expect(s694.text.endsWith('~$23')).toBe(true)
  // A running row lights the cycle under way in peach.
  expect((await costBox(ui, 'S693 token-export')).squares).toEqual([`■ ${PEACH}`, `■ ${SURFACE2}`])
  const s650 = await costBox(ui, 'S650 stray-check')
  expect(s650.squares).toEqual([`· ${SURFACE2}`])
  expect(s650.text.endsWith('~$?')).toBe(true)
  expect((await costBox(ui, 'S685 layout-gallery-rows')).squares).toEqual([`■■■ ${YELLOW}`])
  // An unqueued brief's squares are surface grey.
  expect((await costBox(ui, 'S699 later-arc')).squares).toEqual([`■■ ${SURFACE2}`])
  // Every box is one width across the queue card, a tree child's included, so each cost ends in one column.
  const boxes = await Promise.all(['S693 token-export', 'S694 system-catalogue', 'S686 dashboard-rail', 'S650 stray-check', 'S685 layout-gallery-rows', 'S699 later-arc'].map(n => costBox(ui, n)))
  expect(new Set(boxes.map(x => x.text.length)).size).toBe(1)
  expect(boxes.every(x => /~\$(\d+|\?)$/.test(x.text))).toBe(true)
  // A held row's cost is yellow and dim.
  const held: Drawn[] = (await ui.findAll({ type: 'Text' })).filter((t: Drawn) => t.text === '~$23' && t.props?.color === YELLOW)
  expect(held.length > 0 && held.every(t => t.props?.dimColor === true)).toBe(true)
  expect(await coloursOf(ui, '~$23')).toContain(PEACH)
  await ui.unmount()
})

test('a RECENT with no usable row, and a brief whose blob was not read, project ~$?', async ($, on) => {
  const nulls = endedOf([['S601', 30, null], ['S602', 30, null]]).map(d => ({ ...d, cycles: 2 }))
  const b = epicBoard({ recent: nulls, drop: `${BRIEFS}s686-dashboard-rail.md` })
  expect(b.costs.S694).toEqual({ cycles: 3, usd: null })
  expect(b.costs.S686).toEqual({ cycles: null, usd: null })
  const { ui } = await mountBoard($, on, b)
  expect((await costBox(ui, 'S694 system-catalogue')).text.endsWith('~$?')).toBe(true)
  const s686 = await costBox(ui, 'S686 dashboard-rail')
  expect(s686.squares).toEqual([])
  expect(s686.text.endsWith('~$?')).toBe(true)
  await ui.unmount()
})

test('a figure at or over $1,000 after rounding to a tenth of a thousand reads $N.Nk', () => {
  expect(shortDollars(999.6)).toBe('$1.0k')
  expect(shortDollars(7000)).toBe('$7.0k')
  expect(shortDollars(7132)).toBe('$7.1k')
  expect(shortDollars(568)).toBe('$568')
})

// The sparkline's ledger at -1000, now 12:00 local on Nov 20: today $568, $5,680 at 23:30 local the day before,
// then $284, $250, $200 and $150; $1,000 at 18:00 local 14 days before, and $999 an hour after now.
const SPARK_NOW = Date.parse('2026-11-20T22:00:00Z')
const LOCAL_MIDNIGHT = Date.parse('2026-11-20T10:00:00Z')
const DAY = 24 * HOUR
const SPARK_SPENDS = ledgerSpends(
  [
    [LOCAL_MIDNIGHT + 8 * HOUR, 568],
    [LOCAL_MIDNIGHT - DAY + 23.5 * HOUR, 5680],
    [LOCAL_MIDNIGHT - 2 * DAY + 9 * HOUR, 284],
    [LOCAL_MIDNIGHT - 3 * DAY + 9 * HOUR, 250],
    [LOCAL_MIDNIGHT - 4 * DAY + 9 * HOUR, 200],
    [LOCAL_MIDNIGHT - 5 * DAY + 9 * HOUR, 150],
    [LOCAL_MIDNIGHT - 14 * DAY + 18 * HOUR, 1000],
    [SPARK_NOW + HOUR, 999],
  ]
    .map(([ms, usd]) => JSON.stringify({ kind: 'commit', ts: iso(ms ?? 0), cost: { usd } }))
    .join('\n'),
)

test('spend sums by local day over 14 days, today last, and scales its bars to the second-highest day', () => {
  // The 23:30 spend falls the day before, and the spend 14 days back and the one after now in no day.
  expect(daySums(SPARK_SPENDS, SPARK_NOW, '-1000')).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 150, 200, 250, 284, 5680, 568])
  // An offset that does not parse sums by UTC day.
  expect(daySums(SPARK_SPENDS, SPARK_NOW, 'garbage')).toEqual(daySums(SPARK_SPENDS, SPARK_NOW, '+0000'))
  // The highest day is ten times the cap, and tops out; a day at half the cap is exactly ▄.
  expect(sparkGlyphs(daySums(SPARK_SPENDS, SPARK_NOW, '-1000'))).toBe('▁▁▁▁▁▁▁▁▃▃▄▄██')
  // One day of spend is the cap, and fourteen empty days divide by nothing.
  expect(sparkGlyphs([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0])).toBe('▁▁▁▁▁▁▁▁▁▁▁▁█▁')
  expect(daySums([], SPARK_NOW, '-1000')).toEqual(new Array<number>(14).fill(0))
  expect(sparkGlyphs(new Array<number>(14).fill(0))).toBe('▁'.repeat(14))
})

test('the header draws the 14-day sparkline, today peach, then today and 14d', async ($, on) => {
  const spend = { days: daySums(SPARK_SPENDS, SPARK_NOW, '-1000') }
  const b = buildBoard(statusOf({ dispatcher: 1 }), new Set([1]), SPARK_NOW, { spend, utcOffset: '-1000' })
  const { ui } = await mountBoard($, on, b)
  expect(await has(ui, 'spend ▁▁▁▁▁▁▁▁▃▃▄▄██')).toBe(true)
  expect(await has(ui, '$568 today · $7.1k 14d')).toBe(true)
  expect(await coloursOf(ui, '$568')).toEqual([PEACH])
  expect(await coloursOf(ui, '█')).toEqual([OVERLAY1, PEACH])
  expect(new Set(await coloursOf(ui, '▁'))).toEqual(new Set([SURFACE2]))
  await ui.unmount()
})

test('one poll counts every brief, reads epics from sittings.json and the plan, and sums the ledger by local day', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { HOME })
  mock.store(on, { folds: {} })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'board' } }))
  on('ui.status', () => ({ value: undefined }))
  const status = JSON.stringify({ ...DEFAULT_STATUS, dispatcher: 1, running: [], queued: [{ entry: 1, brief: `${BRIEFS}s694-system-catalogue.md`, lane: '', reason: 'a free slot', cause: null }], finished: [] })
  // At -0500 the ledger's one commit falls at 22:00 the day before.
  const ledger = `${JSON.stringify({ kind: 'commit', ts: '2026-10-31T03:00:00Z', cost: { usd: 5 } })}\n`
  const files = { [`${LOGS}/status.json`]: status, [LEDGER_PATH]: ledger }
  on('fs.read', (_: unknown, e: { path: string; as?: string; offset?: number; length?: number }) => readOf(files, e))
  on('fs.stat', (_: unknown, e: { path: string }) => statOf(files, e.path))
  on('fs.list', (_: unknown, e: { path: string }) =>
    e.path === LOGS
      ? { value: [{ name: 'status.json', kind: 'file' as const, size: 1, mtimeMs: NOW, isLink: false }] }
      : e.path === `${DEFAULT_SOURCES.main}/scripts`
        ? OWNER_LISTING
        : { deny: 'no such directory' },
  )
  const blobs: Record<string, string> = { c7694: briefText('S694', 'dashboard/E2', '', 3), c7515: EPIC_SITTINGS, c7901: DASHBOARD_PLAN }
  let planReads = 0
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => {
    const [cmd = '', ...args] = e.argv
    const out = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (cmd === 'git' && args[0] === 'ls-tree') {
      const plans = args.includes('docs/plans/') ? '100644 blob c7901\tdocs/plans/dashboard.md\n' : ''
      return out(`100644 blob c7694\t${BRIEFS}s694-system-catalogue.md\n100644 blob c7515\tdocs/briefs/sittings.json\n${plans}`)
    }
    if (cmd === 'git' && args[0] === 'cat-file') {
      const sha = args[2] ?? ''
      // The plan's first read fails.
      if (sha === 'c7901' && planReads++ === 0) return out('', 128)
      return sha in blobs ? out(blobs[sha] ?? '') : out('', 128)
    }
    const printed = printAnswer(e.argv, sha => blobs[sha] ?? null)
    if (printed !== undefined) return out(printed.stdout, printed.exitCode)
    if (cmd === 'stat') return out(String(ledger.length))
    if (cmd === 'date') return out('-0500')
    if (cmd === 'ps') return out('1\n')
    return out('', 1)
  })
  const mount = () =>
    $.ui.mount({
      plugin: 'run-board',
      component: 'Pane',
      requestId: 'run-board',
      surface: 'terminal',
      props: { title: 'Autopilot runs', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} },
    })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(0)
  const first = await mount()
  expect((await costBox(first, 'S694 system-catalogue')).squares).toEqual([`■■■ ${BLUE}`])
  // The plan blob failed, so the epic reads its raw value; sittings.json gives its shipped cell.
  expect(await epicCells(first, 'dashboard/E2')).toEqual([`■ ${GREEN}`, `□ ${SURFACE2}`])
  expect(await has(first, 'design system')).toBe(false)
  expect(await has(first, `spend ${'▁'.repeat(12)}█▁`)).toBe(true)
  await first.unmount()
  await clock.advance(5000)
  const second = await mount()
  expect(await epicCells(second, 'design system')).toEqual([`■ ${GREEN}`, `□ ${SURFACE2}`])
  await second.unmount()
})

// An issue brief on dashboard/E1 beside S700 on deck on the same epic.
const ISSUE_BRIEF = 'docs/briefs/kickoff-527-fix-thing.md'
const ISSUE_LS = [`100644 blob a527\t${ISSUE_BRIEF}`, `100644 blob a700\t${BRIEFS}s700-rail-polish.md`, '100644 blob e901\tdocs/plans/dashboard.md'].join('\n')
const ISSUE_BLOBS: Record<string, string> = { a527: briefText('#527', 'dashboard/E1', '', 1), a700: briefText('S700', 'dashboard/E1', '', 1), e901: DASHBOARD_PLAN }

test('an issue brief keys its epic state by its #number, queued or running', async ($, on) => {
  const queued = statusOf({ dispatcher: 1, queued: [{ entry: 1, brief: ISSUE_BRIEF, lane: '', reason: 'a free slot', cause: null }] })
  // An issue number sorts after every sitting, so the queued state shows on an epic #527 holds alone.
  const alone = ISSUE_LS.split('\n').filter(l => !l.includes('s700')).join('\n')
  const q = buildBoard(queued, new Set([1]), NOW, fromTree(alone, ISSUE_BLOBS, queued))
  expect(q.epics.map(e => `${e.label} ${e.cells.join(',')} ${e.next?.kind} ${e.next?.sitting}`)).toEqual(['nav todo queued #527'])
  const running = statusOf({ dispatcher: 1, running: [{ entry: 1, brief: ISSUE_BRIEF, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 2 }] })
  const r = buildBoard(running, new Set([1, 11]), NOW, fromTree(ISSUE_LS, ISSUE_BLOBS, running))
  expect(r.epics.map(e => `${e.label} ${e.cells.join(',')} ${e.next?.kind} ${e.next?.sitting}`)).toEqual(['nav running,todo running #527'])
  const { ui } = await mountBoard($, on, r)
  expect(await epicCells(ui, 'nav')).toEqual([`■ ${PEACH}`, `□ ${SURFACE2}`])
  expect(await has(ui, '● #527 running')).toBe(true)
  await ui.unmount()
})

type GitAnswer = { stdout: string; exitCode?: number } | 'deny'

/**
 * A poll over `status`, with `git` answered by `answer(poll, args)`, where
 * `poll` counts from 0; `mount` draws the pane the last poll wrote.
 */
async function pollFixture($: any, on: any, status: object, answer: (poll: number, args: readonly string[]) => GitAnswer) {
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { HOME })
  mock.store(on, { folds: {} })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'board' } }))
  on('ui.status', () => ({ value: undefined }))
  const text = JSON.stringify({ ...DEFAULT_STATUS, dispatcher: 1, running: [], queued: [], finished: [], ...status })
  on('fs.read', (_: unknown, e: { path: string }) => (e.path === `${LOGS}/status.json` ? { value: text } : { deny: 'no such file' }))
  on('fs.list', (_: unknown, e: { path: string }) =>
    e.path === LOGS
      ? { value: [{ name: 'status.json', kind: 'file' as const, size: 1, mtimeMs: NOW, isLink: false }] }
      : e.path === `${DEFAULT_SOURCES.main}/scripts`
        ? OWNER_LISTING
        : { deny: 'no such directory' },
  )
  let poll = 0
  on('process.run', (_: unknown, e: { argv: readonly string[] }) => {
    const [cmd = '', ...args] = e.argv
    const out = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (cmd === 'git') {
      if (args[0] === 'ls-tree') poll++
      const a = answer(poll - 1, args)
      return a === 'deny' ? { deny: 'spawn failed' } : out(a.stdout, a.exitCode ?? 0)
    }
    const printed = printAnswer(e.argv, sha => {
      const a = answer(poll - 1, ['cat-file', 'blob', sha])
      return a === 'deny' || (a.exitCode ?? 0) !== 0 ? null : a.stdout
    })
    if (printed !== undefined) return out(printed.stdout, printed.exitCode)
    if (cmd === 'date') return out('-0500')
    if (cmd === 'ps') return out('1\n')
    return out('', 1)
  })
  const mount = () =>
    $.ui.mount({
      plugin: 'run-board',
      component: 'Pane',
      requestId: 'run-board',
      surface: 'terminal',
      props: { title: 'Autopilot runs', isFocused: true, bodyColumns: 100, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} },
    })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await clock.advance(0)
  return { clock, mount }
}

/** A `git` answer from an ls-tree listing and blob texts by id; a blob not in `blobs` fails. */
const fromBlobs = (ls: string, blobs: Readonly<Record<string, string>>) => (args: readonly string[]): GitAnswer => {
  if (args[0] === 'ls-tree') return { stdout: ls }
  const sha = args[2] ?? ''
  return sha in blobs ? { stdout: blobs[sha] ?? '' } : { stdout: '', exitCode: 128 }
}

test('a failed listing keeps the last good read: plan titles, recorded epics, epics and cycles', async ($, on) => {
  const ls = `100644 blob f711\t${BRIEFS}s711-keep-read.md\n100644 blob f515\tdocs/briefs/sittings.json\n100644 blob f902\tdocs/plans/dashboard.md\n`
  const read = fromBlobs(ls, { f711: briefText('S711', 'dashboard/E2', '', 3), f515: EPIC_SITTINGS, f902: DASHBOARD_PLAN })
  const queued = [{ entry: 1, brief: `${BRIEFS}s711-keep-read.md`, lane: '', reason: 'a free slot', cause: null }]
  // The second poll's listing fails.
  const { clock, mount } = await pollFixture($, on, { queued }, (poll, args) => (poll === 1 && args[0] === 'ls-tree' ? { stdout: '', exitCode: 128 } : read(args)))
  const first = await mount()
  expect(await epicCells(first, 'design system')).toEqual([`■ ${GREEN}`, `□ ${SURFACE2}`])
  await first.unmount()
  await clock.advance(5000)
  const second = await mount()
  expect(await epicCells(second, 'design system')).toEqual([`■ ${GREEN}`, `□ ${SURFACE2}`])
  expect((await costBox(second, 'S711 keep-read')).squares).toEqual([`■■■ ${BLUE}`])
  await second.unmount()
})

test('a listing that times out draws the last one again, its unqueued briefs included', async ($, on) => {
  const ls = `100644 blob f714\t${BRIEFS}s714-time-out.md\n100644 blob f903\tdocs/plans/dashboard.md\n`
  const read = fromBlobs(ls, { f714: briefText('S714', 'dashboard/E2', '', 3), f903: DASHBOARD_PLAN })
  // The second poll's listing is killed at its time limit, which rejects the call.
  const { clock, mount } = await pollFixture($, on, {}, (poll, args) => (poll === 1 && args[0] === 'ls-tree' ? 'deny' : read(args)))
  for (const _ of [1, 2]) {
    const ui = await mount()
    expect(await has(ui, 'S714 time-out')).toBe(true)
    expect((await costBox(ui, 'S714 time-out')).squares.length).toBe(1)
    expect(await epicCells(ui, 'design system')).toEqual([`□ ${SURFACE2}`])
    await ui.unmount()
    await clock.advance(5000)
  }
})

// Every path the board reads from status.json's `sources`, each off its default.
const SOURCES = { main: '/src/main', log_dir: '/src/logs', archloop_log_dir: '/src/loop' }
const S758 = 'kickoff-sitting-s758-run-board-reads-record'
const S758_BRIEF = `docs/briefs/${S758}.md`
// S758's record, found by name in `sources.log_dir`; status.json's `run_record` names another path, which the board does not read.
const S758_RECORD = `${SOURCES.log_dir}/${S758}.run.json`
/** A status.json with one running run, S758, whose record sits at S758_RECORD. */
const runningStatus = (more: object = {}, run: object = {}) =>
  JSON.stringify({
    version: 1,
    sources: SOURCES,
    dispatcher: 1,
    running: [
      { entry: 9, brief: S758_BRIEF, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 2, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null, run_record: '/src/records/s758.run.json', ...run },
    ],
    queued: [],
    finished: [],
    ...more,
  })
// The progress text names another stage than any record here: a board that reads it lights `ship`.
const S758_PROGRESS = stampedAt([[NOW - 30 * MIN, 'slot: 1'], [NOW - 2 * MIN, 'skill: commit-skill:ship']])

type Argv = readonly string[]
type RunAnswer = { exitCode: number; stdout: string } | undefined

/** What `$.fs.read` answers over `files`: the text, or the asked range as base64. */
function readOf(files: Record<string, string>, e: { path: string; as?: string; offset?: number; length?: number }) {
  const text = files[e.path]
  if (text === undefined) return { deny: 'no such file' }
  if (e.as !== 'bytes') return { value: text }
  const from = e.offset ?? 0
  return { value: { base64: new TextEncoder().encode(text).slice(from, from + (e.length ?? text.length)).toBase64() } }
}

/** What `$.fs.stat` answers over `files`. */
const statOf = (files: Record<string, string>, path: string) =>
  path in files
    ? { value: { kind: 'file' as const, size: new TextEncoder().encode(files[path]).length, mtimeMs: NOW, isLink: false } }
    : { deny: 'no such file' }

/**
 * Polls over `files` as a file tree, each file at its `mtimes` entry or NOW
 * and listed at its `sizes` entry or 1, with `run` answering the commands it
 * knows. Returns the pane the last poll
 * wrote, every command the polls ran with its working directory, and the
 * clock.
 */
async function pollPane(
  $: any,
  on: any,
  files: Record<string, string>,
  run: (argv: Argv, cwd: string | undefined) => RunAnswer | Promise<RunAnswer> = () => undefined,
  mtimes: Record<string, number> = {},
  gate?: Promise<void>,
  sizes: Record<string, number> = {},
) {
  const clock = mock.clock(on, { now: NOW })
  mock.env(on, { HOME })
  mock.store(on, { folds: {} })
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'board' } }))
  on('ui.status', () => ({ value: undefined }))
  on('fs.read', (_: unknown, e: { path: string; as?: string; offset?: number; length?: number }) => readOf(files, e))
  on('fs.stat', (_: unknown, e: { path: string }) => statOf(files, e.path))
  on('fs.list', (_: unknown, e: { path: string }) => {
    const entries = new Map<string, { name: string; kind: 'file' | 'dir'; size: number; mtimeMs: number; isLink: boolean }>()
    for (const p of Object.keys(files)) {
      if (!p.startsWith(`${e.path}/`)) continue
      const [name = '', ...deeper] = p.slice(e.path.length + 1).split('/')
      entries.set(name, { name, kind: deeper.length > 0 ? 'dir' : 'file', size: sizes[p] ?? 1, mtimeMs: mtimes[p] ?? NOW, isLink: false })
    }
    return entries.size === 0 ? { deny: 'no such directory' } : { value: [...entries.values()] }
  })
  const calls: { argv: Argv; cwd: string | undefined }[] = []
  on('process.run', async (_: unknown, e: { argv: Argv; init?: { cwd?: string } }) => {
    calls.push({ argv: e.argv, cwd: e.init?.cwd })
    const answer = await run(e.argv, e.init?.cwd)
    const out = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (answer !== undefined) return out(answer.stdout, answer.exitCode)
    const [cmd = ''] = e.argv
    if (cmd === 'date') return out('-0500')
    if (cmd === 'ps') return out('1\n7\n11\n')
    return out('', 1)
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  if (gate === undefined) await clock.advance(0)
  const mount = (bodyColumns = 100) =>
    $.ui.mount({
      plugin: 'run-board',
      component: 'Pane',
      requestId: 'run-board',
      surface: 'terminal',
      props: { title: 'Autopilot runs', isFocused: true, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} },
    })
  return { ui: gate === undefined ? await mount() : undefined, calls, clock, mount }
}

/** The bar labels drawn lit: peach and bold, the phase in flight. */
const litLabels = async (ui: Ui): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' }))
    .filter(t => t.props?.color === PEACH && (t.props as { bold?: boolean } | undefined)?.bold === true)
    .map(t => (t.text ?? '').trim())

const isPrint = (argv: Argv): boolean => argv[0] === 'node' && argv.includes('--print')

/** The braille of the phase in flight: peach, and not its label. */
const liveGlyphs = async (ui: Ui): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' })).filter(t => t.props?.color === PEACH && /^[⠀-⣿]+$/.test(t.text ?? '')).map(t => t.text ?? '')

test("a running run's phase fills from its log, empties for a poll that cannot read it, and then misses nothing", async ($, on) => {
  const log = `${LOGS}/${S758}.log`
  const opened = '{"type":"tool_use","id":"X1","name":"Skill","input":{"skill":"code-review","args":"xhigh abc"}}\n'
  const calls = '{"type":"tool_use","id":"B1","name":"Bash","input":{"command":"ls"}}\n'.repeat(60)
  const files: Record<string, string> = {
    [`${LOGS}/status.json`]: runningStatus(),
    [S758_RECORD]: JSON.stringify(runningRecord()),
    [log]: opened,
  }
  const drawn = async (mount: () => Promise<Ui>) => {
    const ui = await mount()
    const glyphs = await liveGlyphs(ui)
    await ui.unmount()
    return glyphs
  }
  const { ui, clock, mount } = await pollPane($, on, files)
  const atStart = await liveGlyphs(ui)
  await ui.unmount()
  files[log] = opened + calls
  await clock.advance(5000)
  const filled = await drawn(mount)
  expect(filled).not.toEqual(atStart)
  delete files[log]
  await clock.advance(5000)
  expect(await drawn(mount)).toEqual(atStart)
  files[log] = opened + calls
  await clock.advance(5000)
  expect(await drawn(mount)).toEqual(filled)
})

test('the record base passes the reader, and so does the --print answer', () => {
  expect(recordRead(JSON.stringify(RECORD_BASE)).kind).toBe('record')
  expect(recordRead(JSON.stringify(PRINT_BASE)).kind).toBe('record')
})

test("a running run draws its record's stage, phases and clock, whatever its progress text says", async ($, on) => {
  const { ui, calls } = await pollPane(
    $,
    on,
    {
      [`${LOGS}/status.json`]: runningStatus(),
      [S758_RECORD]: JSON.stringify(runningRecord()),
      [`${LOGS}/${S758}.progress`]: S758_PROGRESS,
    },
    argv => (isPrint(argv) ? { exitCode: 0, stdout: JSON.stringify({ ...PRINT_BASE, stage: 'committing' }) } : undefined),
  )
  expect(await litLabels(ui)).toEqual(['xhigh'])
  expect(await has(ui, 'xhigh 9m')).toBe(true)
  expect(await headerFigures(ui)).toEqual(['30m · $3.00'])
  expect(calls.filter(c => isPrint(c.argv))).toEqual([])
  await ui.unmount()
})

test('a record of a version the board does not know draws no run, says it is newer, and never asks --print', async ($, on) => {
  // A whole record with its own stage, and a field v1 would refuse: a board that checks fields first reads it as old.
  const newer = { ...runningRecord({ stage: 'observations' }), version: 2, phases: 'every phase' }
  const { ui, calls } = await pollPane(
    $,
    on,
    {
      [`${LOGS}/status.json`]: runningStatus(),
      [S758_RECORD]: JSON.stringify(newer),
      [`${LOGS}/${S758}.progress`]: S758_PROGRESS,
    },
    argv => (isPrint(argv) ? { exitCode: 0, stdout: JSON.stringify({ ...runningRecord({ stage: 'committing' }) }) } : undefined),
  )
  expect(await has(ui, 'the record is newer than the board')).toBe(true)
  expect(await litLabels(ui)).toEqual([])
  expect(await has(ui, 'observations')).toBe(false)
  expect(await has(ui, 'committing')).toBe(false)
  expect(calls.filter(c => isPrint(c.argv))).toEqual([])
  await ui.unmount()
})

test('a --print answer of a version the board does not know draws the newer line too', async ($, on) => {
  const { ui } = await pollPane(
    $,
    on,
    { [`${LOGS}/status.json`]: runningStatus(), [`${LOGS}/${S758}.progress`]: S758_PROGRESS, [`${SOURCES.main}/scripts/run-status.mjs`]: '' },
    argv => (isPrint(argv) ? { exitCode: 0, stdout: JSON.stringify({ ...runningRecord({ stage: 'observations' }), version: 2 }) } : undefined),
  )
  expect(await has(ui, 'the record is newer than the board')).toBe(true)
  expect(await litLabels(ui)).toEqual([])
  await ui.unmount()
})

test('a status.json of a version the board does not know draws no board and says it is newer', async ($, on) => {
  const { ui } = await pollPane($, on, {
    [`${LOGS}/status.json`]: runningStatus({ version: 2 }),
    [S758_RECORD]: JSON.stringify(runningRecord()),
  })
  expect(await has(ui, 'status.json is newer than the board')).toBe(true)
  expect(await has(ui, 'S758')).toBe(false)
  await ui.unmount()
})

for (const [name, status] of [
  ['a missing status.json', undefined],
  ['a status.json with no sources', JSON.stringify({ ...JSON.parse(runningStatus()), sources: undefined })],
  ['a status.json whose sources name no strings', JSON.stringify({ ...JSON.parse(runningStatus()), sources: { main: 7 } })],
] as const) {
  test(`${name} draws the no-sources line alone, with no loop and no unqueued brief`, async ($, on) => {
    const files: Record<string, string> = {
      [S758_RECORD]: JSON.stringify(runningRecord()),
      [`${HOME}/Library/Logs/shootsfilm-archloop/.lock/pid`]: '7\n',
      [`${HOME}/Library/Logs/shootsfilm-archloop/2026-10-31-1600/progress`]: '',
    }
    if (status !== undefined) files[`${LOGS}/status.json`] = status
    const { ui } = await pollPane($, on, files, argv =>
      argv[0] === 'git' && argv[1] === 'ls-tree'
        ? { exitCode: 0, stdout: '100644 blob d777\tdocs/briefs/kickoff-sitting-s777-on-deck.md\n' }
        : argv[0] === 'git' && argv[1] === 'cat-file'
          ? { exitCode: 0, stdout: '# S777\n\n**Mode: autopilot.**\n' }
          : undefined,
    )
    expect(await has(ui, 'status.json names no sources')).toBe(true)
    expect(await has(ui, 'S777')).toBe(false)
    expect(await has(ui, 'S758')).toBe(false)
    expect(await has(ui, '2026-10-31-1600')).toBe(false)
    await ui.unmount()
  })
}

test("status.json's sources name the main checkout and the loop's log directory", async ($, on) => {
  const { ui, calls } = await pollPane(
    $,
    on,
    {
      [`${LOGS}/status.json`]: runningStatus(),
      [S758_RECORD]: JSON.stringify(runningRecord()),
      [`${SOURCES.archloop_log_dir}/.lock/pid`]: '7\n',
      [`${SOURCES.archloop_log_dir}/2026-10-31-1600/progress`]: '',
      [`${SOURCES.archloop_log_dir}/2026-10-31-1600/p1/review.log`]: '',
    },
    argv => (argv[0] === 'git' && argv[1] === 'ls-tree' ? { exitCode: 0, stdout: '' } : undefined),
  )
  expect(await has(ui, '2026-10-31-1600')).toBe(true)
  expect([...new Set(calls.filter(c => c.argv[0] === 'git').map(c => c.cwd))]).toEqual([SOURCES.main])
  await ui.unmount()
})

// ---------- the build loop ----------

const PAGELOOP = '/src/shootsfilm-pageloop'
const PAGELOOP_RUN = `${PAGELOOP}/2026-10-31-1500`
// One round done, then a plan, and the build of S758, which runs on its own card.
const PAGELOOP_PROGRESS = `${stampedAt([
  [NOW - 109 * MIN, 'check: shelf started'],
  [NOW - 107 * MIN, 'check: shelf exited 1: shelf: 0 differences, 40 not built'],
  [NOW - 107 * MIN, 'stage: plan-1 started'],
  [NOW - 100 * MIN, 'stage: plan-1 exited 0 ($2.00)'],
  [NOW - 40 * MIN, 'round: shelf 1: 12 rows closed, 28 rows and 2 findings left ($25.00), origin/main a..b'],
  [NOW - 40 * MIN, 'stage: plan-2 started'],
  [NOW - 30 * MIN, 'stage: plan-2 exited 0 ($4.00)'],
  [NOW - 30 * MIN, `autopilot: ${BRIEFS}${S758.replace('kickoff-sitting-', '')}.md started`],
])}\n`
const pageloopFiles = (extra: Record<string, string> = {}): Record<string, string> => ({
  [`${LOGS}/status.json`]: runningStatus(),
  [S758_RECORD]: JSON.stringify(runningRecord()),
  [`${PAGELOOP}/.lock/pid`]: '7\n',
  [`${PAGELOOP_RUN}/progress`]: PAGELOOP_PROGRESS,
  [`${PAGELOOP_RUN}/findings-shelf.json`]: JSON.stringify([{ id: 1, state: 'open' }, { id: 2, state: 'fixed' }]),
  [`${PAGELOOP_RUN}/parked-1.json`]: JSON.stringify([{ item: 'lamp', question: 'Should the lamp stay lit?' }]),
  [`${SOURCES.main}/scripts/lib/your-page-clicks.mjs`]: '',
  ...extra,
})
const isSliceRead = (argv: Argv): boolean => argv[0] === 'node' && argv.includes('-e')
const sliceAnswer = (argv: Argv): RunAnswer => (isSliceRead(argv) ? { exitCode: 0, stdout: JSON.stringify([{ name: 'shelf', count: 40 }, { name: 'labels', count: 12 }, { name: 'search', count: 48 }]) } : undefined)

test('the build loop draws one card from its folder beside the architecture loop, and tags its sitting', async ($, on) => {
  const { ui, calls, clock } = await pollPane($, on, pageloopFiles(), sliceAnswer)
  for (const text of ['build loop', 'slice 1 of 3', '12 of 100 checks', 'labels 12 · search 48', '12 of 40 closed', '1 of 2 fixed', '1 waits on you', '◇ Should the lamp stay lit?', '(build loop)']) {
    expect([text, await has(ui, text)]).toEqual([text, true])
  }
  await clock.advance(5000)
  // The slices are read once per mtime of the file that names them.
  expect(calls.filter(c => isSliceRead(c.argv)).length).toBe(1)
  await ui.unmount()
})

test('a build loop whose process is gone keeps its card, and a missing file costs only its own part', async ($, on) => {
  const files = pageloopFiles({ [`${PAGELOOP}/.lock/pid`]: '99\n' })
  delete files[`${PAGELOOP_RUN}/findings-shelf.json`]
  const { ui } = await pollPane($, on, files)
  expect(await has(ui, 'loop gone, no finished line')).toBe(true)
  expect(await has(ui, '12 of 40 closed')).toBe(true)
  expect(await has(ui, '1 waits on you')).toBe(true)
  expect(await has(ui, 'of 2 fixed')).toBe(false)
  expect(await has(ui, '(build loop)')).toBe(false)
  await ui.unmount()
})

test("each round's review file gives its row the findings it found and fixed", async ($, on) => {
  const progress = PAGELOOP_PROGRESS.replace(
    'round: shelf 1:',
    `stage: review-1 started\nat: ${iso(NOW - 40 * MIN)}\nstage: review-1 exited 0 ($2.00)\nat: ${iso(NOW - 40 * MIN)}\nround: shelf 1:`,
  )
  const review = JSON.stringify({ earlier: [{ id: 'f1', state: 'fixed' }], found: [{ where: 'frame R3', says: 'a' }, { where: 'frame R4', says: 'b' }] })
  const files = pageloopFiles({
    [`${PAGELOOP_RUN}/progress`]: progress,
    [`${PAGELOOP_RUN}/review-1.json`]: review,
    [`${PAGELOOP_RUN}/findings-1.json`]: JSON.stringify([{ id: 'f1', state: 'open' }]),
  })
  const { ui } = await pollPane($, on, files, sliceAnswer)
  expect(await has(ui, '     +2      1')).toBe(true)
  await ui.unmount()
})

test('a dry run newer than the last real run is skipped', async ($, on) => {
  const dry = `${stampedAt([[NOW - 9 * MIN, 'check: till started'], [NOW - 8 * MIN, 'finished: ended: the dry run launched nothing. ($1.00, 1 min)']])}\n`
  const { ui } = await pollPane($, on, pageloopFiles({ [`${PAGELOOP}/.lock/pid`]: '99\n', [`${PAGELOOP}/2026-10-31-1640/progress`]: dry }))
  expect(await has(ui, '12 of 40 closed')).toBe(true)
  await ui.unmount()
})

test('between sittings the board counts the loop as running and shows what it does', async ($, on) => {
  const idle = JSON.stringify({ ...JSON.parse(runningStatus()), running: [] })
  const progress = `${PAGELOOP_PROGRESS}${stampedAt([[NOW - 10 * MIN, `autopilot: ${BRIEFS}x.md exited 0 ($9.00)`], [NOW - 9 * MIN, 'check: shelf started']])}\n`
  const files = pageloopFiles({ [`${LOGS}/status.json`]: idle, [`${PAGELOOP_RUN}/progress`]: progress, [`${PAGELOOP_RUN}/check-shelf-2.log`]: '' })
  const { ui } = await pollPane($, on, files, argv =>
    argv[0] === 'grep' ? { exitCode: 0, stdout: 'Running 9 tests using 1 worker\n  ✓    1 [chromium] › a/b.spec.ts:1:2 › The shelf › Press · phone (9.5s)\n' } : undefined,
  )
  expect(await has(ui, 'TESTING')).toBe(false)
  expect(await has(ui, '● check')).toBe(true)
  expect(await has(ui, 'of 9 tests')).toBe(true)
  expect(await has(ui, 'The shelf › Press · phone')).toBe(true)
  const one = tileFace('1', 'running')
  expect(await has(ui, one.top)).toBe(true)
  await ui.unmount()
})

test('a check that hangs says so from its log', async ($, on) => {
  const progress = `${PAGELOOP_PROGRESS}${stampedAt([[NOW - 10 * MIN, `autopilot: ${BRIEFS}x.md exited 0 ($9.00)`], [NOW - 9 * MIN, 'check: shelf started']])}\n`
  const files = pageloopFiles({ [`${PAGELOOP_RUN}/progress`]: progress, [`${PAGELOOP_RUN}/check-shelf-2.log`]: '' })
  const { ui } = await pollPane($, on, files, argv =>
    argv[0] === 'tail' && (argv.at(-1) ?? '').endsWith('check-shelf-2.log') ? { exitCode: 0, stdout: 'probe: the lamp stays open: never lit\n' } : undefined,
  )
  expect(await has(ui, '● check hung')).toBe(true)
  expect(await has(ui, 'the lamp stays open: never lit')).toBe(true)
  await ui.unmount()
})

// The loop planning its third round, with S758 still running on its own card.
const PLANNING_PROGRESS = `${PAGELOOP_PROGRESS}${stampedAt([[NOW - 10 * MIN, `autopilot: ${BRIEFS}x.md exited 0 ($9.00)`], [NOW - 9 * MIN, 'stage: plan-3 started']])}\n`

test("a planning loop draws its plan's newest call however much of its log came after it", async ($, on) => {
  const files = pageloopFiles({ [`${PAGELOOP_RUN}/progress`]: PLANNING_PROGRESS, [`${PAGELOOP_RUN}/plan-3.log`]: `${logOf(RUN_CALL, longResults())}\n` })
  const { ui } = await pollPane($, on, files, tailOf(files))
  expect(await has(ui, '● plan 9m')).toBe(true)
  expect(await has(ui, 'Bash: Run the tests')).toBe(true)
  await ui.unmount()
})

test('a planning loop whose plan log could not be read draws no action', async ($, on) => {
  const files = pageloopFiles({ [`${PAGELOOP_RUN}/progress`]: PLANNING_PROGRESS })
  // Only `tail` could read the log.
  const { ui } = await pollPane($, on, files, tailOf({ [`${PAGELOOP_RUN}/plan-3.log`]: `${RUN_CALL}\n` }))
  expect(await has(ui, 'no action logged yet')).toBe(true)
  expect(await has(ui, 'Bash: Run the tests')).toBe(false)
  await ui.unmount()
})

test("a running run's log and the plan's log are each read once, and a poll over neither grown reads neither again", async ($, on) => {
  const files = pageloopFiles({ [`${PAGELOOP_RUN}/progress`]: PLANNING_PROGRESS })
  const looks: Record<string, number> = {}
  // Each read of a log's text or size looks it up once.
  const checksCall = RUN_CALL.replace('Run the tests', 'Run the checks')
  for (const [path, text] of [[`${LOGS}/${S758}.log`, `${checksCall}\n`], [`${PAGELOOP_RUN}/plan-3.log`, `${RUN_CALL}\n`]] as const) {
    Object.defineProperty(files, path, { enumerable: true, get: () => ((looks[path] = (looks[path] ?? 0) + 1), text) })
  }
  const { ui, clock } = await pollPane($, on, files)
  expect(await has(ui, 'Bash: Run the checks')).toBe(true)
  expect(await has(ui, 'Bash: Run the tests')).toBe(true)
  const first = { ...looks }
  await clock.advance(5000)
  expect(await has(ui, 'Bash: Run the checks')).toBe(true)
  expect(await has(ui, 'Bash: Run the tests')).toBe(true)
  // The second poll only sizes each log: one reader's `keep` does not forget the other's log.
  expect(Object.keys(looks).map(p => (looks[p] ?? 0) - (first[p] ?? 0))).toEqual([1, 1])
  await ui.unmount()
})

test('the build loop puts nothing on the hint line', () => {
  const raw = statusOf({})
  const buildLoop = buildLoopOf({ name: '2026-10-31-1500', progress: PAGELOOP_PROGRESS, earlier: [], isLive: true, now: NOW, page: null, launch: null, checkLog: null, tool: null, findings: { open: 1, fixed: 0 }, reviews: {}, questions: ['Which lamp?'], idle: 0, answered: ['Which hook?'], logs: {}, hung: null })
  expect(buildLoop?.questions).toEqual(['Which lamp?'])
  expect(statusLine(buildBoard(raw, new Set(), NOW, { buildLoop }))).toBe(statusLine(buildBoard(raw, new Set(), NOW)))
  expect(inFlight(buildBoard(raw, new Set(), NOW, { buildLoop }))).toBe(0)
})

// ---------- the loop card's reads ----------

const SAPPHIRE = '#7dc4e4'
// The loop's run folder starts at 15:00, so the loop has run 1h49m at NOW.
const LOOP_TIME = '1h49m'
/** The build loop's progress: a check and a plan that cost $6.40, then `after`. */
const loopProgress = (...after: [number, string][]): string =>
  `${stampedAt([
    [NOW - 100 * MIN, 'check: shelf started'],
    [NOW - 98 * MIN, 'check: shelf exited 1: shelf: 0 differences, 40 not built'],
    [NOW - 98 * MIN, 'stage: plan-1 started'],
    [NOW - 90 * MIN, 'stage: plan-1 exited 0 ($6.40)'],
    ...after,
  ])}\n`
const BUILD_STARTED: [number, string] = [NOW - 30 * MIN, `autopilot: ${S758_BRIEF} started`]
const BUILD_HELD: [number, string] = [NOW - 30 * MIN, `waiting: ${S758_BRIEF} is queued or running`]
const S758_AT_20 = runningStatus({}, { session_cost: 20 })
const NO_RUN = JSON.stringify({ ...JSON.parse(runningStatus()), running: [] })

/** Each card header's right-hand figures, `1h49m · $26.40`, in drawing order. */
const headerFigures = async (ui: Ui): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' })).map(t => t.text ?? '').filter(t => /^(?:[\w ]+ · )+\$[\d,.]+$/.test(t))
const costOf = (figures: string): string => figures.split(' · ').at(-1) ?? ''
const clocksOf = (figures: string): string => figures.replace(/ · \$[\d,.]+$/, '')
/** The round in flight's row, which opens on `▸`. */
const liveRound = async (ui: Ui): Promise<string | undefined> => (await ui.findAll({ type: 'Text' })).map(t => t.text ?? '').find(t => t.startsWith('▸'))

test("a building loop's cost adds its sitting's spend, the figure the sitting's own card keeps", async ($, on) => {
  const { ui } = await pollPane($, on, pageloopFiles({ [`${LOGS}/status.json`]: S758_AT_20, [`${PAGELOOP_RUN}/progress`]: loopProgress(BUILD_STARTED) }))
  expect((await headerFigures(ui)).map(costOf)).toEqual(['$26.40', '$20.00'])
  expect(await liveRound(ui)).toMatch(/ \$26$/)
  await ui.unmount()
})

test("a building loop whose sitting has no run on the board counts its own spend alone", async ($, on) => {
  const { ui } = await pollPane($, on, pageloopFiles({ [`${LOGS}/status.json`]: NO_RUN, [`${PAGELOOP_RUN}/progress`]: loopProgress(BUILD_STARTED) }))
  expect((await headerFigures(ui)).map(costOf)).toEqual(['$6.40'])
  expect(await liveRound(ui)).toMatch(/ \$6$/)
  await ui.unmount()
})

for (const [how, start, end] of [
  ['exits', BUILD_STARTED, `autopilot: ${S758_BRIEF} exited 0 ($20.00)`],
  ['was waited on', BUILD_HELD, `waited: ${S758_BRIEF} ($20.00)`],
] as const) {
  for (const [listed, status] of [['still lists the run', S758_AT_20], ['lists no run', NO_RUN]] as const) {
    test(`once the build ${how}, the loop counts it once while status.json ${listed}`, async ($, on) => {
      const progress = loopProgress(start, [NOW - 2 * MIN, end])
      const { ui } = await pollPane($, on, pageloopFiles({ [`${LOGS}/status.json`]: status, [`${PAGELOOP_RUN}/progress`]: progress }))
      expect(costOf((await headerFigures(ui))[0] ?? '')).toBe('$26.40')
      expect(await has(ui, '● build S758')).toBe(false)
      await ui.unmount()
    })
  }
}

/**
 * The board while the build loop builds S758: S758 at its xhigh review for
 * 9 minutes, $20 in, its newest call `Bash: Run the checks`. `record` null
 * leaves S758 with no record, and `alive` false its launcher gone.
 */
function heldBoard(more: { progress?: string; page?: { name: string; count: number | null }[] | null; record?: RecordRead | null; alive?: boolean; questions?: string[]; idle?: number; hung?: string | null } = {}): Board {
  const raw = parseStatus(S758_AT_20)
  if (raw === null) throw new Error('status did not parse')
  const buildLoop = buildLoopOf({
    name: '2026-10-31-1500',
    progress: more.progress ?? loopProgress(BUILD_STARTED),
    earlier: [],
    isLive: true,
    now: NOW,
    page: more.page ?? null,
    launch: null,
    checkLog: null,
    tool: null,
    findings: { open: 1, fixed: 0 },
    reviews: {},
    questions: more.questions ?? ['Should the lamp stay lit?'],
    idle: more.idle ?? 0,
    answered: [],
    logs: {},
    hung: more.hung ?? null,
  })
  const record = more.record === undefined ? runRead() : more.record
  return buildBoard(raw, new Set(more.alive === false ? [1] : [1, 11]), NOW, {
    buildLoop,
    records: record === null ? {} : { [S758_BRIEF]: record },
    runLogs: { [S758_BRIEF]: { action: { text: 'Bash: Run the checks', sinceMs: null }, events: [] } },
  })
}
const ACTION = 'Bash: Run the checks'
const countOf = async (ui: Ui, text: string): Promise<number> => (await ui.findAll({ type: 'Text' })).filter(t => t.text === text).length
const LOOP_PAGE = [{ name: 'shelf', count: 40 }, { name: 'labels', count: 12 }]

for (const columns of [76, 60]) {
  test(`each card's header draws its run's clock alone, ${columns - 4} cells inside the card`, async ($, on) => {
    const { ui } = await mountBoard($, on, heldBoard(), {}, columns)
    expect((await headerFigures(ui)).map(clocksOf)).toEqual([LOOP_TIME, '30m'])
    await ui.unmount()
  })
}

/** The bar's label row: the Text after the bar, which opens on braille, has a gap between blocks and ends on its `⡇` cap. */
const labelRowOf = async (ui: Ui): Promise<{ bar: string; labels: string }> => {
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text ?? '')
  const at = texts.findIndex(t => t.endsWith('⡇') && t.includes(' ') && /^[⠀-⣿][⠀-⣿⋮ ]*$/.test(t))
  const rest = texts.slice(at + 1)
  return { bar: texts[at] ?? '', labels: rest.find(t => t.length > 1 && !/^[⠀-⣿⋮ ]+$/.test(t) && t.trim().split(/ +/).length > 1) ?? '' }
}
/** S692's board with its record at `phases`, the live one opened `minutes` ago. */
const litBoard = (phases: object[], minutes: number, recent: Ended[] = []) =>
  buildBoard(S684_STATUS, new Set([1, 11]), NOW, {
    recent,
    records: { [`${BRIEFS}s692-design-tokens.md`]: runRead({ phases, phase_since: iso(NOW - minutes * MIN), note: null }) },
  })

for (const columns of [100, 60]) {
  test(`the lit label carries its phase's clock, whole, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, phaseClockBoard(recentWithCycles([12, 20, 30])), {}, columns)
    const { bar, labels } = await labelRowOf(ui)
    expect(labels).toContain('cycle 1 9m')
    expect(labels.length <= bar.length).toBe(true)
    expect(await coloursOf(ui, '9m')).toEqual([PEACH])
    await ui.unmount()
  })

  test(`a lit label's clock turns red past the phase's median, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, phaseClockBoard(recentWithCycles([4, 6, 8])), {}, columns)
    expect((await labelRowOf(ui)).labels).toContain('cycle 1 9m')
    expect(await coloursOf(ui, '9m')).toEqual([RED])
    await ui.unmount()
  })

  test(`a sitting at its savor reads its clock on the savor label, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, litBoard([{ label: 'savor', short: 'savor', state: 'live' }, ...phasesAt(2, -1)], 3), {}, columns)
    const { bar, labels } = await labelRowOf(ui)
    expect(labels.startsWith('savor 3m')).toBe(true)
    expect(labels.length <= bar.length).toBe(true)
    await ui.unmount()
  })

  test(`a lit label that would pass the cap ends at it, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, litBoard(phasesAt(1, 4), 9), {}, columns)
    const { bar, labels } = await labelRowOf(ui)
    expect(labels.endsWith('archive 9m')).toBe(true)
    expect(labels.length).toBe(bar.length)
    await ui.unmount()
  })

  test(`the round's build step carries its own clock, red past its guess, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, heldBoard(), {}, columns)
    expect(await has(ui, '● build S758 30m')).toBe(true)
    expect(await coloursOf(ui, ' 30m')).toEqual([PEACH])
    await ui.unmount()
  })
}

test("the round's build step reads red once it passes the guess an earlier round's build gives", async ($, on) => {
  const progress = loopProgress(
    [NOW - 90 * MIN, `autopilot: ${BRIEFS}s9101-oak-planks.md started`],
    [NOW - 80 * MIN, `autopilot: ${BRIEFS}s9101-oak-planks.md exited 0 ($5.00)`],
    [NOW - 40 * MIN, 'round: shelf 1: 1 row closed, 39 rows and 0 findings left ($11.40), origin/main a..b'],
    [NOW - 40 * MIN, 'stage: plan-2 started'],
    [NOW - 35 * MIN, 'stage: plan-2 exited 0 ($1.00)'],
    BUILD_STARTED,
  )
  const { ui } = await mountBoard($, on, heldBoard({ progress }))
  expect(await has(ui, '● build S758 30m')).toBe(true)
  expect(await coloursOf(ui, ' 30m')).toEqual([RED])
  await ui.unmount()
})

for (const folded of [false, true]) {
  test(`the loop card holds its sitting's bar and action under its header${folded ? ', folded' : ''}, and the lane card keeps its header alone`, async ($, on) => {
    expect(FOLD_KEY.loop).toBe('l')
    const { ui } = await mountBoard($, on, heldBoard(), folded ? { loop: true } : {})
    expect((await liveGlyphs(ui)).length).toBe(1)
    expect(await countOf(ui, ACTION)).toBe(1)
    const action = await firstAt(ui, ACTION)
    expect(action > (await firstAt(ui, '◐ build loop'))).toBe(true)
    expect(action < (await firstAt(ui, 'S758 run-board-reads-record'))).toBe(true)
    expect(await has(ui, '(build loop)')).toBe(true)
    // What waits on Todd stays when folded; the rounds fold away.
    expect(await has(ui, '◇ Should the lamp stay lit?')).toBe(true)
    expect(await has(ui, 'closed  found  fixed')).toBe(!folded)
    const buttons: Drawn[] = await ui.findAll({ type: 'Button' })
    expect(buttons.some(x => x.props?.hotkey === 'l')).toBe(true)
    await ui.unmount()
  })
}

test("the sitting's rows sit above the slice strip", async ($, on) => {
  const { ui } = await mountBoard($, on, heldBoard({ page: LOOP_PAGE }))
  const action = await firstAt(ui, ACTION)
  expect(action > (await firstAt(ui, 'build loop'))).toBe(true)
  expect(action < (await firstAt(ui, 'slice 1 of 2'))).toBe(true)
  await ui.unmount()
})

for (const columns of [100, 63]) {
  test(`a folded loop card's header carries its summary, cut before its clock and cost, at ${columns} columns`, async ($, on) => {
    const b = heldBoard()
    const summary = foldSummary('loop', b)
    // 40 checks and 1 finding are left: the work the slice still has.
    expect(summary).toBe('41 left · round 1 · build S758')
    const { ui } = await mountBoard($, on, b, { loop: true }, columns)
    const head = (await ui.findAll({ type: 'Text' })).map(t => t.text ?? '').find(t => t.startsWith('◐ build loop'))
    // The slice once, then the summary, whose tail gives way first.
    expect(head?.startsWith('◐ build loop shelf · 41 left')).toBe(true)
    expect(head?.split('shelf').length).toBe(2)
    expect((await headerFigures(ui))[0]).toBe(`${LOOP_TIME} · $26.40`)
    await ui.unmount()
  })
}

test("a folded loop card counts the slice's checks and findings left together until both are done", () => {
  const b = heldBoard()
  const loop = b.buildLoop
  if (loop === null) throw new Error('no loop')
  const with_ = (l: Partial<typeof loop>): string => foldSummary('loop', { ...b, buildLoop: { ...loop, ...l } })
  expect(with_({ left: 6, findings: { open: 10, fixed: 0 } })).toBe('16 left · round 1 · build S758')
  // Findings that could not be read leave the checks alone, as a fraction, so the count is never short.
  expect(with_({ left: 6, findings: null })).toBe('34 of 40 checks · round 1 · build S758')
  // A slice with nothing left says how many checks it closed.
  expect(with_({ left: 0, findings: { open: 0, fixed: 3 } })).toBe('40 of 40 checks · round 1 · build S758')
  expect(with_({ left: null })).toBe('40 checks · round 1 · build S758')
})

for (const [how, start, end] of [
  ['exits', BUILD_STARTED, `autopilot: ${S758_BRIEF} exited 0 ($20.00)`],
  ['was waited on', BUILD_HELD, `waited: ${S758_BRIEF} ($20.00)`],
] as const) {
  test(`once the build ${how} while status.json still lists the run, the run's own card draws its bar and action again`, async ($, on) => {
    const { ui } = await mountBoard($, on, heldBoard({ progress: loopProgress(start, [NOW - 2 * MIN, end]) }))
    expect((await liveGlyphs(ui)).length).toBe(1)
    expect(await countOf(ui, ACTION)).toBe(1)
    expect((await firstAt(ui, ACTION)) > (await firstAt(ui, 'S758 run-board-reads-record'))).toBe(true)
    await ui.unmount()
  })
}

test('a run the loop did not start draws its bar and action on its own card, as today', async ($, on) => {
  const progress = loopProgress([NOW - 30 * MIN, `autopilot: ${BRIEFS}s9102-brass-hooks.md started`])
  const { ui } = await mountBoard($, on, heldBoard({ progress }))
  expect((await liveGlyphs(ui)).length).toBe(1)
  expect(await countOf(ui, ACTION)).toBe(1)
  expect((await firstAt(ui, ACTION)) > (await firstAt(ui, 'S758 run-board-reads-record'))).toBe(true)
  expect(await has(ui, '(build loop)')).toBe(false)
  await ui.unmount()
})

test('a run with no record has no phases, so the loop card draws no rows for it and its lane card stays whole', async ($, on) => {
  const b = heldBoard({ record: null })
  // Its line is its stage from status.json alone.
  const line = phaseLine(b.running[0] as Run).text
  const { ui } = await mountBoard($, on, b)
  expect(await countOf(ui, line)).toBe(1)
  expect((await firstAt(ui, line)) > (await firstAt(ui, 'S758 run-board-reads-record'))).toBe(true)
  await ui.unmount()
})

for (const [name, more, line] of [
  ['whose record is newer', { record: { kind: 'newer' } as RecordRead }, 'the record is newer than the board'],
  ['whose launcher is gone', { alive: false }, 'launcher gone, no finished line'],
] as const) {
  test(`a held run ${name} draws its line at the loop card's top, once`, async ($, on) => {
    const { ui } = await mountBoard($, on, heldBoard(more))
    expect(await countOf(ui, line)).toBe(1)
    const at = await firstAt(ui, line)
    expect(at > (await firstAt(ui, 'build loop'))).toBe(true)
    expect(at < (await firstAt(ui, 'S758 run-board-reads-record'))).toBe(true)
    await ui.unmount()
  })
}

/** The build loop card's border colour, and the grounds of every band the pane draws. */
const loopLook = async (ui: Ui): Promise<{ border: string | undefined; grounds: string[] }> => {
  const boxes: { text?: string; props?: { borderColor?: string } }[] = await (ui as unknown as { findAll: (q: { type: string }) => Promise<{ text?: string; props?: { borderColor?: string } }[]> }).findAll({ type: 'Box' })
  const card = boxes.filter(x => x.props?.borderColor !== undefined && /[◐✗●] build loop/.test(x.text ?? '')).at(-1)
  // A loud ground behind any words: a band.
  const grounds = (await ui.findAll({ type: 'Text' })).flatMap(t => {
    const ground = t.props?.backgroundColor
    return ground !== undefined && [PEACH, SAPPHIRE, YELLOW].includes(ground) ? [ground] : []
  })
  return { border: card?.props?.borderColor, grounds }
}

test('a building loop draws no band and a quiet border', async ($, on) => {
  const { ui } = await mountBoard($, on, heldBoard())
  expect(await loopLook(ui)).toEqual({ border: SURFACE2, grounds: [] })
  expect(await has(ui, 'BUILDING')).toBe(false)
  await ui.unmount()
})

test('a loop between sittings draws no band and a quiet border, and keeps its numerals', async ($, on) => {
  const progress = loopProgress(BUILD_STARTED, [NOW - 10 * MIN, `autopilot: ${S758_BRIEF} exited 0 ($20.00)`], [NOW - 9 * MIN, 'stage: plan-2 started'])
  const { ui } = await mountBoard($, on, heldBoard({ progress }))
  expect(await loopLook(ui)).toEqual({ border: SURFACE2, grounds: [] })
  expect(await has(ui, 'PLANNING')).toBe(false)
  expect(await has(ui, 'minutes')).toBe(true)
  await ui.unmount()
})

test('a hung check draws no band and the quiet border, and says hung once', async ($, on) => {
  const progress = loopProgress(BUILD_STARTED, [NOW - 10 * MIN, `autopilot: ${S758_BRIEF} exited 0 ($20.00)`], [NOW - 9 * MIN, 'check: shelf started'])
  const hung = "expect(locator('#step-code')).toBeVisible stays open: the page is quiet but for a setInterval"
  const { ui } = await mountBoard($, on, heldBoard({ progress, hung }))
  expect(await loopLook(ui)).toEqual({ border: SURFACE2, grounds: [] })
  expect(await has(ui, 'CHECK HUNG')).toBe(false)
  expect(await has(ui, '◐ build loop')).toBe(true)
  expect(await has(ui, '● check hung')).toBe(true)
  expect(await has(ui, 'waiting for #step-code to be visible · a timer holds the page')).toBe(true)
  // The probe's own line stays in reach, dim.
  const raw = (await ui.findAll({ type: 'Text' })).filter(t => (t.text ?? '').includes('toBeVisible stays open') && t.props?.color != null)
  expect(raw.length > 0 && raw.every(t => t.props?.color === OVERLAY0)).toBe(true)
  await ui.unmount()
})

for (const [name, parked, red, line] of [
  ['one blocking and three that block nothing', [{ item: 'lamp', question: 'Which lamp?' }, ...['a', 'b', 'c'].map(q => ({ item: '', question: q }))], 1, null],
  ['one blocking and four that block nothing', [{ item: 'lamp', question: 'Which lamp?' }, ...['a', 'b', 'c', 'd'].map(q => ({ item: '', question: q }))], 1, '◇ 4 more block nothing  dispatch.sh mine lists them'],
  ['a question with no item', [{ question: 'Which lamp?' }, ...['a', 'b', 'c', 'd'].map(q => ({ item: '', question: q }))], 1, '◇ 4 more block nothing  dispatch.sh mine lists them'],
  ['two blocking and four that block nothing', [{ item: 'lamp', question: 'Which lamp?' }, { question: 'Which hook?' }, ...['a', 'b', 'c', 'd'].map(q => ({ item: '', question: q }))], 2, '◇ 4 more block nothing  dispatch.sh mine lists them'],
] as const) {
  test(`parked: ${name} draws ${red} red and ${line === null ? 'no' : 'one'} yellow line, and counts only what blocks`, async ($, on) => {
    const { ui } = await pollPane($, on, pageloopFiles({ [`${PAGELOOP_RUN}/parked-1.json`]: JSON.stringify(parked) }))
    const texts = (await ui.findAll({ type: 'Text' })).filter(t => (t.text ?? '').startsWith('◇ '))
    expect(texts.filter(t => t.props?.color === RED && !(t.text ?? '').includes('block nothing')).length).toBe(red)
    const idle = texts.map(t => t.text ?? '').filter(t => t.includes('block nothing') && t.includes('lists them'))
    expect(idle).toEqual(line === null ? [] : [line])
    expect(await coloursOf(ui, '◇ 4 more block nothing  ')).toEqual(line === null ? [] : [YELLOW])
    expect(await has(ui, `${red} ${red === 1 ? 'waits' : 'wait'} on you`)).toBe(true)
    // The yours tile counts what blocks, in red.
    expect(await coloursOf(ui, tileFace(String(red), 'yours').top)).toContain(RED)
    expect(await coloursOf(ui, tileFace(String(red + 4), 'yours').top)).not.toContain(RED)
    await ui.unmount()
  })
}

type Asked = { item: string; question: string; slice: string | null; answered: boolean }
const asked = (question: string, more: Partial<Asked> = {}): Asked => ({ item: 'lamp', question, slice: 'shelf', answered: false, ...more })
const answerTo = (question: string, slice = 'shelf') => ({ question, slice, by: 'Todd', at: '2026-10-31', where: 'Lamp' })
/** The loop's log folder: `parked` in the newest run's folder, and `answers`, as text, beside the run folders. */
const askedFiles = (parked: readonly Asked[], answers?: string): Record<string, string> =>
  pageloopFiles({ [`${PAGELOOP_RUN}/parked-1.json`]: JSON.stringify(parked), ...(answers === undefined ? {} : { [`${PAGELOOP}/answered.json`]: answers }) })
/** The card's spans that start with `mark`, each with its colour; the row around a span has none. */
const marked = async (ui: Ui, mark: string): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' })).filter(t => t.props?.color !== undefined && (t.text ?? '').startsWith(mark)).map(t => `${t.text} ${t.props?.color}`)

test('counts only unanswered questions in wait on you', async ($, on) => {
  const idle = ['a', 'b', 'c', 'd'].map(q => asked(q, { item: '' }))
  const parked = [asked('Which lamp?'), asked('Which hook?', { answered: true }), ...idle, asked('e', { item: '', answered: true })]
  const { ui } = await pollPane($, on, askedFiles(parked))
  expect(await has(ui, '1 waits on you')).toBe(true)
  expect(await marked(ui, '◇ Which')).toEqual([`◇ Which lamp? ${RED}`])
  // The answered one of the five that block nothing leaves their count.
  expect(await has(ui, '◇ 4 more block nothing')).toBe(true)
  await ui.unmount()
})

test('draws an answered question as one dim line', async ($, on) => {
  const long = `Which lamp\nstands ${'over the till '.repeat(20)}at night?`
  const { ui } = await pollPane($, on, askedFiles([asked(long, { answered: true }), asked('Which hook?'), asked('Felt or cork?', { item: '', answered: true })]))
  const lines = await marked(ui, '✓ answered: ')
  expect(lines.length).toBe(2)
  expect(lines[0]).toMatch(new RegExp(`^✓ answered: Which lamp stands over the till .*… ${OVERLAY0}$`))
  expect(lines[1]).toBe(`✓ answered: Felt or cork? ${OVERLAY0}`)
  expect((await marked(ui, '')).filter(t => t.includes('over the till')).length).toBe(1)
  expect(await firstAt(ui, '✓ answered: ')).toBeGreaterThan(await firstAt(ui, '◇ Which hook?'))
  await ui.unmount()
})

test("reads the log folder's answered list for a parked file written before the answer", async ($, on) => {
  const { ui } = await pollPane($, on, askedFiles([asked('Which lamp?'), asked('Which hook?')], JSON.stringify([answerTo('Which lamp?')])))
  expect(await marked(ui, '✓ answered: ')).toEqual([`✓ answered: Which lamp? ${OVERLAY0}`])
  expect(await marked(ui, '◇ Which')).toEqual([`◇ Which hook? ${RED}`])
  expect(await has(ui, '1 waits on you')).toBe(true)
  await ui.unmount()
})

test('a question settled while the board reads its files is not drawn as one that waits', async ($, on) => {
  const files = askedFiles([], JSON.stringify([answerTo('Which lamp?')]))
  const path = `${PAGELOOP_RUN}/parked-1.json`
  let text = JSON.stringify([asked('Which lamp?')])
  // Both files lose the question right after the read of the parked one.
  Object.defineProperty(files, path, {
    enumerable: true,
    get: () => {
      const before = text
      text = '[]'
      files[`${PAGELOOP}/answered.json`] = '[]'
      return before
    },
  })
  const { ui } = await pollPane($, on, files)
  expect(await marked(ui, '◇ Which')).toEqual([])
  await ui.unmount()
})

for (const answers of ['[{"question":', '{}', '[null, 7, {"question": 7}]']) {
  test(`reads the parked entry alone when the log folder's list does not parse: ${answers}`, async ($, on) => {
    const { ui } = await pollPane($, on, askedFiles([asked('Which lamp?'), asked('Which hook?', { answered: true })], answers))
    expect(await marked(ui, '✓ answered: ')).toEqual([`✓ answered: Which hook? ${OVERLAY0}`])
    expect(await marked(ui, '◇ Which')).toEqual([`◇ Which lamp? ${RED}`])
    expect(await has(ui, '1 waits on you')).toBe(true)
    await ui.unmount()
  })
}

test('an answer on one slice leaves the same words on another slice waiting', async ($, on) => {
  const parked = [asked('Which lamp?'), asked('Which lamp?', { slice: 'labels' }), asked('Which lamp?', { slice: null })]
  const { ui } = await pollPane($, on, askedFiles(parked, JSON.stringify([answerTo('Which lamp?', 'labels')])))
  expect((await marked(ui, '✓ answered: ')).length).toBe(1)
  expect((await marked(ui, '◇ Which lamp?')).length).toBe(2)
  expect(await has(ui, '2 wait on you')).toBe(true)
  await ui.unmount()
})

test('yours counts only unanswered questions', async ($, on) => {
  const parked = ['a', 'b', 'c'].map(q => asked(q))
  const { ui } = await pollPane($, on, askedFiles([...parked, asked('d', { answered: true })], JSON.stringify([answerTo('a')])))
  // A 2 and a 3 share their top half.
  expect(await coloursOf(ui, tileFace('2', 'yours').top)).toContain(RED)
  expect(await coloursOf(ui, tileFace('2', 'yours').bottom)).toContain(RED)
  await ui.unmount()
})

test('the hint line and the toasts read the same with the loop holding its sitting', () => {
  const b = heldBoard()
  const raw = parseStatus(S758_AT_20)
  if (raw === null) throw new Error('status did not parse')
  const bare = buildBoard(raw, new Set([1, 11]), NOW, { records: { [S758_BRIEF]: runRead() }, runLogs: { [S758_BRIEF]: { action: { text: ACTION, sinceMs: null }, events: [] } } })
  expect(statusLine(b)).toBe(statusLine(bare))
  expect(inFlight(b)).toBe(inFlight(bare))
  expect(b.running.map(r => r.cost)).toEqual([20])
})

// ---------- finished runs from their records ----------

test("a finished run's block kind is status.json's kind when it is not null, else the record's, and a red one matches its own run", () => {
  const red = 'kickoff-sitting-s761-red-run'
  const split = 'kickoff-sitting-s762-split-run'
  const raw = statusOf({
    finished: [
      { entry: 1, brief: `${BRIEFS}s761-red-run.md`, lane: '', status: 0, outcome: 'x', kind: null, slot: 2, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) },
      { entry: 2, brief: `${BRIEFS}s762-split-run.md`, lane: '', status: 1, outcome: 'x', kind: 'split', slot: null, slot_taken: null, slot_released: null },
    ],
  })
  // The outcome's first word is `shipped`: a board that keys the kind on it reads no red deploy.
  const redEnd = { outcome: 'shipped', text: 'shipped; deploy failed (run 45149929776). ($8.00, 14 min)', kind: 'deploy-red', live: false, deploy_run: 45149929776 }
  const b = buildBoard(raw, new Set(), NOW, {
    endings: [ending(red, NOW - HOUR, redEnd, { launch_spans: [spanAt(2, -120, -60, false)] }), ending(split, NOW - 2 * HOUR, endOf('stopped: over the ceiling. ($3.00, 9 min)', 'decision'))],
    afters: { [`${BRIEFS}s762-split-run.md`]: [] },
    deployStages: { '45149929776': 'prod' },
  })
  expect(b.blocked.map(k => `${k.sitting} ${k.kind}`).sort()).toEqual(['S761 deploy-red', 'S762 split'])
  expect(b.blocked.find(k => k.sitting === 'S761')?.why).toBe('deploy failed · at production · run 45149929776 · 14m · $8.00')
  // Its bar takes the record's liveness: not live.
  expect(barsOf(b, 2)).toEqual(['S761 stopped -120..-60'])
})

test('a docs-only ship is live: RECENT lists it and BLOCKED does not', () => {
  const docs = { outcome: 'shipped', text: 'shipped; no deploy, because the run pushed docs only. ($2.00, 6 min)', kind: null, live: true, deploy_run: null }
  const endings = [ending('kickoff-sitting-s763-docs-only', NOW - HOUR, docs)]
  expect(recentOf(endings, []).map(d => `${d.sitting} ${d.minutes} ${d.usd}`)).toEqual(['S763 6 2'])
  expect(buildBoard(statusOf({}), new Set(), NOW, { endings, afters: { [`${BRIEFS}s763-docs-only.md`]: [] } }).blocked).toEqual([])
})

test("RECENT's medians read the record's phase_ms, and a record with no end draws in neither RECENT nor BLOCKED", () => {
  const live = endOf('shipped; production is live (run 1). ($9.00, 40 min)')
  const timed = ending('kickoff-sitting-s764-timed', NOW - HOUR, live, { phase_ms: [{ label: 'cycle 1', ms: 600000 }, { label: 'simplify', ms: 120000 }] })
  expect(recentOf([timed], []).map(d => d.phaseMs)).toEqual([{ 'cycle 1': 600000, simplify: 120000 }])
  const open = ending('kickoff-sitting-s765-no-end', NOW - HOUR, null)
  expect(recentOf([open], [])).toEqual([])
  expect(buildBoard(statusOf({}), new Set(), NOW, { endings: [open], afters: { [`${BRIEFS}s765-no-end.md`]: [] } }).blocked).toEqual([])
})

// A finished run that the board finds by name, S761, with no record off its `run_record`.
const FIN = 'kickoff-sitting-s761-finished-run'
const FIN_LIVE = endOf('shipped; production is live (run 3). ($12.00, 42 min)')
const finishedStatus = () =>
  JSON.stringify({
    version: 1,
    sources: SOURCES,
    dispatcher: 1,
    running: [],
    queued: [],
    finished: [{ entry: 4, brief: `docs/briefs/${FIN}.md`, lane: '', status: 0, outcome: 'x', kind: null, slot: null, slot_taken: null, slot_released: null, run_record: '/elsewhere/s761.run.json' }],
  })
/** The files a poll of S761 reads: status.json, its progress file, its brief and the owner, each at NOW unless `mtimes` says. */
const finFiles = (more: Record<string, string> = {}): Record<string, string> => ({
  [`${LOGS}/status.json`]: finishedStatus(),
  [`${LOGS}/${FIN}.progress`]: stampedAt([[NOW - 2 * HOUR, 'slot: 1'], [NOW - HOUR, 'finished: shipped; production is live (run 3). ($12.00, 42 min)']]),
  [`${SOURCES.main}/docs/briefs/${FIN}.md`]: '# S761',
  [`${SOURCES.main}/scripts/run-status.mjs`]: '',
  ...more,
})
// What `--print` printed for S761, from the base as `--print` prints it.
const FIN_PRINTED = JSON.stringify({ ...PRINT_BASE, end: FIN_LIVE, launch_spans: [] })
const isFinPrint = (argv: Argv): boolean =>
  isPrint(argv) && argv[1] === `${SOURCES.main}/scripts/run-status.mjs` && argv[3] === `${LOGS}/${FIN}.progress` && argv[4] === `${SOURCES.main}/docs/briefs/${FIN}.md`

test("a finished run's record sits at <sources.log_dir>/<name>.run.json, off LOG_DIR and off its run_record", async ($, on) => {
  const stopped = recordJson(endOf('stopped: read the handoff. ($1.00, 3 min)', 'decision'))
  const { ui, calls } = await pollPane($, on, finFiles({
    [`${SOURCES.log_dir}/${FIN}.run.json`]: recordJson(FIN_LIVE),
    [`${LOGS}/${FIN}.run.json`]: stopped,
    '/elsewhere/s761.run.json': stopped,
  }))
  expect(await has(ui, '42m')).toBe(true)
  expect(calls.filter(c => isPrint(c.argv))).toEqual([])
  await ui.unmount()
})

// The session names its own worktree, so a handoff is not found by the run's name: S926's was in
// `s926-unreadable-deploy`, and an early savor's is in `s<n>-early-savor` or the like.
const TREES = `${SOURCES.main}/.claude/worktrees`
const asks = (question: string): string => `# S761\n\n**Stop:** 6.\n\n**Question:** ${question}\n`
/** S761 stopped for a decision, its node kept in the queue, with `more` files. */
const stoppedFiles = (more: Record<string, string>): Record<string, string> => ({
  ...finFiles(),
  [`${LOGS}/status.json`]: JSON.stringify({
    version: 1,
    sources: SOURCES,
    dispatcher: 1,
    running: [],
    queued: [{ entry: 4, brief: `docs/briefs/${FIN}.md`, lane: '', reason: '', cause: null, stop: 'decision' }],
    finished: [],
  }),
  ...more,
})
const FIN_DECISION = endOf('stopped: read the handoff. ($1.00, 3 min)', 'decision')

test("a decision block asks the question of the handoff the record names, in whatever worktree it is", async ($, on) => {
  const handoff = `${TREES}/s761-relaunch-2/handoff/${FIN}.md`
  const { ui } = await pollPane($, on, stoppedFiles({
    [`${SOURCES.log_dir}/${FIN}.run.json`]: recordJson(FIN_DECISION, { handoff }),
    [handoff]: asks('keep the old door?'),
    // A handoff of the same run in another worktree, newer than the record's.
    [`${TREES}/other/handoff/${FIN}.md`]: asks('the wrong one?'),
  }), () => undefined, { [handoff]: NOW - HOUR })
  expect(await has(ui, 'S761 asks: keep the old door?')).toBe(true)
  await ui.unmount()
})

test("a stop whose record names no handoff, as an early savor's, asks the newest handoff of its run in any worktree", async ($, on) => {
  const older = `${TREES}/s761-first-try/handoff/${FIN}.md`
  const { ui } = await pollPane(
    $,
    on,
    stoppedFiles({
      [older]: asks('the older one?'),
      [`${TREES}/s761-early-savor/handoff/${FIN}.md`]: asks('keep the old door?'),
      [`${TREES}/zz-other-run/handoff/kickoff-sitting-s762-other.md`]: asks('another run?'),
    }),
    argv => (isFinPrint(argv) ? { exitCode: 0, stdout: JSON.stringify({ ...PRINT_BASE, end: FIN_DECISION, launch_spans: [] }) } : undefined),
    { [older]: NOW - HOUR },
  )
  expect(await has(ui, 'S761 asks: keep the old door?')).toBe(true)
  await ui.unmount()
})

for (const [name, files] of [
  ['a run with no record', () => finFiles()],
] as const) {
  test(`${name} draws what --print prints, run in the main checkout`, async ($, on) => {
    const { ui, calls } = await pollPane($, on, files(), argv => (isFinPrint(argv) ? { exitCode: 0, stdout: FIN_PRINTED } : undefined))
    expect(await has(ui, '42m')).toBe(true)
    expect(calls.filter(c => isFinPrint(c.argv)).map(c => c.cwd)).toEqual([SOURCES.main])
    await ui.unmount()
  })
}

for (const [name, answer] of [
  ['exits 1, its stdout a record', { exitCode: 1, stdout: FIN_PRINTED }],
  ['exits 0 with no stdout', { exitCode: 0, stdout: '' }],
  ['exits 0 with stdout that is no JSON', { exitCode: 0, stdout: 'TypeError: x is not a function' }],
] as const) {
  test(`a --print that ${name} draws the run from status.json alone`, async ($, on) => {
    const { ui } = await pollPane($, on, finFiles(), argv => (isFinPrint(argv) ? answer : undefined))
    expect(await has(ui, '42m')).toBe(false)
    await ui.unmount()
  })
}

test('a red end with no deploy run asks gh for no run', async ($, on) => {
  const broke = endOf('stopped: the hook stayed red. ($4.00, 11 min)', 'run-broke')
  const { calls } = await pollPane($, on, finFiles({ [`${SOURCES.log_dir}/${FIN}.run.json`]: recordJson(broke) }))
  expect(calls.filter(c => c.argv[0] === 'gh' && c.argv[1] === 'run' && c.argv[2] === 'view')).toEqual([])
})

test('two polls that overlap on one slow --print run it once', async ($, on) => {
  let release = () => {}
  const gate = new Promise<void>(r => (release = r))
  const { clock, calls, mount } = await pollPane(
    $,
    on,
    finFiles(),
    async argv => {
      if (!isFinPrint(argv)) return undefined
      await gate
      return { exitCode: 0, stdout: FIN_PRINTED }
    },
    {},
    gate,
  )
  // The test clock does not wait for a poll, so the second starts while the first's --print is held.
  const first = clock.advance(0)
  await new Promise(r => setTimeout(r, 20))
  const second = clock.advance(5000)
  await new Promise(r => setTimeout(r, 20))
  release()
  await first
  await second
  await new Promise(r => setTimeout(r, 20))
  expect(calls.filter(c => isFinPrint(c.argv)).length).toBe(1)
  const ui = await mount()
  expect(await has(ui, '42m')).toBe(true)
  await ui.unmount()
})

// ---------- unqueued briefs and plan costs through the owner ----------

// S780 is a brief nothing queues, at blob d0d758; S682 shipped, its record by name; the ledger is PLAN_LEDGER.
const DECK_BLOB = 'd0d758'
const DECK_LS = `100644 blob ${DECK_BLOB}\tdocs/briefs/kickoff-sitting-s780-deck-brief.md\n`
const DECK_PRINTED = JSON.stringify({ ...PRINT_BASE, end: null, mode: 'autopilot', epic: null, after: ['S758'], split_from: [], cycles: 3 })
const LEDGER_PATH = `${HOME}/.claude/token-ledger.jsonl`
const LEDGER_TEXT = `${PLAN_LEDGER}\n`
const S682_RUN = 'kickoff-sitting-s682-dom-wait-quiet'
const deckFiles = (): Record<string, string> => ({
  [`${LOGS}/status.json`]: JSON.stringify({ version: 1, sources: SOURCES, dispatcher: 1, running: [], queued: [], finished: [] }),
  [`${LOGS}/${S682_RUN}.progress`]: stampedAt([[NOW - 2 * HOUR, 'slot: 1'], [NOW - HOUR, 'finished: shipped; production is live (run 1). ($22.40, 60 min)']]),
  [`${SOURCES.log_dir}/${S682_RUN}.run.json`]: recordJson(endOf('shipped; production is live (run 1). ($22.40, 60 min)')),
  [`${SOURCES.main}/scripts/run-status.mjs`]: '',
  [LEDGER_PATH]: LEDGER_TEXT,
})
/** Whether argv is the board's piped --print of S780's blob: pipefail, /dev/stdin, the main checkout's owner, the sha. */
const isDeckPrint = (argv: Argv): boolean =>
  argv[0] === 'sh' &&
  (argv[2] ?? '').startsWith('set -o pipefail;') &&
  (argv[2] ?? '').includes('--print /dev/null /dev/stdin') &&
  argv[4] === `${SOURCES.main}/scripts/run-status.mjs` &&
  argv.slice(5).join(' ') === DECK_BLOB

/**
 * The commands of a poll over deckFiles: the listing, S780's print by `deck`,
 * the plan costs by `plans` (asked in the main checkout only), and the ledger,
 * whose `origin/main` sha `sha()` answers.
 */
function deckRun(deck: () => RunAnswer | Promise<RunAnswer>, plans: () => RunAnswer, sha: () => string = () => MAIN_SHA) {
  return (argv: Argv, cwd: string | undefined): RunAnswer | Promise<RunAnswer> => {
    if (argv[0] === 'git' && argv[1] === 'ls-tree') return { exitCode: 0, stdout: DECK_LS }
    if (argv[0] === 'git' && argv[1] === 'rev-parse') return { exitCode: 0, stdout: `${sha()}\n` }
    if (isDeckPrint(argv)) return deck()
    if (isPlanCosts(argv)) return cwd === SOURCES.main ? plans() : { exitCode: 1, stdout: '' }
    if (argv[0] === 'stat') return { exitCode: 0, stdout: String(LEDGER_TEXT.length) }
    return undefined
  }
}

test("an unqueued brief draws what --print prints for its blob, and the plan column what plan-costs.mjs prints", async ($, on) => {
  const { ui, calls } = await pollPane(
    $,
    on,
    deckFiles(),
    deckRun(() => ({ exitCode: 0, stdout: DECK_PRINTED }), () => ({ exitCode: 0, stdout: PLAN_COSTS_STDOUT })),
  )
  // S758 has shipped, so S780 is a root that reads its own note.
  expect(await rowMarks(ui, 'S780')).toEqual([{ glyph: '◇', glyphColor: TEXT, idColor: TEXT }])
  expect(await has(ui, 'not queued')).toBe(true)
  expect((await costBox(ui, 'S780 deck-brief')).squares.join('')).toMatch(/^■■■ /)
  expect(await has(ui, '+$6')).toBe(true)
  expect(calls.filter(c => isPlanCosts(c.argv)).map(c => c.cwd)).toEqual([SOURCES.main])
  expect(calls.filter(c => isPlanCosts(c.argv)).map(c => c.argv[2])).toEqual([LEDGER_PATH])
  await ui.unmount()
})

test('a ledger that cannot be read draws no spend line, and the next poll that reads it draws every spend', async ($, on) => {
  const files = deckFiles()
  const spend = JSON.stringify({ kind: 'commit', ts: iso(NOW - MIN), cost: { usd: 5 } })
  files[LEDGER_PATH] = `${spend}\n`
  const { ui, clock, mount } = await pollPane($, on, files)
  expect(await has(ui, '$5 14d')).toBe(true)
  await ui.unmount()
  delete files[LEDGER_PATH]
  await clock.advance(5000)
  const unread = await mount()
  expect(await has(unread, '14d')).toBe(false)
  await unread.unmount()
  files[LEDGER_PATH] = `${spend}\n${spend}\n`
  await clock.advance(5000)
  const again = await mount()
  expect(await has(again, '$10 14d')).toBe(true)
  await again.unmount()
})

for (const [name, answer] of [
  ['exits 1', { exitCode: 1, stdout: '' }],
  ['exits 0 with stdout that is no S<n> object', { exitCode: 0, stdout: '{"plan":{"S682":"6","x":1},"build":{}}' }],
  ['exits 0 with the flat shape of one S<n> object', { exitCode: 0, stdout: '{"S682":6}' }],
  ['exits 0 with a build part that holds a string', { exitCode: 0, stdout: '{"plan":{"S682":6},"build":{"S958":"12"}}' }],
  ['exits 0 with no build part', { exitCode: 0, stdout: '{"plan":{"S682":6}}' }],
] as const) {
  test(`a plan-costs.mjs that ${name} draws no plan cell, and the sparkline still draws`, async ($, on) => {
    const { ui } = await pollPane($, on, deckFiles(), deckRun(() => ({ exitCode: 0, stdout: DECK_PRINTED }), () => answer))
    expect(await has(ui, '+$6')).toBe(false)
    expect(await has(ui, '14d')).toBe(true)
    await ui.unmount()
  })
}

test('plan-costs.mjs runs once per ledger size and origin/main sha, and again on a new sha or after a refusal', async ($, on) => {
  let sha = MAIN_SHA
  let refuse = false
  const { clock, calls } = await pollPane(
    $,
    on,
    deckFiles(),
    deckRun(
      () => ({ exitCode: 0, stdout: DECK_PRINTED }),
      () => (refuse ? { exitCode: 1, stdout: '' } : { exitCode: 0, stdout: PLAN_COSTS_STDOUT }),
      () => sha,
    ),
  )
  const asked = () => calls.filter(c => isPlanCosts(c.argv)).length
  await clock.advance(5000)
  expect(asked()).toBe(1)
  sha = 'beef'.padEnd(40, '1')
  await clock.advance(5000)
  expect(asked()).toBe(2)
  refuse = true
  sha = 'face'.padEnd(40, '2')
  await clock.advance(5000)
  await clock.advance(5000)
  expect(asked()).toBe(4)
})

test('a poll that overlaps a push draws the plan costs of the new origin/main, not those still being read for the old', async ($, on) => {
  const NEXT_SHA = 'beef'.padEnd(40, '1')
  let sha = MAIN_SHA
  const held: ((a: RunAnswer) => void)[] = []
  const run = deckRun(() => ({ exitCode: 0, stdout: DECK_PRINTED }), () => undefined, () => sha)
  const { clock, mount } = await pollPane(
    $,
    on,
    deckFiles(),
    (argv, cwd) => (isPlanCosts(argv) ? new Promise<RunAnswer>(r => held.push(r)) : run(argv, cwd)),
    {},
    Promise.resolve(),
  )
  const settle = () => new Promise(r => setTimeout(r, 30))
  const first = clock.advance(0)
  await settle()
  sha = NEXT_SHA
  const second = clock.advance(5000)
  await settle()
  held[0]?.({ exitCode: 0, stdout: '{"plan":{"S682":7},"build":{}}' })
  await settle()
  held[1]?.({ exitCode: 0, stdout: '{"plan":{"S682":8},"build":{}}' })
  await first
  await second
  await settle()
  const ui = await mount()
  expect(await has(ui, '+$8')).toBe(true)
  await ui.unmount()
})

test('a hand run draws hand in its time cell and its build cost from plan-costs.mjs', async ($, on) => {
  const registry = JSON.stringify({ claims: { s958: { slug: 'gallery-pass', at: 'x', record: { archived: iso(NOW - 3 * HOUR) } } } })
  const run = deckRun(() => ({ exitCode: 0, stdout: DECK_PRINTED }), () => ({ exitCode: 0, stdout: PLAN_COSTS_STDOUT }))
  const { ui } = await pollPane($, on, deckFiles(), (argv, cwd) => {
    if (argv[0] === 'git' && argv[1] === 'ls-tree') return { exitCode: 0, stdout: `${DECK_LS}100644 blob 5ee958\tdocs/briefs/sittings.json\n` }
    if (argv[0] === 'git' && argv[1] === 'cat-file' && argv.includes('5ee958')) return { exitCode: 0, stdout: registry }
    return run(argv, cwd)
  })
  expect(await coloursOf(ui, 'hand')).toEqual(['#939ab7'])
  expect(await has(ui, '$12')).toBe(true)
  expect(await has(ui, 'gallery-pass')).toBe(true)
  await ui.unmount()
})

for (const [name, deck] of [
  ['exits 1 with a record on stdout', (): RunAnswer | Promise<RunAnswer> => ({ exitCode: 1, stdout: DECK_PRINTED })],
  ['rejects', (): RunAnswer | Promise<RunAnswer> => Promise.reject(new Error('spawn failed'))],
] as const) {
  test(`an unqueued brief's --print that ${name} draws the brief unread, and the next poll that answers draws its own note`, async ($, on) => {
    let failed = false
    const once = (): RunAnswer | Promise<RunAnswer> => {
      if (failed) return { exitCode: 0, stdout: DECK_PRINTED }
      failed = true
      return deck()
    }
    const { ui, clock, calls, mount } = await pollPane($, on, deckFiles(), deckRun(once, () => ({ exitCode: 0, stdout: PLAN_COSTS_STDOUT })))
    // An unread brief has no mode yet, so it needs a decision pass.
    expect(await has(ui, 'S780 deck-brief')).toBe(true)
    expect(await has(ui, 'needs a decision pass')).toBe(true)
    expect(await has(ui, 'not queued')).toBe(false)
    await ui.unmount()
    await clock.advance(5000)
    expect(calls.filter(c => isDeckPrint(c.argv)).length).toBe(2)
    const again = await mount()
    expect(await has(again, 'not queued')).toBe(true)
    expect(await has(again, 'needs a decision pass')).toBe(false)
    await again.unmount()
  })
}

// ---------- each launch, each run, each brief its own ----------

test("an earlier launch that stopped keeps its stopped bar after a later launch of the brief ships", () => {
  const brief = `${BRIEFS}s700-relaunched.md`
  const raw = statusOf({
    finished: [
      { entry: 1, brief, lane: '', status: 1, outcome: 'x', kind: 'decision', slot: 1, slot_taken: iso(NOW - 5 * HOUR), slot_released: iso(NOW - 4 * HOUR) },
      { entry: 2, brief, lane: '', status: 0, outcome: 'x', kind: null, slot: 2, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) },
    ],
  })
  // The record is the latest launch's: it shipped, and it holds both launches' spans.
  const record = { launch_spans: [spanAt(1, -300, -240, false), spanAt(2, -120, -60, true)] }
  const b = buildBoard(raw, new Set(), NOW, { endings: [ending('kickoff-sitting-s700-relaunched', NOW - HOUR, endOf('shipped; production is live (run 1). ($9.00, 60 min)'), record)], afters: {} })
  expect(barsOf(b, 1)).toEqual(['S700 stopped -300..-240'])
  expect(barsOf(b, 2)).toEqual(['S700 live -120..-60'])
})

test('a stopped launch whose span a fresh relaunch erased draws from status.json', () => {
  const brief = `${BRIEFS}s700-relaunched.md`
  const raw = statusOf({
    finished: [
      { entry: 1, brief, lane: '', status: 1, outcome: 'x', kind: 'decision', slot: 1, slot_taken: iso(NOW - 5 * HOUR), slot_released: iso(NOW - 4 * HOUR) },
      { entry: 2, brief, lane: '', status: 0, outcome: 'x', kind: null, slot: 2, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) },
    ],
  })
  // The relaunch emptied the progress file, so the record holds its own span alone.
  const record = { launch_spans: [spanAt(2, -120, -60, true)] }
  const b = buildBoard(raw, new Set(), NOW, { endings: [ending('kickoff-sitting-s700-relaunched', NOW - HOUR, endOf('shipped; production is live (run 1). ($9.00, 60 min)'), record)], afters: {} })
  expect(barsOf(b, 1)).toEqual(['S700 stopped -300..-240'])
  expect(barsOf(b, 2)).toEqual(['S700 live -120..-60'])
})

test("a relaunch that has not written its slot line draws on status.json's slot, beside the launch its record still holds", () => {
  const brief = `${BRIEFS}s700-relaunched.md`
  const raw = statusOf({
    running: [{ entry: 5, brief, lane: '', pid: 11, started: iso(NOW - 10 * MIN), session_cost: 0, slot: 3, slot_taken: iso(NOW - 10 * MIN), slot_released: null }],
  })
  const records = { [brief]: runRead({ launch_spans: [spanAt(2, -240, -120, false)] }) }
  const b = buildBoard(raw, new Set([11]), NOW, { records, endings: [], afters: {} })
  expect(barsOf(b, 1)).toEqual([])
  expect(barsOf(b, 2)).toEqual(['S700 stopped -240..-120'])
  expect(barsOf(b, 3)).toEqual(['S700 running -10..0'])
})

test("a landed run whose record is newer than the board draws on status.json's slot, to its release", () => {
  const brief = `${BRIEFS}s701-newer-record.md`
  const raw = statusOf({
    running: [{ entry: 5, brief, lane: '', pid: 11, started: iso(NOW - 60 * MIN), session_cost: 1, slot: 3, slot_taken: iso(NOW - 60 * MIN), slot_released: iso(NOW - 10 * MIN) }],
  })
  const b = buildBoard(raw, new Set([11]), NOW, { records: { [brief]: { kind: 'newer' } }, endings: [], afters: {} })
  expect(barsOf(b, 1)).toEqual([])
  expect(barsOf(b, 3)).toEqual(['S701 running -60..-10'])
})

test('a finished run whose record is newer than the board is named on one line, and its --print answer is kept', async ($, on) => {
  const newer = JSON.stringify({ ...JSON.parse(recordJson(FIN_LIVE)), version: 2 })
  const { ui, clock, calls } = await pollPane($, on, finFiles(), argv => (isFinPrint(argv) ? { exitCode: 0, stdout: newer } : undefined))
  expect(await has(ui, 'S761: the record is newer than the board')).toBe(true)
  expect(await has(ui, '42m')).toBe(false)
  await ui.unmount()
  await clock.advance(5000)
  expect(calls.filter(c => isFinPrint(c.argv)).length).toBe(1)
})

test('a run whose .limit marker is in the log directory waits on the limit, and reads its tool again once the marker goes', async ($, on) => {
  const marker = `${SOURCES.log_dir}/${S758}.limit`
  const files: Record<string, string> = {
    [`${LOGS}/status.json`]: runningStatus(),
    [S758_RECORD]: JSON.stringify(runningRecord()),
    [marker]: '1796479200',
  }
  const { ui, clock } = await pollPane($, on, files)
  expect(await has(ui, 'waiting on limit')).toBe(true)
  delete files[marker]
  await clock.advance(5000)
  expect(await has(ui, 'waiting on limit')).toBe(false)
  await ui.unmount()
})

test('a run that waits on the limit says so on its phase line and the hint line, and a dead one says its launcher is gone', async () => {
  const raw = parseStatus(runningStatus())
  if (raw === null) throw new Error('status did not parse')
  const at = (pids: number[]) =>
    buildBoard(raw, new Set(pids), NOW, {
      records: { [S758_BRIEF]: runRead() },
      runLogs: { [S758_BRIEF]: { action: { text: 'Bash: Run the focused check', sinceMs: null }, events: [] } },
      limited: new Set([S758_BRIEF]),
    })
  const [run] = at([11]).running
  if (run === undefined) throw new Error('run missing')
  expect(phaseLine(run).text).toBe('waiting on limit')
  expect(statusLine(at([11]))).toBe('‖ S758 waiting on limit 30m │ $3.00')
  expect(statusLine(at([]))).toBe('✗ S758 launcher gone │ $3.00')
})

test('a dead run whose record is newer than the board says the launcher is gone', async ($, on) => {
  const { ui } = await pollPane(
    $,
    on,
    { [`${LOGS}/status.json`]: runningStatus({}, { pid: 99 }), [S758_RECORD]: JSON.stringify({ ...runningRecord(), version: 2 }) },
  )
  expect(await has(ui, 'launcher gone, no finished line')).toBe(true)
  expect(await has(ui, 'the record is newer than the board')).toBe(false)
  await ui.unmount()
})

test("an unqueued directory brief pipes its blobs to --print with a newline between them", async ($, on) => {
  const ls = `100644 blob a781\tdocs/briefs/s781-dir/README.md\n100644 blob b781\tdocs/briefs/s781-dir/cycles.md\n`
  const printed = JSON.stringify({ ...PRINT_BASE, end: null, mode: 'autopilot', epic: null, after: [], split_from: [], cycles: 2 })
  const { ui } = await pollPane($, on, deckFiles(), argv => {
    if (argv[0] === 'git' && argv[1] === 'ls-tree') return { exitCode: 0, stdout: ls }
    const script = argv[2] ?? ''
    if (argv[0] === 'sh' && script.includes('--print /dev/null /dev/stdin'))
      return script.includes('git cat-file blob "${2}" && echo && git cat-file blob "${3}"') && argv.slice(5).join(' ') === 'a781 b781'
        ? { exitCode: 0, stdout: printed }
        : { exitCode: 1, stdout: '' }
    return undefined
  })
  expect(await has(ui, 'S781 dir')).toBe(true)
  expect(await has(ui, 'not queued')).toBe(true)
  await ui.unmount()
})

// The queued records `write_status` in shootsfilm's scripts/dispatch.sh writes. The machine, waiting and
// soon records are its output under `./scripts/vt.sh test/scripts/dispatch-contract.test.mjs -t 'queues
// waiting behind its queued After'`, with status.json's queued list logged after the row's `machine` and
// `soon` assertions; each brief path names a sitting in place of the fixture's `kickoff-i.md`.
const NEXT_MACHINE = { entry: 1, brief: `${BRIEFS}s901-x.md`, lane: '', reason: 'a free slot', cause: { kind: 'slot' }, early: null, next: 'machine', mode: 'autopilot', stop: null }
const NEXT_WAITING = { entry: 2, brief: `${BRIEFS}s902-i.md`, lane: '', reason: 'S901', cause: { kind: 'after', waits_on: 'S901' }, early: null, next: 'waiting', mode: 'interactive', stop: null }
const NEXT_SOON = { entry: 3, brief: `${BRIEFS}s903-j.md`, lane: '', reason: 'S901', cause: { kind: 'after', waits_on: 'S901' }, early: null, next: 'soon', mode: 'interactive', stop: null }
// An interactive entry that nothing holds, as the same file's `next_of` rows assert it: `{ next: 'you', reason: '' }`.
const NEXT_YOU = { entry: 4, brief: `${BRIEFS}s904-k.md`, lane: '', reason: '', cause: null, early: null, next: 'you', mode: 'interactive', stop: null }
// A stopped node, from `jq -c '.queued[] | select(.stop != null)' ~/Library/Logs/shootsfilm-autopilot/status.json`.
const S769_RUN = 'kickoff-sitting-s769-red-deploy-fix'
const NODE = {
  entry: 460,
  brief: `docs/briefs/${S769_RUN}.md`,
  lane: '',
  reason: `autopilot: ${S769_RUN} started 14:39; follow it with scripts/autopilot.sh --watch docs/briefs/${S769_RUN}.md`,
  cause: null,
  early: null,
  next: 'you',
  mode: 'autopilot',
  stop: 'run-broke',
}
const NEXT_AFTERS = { [`${BRIEFS}s901-x.md`]: [], [`${BRIEFS}s902-i.md`]: ['S901'], [`${BRIEFS}s903-j.md`]: ['S901'], [`${BRIEFS}s904-k.md`]: [], [`docs/briefs/${S769_RUN}.md`]: [] }
const nextStatus = (queued: object[], finished: object[] = []) => parseStatus(JSON.stringify({ dispatcher: 1, running: [], queued, finished })) as NonNullable<ReturnType<typeof parseStatus>>

type Span = { text?: string; props?: { color?: string } }

/**
 * Each queue row drawn for `sitting` as its joint, glyph and id spans. A
 * row's glyph span sits just before its id span and its joint span just before
 * that, so a bar or a card that also names the sitting is not read.
 */
async function rowSpans(ui: Ui, sitting: string): Promise<{ joint: Span; glyph: Span; id: Span }[]> {
  const ts: Span[] = await ui.findAll({ type: 'Text' })
  const out: { joint: Span; glyph: Span; id: Span }[] = []
  for (let i = 2; i < ts.length; i++) {
    const [joint, glyph, id] = [ts[i - 2] ?? {}, ts[i - 1] ?? {}, ts[i] ?? {}]
    if (id.text === sitting && /^[●○‖◇] $/.test(glyph.text ?? '')) out.push({ joint, glyph, id })
  }
  return out
}

/** Each queue row's glyph for `sitting`, and the colours of its glyph and id spans. */
const rowMarks = async (ui: Ui, sitting: string): Promise<{ glyph: string; glyphColor: string; idColor: string }[]> =>
  (await rowSpans(ui, sitting)).map(r => ({ glyph: (r.glyph.text ?? '').trim(), glyphColor: r.glyph.props?.color ?? '', idColor: r.id.props?.color ?? '' }))

/** Each queue row's joint for `sitting`, with its colour. */
const jointsOf = async (ui: Ui, sitting: string): Promise<string[]> => (await rowSpans(ui, sitting)).map(r => `${r.joint.text ?? ''} ${r.joint.props?.color ?? ''}`)

test("a Todd node draws ◇, its id and its ◇ in the colour of its next, and the machine's draws ○", async ($, on) => {
  const b = buildBoard(nextStatus([NEXT_MACHINE, NEXT_WAITING, NEXT_SOON, NEXT_YOU]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(drawn(b.tree)).toEqual(['S901 a free slot', '├─S902', '└─S903', 'S904'])
  const { ui } = await mountBoard($, on, b)
  expect(await rowMarks(ui, 'S901')).toEqual([{ glyph: '○', glyphColor: BLUE, idColor: TEXT }])
  expect(await rowMarks(ui, 'S902')).toEqual([{ glyph: '◇', glyphColor: TEXT, idColor: TEXT }])
  expect(await rowMarks(ui, 'S903')).toEqual([{ glyph: '◇', glyphColor: YELLOW, idColor: YELLOW }])
  expect(await rowMarks(ui, 'S904')).toEqual([{ glyph: '◇', glyphColor: RED, idColor: RED }])
  await ui.unmount()
})

test('a stopped node is a BLOCKED card and one red ◇ root that reads blocked ↑, with no holds', async ($, on) => {
  const b = buildBoard(nextStatus([NODE]), new Set([1]), NOW, {
    afters: NEXT_AFTERS,
    endings: [ending(S769_RUN, NOW - 10 * MIN, endOf('autopilot: the run broke. ($4.00, 20 min)', 'run-broke'))],
  })
  expect(b.blocked.map(k => [k.sitting, k.kind, k.holds.length, k.nodeNext])).toEqual([['S769', 'run-broke', 0, 'you']])
  const rows = b.tree
  expect(rows.filter(r => r.sitting === 'S769').map(r => [r.kind, r.note])).toEqual([['block', 'blocked ↑']])
  const { ui } = await mountBoard($, on, b)
  expect(await has(ui, 'S769: the run broke')).toBe(true)
  expect(await rowMarks(ui, 'S769')).toEqual([{ glyph: '◇', glyphColor: RED, idColor: RED }])
  await ui.unmount()
})

test("a stopped node blocks as its stop, with no ending and over an older decision's ending", () => {
  const bare = buildBoard(nextStatus([NODE]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(bare.blocked.map(k => [k.sitting, k.kind, k.why])).toEqual([['S769', 'run-broke', NODE.reason]])
  const older = buildBoard(nextStatus([NODE], [{ entry: 400, brief: NODE.brief, lane: '', status: 1, outcome: 'stopped', kind: 'decision' }]), new Set([1]), NOW, {
    afters: NEXT_AFTERS,
    endings: [ending(S769_RUN, NOW - 600 * MIN, endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($2.00, 9 min)', 'decision'))],
  })
  expect(older.blocked.map(k => [k.sitting, k.kind])).toEqual([['S769', 'run-broke']])
})

test("a stop the board does not know blocks as run-broke and reads the node's reason as written", () => {
  const b = buildBoard(nextStatus([{ ...NODE, stop: 'paused' }]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(b.blocked.map(k => [k.kind, k.why])).toEqual([['run-broke', NODE.reason]])
})

test('a decision node with no ending draws no ? bar on the timeline', () => {
  const b = buildBoard(nextStatus([{ ...NODE, stop: 'decision' }]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(b.blocked.map(k => k.kind)).toEqual(['decision'])
  expect(b.timeline.you).toBeNull()
})

test('a queued next and stop that is null, a number or empty read as machine and null', () => {
  for (const v of [null, 7, '']) {
    const raw = parseStatus(JSON.stringify({ dispatcher: 1, running: [], queued: [{ ...NEXT_WAITING, next: v, stop: v }], finished: [] }))
    expect([raw?.queued[0]?.next, raw?.queued[0]?.stop]).toEqual(['machine', null])
  }
  const raw = parseStatus(JSON.stringify({ dispatcher: 1, running: [], queued: [NODE], finished: [] }))
  expect([raw?.queued[0]?.next, raw?.queued[0]?.mode, raw?.queued[0]?.stop]).toEqual(['you', 'autopilot', 'run-broke'])
})

test('a needs cause parses with its missing text, and one with no missing reads as null', () => {
  const needs = { kind: 'needs', missing: 'needs the Worker secret RESEND_KEY' }
  const raw = parseStatus(JSON.stringify({ dispatcher: 1, running: [], queued: [{ ...NEXT_YOU, cause: needs }, { ...NEXT_WAITING, cause: { kind: 'needs' } }], finished: [] }))
  expect(raw?.queued.map(q => q.cause)).toEqual([needs, null])
})

const nextFiles = (queued: object[]): Record<string, string> => ({ [`${LOGS}/status.json`]: JSON.stringify({ ...DEFAULT_STATUS, dispatcher: 1, running: [], queued, finished: [] }) })

test('a polled record with no next draws ○, and one whose next the board does not know draws ◇ noted with it', async ($, on) => {
  const { next: _, ...noNext } = NEXT_MACHINE
  const { ui } = await pollPane($, on, nextFiles([noNext, { ...NEXT_YOU, next: 'review' }]))
  expect(await rowMarks(ui, 'S901')).toEqual([{ glyph: '○', glyphColor: BLUE, idColor: TEXT }])
  expect(await rowMarks(ui, 'S904')).toEqual([{ glyph: '◇', glyphColor: TEXT, idColor: TEXT }])
  expect(await has(ui, 'review')).toBe(true)
  await ui.unmount()
})

test('a polled needs cause holds nothing in BLOCKED and is not counted held on the timeline', async ($, on) => {
  const needs = { ...NEXT_YOU, reason: 'needs the Worker secret RESEND_KEY', cause: { kind: 'needs', missing: 'needs the Worker secret RESEND_KEY' } }
  const { ui } = await pollPane($, on, nextFiles([needs]))
  expect(await has(ui, 'blocked')).toBe(false)
  expect(await has(ui, ' held')).toBe(false)
  expect(await rowMarks(ui, 'S904')).toEqual([{ glyph: '◇', glyphColor: RED, idColor: RED }])
  await ui.unmount()
})

/** The colour of the header tile's top row for `value` over `label`, or none when no tile draws it. */
const tileColour = async (ui: Ui, value: string, label: string): Promise<string[]> => coloursOf(ui, tileFace(value, label).top)

test('the third figure counts the records whose next is you, in red, and the hint line adds a plain ◇ N', async ($, on) => {
  const second = { ...NEXT_YOU, entry: 5, brief: `${BRIEFS}s905-l.md` }
  const review = { ...NEXT_MACHINE, next: 'review' }
  const b = buildBoard(nextStatus([review, NEXT_WAITING, NEXT_SOON, NEXT_YOU, second]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(statusLine(b)).toBe('○ 5 │ ◇ 2')
  const { ui } = await mountBoard($, on, b)
  expect(await tileColour(ui, '2', 'yours')).toEqual([RED])
  await ui.unmount()
})

test('with no record whose next is you, the third figure is a grey 0 and the hint line has no ◇', async ($, on) => {
  const b = buildBoard(nextStatus([NEXT_MACHINE, NEXT_SOON]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(statusLine(b)).toBe('○ 2')
  const { ui } = await mountBoard($, on, b)
  expect(await tileColour(ui, '0', 'yours')).toEqual([SURFACE2])
  await ui.unmount()
})

// An entry the dispatcher holds behind S769, in the shape `write_status` gives a wait on a sitting with no finished line.
const AFTER_NODE = { entry: 461, brief: `${BRIEFS}s770-after-node.md`, lane: '', reason: 'S769', cause: { kind: 'after', waits_on: 'S769' }, early: null, next: 'waiting', mode: 'autopilot', stop: null }
const NODE_AFTERS = { ...NEXT_AFTERS, [`${BRIEFS}s770-after-node.md`]: ['S769'] }

test('the timeline projects no bar for a stopped node, nor for an entry after it', () => {
  const b = buildBoard(nextStatus([NODE, AFTER_NODE]), new Set([1]), NOW, { afters: NODE_AFTERS, recent: endedOf([['S601', 60, 5]]) })
  expect(barsOf(b, 1).filter(x => x.startsWith('S769') || x.startsWith('S770'))).toEqual([])
})

test('an entry whose after cause names a stopped node is a hold under its block', () => {
  const b = buildBoard(nextStatus([NODE, AFTER_NODE]), new Set([1]), NOW, { afters: NODE_AFTERS })
  expect(b.blocked.map(k => [k.sitting, k.holds.map(h => h.sitting)])).toEqual([['S769', ['S770']]])
  expect(drawn(b.tree)).toEqual(['S769 blocked ↑ · holds 1', '└─S770'])
  // An after cause holds nothing by itself: an entry behind a sitting that is not stuck still waits in the queue.
  const free = buildBoard(nextStatus([NEXT_MACHINE, NEXT_WAITING]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(free.blocked).toEqual([])
})

test('a stopped node with no ending draws no strip and reads its reason, whatever its stop', () => {
  const b = buildBoard(nextStatus([{ ...NODE, stop: 'decision' }]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(b.blocked.map(k => [k.kind, k.why, k.strip.length])).toEqual([['decision', NODE.reason, 0]])
})

test('a stop the board does not know reads the reason even over an ending', () => {
  const b = buildBoard(nextStatus([{ ...NODE, stop: 'paused' }]), new Set([1]), NOW, {
    afters: NEXT_AFTERS,
    endings: [ending(S769_RUN, NOW - 10 * MIN, endOf('stopped: an older thing. ($2.00, 9 min)', 'run-broke'))],
  })
  expect(b.blocked.map(k => [k.kind, k.why])).toEqual([['run-broke', NODE.reason]])
})

test('a held issue brief draws only under its block, and a held brief with no mode needs a decision pass', () => {
  const issue = `docs/briefs/kickoff-527-gallery-race.md`
  const b = buildBoard(nextStatus([NODE]), new Set([1]), NOW, {
    afters: { ...NEXT_AFTERS, [issue]: ['S769'], [`${BRIEFS}s771-unread.md`]: ['S769'] },
    onDeck: [
      { sitting: '#527', slug: 'gallery-race', lane: 'fix', after: 'S769', mode: 'ready' },
      { sitting: 'S771', slug: 'unread', lane: 'fix', after: 'S769', mode: 'enrich' },
    ],
  })
  expect(b.onDeck).toEqual([])
  const rows = drawn(b.tree)
  expect(rows.filter(r => r.includes('527'))).toHaveLength(1)
  expect(rows).toContain('├─S771 needs a decision pass')
})

test('a stopped node counts in no waiting figure, and is Todd\'s with no next', () => {
  const { next: _, ...noNext } = NODE
  const b = buildBoard(nextStatus([noNext]), new Set([1]), NOW, { afters: NEXT_AFTERS })
  expect(statusLine(b)).toBe(undefined)
  expect(statusLine(buildBoard(nextStatus([NODE]), new Set([1]), NOW, { afters: NEXT_AFTERS }))).toBe('◇ 1')
  expect(foldSummary('queued', b)).toBe('')
  expect(b.tree.map(r => [r.sitting, r.kind, r.isTodds])).toEqual([['S769', 'block', true]])
})

test('epicColumns caps a long epic label and cuts it to leave the cells and the state their room', () => {
  const wide = epicColumns({ labels: ['nav', 'design system'], maxCells: 6, fixed: 20 }, 120)
  expect(wide).toEqual({ label: 13, cells: 6 })
  const capped = epicColumns({ labels: ['the strictness flags, then retire the guard layer'], maxCells: 4, fixed: 20 }, 120)
  expect(capped.label).toBe(24)
  const narrow = epicColumns({ labels: ['arranging by panels', 'the launcher and the dispatcher in parts'], maxCells: 44, fixed: 25 }, 48)
  expect(narrow).toEqual({ label: 17, cells: 6 })
  expect(narrow.label + narrow.cells + 25).toBeLessThanOrEqual(48)
  const cramped = epicColumns({ labels: ['the launcher and the dispatcher in parts'], maxCells: 2, fixed: 30 }, 40)
  expect(cramped).toEqual({ label: 10, cells: 2 })
})

test('clipLabel pads a short label and ends a long one in an ellipsis inside the width', () => {
  expect(clipLabel('nav', 6)).toBe('nav   ')
  expect(clipLabel('arranging by panels', 17)).toBe('arranging by pan…')
  expect(clipLabel('the launcher and the dispatcher', 17)).toBe('the launcher and…')
})

test('epicCellsShown cuts shipped cells first and keeps every running and to-come cell', () => {
  const cells = [...Array<'shipped'>(42).fill('shipped'), 'running' as const, 'todo' as const]
  expect(epicCellsShown(cells, 6)).toEqual({ cut: true, shown: ['shipped', 'shipped', 'shipped', 'running', 'todo'] })
  expect(epicCellsShown(['shipped', 'todo'], 6)).toEqual({ cut: false, shown: ['shipped', 'todo'] })
})

// One line `scripts/run-health.mjs` printed, with its paths and ids replaced: file events on time, one leftover.
const HEALTH_LINE =
  '{"version":1,"at":"2026-10-31T16:49:20.979Z","events":{"ok":true,"ms":11,"pid":341},"waiting":[],"overruns":[],"leftovers":[{"pid":4358,"minutes":14787,"command":"bash /var/folders/xx/T/autopilot-JvHYue/run.sh --run /var/folders/xx/T/autopilot-JvHYue/logs/queue/2"}]}'
const HEALTH_TREE = '/src/main/.claude/worktrees/s9001-tidy-lists'
const LATE = { ok: false, ms: null, pid: 341 }
const LATE_LINE = '⚠ file events not arriving · run: sudo kill 341'
const UNKNOWN_LINE = 'health unknown'
/** A report that finds nothing wrong, with each of `parts` in place of its own. */
const healthReport = (parts: object = {}): string => JSON.stringify({ ...JSON.parse(HEALTH_LINE), leftovers: [], ...parts })
const isHealth = (argv: Argv): boolean => argv[0] === 'node' && argv[1] === `${SOURCES.main}/scripts/run-health.mjs`

// A wait file, a queue ticket and a live run: each alone makes the board ask.
const WAIT_FILE = `${SOURCES.log_dir}/run-health.wait.77`
const TICKET = `${HOME}/.coolant/queue/12.json`
const idleStatus = (): string => runningStatus({ running: [] })
/** The files of an idle board over a checkout that holds the script, with `more` beside them. */
const healthFiles = (more: Record<string, string> = {}): Record<string, string> => ({
  [`${LOGS}/status.json`]: idleStatus(),
  [`${SOURCES.main}/scripts/run-health.mjs`]: '',
  ...more,
})

/** Records each toast, and answers the hint line as the board last drew it. Call it before the first poll. */
const hintRig = ($: any, on: any): { toasts: string[]; hint: () => Promise<string> } => {
  const toasts: string[] = []
  const tails: (string | undefined)[] = []
  on('ui.toast', (_: unknown, e: { text: string }) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.render', { component: 'PromptHint' }, (engine: any, e: { props: { tail?: string } }) => {
    tails.push(e.props.tail)
    const { Text } = engine.ui.resolve(e)
    return <Text>{e.props.tail ?? ''}</Text>
  })
  const hint = async (): Promise<string> => {
    await $.ui.render({
      component: 'PromptHint',
      surface: 'terminal',
      requestId: 'hint',
      viewport: { columns: 180, rows: 48, isFullscreen: true },
      props: { isDraft: false, isWorking: false, hint: '' },
    })
    return (tails[tails.length - 1] ?? '').trim()
  }
  return { toasts, hint }
}

/**
 * A board over `files`, its script answered by `answer(n)`, where `n` counts
 * the script's runs from 0. `look` mounts the pane and answers its health
 * lines, at `columns` wide when given, `hint` answers the hint line's tail, `tick` runs the next poll, and
 * `untilAsked` runs the polls up to the one that asks the script again.
 * An answer is drawn by a poll that ends after it settles. A test may change `files`
 * between polls, and `other` answers the board's other commands.
 */
async function healthBoard(
  $: any,
  on: any,
  files: Record<string, string>,
  answer: (n: number) => RunAnswer | Promise<RunAnswer>,
  other: (argv: Argv) => RunAnswer | Promise<RunAnswer> = () => undefined,
) {
  const { toasts, hint } = hintRig($, on)
  let runs = 0
  const { clock, mount, ui, calls } = await pollPane($, on, files, argv => (isHealth(argv) ? answer(runs++) : other(argv)))
  await ui.unmount()
  const tick = () => clock.advance(5000)
  const untilAsked = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await tick()
  }
  const look = async (columns?: number): Promise<{ lines: string[]; dims: string[]; isCard: boolean }> => {
    const pane = await mount(columns)
    const texts = (await pane.findAll({ type: 'Text' })).filter((t: any) => t.props?.wrap === 'wrap' && /^(⚠|⏸|health unknown|\d+ test leftovers? ·)/.test(t.text ?? ''))
    const isCard = (await pane.findAll({ type: 'Text' })).some((t: any) => t.text === 'health')
    await pane.unmount()
    return { lines: texts.map((t: any) => t.text), dims: texts.filter((t: any) => t.props?.dimColor === true).map((t: any) => t.text), isCard }
  }
  return { tick, untilAsked, look, hint, toasts, asked: () => calls.filter(c => isHealth(c.argv)).length }
}

const ok = (stdout: string): RunAnswer => ({ exitCode: 0, stdout })

test('late file events lead the pane and the hint line, with the command that ends the jam', async ($, on) => {
  const files = healthFiles({ [`${LOGS}/status.json`]: runningStatus() })
  const b = await healthBoard($, on, files, () => ok(healthReport({ events: LATE })))
  await b.tick()
  expect(await b.look()).toEqual({ lines: [LATE_LINE], dims: [], isCard: true })
  expect(await b.hint()).toMatch(/^⚠ file events not arriving · run: sudo kill 341 │ ● S758 /)
})

test('late file events with no pid name the service and no command', async ($, on) => {
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), () => ok(healthReport({ events: { ...LATE, pid: null } })))
  await b.tick()
  expect((await b.look()).lines).toEqual(['⚠ file events not arriving · fseventsd'])
})

test('each kind of problem draws its line, worst first, and the leftovers stay off the hint line', async ($, on) => {
  const all = {
    leftovers: [{ pid: 23003, minutes: 40, command: 'a' }, { pid: 49655, minutes: 50.5, command: 'b' }],
    overruns: [
      { seq: 1, worktree: HEALTH_TREE, minutes: 94.4, bar_minutes: 15.6 },
      { seq: 2, worktree: '/src/main/.claude/worktrees/tidy-desk', minutes: 33.6, bar_minutes: 15.6 },
    ],
    waiting: [{ pid: 9, worktree: HEALTH_TREE, since: iso(NOW - 4 * MIN) }],
    events: LATE,
  }
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), () => ok(healthReport(all)))
  await b.tick()
  expect((await b.look()).lines).toEqual([
    LATE_LINE,
    '⏸ S9001 build waiting 4m for file events',
    "⚠ S9001 build 1h34m · past this week's bar, 16m",
    "⚠ tidy-desk build 34m · past this week's bar, 16m",
    '⚠ b · 50m · 49655',
    '⚠ a · 40m · 23003',
  ])
  expect(await b.hint()).toBe(LATE_LINE)
})

test('a problem that is not a jam leads the hint line when it is the worst', async ($, on) => {
  const overruns = [{ seq: 1, worktree: HEALTH_TREE, minutes: 34, bar_minutes: 16 }]
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), () => ok(healthReport({ overruns })))
  await b.tick()
  expect(await b.hint()).toBe("⚠ S9001 build 34m · past this week's bar, 16m")
})

test("the script's own line draws its one leftover in the pane and nothing on the hint line", async ($, on) => {
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), () => ok(`${HEALTH_LINE}\n`))
  await b.tick()
  expect((await b.look()).lines).toEqual(['⚠ run.sh --run · 246h27m · 4358'])
  expect(await b.hint()).toBe('')
})

test('a healthy report draws no card', async ($, on) => {
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), n => ok(healthReport(n < 1 ? {} : { events: LATE })))
  await b.tick()
  expect(await b.look()).toEqual({ lines: [], dims: [], isCard: false })
  expect(await b.hint()).toBe('')
  expect(b.asked()).toBe(1)
  await b.untilAsked()
  expect((await b.look()).isCard).toBe(true)
})

/** The health lines of a report holding only `leftovers`, read at NOW and drawn `afterMs` later, `columns` wide when given. */
const leftoverLines = (leftovers: object[], afterMs = 0, columns?: number) => {
  const health = healthOf(healthReport({ leftovers }), NOW)
  return healthLines(health, NOW + afterMs, columns)
}
const DISPATCH = 'bash /src/main/scripts/dispatch.sh run --queue /tmp/q/2'

// Mutations: promote at 0m; keep the ⚠ on a settling line; draw the settling line undimmed.
test('a leftover under a minute old settles on one dim line with no ⚠', async ($, on) => {
  const leftovers = [{ pid: 57288, minutes: 0.5, command: DISPATCH }]
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), () => ok(healthReport({ leftovers })))
  await b.tick()
  expect(await b.look()).toEqual({ lines: ['1 test leftover · 57288'], dims: ['1 test leftover · 57288'], isCard: true })
  expect(await b.hint()).toBe('')
})

// Mutations: promote only past 1m; drop the pid; drop the name.
test('a leftover exactly a minute old gets its own ⚠ row: name, age, pid', () => {
  expect(leftoverLines([{ pid: 54673, minutes: 1, command: DISPATCH }])).toEqual([{ text: '⚠ dispatch.sh run · 1m · 54673', kind: 'leftover' }])
})

// Mutations: sort newest first; keep report order; fold the lingering into the settling line.
test('lingering leftovers draw oldest first, then the settling ones share a line', () => {
  const lines = leftoverLines([
    { pid: 100, minutes: 0.2, command: DISPATCH },
    { pid: 200, minutes: 5, command: 'node /src/app/serve.mjs dev' },
    { pid: 300, minutes: 431, command: DISPATCH },
    { pid: 400, minutes: 0.9, command: 'sh /x/w.sh' },
  ])
  expect(lines).toEqual([
    { text: '⚠ dispatch.sh run · 7h11m · 300', kind: 'leftover' },
    { text: '⚠ serve.mjs dev · 5m · 200', kind: 'leftover' },
    { text: '2 test leftovers · 100 400', kind: 'settling' },
  ])
})

// Mutations: drop the age before the pid; never drop the pid; cut the name before the pid.
test('at a narrow width a lingering row drops its pid, then cuts its name, and keeps its age', async ($, on) => {
  const settling = Array.from({ length: 20 }, (_, i) => ({ pid: 57000 + i, minutes: 0.4, command: DISPATCH }))
  const leftovers = [
    { pid: 61, minutes: 3, command: 'sh /x/w.sh go' },
    ...settling,
    { pid: 70001, minutes: 125, command: 'node /x/long-running-watcher.mjs --poll' },
    { pid: 54673, minutes: 431, command: DISPATCH },
  ]
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), () => ok(healthReport({ leftovers })))
  await b.tick()
  const settled = `20 test leftovers · ${settling.map(s => s.pid).join(' ')}`
  // 30 columns leave 26 inside the card's border and padding.
  expect(await b.look(30)).toEqual({
    lines: ['⚠ dispatch.sh run · 7h11m', '⚠ long-running-wa… · 2h05m', '⚠ w.sh go · 3m · 61', settled],
    dims: [settled],
    isCard: true,
  })
  expect(await b.hint()).toBe('')
})

// Mutations: show seconds; round the minutes up; round to the nearest minute.
test("a lingering row's age counts up in whole minutes as the board redraws, 59m then 1h00m", () => {
  const at = (afterMs: number) => leftoverLines([{ pid: 9, minutes: 59, command: DISPATCH }], afterMs)[0]?.text
  expect(at(0)).toBe('⚠ dispatch.sh run · 59m · 9')
  expect(at(59_999)).toBe('⚠ dispatch.sh run · 59m · 9')
  expect(at(60_000)).toBe('⚠ dispatch.sh run · 1h00m · 9')
  expect(at(6 * 60_000)).toBe('⚠ dispatch.sh run · 1h05m · 9')
})

const UNREADABLE: Record<string, () => RunAnswer | Promise<RunAnswer>> = {
  'null events': () => ok(healthReport({ events: null })),
  'two null parts': () => ok(healthReport({ waiting: null, overruns: null })),
  'a missing part': () => ok(healthReport({ leftovers: undefined })),
  'a part of another type': () => ok(healthReport({ leftovers: 'none' })),
  'a leftover with no minutes': () => ok(healthReport({ leftovers: [{ pid: 1, command: 'a' }] })),
  'a wait with no worktree': () => ok(healthReport({ waiting: [{ pid: 9, since: iso(NOW) }] })),
  'a wait whose since is no time': () => ok(healthReport({ waiting: [{ pid: 9, worktree: HEALTH_TREE, since: 'soon' }] })),
  'an overrun with no minutes': () => ok(healthReport({ overruns: [{ seq: 1, worktree: HEALTH_TREE, bar_minutes: 16 }] })),
  'events with no verdict': () => ok(healthReport({ events: { ms: 7, pid: 341 } })),
  'a non-zero exit': () => ({ exitCode: 1, stdout: healthReport() }),
  'text that is not JSON': () => ok('usage: run-health'),
  'version 2': () => ok(healthReport({ version: 2, events: LATE })),
  'a rejected run': () => Promise.reject(new Error('timed out')),
}
for (const [what, answer] of Object.entries(UNREADABLE)) {
  test(`${what} draws one dim line in the pane and nothing on the hint line`, async ($, on) => {
    const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), answer)
    await b.tick()
    expect(await b.look()).toEqual({ lines: [UNKNOWN_LINE], dims: [UNKNOWN_LINE], isCard: true })
    expect(await b.hint()).toBe('')
    // The failed read is over, so the board asks again.
    await b.untilAsked()
    expect(b.asked()).toBe(2)
  })
}

test('a part that could not be read leaves the problems of the others drawn', async ($, on) => {
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), () => ok(healthReport({ events: LATE, overruns: null })))
  await b.tick()
  expect(await b.look()).toEqual({ lines: [LATE_LINE, UNKNOWN_LINE], dims: [UNKNOWN_LINE], isCard: true })
})

test('a main checkout with no script is never asked and draws nothing', async ($, on) => {
  const files = healthFiles({ [WAIT_FILE]: '' })
  delete files[`${SOURCES.main}/scripts/run-health.mjs`]
  files[`${SOURCES.main}/scripts/run-status.mjs`] = ''
  const b = await healthBoard($, on, files, () => ok(healthReport({ events: LATE })))
  await b.tick()
  expect((await b.look()).isCard).toBe(false)
  expect(b.asked()).toBe(0)
  files[`${SOURCES.main}/scripts/run-health.mjs`] = ''
  await b.tick()
  expect(b.asked()).toBe(1)
})

// Each trigger alone, beside the same files without it.
const TRIGGERS: [string, Record<string, string>, boolean][] = [
  ['a live run', { [`${LOGS}/status.json`]: runningStatus() }, true],
  ['a run whose pid is dead', { [`${LOGS}/status.json`]: runningStatus({}, { pid: 12 }) }, false],
  ['a ticket', { [TICKET]: '' }, true],
  ['a queue directory with no ticket', { [`${HOME}/.coolant/queue/next`]: '', [`${HOME}/.coolant/queue/queue.lock`]: '' }, false],
  ['a wait file', { [WAIT_FILE]: '' }, true],
  ['nothing', {}, false],
]
for (const [what, more, asks] of TRIGGERS) {
  test(`a board over ${what} ${asks ? 'asks' : 'never asks'} for the health report`, async ($, on) => {
    const b = await healthBoard($, on, healthFiles(more), () => ok(healthReport()))
    await b.tick()
    expect(b.asked() > 0).toBe(asks)
  })
}

test('a board that keeps asking runs the script once in 30 seconds', async ($, on) => {
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), () => ok(healthReport({ events: LATE })))
  expect(b.asked()).toBe(1)
  for (let i = 0; i < 5; i++) await b.tick()
  expect(b.asked()).toBe(1)
  expect((await b.look()).lines).toEqual([LATE_LINE])
  await b.tick()
  expect(b.asked()).toBe(2)
})

test('a board that starts to ask again asks at once', async ($, on) => {
  const files = healthFiles({ [WAIT_FILE]: '' })
  const b = await healthBoard($, on, files, () => ok(healthReport()))
  delete files[WAIT_FILE]
  await b.tick()
  expect(b.asked()).toBe(1)
  files[WAIT_FILE] = ''
  await b.tick()
  expect(b.asked()).toBe(2)
})

test('once nothing makes the board ask, it drops the last answer', async ($, on) => {
  const files = healthFiles({ [WAIT_FILE]: '' })
  const b = await healthBoard($, on, files, () => ok(healthReport({ events: LATE })))
  await b.tick()
  expect((await b.look()).lines).toEqual([LATE_LINE])
  delete files[WAIT_FILE]
  await b.tick()
  expect((await b.look()).isCard).toBe(false)
  expect(await b.hint()).toBe('')
})

test('a ps that fails does not take the warning down while a run is listed', async ($, on) => {
  let isBroken = false
  const b = await healthBoard(
    $,
    on,
    healthFiles({ [`${LOGS}/status.json`]: runningStatus() }),
    () => ok(healthReport({ events: LATE })),
    argv => (isBroken && argv[0] === 'ps' ? Promise.reject(new Error('timed out')) : undefined),
  )
  isBroken = true
  await b.tick()
  expect((await b.look()).lines).toEqual([LATE_LINE])
})

test('a status the board cannot read stops the asking and drops the answer', async ($, on) => {
  const files = healthFiles({ [WAIT_FILE]: '' })
  // The last read never answers, so a card after it is the answer held from before.
  let isHung = false
  const b = await healthBoard($, on, files, () => (isHung ? new Promise<RunAnswer>(() => {}) : ok(healthReport({ events: LATE }))))
  await b.tick()
  expect((await b.look()).isCard).toBe(true)
  isHung = true
  const status = files[`${LOGS}/status.json`] ?? ''
  files[`${LOGS}/status.json`] = '{}'
  await b.tick()
  const asked = b.asked()
  await b.tick()
  expect(b.asked()).toBe(asked)
  expect(await b.hint()).toBe('')
  files[`${LOGS}/status.json`] = status
  await b.tick()
  expect((await b.look()).isCard).toBe(false)
})

test('a read that settles after the board stopped asking draws nothing and raises no toast', async ($, on) => {
  const files = healthFiles({ [WAIT_FILE]: '' })
  let answer: (a: RunAnswer) => void = () => {}
  const b = await healthBoard($, on, files, () => new Promise<RunAnswer>(resolve => (answer = resolve)))
  delete files[WAIT_FILE]
  await b.tick()
  answer(ok(healthReport({ events: LATE })))
  await b.tick()
  expect((await b.look()).isCard).toBe(false)
  expect(b.toasts).toEqual([])
})

test('a script that has not answered holds no poll and runs once, and its answer draws on the next poll', async ($, on) => {
  const files = healthFiles({ [`${LOGS}/status.json`]: runningStatus() })
  let answer: (a: RunAnswer) => void = () => {}
  const b = await healthBoard($, on, files, () => new Promise<RunAnswer>(resolve => (answer = resolve)))
  files[`${LOGS}/status.json`] = runningStatus({}, { session_cost: 9 })
  await b.tick()
  await b.tick()
  expect(await b.hint()).toMatch(/\$9\.00$/)
  expect(b.asked()).toBe(1)
  answer(ok(healthReport({ events: LATE })))
  await b.tick()
  expect((await b.look()).lines).toEqual([LATE_LINE])
})

test('a jam raises one toast when it starts and one when it ends, over many polls', async ($, on) => {
  const answers = [{}, { events: LATE }, { events: LATE }, { events: null }, { events: LATE }, {}, {}]
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), n => ok(healthReport(answers[n] ?? {})))
  expect(b.toasts).toEqual([])
  for (let i = 0; i < 4; i++) await b.untilAsked()
  expect(b.toasts).toEqual([LATE_LINE])
  for (let i = 0; i < 4; i++) await b.untilAsked()
  expect(b.toasts).toEqual([LATE_LINE, '✓ file events arriving again'])
})

test('a first answer that is already late raises the toast, and overruns and leftovers raise none', async ($, on) => {
  const parts = { overruns: [{ seq: 1, worktree: HEALTH_TREE, minutes: 34, bar_minutes: 16 }], leftovers: [{ pid: 1, minutes: 3, command: 'a' }] }
  const b = await healthBoard($, on, healthFiles({ [WAIT_FILE]: '' }), n => ok(healthReport(n === 0 ? { ...parts, events: LATE } : parts)))
  expect(b.toasts).toEqual([LATE_LINE])
  await b.untilAsked()
  await b.tick()
  expect(b.toasts).toEqual([LATE_LINE, '✓ file events arriving again'])
})

test('a stretch when the board does not ask ends no jam', async ($, on) => {
  const files = healthFiles({ [WAIT_FILE]: '' })
  const b = await healthBoard($, on, files, () => ok(healthReport({ events: LATE })))
  delete files[WAIT_FILE]
  await b.tick()
  await b.tick()
  files[WAIT_FILE] = ''
  await b.tick()
  await b.tick()
  expect((await b.look()).lines).toEqual([LATE_LINE])
  expect(b.toasts).toEqual([LATE_LINE])
})

// ---------- the failing card ----------

// One line `scripts/check-report.mjs` printed, with its paths, branches, tests and errors replaced, a stage row and a kind with no runs.
const CHECKS_LINE =
  '{"version":1,"at":"2026-10-31T12:11:56Z","offenders":{"5":{"rows":[' +
  '{"kind":"file","name":"test/sweeps/attic-ceiling.test.ts","reds":27,"minutes":91.6,"branches":["worktree-s9001-tidy-lists","worktree-s9002-warm-lamps","HEAD"],"where":["cycle"],"test":"a room in src/ that scores 20 > matches the map","error":"AssertionError: a room scores 20 or above","last":"2026-10-31T11:51:18Z"},' +
  '{"kind":"file","name":"test/sweeps/lamp-read-only.test.ts","reds":3,"minutes":47.6,"branches":["worktree-s9001-tidy-lists"],"where":["cycle"],"test":null,"error":null,"last":"2026-10-28T15:55:59Z"},' +
  '{"kind":"file","name":"test/sweeps/visible-door-rule.test.ts","reds":2,"minutes":45.1,"branches":["worktree-tidy-desk","worktree-s9002-warm-lamps"],"where":["cycle"],"test":null,"error":null,"last":"2026-10-28T00:51:54Z"},' +
  '{"kind":"file","name":"test/sweeps/map-census.test.ts","reds":13,"minutes":34.2,"branches":["worktree-s9003-map-desk","worktree-s9002-warm-lamps"],"where":["cycle"],"test":null,"error":null,"last":"2026-10-31T04:42:33Z"},' +
  '{"kind":"file","name":"test/scripts/check-kettle.test.mjs","reds":4,"minutes":26.5,"branches":["worktree-s9003-map-desk","worktree-s9004-kettle"],"where":["cycle","push"],"test":null,"error":null,"last":"2026-10-30T19:30:59Z"},' +
  '{"kind":"file","name":"test/client-workers/boxes.test.ts","reds":40,"minutes":25.2,"branches":["worktree-s9003-map-desk","HEAD"],"where":["cycle"],"test":null,"error":null,"last":"2026-10-31T04:53:26Z"}' +
  '],"unattributed":190.3},"30":{"rows":[' +
  '{"kind":"file","name":"test/sweeps/attic-ceiling.test.ts","reds":90,"minutes":291.5,"branches":["worktree-s9005-old-attic","worktree-s9001-tidy-lists","worktree-s9002-warm-lamps","HEAD"],"where":["cycle"],"test":"a room in src/ that scores 20 > matches the map","error":"AssertionError: a room scores 20 or above","last":"2026-10-31T11:51:18Z"},' +
  '{"kind":"file","name":"test/scripts/harbour-early-lantern-contract.test.mjs","reds":4,"minutes":177.7,"branches":["worktree-s9006-harbour","worktree-s9007-lantern"],"where":["cycle"],"test":null,"error":null,"last":"2026-10-26T16:17:55Z"},' +
  '{"kind":"stage","name":"npm run typecheck","reds":6,"minutes":132.7,"branches":["worktree-s9006-harbour","worktree-s9007-lantern"],"where":["cycle","push"],"test":null,"error":null,"last":"2026-10-26T16:17:55Z"},' +
  '{"kind":"file","name":"test/scripts/harbour-main-copy-contract.test.mjs","reds":9,"minutes":120.1,"branches":["worktree-s9006-harbour","worktree-s9007-lantern"],"where":["cycle"],"test":null,"error":null,"last":"2026-10-26T16:17:55Z"},' +
  '{"kind":"file","name":"test/scripts/check-kettle.test.mjs","reds":40,"minutes":114.2,"branches":["worktree-s9003-map-desk","worktree-s9004-kettle"],"where":["cycle","push"],"test":null,"error":null,"last":"2026-10-30T19:30:59Z"},' +
  '{"kind":"file","name":"test/sweeps/map-census.test.ts","reds":39,"minutes":89,"branches":["worktree-s9003-map-desk","worktree-s9002-warm-lamps"],"where":["cycle"],"test":null,"error":null,"last":"2026-10-31T04:42:33Z"}' +
  '],"unattributed":673.3}},"flaky":{"5":[' +
  '{"file":"test/client-dom/page-lantern.test.tsx","runs":5,"branches":["worktree-s9004-kettle"],"last":"2026-10-30T18:19:30Z"},' +
  '{"file":"test/client-dom/gallery-kettle-island.test.tsx","runs":3,"branches":["worktree-tidy-desk"],"last":"2026-10-30T20:53:45Z"},' +
  '{"file":"test/scripts/harbour-slots-contract.test.mjs","runs":1,"branches":["worktree-s9003-map-desk"],"last":"2026-10-31T08:00:44Z"},' +
  '{"file":"test/scripts/harbour-tide-contract.test.mjs","runs":1,"branches":["worktree-s9004-kettle"],"last":"2026-10-30T20:07:48Z"}' +
  '],"30":[{"file":"test/client-dom/page-lantern.test.tsx","runs":8,"branches":["worktree-s9004-kettle"],"last":"2026-10-30T18:19:30Z"}]},"times":{' +
  '"cycle_focus":{"1":{"count":103,"median_seconds":86,"mean_seconds":87.6,"load":7.8,"files":140},"5":{"count":445,"median_seconds":109.6,"mean_seconds":104.7,"load":8.4,"files":243},"30":{"count":2653,"median_seconds":97.6,"mean_seconds":96.4,"load":7.4,"files":245}},' +
  '"cycle_full":{"1":{"count":9,"median_seconds":849.1,"mean_seconds":849,"load":5.5,"files":1019},"5":{"count":16,"median_seconds":819.5,"mean_seconds":820.4,"load":12.6,"files":1019},"30":{"count":108,"median_seconds":519.3,"mean_seconds":528.7,"load":7.8,"files":1019}},' +
  '"push_contracts":{"1":{"count":17,"median_seconds":806.8,"mean_seconds":815.8,"load":9.1,"files":1002},"5":{"count":51,"median_seconds":685.7,"mean_seconds":715.3,"load":8.5,"files":1002},"30":{"count":206,"median_seconds":497.2,"mean_seconds":510.5,"load":7.5,"files":1002}},' +
  '"push_no_contracts":{"1":{"count":0,"median_seconds":null,"mean_seconds":null,"load":null,"files":null},"5":{"count":62,"median_seconds":219,"mean_seconds":223.9,"load":9.6,"files":897},"30":{"count":327,"median_seconds":173.7,"mean_seconds":177.2,"load":7.8,"files":897}}},"slow":{"costs":[' +
  '{"file":"test/scripts/harbour-tide-contract.test.mjs","minutes":230.1,"runs":67,"now_seconds":218.4},' +
  '{"file":"test/scripts/harbour-rounds-contract.test.mjs","minutes":212.4,"runs":47,"now_seconds":466.1},' +
  '{"file":"test/scripts/lamp-slots-overlap-contract.test.mjs","minutes":201.8,"runs":67,"now_seconds":173.8},' +
  '{"file":"test/scripts/check-kettle.test.mjs","minutes":45.2,"runs":400,"now_seconds":24.1},' +
  '{"file":"test/client-dom/red-lantern.test.tsx","minutes":2,"runs":1,"now_seconds":null},' +
  '{"file":"test/scripts/sixth-cost.test.mjs","minutes":1.2,"runs":3,"now_seconds":24}' +
  '],"changes":[' +
  '{"file":"test/scripts/harbour-rounds-contract.test.mjs","kind":"slower","before_seconds":318,"now_seconds":466.1,"since":"2026-10-31T02:47:35Z"},' +
  '{"file":"test/scripts/kettle-tools-contract.test.mjs","kind":"slower","before_seconds":40.6,"now_seconds":150.4,"since":"2026-10-30T02:09:02Z"},' +
  '{"file":"test/scripts/lantern-unstick-contract.test.mjs","kind":"new","before_seconds":null,"now_seconds":325.1,"since":"2026-10-31T08:04:25Z"},' +
  '{"file":"test/scripts/harbour-rehearsal-contract.test.mjs","kind":"new","before_seconds":null,"now_seconds":253,"since":"2026-10-31T06:56:12Z"},' +
  '{"file":"test/scripts/fifth-change.test.mjs","kind":"new","before_seconds":null,"now_seconds":220.1,"since":"2026-10-28T09:49:21Z"}' +
  ']},"unreadable":{"cycle":0,"push":0}}'

const ROWS_100 = [
  '                                                       last 5 days                  last 30 days',
  'attic-ceiling                                           1h32m x 27                    4h52m x 90',
  'map-census                                                34m x 13                    1h29m x 39',
  'check-kettle                                              27m x 04                    1h54m x 40',
  'lamp-read-only  S9001                                     48m x 03                          ·   ',
  'visible-door-rule                                         45m x 02                          ·   ',
  'harbour-early-lantern-contract                                ·                       2h58m x 04',
  'npm run typecheck                                             ·                       2h13m x 06',
  '+ red runs that name no file                                 3h10m                        11h13m',
] as const
const TIMES_100 = [
  ' ',
  'how long · median                last 24 hours              last 5 days             last 30 days',
  'cycle, focused                            1:26                     1:50                     1:38',
  'cycle, full                              14:09                    13:40                     8:39',
  'push, all tests                          13:27                    11:26                     8:17',
  'push, no tool tests                     0 runs                     3:39                     2:54',
] as const
const FLAKY_HEAD = [' ', 'flaky runs · last 5 days'] as const
const FLAKY_100 = [...FLAKY_HEAD, 'x05 page-lantern, x03 gallery-kettle-island, x01 harbour-slots-contract'] as const
const SLOWER_HEAD = [' ', 'slower tests · last 5 days'] as const
const SLOWER_100 = [
  ...SLOWER_HEAD,
  'harbour-rounds-contract                                                         7:46    was 5:18',
  'kettle-tools-contract                                                           2:30    was 0:41',
  'lantern-unstick-contract                                                        5:25         new',
  'harbour-rehearsal-contract                                                      4:13         new',
] as const
const COSTS_100 = [
  ' ',
  'most push time · last 5 days                                        each run               total',
  'harbour-tide-contract                                                   3:38               3h50m',
  'harbour-rounds-contract                                                 7:46               3h32m',
  'lamp-slots-overlap-contract                                             2:54               3h22m',
  'check-kettle                                                            0:24                 45m',
  'red-lantern                                                                ·                  2m',
] as const
const SLOW_100 = [...SLOWER_100, ...COSTS_100] as const
const CARD_100: string[] = ['▾ failing', ...ROWS_100, ...TIMES_100, ...FLAKY_100, ...SLOW_100]
const CARD_50: string[] = [
  '▾ failing',
  '                            5 days     30 days',
  'attic-ceiling           1h32m x 27  4h52m x 90',
  'map-census                34m x 13  1h29m x 39',
  'check-kettle              27m x 04  1h54m x 40',
  'lamp-read-only  S9001     48m x 03        ·   ',
  'visible-door-rule         45m x 02        ·   ',
  '…bour-early-lantern-contract  ·     2h58m x 04',
  'npm run typecheck             ·     2h13m x 06',
  '+ no file                    3h10m      11h13m',
  ' ',
  'how long · median',
  '                      24 hours  5 days 30 days',
  'cycle, focused            1:26    1:50    1:38',
  'cycle, full              14:09   13:40    8:39',
  'push, all tests          13:27   11:26    8:17',
  'push, no tool tests     0 runs    3:39    2:54',
  ' ',
  'flaky runs · last 5 days',
  'x 05 page-lantern',
  'x 03 gallery-kettle-island',
  'x 01 harbour-slots-contract',
  ' ',
  'slower tests · last 5 days',
  'harbour-rounds-contract       7:46    was 5:18',
  'kettle-tools-contract         2:30    was 0:41',
  'lantern-unstick-contract      5:25         new',
  'harbour-rehearsal-contract    4:13         new',
  ' ',
  'most push time               each run    total',
  'harbour-tide-contract            3:38    3h50m',
  'harbour-rounds-contract          7:46    3h32m',
  'lamp-slots-overlap-contract      2:54    3h22m',
  'check-kettle                     0:24      45m',
  'red-lantern                         ·       2m',
]

/** The base report's line after `change` edits it in place. */
const checksLine = (change: (r: any) => void): string => {
  const report = JSON.parse(CHECKS_LINE)
  change(report)
  return `${JSON.stringify(report)}\n`
}
const TWO_BRANCHES = ['worktree-s9001-a', 'worktree-s9002-b']
const failingRow = (name: string, reds: number, minutes: number, branches: string[] = TWO_BRANCHES, kind = 'file') => ({
  kind, name, reds, minutes, branches, where: ['cycle'], test: null, error: null, last: '2026-10-30T18:19:30Z',
})
type FailingRow = ReturnType<typeof failingRow>
/** The base report with only these rows and minutes that name no file in each window. */
const rowsLine = (five: FailingRow[], thirty: FailingRow[], [noFile5, noFile30]: [number, number] = [0, 0]): string =>
  checksLine(r => {
    r.offenders = { 5: { rows: five, unattributed: noFile5 }, 30: { rows: thirty, unattributed: noFile30 } }
  })

const CHECKS_SCRIPT = `${SOURCES.main}/scripts/check-report.mjs`
const OTHER_SCRIPT = `${SOURCES.main}/scripts/run-status.mjs`
const COMMON = '/src/common'
const PUSHES = `${COMMON}/push-timings.jsonl`
const CYCLES = `${COMMON}/cycle-timings.jsonl`
const isChecks = (argv: Argv): boolean => argv[0] === 'node' && argv[1] === CHECKS_SCRIPT
const isCommonDir = (argv: Argv): boolean => argv[0] === 'git' && argv.includes('--git-common-dir')
/** An idle board over a checkout that holds the script and both ledgers, with `more` beside them. */
const checksFiles = (more: Record<string, string> = {}): Record<string, string> => ({
  [`${LOGS}/status.json`]: idleStatus(),
  [OTHER_SCRIPT]: '',
  [CHECKS_SCRIPT]: '',
  [`${COMMON}/HEAD`]: '',
  [PUSHES]: '',
  [CYCLES]: '',
  ...more,
})

type CardText = { text?: string; props?: { color?: string; bold?: boolean; wrap?: string } }
/** The failing card's Texts in document order, from its header to the next card's header; none without the card. */
const failingTexts = async (ui: Ui): Promise<CardText[]> => {
  const all: CardText[] = await ui.findAll({ type: 'Text' })
  const from = all.findIndex(t => /^[▾▸] failing/.test(t.text ?? ''))
  if (from < 0) return []
  const size = all.slice(from + 1).findIndex(t => /^[▾▸] (?!failing|$)/.test(t.text ?? ''))
  return size < 0 ? all.slice(from) : all.slice(from, from + 1 + size)
}
const isLine = (t: CardText): boolean => t.props?.wrap === 'truncate-end' || (t.text === ' ' && t.props?.color === undefined)
/** Each whole line of the failing card, its padding included. */
const failingLines = async (ui: Ui): Promise<string[]> => (await failingTexts(ui)).filter(isLine).map(t => t.text ?? '')
type SpanLook = [text: string, color: string | undefined, isBold: boolean]
/** The spans of the card's line `line` that hold more than spaces. */
const failingSpans = async (ui: Ui, line: string): Promise<SpanLook[]> => {
  const texts = await failingTexts(ui)
  const rest = texts.slice(texts.findIndex(t => isLine(t) && t.text === line) + 1)
  const end = rest.findIndex(isLine)
  return (end < 0 ? rest : rest.slice(0, end))
    .filter(t => (t.text ?? '').trim() !== '')
    .map(t => [(t.text ?? '').trim(), t.props?.color, t.props?.bold === true])
}

/**
 * A board over `files`, its script answered by `answer(n)`, where `n` counts
 * the script's runs from 0; a poll after the answer draws it. A test may
 * change `files`, `sizes`, `mtimes` and `world` between polls. `world` holds
 * what `date` answers, null for a failure, and whether `rev-parse` fails.
 */
async function checksBoard(
  $: any,
  on: any,
  answer: (n: number) => RunAnswer | Promise<RunAnswer>,
  files: Record<string, string> = checksFiles(),
  start: { offset?: string; isGitBroken?: boolean } = {},
) {
  const world: { offset: string | null; isGitBroken: boolean } = { offset: '-0500', isGitBroken: false, ...start }
  const sizes: Record<string, number> = {}
  const mtimes: Record<string, number> = {}
  const { toasts, hint } = hintRig($, on)
  let runs = 0
  const run =(argv: Argv): RunAnswer | Promise<RunAnswer> => {
    if (isChecks(argv)) return answer(runs++)
    if (isCommonDir(argv)) return world.isGitBroken ? { exitCode: 128, stdout: '' } : ok(argv.includes('--path-format=absolute') ? `${COMMON}\n` : '.git\n')
    if (argv[0] === 'date') return world.offset === null ? { exitCode: 1, stdout: '' } : ok(`${world.offset}\n`)
    return undefined
  }
  const { clock, mount, ui, calls } = await pollPane($, on, files, run, mtimes, undefined, sizes)
  await ui.unmount()
  const look = async <T,>(see: (ui: Ui) => Promise<T>, columns?: number): Promise<T> => {
    const pane = await mount(columns)
    const seen = await see(pane)
    await pane.unmount()
    return seen
  }
  return {
    files,
    sizes,
    mtimes,
    world,
    toasts,
    mount,
    hint,
    tick: () => clock.advance(5000),
    lines: (columns?: number) => look(failingLines, columns),
    spans: (line: string) => look(ui => failingSpans(ui, line)),
    asked: () => calls.filter(c => isChecks(c.argv)).length,
    cwds: () => calls.filter(c => isChecks(c.argv)).map(c => c.cwd),
  }
}
/** A board that has drawn a report's line, with its card at `columns` wide. */
const drawnBy = async ($: any, on: any, line: string, columns?: number) => {
  const b = await checksBoard($, on, () => ok(line))
  await b.tick()
  return { ...b, card: await b.lines(columns) }
}
/** A script whose nth run settles when the test calls `settle(n, answer)`. */
const heldAnswers = () => {
  const waiting: ((a: RunAnswer) => void)[] = []
  return { answer: () => new Promise<RunAnswer>(resolve => waiting.push(resolve)), settle: (n: number, a: RunAnswer) => waiting[n]?.(a) }
}

const OVERLAY0 = '#6e738d'
const OVERLAY2 = '#939ab7'
const SUBTEXT0 = '#a5adcb'
const LAVENDER = '#b7bdf8'

for (const [columns, card] of [[100, CARD_100], [50, CARD_50]] as const) {
  test(`the report draws its rows, then how long, then the flaky runs, then the slow tests, at ${columns} columns`, async ($, on) => {
    expect((await drawnBy($, on, CHECKS_LINE, columns)).card).toEqual(card)
  })

  test(`the failing card sits after a run's card and before the epics, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, { ...epicBoard(), checks: { report: checksOf(CHECKS_LINE), offset: -300 } }, {}, columns)
    const at = await firstAt(ui, '▾ failing')
    const run = await firstAt(ui, 'S693 token-export')
    expect(run >= 0 && run < at).toBe(true)
    expect(at < (await firstAt(ui, '▾ epics'))).toBe(true)
    expect(await failingLines(ui)).toEqual(card)
    await ui.unmount()
  })
}

test('each part of the failing card has its colour', async ($, on) => {
  const b = await drawnBy($, on, CHECKS_LINE)
  expect(await b.spans('▾ failing')).toEqual([['▾', OVERLAY2, false], ['failing', LAVENDER, true]])
  expect(await b.spans(ROWS_100[0])).toEqual([['last 5 days', OVERLAY0, false], ['last 30 days', OVERLAY0, false]])
  expect(await b.spans(ROWS_100[1])).toEqual([['attic-ceiling', TEXT, false], ['1h32m x 27', PEACH, true], ['4h52m x 90', PEACH, true]])
  expect(await b.spans(ROWS_100[4])).toEqual([['lamp-read-only', TEXT, false], ['S9001', OVERLAY0, false], ['48m x 03', PEACH, true], ['·', SURFACE2, false]])
  expect(await b.spans(ROWS_100[8])).toEqual([['+ red runs that name no file', OVERLAY0, false], ['3h10m', OVERLAY0, false], ['11h13m', OVERLAY0, false]])
  expect(await b.spans(TIMES_100[1])).toEqual([
    ['how long', TEXT, true],
    ['· median', OVERLAY2, false],
    ['last 24 hours', OVERLAY0, false],
    ['last 5 days', OVERLAY0, false],
    ['last 30 days', OVERLAY0, false],
  ])
  expect(await b.spans(TIMES_100[5])).toEqual([['push, no tool tests', SUBTEXT0, false], ['0 runs', OVERLAY0, false], ['3:39', TEXT, false], ['2:54', TEXT, false]])
  expect(await b.spans(FLAKY_HEAD[1])).toEqual([['flaky runs', TEXT, true], ['· last 5 days', OVERLAY2, false]])
  expect((await b.spans(FLAKY_100[2])).slice(0, 2)).toEqual([['x05', YELLOW, false], ['page-lantern', TEXT, false]])
  expect(await b.spans(SLOWER_HEAD[1])).toEqual([['slower tests', TEXT, true], ['· last 5 days', OVERLAY2, false]])
  expect(await b.spans(SLOWER_100[2])).toEqual([['harbour-rounds-contract', TEXT, false], ['7:46', YELLOW, false], ['was 5:18', OVERLAY0, false]])
  expect(await b.spans(SLOWER_100[4])).toEqual([['lantern-unstick-contract', TEXT, false], ['5:25', YELLOW, false], ['new', OVERLAY0, false]])
  expect(await b.spans(COSTS_100[1])).toEqual([
    ['most push time', TEXT, true],
    ['· last 5 days', OVERLAY2, false],
    ['each run', OVERLAY0, false],
    ['total', OVERLAY0, false],
  ])
  expect(await b.spans(COSTS_100[2])).toEqual([['harbour-tide-contract', TEXT, false], ['3:38', TEXT, false], ['3h50m', SUBTEXT0, false]])
  expect(await b.spans(COSTS_100[6])).toEqual([['red-lantern', TEXT, false], ['·', SURFACE2, false], ['2m', SUBTEXT0, false]])
})

test('two files that share a bare name each draw their own figures, and a dot keeps its column beside an x 112', async ($, on) => {
  const five = [failingRow('test/client-dom/page-lantern.test.tsx', 112, 600), failingRow('test/components/page-lantern.test.tsx', 4, 95.6)]
  const { card } = await drawnBy($, on, rowsLine(five, [failingRow('test/components/page-lantern.test.tsx', 8, 120)], [0, 2000]))
  expect(card.slice(2, 5)).toEqual([
    'page-lantern                                          10h00m x 112                          ·   ',
    'page-lantern                                            1h36m x 04                    2h00m x 08',
    '+ red runs that name no file                                    0m                        33h20m',
  ])
})

// One row's branches in each window, null where the window does not hold it, and the words drawn before its figures.
const BRANCHES: [string, string[], string[] | null, string][] = [
  ['one branch in both windows', ['worktree-s9001-tidy-lists'], ['worktree-s9001-tidy-lists'], 'lamp  S9001'],
  ['one branch in the one window that holds it', ['worktree-s9001-tidy-lists'], null, 'lamp  S9001'],
  ['one branch in 5 days and two in 30', ['worktree-s9001-tidy-lists'], ['worktree-s9001-tidy-lists', 'worktree-s9002-b'], 'lamp'],
  ['a branch that names no sitting', ['fix/quiet-bar'], null, 'lamp  fix/quiet-bar'],
  ['a branch with a letter before its s', ['worktree-plan-ts7-check'], null, 'lamp  worktree-plan-ts7-check'],
  ['a detached run', ['HEAD'], null, 'lamp'],
  ['a control character in its branch', ['fix/quiet\u001bbar'], null, 'lamp  fix/quiet bar'],
]
for (const [what, five, thirty, words] of BRANCHES) {
  test(`a row with ${what} draws as '${words}'`, async ($, on) => {
    const name = 'test/lamp.test.ts'
    const b = await drawnBy($, on, rowsLine([failingRow(name, 3, 10, five)], thirty === null ? [] : [failingRow(name, 3, 10, thirty)]))
    const line = b.card[2] ?? ''
    expect(line.slice(0, 50).trimEnd()).toBe(words)
    const branch = words.split('  ')[1]
    expect((await b.spans(line)).slice(0, branch === undefined ? 1 : 2)).toEqual([['lamp', TEXT, false], ...(branch === undefined ? [] : [[branch, OVERLAY0, false] as SpanLook])])
  })
}

test('at 50 columns a file loses its start, a command its end, a branch goes before the name, and no figure is cut', async ($, on) => {
  const five = [
    failingRow('node scripts/run-suite.mjs --project sweeps', 41, 1208, TWO_BRANCHES, 'stage'),
    failingRow('test/gallery-arrangement-planner-keyboard.test.ts', 112, 612),
    failingRow('test/words.test.ts', 2, 10, ['tidy-desk-walk-home']),
    failingRow('test/twenty-letters-long.test.ts', 1, 1, ['worktree-s9001-tidy-lists']),
  ]
  const { card } = await drawnBy($, on, rowsLine(five, five.slice(0, 2), [1997, 4020]), 50)
  expect(card.slice(1, 7)).toEqual([
    '                          5 days       30 days',
    '…-planner-keyboard  10h12m x 112  10h12m x 112',
    'node scripts/run-s…  20h08m x 41   20h08m x 41',
    'words  tidy-desk-walk…  10m x 02          ·   ',
    'twenty-letters-long  S…  1m x 01          ·   ',
    '+ no file                 33h17m        67h00m',
  ])
})

test('at 50 columns a column of 0m is as wide as its heading', async ($, on) => {
  const { card } = await drawnBy($, on, rowsLine([failingRow('test/lamp.test.ts', 3, 10)], []), 50)
  expect(card.slice(1, 5)).toEqual([
    '                               5 days  30 days',
    'lamp                         10m x 03     ·   ',
    '+ red runs that name no file       0m       0m',
    ' ',
  ])
})

test('at 50 columns minutes that name no file draw alone, under their headings', async ($, on) => {
  const { card } = await drawnBy($, on, rowsLine([], [], [0, 40]), 50)
  expect(card.slice(1, 4)).toEqual([
    '                               5 days  30 days',
    '+ red runs that name no file       0m      40m',
    ' ',
  ])
})

test('a median rounds to the second, and draws its hours past an hour', async ($, on) => {
  const { card } = await drawnBy($, on, checksLine(r => {
    r.times.cycle_focus[1].median_seconds = 59.6
    r.times.cycle_focus[5].median_seconds = 86
    r.times.cycle_focus[30].median_seconds = 97.5
    r.times.push_contracts[1].median_seconds = 4412
    r.times.push_contracts[5].median_seconds = 12
  }))
  expect(card[12]).toBe('cycle, focused                            1:00                     1:26                     1:38')
  expect(card[14]).toBe('push, all tests                        1:13:32                     0:12                     8:17')
})

test('three long flaky names take a line each at 100 columns, and a name past the edge loses its start', async ($, on) => {
  const flaky = [['gallery-arrangement-planner-keyboard-contract', 112], ['harbour-early-lantern-contract-second', 8], ['page-lantern', 2]] as const
  const b = await drawnBy($, on, checksLine(r => {
    r.flaky[5] = flaky.map(([name, runs]) => ({ file: `test/${name}.test.ts`, runs, branches: [], last: '2026-10-30T18:19:30Z' }))
  }))
  // The flaky lines, from their title to the blank line after them.
  const flakyPart = (card: string[]): string[] => {
    const from = card.indexOf(FLAKY_HEAD[1])
    return card.slice(from, card.indexOf(' ', from))
  }
  expect(flakyPart(b.card)).toEqual([
    'flaky runs · last 5 days',
    'x 112 gallery-arrangement-planner-keyboard-contract',
    'x 08 harbour-early-lantern-contract-second',
    'x 02 page-lantern',
  ])
  expect(flakyPart(await b.lines(50))).toEqual([
    'flaky runs · last 5 days',
    'x 112 …y-arrangement-planner-keyboard-contract',
    'x 08 harbour-early-lantern-contract-second',
    'x 02 page-lantern',
  ])
})

test('at 50 columns a slow name runs to two cells before its own first figure, then loses its start, and no figure is cut', async ($, on) => {
  const cost = (letter: string, length: number, now_seconds: number | null, minutes: number) => ({ file: `test/${letter.repeat(length)}.test.ts`, minutes, runs: 1, now_seconds })
  const { card } = await drawnBy($, on, checksLine(r => {
    r.slow.costs = [cost('a', 31, 466, 212), cost('b', 32, 466, 212), cost('c', 40, null, 2000)]
    r.slow.changes = [{ file: `test/${'d'.repeat(40)}.test.ts`, kind: 'slower', before_seconds: 3605, now_seconds: 4412, since: '2026-10-30T18:19:30Z' }]
  }), 50)
  expect(card.slice(card.indexOf(SLOWER_HEAD[1]))).toEqual([
    'slower tests · last 5 days',
    '…dddddddddddddddddddddddd  1:13:32 was 1:00:05',
    ' ',
    'most push time               each run    total',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  7:46    3h32m',
    '…bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb  7:46    3h32m',
    '…ccccccccccccccccccccccccccccccccc  ·   33h20m',
  ])
})

test('a report with no slow test and no push says so in green, with no headings', async ($, on) => {
  const b = await drawnBy($, on, checksLine(r => {
    r.slow = { costs: [], changes: [] }
  }))
  expect(b.card).toEqual(['▾ failing', ...ROWS_100, ...TIMES_100, ...FLAKY_100, ...SLOWER_HEAD, 'no test got slower', ' ', 'most push time · last 5 days', 'no push'])
  expect(await b.spans('no test got slower')).toEqual([['no test got slower', GREEN, false]])
  expect(await b.spans('no push')).toEqual([['no push', GREEN, false]])
  expect((await b.lines(50)).slice(-2)).toEqual(['most push time', 'no push'])
})

test('an empty report says that nothing failed and no file is flaky', async ($, on) => {
  const b = await drawnBy($, on, checksLine(r => {
    r.offenders = { 5: { rows: [], unattributed: 0 }, 30: { rows: [], unattributed: 0 } }
    r.flaky = { 5: [], 30: [] }
  }))
  expect(b.card).toEqual(['▾ failing', 'nothing failed in 30 days', ...TIMES_100, ...FLAKY_HEAD, 'no flaky file', ...SLOW_100])
  expect(await b.spans('nothing failed in 30 days')).toEqual([['nothing failed in 30 days', GREEN, false]])
  expect(await b.spans('no flaky file')).toEqual([['no flaky file', GREEN, false]])
})

test('minutes that name no file in the 30 days alone draw the no-file row', async ($, on) => {
  const { card } = await drawnBy($, on, rowsLine([], [], [0, 61]))
  expect(card.slice(1, 4)).toEqual([
    '                                                       last 5 days                  last 30 days',
    '+ red runs that name no file                                    0m                         1h01m',
    ' ',
  ])
})

// What a folded card keeps after its name.
const FOLDED: [string, string, string][] = [
  ['the first row and its first count', CHECKS_LINE, 'attic-ceiling x 27'],
  ['the 30-day count when that window alone holds the first row', rowsLine([], [failingRow('test/lamp.test.ts', 4, 9)]), 'lamp x 04'],
  ['the line drawn in place of the rows', rowsLine([], []), 'nothing failed in 30 days'],
  ['the no-file row', rowsLine([], [], [0, 61]), '+ no file'],
  ['unknown for rows that could not be read', checksLine(r => (r.offenders = null)), 'unknown'],
  ['unknown and the newer report', checksLine(r => (r.version = 2)), 'unknown · newer report'],
]
for (const [what, line, kept] of FOLDED) {
  test(`f folds the failing card to ${what}, and unfolds it`, async ($, on) => {
    const b = await drawnBy($, on, line)
    const ui = await b.mount()
    const open = await failingLines(ui)
    const buttons: Drawn[] = await ui.findAll({ type: 'Button' })
    expect(buttons.filter(x => x.text === '▾ failing').map(x => [x.props?.hotkey, x.props?.plain])).toEqual([['f', true]])
    await ui.press({ key: 'fold-failing' })
    expect(await failingLines(ui)).toEqual([`▸ failing  ${kept}`])
    expect(await failingSpans(ui, `▸ failing  ${kept}`)).toEqual([['▸', OVERLAY2, false], ['failing', LAVENDER, true], [kept, OVERLAY2, false]])
    await ui.press({ key: 'fold-failing' })
    expect(await failingLines(ui)).toEqual(open)
    await ui.unmount()
  })
}

test('a folded name too long for the header loses its start and keeps its count', async ($, on) => {
  const b = await drawnBy($, on, rowsLine([failingRow('test/gallery-arrangement-planner-keyboard-contract.test.ts', 41, 10)], []))
  const ui = await b.mount(50)
  await ui.press({ key: 'fold-failing' })
  // The Button draws `f: ` before it, so the line holds 43 of the card's 46 columns.
  expect(await failingLines(ui)).toEqual(['▸ failing  …-planner-keyboard-contract x 41'])
  await ui.unmount()
})

const UNKNOWN_ROWS = ['▾ failing', 'unknown', ...TIMES_100, ...FLAKY_100, ...SLOW_100]
const UNKNOWN_FLAKY = ['▾ failing', ...ROWS_100, ...TIMES_100, ...FLAKY_HEAD, 'unknown', ...SLOW_100]
const UNKNOWN_SLOW = ['▾ failing', ...ROWS_100, ...TIMES_100, ...FLAKY_100, ...SLOWER_HEAD, 'unknown']
const UNKNOWN_KINDS = ['cycle, focused      unknown', 'cycle, full         unknown', 'push, all tests     unknown', 'push, no tool tests unknown'] as const
/** The card with each of these lines in place of its kind's. */
const unknownTimes = (...lines: string[]): string[] => CARD_100.map(l => lines.find(x => x.slice(0, 20) === l.slice(0, 20)) ?? l)
const PARTS: [string, (r: any) => void, string[]][] = [
  ['null offenders', r => (r.offenders = null), UNKNOWN_ROWS],
  ['no offenders', r => delete r.offenders, UNKNOWN_ROWS],
  ['offenders of another type', r => (r.offenders = 'none'), UNKNOWN_ROWS],
  ['offenders with no 5 days', r => delete r.offenders[5], UNKNOWN_ROWS],
  ['offenders with no 30 days', r => delete r.offenders[30], UNKNOWN_ROWS],
  ['a row with no reds', r => delete r.offenders[30].rows[5].reds, UNKNOWN_ROWS],
  ['a row whose branch is no text', r => (r.offenders[5].rows[0].branches = [7]), UNKNOWN_ROWS],
  ['a row of another kind', r => (r.offenders[5].rows[0].kind = 'room'), UNKNOWN_ROWS],
  ['a window whose unattributed is null', r => (r.offenders[5].unattributed = null), UNKNOWN_ROWS],
  ['null flaky', r => (r.flaky = null), UNKNOWN_FLAKY],
  ['no flaky', r => delete r.flaky, UNKNOWN_FLAKY],
  ['flaky of another type', r => (r.flaky = 3), UNKNOWN_FLAKY],
  ['flaky with no 5 days', r => delete r.flaky[5], UNKNOWN_FLAKY],
  ['a flaky file with no runs', r => delete r.flaky[5][3].runs, UNKNOWN_FLAKY],
  ['null slow', r => (r.slow = null), UNKNOWN_SLOW],
  ['no slow', r => delete r.slow, UNKNOWN_SLOW],
  ['slow of another type', r => (r.slow = 3), UNKNOWN_SLOW],
  ['slow with no costs', r => delete r.slow.costs, UNKNOWN_SLOW],
  ['slow with no changes', r => delete r.slow.changes, UNKNOWN_SLOW],
  ['a change of another kind', r => (r.slow.changes[4].kind = 'quicker'), UNKNOWN_SLOW],
  ['a change with no file', r => delete r.slow.changes[0].file, UNKNOWN_SLOW],
  ['a change with no time now', r => (r.slow.changes[2].now_seconds = null), UNKNOWN_SLOW],
  ['a slower file with no old time', r => (r.slow.changes[0].before_seconds = null), UNKNOWN_SLOW],
  ['a cost with no file', r => delete r.slow.costs[0].file, UNKNOWN_SLOW],
  ['a cost with no minutes', r => delete r.slow.costs[5].minutes, UNKNOWN_SLOW],
  ['a cost whose time now is text', r => (r.slow.costs[0].now_seconds = '218'), UNKNOWN_SLOW],
  ['null times', r => (r.times = null), unknownTimes(...UNKNOWN_KINDS)],
  ['one null kind', r => (r.times.push_contracts = null), unknownTimes(UNKNOWN_KINDS[2])],
  ['a missing kind', r => delete r.times.cycle_full, unknownTimes(UNKNOWN_KINDS[1])],
  ['a kind with no 24 hours', r => delete r.times.cycle_focus[1], unknownTimes(UNKNOWN_KINDS[0])],
  ['a kind with runs and no median', r => (r.times.cycle_focus[5].median_seconds = null), unknownTimes(UNKNOWN_KINDS[0])],
]
for (const [what, change, card] of PARTS) {
  test(`a report with ${what} draws that part as a dim unknown and the rest as they are`, async ($, on) => {
    const b = await drawnBy($, on, checksLine(change))
    expect(b.card).toEqual(card)
    expect((await b.spans(card.find(l => l.endsWith('unknown')) ?? '')).at(-1)).toEqual(['unknown', OVERLAY0, false])
  })
}

test('a null test, error, where, last, mean, files or load changes no line', async ($, on) => {
  const { card } = await drawnBy($, on, checksLine(r => {
    for (const days of [5, 30]) for (const row of r.offenders[days].rows) Object.assign(row, { test: null, error: null, where: null, last: null })
    for (const kind of Object.values<any>(r.times)) for (const days of [1, 5, 30]) Object.assign(kind[days], { mean_seconds: null, files: null, load: null })
  }))
  expect(card).toEqual(CARD_100)
})

// A read that gives no report, and the one line it draws.
const UNREAD: [string, () => RunAnswer | Promise<RunAnswer>, string][] = [
  ['a non-zero exit', () => ({ exitCode: 1, stdout: CHECKS_LINE }), 'unknown'],
  ['text that is not JSON', () => ok('usage: check-report'), 'unknown'],
  ['a rejected run', () => Promise.reject(new Error('timed out')), 'unknown'],
  ['version 2', () => ok(checksLine(r => (r.version = 2))), 'unknown · newer report'],
  ['version "1"', () => ok(checksLine(r => (r.version = '1'))), 'unknown'],
]
for (const [what, answer, line] of UNREAD) {
  test(`${what} draws the header and '${line}', and is asked again only when the key changes`, async ($, on) => {
    const b = await checksBoard($, on, answer)
    await b.tick()
    expect(await b.lines()).toEqual(['▾ failing', line])
    expect(await b.spans(line)).toEqual([[line, OVERLAY0, false]])
    await b.tick()
    expect(b.asked()).toBe(1)
    b.mtimes[CHECKS_SCRIPT] = NOW + 1
    await b.tick()
    expect(b.asked()).toBe(2)
  })
}

test('a checkout without the script never runs it and draws no card, and one that gains it runs it once', async ($, on) => {
  const files = checksFiles()
  delete files[CHECKS_SCRIPT]
  const b = await checksBoard($, on, () => ok(CHECKS_LINE), files)
  await b.tick()
  expect(await b.lines()).toEqual([])
  expect(b.asked()).toBe(0)
  files[CHECKS_SCRIPT] = ''
  await b.tick()
  await b.tick()
  expect(await b.lines()).toEqual(CARD_100)
  expect(b.asked()).toBe(1)
  // A script that goes again takes its card with it.
  delete files[CHECKS_SCRIPT]
  await b.tick()
  expect(await b.lines()).toEqual([])
})

test('no card draws before the first answer', async ($, on) => {
  const script = heldAnswers()
  const b = await checksBoard($, on, script.answer)
  await b.tick()
  expect(await b.lines()).toEqual([])
  script.settle(0, ok(CHECKS_LINE))
  await b.tick()
  expect(await b.lines()).toEqual(CARD_100)
})

test('the script runs once over many polls, in the main checkout', async ($, on) => {
  const b = await checksBoard($, on, () => ok(CHECKS_LINE))
  for (let i = 0; i < 10; i++) await b.tick()
  expect(b.cwds()).toEqual([SOURCES.main])
})

type ChecksRig = Awaited<ReturnType<typeof checksBoard>>
// One change between two polls, and how often the script has run after it.
const KEY_PARTS: [string, (b: ChecksRig) => void, number][] = [
  ['the push ledger grows', b => (b.sizes[PUSHES] = 2), 2],
  ['the cycle ledger grows', b => (b.sizes[CYCLES] = 2), 2],
  ["the script's mtime moves", b => (b.mtimes[CHECKS_SCRIPT] = NOW + 1), 2],
  ['a new offset moves the poll past midnight', b => (b.world.offset = '+0800'), 2],
  ['a new offset keeps the poll in its day', b => (b.world.offset = '-0400'), 1],
]
for (const [what, change, asked] of KEY_PARTS) {
  test(`when ${what}, the script ${asked === 2 ? 'runs once more' : 'does not run again'}`, async ($, on) => {
    const b = await checksBoard($, on, () => ok(CHECKS_LINE))
    await b.tick()
    expect(b.asked()).toBe(1)
    change(b)
    await b.tick()
    await b.tick()
    expect(b.asked()).toBe(asked)
  })
}

test('a ledger that appears runs the script once more', async ($, on) => {
  const files = checksFiles()
  delete files[CYCLES]
  const b = await checksBoard($, on, () => ok(CHECKS_LINE), files)
  await b.tick()
  expect(b.asked()).toBe(1)
  files[CYCLES] = ''
  await b.tick()
  await b.tick()
  expect(b.asked()).toBe(2)
})

test('a first poll that cannot find the git directory runs nothing, and the next runs the script once', async ($, on) => {
  const b = await checksBoard($, on, () => ok(CHECKS_LINE), checksFiles(), { isGitBroken: true })
  expect(b.asked()).toBe(0)
  expect(await b.lines()).toEqual([])
  b.world.isGitBroken = false
  await b.tick()
  await b.tick()
  expect(b.asked()).toBe(1)
  expect(await b.lines()).toEqual(CARD_100)
})

const STALE_LINE = checksLine(r => (r.at = '2026-10-31T03:00:00Z'))
const STALE_CARD = ['▾ failing · from Oct 30', ...CARD_100.slice(1)]
/** Takes `paths` out of a board's files, so their directory's listing fails, and answers what puts them back. */
const without = (b: ChecksRig, ...paths: string[]) => {
  for (const p of paths) delete b.files[p]
  return () => {
    for (const p of paths) b.files[p] = ''
  }
}
const FAILED_PARTS: [string, (b: ChecksRig) => () => void][] = [
  ['listing of the git directory', b => without(b, `${COMMON}/HEAD`, PUSHES, CYCLES)],
  ['listing of the scripts', b => without(b, CHECKS_SCRIPT, OTHER_SCRIPT)],
  ['date', b => {
    b.world.offset = null
    return () => (b.world.offset = '-0500')
  }],
]
for (const [what, breakIt] of FAILED_PARTS) {
  test(`a failed ${what} runs nothing and leaves a stale card as it is, and a good answer after it runs nothing`, async ($, on) => {
    const b = await checksBoard($, on, () => ok(STALE_LINE))
    await b.tick()
    expect(await b.lines()).toEqual(STALE_CARD)
    const mend = breakIt(b)
    await b.tick()
    await b.tick()
    expect(await b.lines()).toEqual(STALE_CARD)
    mend()
    await b.tick()
    expect(await b.lines()).toEqual(STALE_CARD)
    expect(b.asked()).toBe(1)
  })
}

test('a check report that has not answered holds no poll', async ($, on) => {
  const files = checksFiles({ [`${LOGS}/status.json`]: runningStatus() })
  const b = await checksBoard($, on, heldAnswers().answer, files)
  // The poll that started the read draws too.
  expect(b.asked()).toBe(1)
  expect(await b.hint()).toMatch(/\$2\.00$/)
  files[`${LOGS}/status.json`] = runningStatus({}, { session_cost: 9 })
  await b.tick()
  expect(b.asked()).toBe(1)
  expect(await b.hint()).toMatch(/\$9\.00$/)
})

test('a ledger that grows in the middle of a read starts one more read once it settles, and the first report stays until then', async ($, on) => {
  const script = heldAnswers()
  const b = await checksBoard($, on, script.answer)
  b.sizes[PUSHES] = 2
  await b.tick()
  await b.tick()
  expect(b.asked()).toBe(1)
  script.settle(0, ok(CHECKS_LINE))
  await b.tick()
  await b.tick()
  expect(b.asked()).toBe(2)
  expect(await b.lines()).toEqual(CARD_100)
  script.settle(1, ok(rowsLine([], [])))
  await b.tick()
  await b.tick()
  expect((await b.lines())[1]).toBe('nothing failed in 30 days')
  expect(b.asked()).toBe(2)
})

test('a read from before a session start draws nothing, and the new session draws its own', async ($, on) => {
  const script = heldAnswers()
  const b = await checksBoard($, on, script.answer)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await b.tick()
  expect(b.asked()).toBe(2)
  script.settle(0, ok(CHECKS_LINE))
  await b.tick()
  expect(await b.lines()).toEqual([])
  script.settle(1, ok(rowsLine([], [])))
  await b.tick()
  expect((await b.lines())[1]).toBe('nothing failed in 30 days')
})

test('a poll that ends in a notice draws no card and keeps the answer', async ($, on) => {
  const b = await checksBoard($, on, () => ok(CHECKS_LINE))
  await b.tick()
  b.files[`${LOGS}/status.json`] = '{}'
  await b.tick()
  expect(await b.lines()).toEqual([])
  b.files[`${LOGS}/status.json`] = idleStatus()
  await b.tick()
  expect(await b.lines()).toEqual(CARD_100)
  expect(b.asked()).toBe(1)
})

// A report's time, the offset `date` answers, and the header they draw.
const HEADERS: [string, string, string][] = [
  ['2026-10-31T12:11:56Z', '-0500', '▾ failing'],
  ['2026-10-31T03:00:00Z', '-0500', '▾ failing · from Oct 30'],
  ['2026-10-31T03:00:00Z', '+0000', '▾ failing'],
  ['2026-11-01T12:00:00Z', '-0500', '▾ failing'],
]
for (const [at, offset, header] of HEADERS) {
  test(`a report of ${at} read at ${offset} has the header '${header}' over later polls too`, async ($, on) => {
    const b = await checksBoard($, on, () => ok(checksLine(r => (r.at = at))), checksFiles(), { offset })
    for (const _ of [1, 2, 3]) {
      await b.tick()
      expect((await b.lines())[0]).toBe(header)
    }
    expect((await b.spans(header)).slice(2)).toEqual(header === '▾ failing' ? [] : [['· from Oct 30', OVERLAY0, false]])
  })
}

const HINTS: [string, RunAnswer][] = [['a report', ok(CHECKS_LINE)], ['a failed read', { exitCode: 1, stdout: '' }]]
for (const [what, answer] of HINTS) {
  test(`${what} leaves the hint line and the toasts as they are`, async ($, on) => {
    const b = await checksBoard($, on, () => answer, checksFiles({ [`${LOGS}/status.json`]: runningStatus() }))
    await b.tick()
    expect((await b.lines())[0]).toBe('▾ failing')
    expect(await b.hint()).toBe('● S758 starting 30m │ $2.00')
    expect(b.toasts).toEqual([])
  })
}
