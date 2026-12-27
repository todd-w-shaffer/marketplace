import { expect, test } from 'claude-code/testing'
import { buildBoard, inFlight, FOLD_KEY, phaseLine, parseStatus, statusLine, tileFace, foldSummary } from '../hooks/board'
import { buildLoopOf } from '../hooks/build-loop'
import { logOf, longResults } from './log-lines'
import type { Board, Ended, Run } from '../types'
import type { RecordRead } from '../hooks/board'
import {
  NOW,
  runningRecord,
  phasesAt,
  runRead,
  RUN_CALL,
  tailOf,
  BRIEFS,
  mountBoard,
  has,
  firstAt,
  S684_STATUS,
  coloursOf,
  recentWithCycles,
  phaseClockBoard,
  MIN,
  iso,
  stampedAt,
  LOGS,
  statusOf,
  PEACH,
  YELLOW,
  SURFACE2,
  RED,
  SOURCES,
  S758,
  S758_BRIEF,
  S758_RECORD,
  runningStatus,
  pollPane,
  liveGlyphs,
  headerFigures,
  OVERLAY0,
} from './board-fixtures'
import type { Ui, Drawn, Argv, RunAnswer } from './board-fixtures'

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
