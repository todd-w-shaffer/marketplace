import { expect, test } from 'claude-code/testing'

import { buildLoopDir, buildLoopOf, buildLoopRows, hungLine, newestParked, openFindings, parkedQuestions, placeName, QUIET_MS, wrapWords } from '../hooks/build-loop'
import type { BuildLoopInput, LoopRow } from '../hooks/build-loop'

const T0 = Date.parse('2026-03-02T08:00:00Z')
const MIN = 60_000
const ORDER = ['shelf', 'labels', 'search', 'basket', 'till']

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
  order: ORDER,
  findings: 1,
  questions: [],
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
const draw = (lines: readonly (readonly [number, string])[], extra: Partial<BuildLoopInput> = {}, width = 72): string[] => {
  const i = input(lines, extra)
  const loop = buildLoopOf(i)
  return loop === null ? [] : buildLoopRows(loop, i.now, width).map(r => textOf(r, width))
}
const PLANNING = [...ROUND_1, ...ROUND_2, ...PLAN_3]

test("the loop's folder is the sibling of the architecture loop's", () => {
  expect(buildLoopDir('/logs/shootsfilm-archloop')).toBe('/logs/shootsfilm-pageloop')
  expect(buildLoopDir('/logs/shootsfilm-archloop/')).toBe('/logs/shootsfilm-pageloop')
})

test('a planning round reads its slice, total, rounds, time and cost', () => {
  const loop = loopOf(PLANNING)
  expect([loop.slice, loop.state, loop.total, loop.left]).toEqual(['shelf', 'running', 40, 10])
  expect(loop.rounds).toEqual([
    { n: 1, name: 'oak planks', closed: 1, left: 39, ms: 80 * MIN, cost: 25 },
    { n: 2, name: 'brass hooks', closed: 29, left: 10, ms: 114 * MIN, cost: 36 },
  ])
  expect(loop.live).toEqual({ n: 3, name: 'planning', sitting: null, startedMs: T0 + 194 * MIN, cost: 1.25 })
  expect(loop.cost).toBe(62.25)
  expect(loop.next).toEqual(['labels', 'search', 'basket', 'till'])
})

