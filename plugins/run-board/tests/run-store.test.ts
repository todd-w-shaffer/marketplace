import { expect, test } from 'claude-code/testing'

import { RECENT_LIMIT } from '../hooks/recent'
import { runStore } from '../hooks/run-store'
import type { RunPort, RunsQuery } from '../hooks/run-store'

// The run store read through a port held in memory: files with mtimes, and a
// `--print` the test answers.

const PROGRESS = '/logs'
const RECORDS = '/records'
const MAIN = '/main'
const OWNER = `${MAIN}/scripts/run-status.mjs`
const T = 1_800_000_000_000

type Files = Record<string, { text?: string; mtimeMs: number }>
type Print = (progress: string, brief: string) => string | undefined

/** A port over `files`, with `print` answering `--print`. It counts each read and each print. */
function memoryPort(files: Files, print: Print = () => undefined) {
  const reads: string[] = []
  const prints: { progress: string; brief: string }[] = []
  const port: RunPort = {
    async list(dir) {
      const out = new Map<string, number>()
      for (const [path, f] of Object.entries(files)) {
        if (!path.startsWith(`${dir}/`)) continue
        const rest = path.slice(dir.length + 1)
        if (!rest.includes('/')) out.set(rest, f.mtimeMs)
      }
      return out
    },
    async read(path) {
      reads.push(path)
      return files[path]?.text
    },
    async print(progress, brief) {
      prints.push({ progress, brief })
      return print(progress, brief)
    },
  }
  return { port, reads, prints }
}

/** A record of version 1 that the board reads, with `end` and any field of `more`. */
const record = (end: object | null, more: object = {}): string =>
  JSON.stringify({
    version: 1,
    stage: 'shipped',
    phases: [],
    end,
    note: null,
    named_cycles: 0,
    phase_since: null,
    phase_ms: [],
    phase_split: null,
    launch_spans: [],
    launches: 1,
    mode: null,
    epic: null,
    after: null,
    split_from: null,
    cycles: null,
    ...more,
  })
const live = (text: string) => ({ outcome: 'shipped', text, kind: null, live: true, deploy_run: null })
const stopped = (text: string) => ({ outcome: 'stopped', text, kind: 'decision', live: false, deploy_run: null })

const S1 = 'kickoff-sitting-s901-one'
const S2 = 'kickoff-sitting-s902-two'

/** A query with nothing running and no brief on main, over the test's directories. */
const query = (more: Partial<RunsQuery> = {}): RunsQuery => ({ progressDir: PROGRESS, recordDir: RECORDS, main: MAIN, running: [], onMain: [], ...more })

/** An ended run's progress file and record, each at its mtime, with the owner in the main checkout. */
const endedFiles = (recordText: string | undefined, recordMs: number, progressMs = T): Files => ({
  [`${PROGRESS}/${S1}.progress`]: { text: 'finished: x', mtimeMs: progressMs },
  ...(recordText === undefined ? {} : { [`${RECORDS}/${S1}.run.json`]: { text: recordText, mtimeMs: recordMs } }),
  [OWNER]: { text: '', mtimeMs: T },
  [`${MAIN}/docs/briefs/${S1}.md`]: { text: '# S901', mtimeMs: T },
})

const endsOf = (r: { endings: { base: string; record: { end: { text: string } | null } }[] }) => r.endings.map(e => `${e.base} ${e.record.end?.text ?? '-'}`)

test('an ended run draws its record when the record is no older than its progress file, and prints nothing', async () => {
  const { port, prints } = memoryPort(endedFiles(record(live('shipped A')), T))
  const r = await runStore().read(port, query())
  expect(endsOf(r)).toEqual([`${S1} shipped A`])
  expect(prints).toEqual([])
})

test('an ended record older than its progress file missed its last write, so the run draws what --print prints', async () => {
  const { port, prints } = memoryPort(endedFiles(record(live('shipped before')), T - 1000), () => record(stopped('stopped after')))
  const r = await runStore().read(port, query())
  expect(endsOf(r)).toEqual([`${S1} stopped after`])
  expect(prints).toEqual([{ progress: `${PROGRESS}/${S1}.progress`, brief: `${MAIN}/docs/briefs/${S1}.md` }])
})

