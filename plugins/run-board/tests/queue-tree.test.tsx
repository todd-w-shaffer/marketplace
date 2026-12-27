import { expect, test } from 'claude-code/testing'
import { buildBoard, FOLD_KEY, parseStatus, foldSummary } from '../hooks/board'
import { briefFiles, lsTreeBlobs, onDeckOf, sittingsClaims, splitCounts, UNREAD_HEADER } from '../hooks/brief-store'
import { afterSittings, holdsEntry } from '../hooks/queue-model'
import type { Board, Deck, Run, Waiting } from '../types'
import type { RawStatus } from '../hooks/board'
import type { BriefHeader } from '../hooks/brief-store'
import {
  NOW,
  factsFor,
  LS_TREE,
  drawn,
  deckOf,
  BRIEFS,
  mountBoard,
  has,
  s684Board,
  SPLIT_BRIEFS,
  SITTINGS_JSON,
  costBox,
  YELLOW,
  SURFACE2,
  TEXT,
  rowSpans,
  rowMarks,
} from './board-fixtures'
import type { Ui, Drawn } from './board-fixtures'

/** A header as the board draws one. */
const hdr = (mode: BriefHeader['mode'], epic = '', after = '', splitFrom: string[] = []): BriefHeader => ({ epic, after, mode, splitFrom })

const RUNNING = [
  { sitting: 'S403', slug: 'dashboard-groups', lane: 'epic' },
  { sitting: 'S396', slug: 'prune-test-overlaps', lane: 'fix' },
]
const waits = (entry: number, sitting: string, lane: string, after: string[], reason = '') => ({ entry, sitting, slug: sitting.toLowerCase(), lane, reason, after, next: 'machine', mode: 'autopilot', stop: null, first: false })
/**
 * The queue card's rows for these runs, entries and unqueued briefs, as a poll
 * builds them: each `after` is the brief's `After:` line on main.
 */
const treeOf = (running: Pick<Run, 'sitting' | 'slug' | 'lane'>[], queued: Waiting[], unqueued: Deck[] = []): Board['tree'] => {
  const brief = (r: { sitting: string; slug: string }): string => `${BRIEFS}${r.sitting.toLowerCase()}-${r.slug}.md`
  const raw: RawStatus = {
    dispatcher: 1,
    running: running.map((r, i) => ({ entry: i, brief: brief(r), lane: r.lane, pid: 1, started: '', cost: 0 })),
    queued: queued.map(q => ({ ...q, brief: brief(q) })),
    finished: [],
  }
  const afters = Object.fromEntries([...queued.map(q => [brief(q), q.after]), ...unqueued.map(d => [brief(d), afterSittings(d.after)])])
  return buildBoard(raw, new Set([1]), NOW, { afters, onDeck: unqueued }).tree
}

test('the queue draws as a tree: each entry under what it needs, and one that needs nothing in the tree is a root', async () => {
  const queued = [
    waits(3, 'S405', 'epic', ['S404'], 'a free slot'),
    waits(4, 'S406', 'epic', ['S405']),
    waits(7, 'S397', 'fix', ['S395', 'S396']),
    waits(8, 'S398', 'fix', ['S397']),
    waits(12, 'S402', 'fix', ['S396']),
    waits(13, 'S407', 'epic', [], 'a free slot'),
  ]
  // S404 and S395 are neither running nor queued: they shipped, so they draw no edge.
  // S403 runs but nothing names it on an After line, so it draws no root, whatever the lanes say.
  expect(drawn(treeOf(RUNNING, queued))).toEqual([
    'S396',
    '├─S397',
    '│ └─S398',
    '└─S402',
    'S405 a free slot',
    '└─S406',
    'S407 a free slot',
  ])
  expect(treeOf(RUNNING, queued).map(r => r.kind)).toEqual(['run', 'after', 'after', 'after', 'free', 'after', 'free'])
})

