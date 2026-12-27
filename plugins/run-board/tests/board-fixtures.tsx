// What the board tests share: the clock, records, statuses and briefs they draw, and the rigs that mount and poll the pane.
import { expect, mock } from 'claude-code/testing'
import { buildBoard, recordRead, parseStatus } from '../hooks/board'
import { briefFacts, briefsRead, cycleBlobMap, lsTreeBlobs } from '../hooks/brief-store'
import { afterSittings } from '../hooks/queue-model'
import { recentOf } from '../hooks/recent'
import { ran, stamped as stampedLine } from './log-lines'
import type { Board, Deck, Ended } from '../types'
import type { Ending, RecordRead } from '../hooks/board'
import type { BriefFacts } from '../hooks/brief-store'

export const NOW = Date.parse('2026-10-31T16:49:25Z')

// A record as scripts/run-status.mjs writes it: pasted from
// ~/Library/Logs/shootsfilm-autopilot/kickoff-sitting-s727-gallery-edit-batch.run.json.
export const RECORD_BASE = {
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
export const PRINT_BASE = { ...RECORD_BASE, brief: 'docs/archive/s727-gallery-edit-batch/kickoff-sitting-s727-gallery-edit-batch.md' }

// A running chain at the xhigh review.
export const XHIGH_PHASES = [
  { label: 'cycle 1', short: 'c1', state: 'done' },
  { label: 'cycle 2', short: 'c2', state: 'done' },
  { label: 'simplify', short: 'simpl', state: 'done' },
  { label: 'review xhigh', short: 'xhigh', state: 'live' },
  { label: 'shipping', short: 'ship', state: 'todo' },
  { label: 'archiving', short: 'arch', state: 'todo' },
]
/** A running run's record, from the base: at the xhigh review for nine minutes, $3 in. */
export const runningRecord = (more: object = {}) => ({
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
export function phasesAt(cycles: number, live: number) {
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
export function runRead(more: object = {}): RecordRead {
  const read = recordRead(JSON.stringify(runningRecord(more)))
  if (read.kind !== 'record') throw new Error('the fixture is no record')
  return read
}


/** A record's end: shipped with production live when `kind` is null, else a stop of that kind. */
export const endOf = (text: string, kind: string | null = null, more: object = {}) => ({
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
export function ending(base: string, mtimeMs: number, end: object | null, more: object = {}, text = ''): Ending {
  const read = recordRead(recordJson(end, more))
  if (read.kind !== 'record') throw new Error('the fixture is no record')
  return { base, text, mtimeMs, record: read.record }
}

/** A record file's text: the base with `end` and `more`, and no spans or timings unless `more` names them. */
export const recordJson = (end: object | null, more: object = {}): string =>
  JSON.stringify({ ...RECORD_BASE, phase_ms: [], phase_split: null, launch_spans: [], named_cycles: 0, launches: 0, ...more, end })

// What `--print` prints for each fixture brief's text, by the text: the facts
// the fixture states for it. A text with none prints as a brief with no mode yet.
export type PrintedFacts = { mode: string | null; epic: string | null; after: string[]; split_from: string[]; cycles: number }
export const FACTS = new Map<string, PrintedFacts>()
export const NO_FACTS: PrintedFacts = { mode: 'none', epic: null, after: [], split_from: [], cycles: 0 }

/** Registers `text` as a brief whose printed record states `facts`, and answers the text. */
export function briefWith(text: string, facts: Partial<PrintedFacts>): string {
  FACTS.set(text, { ...NO_FACTS, ...facts })
  return text
}

/** What `--print` prints for a brief made of `texts`, piped in: the first text's facts, from the base. */
export const printedFor = (texts: readonly string[]): string => JSON.stringify({ ...PRINT_BASE, end: null, ...(FACTS.get(texts[0] ?? '') ?? NO_FACTS) })

/** The facts the board reads from that print. */
export function factsFor(texts: readonly string[]): BriefFacts {
  const read = recordRead(printedFor(texts))
  const facts = read.kind === 'record' ? briefFacts(read.record) : null
  if (facts === null) throw new Error('the fixture prints no facts')
  return facts
}

/** A stamp `minutes` from NOW, as a record writes it. */
export const stampAt = (minutes: number): string => new Date(NOW + minutes * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z')

/** A launch span as a record states it, its times in minutes from NOW; a null end leaves it open. */
export const spanAt = (slot: number | null, from: number, to: number | null, live = true) => ({
  slot,
  start: stampAt(from),
  end: to === null ? null : stampAt(to),
  live,
})

// The run's described call, started 95 seconds ago.
export const RUN_CALL = stampedLine(ran('1', 'npm test', 'Run the tests'), NOW - 95_000)

// A `tail -c <bytes> <path>` that answers from the poll's files, as the real one would.
export const tailOf = (files: Record<string, string>) => (argv: Argv) => {
  if (argv[0] !== 'tail') return undefined
  const text = files[argv.at(-1) ?? '']
  return text === undefined ? { exitCode: 1, stdout: '' } : { exitCode: 0, stdout: text.slice(-Number(argv[2])) }
}

export const LS_TREE = [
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
export const drawn = (rows: Board['tree']) => rows.map(r => `${r.rails}${r.joint}${r.sitting} ${r.note}`.trimEnd())

export const deckOf = (sitting: string, mode: Deck['mode'], after = ''): Deck => ({ sitting, slug: sitting.toLowerCase(), lane: 'fix', after, mode })
export const BRIEFS = 'docs/briefs/kickoff-sitting-'

// The shapes the pane's board and folds atoms are stored under; each moves with its type.
export const BOARD_SHAPE = 'board-31'
export const FOLDS_SHAPE = 'folds-2'

export type Ui = {
  find: (q: { type: string; text?: RegExp }) => Promise<unknown>
  findAll: (q: { type: string }) => Promise<{ text?: string; props?: { color?: string; backgroundColor?: string } }[]>
  unmount: () => Promise<unknown>
}

/** Mounts the pane over `b`, `bodyColumns` wide, with `folds` as the folds set by hand, and records each write. */
export async function mountBoard($: any, on: any, b: unknown, folds: Record<string, boolean> = {}, bodyColumns = 100) {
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
export const has = async (ui: Ui, text: string): Promise<boolean> => (await ui.findAll({ type: 'Text' })).some(t => (t.text ?? '').includes(text))

/** The index of the first drawn Text that holds `text`, in document order, or -1. */
export const firstAt = async (ui: Ui, text: string): Promise<number> => (await ui.findAll({ type: 'Text' })).findIndex(t => (t.text ?? '').includes(text))

// S684's stop as the Paper "Now" pane drew it: S684 stopped at step 0's savor
// and holds the nav chain; S692 runs with two queued under it; S650 waits on
// nothing; S695 to S697 are briefs nothing queues.
export const S684_BRIEFS: Record<string, string[]> = {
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
export const S684_AFTERS = Object.fromEntries(Object.entries(S684_BRIEFS).map(([k, v]) => [`${BRIEFS}${k}.md`, v]))
export const S684_STATUS = {
  dispatcher: 1,
  running: [{ entry: 300, brief: `${BRIEFS}s692-design-tokens.md`, lane: '1', pid: 11, started: '2026-10-31T16:34:00Z', cost: 10.63 }],
  queued: [
    { entry: 301, brief: `${BRIEFS}s693-token-export.md`, lane: '', reason: 'S692' },
    { entry: 302, brief: `${BRIEFS}s694-system-catalogue.md`, lane: '', reason: 'S693' },
    { entry: 303, brief: `${BRIEFS}s650-stray-check.md`, lane: '', reason: 'a free slot' },
  ],
  finished: [{ entry: 299, brief: `${BRIEFS}s684-home-gallery-sections.md`, lane: '', status: 1, outcome: 'autopilot: stopped', kind: null }],
}
export const S684_PROGRESS = [
  'skill: sittings:savor launch /w/docs/briefs/kickoff-sitting-s684-home-gallery-sections.md',
  'skill: commit-skill:commit Stop 6 handoff for S684 (autopilot session 0)',
  "commit: docs(handoff): hand off S684 at step 0's failed premise",
  'pushes:',
  'kind: decision',
  'finished: stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min, peak 150k context)',
].join('\n')
export const S684_HANDOFF = [
  '# S684 handoff: stop 6',
  '',
  '**Stop:** 6. The step 0 savor at launch classified one finding as `premise fails`.',
  '',
  "**Question for Todd:** How should the home page's viewer behave when more than one gallery shows all photos?",
].join('\n')
export const S684_DECK: Deck[] = [
  ...Object.keys(S684_BRIEFS)
    .filter(k => /s6(8[4-9]|9[01]|98)-/.test(k))
    .map(k => deckOf(`S${k.slice(1, 4)}`, 'ready', S684_BRIEFS[k]?.join(', ') ?? '')),
  deckOf('S695', 'ready', 'S693'),
  deckOf('S696', 'ready', 'S694, S695'),
  deckOf('S697', 'ready', 'S694, S695'),
]
/** S684's board; `launches` is the launch count its record states. */
export const s684Board = (extra: Parameters<typeof buildBoard>[3] = {}, launches = 0) =>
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

/** The colours of every drawn Text whose own text is exactly `text`. */
export const coloursOf = async (ui: Ui, text: string): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' })).filter(t => t.text === text).map(t => t.props?.color ?? '')

// The Proposed pane's ten recent runs, newest first: minutes and cost.
export const PROPOSED_RECENT: [string, number, number][] = [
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
export const HOUR = 3600000
export const endedOf = (rows: [string, number | null, number | null][]): Ended[] =>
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


// A progress file as S699's launcher writes it: an `at:` line above each write.
export const T0 = Date.parse('2026-10-31T10:00:00Z')

// RECENT with one run per figure, each spending that many minutes in cycle 1.
export const recentWithCycles = (minutes: number[]): Ended[] =>
  endedOf(minutes.map((_, i): [string, number, number] => [`S60${i}`, 60, 10])).map((d, i) => ({
    ...d,
    phaseMs: { 'cycle 1': (minutes[i] ?? 0) * 60000 },
  }))
// S692 started 16:34, and its record opened cycle 1 at 16:40.
export const phaseClockBoard = (recent: Ended[]) =>
  buildBoard(S684_STATUS, new Set([1, 11]), NOW, {
    cycles: { [`${BRIEFS}s692-design-tokens.md`]: 3 },
    recent,
    records: { [`${BRIEFS}s692-design-tokens.md`]: runRead({ phases: phasesAt(3, 0), phase_since: '2026-10-31T16:40:00Z', note: null }) },
  })

// The plan and build costs plan-costs.mjs prints, the board's stub answer:
// `node scripts/plan-costs.mjs ledger.jsonl` printed PLAN_COSTS_STDOUT in a scratch
// repository over S682's plan commits at $4 and $2, S683's at $40, and S958's
// build commit at $8 and build ship overhead at $4.
export const PLAN_COSTS_STDOUT = '{"plan":{"S682":6,"S683":40},"build":{"S958":12}}\n'
// Ledger lines, which the spend sparkline reads.
export const PLAN_LEDGER = [
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T08:00:00Z', phase: 'plan', sitting: 682, cost: { usd: 4 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T08:10:00Z', phase: 'plan', sitting: 682, cost: { usd: 2 } }),
  JSON.stringify({ kind: 'session', ts: '2026-10-31T08:20:00Z', phase: 'plan', sitting: 682, cost: { usd: 1 } }),
  JSON.stringify({ kind: 'ship', ts: '2026-10-31T08:30:00Z', phase: 'plan', sitting: 682, overhead: { usd: 3 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T09:00:00Z', sitting: 682, cost: { usd: 9 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T09:10:00Z', phase: 'plan', sitting: '682', cost: { usd: 5 } }),
  JSON.stringify({ kind: 'commit', ts: '2026-10-31T09:20:00Z', phase: 'plan', sitting: 683, cost: { usd: 40 } }),
].join('\n')

// S684's plan commits, $11.36, and a plan ship and a plan session that name it.
export const S684_RUN = 'kickoff-sitting-s684-home-gallery-sections'

export const SPLIT_BRIEFS = [
  { path: `${BRIEFS}s686-dashboard-rail.md`, text: briefWith('# S686\n\nAfter: S685\n\n## a', { after: ['S685'] }) },
  { path: `${BRIEFS}s690-nav-overlays.md`, text: briefWith('# S690\n\nSplit from: S686\nAfter: S698\n\n## a\nSplit from: S1', { after: ['S698'], split_from: ['S686'] }) },
]
export const SITTINGS_JSON = JSON.stringify({ floor: 60, claims: { s700: { slug: 'x', record: { split_from: ['s686', 's690'] } }, s650: { slug: 'y', record: { cards: [] } } } })

// The timeline at NOW: slot 1 ran S677 from 9h back to 7h back and runs S692
// since 30m back; slot 2 sat idle 3h, then ran S683, then S684, which stopped
// for a decision 19m back. S693 waits on S692, S695 on nothing, and S700 on a
// red deploy; S684 holds S685 and S686.
export const MIN = 60000
export const iso = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
export const stampedAt = (rows: readonly [number, string][]): string => rows.flatMap(([ms, line]) => [`at: ${iso(ms)}`, line]).join('\n')
// `kind:` and `finished:` share one stamp.
export const S684_STOP = [
  stampedAt([
    [NOW - 40 * MIN, 'slot: 2'],
    [NOW - 40 * MIN, 'skill: sittings:savor launch /w/docs/briefs/kickoff-sitting-s684-home-gallery-sections.md'],
    [NOW - 19 * MIN, 'kind: decision'],
  ]),
  'finished: stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min)',
].join('\n')
export const barsOf = (b: ReturnType<typeof buildBoard>, slot: number): string[] =>
  (b.timeline.slots.find(l => l.slot === slot)?.bars ?? []).map(
    x => `${x.sitting} ${x.tone} ${(x.startMs - NOW) / MIN}..${(x.endMs - NOW) / MIN}${x.liveEndMs === x.endMs ? '' : ` live to ${(x.liveEndMs - NOW) / MIN}`}`,
  )
export const GREEN = '#a6da95'
/** The drawn rows of the timeline: the axis, then each slot, `you` and `held`, by their first word, past the label's own span. */
export const rowsOf = async (ui: Ui): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' }))
    .map(t => t.text ?? '')
    .filter(t => t.length > 7 && (/^(slot \d+|you|held) /.test(t) || /^ {7}[ \d]*\d+[ap]( |$)/.test(t)))

// One poll over a home whose files and commands the test answers by path and argv.
export const HOME = '/h'
export const LOGS = `${HOME}/Library/Logs/shootsfilm-autopilot`
// status.json's `sources` on the machine the defaults name; DEFAULT_STATUS heads every poll fixture's status.json.
export const DEFAULT_SOURCES = { main: `${HOME}/Desktop/apps/shootsfilm`, log_dir: LOGS, archloop_log_dir: `${HOME}/Library/Logs/shootsfilm-archloop` }
export const DEFAULT_STATUS = { version: 1, sources: DEFAULT_SOURCES }
export const statusOf = (s: object) => {
  const raw = parseStatus(JSON.stringify({ dispatcher: null, running: [], queued: [], finished: [], ...s }))
  if (raw === null) throw new Error('status did not parse')
  return raw
}

// A brief's header and its cycle headings, as the planner writes them, registered with what --print prints for it.
export const briefText = (sitting: string, epic: string, after: string, cycles: number): string =>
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
export const EPIC_BRIEFS: [string, string, string, string, number][] = [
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
export const DASHBOARD_PLAN = ['# Dashboard', '', '### E10: later', '', '### E1: nav', '', '### E2: design system', '', '### E4: x'].join('\n')
export const EPIC_SITTINGS = JSON.stringify({ floor: 60, claims: { s692: { slug: 'design-tokens', record: { epic: ' dashboard/E2 ' } }, s650: { slug: 'stray-check' } } })
export const EPIC_LS = [
  ...EPIC_BRIEFS.map(([sha, file]) => `100644 blob ${sha}\t${BRIEFS}${file}.md`),
  '100644 blob e515\tdocs/briefs/sittings.json',
  '100644 blob e901\tdocs/plans/dashboard.md',
].join('\n')
export const EPIC_BLOBS: Record<string, string> = {
  ...Object.fromEntries(EPIC_BRIEFS.map(([sha, file, epic, after, cycles]) => [sha, briefText(`S${file.slice(1, 4)}`, epic, after, cycles)])),
  e515: EPIC_SITTINGS,
  e901: DASHBOARD_PLAN,
}

/** What the poll reads from an `ls-tree` and its blobs, for `buildBoard`: each brief's facts as --print prints them. */
export const fromTree = (ls: string, blobs: Readonly<Record<string, string>>, raw: Parameters<typeof buildBoard>[0]) => {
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
export const COST_FILES = (
  [
    ['s601-one', 1, '$7.70'],
    ['s602-two', 2, '$30.00'],
    ['s603-two', 2, '$10.00'],
    ['s604-fix', 0, '$1.00'],
  ] as const
).map(([name, named, usd], i) =>
  ending(`kickoff-sitting-${name}`, NOW - (i + 1) * HOUR, endOf(`shipped; production is live (run 1). (${usd}, 30 min)`), { named_cycles: named }),
)

export const EPIC_STATUS = {
  dispatcher: 1,
  running: [{ entry: 10, brief: `${BRIEFS}s693-token-export.md`, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 2 }],
  queued: [
    { entry: 11, brief: `${BRIEFS}s694-system-catalogue.md`, lane: '', reason: 'S693', cause: null },
    { entry: 12, brief: `${BRIEFS}s686-dashboard-rail.md`, lane: '', reason: 'a free slot', cause: null },
    { entry: 13, brief: `${BRIEFS}s650-stray-check.md`, lane: '', reason: 'a free slot', cause: null },
  ],
  finished: [],
}

export const epicBoard = (opts: { sittings?: string; recent?: Ended[]; drop?: string } = {}) => {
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

export type Drawn = { text?: string; props?: { color?: string; dimColor?: boolean; hotkey?: string; plain?: boolean } }

/** Each cell run on the epics row whose Text starts with `label`, as its glyphs and colour. */
export const epicCells = async (ui: Ui, label: string): Promise<string[]> => {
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
export const costBox = async (ui: Ui, name: string): Promise<{ text: string; squares: string[] }> => {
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

export const BLUE = '#8aadf4'
export const PEACH = '#f5a97f'
export const YELLOW = '#eed49f'
export const SURFACE2 = '#5b6078'
export const RED = '#ed8796'
export const TEXT = '#cad3f5'

// Every path the board reads from status.json's `sources`, each off its default.
export const SOURCES = { main: '/src/main', log_dir: '/src/logs', archloop_log_dir: '/src/loop' }
export const S758 = 'kickoff-sitting-s758-run-board-reads-record'
export const S758_BRIEF = `docs/briefs/${S758}.md`
// S758's record, found by name in `sources.log_dir`; status.json's `run_record` names another path, which the board does not read.
export const S758_RECORD = `${SOURCES.log_dir}/${S758}.run.json`
/** A status.json with one running run, S758, whose record sits at S758_RECORD. */
export const runningStatus = (more: object = {}, run: object = {}) =>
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

// The test runner has it; the types Claude Code checks a mod against leave it out.
declare function setTimeout(run: () => void, ms: number): unknown

/** Waits `ms` of real time, which the test clock does not move. */
export const realWait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))

export type Argv = readonly string[]
export type RunAnswer = { exitCode: number; stdout: string } | undefined

declare global {
  // Claude Code has it; the types it checks a mod against leave it out.
  interface Uint8Array {
    toBase64(): string
  }
}

/** What `$.fs.read` answers over `files`: the text, or the asked range as base64. */
export function readOf(files: Record<string, string>, e: { path: string; as?: string; offset?: number; length?: number }) {
  const text = files[e.path]
  if (text === undefined) return { deny: 'no such file' }
  if (e.as !== 'bytes') return { value: text }
  const from = e.offset ?? 0
  return { value: { base64: new TextEncoder().encode(text).slice(from, from + (e.length ?? text.length)).toBase64() } }
}

/** What `$.fs.stat` answers over `files`. */
export const statOf = (files: Record<string, string>, path: string) =>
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
export async function pollPane(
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

/** The braille of the phase in flight: peach, and not its label. */
export const liveGlyphs = async (ui: Ui): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' })).filter(t => t.props?.color === PEACH && /^[⠀-⣿]+$/.test(t.text ?? '')).map(t => t.text ?? '')

/** Each card header's right-hand figures, `1h49m · $26.40`, in drawing order. */
export const headerFigures = async (ui: Ui): Promise<string[]> =>
  (await ui.findAll({ type: 'Text' })).map(t => t.text ?? '').filter(t => /^(?:[\w ]+ · )+\$[\d,.]+$/.test(t))
export const LEDGER_PATH = `${HOME}/.claude/token-ledger.jsonl`
export const LEDGER_TEXT = `${PLAN_LEDGER}\n`
export const S682_RUN = 'kickoff-sitting-s682-dom-wait-quiet'
export const deckFiles = (): Record<string, string> => ({
  [`${LOGS}/status.json`]: JSON.stringify({ version: 1, sources: SOURCES, dispatcher: 1, running: [], queued: [], finished: [] }),
  [`${LOGS}/${S682_RUN}.progress`]: stampedAt([[NOW - 2 * HOUR, 'slot: 1'], [NOW - HOUR, 'finished: shipped; production is live (run 1). ($22.40, 60 min)']]),
  [`${SOURCES.log_dir}/${S682_RUN}.run.json`]: recordJson(endOf('shipped; production is live (run 1). ($22.40, 60 min)')),
  [`${SOURCES.main}/scripts/run-status.mjs`]: '',
  [LEDGER_PATH]: LEDGER_TEXT,
})

export type Span = { text?: string; props?: { color?: string } }

/**
 * Each queue row drawn for `sitting` as its joint, glyph and id spans. A
 * row's glyph span sits just before its id span and its joint span just before
 * that, so a bar or a card that also names the sitting is not read.
 */
export async function rowSpans(ui: Ui, sitting: string): Promise<{ joint: Span; glyph: Span; id: Span }[]> {
  const ts: Span[] = await ui.findAll({ type: 'Text' })
  const out: { joint: Span; glyph: Span; id: Span }[] = []
  for (let i = 2; i < ts.length; i++) {
    const [joint, glyph, id] = [ts[i - 2] ?? {}, ts[i - 1] ?? {}, ts[i] ?? {}]
    if (id.text === sitting && /^[●○‖◇] $/.test(glyph.text ?? '')) out.push({ joint, glyph, id })
  }
  return out
}

/** Each queue row's glyph for `sitting`, and the colours of its glyph and id spans. */
export const rowMarks = async (ui: Ui, sitting: string): Promise<{ glyph: string; glyphColor: string; idColor: string }[]> =>
  (await rowSpans(ui, sitting)).map(r => ({ glyph: (r.glyph.text ?? '').trim(), glyphColor: r.glyph.props?.color ?? '', idColor: r.id.props?.color ?? '' }))
export const idleStatus = (): string => runningStatus({ running: [] })

/** Records each toast, and answers the hint line as the board last drew it. Call it before the first poll. */
export const hintRig = ($: any, on: any): { toasts: string[]; hint: () => Promise<string> } => {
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

export const ok = (stdout: string): RunAnswer => ({ exitCode: 0, stdout })

export const OVERLAY0 = '#6e738d'
