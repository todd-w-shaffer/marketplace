import { expect, test } from 'claude-code/testing'

import { barCells, buildLoopDir, buildLoopOf, buildLoopRows, explainedOf, findingCounts, hungLine, hungWords, launchSlices, liveStepOf, newestParked, parkedQuestions, pageSlices, QUIET_MS, reviewCount, spentParts, wrapWords } from '../hooks/build-loop'
import type { BuildLoopInput, LoopRow } from '../hooks/build-loop'
import { foldSummary } from '../hooks/board'
import type { Board } from '../types'

const T0 = Date.parse('2026-03-02T08:00:00Z')
const MIN = 60_000
// The till runs the others' checks again, so it has no count of its own.
const PAGE = [{ name: 'shelf', count: 40 }, { name: 'labels', count: 12 }, { name: 'search', count: 60 }, { name: 'basket', count: 88 }, { name: 'till', count: null }]

/** A progress file: each line under the stamp `min` minutes after T0. */
const progress = (lines: readonly (readonly [number, string])[]): string =>
  lines.map(([min, line]) => `at: ${new Date(T0 + min * MIN).toISOString().replace('.000', '')}\n${line}\n`).join('')

const brief = (n: number, slug: string): string => `docs/briefs/kickoff-sitting-s${n}-${slug}.md`

const ROUND_1: [number, string][] = [
  [0, 'check: self started'],
  [1, 'check: self exited 0: self: 0 differences, 0 not built'],
  [1, 'check: shelf started'],
  [3, 'check: shelf exited 1: shelf: 0 differences, 40 not built'],
  [3, 'stage: plan-1 started'],
  [6, 'turn ended: success, 9 turns, $1.50 so far'],
  [8, 'stage: plan-1 exited 0 ($2.00)'],
  [8, `autopilot: ${brief(9101, 'oak-planks')} started`],
  [68, `autopilot: ${brief(9101, 'oak-planks')} exited 0 ($20.00)`],
  [68, 'check: shelf started'],
  [70, 'check: shelf exited 1: shelf: 0 differences, 39 not built'],
  [70, 'stage: review-1 started'],
  [80, 'stage: review-1 exited 0 ($3.00)'],
  [80, 'round: shelf 1: 1 row closed, 39 rows and 2 findings left ($25.00), origin/main aaa..bbb'],
]
const ROUND_2: [number, string][] = [
  [80, 'stage: plan-2 started'],
  [90, 'stage: plan-2 exited 0 ($4.00)'],
  [90, `autopilot: ${brief(9102, 'brass-hooks')} started`],
  [170, `autopilot: ${brief(9102, 'brass-hooks')} exited 0 ($30.00)`],
  [170, 'check: shelf started'],
  [174, 'check: shelf exited 1: shelf: 0 differences, 10 not built'],
  [174, 'stage: review-2 started'],
  [194, 'stage: review-2 exited 0 ($2.00)'],
  [194, 'round: shelf 2: 29 rows closed, 10 rows and 1 finding left ($36.00), origin/main bbb..ccc'],
]
const PLAN_3: [number, string][] = [[194, 'stage: plan-3 started'], [198, 'turn ended: success, 4 turns, $1.25 so far']]

const input = (lines: readonly (readonly [number, string])[], extra: Partial<BuildLoopInput> = {}): BuildLoopInput => ({
  name: '2026-03-02-0800',
  progress: progress(lines),
  earlier: [],
  isLive: true,
  now: T0 + 200 * MIN,
  page: null,
  launch: null,
  checkLog: null,
  tool: null,
  findings: { open: 1, fixed: 0 },
  reviews: {},
  questions: [],
  idle: 0,
  answered: [],
  logs: {},
  hung: null,
  ...extra,
})
const loopOf = (lines: readonly (readonly [number, string])[], extra: Partial<BuildLoopInput> = {}) => {
  const loop = buildLoopOf(input(lines, extra))
  if (loop === null) throw new Error('no loop')
  return loop
}
const textOf = (row: LoopRow, width: number): string => {
  const join = (spans: LoopRow['left']): string => spans.map(s => s.text).join('')
  const [left, right] = [join(row.left), join(row.right ?? [])]
  return right === '' ? left.trimEnd() : `${left}${' '.repeat(Math.max(0, width - left.length - right.length))}${right}`
}
// The rows under the header and what the loop does now, which have tests of their own.
const calm = (rows: string[]): string[] => {
  const at = rows.findIndex((r, i) => i > 0 && rows[i - 1] === '' && /^(slice \d|checks |findings )|waits on you$/.test(r))
  return at === -1 ? rows : [rows[0] ?? '', '', ...rows.slice(at)]
}
const drawAll = (lines: readonly (readonly [number, string])[], extra: Partial<BuildLoopInput> = {}, width = 72): string[] => {
  const i = input(lines, extra)
  const loop = buildLoopOf(i)
  return loop === null ? [] : buildLoopRows(loop, i.now, width).map(r => textOf(r, width))
}
const draw = (...args: Parameters<typeof drawAll>): string[] => calm(drawAll(...args))
const PLANNING = [...ROUND_1, ...ROUND_2, ...PLAN_3]

test("the loop's folder is the sibling of the architecture loop's", () => {
  expect(buildLoopDir('/logs/shootsfilm-archloop')).toBe('/logs/shootsfilm-pageloop')
  expect(buildLoopDir('/logs/shootsfilm-archloop/')).toBe('/logs/shootsfilm-pageloop')
})

test('a planning round reads its slice, total, rounds, time and cost', () => {
  const loop = loopOf(PLANNING)
  expect([loop.slice, loop.state, loop.total, loop.left]).toEqual(['shelf', 'running', 40, 10])
  expect(loop.rounds).toEqual([
    { n: 1, name: 'oak planks', closed: 1, left: 39, ms: 80 * MIN, cost: 25, found: null, fixed: null },
    { n: 2, name: 'brass hooks', closed: 29, left: 10, ms: 114 * MIN, cost: 36, found: null, fixed: null },
  ])
  expect(loop.live).toEqual({ n: 3, name: 'planning', sitting: null, startedMs: T0 + 194 * MIN, cost: 1.25 })
  expect(loop.cost).toBe(62.25)
})