test('a first entry leads the roots and its siblings whatever its number, marked, and its waiters stay under it', async ($, on) => {
  const queued = [
    waits(3, 'S9001', '', [], 'a free slot'),
    waits(4, 'S9002', '', ['S9001']),
    { ...waits(5, 'S9003', '', ['S9001']), first: true },
    { ...waits(9, 'S9004', '', [], 'a free slot'), first: true },
    waits(8, 'S9005', '', ['S9004']),
    { ...waits(12, 'S9006', '', [], 'a free slot'), first: true },
  ]
  expect(drawn(treeOf([], queued))).toEqual(['S9004 a free slot', '└─S9005', 'S9006 a free slot', 'S9001 a free slot', '├─S9003', '└─S9002'])
  expect(treeOf([], queued).filter(r => r.isFirst).map(r => r.sitting)).toEqual(['S9004', 'S9006', 'S9003'])
  // A record with no `first` field goes by entry number alone.
  const plain = queued.map(({ first: _, ...q }) => q as Waiting)
  expect(drawn(treeOf([], plain))).toEqual(['S9001 a free slot', '├─S9002', '└─S9003', 'S9004 a free slot', '└─S9005', 'S9006 a free slot'])
  const { ui } = await mountBoard($, on, { ...buildBoard({ dispatcher: 1, running: [], queued: [], finished: [] }, new Set([1]), NOW), tree: treeOf([], queued) })
  expect((await ui.findAll({ type: 'Text' })).filter((t: Drawn) => t.text === ' first')).toHaveLength(3)
})

test('an entry with no After line hangs under no run, even one whose lane matches', async () => {
  const rows = treeOf([{ sitting: 'S524', slug: 'challenge-read-once', lane: '' }], [waits(145, 'S522', '', [], 'a free slot')])
  expect(drawn(rows)).toEqual(['S522 a free slot'])
})

test('an entry that needs two hangs under the one deeper in the tree, and names only the other', async () => {
  const queued = [waits(7, 'S397', 'fix', ['S396']), waits(8, 'S398', 'fix', ['S397']), waits(12, 'S402', 'fix', ['S396', 'S398'])]
  expect(drawn(treeOf(RUNNING, queued))).toEqual(['S396', '└─S397', '  └─S398', '    └─S402 after S396'])
})

test('an entry with nothing in the tree to wait on is its own root, with the dispatcher\'s reason', async () => {
  const queued = [waits(9, 'S500', 'epic', ['S404'], 'S404, which is not queued')]
  // No epic run holds the lane, so S500 hangs under nothing; S396 has no waiters and stays out.
  const rows = treeOf(RUNNING.slice(1), queued)
  expect(drawn(rows)).toEqual(['S500 S404, which is not queued'])
  expect(rows.map(r => r.kind)).toEqual(['free'])
})

test('an entry held off a running run that shares its paths hangs under that run on a dashed joint', async () => {
  const running = [{ sitting: 'S518', slug: 'device-lab-webkit', lane: 'epic' }, { sitting: 'S519', slug: 'device-lab-simulator', lane: 'epic' }]
  const queued = [
    waits(10, 'S522', 'epic', [], 'kickoff-sitting-s518-device-lab-webkit in slot 1: both touch CLAUDE.md'),
    waits(11, 'S523', 'epic', [], 'kickoff-sitting-s519-device-lab-simulator (pid 4242): both touch package.json, docs/e2e-testing.md'),
    waits(12, 'S524', 'epic', ['S518']),
    waits(13, 'S525', 'epic', ['S522']),
  ]
  const rows = treeOf(running, queued)
  // Siblings go in queue order whatever the joint, and a held entry's own waiters hang under it.
  expect(drawn(rows)).toEqual(['S518', '├┄S522', '│ └─S525', '└─S524', 'S519', '└┄S523'])
  expect(rows.map(r => r.kind)).toEqual(['run', 'held', 'after', 'after', 'run', 'held'])
})

test('an entry held off a run the board does not show running is a root tagged held', async () => {
  const queued = [waits(10, 'S522', 'epic', [], 'kickoff-sitting-s518-device-lab-webkit in slot 1: both touch CLAUDE.md')]
  const rows = treeOf([], queued)
  expect(drawn(rows)).toEqual(['S522 held · S518'])
  expect(rows.map(r => r.kind)).toEqual(['held'])
})

