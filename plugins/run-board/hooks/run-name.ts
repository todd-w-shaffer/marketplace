// The launcher's naming: what a brief, its run and the run's files are called.
// The rules are the launcher's own, in the shootsfilm repo: `brief_name` in
// scripts/lib/headless.sh and `stem` in scripts/autopilot.sh. The real names
// of each form are the table in tests/run-name.test.ts.

/**
 * A run's name from its brief: `docs/briefs/kickoff-sitting-s299-one-full-check.md`
 * → `kickoff-sitting-s299-one-full-check`, and a directory brief's
 * `docs/briefs/s302-gallery-floor/README.md` → `s302-gallery-floor`.
 */
export function baseName(brief: string): string {
  return brief.replace(/\/README\.md$/, '').replace(/^.*\//, '').replace(/\.md$/, '')
}

/**
 * Splits a brief path or run name into the sitting label the whole board
 * names it by, and its slug: `S299`, `one-full-check`, or `#527`,
 * `gallery-race` for an issue brief, `kickoff-527-gallery-race`. The
 * launcher's first form, `kickoff-sitting-636-sign-in-offer`, is `S636`. A
 * name that holds no sitting is its own label, with no slug.
 */
export function sittingOf(brief: string): { sitting: string; slug: string } {
  const base = baseName(brief)
  const issue = /^kickoff-(\d+)-(.+)$/.exec(base)
  if (issue) return { sitting: `#${issue[1] ?? ''}`, slug: issue[2] ?? '' }
  const m = /^kickoff-sitting-(\d+)-(.+)$/.exec(base) ?? /s(\d+)-(.+)$/.exec(base)
  return m ? { sitting: `S${m[1] ?? ''}`, slug: m[2] ?? '' } : { sitting: base, slug: '' }
}

/**
 * A brief path as the queue would name it, from `docs/briefs/` on: a file
 * brief keeps its path, a directory brief is its directory.
 */
export function briefKey(path: string): string {
  const at = path.indexOf('docs/briefs/')
  const rel = at === -1 ? path : path.slice(at)
  return rel.replace(/\/README\.md$/, '').replace(/\/$/, '')
}

/** A run's name, and the names of the files the launcher keeps for it. */
export type RunName = {
  /** The launcher's name for the run, which each of its files starts with. */
  base: string
  sitting: string
  slug: string
  /** Its progress file, in the log directory. */
  progress: string
  /** Its run record, in status.json's `log_dir`. */
  record: string
  /** Its stream-json log, in the log directory. */
  log: string
  /** The marker in status.json's `log_dir` while the run waits on the usage limit. */
  limit: string
  /** The handoff a stop writes, in `handoff/` of the worktree its session entered. */
  handoff: string
  /** Its brief's directory under docs/archive/, once archived. */
  archive: string
}

/** The name of a brief's run, from the brief's path or the run's base. */
export function runName(brief: string): RunName {
  const base = baseName(brief)
  return {
    base,
    ...sittingOf(base),
    progress: `${base}.progress`,
    record: `${base}.run.json`,
    log: `${base}.log`,
    limit: `${base}.limit`,
    handoff: `${base}.md`,
    archive: base.replace(/^kickoff-sitting-/, ''),
  }
}

// A sitting's progress file, and one in the launcher's first form, with no `s`
// before the number. An early savor's `<base>.early.progress` belongs to no
// run, and `README.progress` and other strays are not sittings'.
const SITTING_PROGRESS = /^(.*s\d+-.+?)(?<!\.early)\.progress$/
const OLD_PROGRESS = /^(kickoff-sitting-\d+-.+?)(?<!\.early)\.progress$/

/**
 * The run whose progress file is named `file`, or null when no sitting's run
 * writes a file of that name. `isOldForm` marks the launcher's first form.
 */
export function runOfProgress(file: string): { run: RunName; isOldForm: boolean } | null {
  const base = SITTING_PROGRESS.exec(file)?.[1]
  if (base !== undefined) return { run: runName(base), isOldForm: false }
  const old = OLD_PROGRESS.exec(file)?.[1]
  return old === undefined ? null : { run: runName(old), isOldForm: true }
}