test('the stages of a later round open on the plan, and each to come carries a guess from earlier rounds', () => {
  expect(loopOf(PLANNING).stages.map(s => [s.kind, s.state, s.ms, s.guessMs])).toEqual([
    ['plan', 'live', null, 7.5 * MIN],
    ['build', 'todo', null, 70 * MIN],
    // A check slows as more rows pass, so the last round's time stands, not the median.
    ['check', 'todo', null, 4 * MIN],
    ['review', 'todo', null, 15 * MIN],
  ])
})

test('the first round opens on a check and guesses nothing', () => {
  const stages = loopOf(ROUND_1.slice(0, 6), { now: T0 + 7 * MIN }).stages
  expect(stages.map(s => `${s.kind} ${s.state}`)).toEqual(['check done', 'plan live', 'build todo', 'check todo', 'review todo'])
  expect(stages.every(s => s.guessMs === null)).toBe(true)
})

test('a relaunch that reviews before its first plan keeps that review ahead of the round', () => {
  const lines: [number, string][] = [...ROUND_1.slice(0, 4), [3, 'stage: review-0 started'], [9, 'stage: review-0 exited 0 ($1.00)'], [9, 'stage: plan-1 started']]
  expect(loopOf(lines, { now: T0 + 10 * MIN }).stages.map(s => `${s.kind} ${s.state}`)).toEqual([
    'check done', 'review done', 'plan live', 'build todo', 'check todo', 'review todo',
  ])
})

test('a build names its sitting, whether the loop launched it or waits for it', () => {
  const planned: [number, string][] = [...ROUND_1, ...ROUND_2, [194, 'stage: plan-3 started'], [200, 'stage: plan-3 exited 0 ($2.00)']]
  for (const line of [`autopilot: ${brief(9103, 'felt-lining')} started`, `waiting: ${brief(9103, 'felt-lining')} is queued or running`]) {
    const loop = loopOf([...planned, [200, line]], { now: T0 + 230 * MIN })
    expect([loop.live?.name, loop.live?.sitting]).toEqual(['felt lining', 'S9103'])
    expect(loop.stages.find(s => s.state === 'live')?.kind).toBe('build')
  }
})

test('the total is the first count the slice ever had, across run folders', () => {
  const relaunch: [number, string][] = [[0, 'check: shelf started'], [2, 'check: shelf exited 1: shelf: 0 differences, 10 not built'], [2, 'stage: plan-1 started']]
  const loop = loopOf(relaunch, { earlier: [progress([...ROUND_1, ...ROUND_2])], now: T0 + 5 * MIN })
  expect([loop.total, loop.left, loop.rounds.length]).toEqual([40, 10, 0])
  expect(draw(relaunch, { earlier: [progress([...ROUND_1, ...ROUND_2])], now: T0 + 5 * MIN }).some(r => r.includes('before round 1'))).toBe(true)
})

test('a count that holds differences is no count of rows, so the first round gives the total', () => {
  const lines = ROUND_1.map(([m, l]) => [m, l.replace('0 differences, 40 not built', '55 differences, 3 not built')] as const)
  expect(loopOf(lines).total).toBe(40)
  expect(loopOf(lines.slice(0, 5)).total).toBe(null)
})

test('a parked row is not closed: the headline reads the check of the round, not its rows left', () => {
  const lines: [number, string][] = [...ROUND_1, ...ROUND_2.map(([m, l]) => [m, l.replace('10 rows and', '8 rows and')] as [number, string]), ...PLAN_3]
  expect(loopOf(lines).left).toBe(10)
})

test('a half-written line waits for the next poll, and an unknown line costs nothing', () => {
  const whole = progress([...ROUND_1, [80, 'surprise: a line of a later version'], [80, 'stage: plan-2 started']])
  const cut = buildLoopOf({ ...input([]), progress: `${whole}at: 2026-03-02T09:30:00Z\nstage: plan-2 exi` })
  expect(cut?.stages[0]).toMatchObject({ kind: 'plan', state: 'live' })
})

test('a run with no round line that is not live is a dry run, and draws nothing', () => {
  const dry: [number, string][] = [...ROUND_1.slice(0, 7), [8, 'finished: ended: the dry run planned a brief; it launched nothing. ($2.00, 8 min)']]
  expect(buildLoopOf(input(dry, { isLive: false }))).toBe(null)
  expect(buildLoopOf(input(dry.slice(0, 5)))).not.toBe(null)
})

test('a later slice of one run shows its own rounds, and an earlier slice checked again does not take its place', () => {
  const lines: [number, string][] = [
    ...ROUND_1,
    [80, 'check: labels started'],
    [82, 'check: labels exited 1: labels: 0 differences, 12 not built'],
    [82, 'check: shelf started'],
    [84, 'check: shelf exited 0: shelf: 0 differences, 0 not built'],
    [84, 'stage: plan-2 started'],
  ]
  const loop = loopOf(lines, { now: T0 + 90 * MIN })
  expect([loop.slice, loop.total, loop.left, loop.rounds.length, loop.live?.n]).toEqual(['labels', 12, 12, 0, 2])
})

test('quiet shows once the live stage has logged nothing for a few minutes, and is never called hung', () => {
  const at = T0 + 210 * MIN
  expect(loopOf(PLANNING, { now: at, logs: { 'plan-3.log': at - QUIET_MS + 1 } }).quietSinceMs).toBe(null)
  expect(loopOf(PLANNING, { now: at, logs: { 'plan-3.log': at - 6 * MIN, 'plan-2.log': at } }).quietSinceMs).toBe(at - 6 * MIN)
  const rows = draw(PLANNING, { now: at, logs: { 'plan-3.log': at - 6 * MIN } })
  expect(rows.some(r => r.includes('● plan 16m quiet 6m'))).toBe(true)
  expect(rows.join('\n')).not.toContain('hung')
})

test('a build is never quiet here: its own card shows it', () => {
  const lines: [number, string][] = [...ROUND_1, [80, `autopilot: ${brief(9102, 'brass-hooks')} started`]]
  expect(loopOf(lines, { logs: { 'plan-1.log': T0 } }).quietSinceMs).toBe(null)
})