test('the stages of a later round open on the plan, and each to come carries the median of earlier rounds', () => {
  expect(loopOf(PLANNING).stages.map(s => [s.kind, s.state, s.ms, s.guessMs])).toEqual([
    ['plan', 'live', null, 7.5 * MIN],
    ['build', 'todo', null, 70 * MIN],
    ['check', 'todo', null, 3 * MIN],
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
  expect(draw(relaunch, { earlier: [progress([...ROUND_1, ...ROUND_2])], now: T0 + 5 * MIN }).some(r => r.includes('earlier launches'))).toBe(true)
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
  expect(loop.next).toEqual(['search', 'basket', 'till'])
})

test('quiet shows once the live stage has logged nothing for a few minutes, and is never called hung', () => {
  const at = T0 + 210 * MIN
  expect(loopOf(PLANNING, { now: at, logs: { 'plan-3.log': at - QUIET_MS + 1 } }).quietSinceMs).toBe(null)
  expect(loopOf(PLANNING, { now: at, logs: { 'plan-3.log': at - 6 * MIN, 'plan-2.log': at } }).quietSinceMs).toBe(at - 6 * MIN)
  const rows = draw(PLANNING, { now: at, logs: { 'plan-3.log': at - 6 * MIN } })
  expect(rows.some(r => r.includes('● plan quiet 6m'))).toBe(true)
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
  const rows = draw(checking, { now: T0 + 180 * MIN, hung: 'waitFor stays open: the lamp never lit' })
  expect(rows[0]).toContain('⚠ build loop shelf')
  expect(rows.some(r => r.includes('⚠ check hung'))).toBe(true)
  expect(rows.at(-1)).toBe('   └─ waitFor stays open: the lamp never lit')
  // Planning has no check log in flight.
  expect(loopOf(PLANNING, { hung: 'x stays open' }).hung).toBe(null)
})

test('a stop, an end and a loop that is gone each say which happened, and why', () => {
  const stopped = draw([...PLANNING, [199, 'finished: stopped: shelf: round 3 got nowhere. ($62.25, 199 min)']], { isLive: false, now: T0 + 213 * MIN })
  expect(stopped[0]).toBe('✗ build loop shelf                      stopped 14m ago · 3h19m · $62.25')
  expect(stopped.at(-1)).toBe('   └─ shelf: round 3 got nowhere.')
  const ended = draw([...ROUND_1, ...ROUND_2, [195, 'finished: ended: shelf is built, and each check is clean. ($61.00, 195 min)']], { isLive: false, now: T0 + 217 * MIN })
  expect(ended[0]).toContain('● build loop shelf next labels')
  expect(ended[0]).toContain('finished 22m ago')
  expect(ended.at(-1)).toBe('   └─ shelf is built, and each check is clean.')
  const gone = draw(PLANNING, { isLive: false, now: T0 + 217 * MIN })
  expect(gone[0]).toContain('✗ build loop shelf')
  expect(gone[0]).toContain('gone')
  expect(gone.slice(-2)).toEqual(['   └─ loop gone, no finished line', '      last logged 19m ago: turn ended: success, 4 turns, $1.25 so far'])
})

test('the card draws each round as a step that starts where the last one stopped', () => {
  expect(draw(PLANNING)).toEqual([
    '◐ build loop shelf then labels · search +2           6m · 3h20m · $62.25',
    '',
    '30 of 40 checks                    1 finding open · nothing waits on you',
    '',
    '   round                                       closed  left   time  cost',
    '  1 ⣿ oak planks                                    1    39  1h20m   $25',
    expect.stringContaining('brass hooks'),
    '▸ 3                        planning ⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀      ·    10     6m    $1',
    '   └─● plan   ○ build ~1h10m   ○ check ~3m   ○ review ~15m',
  ])
})

test('every row of a wide card keeps inside the card', () => {
  for (const width of [72, 96, 60]) for (const r of draw(PLANNING, {}, width)) expect(r.length <= width).toBe(true)
})

test('a name sits after its step, else before it, else inside it, else cut', () => {
  expect(placeName('abc', 0, 4, 10)).toEqual({ side: 'after', name: 'abc' })
  expect(placeName('abc', 6, 8, 10)).toEqual({ side: 'before', name: 'abc' })
  expect(placeName('abc', 1, 9, 10)).toEqual({ side: 'inside', name: 'abc' })
  expect(placeName('abcdefghi', 4, 6, 11)).toEqual({ side: 'after', name: 'abc…' })
})

test('past five rounds the oldest fold into one row with their sums', () => {
  const lines: [number, string][] = [[0, 'check: shelf started'], [1, 'check: shelf exited 1: shelf: 0 differences, 40 not built']]
  for (let n = 1; n <= 7; n++) {
    lines.push([n * 10 - 9, `autopilot: ${brief(9200 + n, `part-${n}`)} started`])
    lines.push([n * 10, `round: shelf ${n}: 5 rows closed, ${40 - 5 * n} rows and 0 findings left ($10.00), origin/main a..b`])
  }
  lines.push([70, 'stage: plan-8 started'])
  const rows = draw(lines, { now: T0 + 75 * MIN })
  expect(rows.find(r => r.includes('rounds 1–4'))).toMatch(/20 +20 +40m +\$40$/)
  expect(rows.filter(r => /part \d/.test(r)).map(r => /part \d/.exec(r)?.[0])).toEqual(['part 5', 'part 6', 'part 7'])
})

test('a narrow card turns the steps into one bar and keeps every figure', () => {
  const rows = draw(PLANNING, {}, 44)
  expect(rows.every(r => r.length <= 44)).toBe(true)
  expect(rows[0]).toBe('◐ build loop shelf       6m · 3h20m · $62.25')
  expect(rows[3]).toBe(`${'⣿'.repeat(33)}${'⣀'.repeat(11)}`)
  expect(rows.find(r => r.includes('oak planks'))).toMatch(/1 +39 +1h20m +\$25$/)
  expect(rows.at(-1)).toContain('○ build ~1h10m')
})

test('a question shows whole, in the colour of what is yours', () => {
  const q = 'When the basket is empty and the till is open, does the shelf show its lamp or wait for the first coin?'
  const loop = loopOf(PLANNING, { questions: [q] })
  const rows = buildLoopRows(loop, T0 + 200 * MIN, 72)
  const red = rows.filter(r => r.left[0]?.tone === 'yours')
  expect(red.map(r => textOf(r, 72).slice(2)).join(' ')).toBe(q)
  expect(textOf(rows[2] as LoopRow, 72)).toContain('1 waits on you')
})

test('a part that could not be read drops its words and nothing else', () => {
  const rows = draw(PLANNING, { findings: null, questions: null, order: null })
  expect(rows[0]).not.toContain('then')
  expect(rows[2]).toBe('30 of 40 checks')
  expect(draw(PLANNING, { findings: null })[2]).toContain('nothing waits on you')
})

test('findings and parked questions are read by shape, and the newest parked file by number', () => {
  expect(openFindings('[{"state":"open"},{"state":"fixed"},{"state":"open"}]')).toBe(2)
  expect(openFindings('{')).toBe(null)
  expect(parkedQuestions('[{"item":"a","question":"Which lamp?"},{"item":"b"}]')).toEqual(['Which lamp?'])
  expect(parkedQuestions('nope')).toBe(null)
  expect(newestParked(['parked-9.json', 'parked-10.json', 'plan-11.json'])).toBe('parked-10.json')
  expect(newestParked([])).toBe(null)
})

test('a long word and a long reason wrap inside the card', () => {
  expect(wrapWords('one two three', 7)).toEqual(['one two', 'three'])
  expect(wrapWords('abcdefgh ij', 4)).toEqual(['abcd', 'efgh', 'ij'])
})
