import { expect, test } from 'claude-code/testing'
import { buildBoard, phaseLine, recordRead, parseStatus, statusLine } from '../hooks/board'
import { recentOf } from '../hooks/recent'
import {
  NOW,
  RECORD_BASE,
  PRINT_BASE,
  runningRecord,
  runRead,
  endOf,
  ending,
  recordJson,
  spanAt,
  BRIEFS,
  has,
  HOUR,
  MIN,
  iso,
  stampedAt,
  barsOf,
  HOME,
  LOGS,
  statusOf,
  PEACH,
  SOURCES,
  S758,
  S758_BRIEF,
  S758_RECORD,
  runningStatus,
  pollPane,
  liveGlyphs,
  headerFigures,
  deckFiles,
} from './board-fixtures'
import type { Ui, Argv } from './board-fixtures'

// The progress text names another stage than any record here: a board that reads it lights `ship`.
const S758_PROGRESS = stampedAt([[NOW - 30 * MIN, 'slot: 1'], [NOW - 2 * MIN, 'skill: commit-skill:ship']])

/** The bar labels drawn lit: peach and bold, the phase in flight. */
const litLabels = async (ui: Ui): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' }))
    .filter(t => t.props?.color === PEACH && (t.props as { bold?: boolean } | undefined)?.bold === true)
    .map(t => (t.text ?? '').trim())

const isPrint = (argv: Argv): boolean => argv[0] === 'node' && argv.includes('--print')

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