test("only a check whose last line says it stays open is hung, with the log's reason", () => {
  expect(hungLine('ok 1\nprobe: waitFor stays open: the lamp never lit\n')).toBe('waitFor stays open: the lamp never lit')
  expect(hungLine('probe: waitFor stays open: the lamp never lit\nok 2\n')).toBe(null)
  expect(hungLine('')).toBe(null)
  const checking: [number, string][] = [...ROUND_1, ...ROUND_2.slice(0, 5)]
  // A line in another form reads as the probe wrote it, once, and nothing is drawn under the stages.
  const rows = drawAll(checking, { now: T0 + 180 * MIN, hung: 'waitFor stays open: the lamp never lit' })
  expect(rows[0]).toContain('◐ build loop shelf')
  expect(rows.some(r => r.includes('● check hung'))).toBe(true)
  expect(rows.filter(r => r.includes('the lamp never lit'))).toEqual(['waitFor stays open: the lamp never lit'])
  expect(rows.at(-1)).toContain('└─● plan')
  // Planning has no check log in flight.
  expect(loopOf(PLANNING, { hung: 'x stays open' }).hung).toBe(null)
})

test('a stop, an end and a loop that is gone each say which happened, and why', () => {
  const stopped = draw([...PLANNING, [199, 'finished: stopped: shelf: round 3 got nowhere. ($62.25, 199 min)']], { isLive: false, now: T0 + 213 * MIN })
  expect(stopped[0]).toBe('✗ build loop shelf                      stopped 14m ago · 3h19m · $62.25')
  expect(stopped.at(-1)).toBe('   └─ shelf: round 3 got nowhere.')
  const ended = draw([...ROUND_1, ...ROUND_2, [195, 'finished: ended: shelf is built, and each check is clean. ($61.00, 195 min)']], { isLive: false, now: T0 + 217 * MIN })
  expect(ended[0]).toContain('● build loop shelf')
  expect(ended[0]).toContain('finished 22m ago')
  expect(ended.at(-1)).toBe('   └─ shelf is built, and each check is clean.')
  const gone = draw(PLANNING, { isLive: false, now: T0 + 217 * MIN })
  expect(gone[0]).toContain('✗ build loop shelf')
  expect(gone[0]).toContain('gone')
  expect(gone.slice(-2)).toEqual(['   └─ loop gone, no finished line', '      last logged 19m ago: turn ended: success, 4 turns, $1.25 so far'])
})

// Round 1's review found 2 findings; round 2's found 1 more and fixed both of the first.
const REVIEWS = { 'review-1': { found: 2, fixed: 0 }, 'review-2': { found: 1, fixed: 2 } }

test('the card says where the slice stands, a line a backlog, then what each round did', () => {
  expect(draw(PLANNING, { findings: { open: 1, fixed: 2 }, reviews: REVIEWS })).toEqual([
    `${'◐ build loop shelf'.padEnd(58)}3h20m · $62.25`,
    '',
    `${' '.repeat(52)}nothing waits on you`,
    `checks    ${'⣿'.repeat(27)}${'⣀'.repeat(9)}  30 of 40 closed  10 left`,
    `findings  ${'⣿'.repeat(2)}${'⣀'.repeat(1)}${' '.repeat(33)}  2 of 3 fixed      1 left`,
    '',
    '     round                             closed  found  fixed   time  cost',
    '  1  oak planks                             1     +2      ·  1h20m   $25',
    '  2  brass hooks                           29     +1      2  1h54m   $36',
    '▸ 3  planning                               ·      ·      ·     6m    $1',
    '   └─● plan 6m   ○ build ~1h10m   ○ check ~4m   ○ review ~15m',
  ])
})

test('the checks keep the total they started with, and the findings line grows as reviews find more', () => {
  const grown = draw(PLANNING, { findings: { open: 30, fixed: 20 }, reviews: REVIEWS })
  // Fifty findings outgrow forty checks, so both lines share the smaller scale.
  expect(grown[3]).toBe(`checks    ${'⣿'.repeat(22)}${'⣀'.repeat(7)}${' '.repeat(7)}  30 of 40 closed  10 left`)
  expect(grown[4]).toBe(`findings  ${'⣿'.repeat(14)}${'⣀'.repeat(22)}  20 of 50 fixed   30 left`)
})

test('↑ marks the findings when the newest review left more open than it found fixed', () => {
  const up = draw(PLANNING, { findings: { open: 3, fixed: 0 }, reviews: { 'review-1': { found: 2, fixed: 0 }, 'review-2': { found: 1, fixed: 0 } } })
  expect(up[4]).toMatch(/0 of 3 fixed +↑ 3 left$/)
  expect(draw(PLANNING, { findings: { open: 1, fixed: 2 }, reviews: REVIEWS })[4]).not.toContain('↑')
  // With no review read, nothing says which way they went.
  expect(draw(PLANNING, { findings: { open: 3, fixed: 0 } })[4]).not.toContain('↑')
})

test('a slice with no finding yet says so, and its checks line stands alone when findings cannot be read', () => {
  expect(draw(PLANNING, { findings: { open: 0, fixed: 0 } })[4]).toBe('findings  none found')
  const rows = draw(PLANNING, { findings: null })
  expect(rows[3]).toMatch(/^checks /)
  expect(rows[4]).toBe('')
})

test("the review before a relaunch's first plan sits on the row before round 1, with what earlier launches closed", () => {
  const relaunch: [number, string][] = [
    [0, 'check: shelf started'],
    [2, 'check: shelf exited 1: shelf: 0 differences, 10 not built'],
    [2, 'stage: review-1 started'],
    [8, 'stage: review-1 exited 0 ($2.00)'],
    [8, 'stage: plan-1 started'],
  ]
  const at = { earlier: [progress([...ROUND_1, ...ROUND_2])], now: T0 + 10 * MIN, reviews: { 'review-1': { found: 8, fixed: 0 } } }
  expect(loopOf(relaunch, at).opening).toEqual({ found: 8, fixed: 0 })
  expect(draw(relaunch, at).find(r => r.includes('before round 1'))).toBe('     before round 1                        30     +8      ·')
  // A run that opens on a plan has no such review.
  expect(loopOf(PLANNING).opening).toBe(null)
})

