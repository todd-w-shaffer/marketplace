import { expect, test } from 'claude-code/testing'

import { briefStore } from '../hooks/brief-store'
import type { BriefPort, BriefsQuery } from '../hooks/brief-store'

// The brief store read through a port held in memory: what main holds by
// path, and the reads the test fails.

const RUN = 'docs/briefs/kickoff-sitting-s901-run.md'
const DECK = 'docs/briefs/kickoff-sitting-s902-deck.md'
const REGISTRY = 'docs/briefs/sittings.json'
const PLAN = 'docs/plans/gallery.md'

/** What `--print` prints for a brief: a record of version 1 that the board reads, with any field of `more`. */
const printed = (more: object = {}): string =>
  JSON.stringify({
    version: 1,
    stage: 'starting',
    phases: [],
    end: null,
    note: null,
    named_cycles: 0,
    phase_since: null,
    phase_ms: [],
    phase_split: null,
    launch_spans: [],
    launches: 0,
    mode: 'autopilot',
    epic: 'gallery/E1',
    after: [],
    split_from: [],
    cycles: 3,
    ...more,
  })

/** A registry whose one claim, S850, was archived on gallery/E1 and split from S800. */
const registry = JSON.stringify({ claims: { s850: { slug: 'old', record: { archived: '2026-12-01T00:00:00Z', epic: 'gallery/E1', split_from: ['s800'] } } } })

/**
 * What main holds: each path's text, or for a brief what `--print` prints for
 * it. A blob's id is made from its path and text, so a new text is a new blob.
 */
type Main = Record<string, string>

/** A port over `main`. Reads of a path in `broken` fail, and so does the listing when `broken` holds `list`. It counts each read by path. */
function memoryPort(main: Main) {
  const broken = new Set<string>()
  const reads: string[] = []
  const ids = new Map<string, string>()
  const held = new Map<string, { path: string; text: string }>()
  const idOf = (path: string, text: string): string => {
    const key = `${path}\n${text}`
    const id = ids.get(key) ?? (ids.size + 1).toString(16).padStart(4, '0')
    ids.set(key, id)
    held.set(id, { path, text })
    return id
  }
  const port: BriefPort = {
    async list() {
      reads.push('list')
      if (broken.has('list')) return undefined
      return Object.entries(main)
        .map(([path, text]) => `100644 blob ${idOf(path, text)}\t${path}\n`)
        .join('')
    },
    async blob(sha) {
      const { path = '', text } = held.get(sha) ?? {}
      reads.push(path)
      return broken.has(path) ? undefined : text
    },
    async print(shas) {
      const paths = shas.map(s => held.get(s)?.path ?? '')
      reads.push(paths.join(' + '))
      return paths.some(p => broken.has(p)) ? undefined : held.get(shas[0] ?? '')?.text
    },
  }
  return { port, broken, reads }
}

/** A query with the owner in place, and nothing running or queued. */
const query = (more: Partial<BriefsQuery> = {}): BriefsQuery => ({ ownerMs: 1, running: [], queued: [], ...more })

/** Main with one unqueued brief, a running one, the registry and a plan. */
const full = (): Main => ({ [RUN]: printed({ cycles: 2 }), [DECK]: printed({ after: ['S901'], split_from: ['S800'] }), [REGISTRY]: registry, [PLAN]: '### E1: walls\n' })
const RUNNING = { running: [RUN] }

test('one read gives the unqueued briefs, each brief facts, the registry claims and the plan titles', async () => {
  const { port } = memoryPort(full())
  expect(await briefStore().read(port, query(RUNNING))).toEqual({
    onDeck: [{ sitting: 'S902', slug: 'deck', lane: 'epic', after: 'S901', mode: 'ready' }],
    cycles: { [RUN]: 2, [DECK]: 3 },
    afters: { [RUN]: [], [DECK]: ['S901'] },
    splits: { S800: 2 },
    epics: { [RUN]: 'gallery/E1', [DECK]: 'gallery/E1' },
    recordedEpics: { S850: 'gallery/E1' },
    archivedClaims: [{ sitting: 'S850', slug: 'old', archived: '2026-12-01T00:00:00Z' }],
    planTitles: { gallery: { E1: 'walls' } },
  })
})

test('a listing that fails before any has read gives nothing', async () => {
  const { port, broken } = memoryPort(full())
  broken.add('list')
  expect(await briefStore().read(port, query(RUNNING))).toEqual({
    onDeck: [],
    cycles: {},
    afters: {},
    splits: {},
    epics: {},
    recordedEpics: {},
    archivedClaims: [],
    planTitles: {},
  })
})

