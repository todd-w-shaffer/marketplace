import { expect, test } from 'claude-code/testing'
import {
  countUp,
  ago,
  agoShort,
  dotDigits,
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
  daySums,
  shortDollars,
  sparkGlyphs,
} from '../hooks/board'
import { archivedClaims, briefFacts, briefFiles, cycleBlobMap, lsTreeBlobs, sittingsClaims, UNREAD_HEADER } from '../hooks/brief-store'
import { afterSittings } from '../hooks/queue-model'
import { recentCandidates, recentOf, recentRows } from '../hooks/recent'
import { briefKey } from '../hooks/run-name'
import { eventsOf, logOf, longResults, skillLine, useLine } from './log-lines'
import { lineTimes } from '../hooks/times'
import {
  NOW,
  PRINT_BASE,
  runningRecord,
  phasesAt,
  runRead,
  endOf,
  ending,
  RUN_CALL,
  tailOf,
  LS_TREE,
  mountBoard,
  has,
  coloursOf,
  HOUR,
  T0,
  recentWithCycles,
  phaseClockBoard,
  iso,
  LOGS,
  statusOf,
  PEACH,
  SURFACE2,
  S758,
  S758_BRIEF,
  S758_RECORD,
  runningStatus,
  pollPane,
  headerFigures,
} from './board-fixtures'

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
const OVERLAY1 = '#8087a2'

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