test("a review that could not be read leaves its round's findings blank, and a review of another slice counts for none", () => {
  const rows = draw(PLANNING, { reviews: { 'review-2': { found: 1, fixed: 2 } } })
  expect(rows.find(r => r.includes('oak planks'))).toBe('  1  oak planks                             1                1h20m   $25')
  // This run opened on a review of shelf, so labels, the slice it works on now, has no opening review.
  const opened: [number, string][] = [...ROUND_1.slice(0, 4), [3, 'stage: review-0 started'], [5, 'stage: review-0 exited 0 ($1.00)'], ...ROUND_1.slice(4)]
  const later: [number, string][] = [...opened, [80, 'check: labels started'], [82, 'check: labels exited 1: labels: 0 differences, 12 not built'], [82, 'stage: plan-2 started']]
  const reviews = { 'review-0': { found: 4, fixed: 0 }, ...REVIEWS }
  expect(loopOf(opened, { reviews }).opening).toEqual({ found: 4, fixed: 0 })
  expect(loopOf(later, { reviews }).opening).toBe(null)
})

test('every row of a wide card keeps inside the card', () => {
  for (const width of [72, 96, 60]) for (const r of draw(PLANNING, {}, width)) expect(r.length <= width).toBe(true)
})

test('past five rounds the oldest fold into one row with their sums', () => {
  const lines: [number, string][] = [[0, 'check: shelf started'], [1, 'check: shelf exited 1: shelf: 0 differences, 40 not built']]
  for (let n = 1; n <= 7; n++) {
    lines.push([n * 10 - 9, `autopilot: ${brief(9200 + n, `part-${n}`)} started`])
    lines.push([n * 10, `round: shelf ${n}: 5 rows closed, ${40 - 5 * n} rows and 0 findings left ($10.00), origin/main a..b`])
  }
  lines.push([70, 'stage: plan-8 started'])
  const rows = draw(lines, { now: T0 + 75 * MIN })
  // No review ran in these rounds, so they found and fixed nothing.
  expect(rows.find(r => r.includes('rounds 1–4'))).toMatch(/ 20 +· +· +40m +\$40$/)
  expect(rows.filter(r => /part \d/.test(r)).map(r => /part \d/.exec(r)?.[0])).toEqual(['part 5', 'part 6', 'part 7'])
})

test('a narrow card keeps both backlog lines and every figure', () => {
  const rows = draw(PLANNING, { findings: { open: 1, fixed: 2 }, reviews: REVIEWS }, 44)
  expect(rows.every(r => r.length <= 44)).toBe(true)
  expect(rows[0]).toBe(`${'◐ build loop shelf'.padEnd(30)}3h20m · $62.25`)
  expect(rows[3]).toBe(`checks    ${'⣿'.repeat(6)}${'⣀'.repeat(2)}  30 of 40 closed  10 left`)
  expect(rows[4]).toBe(`findings  ⣿⣀${' '.repeat(6)}  2 of 3 fixed      1 left`)
  expect(rows.find(r => r.includes('oak'))).toBe('  1  oak pl…      1    +2     ·  1h20m   $25')
  // The live clock stays, so the guess to come gives way.
  expect(rows).toContain('  └─● plan 6m ○ build ○ check ○ review')
})

test('a question shows whole, in the colour of what is yours', () => {
  const q = 'When the basket is empty and the till is open, does the shelf show its lamp or wait for the first coin?'
  const loop = loopOf(PLANNING, { questions: [q] })
  const rows = buildLoopRows(loop, T0 + 200 * MIN, 72)
  const red = rows.filter(r => r.left[0]?.tone === 'yours')
  expect(red.map(r => textOf(r, 72).slice(2)).join(' ')).toBe(q)
  expect(rows.some(r => textOf(r, 72).includes('1 waits on you'))).toBe(true)
})

test('a part that could not be read drops its words and nothing else', () => {
  const rows = draw(PLANNING, { findings: null, questions: null })
  expect(rows[2]).toMatch(/^checks .* 30 of 40 closed  10 left$/)
  expect(draw(PLANNING, { findings: null })[2]).toMatch(/nothing waits on you$/)
})

test('findings and parked questions are read by shape, and the newest parked file by number', () => {
  expect(findingCounts('[{"state":"open"},{"state":"fixed"},{"state":"open"}]')).toEqual({ open: 2, fixed: 1 })
  expect(findingCounts('{')).toBe(null)
  expect(parkedQuestions('[{"item":"a","question":"Which lamp?"},{"item":"b"}]')).toEqual({ questions: ['Which lamp?'], idle: 0, answered: [] })
  expect(parkedQuestions('nope')).toBe(null)
  expect(newestParked(['parked-9.json', 'parked-10.json', 'plan-11.json'])).toBe('parked-10.json')
  expect(newestParked([])).toBe(null)
})

test("a review counts the findings it found with a place behind them, and those it fixed that were open when it was given them", () => {
  const given = JSON.stringify([{ id: 'f1', state: 'open' }, { id: 'f2', state: 'fixed' }, { id: 'f3', state: 'open' }])
  const said = JSON.stringify({
    earlier: [{ id: 'f1', state: 'fixed' }, { id: 'f2', state: 'fixed' }, { id: 'f3', state: 'open' }],
    found: [{ where: 'frame R3', says: 'a' }, { where: ' ', says: 'taste' }, { where: 'click row Its lamp', says: 'b' }],
  })
  expect(reviewCount(said, given)).toEqual({ found: 2, fixed: 1 })
  expect(reviewCount(said, '[]')).toEqual({ found: 2, fixed: 0 })
  expect(reviewCount('{', given)).toBe(null)
  expect(reviewCount('{"found":[]}', given)).toBe(null)
})

// A real stop, from the build loop's run of 2026-12-19, cut where it repeats itself.
const S1166_STOP =
  'finished: stopped: autopilot exited 1 on docs/briefs/kickoff-sitting-s1166-photo-menu.md: autopilot: kickoff-sitting-s1166-photo-menu shipped; deploy failed (run 50671773769); the fix session refused: the fault does not reproduce, and it is not in our code: the 503s most likely came from Cloudflare\'s edge before the Worker ran; the next step is to re-run the failed jobs of run 50671773769, which this session did not do. chain incomplete: a /commit with no review before the next step. ($69.43, 146 min, peak 364k context, effort medium, agents low-xhigh) Read /Users/someone/Library/Logs/shootsfilm-pageloop/2026-12-19-1446/build-12.autopilot. ($714.17, 1748 min)'
const S1166_EXPLAIN = `explain: ${JSON.stringify({
  tldr: 'The photo menu shipped fine. The deploy check tripped on a one-second Cloudflare hiccup, not on your code. Re-run the failed jobs and it should pass.',
  next: 're-run the failed jobs of run 50671773769',
  notes: ['a commit skipped its review'],
})}`