test('a record that predates a field the board draws reads as none, so the run prints', async () => {
  const old = JSON.stringify({ ...JSON.parse(record(stopped('old'))), phase_ms: undefined })
  const { port, prints } = memoryPort(endedFiles(old, T), () => record(live('printed')))
  expect(endsOf(await runStore().read(port, query()))).toEqual([`${S1} printed`])
  expect(prints.length).toBe(1)
})

test('a record of a version the board does not know names its sitting as newer, is no ending, and prints nothing', async () => {
  const { port, prints } = memoryPort(endedFiles(JSON.stringify({ ...JSON.parse(record(live('x'))), version: 2 }), T))
  const r = await runStore().read(port, query())
  expect(r.endings).toEqual([])
  expect(r.newer).toEqual(['S901'])
  expect(prints).toEqual([])
})

test('a main checkout with no run-status.mjs prints nothing, and a run with no record is then no ending', async () => {
  const files = endedFiles(undefined, 0)
  delete files[OWNER]
  const { port, prints } = memoryPort(files, () => record(live('printed')))
  expect((await runStore().read(port, query())).endings).toEqual([])
  expect(prints).toEqual([])
})

test('--print runs once per progress, brief and owner mtime, and again after a print that failed', async () => {
  const files = endedFiles(undefined, 0)
  let answer: string | undefined = record(live('printed'))
  const { port, prints } = memoryPort(files, () => answer)
  const store = runStore()
  await store.read(port, query())
  await store.read(port, query())
  expect(prints.length).toBe(1)
  for (const path of [`${PROGRESS}/${S1}.progress`, `${MAIN}/docs/briefs/${S1}.md`, OWNER]) {
    const f = files[path]
    if (f === undefined) throw new Error(`${path} missing`)
    f.mtimeMs += 1000
    const before = prints.length
    await store.read(port, query())
    expect(prints.length).toBe(before + 1)
  }
  answer = undefined
  const f = files[`${PROGRESS}/${S1}.progress`]
  if (f === undefined) throw new Error('progress missing')
  f.mtimeMs += 1000
  const before = prints.length
  await store.read(port, query())
  await store.read(port, query())
  expect(prints.length).toBe(before + 2)
})

test('the brief --print reads is the first that exists: the brief, its directory README, then the same two in the archive', async () => {
  const archive = `${MAIN}/docs/archive/s901-one`
  for (const [path, expected] of [
    [`${MAIN}/docs/briefs/${S1}/README.md`, `${MAIN}/docs/briefs/${S1}/README.md`],
    [`${archive}/${S1}.md`, `${archive}/${S1}.md`],
    [`${archive}/README.md`, `${archive}/README.md`],
    ['', `${MAIN}/docs/briefs/${S1}.md`],
  ] as const) {
    const files = endedFiles(undefined, 0)
    delete files[`${MAIN}/docs/briefs/${S1}.md`]
    if (path !== '') files[path] = { text: '# S901', mtimeMs: T }
    const { port, prints } = memoryPort(files, () => record(live('printed')))
    await runStore().read(port, query())
    expect(prints.map(p => p.brief)).toEqual([expected])
  }
})

test('a run the last read did not read is forgotten: when it comes back, its record is read again', async () => {
  const files: Files = {
    ...endedFiles(record(live('shipped A')), T),
    [`${PROGRESS}/${S2}.progress`]: { text: '', mtimeMs: T - 1 },
    [`${RECORDS}/${S2}.run.json`]: { text: record(live('shipped B')), mtimeMs: T - 1 },
  }
  const { port, reads } = memoryPort(files)
  const store = runStore()
  const recordReads = () => reads.filter(p => p === `${RECORDS}/${S2}.run.json`).length
  await store.read(port, query())
  await store.read(port, query())
  expect(recordReads()).toBe(1)
  // S2's progress file leaves the listing for one read, so no read reads S2, and the store forgets it.
  const progress = files[`${PROGRESS}/${S2}.progress`]
  if (progress === undefined) throw new Error('progress missing')
  delete files[`${PROGRESS}/${S2}.progress`]
  await store.read(port, query())
  files[`${PROGRESS}/${S2}.progress`] = progress
  const back = await store.read(port, query())
  expect(endsOf(back)).toEqual([`${S1} shipped A`, `${S2} shipped B`])
  expect(recordReads()).toBe(2)
})

