import { expect, test } from 'claude-code/testing'

import { buildBoard } from '../hooks/board'
import type { RawStatus } from '../hooks/board'
import { sittingsOf } from '../hooks/queue-model'
import type { Cause } from '../types'

/** A sitting's brief, and its run name. */
const brief = (s: string): string => `docs/briefs/kickoff-sitting-${s.toLowerCase()}-x.md`
const runOf = (s: string): string => `kickoff-sitting-${s.toLowerCase()}-x`

type Entry = { sitting: string; cause?: Cause | null; stop?: string }

/**
 * One poll: the running sittings, the queue in entry order, and every other
 * brief on main with what its `After:` line names, the queued ones' lines
 * among them.
 */
const poll = (running: string[], queue: Entry[], after: Record<string, string[]>) => {
  const raw: RawStatus = {
    dispatcher: 1,
    running: running.map((s, i) => ({ entry: i + 1, brief: brief(s), lane: '', pid: 1, started: '', cost: 0 })),
    queued: queue.map(({ sitting, ...more }, i) => ({ entry: 10 + i, brief: brief(sitting), lane: '', reason: '', ...more })),
    finished: [],
  }
  return { raw, endings: [], afters: Object.fromEntries(Object.entries(after).map(([s, a]) => [brief(s), a])) }
}

/** Each sitting as `S2<S1`, under its parent, or `S1` at the top of a tree. */
const hangs = (input: ReturnType<typeof poll>): string[] =>
  Object.entries(sittingsOf(input))
    .map(([s, { parent }]) => (parent === null ? s : `${s}<${parent}`))
    .sort()

/** Each block BLOCKED draws, with its holds in order, each under its parent. */
const holdsOf = ({ raw, afters }: ReturnType<typeof poll>): string[] =>
  buildBoard(raw, new Set([1]), 0, { afters })
    .blocked.map(k => `${k.sitting}: ${k.holds.map(h => `${h.sitting}<${h.parent}`).join(' ')}`)
    .sort()

const STOPPED = { cause: null, stop: 'decision' }

test('a sitting hangs under the one it waits on that sits deepest in the queue, and under none when each has shipped', () => {
  const after = { S2: ['S1'], S3: ['S1', 'S2'], S4: ['S3', 'S1'], S5: ['S90'], S6: ['S5', 'S91'] }
  // S4 and S6 are briefs that nothing queues; S90 and S91 have shipped.
  expect(hangs(poll(['S1'], [{ sitting: 'S2' }, { sitting: 'S3' }, { sitting: 'S5' }], after))).toEqual(['S1', 'S2<S1', 'S3<S2', 'S4<S3', 'S5', 'S6<S5'])
})

test('a held sitting hangs in its own block: under its root, or the deepest hold of that root it waits on', () => {
  const after = { S2: ['S1'], S3: ['S1', 'S2'], S5: ['S1', 'S4'] }
  // S5 waits on a running run too, which is in the queue's tree and not in the block.
  expect(hangs(poll(['S4'], [{ sitting: 'S1', ...STOPPED }, { sitting: 'S2' }], after))).toEqual(['S1', 'S2<S1', 'S3<S2', 'S4', 'S5<S1'])
})

test('a paths hold is the parent only while its run runs, and the model names the run either way', () => {
  const paths = (s: string) => ({ cause: { kind: 'paths' as const, peer: runOf(s) } })
  const input = poll(['S1'], [{ sitting: 'S2', ...paths('S1') }, { sitting: 'S3', ...paths('S9') }, { sitting: 'S4', cause: null }], {})
  expect(hangs(input)).toEqual(['S1', 'S2<S1', 'S3', 'S4'])
  const { S2, S3, S4 } = sittingsOf(input)
  expect([S2?.pathsPeer, S3?.pathsPeer, S4?.pathsPeer]).toEqual(['S1', 'S9', null])
})

test('a sitting that waits on a block root no board file shows as stopped stays in the queue, not under the block', () => {
  // The dispatcher names S1 as the stop that holds S2; no ending the board read says so, so S1 reads as unqueued.
  const input = poll([], [{ sitting: 'S2', cause: { kind: 'decision', sitting: 'S1' } }, { sitting: 'S3', cause: null }], { S1: [], S2: ['S1'], S3: ['S1'] })
  expect(hangs(input)).toEqual(['S1', 'S2<S1', 'S3'])
})

test('a ring hangs under its first sitting in queue order, at the top of the queue and under the root of a block', () => {
  const ring = { S2: ['S3'], S3: ['S4'], S4: ['S2'] }
  const queue = [{ sitting: 'S3' }, { sitting: 'S2' }, { sitting: 'S4' }]
  expect(hangs(poll([], queue, ring))).toEqual(['S2<S3', 'S3', 'S4<S2'])
  const held = queue.map(q => ({ ...q, cause: { kind: 'decision', sitting: 'S1' } }))
  const blocked = poll([], [{ sitting: 'S1', ...STOPPED }, ...held], ring)
  expect(hangs(blocked)).toEqual(['S1', 'S2<S3', 'S3<S1', 'S4<S2'])
  expect(holdsOf(blocked)).toEqual(['S1: S3<S1 S2<S3 S4<S2'])
  // Unqueued briefs go by sitting, and one that waits on a ring hangs off it.
  expect(hangs(poll([], [], { S5: ['S6'], S6: ['S5'], S4: ['S6'] }))).toEqual(['S4<S6', 'S5', 'S6<S5'])
})

test('a held sitting that a cause names as a root draws as its own block, and under no other', () => {
  // S2 waits on the stopped S1, and the dispatcher names S2, the nearest stop, as what holds S3.
  const input = poll([], [{ sitting: 'S1', ...STOPPED }, { sitting: 'S3', cause: { kind: 'decision', sitting: 'S2' } }], { S1: [], S2: ['S1'], S3: ['S2'], S4: ['S2'] })
  expect(hangs(input)).toEqual(['S1', 'S2', 'S3<S2', 'S4<S1'])
  expect(holdsOf(input)).toEqual(['S1: S4<S1', 'S2: S3<S2'])
})