test("a stop with an explain line reads in plain words, then the step to take, and what the launch cost", () => {
  const rows = draw([...PLANNING, [199, S1166_EXPLAIN], [199, S1166_STOP]], { isLive: false, now: T0 + 213 * MIN })
  expect(rows.slice(-8)).toEqual([
    '   └─ TL;DR: The photo menu shipped fine. The deploy check tripped on a',
    '             one-second Cloudflare hiccup, not on your code. Re-run the',
    '             failed jobs and it should pass.',
    '      ▸ next: re-run the failed jobs of run 50671773769',
    '      ⚠ a commit skipped its review',
    '      ⚠ chain incomplete: a /commit with no review before the next step',
    '      $69.43 · 146 min',
    '      log ~/Library/Logs/…/2026-12-19-1446/build-12.autopilot',
  ])
  // A wider card keeps the spend and the log on one line.
  expect(drawAll([...PLANNING, [199, S1166_EXPLAIN], [199, S1166_STOP]], { isLive: false, now: T0 + 213 * MIN }, 90).at(-1)).toBe(
    '      $69.43 · 146 min · log ~/Library/Logs/…/2026-12-19-1446/build-12.autopilot',
  )
  // Without the line, the stop reads as the loop wrote it.
  expect(draw([...PLANNING, [199, S1166_STOP]], { isLive: false, now: T0 + 213 * MIN }).join('\n')).toContain('└─ autopilot exited 1 on')
  // An explain line of a run still going waits for its finish.
  expect(loopOf([...PLANNING, [199, S1166_EXPLAIN]]).explained).toBe(null)
  // An explain line is the stop's only directly above it, past the end record written with it.
  const END = 'end: {"v":1,"kind":null}'
  expect(loopOf([...PLANNING, [199, S1166_EXPLAIN], [199, END], [199, S1166_STOP]], { isLive: false }).explained?.next).toBe('re-run the failed jobs of run 50671773769')
  expect(loopOf([...PLANNING, [199, S1166_EXPLAIN], [199, 'stage: plan-3 exited 0 ($1.00)'], [199, S1166_STOP]], { isLive: false }).explained).toBe(null)
  // A loop gone after its explain line reads by what it last did.
  expect(loopOf([...PLANNING, [199, S1166_EXPLAIN]], { isLive: false }).lastLogged?.text).toBe('turn ended: success, 4 turns, $1.25 so far')
})

test('an explain line needs a tldr, and keeps only the words it can show', () => {
  expect(explainedOf('explain: {')).toBe(null)
  expect(explainedOf('explain: {"next":"x"}')).toBe(null)
  expect(explainedOf('explain: {"tldr":" it broke ","next":"","notes":["", 3, "a note"]}')).toEqual({ tldr: 'it broke', next: null, notes: ['a note'] })
})

test("a stop's cost takes the launch's own spend and its last log, and is empty without either", () => {
  expect(spentParts('shelf: round 3 got nowhere.')).toEqual([])
  expect(spentParts('x ($1.50, 9 min) Read /tmp/a/b.log.')).toEqual(['$1.50 · 9 min', 'log /tmp/a/b.log'])
})

test('a long word and a long reason wrap inside the card', () => {
  expect(wrapWords('one two three', 7)).toEqual(['one two', 'three'])
  expect(wrapWords('abcdefgh ij', 4)).toEqual(['abcd', 'efgh', 'ij'])
})

// ---------- what happens this second ----------

const CHECKING: [number, string][] = [...ROUND_1, ...ROUND_2.slice(0, 5)]
const CHECK_LOG = [
  'Running 8 tests using 1 worker',
  '  ✓    1 [chromium] › e2e/shop/design.spec.ts:10:5 › The shelf › Its lamp › Press · phone (9.5s)',
  '  ✘    2 [chromium] › e2e/shop/design.spec.ts:10:5 › The shelf › Its lamp › Press · laptop (0ms)',
  '    [chromium] › e2e/shop/design.spec.ts:10:5 › a line of a failure',
].join('\n')

test('a live check shows how far its tests are, how many fail, and the last one to end', () => {
  const at = T0 + 174 * MIN
  const loop = loopOf(CHECKING, { now: at, checkLog: CHECK_LOG })
  expect(loop.now).toEqual({ label: 'testing', done: 2, of: 8, failing: 1, text: 'The shelf › Its lamp › Press · laptop', sinceMs: null })
  const rows = drawAll(CHECKING, { now: at, checkLog: CHECK_LOG })
  expect(rows.join('\n')).not.toContain('TESTING')
  expect(rows.find(r => r.startsWith('of 8 tests'))).toBe('of 8 tests    failing    ~min left')
  expect(rows).toContain(`${'⣿'.repeat(18)}${'⣀'.repeat(54)}`)
  expect(rows).toContain('The shelf › Its lamp › Press · laptop')
  for (const width of [72, 44]) expect(drawAll(CHECKING, { now: at, checkLog: CHECK_LOG }, width).every(r => r.length <= width)).toBe(true)
})

test('no state of a live loop draws a band: a build, the loop between sittings and a hung check keep their numerals', () => {
  const building: [number, string][] = [...ROUND_1, ...ROUND_2.slice(0, 3)]
  expect(drawAll(building)[0]).toContain('◐ build loop')
  expect(drawAll(building).join('\n')).not.toContain('BUILDING')
  expect(drawAll(PLANNING)[0]).toContain('◐ build loop')
  expect(drawAll(PLANNING).join('\n')).not.toContain('PLANNING')
  expect(drawAll(CHECKING, { now: T0 + 174 * MIN, checkLog: CHECK_LOG }).find(r => r.startsWith('of 8 tests'))).toBe('of 8 tests    failing    ~min left')
  const hung = drawAll(CHECKING, { now: T0 + 174 * MIN, checkLog: CHECK_LOG, hung: HUNG })
  expect(hung[0]).toContain('◐ build loop')
  expect(hung.find(r => r.startsWith('of 8 tests'))).toBe('of 8 tests    failing')
  expect(hung.join('\n')).not.toContain('CHECK HUNG')
})