test('each blob is read once while main holds it, and a brief prints again when its text or the owner changes', async () => {
  const main = full()
  const { port, reads } = memoryPort(main)
  const store = briefStore()
  const readsOf = async (q: BriefsQuery) => {
    reads.length = 0
    await store.read(port, q)
    return [...reads].sort()
  }
  expect(await readsOf(query())).toEqual([RUN, DECK, REGISTRY, PLAN, 'list'])
  expect(await readsOf(query())).toEqual(['list'])
  expect(await readsOf(query({ ownerMs: 2 }))).toEqual([RUN, DECK, 'list'])
  main[DECK] = printed({ cycles: 4 })
  main[PLAN] = '### E1: rooms\n'
  expect(await readsOf(query({ ownerMs: 2 }))).toEqual([DECK, PLAN, 'list'])
})

test('a read that fails is asked for again on the next poll', async () => {
  const { port, broken, reads } = memoryPort(full())
  const store = briefStore()
  for (const p of [DECK, REGISTRY, PLAN]) broken.add(p)
  await store.read(port, query())
  broken.clear()
  reads.length = 0
  const read = await store.read(port, query())
  expect([...reads].sort()).toEqual([DECK, REGISTRY, PLAN, 'list'])
  expect(read.cycles[DECK]).toBe(3)
  expect(read.recordedEpics).toEqual({ S850: 'gallery/E1' })
  expect(read.planTitles).toEqual({ gallery: { E1: 'walls' } })
})

test('a brief, registry or plan that has never been read draws unread, and costs the poll nothing else', async () => {
  const { port, broken } = memoryPort({ ...full(), 'docs/plans/other.md': '### E1: other\n' })
  for (const p of [DECK, REGISTRY, PLAN]) broken.add(p)
  const read = await briefStore().read(port, query(RUNNING))
  expect(read.onDeck).toEqual([{ sitting: 'S902', slug: 'deck', lane: 'fix', after: '', mode: 'enrich' }])
  expect(read.cycles).toEqual({ [RUN]: 2 })
  expect(read.afters).toEqual({ [RUN]: [], [DECK]: [] })
  expect(read.epics).toEqual({ [RUN]: 'gallery/E1' })
  expect([read.splits, read.recordedEpics, read.archivedClaims]).toEqual([{}, {}, []])
  expect(read.planTitles).toEqual({ other: { E1: 'other' } })
})

test('with no run-status.mjs nothing prints, and a brief that has never been read draws unread', async () => {
  const { port, reads } = memoryPort(full())
  const read = await briefStore().read(port, query({ ownerMs: null }))
  expect([...reads].sort()).toEqual([REGISTRY, PLAN, 'list'])
  expect(read.onDeck.map(d => d.mode)).toEqual(['enrich', 'enrich'])
})

test('a running brief that leaves main keeps its cycles and epic until it stops running, and is on main no more', async () => {
  const main = full()
  const { port } = memoryPort(main)
  const store = briefStore()
  await store.read(port, query(RUNNING))
  const text = main[RUN] ?? ''
  delete main[RUN]
  for (const _ of [1, 2]) {
    const read = await store.read(port, query(RUNNING))
    expect([read.cycles[RUN], read.epics[RUN]]).toEqual([2, 'gallery/E1'])
    expect(Object.keys(read.afters)).toEqual([DECK])
  }
  // Once it stops running the store forgets it, so a later launch reads nothing kept.
  for (const q of [query(), query(RUNNING)]) {
    const read = await store.read(port, q)
    expect([read.cycles[RUN], read.epics[RUN]]).toEqual([undefined, undefined])
  }
  main[RUN] = text
  expect((await store.read(port, query(RUNNING))).cycles[RUN]).toBe(2)
})

test('a running brief whose Epic line goes while it is on main names no epic, and none after it leaves', async () => {
  const main = full()
  const { port } = memoryPort(main)
  const store = briefStore()
  await store.read(port, query(RUNNING))
  main[RUN] = printed({ epic: null })
  expect((await store.read(port, query(RUNNING))).epics[RUN]).toBe(undefined)
  delete main[RUN]
  expect((await store.read(port, query(RUNNING))).epics[RUN]).toBe(undefined)
})

