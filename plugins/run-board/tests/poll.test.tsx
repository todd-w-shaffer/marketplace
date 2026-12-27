import { expect, mock, test } from 'claude-code/testing'
import {
  NOW,
  PRINT_BASE,
  endOf,
  recordJson,
  printedFor,
  spanAt,
  BRIEFS,
  has,
  coloursOf,
  HOUR,
  PLAN_COSTS_STDOUT,
  PLAN_LEDGER,
  S684_RUN,
  SPLIT_BRIEFS,
  SITTINGS_JSON,
  MIN,
  iso,
  stampedAt,
  S684_STOP,
  GREEN,
  rowsOf,
  HOME,
  LOGS,
  DEFAULT_SOURCES,
  DEFAULT_STATUS,
  briefText,
  DASHBOARD_PLAN,
  EPIC_SITTINGS,
  epicCells,
  costBox,
  BLUE,
  SURFACE2,
  TEXT,
  SOURCES,
  readOf,
  statOf,
  pollPane,
  LEDGER_PATH,
  LEDGER_TEXT,
  deckFiles,
  rowMarks,
  realWait,
} from './board-fixtures'
import type { Argv, RunAnswer } from './board-fixtures'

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
/** Whether argv runs the main checkout's plan-costs.mjs. */
const isPlanCosts = (argv: readonly string[]): boolean => argv[0] === 'node' && (argv[1] ?? '').endsWith('/scripts/plan-costs.mjs')
// The sha a stub answers for `origin/main`.
const MAIN_SHA = 'c0ffee'.padEnd(40, '0')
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
      ? { value: Object.entries(POLL_MTIMES).map(([name, mtimeMs]) => ({ name, kind: 'file' as const, size: 1, mtimeMs, isLink: false })) }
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

// ---------- unqueued briefs and plan costs through the owner ----------

// S780 is a brief nothing queues, at blob d0d758; S682 shipped, its record by name; the ledger is PLAN_LEDGER.
const DECK_BLOB = 'd0d758'
const DECK_LS = `100644 blob ${DECK_BLOB}\tdocs/briefs/kickoff-sitting-s780-deck-brief.md\n`
const DECK_PRINTED = JSON.stringify({ ...PRINT_BASE, end: null, mode: 'autopilot', epic: null, after: ['S758'], split_from: [], cycles: 3 })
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
  const settle = () => realWait(30)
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
