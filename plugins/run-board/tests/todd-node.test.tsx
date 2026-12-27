import { expect, test } from 'claude-code/testing'
import { buildBoard, parseStatus, statusLine, tileFace, foldSummary } from '../hooks/board'
import {
  NOW,
  endOf,
  ending,
  drawn,
  BRIEFS,
  mountBoard,
  has,
  coloursOf,
  endedOf,
  MIN,
  barsOf,
  LOGS,
  DEFAULT_STATUS,
  BLUE,
  YELLOW,
  SURFACE2,
  RED,
  TEXT,
  pollPane,
  rowMarks,
} from './board-fixtures'
import type { Ui } from './board-fixtures'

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