test('a brief whose print fails keeps the facts it last printed, unqueued or running, and its waits and split with them', async () => {
  const main: Main = { ...full(), [RUN]: printed({ cycles: 2, after: ['S899'] }) }
  const { port, broken } = memoryPort(main)
  const store = briefStore()
  const before = await store.read(port, query(RUNNING))
  main[RUN] = printed({ cycles: 7 })
  main[DECK] = printed({ cycles: 8, mode: 'interactive' })
  broken.add(RUN).add(DECK)
  expect(await store.read(port, query(RUNNING))).toEqual(before)
  broken.clear()
  const read = await store.read(port, query(RUNNING))
  expect(read.cycles).toEqual({ [RUN]: 7, [DECK]: 8 })
  expect(read.onDeck.map(d => d.mode)).toEqual(['interactive'])
})

test('a print the board cannot read keeps the last facts too: no mode, or a record newer than the board', async () => {
  const main = full()
  const { port } = memoryPort(main)
  const store = briefStore()
  const before = await store.read(port, query())
  for (const text of [printed({ mode: null, cycles: 9 }), printed({ version: 2, cycles: 9 }), 'not json']) {
    main[DECK] = text
    expect(await store.read(port, query())).toEqual(before)
  }
})

test('a main checkout that loses run-status.mjs keeps every brief as it last printed', async () => {
  const { port } = memoryPort(full())
  const store = briefStore()
  const before = await store.read(port, query(RUNNING))
  expect(await store.read(port, query({ ...RUNNING, ownerMs: null }))).toEqual(before)
})

test('a running brief archived after a print that failed still has its cycles', async () => {
  const main = full()
  const { port, broken } = memoryPort(main)
  const store = briefStore()
  await store.read(port, query(RUNNING))
  main[RUN] = printed({ cycles: 7 })
  broken.add(RUN)
  await store.read(port, query(RUNNING))
  delete main[RUN]
  expect((await store.read(port, query(RUNNING))).cycles[RUN]).toBe(2)
})

test('a registry or plan whose new text fails to read keeps its last text, and reads empty once it leaves main', async () => {
  const main = full()
  const { port, broken } = memoryPort(main)
  const store = briefStore()
  const before = await store.read(port, query())
  main[REGISTRY] = '{}'
  main[PLAN] = '### E1: rooms\n'
  broken.add(REGISTRY).add(PLAN)
  for (const _ of [1, 2]) expect(await store.read(port, query())).toEqual(before)
  broken.clear()
  const read = await store.read(port, query())
  expect([read.archivedClaims, read.recordedEpics, read.planTitles]).toEqual([[], {}, { gallery: { E1: 'rooms' } }])
  main[REGISTRY] = registry
  expect((await store.read(port, query())).recordedEpics).toEqual({ S850: 'gallery/E1' })
  delete main[REGISTRY]
  delete main[PLAN]
  const gone = await store.read(port, query())
  expect([gone.splits, gone.archivedClaims, gone.recordedEpics, gone.planTitles]).toEqual([{ S800: 1 }, [], {}, {}])
  // Its last text went with it, so one that comes back and fails to read is unread.
  main[PLAN] = '### E1: halls\n'
  broken.add(PLAN)
  expect((await store.read(port, query())).planTitles).toEqual({})
})

test('a listing that fails draws the last one again in full, however many polls it fails', async () => {
  const { port, broken } = memoryPort(full())
  const store = briefStore()
  const before = await store.read(port, query(RUNNING))
  broken.add('list')
  for (const _ of [1, 2]) expect(await store.read(port, query(RUNNING))).toEqual(before)
})

test('a listing that fails is drawn against what runs and queues now', async () => {
  const { port, broken } = memoryPort(full())
  const store = briefStore()
  expect((await store.read(port, query(RUNNING))).onDeck.map(d => d.sitting)).toEqual(['S902'])
  broken.add('list')
  expect((await store.read(port, query({ ...RUNNING, queued: [DECK] }))).onDeck).toEqual([])
  expect((await store.read(port, query())).onDeck.map(d => d.sitting)).toEqual(['S901', 'S902'])
})

test('a file that failed to read is asked for again while the listing fails', async () => {
  const { port, broken } = memoryPort(full())
  const store = briefStore()
  broken.add(PLAN)
  await store.read(port, query())
  broken.clear()
  broken.add('list')
  expect((await store.read(port, query())).planTitles).toEqual({ gallery: { E1: 'walls' } })
})

test('a directory brief prints its README and then its other files, under its directory', async () => {
  const { port, reads } = memoryPort({ 'docs/briefs/s903-dir/AAA.md': 'x', 'docs/briefs/s903-dir/README.md': printed({ cycles: 5 }) })
  const read = await briefStore().read(port, query())
  expect(reads).toEqual(['list', 'docs/briefs/s903-dir/README.md + docs/briefs/s903-dir/AAA.md'])
  expect(read.cycles).toEqual({ 'docs/briefs/s903-dir': 5 })
})
