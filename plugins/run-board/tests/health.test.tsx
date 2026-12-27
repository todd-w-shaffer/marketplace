import { expect, test } from 'claude-code/testing'
import { healthLines, healthOf } from '../hooks/board'
import { NOW, MIN, iso, HOME, LOGS, SOURCES, runningStatus, pollPane, idleStatus, hintRig, ok } from './board-fixtures'
import type { Argv, RunAnswer } from './board-fixtures'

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
/** The files of an idle board over a checkout that holds the script, with `more` beside them. */
const healthFiles = (more: Record<string, string> = {}): Record<string, string> => ({
  [`${LOGS}/status.json`]: idleStatus(),
  [`${SOURCES.main}/scripts/run-health.mjs`]: '',
  ...more,
})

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
