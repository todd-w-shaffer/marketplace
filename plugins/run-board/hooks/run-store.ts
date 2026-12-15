import { baseName, recentCandidates, recordRead, RECENT_LIMIT, sittingOf } from './board'
import type { Ending, ProgressFile, RecordRead } from './board'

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
  /**
   * The progress directory's file names and the oldest mtime RECENT reads
   * back to, so a hand run older than that is left out; null when no
   * progress file is a candidate.
   */
  window: { names: string[]; sinceMs: number } | null
}

const EMPTY_ENDINGS = { endings: [] as Ending[], newer: [] as string[], window: null, picked: [] as string[] }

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
   * The brief `--print` reads for the run named `base`, the first that exists:
   * `docs/briefs/<base>.md`, a directory brief's `docs/briefs/<base>/README.md`,
   * then the same two in the archive's `docs/archive/<name>/`, where the archive
   * keeps each brief under its name without `kickoff-sitting-`. Its mtime is
   * null when none exists, and `--print` then reads no brief.
   */
  async function briefOnDisk(port: RunPort, main: string, base: string): Promise<{ path: string; mtimeMs: number | null }> {
    const archive = `${main}/docs/archive/${base.replace(/^kickoff-sitting-/, '')}`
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
  async function printed(port: RunPort, q: RunsQuery, base: string, progressMs: number | null, ownerMs: number | null): Promise<RecordRead | null> {
    if (ownerMs === null) return null
    const brief = await briefOnDisk(port, q.main, base)
    return cachedRead(printCache, printInFlight, base, JSON.stringify([progressMs, brief.path, brief.mtimeMs, ownerMs]), async () => {
      const out = await port.print(`${q.progressDir}/${base}.progress`, brief.path)
      const read = out === undefined ? null : recordRead(out)
      return read === null || read.kind === 'none' ? null : read
    })
  }

  /**
   * The record at `<recordDir>/<base>.run.json`, whose listing gave it
   * `recordMs`, read once per mtime; null when it cannot be read.
   */
  async function stored(port: RunPort, q: RunsQuery, base: string, recordMs: number): Promise<RecordRead | null> {
    const known = recordCache.get(base)
    if (known !== undefined && known.mtimeMs === recordMs) return known.read
    const text = await port.read(`${q.recordDir}/${base}.run.json`)
    const read = text === undefined ? null : recordRead(text)
    if (read !== null) recordCache.set(base, { mtimeMs: recordMs, read })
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
    base: string,
    recordMs: number | undefined,
    progressMs: number | null,
    ownerMs: number | null,
  ): Promise<RecordRead | null> {
    const isFresh = recordMs !== undefined && (progressMs === null || recordMs >= progressMs)
    const read = isFresh ? await stored(port, q, base, recordMs) : null
    return read === null || read.kind === 'none' ? printed(port, q, base, progressMs, ownerMs) : read
  }

  /** Each running run's record, by brief; a run with none the board can read is absent. */
  async function readRunning(port: RunPort, q: RunsQuery, ownerMs: number | null): Promise<Record<string, RecordRead>> {
    const out: Record<string, RecordRead> = {}
    const progress = await port.list(q.progressDir)
    const recordMtimes = await port.list(q.recordDir)
    for (const run of q.running) {
      const base = baseName(run.brief)
      const read = await recordOf(port, q, base, recordMtimes.get(`${base}.run.json`), progress.get(`${base}.progress`) ?? null, ownerMs)
      if (read !== null) out[run.brief] = read
    }
    return out
  }

  /**
   * The runs that are not running: the newest sittings', and each brief's on
   * `origin/main`, each record as `recordOf` reads it. A run with none, or
   * with a newer record, is not an ending.
   */
  async function readEnded(port: RunPort, q: RunsQuery, ownerMs: number | null): Promise<Omit<RunsRead, 'records'> & { picked: string[] }> {
    const files: ProgressFile[] = [...(await port.list(q.progressDir))].map(([name, mtimeMs]) => ({ name, mtimeMs }))
    const candidates = recentCandidates(files, q.running.map(r => r.brief))
    // A full window leaves older progress files unread, so a hand run older than the window's oldest is too.
    const window =
      candidates.length === 0
        ? null
        : { names: files.map(f => f.name), sinceMs: candidates.length < RECENT_LIMIT * 2 ? -Infinity : Math.min(...candidates.map(f => f.mtimeMs)) }
    const recordMtimes = await port.list(q.recordDir)
    const running = new Set(q.running.map(r => `${baseName(r.brief)}.progress`))
    const wanted = new Set(q.onMain.map(k => `${baseName(k)}.progress`))
    const picked = new Map(candidates.map(f => [f.name, f]))
    for (const f of files) if (wanted.has(f.name) && !running.has(f.name)) picked.set(f.name, f)
    const endings: Ending[] = []
    const newer: string[] = []
    for (const f of picked.values()) {
      const base = f.name.replace(/\.progress$/, '')
      let hit = progressCache.get(f.name)
      if (hit === undefined || hit.mtimeMs !== f.mtimeMs) {
        hit = { mtimeMs: f.mtimeMs, text: (await port.read(`${q.progressDir}/${f.name}`)) ?? '' }
        progressCache.set(f.name, hit)
      }
      const read = await recordOf(port, q, base, recordMtimes.get(`${base}.run.json`), f.mtimeMs, ownerMs)
      if (read?.kind === 'newer') newer.push(sittingOf(base).sitting)
      if (read?.kind !== 'record') continue
      endings.push({ base, text: hit.text, mtimeMs: f.mtimeMs, record: read.record })
    }
    const bases = [...picked.keys()].map(n => n.replace(/\.progress$/, ''))
    prune(progressCache, new Set(picked.keys()))
    return { endings, newer, window, picked: bases }
  }

  return {
    async read(port, q) {
      const ownerMs = (await port.list(`${q.main}/scripts`)).get('run-status.mjs') ?? null
      const records = await readRunning(port, q, ownerMs).catch(() => ({}))
      const { picked, ...ended } = await readEnded(port, q, ownerMs).catch(() => EMPTY_ENDINGS)
      // The records and the --print fallback keep every run this read read, running or not, a newer answer included.
      const read = new Set([...q.running.map(r => baseName(r.brief)), ...picked])
      prune(recordCache, read)
      prune(printCache, read)
      return { records, ...ended }
    },
  }
}