test("the live step carries its own clock, red past its guess, at every width the joint row tries", () => {
  const live = (lines: [number, string][], at: number, width: number) => {
    const rows = buildLoopRows(loopOf(lines, { now: at }), at, width)
    const joint = rows.find(r => r.left.some(s => s.text.includes('└─') || s.text.includes('├─')))
    return { text: textOf(joint ?? { left: [] }, width), clock: joint?.left.find(s => /^ \d+(h\d+)?m$/.test(s.text)) }
  }
  const building: [number, string][] = [...ROUND_1, ...ROUND_2.slice(0, 3)]
  // The round's build started at 90; round 1's took an hour.
  for (const width of [72, 44, 30]) {
    expect(live(building, T0 + 140 * MIN, width).text).toContain('● build S9102 50m')
    expect(live(building, T0 + 140 * MIN, width).clock?.tone).toBe('live')
    expect(live(building, T0 + 200 * MIN, width).text).toContain('● build S9102 1h50m')
    expect(live(building, T0 + 200 * MIN, width).clock?.tone).toBe('late')
  }
  // The plan's guess is the median of 5m and 10m.
  expect(live(PLANNING, T0 + 200 * MIN, 72).clock).toMatchObject({ text: ' 6m', tone: 'live' })
  expect(live(PLANNING, T0 + 204 * MIN, 72).clock).toMatchObject({ text: ' 10m', tone: 'late' })
})

test('questions that block nothing draw past three as one yellow line, and only the blocking ones count', () => {
  const draw72 = (questions: string[], idle: number) => buildLoopRows(loopOf(PLANNING, { questions, idle }), T0 + 200 * MIN, 72)
  const idleRow = (rows: LoopRow[]) => rows.find(r => textOf(r, 72).includes('block nothing'))
  expect(idleRow(draw72(['Which lamp?'], 3))).toBe(undefined)
  const four = draw72(['Which lamp?'], 4)
  expect(textOf(idleRow(four) ?? { left: [] }, 72)).toBe('◇ 4 more block nothing  dispatch.sh mine lists them')
  expect(idleRow(four)?.left.map(s => s.tone)).toEqual(['warn', 'dim'])
  expect(four.filter(r => r.left[0]?.tone === 'yours').length).toBe(1)
  expect(four.some(r => textOf(r, 72).includes('1 waits on you'))).toBe(true)
  expect(loopOf(PLANNING, { questions: ['Which lamp?'], idle: 4 }).idle).toBe(4)
})

test('a parked question blocks unless its item is a string that trims to empty', () => {
  const parked = JSON.stringify([
    { item: 'lamp', question: 'Which lamp?' },
    { item: '  ', question: 'Brass or iron?' },
    { item: '', question: 'Felt or cork?' },
    { question: 'Which shelf?' },
    { item: 7, question: 'Which hook?' },
  ])
  expect(parkedQuestions(parked)).toEqual({ questions: ['Which lamp?', 'Which shelf?', 'Which hook?'], idle: 2, answered: [] })
})

test('a folded card draws no answered question, since it waits on nobody', () => {
  const loop = loopOf(PLANNING, { questions: ['Which lamp?'], answered: ['Which hook?'] })
  const lines = buildLoopRows(loop, T0 + 200 * MIN, 72, 'one line').slice(1).map(r => textOf(r, 72))
  expect(lines).toEqual(['', '◇ Which lamp?'])
  expect(buildLoopRows(loop, T0 + 200 * MIN, 72).map(r => textOf(r, 72))).toContain('✓ answered: Which hook?')
})

test("a live check is late by its own pace, not by a faster round's time", () => {
  const at = T0 + 190 * MIN
  expect(loopOf(CHECKING, { now: at, checkLog: CHECK_LOG }).stages.find(s => s.state === 'live')?.guessMs).toBe(80 * MIN)
  expect(loopOf(CHECKING, { now: at }).stages.find(s => s.state === 'live')?.guessMs).toBe(null)
})

test('every moment of a live loop says what it does, and a build leaves it to its sitting', () => {
  const now = (lines: [number, string][], extra: Partial<BuildLoopInput> = {}) => loopOf(lines, extra).now
  expect(now([])).toMatchObject({ label: 'starting', text: 'getting its worktree ready' })
  expect(now([[0, 'check: self started']])).toMatchObject({ label: 'testing the check itself', text: 'starting up' })
  expect(now(PLANNING, { tool: { text: 'Read: the click list', sinceMs: null } })).toMatchObject({ label: 'planning', text: 'Read: the click list' })
  expect(now([...ROUND_1, ...ROUND_2.slice(0, 7)])).toMatchObject({ label: 'reviewing' })
  expect(now([...ROUND_1, ...ROUND_2.slice(0, 3)])).toBe(null)
  expect(now([...ROUND_1, ...ROUND_2.slice(0, 4)])).toMatchObject({ label: 'between steps', text: 'build done, getting the next step ready' })
  expect(now([...ROUND_1, [81, 'waiting: every slot holds a live run']])).toMatchObject({ label: 'waiting', text: 'every slot holds a live run' })
  expect(loopOf(PLANNING, { isLive: false }).now).toBe(null)
})

test('the newest action counts up beside its words, and a check from its last test', () => {
  const now = T0 + 200 * MIN
  const tool = { text: 'Reading each row of the shelf against its drawing before the plan is written', sinceMs: now - 95_000 }
  for (const width of [72, 44]) {
    const row = drawAll(PLANNING, { tool }, width).find(r => r.startsWith('Reading'))
    expect(row).toMatch(/…  1:35$/)
    expect((row ?? '').length <= width).toBe(true)
  }
  expect(drawAll(PLANNING, { tool: { text: 'Read: a', sinceMs: now - 20_000 } })).toContain('Read: a')
  expect(drawAll(CHECKING, { checkLog: CHECK_LOG, logs: { 'check-shelf-3.log': now - 40_000 } })).toContain('The shelf › Its lamp › Press · laptop  0:40')
})

test('the step in flight names the log to read', () => {
  expect(liveStepOf(progress(PLANNING))).toEqual({ kind: 'plan', name: 'plan-3' })
  expect(liveStepOf(progress(CHECKING))).toEqual({ kind: 'check', name: 'shelf' })
  expect(liveStepOf(progress(ROUND_1))).toBe(null)
})

// ---------- the whole page ----------

