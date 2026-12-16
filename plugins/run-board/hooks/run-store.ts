import { recordRead } from './board'
import type { Ending, RecordRead } from './board'
import { recentCandidates } from './recent'
import type { ProgressFile } from './recent'
import { runName, runOfProgress } from './run-name'
import type { RunName } from './run-name'

/**
 * What the run store reads through: the launcher's files and `--print`. The
 * engine adapter in register.tsx wraps `$.fs` and `$.process`; tests use one
 * held in memory.
 */
export type RunPort = {
  /** Each file directly in `dir`, its mtime by name. A listing that fails reads as empty. */
  list(dir: string): Promise<ReadonlyMap<string, number>>
  /** A file's text, or undefined when it cannot be read. */
  read(path: string): Promise<string | undefined>
  /**
   * What `node <main>/scripts/run-status.mjs --print <progress> <brief>`
   * prints, run in the main checkout, or undefined when it exits non-zero or
   * fails to run.
   */
  print(progress: string, brief: string): Promise<string | undefined>
}

/** What one poll asks the run store for. */
export type RunsQuery = {
  /** Where the progress files are: the launcher's log directory under $HOME. */
  progressDir: string
  /** Where the records are: status.json's `sources.log_dir`. */
  recordDir: string
  /** The main checkout, which holds `scripts/run-status.mjs` and the briefs. */
  main: string
  /** status.json's running runs. */
  running: readonly { brief: string }[]
  /** Every brief on `origin/main`, by its key: a stop that waits for a person can be older than every recent run. */
  onMain: readonly string[]
}

/** What one poll reads of the runs. */
export type RunsRead = {
  /** Each running run's record, by brief; a run with none the board can read is absent. */
  records: Record<string, RecordRead>
  /** The runs that are not running, each with its record. */
  endings: Ending[]
  /** The runs that are not running whose record is a version the board does not know, by sitting. */
  newer: string[]
  /** Each file in the progress directory with its mtime, as this read listed it; empty when the listing failed. */
  listing: ProgressFile[]
}

const EMPTY_ENDINGS = { endings: [] as Ending[], newer: [] as string[], listing: [] as ProgressFile[], picked: [] as string[] }

/**
 * A read kept under `name` with the `key` it was read for: the kept value
 * while the key holds, else `run`'s answer, kept when it is not null. A call
 * whose key a read in flight already has awaits that read. A read that
 * rejects answers null, and null keeps nothing, so the next call reads again.
 */
export function cachedRead<T>(
  cache: Map<string, { key: string; value: T }>,
  inFlight: Map<string, Promise<T | null>>,
  name: string,
  key: string,
  run: () => Promise<T | null>,
): Promise<T | null> {
  const hit = cache.get(name)
  if (hit !== undefined && hit.key === key) return Promise.resolve(hit.value)
  const running = inFlight.get(key)
  if (running !== undefined) return running
  const read = run()
    .then(value => {
      if (value !== null) cache.set(name, { key, value })
      return value
    })
    .catch(() => null)
    .finally(() => inFlight.delete(key))
  inFlight.set(key, read)
  return read
}

/** Deletes each entry of `cache` whose name is not in `keep`, so a cache holds what the last poll read. */
export const prune = (cache: Map<string, unknown>, keep: ReadonlySet<string>): void => {
  for (const name of [...cache.keys()]) if (!keep.has(name)) cache.delete(name)
}

/**
 * The run store: every run's record, running or ended, read through a
 * `RunPort`. It owns the records' freshness, the `--print` fallback, which
 * records are newer than the board, and what it keeps between polls: each
 * cache holds the runs the last `read` read, and nothing else.
 */