test("a paths cause reads as the peer run that holds the entry, and holds nothing by itself", async () => {
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: 1,
      running: [],
      queued: [{ entry: 1, brief: `${BRIEFS}s522-x.md`, lane: '', reason: 'r', cause: { kind: 'paths', peer: 'kickoff-sitting-s518-device-lab-webkit', path: 'CLAUDE.md' } }],
      finished: [],
    }),
  )
  const cause = raw?.queued[0]?.cause
  expect(cause).toEqual({ kind: 'paths', peer: 'kickoff-sitting-s518-device-lab-webkit' })
  expect(cause == null ? null : holdsEntry(cause)).toBe(false)
})

test("an entry's paths cause hangs it under its peer run, and tags it held at a root, whatever its reason says", async () => {
  const paths = (peer: string) => ({ cause: { kind: 'paths' as const, peer } })
  const running = [{ sitting: 'S518', slug: 'device-lab-webkit', lane: 'epic' }]
  const queued = [
    { ...waits(10, 'S522', 'epic', [], 'held off a peer'), ...paths('kickoff-sitting-s518-device-lab-webkit') },
    { ...waits(11, 'S523', 'epic', [], 'held off a peer'), ...paths('kickoff-sitting-s519-device-lab-simulator') },
  ]
  const rows = treeOf(running, queued)
  expect(drawn(rows)).toEqual(['S518', '└┄S522', 'S523 held · S519'])
  expect(rows.map(r => r.kind)).toEqual(['run', 'held', 'held'])
})

test("an entry queued with --after and no After line hangs under the sitting its cause waits on", async () => {
  const waitsOn = (run: string) => ({ cause: { kind: 'after' as const, waitsOn: run } })
  const running = [{ sitting: 'S1', slug: 's1', lane: '' }]
  const queued = [{ ...waits(2, 'S2', '', [], 'S1'), ...waitsOn('kickoff-sitting-s1-first') }, { ...waits(3, 'S3', '', [], 'S2'), ...waitsOn('kickoff-sitting-s2-second') }]
  const rows = treeOf(running, queued)
  expect(drawn(rows)).toEqual(['S1', '└─S2', '  └─S3'])
  expect(rows.map(r => r.kind)).toEqual(['run', 'after', 'after'])
})

test("an entry whose After line and --after name the same sitting draws that edge once, with no after note", async () => {
  const running = [{ sitting: 'S1', slug: 's1', lane: '' }]
  const queued = [{ ...waits(2, 'S2', '', ['S1'], 'S1'), cause: { kind: 'after' as const, waitsOn: 'kickoff-sitting-s1-first' } }]
  expect(drawn(treeOf(running, queued))).toEqual(['S1', '└─S2'])
})

test("a cause that holds nothing draws the reason as written, even a reason that reads like a paths hold", async () => {
  const queued = [{ ...waits(10, 'S522', 'epic', [], 'kickoff-sitting-s518-device-lab-webkit in slot 1: both touch CLAUDE.md'), cause: null }]
  const rows = treeOf([{ sitting: 'S518', slug: 'device-lab-webkit', lane: 'epic' }], queued)
  expect(drawn(rows)).toEqual(['S522 kickoff-sitting-s518-device-lab-webkit in slot 1: both touch CLAUDE.md'])
  expect(rows.map(r => r.kind)).toEqual(['free'])
})

test('the unqueued briefs are the unheld briefs on main by sitting, epic lane from the Epic line', async () => {
  const headers: Record<string, BriefHeader> = { bbb222: hdr('ready', 'minisite/E4', 'S340, S341'), ccc333: hdr('ready', 'account-basics/E8'), fff666: hdr('ready'), '222999': hdr('enrich') }
  const briefs = briefFiles(lsTreeBlobs(LS_TREE)).map(f => ({ ...f, header: headers[f.sha] ?? UNREAD_HEADER }))
  const deck = onDeckOf(briefs, ['docs/briefs/kickoff-sitting-s340-e8-help-pages.md'])
  expect(deck.map(d => `${d.sitting} ${d.slug} ${d.lane}`)).toEqual([
    'S342 gallery-pass-keeps-stars epic',
    'S350 split-work fix',
    '#527 gallery-race fix',
  ])
  expect(deck.map(d => d.mode)).toEqual(['ready', 'ready', 'enrich'])
  expect(onDeckOf(briefs, ['docs/briefs/s350-split-work/README.md']).some(d => d.sitting === 'S350')).toBe(false)
})