test('the whole page opens the card: the slice of how many, the checks of all, and what is ahead', () => {
  const rows = draw(PLANNING, { page: PAGE })
  expect(rows[0]?.startsWith('◐ build loop   ')).toBe(true)
  expect(rows[2]).toMatch(/^slice 1 of 5 +30 of 200 checks · 15%$/)
  expect(rows[3]?.length).toBe(72)
  expect(rows[3]?.split(' ').length).toBe(5)
  expect(rows[4]).toBe('ahead  labels 12 · search 60 · basket 88 · till')
  expect(rows[6]).toMatch(/^shelf +nothing waits on you$/)
  expect(rows[7]).toMatch(/^checks .* 30 of 40 closed  10 left$/)
  for (const width of [44, 60, 96]) expect(draw(PLANNING, { page: PAGE }, width).every(r => r.length <= width)).toBe(true)
})

test('a finished slice counts whole, and slices this launch does not build say so', () => {
  const later: [number, string][] = [...ROUND_1, [80, 'check: labels started'], [82, 'check: labels exited 1: labels: 0 differences, 12 not built'], [82, 'stage: plan-2 started']]
  expect(draw(later, { page: PAGE })[2]).toMatch(/^slice 2 of 5 +40 of 200 checks · 20%$/)
  expect(draw(PLANNING, { page: PAGE, launch: ['shelf'] })[4]).toBe('after this launch  labels 12 · search 60 · basket 88 · till')
  expect(draw(PLANNING, { page: PAGE, launch: ['shelf', 'labels'] }).slice(4, 6)).toEqual(['ahead  labels 12', 'after this launch  search 60 · basket 88 · till'])
})

test('the share of the page rounds, and reads 100% only when every check passes', () => {
  const page = (count: number) => [{ name: 'shelf', count: 40 }, { name: 'labels', count }]
  expect(draw(PLANNING, { page: page(297) })[2]).toMatch(/ 30 of 337 checks · 9%$/)
  const clean: [number, string][] = [...ROUND_1.slice(0, 13), [80, 'round: shelf 1: 40 rows closed, 0 rows and 0 findings left ($25.00), origin/main aaa..bbb']].map(([m, l]) => [m as number, (l as string).replace('39 not built', '0 not built')])
  expect(draw(clean, { page: [{ name: 'shelf', count: 40 }] })[2]).toMatch(/ 40 of 40 checks · 100%$/)
})

test('a page with no counts still says which slice of how many', () => {
  const rows = draw(PLANNING, { page: PAGE.map(s => ({ ...s, count: null })) })
  expect(rows[2]).toBe('slice 1 of 5')
})

test('bar cells add up to the width, and the smallest slice keeps one', () => {
  expect(barCells([40, 12, 60, 88, null], 68).reduce((a, b) => a + b, 0)).toBe(68)
  expect(Math.min(...barCells([1000, 1, null], 20))).toBe(1)
})

test('the slices and the launch are read by shape', () => {
  expect(pageSlices('[{"name":"shelf","count":40},{"name":"till","count":0}]')).toEqual([{ name: 'shelf', count: 40 }, { name: 'till', count: null }])
  expect(pageSlices('[]')).toBe(null)
  expect(pageSlices('x')).toBe(null)
  expect(launchSlices('bash /src/scripts/pageloop.sh shelf labels\n', PAGE)).toEqual(['shelf', 'labels'])
  expect(launchSlices('7\n', PAGE)).toBe(null)
})

// ---------- a hung check, as the card drew it on 2026-12-20 ----------

// The probe's line from that check's log, as `hungLine` keeps it.
const HUNG =
  "expect(locator('#step-code')).toBeVisible stays open: the page is quiet but for a setTimeout of 3600 s and a setInterval and a setTimeout of 72 s and a setTimeout that is set again each time it runs"
// Ten slices; this launch builds the fourth alone, and the six after it read `after this launch`.
const COVER_PAGE = [
  { name: 'hero', count: 60 },
  { name: 'title', count: 70 },
  { name: 'nav', count: 77 },
  { name: 'cover', count: 32 },
  { name: 'moving', count: 33 },
  { name: 'add', count: 164 },
  { name: 'fold', count: 106 },
  { name: 'first-visit', count: 22 },
  { name: 'switch', count: null },
  { name: 'site-check', count: 2 },
]
const coverCheck = (at: number, end: number): [number, string][] => [
  [at, 'check: cover started'],
  [end, 'check: cover exited 1: cover: 0 differences, 25 not built'],
]
// A relaunch: three checks and reviews before its plan, then the plan, the build, and the check that hung.
const COVER_HUNG: [number, string][] = [
  [0, 'check: self started'],
  [1, 'check: self exited 0: self: 0 differences, 0 not built'],
  ...coverCheck(1, 3),
  [3, 'stage: review-1 started'],
  [10, 'stage: review-1 exited 0 ($2.00)'],
  ...coverCheck(10, 12),
  [12, 'stage: review-2 started'],
  [18, 'stage: review-2 exited 0 ($2.00)'],
  ...coverCheck(18, 20),
  [20, 'stage: review-3 started'],
  [26, 'stage: review-3 exited 0 ($2.00)'],
  [26, 'stage: plan-4 started'],
  [33, 'stage: plan-4 exited 0 ($3.00)'],
  [33, `autopilot: ${brief(9200, 'cover-replace')} started`],
  [57, `autopilot: ${brief(9200, 'cover-replace')} exited 0 ($11.00)`],
  [57, 'check: cover started'],
]
const COVER_NOW = T0 + 69 * MIN
const COVER_INPUT: Partial<BuildLoopInput> = {
  now: COVER_NOW,
  // An earlier launch counted the slice's 32 rows first.
  earlier: [progress([[0, 'check: cover started'], [2, 'check: cover exited 1: cover: 0 differences, 32 not built']])],
  page: COVER_PAGE,
  launch: ['cover'],
  checkLog: ['Running 8 tests using 1 worker', '  ✓    1 [chromium] › e2e/page/cover.spec.ts:4:3 › The cover › Replace · phone (3.0s)'].join('\n'),
  findings: { open: 2, fixed: 0 },
  reviews: { 'review-1': { found: 2, fixed: 0 }, 'review-2': { found: 0, fixed: 0 }, 'review-3': { found: 0, fixed: 0 } },
  logs: { 'check-cover-4.log': T0 + 57 * MIN + 30_000 },
  hung: HUNG,
}

const coverLoop = () => loopOf(COVER_HUNG, COVER_INPUT)