test("the ended runs are the newest progress files and each brief's on main, never a running one", async () => {
  const files: Files = { [OWNER]: { text: '', mtimeMs: T } }
  const name = (n: number) => `kickoff-sitting-s${n}-run`
  const total = RECENT_LIMIT * 2 + 2
  for (let n = 1; n <= total; n++) {
    files[`${PROGRESS}/${name(n)}.progress`] = { text: '', mtimeMs: T + n }
    files[`${RECORDS}/${name(n)}.run.json`] = { text: record(live(`run ${n}`)), mtimeMs: T + n }
  }
  const { port } = memoryPort(files)
  const r = await runStore().read(
    port,
    query({ running: [{ brief: `docs/briefs/${name(total)}.md` }], onMain: [`docs/briefs/${name(1)}.md`, `docs/briefs/${name(total)}.md`] }),
  )
  const read = r.endings.map(e => Number(/s(\d+)-/.exec(e.base)?.[1])).sort((a, b) => a - b)
  // The window is the newest RECENT_LIMIT * 2 that do not run; s1 is older than all of them, and on main.
  expect(read).toEqual([1, ...Array.from({ length: RECENT_LIMIT * 2 }, (_, i) => total - 1 - RECENT_LIMIT * 2 + 1 + i)])
  // The listing is every progress file, the running one and those older than the window included.
  expect(r.listing.length).toBe(total)
})

test('the listing is each file in the progress directory with its mtime, and empty when the directory holds none', async () => {
  const { port } = memoryPort(endedFiles(record(live('x')), T))
  expect((await runStore().read(port, query())).listing).toEqual([{ name: `${S1}.progress`, mtimeMs: T }])
  const empty = memoryPort({ [OWNER]: { text: '', mtimeMs: T } })
  expect((await runStore().read(empty.port, query())).listing).toEqual([])
})

/** A running run's progress file and its record by name, with the owner in the main checkout. */
const runningFiles = (recordText: string, recordMs = T, progressMs = T): Files => ({
  [`${PROGRESS}/${S1}.progress`]: { text: 'skill: commit-skill:ship', mtimeMs: progressMs },
  [`${RECORDS}/${S1}.run.json`]: { text: recordText, mtimeMs: recordMs },
  [OWNER]: { text: '', mtimeMs: T },
  [`${MAIN}/docs/briefs/${S1}.md`]: { text: '# S901', mtimeMs: T },
})
const RUNNING = { running: [{ brief: `docs/briefs/${S1}.md` }] }
const stageOf = (r: { records: Record<string, { kind: string; record?: { stage: string } }> }) => {
  const read = r.records[`docs/briefs/${S1}.md`]
  return read === undefined ? 'absent' : read.kind === 'record' ? (read.record?.stage ?? '') : read.kind
}

test('a running run reads its record by name in the record directory, as an ended run does, and prints nothing', async () => {
  const { port, prints } = memoryPort(runningFiles(record(null, { stage: 'committing' })), () => record(null, { stage: 'printed' }))
  expect(stageOf(await runStore().read(port, query(RUNNING)))).toBe('committing')
  expect(prints).toEqual([])
})

test("a running run's record is read once per mtime while it runs", async () => {
  const files = runningFiles(record(null, { stage: 'committing' }))
  const { port, reads } = memoryPort(files)
  const store = runStore()
  await store.read(port, query(RUNNING))
  await store.read(port, query(RUNNING))
  expect(reads.filter(p => p === `${RECORDS}/${S1}.run.json`).length).toBe(1)
})

test('a running record older than its progress file missed its last write, so the run draws what --print prints', async () => {
  const { port, prints } = memoryPort(runningFiles(record(null, { stage: 'committing' }), T - 1000, T), () => record(null, { stage: 'shipping' }))
  expect(stageOf(await runStore().read(port, query(RUNNING)))).toBe('shipping')
  expect(prints).toEqual([{ progress: `${PROGRESS}/${S1}.progress`, brief: `${MAIN}/docs/briefs/${S1}.md` }])
})

test('a running run whose progress file is not listed draws its record, which has nothing to be older than', async () => {
  const files = runningFiles(record(null, { stage: 'committing' }))
  delete files[`${PROGRESS}/${S1}.progress`]
  const { port, prints } = memoryPort(files, () => record(null, { stage: 'printed' }))
  expect(stageOf(await runStore().read(port, query(RUNNING)))).toBe('committing')
  expect(prints).toEqual([])
})