export function runStore(): { read(port: RunPort, q: RunsQuery): Promise<RunsRead> } {
  // Progress texts by file name, kept while their mtime holds.
  const progressCache = new Map<string, { mtimeMs: number; text: string }>()
  // Records by run name, kept while their file's mtime holds.
  const recordCache = new Map<string, { mtimeMs: number; read: RecordRead }>()
  // Records `--print` printed, by run name, each with the key it was printed
  // under: the progress file's mtime, the brief's path and mtime, and the
  // owner's mtime. A failed `--print` keeps no entry.
  const printCache = new Map<string, { key: string; value: RecordRead }>()
  // The `--print` in flight for each key, so an overlapping poll awaits it.
  const printInFlight = new Map<string, Promise<RecordRead | null>>()

  /**
   * The brief `--print` reads for a run, the first that exists:
   * `docs/briefs/<base>.md`, a directory brief's `docs/briefs/<base>/README.md`,
   * then the same two in its archive, `docs/archive/<run.archive>/`. Its mtime is
   * null when none exists, and `--print` then reads no brief.
   */
  async function briefOnDisk(port: RunPort, main: string, run: RunName): Promise<{ path: string; mtimeMs: number | null }> {
    const { base } = run
    const archive = `${main}/docs/archive/${run.archive}`
    const places: [string, string][] = [
      [`${main}/docs/briefs`, `${base}.md`],
      [`${main}/docs/briefs/${base}`, 'README.md'],
      [archive, `${base}.md`],
      [archive, 'README.md'],
    ]
    for (const [dir, file] of places) {
      const mtimeMs = (await port.list(dir)).get(file) ?? null
      if (mtimeMs !== null) return { path: `${dir}/${file}`, mtimeMs }
    }
    return { path: `${main}/docs/briefs/${base}.md`, mtimeMs: null }
  }

  /**
   * The record of a run with no record the board can read, from `--print`,
   * once per key. A `--print` that fails, or prints no record of a version
   * the board knows or a newer one, answers null, and nothing is kept, so the
   * next poll asks again. No owner, no `--print`.
   */
  async function printed(port: RunPort, q: RunsQuery, run: RunName, progressMs: number | null, ownerMs: number | null): Promise<RecordRead | null> {
    if (ownerMs === null) return null
    const brief = await briefOnDisk(port, q.main, run)
    return cachedRead(printCache, printInFlight, run.base, JSON.stringify([progressMs, brief.path, brief.mtimeMs, ownerMs]), async () => {
      const out = await port.print(`${q.progressDir}/${run.progress}`, brief.path)
      const read = out === undefined ? null : recordRead(out)
      return read === null || read.kind === 'none' ? null : read
    })
  }

  /**
   * The run's record in `recordDir`, whose listing gave it
   * `recordMs`, read once per mtime; null when it cannot be read.
   */
  async function stored(port: RunPort, q: RunsQuery, run: RunName, recordMs: number): Promise<RecordRead | null> {
    const known = recordCache.get(run.base)
    if (known !== undefined && known.mtimeMs === recordMs) return known.read
    const text = await port.read(`${q.recordDir}/${run.record}`)
    const read = text === undefined ? null : recordRead(text)
    if (read !== null) recordCache.set(run.base, { mtimeMs: recordMs, read })
    return read
  }

  /**
   * A run's record, running or ended: `<recordDir>/<base>.run.json`, which
   * its listing gave `recordMs`, else what `--print` prints for it. A record
   * older than its progress file missed its last write, so the run prints; a
   * run whose progress file is not listed has nothing to be older than. A
   * record of a version the board does not know reads `newer` and is not
   * printed.
   */
  async function recordOf(
    port: RunPort,
    q: RunsQuery,
    run: RunName,
    recordMs: number | undefined,
    progressMs: number | null,
    ownerMs: number | null,
  ): Promise<RecordRead | null> {
    const isFresh = recordMs !== undefined && (progressMs === null || recordMs >= progressMs)
    const read = isFresh ? await stored(port, q, run, recordMs) : null
    return read === null || read.kind === 'none' ? printed(port, q, run, progressMs, ownerMs) : read
  }

  /** Each running run's record, by brief; a run with none the board can read is absent. */
  async function readRunning(port: RunPort, q: RunsQuery, ownerMs: number | null): Promise<Record<string, RecordRead>> {
    const out: Record<string, RecordRead> = {}
    const progress = await port.list(q.progressDir)
    const recordMtimes = await port.list(q.recordDir)
    for (const { brief } of q.running) {
      const run = runName(brief)
      const read = await recordOf(port, q, run, recordMtimes.get(run.record), progress.get(run.progress) ?? null, ownerMs)
      if (read !== null) out[brief] = read
    }
    return out
  }

  /**
   * The runs that are not running: the newest sittings', as RECENT's
   * `recentCandidates` picks them, and each brief's on `origin/main`, each record as `recordOf` reads it. A run with none, or
   * with a newer record, is not an ending.
   */
  async function readEnded(port: RunPort, q: RunsQuery, ownerMs: number | null): Promise<Omit<RunsRead, 'records'> & { picked: string[] }> {
    const files: ProgressFile[] = [...(await port.list(q.progressDir))].map(([name, mtimeMs]) => ({ name, mtimeMs }))
    const candidates = recentCandidates(files, q.running.map(r => r.brief))
    const recordMtimes = await port.list(q.recordDir)
    const running = new Set(q.running.map(r => runName(r.brief).progress))
    const picked = new Map<string, { f: ProgressFile; run: RunName }>()
    for (const f of candidates) {
      const of = runOfProgress(f.name)
      if (of !== null) picked.set(f.name, { f, run: of.run })
    }
    const wanted = new Map(q.onMain.map(k => [runName(k).progress, runName(k)]))
    for (const f of files) {
      const run = wanted.get(f.name)
      if (run !== undefined && !running.has(f.name)) picked.set(f.name, { f, run })
    }
    const endings: Ending[] = []
    const newer: string[] = []
    for (const { f, run } of picked.values()) {
      let hit = progressCache.get(f.name)
      if (hit === undefined || hit.mtimeMs !== f.mtimeMs) {
        hit = { mtimeMs: f.mtimeMs, text: (await port.read(`${q.progressDir}/${f.name}`)) ?? '' }
        progressCache.set(f.name, hit)
      }
      const read = await recordOf(port, q, run, recordMtimes.get(run.record), f.mtimeMs, ownerMs)
      if (read?.kind === 'newer') newer.push(run.sitting)
      if (read?.kind !== 'record') continue
      endings.push({ base: run.base, text: hit.text, mtimeMs: f.mtimeMs, record: read.record })
    }
    const bases = [...picked.values()].map(p => p.run.base)
    prune(progressCache, new Set(picked.keys()))
    return { endings, newer, listing: files, picked: bases }
  }

  return {
    async read(port, q) {
      const ownerMs = (await port.list(`${q.main}/scripts`)).get('run-status.mjs') ?? null
      const records = await readRunning(port, q, ownerMs).catch(() => ({}))
      const { picked, ...ended } = await readEnded(port, q, ownerMs).catch(() => EMPTY_ENDINGS)
      // The records and the --print fallback keep every run this read read, running or not, a newer answer included.
      const read = new Set([...q.running.map(r => runName(r.brief).base), ...picked])
      prune(recordCache, read)
      prune(printCache, read)
      return { records, ...ended }
    },
  }
}