test('a hung line reads in plain words: what the check waits on, then what holds the page', () => {
  expect(hungWords(HUNG)).toBe('waiting for #step-code to be visible · 4 timers hold the page')
  expect(hungWords("locator('#drawn').waitFor stays open: the page is quiet but for a setInterval")).toBe('waiting for #drawn to show · a timer holds the page')
  expect(hungWords("expect(locator('#lamp')).not.toHaveText stays open: the page is quiet but for a setInterval and an open WebSocket")).toBe(
    'waiting for #lamp not to have text · a timer and an open WebSocket hold the page',
  )
  expect(hungWords("locator('#absent').click stays open: a new window the page asked for has not opened")).toBe('waiting to click #absent · a new window the page asked for has not opened')
  expect(hungWords('expect.poll(callback).toBe stays open: a request for http://x/stream has not ended')).toBe('waiting for a poll to be · a request for http://x/stream has not ended')
  expect(hungWords("page.waitForURL('/done') stays open: no page is open")).toBe("waiting for URL '/done' · no page is open")
  expect(hungWords('expect(page).toHaveURL stays open: the page is quiet but for an open EventSource')).toBe('waiting for the page to have URL · an open EventSource holds the page')
  // A line in another form reads as the probe wrote it.
  expect(hungWords('waitFor stays open: the lamp never lit')).toBe('waitFor stays open: the lamp never lit')
  expect(hungWords('the lamp is out')).toBe('the lamp is out')
})

test('a hung check draws in the quiet between-sittings style: no band, no warning, hung said once', () => {
  const loop = coverLoop()
  const rows = buildLoopRows(loop, COVER_NOW, 72)
  const text = rows.map(r => textOf(r, 72))
  expect(text[0]).toBe('◐ build loop                                              1h09m · $20.00')
  // Big numerals as between sittings, with no minutes left, since a hung check has no pace.
  expect(text.find(r => r.startsWith('of 8 tests'))).toBe('of 8 tests    failing')
  expect(text).toContain('waiting for #step-code to be visible · 4 timers hold the page  11:30')
  expect(text).toContain('after this launch  moving 33 · add 164 · fold 106')
  expect(text).toContain('                   first-visit 22 · switch · site-check 2')
  expect(text.find(r => r.startsWith('▸ 1  cover replace'))).toBeDefined()
  expect(text).toContain('   ├─● prep 25m   ● plan 7m   ● build 24m   ● check hung 12m   ○ review')
  expect(text.filter(r => /\bhung\b/.test(r))).toEqual(['   ├─● prep 25m   ● plan 7m   ● build 24m   ● check hung 12m   ○ review'])
  // The probe's own words stay in reach, dim, under the stages.
  const raw = rows.slice(rows.findIndex(r => r.left.some(s => s.text.startsWith('expect(locator'))))
  expect(raw.length).toBe(4)
  expect(raw.every(r => r.left.filter(s => s.text.trim() !== '' && !s.text.includes('└─')).every(s => s.tone === 'dim'))).toBe(true)
  // Nothing on the card is loud: no warning mark, no yellow, no red.
  expect(text.join('\n')).not.toContain('⚠')
  expect(text.join('\n')).not.toContain('HUNG')
  expect(rows.flatMap(r => [...r.left, ...(r.right ?? [])]).filter(s => ['warn', 'late', 'stop', 'yours'].includes(s.tone))).toEqual([])
  // Folded, the card keeps its header alone.
  expect(buildLoopRows(loop, COVER_NOW, 72, 'round 1 · check hung').length).toBe(1)
  expect(foldSummary('loop', { buildLoop: loop } as Board)).toBe('27 left · round 1 · check hung')
})

test('a hung check fits a narrow card and keeps its live step and its plain line', () => {
  for (const width of [60, 44]) {
    const text = drawAll(COVER_HUNG, COVER_INPUT, width)
    expect(text.filter(r => r.length > width)).toEqual([])
    expect(text.some(r => r.includes('● check hung 12m'))).toBe(true)
    expect(text.some(r => r.startsWith('waiting for #step-code'))).toBe(true)
    expect(text.join('\n')).not.toContain('⚠')
  }
  // Narrower still, the stages keep the live step on, and the plain line is cut to fit.
  const text = drawAll(COVER_HUNG, COVER_INPUT, 30)
  expect(text).toContain('  ├─● check hung 12m ○ review')
  expect(text.find(r => r.startsWith('waiting'))?.length).toBeLessThanOrEqual(30)
})

test('a list that wraps evenly never draws a line wider than the card', () => {
  const page = [{ name: 'x', count: 5 }, ...['a'.repeat(17), 'b', 'c'.repeat(16), 'd'.repeat(18)].map(name => ({ name, count: null }))]
  // `after this launch` and its gap leave the items 20 cells.
  const text = drawAll([[0, 'check: x started'], [1, 'check: x exited 1: x: 0 differences, 5 not built']], { now: T0 + 2 * MIN, page, launch: ['x'] }, 39)
  const list = text.slice(text.findIndex(r => r.startsWith('after this launch')))
  expect(list.slice(0, 4)).toEqual(['after this launch  aaaaaaaaaaaaaaaaa', '                   b · cccccccccccccccc', '                   dddddddddddddddddd', ''])
})

test('the steps before the plan fold into prep only when two or more are done; a live one stays its own', () => {
  // One check before the plan keeps its name.
  expect(drawAll(PLANNING.slice(0, 5)).some(r => r.includes('└─● check 2m'))).toBe(true)
  // A check that hangs before the plan shows after the prep.
  const early = COVER_HUNG.slice(0, 13)
  const text = drawAll([...early, [26, 'check: cover started']], { ...COVER_INPUT, now: T0 + 30 * MIN })
  expect(text).toContain('   ├─● prep 25m  ● check hung 4m  ○ plan  ○ build  ○ check  ○ review')
})

test('a hung check turns its clock red past the last check\'s time, and nothing else', () => {
  const clock = (at: number) => {
    const rows = buildLoopRows(loopOf(CHECKING, { now: at, hung: HUNG }), at, 72)
    return rows.flatMap(r => r.left).find(s => /^ \d+m$/.test(s.text) && (s.tone === 'live' || s.tone === 'late'))
  }
  // The last check took 2 minutes.
  expect(clock(T0 + 171 * MIN)).toEqual({ text: ' 1m', tone: 'live' })
  expect(clock(T0 + 200 * MIN)).toEqual({ text: ' 30m', tone: 'late' })
})