test('an unqueued brief hangs under the deepest live sitting on its After line, and one that names nothing live is a root', async () => {
  // S434 runs, S475 waits under it, and S429 has shipped.
  const running = [{ sitting: 'S434', slug: 's434', lane: 'epic' }]
  const queued = [waits(1, 'S475', 'fix', ['S434'])]
  const unqueued = [
    deckOf('S473', 'ready', 'S429'),
    deckOf('S472', 'enrich', 'S470'),
    deckOf('S471', 'ready', 'S434, S475'),
    deckOf('S470', 'ready', 'S429, S475'),
    deckOf('S467', 'interactive'),
  ]
  const rows = treeOf(running, queued, unqueued)
  expect(drawn(rows)).toEqual([
    'S434',
    '└─S475',
    '  ├─S470 not queued',
    '  │ └─S472 needs a decision pass',
    '  └─S471 after S434 · not queued',
    'S467 not queued',
    'S473 not queued',
  ])
  // Each unqueued row is Todd's, though no dispatcher record names a next for it.
  expect(rows.filter(r => r.isTodds).map(r => `${r.sitting} ${r.kind} ${r.next}`)).toEqual([
    'S470 unqueued machine',
    'S472 unqueued machine',
    'S471 unqueued machine',
    'S467 unqueued machine',
    'S473 unqueued machine',
  ])
})

test('a queued entry hangs under the unqueued brief it names, and unqueued roots follow the free roots and precede the blocks', async () => {
  const queued = [waits(1, 'S501', 'fix', ['S500']), waits(2, 'S502', 'fix', [], 'a free slot')]
  const stopped = { ...waits(3, 'S490', 'fix', []), cause: null, next: 'you', stop: 'decision' }
  const rows = treeOf([], [...queued, stopped], [deckOf('S500', 'ready'), deckOf('S499', 'ready')])
  expect(drawn(rows)).toEqual(['S502 a free slot', 'S499 not queued', 'S500 not queued', '└─S501', 'S490 blocked ↑'])
})

test('an After ring among unqueued briefs draws each brief once', async () => {
  const rows = treeOf([], [], [deckOf('S500', 'enrich', 'S501'), deckOf('S501', 'enrich', 'S500')])
  expect(drawn(rows)).toEqual(['S500 after S501 · needs a decision pass', '└─S501 needs a decision pass'])
})

test('a sitting that runs draws once, though a second brief of it waits', async () => {
  const rows = treeOf([{ sitting: 'S1', slug: 'first', lane: '' }], [waits(2, 'S2', '', ['S1'])], [{ ...deckOf('S1', 'ready'), slug: 'second' }])
  expect(drawn(rows)).toEqual(['S1', '└─S2'])
})

test('an entry whose cause names a sitting that runs again draws once, under the block', async () => {
  const queued = [{ ...waits(2, 'S2', '', ['S1']), cause: { kind: 'decision', sitting: 'S1' } }]
  expect(drawn(treeOf([{ sitting: 'S1', slug: 's1', lane: '' }], queued))).toEqual(['S1 blocked ↑ · holds 1', '└─S2'])
})

test('a brief that waits on the root of a block that does not hold it draws in the queue, and its note does not name the root', async () => {
  // The dispatcher names S1 as the stop that holds S2; no ending the board read says S1 stopped.
  const queued = [{ ...waits(1, 'S2', '', ['S1']), cause: { kind: 'decision', sitting: 'S1' } }]
  expect(drawn(treeOf([], queued, [deckOf('S1', 'ready'), deckOf('S3', 'ready', 'S1')]))).toEqual(['S3 not queued', 'S1 blocked ↑ · holds 1', '└─S2'])
})

