import { expect, test } from 'claude-code/testing'
import { checksOf } from '../hooks/checks'
import {
  NOW,
  mountBoard,
  firstAt,
  GREEN,
  LOGS,
  epicBoard,
  PEACH,
  YELLOW,
  SURFACE2,
  TEXT,
  SOURCES,
  runningStatus,
  pollPane,
  idleStatus,
  hintRig,
  ok,
  OVERLAY0,
} from './board-fixtures'
import type { Ui, Drawn, Argv, RunAnswer } from './board-fixtures'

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
const OVERLAY2 = '#939ab7'
const SUBTEXT0 = '#a5adcb'
const LAVENDER = '#b7bdf8'

for (const [columns, card] of [[100, CARD_100], [50, CARD_50]] as const) {
  test(`the report draws its rows, then how long, then the flaky runs, then the slow tests, at ${columns} columns`, async ($, on) => {
    expect((await drawnBy($, on, CHECKS_LINE, columns)).card).toEqual(card)
  })

  test(`the failing card sits last, after recent, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, { ...epicBoard(), checks: { report: checksOf(CHECKS_LINE), offset: -300 } }, { recent: false }, columns)
    const at = await firstAt(ui, '▾ failing')
    const recent = await firstAt(ui, '▾ recent')
    expect(recent >= 0 && recent < at).toBe(true)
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