test('a ring of queued entries draws where its first entry stands in the queue, not after the other roots', async () => {
  const queued = [waits(1, 'S502', 'fix', ['S501'], 'S501'), waits(2, 'S500', 'fix', [], 'a free slot'), waits(3, 'S501', 'fix', ['S502'], 'S502'), waits(4, 'S503', 'fix', ['S501'])]
  expect(drawn(treeOf([], queued))).toEqual(['S502 S501', '└─S501', '  └─S503', 'S500 a free slot'])
})

test('an unqueued brief draws ◇ in text, its joint and cost squares in surface grey, under the queued sitting it names', async ($, on) => {
  const b = s684Board({ cycles: { [`${BRIEFS}s692-design-tokens.md`]: 3, [`${BRIEFS}s695-admin-scale.md`]: 2 } })
  expect(drawn(b.tree).slice(0, 7)).toEqual([
    'S692',
    '└─S693',
    '  ├─S694',
    '  │ ├─S696 after S695 · not queued',
    '  │ └─S697 after S695 · not queued',
    '  └─S695 not queued',
    'S650 a free slot',
  ])
  const { ui } = await mountBoard($, on, b)
  expect(await rowMarks(ui, 'S695')).toEqual([{ glyph: '◇', glyphColor: TEXT, idColor: TEXT }])
  expect(await jointsOf(ui, 'S695')).toEqual([`└─ ${SURFACE2}`])
  expect((await costBox(ui, 'S695 s695')).squares).toEqual([`■■ ${SURFACE2}`])
  // A held brief that nothing queues is Todd's too, and its chain stays yellow.
  expect(await rowMarks(ui, 'S685')).toEqual([{ glyph: '◇', glyphColor: TEXT, idColor: TEXT }])
  expect(await jointsOf(ui, 'S685')).toEqual([`└─ ${YELLOW}`])
  // ON DECK is gone: no card, no fold and no hotkey.
  const buttons: Drawn[] = await ui.findAll({ type: 'Button' })
  expect(buttons.some(x => x.props?.hotkey === 'd')).toBe(false)
  expect(Object.values(FOLD_KEY)).not.toContain('d')
  expect(await has(ui, '▾ on deck')).toBe(false)
  expect(await has(ui, '▸ on deck')).toBe(false)
  await ui.unmount()
})

test('with nothing queued, the queue card draws the unqueued briefs, and its folded summary counts them', async ($, on) => {
  const b = buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW, { onDeck: [deckOf('S800', 'ready', 'S429, S430'), deckOf('S801', 'enrich')] })
  expect(foldSummary('queued', b)).toBe('2 not queued')
  const { ui } = await mountBoard($, on, b)
  expect(await has(ui, '▾ queued')).toBe(true)
  // A wait that has shipped draws no wait.
  expect(drawn(b.tree)).toEqual(['S800 not queued', 'S801 needs a decision pass'])
  expect(await has(ui, 'needs a decision pass')).toBe(true)
  await ui.unmount()
})

test("a split parent's queue row reads how many briefs were split from it", async ($, on) => {
  const headed = SPLIT_BRIEFS.map(b => ({ path: b.path, header: factsFor([b.text]).header }))
  const splits = splitCounts(headed, sittingsClaims(SITTINGS_JSON))
  expect(splits).toEqual({ S686: 2, S690: 1 })
  // A sittings.json that does not parse counts only the live briefs.
  expect(splitCounts(headed, sittingsClaims('{"claims": '))).toEqual({ S686: 1 })
  const raw = { dispatcher: 1, running: [], queued: [{ entry: 1, brief: `${BRIEFS}s686-dashboard-rail.md`, lane: '', reason: 'a free slot', cause: null }], finished: [] }
  const { ui } = await mountBoard($, on, buildBoard(raw, new Set([1]), NOW, { splits }))
  expect(await has(ui, 'S686 dashboard-rail split ×2')).toBe(true)
  await ui.unmount()
})

/** Each queue row's joint for `sitting`, with its colour. */
const jointsOf = async (ui: Ui, sitting: string): Promise<string[]> => (await rowSpans(ui, sitting)).map(r => `${r.joint.text ?? ''} ${r.joint.props?.color ?? ''}`)
